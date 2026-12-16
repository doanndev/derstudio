import React, { useLayoutEffect, useRef } from "react";
import { AbsoluteFill, useVideoConfig } from "remotion";
import * as THREE from "three";
import { character } from "../../characters/knot";
import { cameraFor } from "../../cameras/portrait";
import { lighting } from "../../environments/studio";
import { halo } from "../../vfx/halo";
import type { SceneProps } from "../../shared/types";

export default function Orbit({ frame, properties: p, scale }: SceneProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { width, height, fps } = useVideoConfig();
  const state = useRef<ReturnType<typeof setup> | null>(null);
  useLayoutEffect(() => {
    const s = setup(canvas.current!, width, height, scale);
    state.current = s;
    return () => {
      s.mesh.geometry.dispose();
      s.mesh.material.dispose();
      s.renderer.dispose();
    };
  }, [width, height, scale]);
  useLayoutEffect(() => {
    const s = state.current!;
    const t = frame / fps;
    s.mesh.visible = p.characterVisible !== false;
    s.mesh.rotation.set(
      t * 0.45,
      t * 0.8,
      (Number(p.rotation) * Math.PI) / 180,
    );
    s.mesh.scale.setScalar(Number(p.scale));
    s.mesh.position.set(Number(p.x), Number(p.y), 0);
    s.renderer.render(s.world, cameraFor(width / height, p));
  });
  return (
    <AbsoluteFill style={{ background: halo(p, frame) }}>
      <canvas ref={canvas} style={{ width, height }} />
    </AbsoluteFill>
  );
}
function setup(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  scale: number,
) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  });
  renderer.setSize(width * scale, height * scale, false);
  const world = lighting();
  const mesh = character();
  world.add(mesh);
  return { renderer, world, mesh };
}
