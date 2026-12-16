import fs from "node:fs";
import assert from "node:assert/strict";
import { hash, json } from "../project.mjs";

// Only upgrade the known, unmodified V4 runtime in the private packaging
// copy. Never replace a production's hand-written camera or stage code.
const previousRuntime = {
  "runtime/Film.tsx":
    "28bc63497914afa8d31730d8be83b32d786aa81de08a210fb6bde8c7c570df79",
  "runtime/types.ts":
    "db5f73783e6ff09af73a82a7e0941402792cb4758d33968459b7476eaf8175df",
  "camera/runtime.ts":
    "d0779909751ffa0937f74a7282804db715348e836adf2063492ab722ca45e44e",
};

export function v4Layers(root, id) {
  const config = root + "/src/films/" + id.toLowerCase() + "/layers.json";
  const bindings = fs.existsSync(config) ? json(config) : [];
  assert(
    Array.isArray(bindings) && bindings.length <= 512,
    "Invalid V4 layers.json",
  );
  const names = new Set();
  const controls = [],
    layers = [];
  for (const { id: key, name, objects, group = "Nhân vật" } of bindings) {
    assert(
      typeof key === "string" &&
        /^[a-zA-Z][a-zA-Z0-9-]{0,69}$/.test(key) &&
        typeof name === "string" &&
        name.trim() &&
        typeof group === "string" &&
        Array.isArray(objects) &&
        objects.length &&
        objects.length <= 128,
      "Invalid V4 layer",
    );
    for (const obj of objects) {
      assert(
        typeof obj === "string" &&
          obj.trim() &&
          obj.length <= 160 &&
          !names.has(obj),
        "Invalid or duplicate Three.js object name",
      );
      names.add(obj);
    }
    controls.push({ key, group, type: "boolean", label: name, default: true });
    layers.push({ id: "layer-" + key, type: "control", key, name });
  }
  if (bindings.length) {
    for (const [relative, previous] of Object.entries(previousRuntime)) {
      const file = root + "/src/" + relative,
        contents = fs.readFileSync(file);
      if (hash(contents) === previous)
        fs.copyFileSync(new URL("../" + relative, import.meta.url), file);
      else
        assert(
          contents.includes("hiddenObjects"),
          "Tích hợp hiddenObjects vào src/" + relative + " để bật các lớp V4.",
        );
    }
  }
  const code = [
    'import React from "react";',
    'import { FilmPlayer } from "../runtime/Film";',
    'import type { SceneProps } from "./types";',
    ...(bindings.length
      ? [
          "const layers = " +
            JSON.stringify(
              bindings.map(({ id, objects }) => ({ id, objects })),
            ) +
            ";",
          "export default function Scene({quality,scale,properties}:SceneProps){",
          "  const hidden = new Set(layers.flatMap(l => properties[l.id] === false ? l.objects : []));",
        ]
      : ["export default function Scene({quality,scale}:SceneProps){"]),
    "  return <FilmPlayer film=" +
      JSON.stringify(id) +
      " captions={false} audio={false} quality={quality} scale={scale}" +
      (bindings.length ? " hiddenObjects={hidden}" : "") +
      " />;",
    "}",
    "",
  ].join("\n");
  return { code, controls, layers };
}
