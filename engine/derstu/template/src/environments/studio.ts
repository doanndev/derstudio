import * as THREE from "three";
export function lighting() {
  const scene = new THREE.Scene();
  const key = new THREE.DirectionalLight(0xfff1d3, 4);
  key.position.set(2, 4, 4);
  const rim = new THREE.DirectionalLight(0x9672ff, 7);
  rim.position.set(-3, -1, -2);
  scene.add(key, rim, new THREE.HemisphereLight(0xdcdcff, 0x393064, 1.25));
  return scene;
}
