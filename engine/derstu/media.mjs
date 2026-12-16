import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { json, save, mkdir } from "../project.mjs";
import { inspect } from "./format.mjs";

const run = promisify(execFile);
const inputOptions = [
  "-v",
  "error",
  "-protocol_whitelist",
  "file,pipe",
  "-format_whitelist",
  "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,mp3,wav,ogg,flac,aac,image2,image2pipe,png_pipe,jpeg_pipe,webp_pipe",
];
const maxBytes = 512 * 1024 * 1024;

// Audio duration on the timeline may exceed the source (e.g. a loop).
// Measure the source separately so a trim cannot start after its last sample.
export async function audioLengths(root, meta, previous) {
  const known = new Map(
    (previous?.audio ?? []).map((a) => [a.src, a.sourceFrames]),
  );
  const pending = [...new Set(meta.audio.map((a) => a.src))].filter(
    (src) => !known.has(src),
  );
  async function next() {
    while (pending.length) {
      const src = pending.pop();
      try {
        const { stdout } = await run(
          "ffprobe",
          [
            ...inputOptions,
            "-select_streams",
            "a:0",
            "-show_entries",
            "stream=codec_type,duration:format=duration",
            "-of",
            "json",
            path.join(root, src),
          ],
          { timeout: 20000 },
        );
        const info = JSON.parse(stdout);
        const stream = info.streams?.[0];
        if (!stream) throw Error();
        const duration = Number(stream.duration ?? info.format?.duration);
        if (Number.isFinite(duration) && duration > 0)
          known.set(src, Math.max(1, Math.round(duration * meta.fps)));
      } catch {
        throw Error("Không đọc được nguồn tiếng " + src);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(pending.length, 4) }, next));
  for (const a of meta.audio) a.sourceFrames = known.get(a.src);
  for (const t of meta.edits.tracks) {
    const a = meta.audio.find((a) => a.id === t.sourceId);
    if (t.trim >= a.sourceFrames)
      throw Error("Mốc bỏ đầu vượt nguồn tiếng " + a.src);
  }
  return meta;
}

export async function audioPeaks(root, src, fps) {
  const file = path.join(root, src);
  const { stdout } = await run(
    "ffmpeg",
    [
      ...inputOptions,
      "-i",
      file,
      "-t",
      "1800",
      "-vn",
      "-ac",
      "1",
      "-ar",
      "4000",
      "-f",
      "s16le",
      "pipe:1",
    ],
    { encoding: "buffer", maxBuffer: 16 * 1024 * 1024, timeout: 30000 },
  );
  const count = stdout.length / 2,
    bins = Math.min(2400, count);
  if (!bins) throw Error("Không có âm thanh");
  const peaks = new Array(bins).fill(0);
  let max = 1;
  for (let i = 0; i < count; i++) {
    const k = Math.floor((i * bins) / count);
    const value = Math.abs(stdout.readInt16LE(i * 2));
    if (value > peaks[k]) peaks[k] = value;
    max = Math.max(max, value);
  }
  return {
    frames: (count * fps) / 4000,
    peaks: peaks.map((v) => Math.round(100 * Math.sqrt(v / max))),
  };
}

function sizeOfProject(root) {
  let size = 0;
  for (const p of ["src", "assets", "audio", "public", "editor", "captions"]) {
    const dir = path.join(root, p);
    if (!fs.existsSync(dir)) continue;
    for (const file of fs.readdirSync(dir, {
      recursive: true,
      withFileTypes: true,
    })) {
      if (file.isFile())
        size += fs.statSync(path.join(file.parentPath, file.name)).size;
    }
  }
  return size;
}

export async function importMedia(current, file, name, role) {
  const { root, meta } = current;
  if (!name || name.length > 256) throw Error("Tên tệp không hợp lệ");
  name = path.basename(name);
  const ext = path.extname(name).toLowerCase();
  const kind = [".png", ".jpg", ".jpeg", ".webp"].includes(ext)
    ? "image"
    : [".mp4", ".webm", ".mov", ".m4v"].includes(ext)
      ? "video"
      : [".wav", ".mp3", ".m4a", ".aac", ".ogg", ".flac"].includes(ext)
        ? "audio"
        : null;
  if (!kind)
    throw Error(
      "Hãy chọn ảnh PNG, JPG, WebP, video MP4, MOV, WebM hoặc tệp âm thanh.",
    );
  if (!["music", "sfx", "voice", "ambience"].includes(role)) role = "music";
  let info;
  try {
    const { stdout } = await run(
      "ffprobe",
      [
        ...inputOptions,
        "-show_entries",
        "format=duration:stream=codec_type,width,height,duration",
        "-of",
        "json",
        file,
      ],
      { timeout: 20000 },
    );
    info = JSON.parse(stdout);
  } catch {
    throw Error("Không đọc được tệp. Hãy kiểm tra lại định dạng.");
  }
  const video = info.streams?.find((s) => s.codec_type === "video");
  const audio = info.streams?.find((s) => s.codec_type === "audio");
  if (kind !== "audio" && (!video || video.width * video.height > 50000000))
    throw Error("Kích thước ảnh hoặc video không hợp lệ");
  if (kind === "audio" && !audio) throw Error("Tệp không có âm thanh");
  const seconds = Number(
    info.format?.duration ?? video?.duration ?? audio?.duration,
  );
  if (
    kind !== "image" &&
    (!Number.isFinite(seconds) || seconds <= 0 || seconds > 1800)
  )
    throw Error("Chọn tệp có thời lượng từ một khung hình đến 30 phút.");
  const duration = Math.max(1, Math.round(seconds * meta.fps));
  const id = "asset-" + randomUUID().slice(0, 12);
  const additions = [];
  let budget = maxBytes - sizeOfProject(root) - 1048576;
  const timeline = path.join(root, "timeline.json");
  const previous = fs.readFileSync(timeline);
  async function convert(item, options) {
    const out = path.join(root, item.src);
    mkdir(path.dirname(out));
    additions.push(item);
    if (budget <= 0) throw Error("Dự án vượt giới hạn 512 MiB.");
    await run(
      "ffmpeg",
      [
        ...inputOptions,
        "-nostdin",
        "-i",
        file,
        "-map_metadata",
        "-1",
        ...options,
        "-fs",
        String(budget + 1),
        out,
      ],
      { timeout: 300000 },
    );
    budget -= fs.statSync(out).size;
    if (budget <= 0) throw Error("Dự án vượt giới hạn 512 MiB.");
    const pub = path.join(root, "static", item.src);
    mkdir(path.dirname(pub));
    fs.linkSync(out, pub);
  }
  try {
    if (kind === "image")
      await convert({ kind, id, name, src: "assets/images/" + id + ".png" }, [
        "-frames:v",
        "1",
        "-an",
        "-vf",
        "scale=w='min(4096,iw)':h='min(4096,ih)':force_original_aspect_ratio=decrease",
      ]);
    if (kind === "video")
      await convert(
        { kind, id, name, duration, src: "assets/videos/" + id + ".mp4" },
        [
          "-an",
          "-vf",
          "fps=" +
            meta.fps +
            ",scale=w='min(3840,iw)':h='min(3840,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
          "-c:v",
          "libx264",
          "-preset",
          "veryfast",
          "-crf",
          "16",
          "-pix_fmt",
          "yuv420p",
          "-movflags",
          "+faststart",
        ],
      );
    if (kind !== "image" && audio) {
      const key = kind === "audio" ? id : id + "-sound";
      await convert(
        {
          kind: "audio",
          id: key,
          name,
          duration,
          role: kind === "audio" ? role : "video",
          src:
            "audio/" + (kind === "audio" ? role : "video") + "/" + key + ".wav",
        },
        ["-vn", "-ac", "2", "-ar", "48000", "-c:a", "pcm_s16le"],
      );
    }
    const data = json(timeline);
    save(timeline, { ...data, media: [...(data.media ?? []), ...additions] });
    current.meta = await audioLengths(root, inspect(root, meta.edits), meta);
    for (const asset of additions)
      if (asset.kind === "audio")
        asset.sourceFrames = current.meta.audio.find(
          (a) => a.id === asset.id,
        ).sourceFrames;
    return additions;
  } catch (error) {
    fs.writeFileSync(timeline, previous);
    for (const a of additions)
      for (const dir of [root, root + "/static"])
        fs.rmSync(path.join(dir, a.src), { force: true });
    throw error;
  }
}
