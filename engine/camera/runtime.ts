import * as T from "three";
import { Core, DEFAULT_GRADE, Grade } from "../runtime/core";
import type { FilmDef, Word } from "../runtime/types";
import { inspect } from "./inspect";
import style from "../style.json";

import { compileMove, timeWindow, CameraMove } from "./lens";
import { sampleCamera, trackPoint, phase } from "./lib/rig";
import type { Rig } from "./lib/rig";
export type { Point, Pose } from "./lens";
export type Shot = CameraMove & {
  rig?: Rig;
  start: number;
  set: string;
  watch?: string;
  label?: string;
  follow?: { target: string; weight: number };
  action?: [number, number];
  dissolve?: number;
  transition?:
    | { kind: "dissolve"; frames: number }
    | { kind: "wipe"; frames: number; direction: "left" | "right" };

  aperture?: number;
  blur?: boolean;
  raster?: Record<string, 1 | 2 | 3>;
  grade?: Partial<Grade>;
};
export type Clock = { duration: number; lines: number[]; words: Word[] };
export type Stage = {
  scene: T.Scene;
  prepare?: (set: string, t: number, u: number) => void;
  update: (
    set: string,
    t: number,
    u: number,
    camera: T.PerspectiveCamera,
    seconds: number,
    label?: string,
  ) => void;
};
export const smooth = (x: number) => {
  x = Math.min(1, Math.max(0, x));
  return x * x * (3 - 2 * x);
};
const mix = (x: number, y: number, u: number) => x + (y - x) * u;
export const cue = (clock: Clock, n: number) => {
  const i = Math.floor(n);
  if (i < 0 || i >= clock.lines.length) throw Error("Unknown cue " + n);
  return mix(clock.lines[i], clock.lines[i + 1] ?? clock.duration, n - i);
};
export function episode(
  id: string,
  clock: Clock,
  shots: Shot[],
  build: () => Stage,
  voice: string,
): FilmDef {
  const moves = shots.map(compileMove);
  const times = shots.map((s) => cue(clock, s.start));
  if (times[0] !== 0 || times.some((a, i) => i && a <= times[i - 1]))
    throw Error("Invalid shot order");
  const cuts = times.map((time, i) =>
    timeWindow(time, times[i + 1] ?? clock.duration),
  );
  const takes = shots.map(({ action }, i) =>
    action ? timeWindow(cue(clock, action[0]), cue(clock, action[1])) : cuts[i],
  );
  return {
    id,
    duration: clock.duration,
    voice,
    words: clock.words,
    captions: style.production.captionStyle,
    create(canvas, o) {
      const core = new Core(canvas, o),
        stage = build(),
        camera = core.camera;
      core.collect(stage.scene);
      function draw(
        i: number,
        t: number,
        w: number,
        audit = false,
        hiddenObjects?: ReadonlySet<string>,
      ) {
        const s = shots[i],
          take = takes[i];
        const u = cuts[i].phase(t);
        const aspect = camera.aspect;
        const authored = s.rig;
        const legacy = moves[i](u);
        const [eye, aim, fov, roll] = authored
          ? sampleCamera(authored, u, cuts[i].seconds, aspect)
          : ([legacy.eye, legacy.aim, legacy.fov, legacy.roll] as const);
        const focus =
          authored && !s.focusKeys?.length
            ? authored.motion.kind === "tracking"
              ? trackPoint(authored.motion.path, phase(u, authored.timing))
              : authored.target
            : legacy.focus;
        stage.prepare?.(s.set, t, take.phase(t));
        const follow = s.follow;
        if (follow) {
          let obj: T.Object3D | undefined;
          stage.scene.traverseVisible((node) => {
            if (!obj && node.name === follow.target) obj = node;
          });
          if (!obj) throw Error("Missing follow target " + follow.target);
          const pos = obj.getWorldPosition(new T.Vector3());
          const adjusted = new T.Vector3(...aim).lerp(pos, follow.weight);
          adjusted.toArray(aim);
        }
        camera.position.set(...eye);
        camera.fov = fov;
        camera.lookAt(...aim);
        camera.rotateZ(roll + (authored ? 0 : 0.004 * Math.sin(t * 2.2)));
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        camera.userData.raster = s.raster;
        stage.update(s.set, t, take.phase(t), camera, take.seconds, s.label);
        if (audit && s.watch) {
          const result = inspect(
            stage.scene,
            camera,
            s.watch,
            style.production.captionStyle.y,
          );
          console.log(
            "STUDIO_AUDIT:" +
              JSON.stringify({
                frame: Math.round(t * 30),
                set: s.set,
                target: s.watch,
                ...result,
              }),
          );
        }
        // Hide only during drawing. The camera must still find its authored
        // follow targets and the next subframe must see the original state.
        const restore: T.Object3D[] = [];
        if (hiddenObjects?.size) {
          stage.scene.traverseVisible((obj) => {
            if (hiddenObjects.has(obj.name)) restore.push(obj);
          });
          for (const obj of restore) obj.visible = false;
        }
        try {
          core.view(stage.scene, w, {
            clear: new T.Color("#234673"),
            ink: 0.91,
            inkFar: 32,
            bloom: 0.095,
            bloomThreshold: 1.12,
            focus: -new T.Vector3(...focus).applyMatrix4(
              camera.matrixWorldInverse,
            ).z,
            aperture: s.aperture ?? 0,
          });
        } finally {
          for (const obj of restore) obj.visible = true;
        }
      }
      return {
        frame(t, fps, q, audit = false, hiddenObjects) {
          let i = 0;
          while (times[i + 1] <= t) i++;
          const transition = shots[i].transition;
          const d = (transition?.frames ?? shots[i].dissolve ?? 0) / fps;
          const k = i && d > 0 ? smooth((t - times[i]) / d) : 1;
          core.begin();
          const paint = (idx: number, layer: number) => {
            core.setLayer(layer);
            const n =
              q && shots[idx].blur
                ? style.production.camera.motion_blur_samples
                : 1;
            for (let j = 0; j < n; j++)
              draw(
                idx,
                t + (((j + 0.5) / n - 0.5) * 0.38) / fps,
                1 / n,
                audit && idx === i,
                hiddenObjects,
              );
          };
          const grade = (idx: number) => ({
            ...DEFAULT_GRADE,
            lift: 0.045,
            gamma: 1.01,
            exposure: 0.96,
            sat: 0.95,
            ...shots[idx].grade,
          });
          if (k < 1) {
            paint(i - 1, 0);
            paint(i, 1);
            const wipe =
              transition?.kind === "wipe" ? transition.direction : undefined;
            core.finish(grade(i - 1), grade(i), k, wipe);
          } else {
            paint(i, 0);
            core.finish(grade(i));
          }
        },
        dispose() {
          stage.scene.traverse((x) => {
            if (
              x instanceof T.Mesh ||
              x instanceof T.Sprite ||
              x instanceof T.Points
            ) {
              x.geometry?.dispose();
              for (const m of [x.material].flat()) {
                x.userData.normalMaterial?.dispose();
                m.map?.dispose();
                m.dispose();
              }
            }
          });
          core.dispose();
        },
      };
    },
  };
}
