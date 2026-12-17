// A V4 mix has already passed through loudnorm. Reuse the original score and
// effects only if their sum with the voice matches that master. Never try to
// separate arbitrary mixed music by filtering the user's recording.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { json, save, mkdir } from "../project.mjs";
import { audioSettings } from "./timeline.mjs";
import { validateSound } from "../story/editorial.mjs";

const rate = 48000;
const decodedTrackBudget = 72 * 1024 * 1024;
const scoreScript = fileURLToPath(
  new URL("../voice-direction/score.py", import.meta.url),
);
const regular = (f) => fs.lstatSync(f, { throwIfNoEntry: false })?.isFile();
function samples(file, seconds, channels = 2) {
  const bytesExpected = Math.round(seconds * rate) * channels * 4;
  if (bytesExpected > decodedTrackBudget)
    throw Error("Source exceeds the stem restoration memory budget");
  const bytes = execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-nostdin",
      "-f",
      "wav",
      "-i",
      file,
      "-t",
      String(seconds + 0.1),
      "-ar",
      String(rate),
      "-ac",
      String(channels),
      "-f",
      "f32le",
      "pipe:1",
    ],
    { maxBuffer: bytesExpected + 1024 * 1024 },
  );
  if (bytes.length !== bytesExpected)
    throw Error("Unexpected source duration");
  return new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
}
function writeStereo(file, data) {
  mkdir(path.dirname(file));
  const header = Buffer.alloc(44);
  header.write("RIFF");
  header.writeUInt32LE(36 + data.byteLength, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(2, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 4, 28);
  header.writeUInt16LE(4, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(data.byteLength, 40);
  fs.writeFileSync(file, header);
  fs.appendFileSync(file, Buffer.from(data.buffer));
}

function calibrated(master, voice, score, effects) {
  const voiceOut = new Int16Array(master.length),
    musicOut = new Int16Array(master.length),
    fxOut = new Int16Array(master.length);
  let power = 0,
    residual = 0,
    background = 0;
  // Estimate the common stereo gain over 1 ms, then assign the rounding
  // remainder to the dialogue so the PCM tracks sum to the exact master.
  const step = (2 * rate) / 1000;
  for (let i = 0; i < master.length; i += step) {
    const end = Math.min(i + step, master.length);
    let dot = 0,
      norm = 0;
    for (let j = i; j < end; j++) {
      const x = voice[j >> 1] + score[j] + effects[j];
      norm += x * x;
      dot += master[j] * x;
    }
    const gain = norm < 1e-12 ? 0 : Math.min(8, Math.max(0, dot / norm));
    for (let j = i; j < end; j++) {
      const a = Math.round(32768 * gain * score[j]),
        b = Math.round(32768 * gain * effects[j]);
      const c = Math.round(32768 * master[j]) - a - b;
      if (
        !Number.isFinite(c) ||
        Math.max(a, b, c) > 32767 ||
        Math.min(a, b, c) < -32768
      )
        throw Error("Clipped stem");
      musicOut[j] = a;
      fxOut[j] = b;
      voiceOut[j] = c;
      power += master[j] ** 2;
      background += (gain * (score[j] + effects[j])) ** 2;
      residual += (c / 32768 - gain * voice[j >> 1]) ** 2;
    }
  }
  if (!(
    power > 0 &&
    background > 0 &&
    residual < power * 1e-5 &&
    residual < background * 0.0025
  ))
    throw Error("Stems do not match the mix");
  return [voiceOut, musicOut, fxOut];
}

// Older archives include the deterministic score inputs but no work/ folder.
// Only run the plugin's own generator, in a fresh folder, with bounded inputs.
function regenerate(root, slug, voice, seconds) {
  const src = root + "/src/films/" + slug;
  if (
    !["clock", "music", "score"].every((k) => regular(src + "/" + k + ".json"))
  )
    return null;
  const { lines } = json(src + "/clock.json");
  const {
    production: { audio },
  } = json(root + "/src/style.json");
  const effects = json(src + "/score.json"),
    music = json(src + "/music.json");
  if (
    !Array.isArray(lines) ||
    !lines.length ||
    lines.length > 2000 ||
    !lines.every(
      (v, i) =>
        Number.isFinite(v) && v >= 0 && v < seconds && (!i || v >= lines[i - 1]),
    ) ||
    !Array.isArray(effects) ||
    effects.length > 500 ||
    !music ||
    ![
      audio.non_voice_start_db_vs_voice,
      music.lufs ?? audio.integrated_lufs,
      music.peak ?? audio.true_peak_ceiling_dbtp,
    ].every((v) => Number.isFinite(v) && v >= -100 && v <= 10)
  )
    return null;
  validateSound({ effects, music }, lines.length);
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "derstu-score-"));
  try {
    mkdir(cwd + "/public/" + slug);
    mkdir(cwd + "/src/films/" + slug);
    fs.copyFileSync(voice, cwd + "/public/" + slug + "/voice.wav");
    save(cwd + "/src/style.json", { production: { audio } });
    for (const [name, data] of Object.entries({
      clock: { lines },
      music,
      score: effects,
    }))
      save(cwd + "/src/films/" + slug + "/" + name + ".json", data);
    const python = process.env.STUDIO_PYTHON || "python3";
    execFileSync(python, ["-I", scoreScript, slug, "--stems-only"], {
      cwd,
      stdio: "pipe",
      timeout: 45000,
    });
    return ["score", "effects"].map((k) =>
      samples(cwd + "/work/" + slug + "/" + k + ".wav", seconds),
    );
  } finally {
    fs.rmSync(cwd, { recursive: true, force: true });
  }
}

export function restoreV4Tracks(root, source) {
  const m = json(root + "/derstu.json");
  if (m.preset !== "v4" || !/^[A-Za-z][A-Za-z0-9]{0,47}$/.test(m.id)) return;
  const seconds = m.durationInFrames / m.fps;
  const timeline = json(root + "/timeline.json");
  const original = timeline.audio?.[0];
  if (
    timeline.audio?.length !== 1 ||
    original?.src !== "audio/mix.wav" ||
    original.id !== "mix"
  )
    return;
  const edits = json(root + "/editor/overrides.json");
  if (
    edits.tracks &&
    (edits.tracks.length !== 1 ||
      (edits.tracks[0].sourceId && edits.tracks[0].sourceId !== "mix"))
  )
    return;
  const slug = m.id.toLowerCase(),
    voice = root + "/assets/v4/" + slug + "/voice.wav";
  if (!regular(voice) || !regular(root + "/audio/mix.wav")) return;
  const files = ["score", "effects"].map(
    (x) => source + "/work/" + slug + "/" + x + ".wav",
  );
  let stems;
  try {
    const master = samples(root + "/audio/mix.wav", seconds),
      speech = samples(voice, seconds, 1);
    const parts =
      source && files.every(regular)
        ? files.map((f) => samples(f, seconds))
        : regenerate(root, slug, voice, seconds);
    if (!parts) return;
    stems = calibrated(master, speech, ...parts);
  } catch {
    // Optional dependency or source missing, or a different mastering chain.
    // Preserve a perfectly valid single-track edit instead of guessing.
    return;
  }
  const roles = ["voice", "music", "sfx"];
  timeline.audio = roles.map((role, i) => {
    const src = "audio/" + role + "/v4-" + role + ".wav";
    writeStereo(root + "/" + src, stems[i]);
    return { ...original, id: role, role, src };
  });
  if (edits.tracks) {
    edits.tracks = roles.map((role, i) => ({
      ...audioSettings(original, m.durationInFrames, i),
      ...edits.tracks[0],
      sourceId: role,
      id: "track-" + role,
    }));
    save(root + "/editor/overrides.json", edits);
  }
  save(root + "/timeline.json", timeline);
}
