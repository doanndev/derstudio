import type { SceneProps } from "../shared/types";
export function halo(p: SceneProps["properties"], frame: number) {
  const radius = Number(p.intensity) * (1 + 0.1 * Math.sin(frame / 12));
  return frame < Number(p.onset) || !p.enabled
    ? "#080917"
    : "radial-gradient(circle," + p.tint + ",#080917 " + radius + "%)";
}
