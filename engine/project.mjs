import { fps } from "./duration.mjs";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
const read = (f) => fs.readFileSync(f, "utf8"),
  json = (f) => JSON.parse(read(f)),
  write = (f, s) => fs.writeFileSync(f, s),
  save = (f, p) => write(f, JSON.stringify(p, null, 2) + "\n"),
  mkdir = (d) => fs.mkdirSync(d, { recursive: true }),
  has = fs.existsSync;
const hash = (s) => createHash("sha256").update(s).digest("hex");
export { read, json, write, save, mkdir, has, hash };
import assert from "node:assert/strict";
export function verifyJob({ id, kind, seconds, voice, format = "2.5D" }) {
  assert(
    typeof id === "string" &&
      /^[A-Z][A-Za-z0-9]{0,47}$/.test(id) &&
      !["beacon", "starter", "index", "starterday", "starternight"].includes(
        id.toLowerCase(),
      ),
    "Use a fresh PascalCase ID, e.g. PaperBird",
  );
  assert(
    ["topic", "story", "news"].includes(kind) &&
      typeof voice === "string" &&
      voice.trim() &&
      !/[\r\n\0]/.test(voice),
    "Check kind and voice",
  );
  assert(
    format === "2.5D" &&
      typeof seconds === "number" && seconds > 0 && Number.isSafeInteger(seconds * fps),
    `Video Studio requires 2.5D and a positive duration in frames at ${fps} fps`,
  );
}
