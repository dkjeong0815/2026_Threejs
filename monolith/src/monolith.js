// 검은 기둥 — 두께 : 너비 : 높이 = 1 : 4 : 9, 모서리가 아주 살짝 둥근 검은 광택(래커 · 검은 유리) 직육면체
import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const SIZE = { depth: 0.5, width: 2.0, height: 4.5 };

export function createMonolith() {
  const geometry = new RoundedBoxGeometry(SIZE.width, SIZE.height, SIZE.depth, 6, 0.025);
  const material = new THREE.MeshPhysicalNodeMaterial({
    color: new THREE.Color('#0b0b0d'),
    roughness: 0.24,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.07,
    ior: 1.5,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = SIZE.height / 2;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
