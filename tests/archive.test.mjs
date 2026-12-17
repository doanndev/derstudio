import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { create, inspect } from "../engine/derstu/format.mjs";
import { pack, remove, temp, unpack } from "../engine/derstu/project.mjs";

const scripts = fileURLToPath(new URL("../engine/", import.meta.url));
const py = (...args) =>
  execFileSync("python3", ["-I", ...args], { stdio: "pipe" });
test("extractor rejects traversal, case collisions and executable root files", (t) => {
  const base = temp();
  t.after(() => remove(base));
  for (const [i, name] of [
    "../escaped",
    "src/../../escaped",
    "src/TEST",
    "scripts/install.js",
    "public/.env",
    "src/node_modules/x",
  ].entries()) {
    const file = base + "/test.zip";
    py(
      "-c",
      "import zipfile,sys;z=zipfile.ZipFile(sys.argv[1],'w');z.writestr('derstu.json','{}');z.writestr('src/test','');z.writestr(sys.argv[2],'bad');z.close()",
      file,
      name,
    );
    assert.throws(() =>
      py(scripts + "derstu/archive.py", "unpack", base + "/out" + i, file),
    );
    assert(!fs.existsSync(base + "/escaped"));
  }
});

test("V4 archives retain their full duration without a preset time limit", async (t) => {
  const base = temp();
  t.after(() => remove(base));
  const root = create("LongV4", { root: base });
  const manifestPath = path.join(root, "derstu.json");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  manifest.preset = "v4";
  for (const frames of [240, 1801, 18000, 10000001]) {
    fs.writeFileSync(
      manifestPath,
      JSON.stringify({ ...manifest, durationInFrames: frames }),
    );
    const file = path.join(base, `${frames}.derstu`);
    await pack(root, file);
    const opened = await unpack(file, path.join(base, `opened-${frames}`));
    assert.equal(opened.frames, frames);
    assert.equal(opened.shots[0].duration, frames);
    assert.equal(opened.edits.to, frames - 1);
  }
});

test("native schema, independent clock, multiple tracks and non-destructive edits", async (t) => {
  const base = temp();
  t.after(() => remove(base));
  const root = create("Native", {
    root: base,
    seconds: 2.5,
    width: 640,
    height: 360,
    fps: 24,
  });
  const put = (f, v) => fs.writeFileSync(root + "/" + f, JSON.stringify(v));
  const clone = root + "/src/scenes/b";
  fs.cpSync(root + "/src/scenes/scene-001", clone, { recursive: true });
  put("src/scenes/b/scene.json", { name: "Second", id: "b" });
  const scenes = [
    { id: "scene-001", start: 0 },
    { id: "b", start: 30 },
  ];
  const audio = ["music", "sfx"].map((id, i) => ({
    id,
    src: "audio/" + id + "/tone.wav",
    start: i * 5,
    loop: true,
    fadeOut: 4,
  }));
  for (const a of audio)
    execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "sine=duration=0.1",
      root + "/" + a.src,
    ]);
  put("timeline.json", { scenes, audio });
  const meta = inspect(root);
  assert.equal(meta.frames, 60);
  assert.deepEqual(inspect(root, { tracks: [] }).edits.tracks, []);
  const edits = {
    ...meta.edits,
    values: { fov: 68, enabled: false, tint: "#ddff44" },
    order: ["b", "scene-001"],
    lengths: [25, 35],
  };
  edits.tracks[1].volume = 38;
  await pack(
    path.relative(process.cwd(), root),
    path.relative(process.cwd(), base + "/native.derstu"),
    edits,
  );
  const opened = await unpack(base + "/native.derstu", base + "/unpacked");
  assert.deepEqual(opened.edits, edits);
  assert.deepEqual(
    JSON.parse(fs.readFileSync(root + "/editor/overrides.json")),
    {},
  );
  assert.deepEqual(
    fs.readFileSync(clone + "/index.tsx"),
    fs.readFileSync(base + "/unpacked/src/scenes/b/index.tsx"),
  );
  for (const changes of [
    { lengths: [1, 1] },
    { order: ["b", "b"] },
    { values: { fov: 999 } },
    { values: { unknown: true } },
    { values: { enabled: 42 } },
    { tracks: [{ ...edits.tracks[0], sourceId: "missing" }] },
    { to: 60 },
  ])
    assert.throws(() => inspect(root, { ...edits, ...changes }));
  put("timeline.json", {
    scenes,
    audio: [{ id: "escape", src: "audio/../file.wav" }],
  });
  assert.throws(() => inspect(root), /Invalid audio/);
  put("timeline.json", { scenes: [scenes[0], scenes[0]], audio: [] });
  assert.throws(() => inspect(root), /Invalid scene/);
});
