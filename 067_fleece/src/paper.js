// 수채화지: 오톨도톨한 황목. r 높낮이 · g 큰 얼룩 · b 잔 알갱이 · a 기울기(빛)
import * as THREE from 'three/webgpu';
import { mulberry } from './time.js';

export function createPaper(size = 1024) {
  const rnd = mulberry(62);
  const layer = (n) => {
    const v = Float32Array.from({ length: n * n }, rnd);
    const s = (t) => t * t * (3 - 2 * t);
    return (x, y) => {
      const [fx, fy] = [(x / size) * n, (y / size) * n];
      const [ix, iy] = [Math.floor(fx), Math.floor(fy)];
      const [u, w] = [s(fx - ix), s(fy - iy)];
      const at = (i, j) => v[((j + n) % n) * n + ((i + n) % n)];
      return (at(ix, iy) * (1 - u) + at(ix + 1, iy) * u) * (1 - w) + (at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u) * w;
    };
  };
  const [a, b, c, d, e] = [layer(210), layer(330), layer(120), layer(11), layer(37)];
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) height[y * size + x] = 1 - Math.abs(a(x, y) * 0.5 + b(x, y) * 0.3 + c(x, y) * 0.2 - 0.5) * 3.4;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x;
    const slope = height[i] - height[((y + size - 1) % size) * size + ((x + size - 1) % size)];
    data[i * 4] = Math.max(0, Math.min(255, height[i] * 255));
    data[i * 4 + 1] = (d(x, y) * 0.6 + e(x, y) * 0.4) * 255;
    data[i * 4 + 2] = rnd() * 255;
    data[i * 4 + 3] = Math.max(0, Math.min(255, (slope * 0.9 + 0.5) * 255));
  }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
