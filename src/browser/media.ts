import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  Conversion,
  Input,
  Output,
  WavOutputFormat,
} from "mediabunny";

const mime: Record<string, string> = {
  mp4: "video/mp4",
  webm: "video/webm",
  wav: "audio/wav",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  aac: "audio/aac",
  ogg: "audio/ogg",
  flac: "audio/flac",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  ttf: "font/ttf",
  woff: "font/woff",
  woff2: "font/woff2",
  glb: "model/gltf-binary",
  hdr: "application/octet-stream",
};
export const mimeFor = (name: string) =>
  mime[name.split(".").at(-1)?.toLowerCase() ?? ""] ??
  "application/octet-stream";
export const secondsToFrames = (seconds: number, fps: number) =>
  Math.max(1, Math.round(seconds * fps));

export async function sourceFrames(file: Blob, fps: number) {
  using input = new Input({
    source: new BlobSource(file),
    formats: ALL_FORMATS,
  });
  const track = await input.getPrimaryAudioTrack();
  const seconds = track && (await track.computeDuration());
  if (!seconds || !Number.isFinite(seconds))
    throw Error("Không đọc được nguồn tiếng.");
  return secondsToFrames(seconds, fps);
}

export async function waveform(url: string, fps: number) {
  const audio = await fetch(url).then((r) => r.arrayBuffer());
  const decoded = await new OfflineAudioContext(1, 1, 8000).decodeAudioData(
    audio,
  );
  const samples = decoded.getChannelData(0);
  const bins = Math.min(2400, samples.length);
  const peaks = Array<number>(bins).fill(0);
  let max = 1e-5;
  for (let i = 0; i < samples.length; i++) {
    const k = Math.floor((i * bins) / samples.length);
    const value = Math.abs(samples[i]);
    peaks[k] = Math.max(peaks[k], value);
    max = Math.max(max, value);
  }
  return {
    peaks: peaks.map((v) => (v * 100) / max),
    frames: secondsToFrames(decoded.duration, fps),
  };
}

export async function identifyMedia(file: File, fps: number) {
  const ext = file.name.split(".").at(-1)?.toLowerCase() ?? "";
  const type = mimeFor(file.name);
  if (type.startsWith("image/")) {
    const bitmap = await createImageBitmap(file);
    const { width, height } = bitmap;
    bitmap.close();
    if (width * height > 50_000_000) throw Error("Ảnh quá lớn.");
    return { kind: "image", ext, width, height } as const;
  }
  if (!type.startsWith("video/") && !type.startsWith("audio/"))
    throw Error("Chọn ảnh PNG, JPG, WebP, video MP4, WebM hoặc tệp âm thanh.");
  using input = new Input({
    source: new BlobSource(file),
    formats: ALL_FORMATS,
  });
  const video = type.startsWith("video/")
    ? await input.getPrimaryVideoTrack()
    : null;
  const audio = await input.getPrimaryAudioTrack();
  const track = video ?? audio;
  if (!track || (type.startsWith("video/") && !video))
    throw Error("Không đọc được tệp tư liệu.");
  const seconds = await track.computeDuration();
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 1800)
    throw Error("Chọn tệp có thời lượng từ một khung hình đến 30 phút.");
  const duration = secondsToFrames(seconds, fps);
  if (!video) return { kind: "audio", ext, duration } as const;
  const width = await video.getDisplayWidth(),
    height = await video.getDisplayHeight();
  if (width * height > 50_000_000) throw Error("Video quá lớn.");
  let extracted: ArrayBuffer | undefined;
  if (audio) {
    const target = new BufferTarget();
    const output = new Output({ format: new WavOutputFormat(), target });
    const conversion = await Conversion.init({
      input,
      output,
      video: { discard: true },
      audio: { codec: "pcm-s16" },
      showWarnings: false,
    });
    if (!conversion.isValid) throw Error("Không tách được tiếng từ video.");
    await conversion.execute();
    extracted = target.buffer ?? undefined;
  }
  return { kind: "video", ext, duration, width, height, extracted } as const;
}
