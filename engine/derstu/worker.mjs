import { execFileSync } from "node:child_process";
import { mixArgs } from "./mix.mjs";
import fs from "node:fs";
import path from "node:path";
import { build } from "esbuild";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";

if (process.argv[2] === "preview") {
  await build({
    stdin: {
      contents:
        'export {Movie,CanvasTools} from "./Composition.jsx";export {default as meta} from "./runtime.json";',
      resolveDir: process.cwd(),
      loader: "jsx",
    },
    format: "esm",
    // The host and imported scenes must share Player context and the React dispatcher.
    plugins: [
      {
        name: "studio-runtime",
        setup(builder) {
          builder.onResolve(
            { filter: /^(react|react-dom|react\/jsx-runtime|remotion)$/ },
            (args) => ({ path: args.path, namespace: "host" }),
          );
          builder.onLoad({ filter: /.*/, namespace: "host" }, (args) => ({
            contents:
              "module.exports=globalThis.__derstuRuntime[" +
              JSON.stringify(args.path) +
              "]",
          }));
        },
      },
    ],
    outfile: "preview.js",
    bundle: true,
    minify: true,
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
  });
} else {
  const meta = JSON.parse(fs.readFileSync("runtime.json"));

  const { id, edits, settings } = meta;
  const inputProps = {
    edits: { ...edits, volume: 0 },
    quality: 1,
    scale: settings.supersample,
  };
  const serveUrl = await bundle({
    entryPoint: path.resolve("entry.jsx"),
    publicDir: path.resolve("static"),
    outDir: path.resolve("bundle"),
  });
  const chrome = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  const options = {
    serveUrl,
    inputProps,
    chromiumOptions: { gl: "angle" },
    browserExecutable:
      process.env.DERSTU_CHROME || (fs.existsSync(chrome) ? chrome : null),
  };
  const composition = await selectComposition({ ...options, id });
  let last = -1;
  await renderMedia({
    ...options,
    composition,
    codec: "h264",
    muted: true,
    crf: settings.crf,
    outputLocation: "picture.mp4",
    frameRange: [edits.from, edits.to],
    concurrency: Number(process.env.WORKERS || 3),
    timeoutInMilliseconds: 180000,
    onProgress: ({ progress }) => {
      const p = Math.floor(progress * 100);
      if (p !== last) console.log((last = p) + "%");
    },
  });
  console.log("mixing");
  execFileSync("ffmpeg", mixArgs(meta, "picture.mp4", process.argv[3]));
}
