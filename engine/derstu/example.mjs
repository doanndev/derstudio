// A self-contained, editable project for the Studio start screen.
import fs from "node:fs";
import { create } from "./format.mjs";
import { textLayer } from "./timeline.mjs";
import { json, save, write, mkdir } from "../project.mjs";

function sound(file, duration, sample) {
  const rate = 48000,
    count = duration * rate;
  const wav = Buffer.alloc(44 + count * 2);
  wav.write("RIFF");
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(count * 2, 40);
  for (let i = 0; i < count; i++)
    wav.writeInt16LE(Math.round(sample(i / rate) * 32767), 44 + i * 2);
  fs.writeFileSync(file, wav);
}
function score(root) {
  const wave = (t, hz) => Math.sin(2 * Math.PI * hz * t);
  const scale = [
    293.66, 440, 554.37, 659.25, 493.88, 440, 329.63, 277.18, 246.94, 369.99,
    440, 587.33, 493.88, 440, 369.99, 293.66,
  ];
  sound(root + "/audio/music/keys.wav", 8, (t) => {
    const n = Math.floor(t * 2);
    let v = 0;
    for (let i = Math.max(0, n - 4); i <= n; i++) {
      const x = t - i * 0.5,
        f = scale[i];
      const envelope = Math.min(1, x * 85) * Math.exp(-3 * x);
      v +=
        envelope *
        (wave(x, f) * 0.19 + wave(x, 2 * f) * 0.05 + wave(x, f * 0.5) * 0.12);
    }
    return v;
  });
  sound(root + "/audio/sfx/chime.wav", 1, (t) => {
    const env = Math.min(t * 200, 1) * Math.exp(-6 * t);
    return (
      env * (0.2 * wave(t, 880) + 0.14 * wave(t, 1320) + 0.07 * wave(t, 2244))
    );
  });
  return [
    {
      id: "keys",
      name: "Phím đàn",
      role: "music",
      src: "audio/music/keys.wav",
      volume: 66,
      fadeIn: 6,
      fadeOut: 26,
    },
    {
      id: "chime",
      name: "Chuông",
      role: "sfx",
      src: "audio/sfx/chime.wav",
      start: 96,
      duration: 24,
      fadeOut: 4,
    },
  ];
}

export function createExample(dir) {
  const setup = { root: dir, width: 960, height: 540, fps: 24, seconds: 8 };
  const root = create("DerstuTimeline", setup);
  const manifest = json(root + "/derstu.json");
  save(root + "/derstu.json", { ...manifest, name: "Quỹ đạo · Dự án mẫu" });
  fs.copyFileSync(
    new URL("./example/Orbit.tsx", import.meta.url),
    root + "/src/shared/Orbit.tsx",
  );
  const layers = json(root + "/timeline.json").layers;
  layers[1].name = "Vật thể";
  layers.splice(1, 0, {
    id: "rings",
    name: "Vòng quỹ đạo",
    type: "control",
    key: "orbits",
  });
  const controls = json(root + "/editor/properties.json");
  for (const c of controls) {
    if (c.key === "x") c.default = 2.22;
    if (c.key === "tint") c.default = "#433278";
    if (c.key === "intensity") c.default = 55;
    if (c.group === "Nhân vật") c.group = "Vật thể";
    if (c.key === "characterVisible") c.label = "Hiện vật thể";
  }
  controls.push({
    group: "VFX",
    key: "orbits",
    type: "boolean",
    label: "Hiện quỹ đạo",
    default: true,
  });
  save(root + "/editor/properties.json", controls);
  const scenes = ["Quỹ đạo", "Giao điểm"].map((name, i) => {
    const id = "scene-00" + (i + 1),
      start = 96 * i;
    const folder = root + "/src/scenes/" + id;
    mkdir(folder);
    write(
      folder + "/index.tsx",
      'export {default} from "../../shared/Orbit";\n',
    );
    save(folder + "/scene.json", { id, name });
    layers.push({
      ...textLayer({ ...setup, frames: 192 }, start),
      id: "title-" + i,
      text: name,
      duration: 96,
      x: 26,
      y: 50,
      width: 38,
      align: "left",
      size: 57,
      font: "Arial",
      color: i ? "#ffe0c3" : "#c3f5ef",
    });
    return { id, start };
  });
  save(root + "/timeline.json", { scenes, layers, audio: score(root) });
  return root;
}
