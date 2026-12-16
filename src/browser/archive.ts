import {
  BlobReader,
  BlobWriter,
  Uint8ArrayReader,
  Uint8ArrayWriter,
  ZipReader,
  ZipWriter,
} from "@zip.js/zip.js";
import { inspectProject } from "../../engine/derstu/schema.mjs";
import template from "../../engine/runtime/template/package.json";

const MAX_BYTES = 512 * 1024 * 1024;
const MAX_FILES = 10_000;
const folders = new Set([
  "src",
  "public",
  "audio",
  "assets",
  "editor",
  "captions",
]);
const roots = new Set(
  `derstu.json timeline.json settings.json package.json package-lock.json tsconfig.json LICENSE-kit brief.txt job.json
story.json plan.json shots.json camera.manifest.json sound.json voice.json performance.json storyboard.json`.split(
    /\s+/,
  ),
);
const decoder = new TextDecoder();
const encoder = new TextEncoder();
export type Files = Map<string, Uint8Array<ArrayBuffer>>;

function allowed(name: string) {
  const parts = name.split("/");
  return (
    (roots.has(name) || (parts.length > 1 && folders.has(parts[0]))) &&
    parts.every(
      (part) =>
        part &&
        !/^[.]|[\\:\x00-\x1f]|[ .]$/.test(part) &&
        part.toLowerCase() !== "node_modules",
    )
  );
}

export async function openArchive(input: Blob) {
  if (input.size > 540 * 1024 * 1024)
    throw Error("Gói .derstu vượt giới hạn tải lên.");
  const zip = new ZipReader(new BlobReader(input));
  const files: Files = new Map(),
    seen = new Set<string>();
  try {
    let bytes = 0;
    for await (const entry of zip.getEntriesGenerator()) {
      if (entry.directory) continue;
      const key = entry.filename.normalize("NFC").toLowerCase();
      if (
        !allowed(entry.filename) ||
        seen.has(key) ||
        entry.encrypted ||
        seen.size >= MAX_FILES ||
        (bytes += entry.uncompressedSize) > MAX_BYTES
      ) {
        throw Error(
          "Đường dẫn không hợp lệ hoặc gói vượt giới hạn 512 MiB / 10.000 tệp.",
        );
      }
      seen.add(key);
    }
    let extracted = 0;
    for await (const entry of zip.getEntriesGenerator()) {
      if (entry.directory) continue;
      const data = await entry.getData(new Uint8ArrayWriter(), {
        checkSignature: true,
      });
      if (
        data.byteLength !== entry.uncompressedSize ||
        (extracted += data.byteLength) > MAX_BYTES
      )
        throw Error("Kích thước tệp trong gói không hợp lệ.");
      files.set(entry.filename, data);
    }
    return files;
  } finally {
    await zip.close();
  }
}

export function readText(files: Files, name: string) {
  const entry = files.get(name);
  if (!entry) throw Error("Thiếu tệp " + name);
  return decoder.decode(entry);
}

export function setJson(files: Files, name: string, value: unknown) {
  files.set(name, encoder.encode(JSON.stringify(value, null, 2) + "\n"));
}

export function inspect(files: Files, edits?: unknown) {
  return inspectProject(
    {
      read: (name: string) => JSON.parse(readText(files, name)),
      exists(name: string) {
        if (!files.get(name)?.length) throw Error("Thiếu tệp " + name);
      },
      supported: template.dependencies,
    },
    edits,
  );
}

export async function saveArchive(files: Files, edits: unknown) {
  inspect(files, edits);
  const entries = new Map(files);
  setJson(entries, "editor/overrides.json", edits);
  const zip = new ZipWriter(new BlobWriter("application/zip"));
  let bytes = 0;
  for (const data of entries.values()) bytes += data.length;
  if (bytes > MAX_BYTES || entries.size > MAX_FILES)
    throw Error("Dự án vượt giới hạn 512 MiB / 10.000 tệp.");
  for (const [name, data] of entries)
    await zip.add(name, new Uint8ArrayReader(data), { level: 4 });
  return zip.close();
}
