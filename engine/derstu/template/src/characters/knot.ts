import * as THREE from "three";
export const character = () =>
  new THREE.Mesh(
    new THREE.TorusKnotGeometry(0.9, 0.32, 192, 32),
    new THREE.MeshStandardMaterial({
      color: 0x99f9e9,
      metalness: 0.45,
      roughness: 0.24,
    }),
  );
