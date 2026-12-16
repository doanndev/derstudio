import { audioPeaks, importMedia } from "./media.mjs";
import { createExample } from "./example.mjs";

import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { temp, remove, openProject, pack, exportMovie } from "./project.mjs";

function send(req, res, file, type, name) {
  const size = fs.statSync(file).size;
  let start = 0,
    end = size - 1;
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range);
  if (range) {
    start = Number(range[1]);
    if (range[2]) end = Math.min(end, Number(range[2]));
    if (start > end) {
      res.writeHead(416);
      return res.end();
    }
    res.statusCode = 206;
    res.setHeader("Content-Range", "bytes " + start + "-" + end + "/" + size);
  }
  res.setHeader("Content-Type", type);
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Content-Length", end - start + 1);
  if (name)
    res.setHeader("Content-Disposition", 'attachment; filename="' + name + '"');
  return pipeline(fs.createReadStream(file, { start, end }), res);
}
async function* limited(req, max) {
  let n = 0;
  for await (const b of req) {
    if ((n += b.length) > max) throw Error("Tệp quá lớn");
    yield b;
  }
}
export function attachStudio({ httpServer, middlewares }) {
  let current,
    busy = false,
    status = "";
  const base = temp();
  const cleanup = () => remove(base);
  process.once("exit", cleanup);
  httpServer.once("close", () => {
    process.off("exit", cleanup);
    cleanup();
  });
  middlewares.use(async (req, res, next) => {
    const address = httpServer.address();
    if (!address || typeof address === "string") return next();
    const origin = "http://127.0.0.1:" + address.port;
    const pathname = req.url.split("?")[0];
    if (!/^\/(import|example|[a-f0-9-]{36}\/.+)$/.test(pathname)) return next();

    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    try {
      const local = "http://" + req.headers.host;
      if (
        (local !== origin &&
          local !== origin.replace("127.0.0.1", "localhost")) ||
        (req.headers.origin && req.headers.origin !== local)
      )
        throw Error("Invalid origin");
      const url = new URL(req.url, origin).pathname;
      const route =
        current && url.startsWith("/" + current.key + "/")
          ? url.slice(current.key.length + 2)
          : null;
      if (req.method === "POST") {
        if (req.headers.origin !== local || req.headers["x-derstu"] !== "1")
          throw Error("Invalid request");
        if (busy) throw Error("Studio đang xử lý một tác vụ khác");
        busy = true;
        try {
          if (url === "/import" || url === "/example") {
            const key = randomUUID(),
              dir = base + "/" + key;
            fs.mkdirSync(dir);
            try {
              if (url === "/example") {
                const demo = createExample(dir);
                await pack(demo, dir + "/input.derstu");
                remove(demo);
              } else
                await pipeline(
                  limited(req, 540 * 1024 * 1024),
                  fs.createWriteStream(dir + "/input.derstu"),
                );
              const project = await openProject(
                dir,
                dir + "/input.derstu",
                true,
              );
              fs.unlinkSync(dir + "/input.derstu");
              if (current) remove(current.dir);
              current = { ...project, key, dir };
              return res.end("/" + key + "/");
            } catch (err) {
              remove(dir);
              throw err;
            }
          }
          if (route === "media") {
            const params = new URL(req.url, origin).searchParams;
            const filename = path.join(current.dir, "upload");
            try {
              await pipeline(
                limited(req, 256 * 1024 * 1024),
                fs.createWriteStream(filename),
              );
              const assets = await importMedia(
                current,
                filename,
                params.get("name"),
                params.get("role"),
              );
              res.setHeader("Content-Type", "application/json");
              return res.end(JSON.stringify(assets));
            } finally {
              remove(filename);
            }
          }
          if (route === "save" || route === "export") {
            const chunks = [];
            for await (const chunk of limited(req, 8 * 2 ** 20))
              chunks.push(chunk);
            const edits = JSON.parse(Buffer.concat(chunks));
            const { dir, root, meta } = current;
            const ext = route === "save" ? ".derstu" : ".mp4";
            const file = dir + "/output" + ext;
            remove(file);
            status = "Đang chuẩn bị…";
            if (route === "save") {
              await pack(root, file, edits);
              current.meta = { ...meta, edits };
            } else
              await exportMovie(
                current,
                edits,
                file,
                (s) => {
                  const m = s.match(/(\d+)%/g);
                  if (m) status = m.at(-1);
                  if (s.includes("mixing")) status = "Đang phối âm thanh…";
                },
                new URL(req.url, origin).searchParams.get("quality") ??
                  undefined,
              );
            return await send(
              req,
              res,
              file,
              route === "save" ? "application/zip" : "video/mp4",
              meta.id + ext,
            );
          }
        } finally {
          busy = false;
        }
      } else if (req.method === "GET" || req.method === "HEAD") {
        if (route === "session") {
          res.setHeader("Content-Type", "application/json");
          const { edits, media, audio } = current.meta;
          return res.end(
            JSON.stringify({
              edits,
              media,
              audio,
              hasStyles: fs.existsSync(current.root + "/preview.css"),
            }),
          );
        }
        if (route?.startsWith("peaks/")) {
          const id = route.slice(6);
          const asset = current.meta.audio.find((a) => a.id === id);
          if (!asset) throw Error("Không có lớp tiếng");
          const cache = (current.peaks ??= new Map());
          if (!cache.has(id))
            cache.set(
              id,
              audioPeaks(current.root, asset.src, current.meta.fps),
            );
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify(await cache.get(id)));
        }
        if (route === "status") return res.end(status);
        if (route === "preview.css")
          return await send(
            req,
            res,
            current.root + "/preview.css",
            "text/css",
          );
        if (route === "preview.js")
          return await send(
            req,
            res,
            current.root + "/preview.js",
            "text/javascript",
          );
        if (route?.startsWith("assets/")) {
          const parts = decodeURIComponent(route.slice(7)).split("/");
          if (
            parts.every((p) => p && !p.startsWith(".") && !p.includes("\\"))
          ) {
            const file = path.join(current.root, "static", ...parts);
            const type = {
              ".wav": "audio/wav",
              ".aac": "audio/aac",
              ".m4a": "audio/mp4",
              ".flac": "audio/flac",
              ".ogg": "audio/ogg",
              ".woff2": "font/woff2",
              ".woff": "font/woff",
              ".jpeg": "image/jpeg",
              ".webm": "video/webm",
              ".mp3": "audio/mpeg",
              ".ttf": "font/ttf",
              ".png": "image/png",
              ".jpg": "image/jpeg",
              ".glb": "model/gltf-binary",
              ".mp4": "video/mp4",
              ".webp": "image/webp",
            }[path.extname(file)];
            if (fs.existsSync(file))
              return await send(
                req,
                res,
                file,
                type || "application/octet-stream",
              );
          }
        }
      }
      res.writeHead(404);
      res.end("Phiên không còn hiệu lực. Mở lại dự án.");
    } catch (err) {
      if (!res.headersSent) {
        res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
        res.end(
          err.message.includes("BadZipFile")
            ? "Tệp không phải gói .derstu hợp lệ. Hãy kiểm tra lại tệp đã tải."
            : err.message,
        );
      } else res.destroy();
    }
  });
}
