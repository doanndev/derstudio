import * as esbuild from "esbuild-wasm";
import wasmURL from "esbuild-wasm/esbuild.wasm?url";
import * as React from "react";
import * as ReactDOM from "react-dom";
import * as jsxRuntime from "react/jsx-runtime";
import * as remotion from "remotion";
import { Audio, Video } from "@remotion/media";
import composition from "../../engine/derstu/Composition.jsx?raw";
import captions from "../../engine/runtime/Captions.tsx?raw";
import timeline from "../../engine/derstu/timeline.mjs?raw";
import { readText, type Files } from "./archive";

const libraries: Record<string, () => Promise<object>> = {
  react: async () => React,
  "react-dom": async () => ReactDOM,
  "react/jsx-runtime": async () => jsxRuntime,
  "react/jsx-dev-runtime": async () => import("react/jsx-dev-runtime"),
  three: () => import("three"),
  "three/webgpu": () => import("three/webgpu"),
  "three/tsl": () => import("three/tsl"),
  gsap: () => import("gsap"),
  "gsap/CustomEase": () => import("gsap/CustomEase"),
  "three/addons/geometries/DecalGeometry.js": () =>
    import("three/addons/geometries/DecalGeometry.js"),
  "three/addons/geometries/RoundedBoxGeometry.js": () =>
    import("three/addons/geometries/RoundedBoxGeometry.js"),
  "three/addons/lights/RectAreaLightTexturesLib.js": () =>
    import("three/addons/lights/RectAreaLightTexturesLib.js"),
  "three/addons/lights/RectAreaLightUniformsLib.js": () =>
    import("three/addons/lights/RectAreaLightUniformsLib.js"),
  "three/addons/loaders/GLTFLoader.js": () =>
    import("three/addons/loaders/GLTFLoader.js"),
  "three/addons/loaders/HDRLoader.js": () =>
    import("three/addons/loaders/HDRLoader.js"),
  "three/addons/postprocessing/BokehPass.js": () =>
    import("three/addons/postprocessing/BokehPass.js"),
  "three/addons/postprocessing/EffectComposer.js": () =>
    import("three/addons/postprocessing/EffectComposer.js"),
  "three/addons/postprocessing/GTAOPass.js": () =>
    import("three/addons/postprocessing/GTAOPass.js"),
  "three/addons/postprocessing/OutputPass.js": () =>
    import("three/addons/postprocessing/OutputPass.js"),
  "three/addons/postprocessing/Pass.js": () =>
    import("three/addons/postprocessing/Pass.js"),
  "three/addons/postprocessing/RenderPass.js": () =>
    import("three/addons/postprocessing/RenderPass.js"),
  "three/addons/postprocessing/SSAOPass.js": () =>
    import("three/addons/postprocessing/SSAOPass.js"),
  "three/addons/postprocessing/SSRPass.js": () =>
    import("three/addons/postprocessing/SSRPass.js"),
  "three/addons/postprocessing/ShaderPass.js": () =>
    import("three/addons/postprocessing/ShaderPass.js"),
  "three/addons/postprocessing/UnrealBloomPass.js": () =>
    import("three/addons/postprocessing/UnrealBloomPass.js"),
  "three/addons/tsl/WebGLNodesHandler.js": () =>
    import("three/addons/tsl/WebGLNodesHandler.js"),
  "three/addons/utils/BufferGeometryUtils.js": () =>
    import("three/addons/utils/BufferGeometryUtils.js"),
  "three/addons/utils/SkeletonUtils.js": () =>
    import("three/addons/utils/SkeletonUtils.js"),
};
const extensions = [".tsx", ".ts", ".jsx", ".js", ".mjs", ".json", ".css"];
let initializing: Promise<void> | undefined;

function resolveFile(from: string, request: string) {
  const parts = from.split("/").slice(0, -1);
  for (const part of request.split("/")) {
    if (part === "..") {
      if (!parts.length) throw Error("Import nằm ngoài dự án.");
      parts.pop();
    } else if (part !== ".") parts.push(part);
  }
  return parts.join("/");
}

export async function compile(
  files: Files,
  meta: { shots: { id: string }[] },
  asset: (name: string) => string,
) {
  initializing ??= esbuild.initialize({ wasmURL, worker: true }).catch((e) => {
    initializing = undefined;
    throw e;
  });
  await initializing;
  const registry = meta.shots
    .map((s, i) => `import S${i} from "./src/scenes/${s.id}/index";`)
    .concat(
      "export default [" + meta.shots.map((_, i) => "S" + i).join(",") + "];",
    )
    .join("\n");
  const sources = new Map([
    ["Composition.jsx", composition],
    ["Captions.tsx", captions],
    ["timeline.mjs", timeline],
    ["runtime.json", JSON.stringify(meta)],
    ["registry.js", registry],
    ["entry.jsx", 'export {Movie, CanvasTools} from "./Composition.jsx";'],
  ]);
  const key = "__derstu_" + crypto.randomUUID();
  const globals = globalThis as unknown as Record<string, unknown>;
  const bridge: Record<string, object> = {
    remotion: { ...remotion, staticFile: asset, Audio, OffthreadVideo: Video },
    "@remotion/media": { Audio, Video },
  };
  globals[key] = bridge;
  let moduleURL: string | undefined;
  try {
    const result = await esbuild.build({
      entryPoints: ["entry.jsx"],
      outfile: "preview.js",
      write: false,
      bundle: true,
      minify: true,
      platform: "browser",
      format: "esm",
      jsx: "automatic",
      define: { "process.env.NODE_ENV": '"production"' },
      plugins: [
        {
          name: "derstu-archive",
          setup(builder) {
            builder.onResolve({ filter: /.*/ }, (args) => {
              if (args.kind === "entry-point")
                return { path: args.path, namespace: "archive" };
              if (args.path.startsWith(".")) {
                const requested = resolveFile(args.importer, args.path);
                const name = [
                  requested,
                  ...extensions.map((ext) => requested + ext),
                  ...extensions.map((ext) => requested + "/index" + ext),
                ].find((path) => sources.has(path) || files.has(path));
                if (!name)
                  return { errors: [{ text: "Thiếu module " + requested }] };
                return { path: name, namespace: "archive" };
              }
              const name = args.path.replace(
                "three/examples/jsm/",
                "three/addons/",
              );
              if (Object.hasOwn(libraries, name) || Object.hasOwn(bridge, name))
                return { path: name, namespace: "libraries" };
              return {
                errors: [
                  { text: "Thư viện chưa được Studio hỗ trợ: " + args.path },
                ],
              };
            });
            builder.onLoad(
              { filter: /.*/, namespace: "libraries" },
              async ({ path }) => {
                const module = (bridge[path] ??= await libraries[path]());
                const names = Object.keys(module).filter(
                  (k) => k !== "default" && /^[a-z_$][a-z0-9_$]*$/i.test(k),
                );
                const access = `globalThis[${JSON.stringify(key)}][${JSON.stringify(path)}]`;
                return {
                  contents:
                    `const m = ${access}; export default m.default ?? m;\n` +
                    names
                      .map(
                        (n, i) =>
                          `const e${i}=m[${JSON.stringify(n)}]; export {e${i} as ${n}};`,
                      )
                      .join("\n"),
                  loader: "js",
                };
              },
            );
            builder.onLoad(
              { filter: /.*/, namespace: "archive" },
              ({ path }) => {
                const ext = path.split(".").at(-1)!;
                if (
                  !["ts", "tsx", "js", "jsx", "mjs", "json", "css"].includes(
                    ext,
                  )
                )
                  return { contents: files.get(path), loader: "dataurl" };
                return {
                  contents: sources.get(path) ?? readText(files, path),
                  loader: (ext === "mjs" ? "js" : ext) as esbuild.Loader,
                };
              },
            );
          },
        },
      ],
    });
    const JS = result.outputFiles.find((f) => f.path.endsWith(".js"))!;
    const CSS = result.outputFiles.find((f) => f.path.endsWith(".css"));
    moduleURL = URL.createObjectURL(
      new Blob([JS.text], { type: "text/javascript" }),
    );
    const runtime = await import(/* @vite-ignore */ moduleURL);
    return { runtime, css: CSS?.text };
  } finally {
    delete globals[key];
    if (moduleURL) URL.revokeObjectURL(moduleURL);
  }
}
