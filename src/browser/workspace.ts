import {
  openArchive,
  inspect,
  readText,
  saveArchive,
  setJson,
} from "./archive";
import { compile } from "./compiler";
import { identifyMedia, mimeFor, sourceFrames } from "./media";

const limit = 512 * 1024 * 1024;
const assetLimit = 256 * 1024 * 1024;

type Edit = Record<string, unknown> & { from: number; to: number };
export type ExportOptions = {
  quality: "" | "compact" | "balanced" | "high";
  from: number;
  to: number;
  name: string;
};

export async function openWorkspace(file: Blob) {
  const files = await openArchive(file);
  const urls = new Map<string, string>();
  let style: HTMLStyleElement | undefined;
  function dispose() {
    for (const url of urls.values()) URL.revokeObjectURL(url);
    urls.clear();
    style?.remove();
  }
  function asset(request: string) {
    if (/^(?:blob:|data:)/.test(request)) return request;
    const name = decodeURI(request.replace(/^\/+/, ""));
    const path = [name, "public/" + name, "assets/v4/" + name].find((p) =>
      files.has(p),
    );
    if (!path) throw Error("Thiếu tư liệu " + name);
    const cached = urls.get(path);
    if (cached) return cached;
    const url = URL.createObjectURL(
      new Blob([files.get(path)!], { type: mimeFor(path) }),
    );
    urls.set(path, url);
    return url;
  }
  const blob = (name: string) =>
    new Blob([files.get(name)!], { type: mimeFor(name) });
  try {
    const initial = inspect(files);
    for (const audio of initial.audio) {
      audio.sourceFrames = await sourceFrames(blob(audio.src), initial.fps);
      audio.url = asset(audio.src);
    }
    for (const track of initial.edits.tracks) {
      const audio = initial.audio.find(
        (a: { id: string }) => a.id === track.sourceId,
      );
      if (track.trim >= audio.sourceFrames)
        throw Error("Mốc bỏ đầu vượt nguồn tiếng " + audio.src);
    }
    for (const media of initial.media) media.url = asset(media.src);
    const { runtime, css } = await compile(files, initial, asset);
    if (css) {
      style = document.createElement("style");
      style.textContent = css;
      document.head.append(style);
    }
    const transport = {
      async addMedia(file: File, role: string) {
        if (file.size > assetLimit)
          throw Error("Mỗi tệp tư liệu tối đa 256 MiB.");
        const media = await identifyMedia(file, initial.fps);
        const id = "asset-" + crypto.randomUUID().slice(0, 12);
        const validRole = ["music", "sfx", "voice", "ambience"].includes(role)
          ? role
          : "music";
        const { kind } = media;
        const data = new Uint8Array(await file.arrayBuffer());
        const size =
          Array.from(files.values()).reduce(
            (sum, b) => sum + b.byteLength,
            data.byteLength,
          ) + (kind === "video" ? (media.extracted?.byteLength ?? 0) : 0);
        if (size > limit) throw Error("Dự án vượt giới hạn 512 MiB.");
        const src =
          (kind === "audio" ? "audio/" + validRole : "assets/" + kind + "s") +
          "/" +
          id +
          "." +
          media.ext;
        const base = {
          id,
          kind,
          name: file.name,
          src,
          ...(kind === "image"
            ? { width: media.width, height: media.height }
            : { duration: media.duration }),
          ...(kind === "audio" ? { role: validRole } : {}),
        };
        const additions = [base];
        files.set(src, data);
        if (kind === "video" && media.extracted) {
          const sound = "audio/video/" + id + ".wav";
          files.set(sound, new Uint8Array(media.extracted));
          additions.push({
            id: id + "-audio",
            kind: "audio",
            name: file.name,
            src: sound,
            role: validRole,
            duration: media.duration,
          });
        }
        const timeline = JSON.parse(readText(files, "timeline.json"));
        setJson(files, "timeline.json", {
          ...timeline,
          media: [...(timeline.media ?? []), ...additions],
        });
        return additions.map((item) => ({
          ...item,
          url: asset(item.src),
          ...(item.kind === "audio" && "duration" in item
            ? { sourceFrames: item.duration }
            : {}),
        }));
      },
      save: (edits: Edit) => saveArchive(files, edits),
      async export(
        edits: Edit,
        options: ExportOptions,
        resources: unknown,
        onProgress: (percent: number) => void,
      ) {
        if (!("VideoEncoder" in globalThis))
          throw Error(
            "Trình duyệt chưa hỗ trợ xuất MP4. Hãy thử trên Chrome hoặc Edge mới.",
          );
        const { renderMediaOnWeb } = await import("@remotion/web-renderer");
        const quality =
          options.quality ||
          (initial.settings.crf <= 17
            ? "high"
            : initial.settings.crf <= 23
              ? "balanced"
              : "compact");
        const props = {
          edits,
          quality: 1,
          scale: initial.settings.supersample,
          resources,
        };
        const { getBlob } = await renderMediaOnWeb({
          composition: {
            id: initial.id,
            component: runtime.Movie,
            durationInFrames:
              (edits.timelineFrames as number | undefined) ?? initial.frames,
            fps: initial.fps,
            width: initial.width,
            height: initial.height,
            calculateMetadata: null,
            defaultProps: props,
          },
          inputProps: props,
          frameRange: [options.from, options.to],
          container: "mp4",
          videoCodec: "h264",
          audioCodec: "aac",
          videoBitrate:
            quality === "high"
              ? "high"
              : quality === "compact"
                ? "low"
                : "medium",
          onProgress: ({ progress }) => onProgress(Math.floor(progress * 100)),
        });
        return getBlob();
      },
    };
    return { initial, runtime, transport, dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
export type Workspace = Awaited<ReturnType<typeof openWorkspace>>;
