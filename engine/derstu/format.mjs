import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { v4Layers } from "./v4layers.mjs";
import { audioSettings, endOf } from "./timeline.mjs";
import assert from "node:assert/strict";
import { mkdir, save, json, write } from "../project.mjs";

export const currentVersion = "1.1.0";
const here = fileURLToPath(new URL(".", import.meta.url));
const dependencies = here + "../runtime/template/";
const paths = {
  entry: "src/index.tsx",
  timeline: "timeline.json",
  settings: "settings.json",
  properties: "editor/properties.json",
  overrides: "editor/overrides.json",
  captions: "captions/captions.json",
};
const validId = (x) =>
  typeof x === "string" && /^[A-Za-z0-9][A-Za-z0-9-]{0,79}$/.test(x);
const range = (v, min, max) => Number.isFinite(v) && v >= min && v <= max;
const integer = (v, min, max) => Number.isInteger(v) && range(v, min, max);
const color = (x) => typeof x === "string" && /^#[0-9a-f]{6}$/i.test(x);
const text = (x) => typeof x === "string" && x.length <= 1000;
function geometry(m) {
  assert(validId(m.id) && text(m.name) && m.name.trim(), "Invalid id or name");
  assert(
    integer(m.fps, 1, 120) && integer(m.durationInFrames, 1, 1e7),
    "Invalid fps or durationInFrames",
  );
  for (const v of [m.width, m.height])
    assert(
      integer(v, 2, 8192) && v % 2 === 0,
      "Use even dimensions up to 8192",
    );
}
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
  const { id, title, edits, shots } = old;
  const slug = id.toLowerCase();
  const m = { ...manifest(id, title, 1080, 1920, 30, 1800), preset: "v4" };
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
    audio: [{ id: "mix", src: "audio/mix.wav", start: 0, duration: 1800 }],
  });
  save(root + "/derstu.json", m);
}

function checkControl(c, v) {
  assert(
    c.type === "number"
      ? range(v, c.min, c.max)
      : c.type === "color"
        ? color(v)
        : c.type === "boolean"
          ? typeof v === "boolean"
          : c.type === "text"
            ? text(v)
            : c.type === "select" &&
              Array.isArray(c.options) &&
              c.options.every(text) &&
              c.options.includes(v),
    "Invalid property " + c.key,
  );
}
export function inspect(root, override) {
  const read = (f) => json(root + "/" + f);
  const exists = (f) => {
    const s = fs.lstatSync(root + "/" + f);
    assert(s.isFile() && s.size, "Expected file " + f);
  };
  const m = read("derstu.json");
  assert(
    m.format === "derstu" &&
      ["1.0.0", currentVersion].includes(m.version) &&
      m.engine === "remotion" &&
      m.renderer === "threejs",
    "Unsupported .derstu version or engine",
  );
  geometry(m);
  for (const [k, f] of Object.entries(paths)) {
    assert.equal(m[k], f, "Invalid " + k);
    exists(f);
  }
  exists("src/composition.tsx");
  const supported = json(dependencies + "package.json").dependencies;
  for (const [key, v] of Object.entries(
    read("package.json").dependencies ?? {},
  ))
    assert(supported[key] === v, "Unsupported dependency " + key);
  const v4 = m.preset === "v4";
  const n = m.durationInFrames;
  if (v4)
    assert(
      n === 1800 && m.fps === 30 && m.width === 1080 && m.height === 1920,
      "Invalid V4 preset",
    );
  const {
    scenes,
    audio: originals,
    media = [],
    layers: layerSpecs = [],
  } = read(m.timeline);
  assert(
    Array.isArray(scenes) &&
      scenes.length &&
      Array.isArray(originals) &&
      Array.isArray(media) &&
      Array.isArray(layerSpecs),
    "Invalid timeline",
  );
  const ids = new Set();
  const shots = scenes.map(({ id, start }, i) => {
    assert(
      validId(id) &&
        !ids.has(id) &&
        integer(start, 0, n - 1) &&
        (i ? start > scenes[i - 1].start : start === 0),
      "Invalid scene " + id,
    );
    ids.add(id);
    const dir = "src/scenes/" + id + "/";
    exists(dir + "index.tsx");
    const scene = read(dir + "scene.json");
    assert(scene.id === id && text(scene.name), "Invalid scene.json " + id);
    return { ...scene, start, duration: (scenes[i + 1]?.start ?? n) - start };
  });
  const controls = read(m.properties);
  assert(Array.isArray(controls), "Invalid properties");
  const keys = new Set();
  for (const c of controls) {
    assert(
      validId(c.key) &&
        !keys.has(c.key) &&
        text(c.label) &&
        (!c.group || text(c.group)) &&
        (!c.scene || ids.has(c.scene)),
      "Invalid or duplicate property " + c.key,
    );
    if (c.type === "number")
      assert(
        Number.isFinite(c.min) &&
          Number.isFinite(c.max) &&
          c.min < c.max &&
          Number.isFinite(c.step ?? 1) &&
          (c.step ?? 1) > 0,
        "Invalid slider " + c.key,
      );
    checkControl(c, c.default);
    keys.add(c.key);
  }
  const { words, style = {} } = read(m.captions);
  assert(
    Array.isArray(words) &&
      words.every(
        (w, i) =>
          text(w.w) &&
          text(w.p ?? "") &&
          range(w.s, 0, n / m.fps) &&
          range(w.e, w.s, n / m.fps) &&
          (!i || w.s >= words[i - 1].s),
      ),
    "Invalid captions",
  );
  const settings = read(m.settings);
  assert(
    integer(settings.crf, 0, 51) && [1, 1.5, 2].includes(settings.supersample),
    "Invalid settings",
  );
  const roles = ["music", "voice", "sfx", "ambience", "mix", "audio", "video"];
  const assets = media.filter((a) => a.kind !== "audio");
  for (const a of assets) {
    const pattern =
      a.kind === "image"
        ? /^assets\/images\/(?:[\w-]+\/)*[\w .-]+\.(png|jpg|jpeg|webp)$/i
        : /^assets\/videos\/(?:[\w-]+\/)*[\w .-]+\.(mp4|webm)$/i;
    assert(
      validId(a.id) &&
        !ids.has(a.id) &&
        text(a.name) &&
        pattern.test(a.src) &&
        (a.kind === "image" ||
          (a.kind === "video" && integer(a.duration, 1, 1e7))),
      "Invalid media " + a.id,
    );
    exists(a.src);
    ids.add(a.id);
  }
  const audio = [...originals, ...media.filter((a) => a.kind === "audio")];
  for (const t of audio) {
    assert(
      validId(t.id) &&
        !ids.has(t.id) &&
        typeof t.src === "string" &&
        /^audio\/(?:[\w-]+\/)*[\w .-]+\.(wav|mp3|m4a|ogg|aac|flac)$/i.test(
          t.src,
        ) &&
        (t.name === undefined || text(t.name)) &&
        (t.role === undefined || roles.includes(t.role)),
      "Invalid audio " + t.id,
    );
    ids.add(t.id);
    exists(t.src);
  }
  const tracks = originals.map((t, i) => audioSettings(t, n, i));
  const layers = layerSpecs.map((l) => ({
    start: 0,
    duration: n - (l.start ?? 0),
    hidden: false,
    ...l,
  }));
  const layerKeys = layers
    .filter((l) => l.type === "control")
    .map((l) => l.key);
  for (const key of layerKeys)
    assert(
      controls.some((c) => c.key === key && c.type === "boolean"),
      "Invalid layer control " + key,
    );
  const defaults = Object.fromEntries(controls.map((c) => [c.key, c.default]));
  const overrides = override === undefined ? read(m.overrides) : override;
  assert(
    overrides && typeof overrides === "object" && !Array.isArray(overrides),
    "Invalid overrides",
  );
  const frames = overrides.timelineFrames ?? n;
  assert(
    overrides.timelineFrames !== null &&
      integer(frames, 1, 1e7) &&
      (frames === n || Array.isArray(overrides.clips)),
    "Invalid edited duration",
  );
  const edits = {
    from: 0,
    to: frames - 1,
    volume: 100,
    captions: true,
    y: (style.y ?? 0.8) * 100,
    font: style.font ?? "Arial",
    size: style.size ?? 60,
    color: style.color ?? "#ffffff",
    text: words.map((w) => w.w),
    looks: shots.map(() => ({ zoom: 100, light: 100 })),
    order: shots.map((s) => s.id),
    lengths: shots.map((s) => s.duration),
    tracks,
    layers,
    captionsRemoved: false,
    videoHidden: false,
    musicMuted: false,
    values: {},
    ...overrides,
  };
  assert(
    integer(edits.from, 0, frames - 1) &&
      integer(edits.to, edits.from, frames - 1) &&
      range(edits.volume, 0, 100) &&
      typeof edits.captions === "boolean" &&
      range(edits.y, 0, 100) &&
      text(edits.font) &&
      color(edits.color) &&
      range(edits.size, 1, 1000),
    "Invalid edit settings",
  );
  assert(
    Array.isArray(edits.text) &&
      edits.text.length === words.length &&
      edits.text.every(text),
    "Invalid text",
  );
  assert(
    Array.isArray(edits.looks) &&
      edits.looks.length === shots.length &&
      edits.looks.every(
        (l) => range(l.zoom, 100, 180) && range(l.light, 25, 175),
      ),
    "Invalid shot edits",
  );
  assert(
    Array.isArray(edits.order) &&
      edits.order.length === shots.length &&
      shots.every((s) => edits.order.includes(s.id)),
    "Invalid scene order",
  );
  assert(
    Array.isArray(edits.lengths) &&
      edits.lengths.length === shots.length &&
      edits.lengths.every((l) => integer(l, 1, n)) &&
      edits.lengths.reduce((a, b) => a + b, 0) === n,
    "Invalid scene durations",
  );
  if (v4) {
    assert.deepEqual(
      edits.order,
      shots.map((s) => s.id),
    );
    assert.deepEqual(
      edits.lengths,
      shots.map((s) => s.duration),
    );
  }
  assert(
    [edits.musicMuted, edits.captionsRemoved, edits.videoHidden].every(
      (v) => typeof v === "boolean",
    ),
    "Invalid visibility",
  );
  assert(
    Array.isArray(edits.tracks) &&
      edits.tracks.length <= 512 &&
      edits.tracks.every((t) => t && typeof t === "object"),
    "Invalid audio edits",
  );
  // 1.0 overrides were positional, before audio could be cut or deleted.
  if (edits.tracks.some((t) => !t.sourceId)) {
    assert(
      edits.tracks.length === tracks.length &&
        edits.tracks.every((t) => t.sourceId === undefined),
      "Missing audio sourceId",
    );
    edits.tracks = edits.tracks.map((t, i) => ({ ...tracks[i], ...t }));
  }
  if (edits.captionTimings !== undefined) {
    const cues = edits.captionTimings;
    assert(
      Array.isArray(cues) &&
        cues.length <= words.length &&
        cues.every(
          (w, i) =>
            integer(w.index, 0, words.length - 1) &&
            range(w.s, 0, frames / m.fps) &&
            range(w.e, w.s, frames / m.fps) &&
            (!i || (w.index > cues[i - 1].index && w.s >= cues[i - 1].s)),
        ),
      "Invalid caption timings",
    );
  } else
    assert(
      words.every((w) => w.e <= frames / m.fps),
      "Captions exceed edited duration",
    );
  const checkTime = (item, used, limit = frames) => {
    assert(
      validId(item.id) &&
        !used.has(item.id) &&
        integer(item.start, 0, limit - 1) &&
        integer(item.duration, 1, limit - item.start),
      "Invalid clip timing or id " + item.id,
    );
    used.add(item.id);
  };
  const checkAudio = (list, limit) => {
    const used = new Set();
    for (const t of list) {
      checkTime(t, used, limit);
      const head = t.fadeHead ?? 0,
        tail = t.fadeTail ?? 0;
      assert(
        audio.some((a) => a.id === t.sourceId) &&
          (t.role === undefined || roles.includes(t.role)) &&
          integer(t.trim, 0, 1e7) &&
          integer(t.offset, 0, 1e7) &&
          integer(head, 0, t.offset) &&
          integer(tail, 0, 1e7) &&
          integer(t.fadeIn, 0, t.duration + head + tail) &&
          integer(t.fadeOut, 0, t.duration + head + tail) &&
          range(t.volume, 0, 100) &&
          typeof t.loop === "boolean" &&
          typeof t.muted === "boolean",
        "Invalid audio edits " + t.id,
      );
    }
  };
  checkAudio(tracks, n);
  checkAudio(edits.tracks);
  if (edits.clips !== undefined) {
    assert(
      Array.isArray(edits.clips) && edits.clips.length <= 10000,
      "Invalid video track",
    );
    const used = new Set();
    let next = 0;
    for (const c of edits.clips) {
      checkTime(c, used);
      const src = shots.find((s) => s.id === c.sourceId);
      assert(
        src &&
          c.start >= next &&
          integer(c.span, 1, edits.timelineFrames === undefined ? n : 1e7) &&
          integer(c.offset, 0, c.span - c.duration) &&
          (!v4 || c.span === src.duration) &&
          range(c.zoom, 100, 180) &&
          range(c.light, 25, 175) &&
          typeof c.hidden === "boolean",
        "Invalid video clip " + c.id,
      );
      next = endOf(c);
    }
  }
  const checkLayers = (list, limit) => {
    assert(Array.isArray(list) && list.length <= 512, "Invalid layers");
    const used = new Set();
    for (const l of list) {
      checkTime(l, used, limit);
      assert(typeof l.hidden === "boolean", "Invalid visibility " + l.id);
      if (l.type === "control") {
        assert(
          layerKeys.includes(l.key) && (l.name === undefined || text(l.name)),
          "Unknown bound layer " + l.key,
        );
        continue;
      }
      assert(
        range(l.x, 0, 100) &&
          range(l.y, 0, 100) &&
          range(l.width, 1, 300) &&
          range(l.opacity, 0, 100) &&
          range(l.rotation, -180, 180),
        "Invalid layer transform " + l.id,
      );
      if (l.type === "text") {
        assert(
          text(l.text) &&
            text(l.font) &&
            color(l.color) &&
            color(l.backgroundColor) &&
            range(l.size, 1, 1000) &&
            ["left", "center", "right"].includes(l.align) &&
            [l.bold, l.italic, l.background, l.shadow].every(
              (x) => typeof x === "boolean",
            ),
          "Invalid text layer " + l.id,
        );
      } else {
        const asset = assets.find((a) => a.id === l.sourceId);
        assert(
          asset &&
            asset.kind === l.type &&
            integer(l.offset, 0, 1e7) &&
            (asset.kind !== "video" || l.offset + l.duration <= asset.duration),
          "Invalid media layer " + l.id,
        );
      }
    }
  };
  checkLayers(layers, n);
  checkLayers(edits.layers);
  assert(
    edits.values &&
      typeof edits.values === "object" &&
      !Array.isArray(edits.values),
  );
  for (const key of Object.keys(overrides))
    assert(
      [
        "from",
        "to",
        "volume",
        "captions",
        "y",
        "font",
        "size",
        "color",
        "text",
        "looks",
        "order",
        "lengths",
        "timelineFrames",
        "captionTimings",
        "tracks",
        "layers",
        "clips",
        "musicMuted",
        "captionsRemoved",
        "videoHidden",
        "values",
      ].includes(key),
      "Unknown edit " + key,
    );
  for (const [k, v] of Object.entries(edits.values)) {
    assert(keys.has(k), "Unknown property " + k);
    checkControl(
      controls.find((c) => c.key === k),
      v,
    );
  }
  return {
    ...m,
    v4,
    frames,
    title: m.name,
    shots,
    controls,
    defaults,
    audio,
    media,
    layerKeys,
    sourceLayers: layers,
    words,
    style,
    settings,
    edits,
  };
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
