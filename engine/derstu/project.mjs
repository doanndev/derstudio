import { fps } from "../duration.mjs";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { spawn, execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { json, verifyJob, mkdir, save } from "../project.mjs";

import {
  currentVersion,
  inspect,
  upgrade,
  prepare,
  ensureFolders,
} from "./format.mjs";
import { audioLengths } from "./media.mjs";
import { restoreV4Tracks } from "./stems.mjs";
const here = fileURLToPath(new URL(".", import.meta.url));
const template = path.resolve(here, "../runtime/template");
export const temp = () => fs.mkdtempSync(path.join(os.tmpdir(), "derstu-"));
export const remove = (p) => fs.rmSync(p, { recursive: true, force: true });

function run(cwd, cmd, args, onLog = () => {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let log = "";
    for (const stream of [child.stdout, child.stderr])
      stream.on("data", (b) => {
        log = (log + b).slice(-3000);
        onLog(b.toString());
      });
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0 ? resolve() : reject(Error(log || cmd + " failed")),
    );
  });
}
const zip = (op, root, file, ...args) =>
  run(here, "python3", ["-I", here + "archive.py", op, root, file, ...args]);

export function description(root, edits) {
  const read = (f) => json(path.join(root, f));
  const job = read("job.json");
  verifyJob(job);
  const frames = job.seconds * fps;
  const id = job.id,
    slug = id.toLowerCase();
  const dir = "src/films/" + slug + "/";
  const board = read("storyboard.json");
  const clock = read(dir + "clock.json");
  assert(
    clock.duration === job.seconds &&
      (board.seconds === undefined || board.seconds === job.seconds) &&
      Array.isArray(clock.words) && board.shots?.length &&
      (board.shots.at(-1).out === undefined || board.shots.at(-1).out === frames),
    "Missing timeline",
  );
  for (const f of [
    "src/runtime/Film.tsx",
    "src/films/index.ts",
    dir + "index.ts",
    dir + "stage.ts",
    dir + "shots.ts",
    "public/" + slug + "/mix.wav",
    "tsconfig.json",
    "package-lock.json",
  ]) {
    assert(fs.statSync(path.join(root, f)).size > 0, "Empty " + f);
  }
  assert.deepEqual(
    read("package.json").dependencies,
    json(template + "/package.json").dependencies,
    "Expected Studio V4 dependencies",
  );
  const duration = Number(
    execFileSync(
      "ffprobe",
      [
        "-v",
        "error",
        "-select_streams",
        "a:0",
        "-show_entries",
        "stream=duration",
        "-of",
        "csv=p=0",
        path.join(root, "public", slug, "mix.wav"),
      ],
      { encoding: "utf8" },
    ),
  );
  assert(Math.abs(duration - job.seconds) < 0.04, `Expected ${job.seconds}s mix.wav`);
  const shots = board.shots.map((s, i) => {
    assert(
      Number.isInteger(s.in) &&
        s.in > (board.shots[i - 1]?.in ?? -1) &&
        s.in < frames &&
        (i || s.in === 0),
      "Invalid shot timing",
    );
    return {
      start: s.in,
      name: String(s.cameraPlan?.intent || s.visual || s.set),
      set: String(s.set),
    };
  });
  edits ??= {
    from: 0,
    to: frames - 1,
    volume: 100,
    captions: true,
    y: read("src/style.json").production.captionStyle.y * 100,
    looks: shots.map(() => ({ zoom: 100, light: 100 })),
    text: clock.words.map((w) => w.w),
  };
  const range = (x, min, max) => Number.isFinite(x) && x >= min && x <= max;
  assert(
    Number.isInteger(edits.from) &&
      Number.isInteger(edits.to) &&
      range(edits.from, 0, edits.to) &&
      edits.to < frames &&
      range(edits.volume, 0, 100) &&
      range(edits.y, 10, 90) &&
      typeof edits.captions === "boolean",
    "Invalid edit settings",
  );
  assert(
    edits.looks.length === shots.length &&
      edits.looks.every(
        (l) => range(l.zoom, 100, 180) && range(l.light, 25, 175),
      ),
    "Invalid shot edits",
  );
  assert(
    edits.text.length === clock.words.length &&
      edits.text.every((w) => typeof w === "string" && w.length <= 1000),
    "Invalid caption edits",
  );
  return {
    format: "derstu",
    version: 1,
    id,
    title: board.title || id,
    width: 1080,
    height: 1920,
    fps,
    frames,
    shots,
    edits,
  };
}

async function snapshot(root, file, manifest, edits) {
  const destination = path.relative(root, file).split(path.sep)[0];
  assert(
    !["public", "src", "assets", "audio", "editor", "captions"].includes(
      destination,
    ),
    "Write archive outside source folders",
  );
  mkdir(path.dirname(file));
  const part = file + "." + randomUUID();
  try {
    save(part + ".json", manifest);
    if (edits) save(part + ".edits", edits);
    await zip(
      "pack",
      root,
      part,
      part + ".json",
      ...(edits ? [part + ".edits"] : []),
    );
    fs.renameSync(part, file);
  } finally {
    remove(part);
    remove(part + ".json");
    remove(part + ".edits");
  }
  return file;
}

export async function pack(root, file, edits) {
  root = path.resolve(root);
  file = path.resolve(file);
  const manifest = root + "/derstu.json";
  if (fs.existsSync(manifest) && json(manifest).version !== 1) {
    inspect(root, edits);
    return snapshot(
      root,
      file,
      { ...json(manifest), version: currentVersion },
      edits,
    );
  }
  const base = temp();
  try {
    const old = description(
      root,
      edits ?? (fs.existsSync(manifest) ? json(manifest).edits : undefined),
    );
    await snapshot(root, base + "/copy.zip", old);
    await zip("unpack", base + "/copy", base + "/copy.zip");
    upgrade(base + "/copy", old);
    restoreV4Tracks(base + "/copy", root);
    return await pack(base + "/copy", file);
  } finally {
    remove(base);
  }
}

export async function unpack(file, root) {
  assert(!fs.existsSync(root), "Choose a new destination folder");
  file = path.resolve(file);
  root = path.resolve(root);
  await zip("unpack", root, file);
  const manifest = json(root + "/derstu.json");
  if (manifest.version === 1) {
    assert.deepEqual(
      manifest,
      description(root, manifest.edits),
      "Manifest does not match project",
    );
    upgrade(root, manifest);
  }
  inspect(root);
  restoreV4Tracks(root);
  const meta = inspect(root);
  ensureFolders(root);
  return meta;
}
export async function validateProject(input) {
  const base = temp();
  try {
    const file = fs.statSync(input).isDirectory()
      ? await pack(path.resolve(input), base + "/input.derstu")
      : path.resolve(input);
    return (await openProject(base, file, true)).meta;
  } finally {
    remove(base);
  }
}
export async function openProject(base, file, preview) {
  const root = base + "/project";
  const meta = await audioLengths(root, await unpack(file, root));
  prepare(root, meta);
  fs.copyFileSync(here + "../runtime/Captions.tsx", root + "/Captions.tsx");
  // Resolve only this installation's dependencies. Never run a package script from an archive.
  fs.symlinkSync(
    path.resolve(here, "../../node_modules"),
    root + "/node_modules",
    process.platform === "win32" ? "junction" : "dir",
  );
  for (const f of [
    "worker.mjs",
    "timeline.mjs",
    "mix.mjs",
    "Composition.jsx",
    "entry.jsx",
  ])
    fs.copyFileSync(here + f, root + "/" + f);
  if (preview) await run(root, process.execPath, ["worker.mjs", "preview"]);
  return { root, meta };
}
export async function exportMovie({ root, meta }, edits, file, log, quality) {
  const output = await audioLengths(root, inspect(root, edits), meta);
  if (quality !== undefined) {
    assert(
      ["high", "balanced", "compact"].includes(quality),
      "Chất lượng xuất không hợp lệ",
    );
    output.settings.crf = { high: 16, balanced: 21, compact: 26 }[quality];
  }
  save(root + "/runtime.json", output);
  await run(root, process.execPath, ["worker.mjs", "render", file], log);
}
export async function direct(input, output) {
  const base = temp();
  try {
    const dir = fs.statSync(input).isDirectory();
    const fileIn = dir
      ? await pack(path.resolve(input), base + "/input.derstu")
      : path.resolve(input);
    const project = await openProject(base, fileIn, false);
    const file = path.resolve(
      output ||
        (dir
          ? path.join(input, "out", project.meta.id + ".mp4")
          : input.slice(0, -7) + ".mp4"),
    );
    assert(
      file.endsWith(".mp4") && !fs.existsSync(file),
      "Choose an unused .mp4 output with --file",
    );
    mkdir(path.dirname(file));
    await exportMovie(project, project.meta.edits, base + "/result.mp4", (s) =>
      process.stdout.write(s),
    );
    fs.copyFileSync(base + "/result.mp4", file, fs.constants.COPYFILE_EXCL);
    console.log(file);
  } finally {
    remove(base);
  }
}
