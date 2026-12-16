import * as THREE from "three";
import type { SceneProps } from "../shared/types";
export function cameraFor(aspect: number, p: SceneProps["properties"]) {
  const camera = new THREE.PerspectiveCamera(Number(p.fov), aspect, 0.1, 100);
  camera.position.set(Number(p.cameraX), Number(p.cameraY), Number(p.cameraZ));
  camera.lookAt(Number(p.targetX), Number(p.targetY), Number(p.targetZ));
  return camera;
}
