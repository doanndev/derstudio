import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { v4Layers } from "./v4layers.mjs";
import assert from "node:assert/strict";
import { mkdir, save, json, write } from "../project.mjs";

import { currentVersion, geometry, inspectProject, paths } from "./schema.mjs";
export { currentVersion };
const here = fileURLToPath(new URL(".", import.meta.url));
const dependencies = here + "../runtime/template/";
function manifest(id, name, width, height, fps, durationInFrames) {
  const m = {
    format: "derstu",
    version: currentVersion,
    id,
    name,
    engine: "remotion",
    renderer: "threejs",
    width,
    height,
    fps,
    durationInFrames,
    ...paths,
  };
  geometry(m);
  return m;
}
const dirs = [
  "audio/voice",
  "audio/music",
  "audio/sfx",
  "audio/ambience",
  "assets/images",
  "assets/videos",
  "assets/models",
  "assets/textures",
  "assets/fonts",
  "src/scenes",
  "src/characters",
  "src/cameras",
  "src/environments",
  "src/vfx",
  "src/shared",
  "captions",
  "editor",
];
export function ensureFolders(root) {
  for (const dir of dirs) mkdir(root + "/" + dir);
}
export function create(id, v) {
  const fps = Number(v.fps ?? 30);
  const m = manifest(
    id,
    id,
    Number(v.width ?? 1080),
    Number(v.height ?? 1920),
    fps,
    Math.round(Number(v.seconds ?? 10) * fps),
  );
  const root = path.resolve(v.root ?? "productions", id.toLowerCase());
  mkdir(path.dirname(root));
  fs.mkdirSync(root);
  fs.cpSync(here + "template", root, { recursive: true });
  ensureFolders(root);
  for (const file of ["package.json", "package-lock.json", "tsconfig.json"])
    fs.copyFileSync(dependencies + file, root + "/" + file);
  const pkg = json(root + "/package.json");
  pkg.scripts = { typecheck: "tsc --noEmit" };
  pkg.description = "Derstu Project · " + id;
  save(root + "/package.json", pkg);
  save(root + "/derstu.json", m);
  return root;
}

// Conversion runs only in an isolated copy. Preserve V4's absolute frame clock.
export function upgrade(root, old) {
  const { id, title, edits, shots, fps, frames } = old;
  const slug = id.toLowerCase();
  const m = { ...manifest(id, title, 1080, 1920, fps, frames), preset: "v4" };
  for (const d of dirs) mkdir(root + "/" + d);
  const template = here + "template/";
  for (const f of [
    "src/index.tsx",
    "src/composition.tsx",
    "src/shared/types.ts",
  ])
    fs.copyFileSync(template + f, root + "/" + f);
  save(root + "/settings.json", {
    crf: 16,
    supersample: json(root + "/job.json").supersample ?? 1,
  });
  const clock = json(root + "/src/films/" + slug + "/clock.json");
  save(root + "/captions/captions.json", {
    words: clock.words,
    style: json(root + "/src/style.json").production.captionStyle,
  });
  const { code, controls, layers } = v4Layers(root, id);
  save(root + "/editor/properties.json", controls);
  save(root + "/editor/overrides.json", edits);
  const scenes = shots.map((s, i) => {
    const key = "scene-" + String(i + 1).padStart(3, "0");
    const dir = root + "/src/scenes/" + key;
    mkdir(dir);
    save(dir + "/scene.json", { id: key, name: s.name, set: s.set });
    write(
      dir + "/index.tsx",
      'export {default} from "../../shared/V4Scene";\n',
    );
    return { id: key, start: s.start };
  });
  write(root + "/src/shared/V4Scene.tsx", code);
  fs.renameSync(root + "/public/" + slug + "/mix.wav", root + "/audio/mix.wav");
  fs.renameSync(root + "/public", root + "/assets/v4");
  save(root + "/timeline.json", {
    scenes,
    layers,
    audio: [{ id: "mix", src: "audio/mix.wav", start: 0, duration: frames }],
  });
  save(root + "/derstu.json", m);
}

export function inspect(root, override) {
  return inspectProject({
    read: (file) => json(root + "/" + file),
    exists(file) {
      const info = fs.lstatSync(root + "/" + file);
      assert(info.isFile() && info.size, "Expected file " + file);
    },
    supported: json(dependencies + "package.json").dependencies,
  }, override);
}

// Materialize only browser-facing files. Neither build output nor dependencies are archived.
export function prepare(root, meta) {
  save(root + "/runtime.json", meta);
  const modules = meta.shots.map(
    (s, i) => "import S" + i + ' from "./src/scenes/' + s.id + '/index";',
  );
  write(
    root + "/registry.js",
    modules.join("\n") +
      "\nexport default [" +
      modules.map((_, i) => "S" + i).join(",") +
      "];\n",
  );
  mkdir(root + "/static");
  for (const name of ["assets", "audio", "public"])
    if (fs.existsSync(root + "/" + name))
      fs.cpSync(
        root + "/" + name,
        root + "/static/" + (name === "public" ? "" : name),
        { recursive: true },
      );
  if (meta.v4)
    fs.cpSync(root + "/assets/v4", root + "/static", { recursive: true });
}
