// 바람길 — 갈대밭 위를 덮는 작은 지도. 마우스가 지나간 자리에 바람을 적고, 옆으로 번지며 잦아듭니다.
import * as THREE from 'three/webgpu';

const W = 96;
const H = 72;
export const AREA = { x: 18, z: 36 }; // 지도가 덮는 범위: x는 -18..18, z는 0..-36

export function createWindMap() {
  let a = new Float32Array(W * H * 2);
  let b = new Float32Array(W * H * 2);
  const data = new Uint8Array(W * H * 4).fill(128);
  const map = new THREE.DataTexture(data, W, H);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return {
    map,
    push(x, z, fx, fz, radius = 2.2) {
      const cx = ((x / AREA.x + 1) / 2) * W;
      const cz = (-z / AREA.z) * H;
      const rx = (radius / (AREA.x * 2)) * W;
      const rz = (radius / AREA.z) * H;
      for (let j = Math.max(0, Math.floor(cz - rz * 2)); j < Math.min(H, cz + rz * 2); j++) {
        for (let i = Math.max(0, Math.floor(cx - rx * 2)); i < Math.min(W, cx + rx * 2); i++) {
          const g = Math.exp(-(((i + 0.5 - cx) / rx) ** 2 + ((j + 0.5 - cz) / rz) ** 2));
          const k = (j * W + i) * 2;
          a[k] = THREE.MathUtils.clamp(a[k] + fx * g, -1, 1);
          a[k + 1] = THREE.MathUtils.clamp(a[k + 1] + fz * g, -1, 1);
        }
      }
    },
    step(dt) {
      const keep = Math.exp(-dt * 0.75);
      const mix = Math.min(0.2, dt * 5);
      for (let j = 0; j < H; j++) {
        for (let i = 0; i < W; i++) {
          for (let c = 0; c < 2; c++) {
            const at = (x, y) => a[(Math.min(H - 1, Math.max(0, y)) * W + Math.min(W - 1, Math.max(0, x))) * 2 + c];
            const v = (at(i, j) * (1 - mix) + (at(i - 1, j) + at(i + 1, j) + at(i, j - 1) + at(i, j + 1)) * 0.25 * mix) * keep;
            b[(j * W + i) * 2 + c] = v;
            data[(j * W + i) * 4 + c] = Math.round(128 + v * 127);
          }
        }
      }
      [a, b] = [b, a];
      map.needsUpdate = true;
    },
  };
}
