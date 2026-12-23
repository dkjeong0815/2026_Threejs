// 한지: 닥 섬유를 한 올씩 흩뿌려 만든 결. r 물이 스미는 정도 · g 섬유 · b 잔 알갱이
import * as THREE from 'three/webgpu';
import { mulberry } from './brush.js';

export function createPaper(size = 1024) {
  const rnd = mulberry(5);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = '#808080';
  g.fillRect(0, 0, size, size);
  g.lineCap = 'round';
  for (let i = 0; i < 2600; i++) {
    const long = i % 13 === 0;
    const l = long ? 90 + rnd() * 170 : 14 + rnd() * 50;
    const [x, y, a, bend] = [rnd() * size, rnd() * size, rnd() * Math.PI * 2, (rnd() - 0.5) * 1.6];
    const v = rnd() < 0.5 ? 255 : 0;
    g.strokeStyle = `rgba(${v},${v},${v},${long ? 0.2 : 0.11})`;
    g.lineWidth = long ? 0.8 + rnd() * 1.3 : 0.6 + rnd() * 0.8;
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) { // 가장자리가 이어지도록
      const [px, py] = [x + ox, y + oy];
      if (px < -270 || py < -270 || px > size + 270 || py > size + 270) continue;
      g.beginPath();
      g.moveTo(px, py);
      g.quadraticCurveTo(px + Math.cos(a) * l * 0.5, py + Math.sin(a) * l * 0.5, px + Math.cos(a + bend) * l, py + Math.sin(a + bend) * l);
      g.stroke();
    }
  }
  const image = g.getImageData(0, 0, size, size).data;
  const data = new Uint8Array(size * size * 4);
  // 얼룩진 큰 결(이어지는 격자 잡음)
  const lattice = (n) => { const v = Float32Array.from({ length: n * n }, rnd); const s = (t) => t * t * (3 - 2 * t); return (x, y) => { const [fx, fy] = [(x / size) * n, (y / size) * n]; const [ix, iy] = [Math.floor(fx), Math.floor(fy)]; const [u, w] = [s(fx - ix), s(fy - iy)]; const at = (i, j) => v[((j + n) % n) * n + ((i + n) % n)]; return (at(ix, iy) * (1 - u) + at(ix + 1, iy) * u) * (1 - w) + (at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u) * w; }; };
  const layers = [[lattice(14), 0.35], [lattice(45), 0.35], [lattice(150), 0.3]];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    const fibre = image[i] / 255;
    const cloud = layers.reduce((s, [f, k]) => s + f(x, y) * k, 0);
    data[i] = Math.max(0, Math.min(255, (cloud * 0.95 + (fibre - 0.5) * 0.9 + 0.02) * 255));
    data[i + 1] = image[i];
    data[i + 2] = rnd() * 255;
    data[i + 3] = 255;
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
