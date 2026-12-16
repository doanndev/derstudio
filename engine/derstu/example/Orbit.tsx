import React, { useLayoutEffect, useRef } from "react";
import { AbsoluteFill, useVideoConfig } from "remotion";
import * as T from "three";
import type { SceneProps } from "./types";
import { character } from "../characters/knot";
import { cameraFor } from "../cameras/portrait";
import { lighting } from "../environments/studio";
import { halo } from "../vfx/halo";

function setup(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  scale: number,
  second: boolean,
) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
  });
  renderer.setSize(width * scale, height * scale, false);
  const world = lighting();
  const pivot = new T.Group();
  const gem = second
    ? new T.Mesh(
        new T.IcosahedronGeometry(1.36, 1),
        new T.MeshStandardMaterial({
          color: 0xff8145,
          metalness: 0.54,
          roughness: 0.22,
          flatShading: true,
        }),
      )
    : character();
  const rings = new T.Group();
  for (let i = 0; i < 3; i++) {
    const orbit = new T.Group();
    const radius = 2.26 + i * 0.22;
    const light = new T.MeshBasicMaterial({
      color: i === 0 ? 0xffd89b : 0xb2b9ff,
    });
    const band = new T.Mesh(new T.TorusGeometry(radius, 0.009, 6, 160), light);
    const bead = new T.Mesh(
      new T.SphereGeometry(0.1 + i * 0.045, 24, 16),
      new T.MeshStandardMaterial({
        color: i === 0 ? 0xff9b57 : 0xc5cfff,
        metalness: 0.3,
        roughness: 0.25,
      }),
    );
    bead.position.x = radius;
    orbit.add(band, bead);
    orbit.rotation.set(
      1 + i * 0.29,
      second ? 0.28 + i * 0.41 : 0.16 + i * 0.37,
      0.8 + i * 2.15,
    );
    rings.add(orbit);
  }
  const points = new Float32Array(450 * 3);
  for (let i = 0; i < 450; i++) {
    const a = i * 2.39996;
    const r = 1.8 + (9.7 * ((i * 117) % 451)) / 451;
    points.set(
      [Math.cos(a) * r, Math.sin(a) * r, -4 - 1.2 * Math.cos(i)],
      i * 3,
    );
  }
  const stars = new T.Points(
    new T.BufferGeometry().setAttribute(
      "position",
      new T.BufferAttribute(points, 3),
    ),
    new T.PointsMaterial({
      color: 0xc3baff,
      size: 0.022,
      transparent: true,
      opacity: 0.65,
    }),
  );
  pivot.add(gem, rings);
  world.add(pivot, stars);
  function dispose() {
    world.traverse((o) => {
      if (o instanceof T.Mesh || o instanceof T.Points) {
        o.geometry.dispose();
        for (const m of [o.material].flat()) m.dispose();
      }
    });
    renderer.dispose();
  }
  return { world, renderer, pivot, gem, rings, stars, dispose };
}
export default function Orbit({
  scene,
  frame,
  properties: p,
  scale,
}: SceneProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const ref = useRef<ReturnType<typeof setup> | null>(null);
  const { width, height, fps } = useVideoConfig();
  const second = scene.id === "scene-002";
  useLayoutEffect(() => {
    const s = setup(canvas.current!, width, height, scale, second);
    ref.current = s;
    return s.dispose;
  }, [width, height, scale, second]);
  useLayoutEffect(() => {
    const s = ref.current!,
      t = frame / fps;
    s.pivot.position.set(
      Number(p.x),
      Number(p.y) + 0.12 * Math.sin(t * 1.5),
      0,
    );
    s.pivot.rotation.z = (Number(p.rotation) * Math.PI) / 180;
    s.pivot.scale.setScalar(Number(p.scale));
    s.gem.visible = p.characterVisible !== false;
    s.gem.rotation.set(0.33 + t * 0.51, t * 0.78, second ? 0.8 : 0.4);
    s.rings.visible = p.orbits !== false;
    s.rings.rotation.z = (second ? 0.66 : -0.32) + 0.21 * Math.sin(t);
    s.rings.children.forEach((c, i) => {
      c.rotation.z = 0.85 + 2.2 * i + t * (0.96 + i * 0.55);
    });
    s.stars.rotation.z = t * 0.024;
    s.renderer.render(s.world, cameraFor(width / height, p));
  });
  return (
    <AbsoluteFill
      style={{
        background: halo(p, frame).replace("circle,", "circle at 68% 50%,"),
      }}
    >
      <canvas ref={canvas} style={{ width, height }} />
    </AbsoluteFill>
  );
}
