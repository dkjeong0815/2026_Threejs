// 감나무: 굵은 가지는 자리를 정해 두고, 잔가지 · 잎 · 감은 씨앗마다 다르게 자람
import * as THREE from 'three/webgpu';
import { mulberry } from './time.js';

/** 물감 색(#rrggbb)을 빛을 먹는 양으로 */
export const pigment = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b].map((v) => -Math.log(Math.max(0.012, v))); };
const BARK = 0;
const SNOW = 1;
const BIRD = 2;
export const LAST = { x: -3.32, y: 0.5, r: 0.36 }; // 까치밥

function spline(pts, step) {
  if (pts.length < 3) pts = [pts[0], [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2], pts[1]];
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(pts.length - 1, i + 2)]];
    const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let j = 0; j < n; j++) {
      const t = j / n;
      out.push([0, 1].map((k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t ** 3)));
    }
  }
  out.push(pts.at(-1));
  return out;
}

export function createTree(seed) {
  const rnd = mulberry(seed);
  const vary = (k) => (rnd() - 0.5) * k;
  const pos = [];
  const along = []; // 길이, 옆, 0..1, 종류
  const tint = []; // 색, 씨앗
  const index = [];
  function stroke(pts, w0, w1, color, kind = BARK, { press, step = 0.06 } = {}) {
    const line = spline(pts, step);
    const s = rnd() * 90;
    const total = line.reduce((v, p, i) => v + (i ? Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) : 0), 0) || 1;
    let d = 0;
    line.forEach((p, i) => {
      const [q, r] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
      const l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1;
      if (i) d += Math.hypot(p[0] - q[0], p[1] - q[1]);
      const t = d / total;
      const h = 0.5 * (press ? w0 * press(t) : w0 + (w1 - w0) * t) + 0.004;
      const [nx, ny] = [(-(r[1] - q[1]) / l) * h, ((r[0] - q[0]) / l) * h];
      const k = pos.length / 3;
      pos.push(p[0] + nx, p[1] + ny, 0, p[0] - nx, p[1] - ny, 0);
      for (const side of [1, -1]) { along.push(d, side, t, kind); tint.push(...color, s); }
      if (i) index.push(k - 2, k - 1, k, k - 1, k + 1, k);
    });
    return line;
  }

  // ---- 가지 ----
  const barks = ['#6f5646', '#5d5250', '#7a6350', '#544a4d'].map(pigment);
  const nodes = []; // 잎과 감이 달릴 자리
  const snows = [];
  const limb = (pts, w0, w1, deep = 0) => {
    const line = stroke(pts, w0, w1, barks[Math.floor(rnd() * 4)]);
    if (w0 < 0.5) snows.push([line, w0, w1]);
    return line;
  };
  const twig = (x, y, a, l, w, depth) => { // 마디마다 꺾이며 뻗는 잔가지
    const pts = [[x, y]];
    const n = 3 + Math.floor(rnd() * 2);
    for (let i = 0; i < n; i++) {
      a += vary(0.75);
      a += (Math.PI / 2 - a) * 0.05;
      x += (Math.cos(a) * l) / n;
      y += (Math.sin(a) * l) / n;
      pts.push([x, y]);
      nodes.push({ x, y, a, tip: i === n - 1, depth });
      if (depth < 2 && i < n - 1 && rnd() < 0.72) twig(x, y, a + (i % 2 ? 1 : -1) * (0.55 + rnd() * 0.5), l * (0.45 + rnd() * 0.25), w * 0.6, depth + 1);
    }
    limb(pts, w, w * 0.3);
  };
  const main = [
    [[[1.62, -3.95], [1.32, -2.95], [1.5, -1.95], [1.18, -1.05], [1.27, -0.2]], 0.7, 0.4],
    [[[1.2, -1.15], [0.35, -0.42], [-0.85, 0.12], [-1.9, 0.8], [-3.15, 0.98], [-4.35, 1.5]], 0.33, 0.055],
    [[[1.22, -0.35], [0.62, 0.68], [-0.2, 1.55], [-0.72, 2.55], [-1.5, 3.3]], 0.27, 0.05],
    [[[1.27, -0.25], [1.45, 0.9], [1.2, 2.0], [1.62, 3.05], [1.5, 3.85]], 0.3, 0.05],
    [[[1.24, -0.75], [2.25, 0.12], [3.3, 0.45], [4.3, 1.15], [5.45, 1.35]], 0.3, 0.05],
    [[[1.42, 0.65], [2.35, 1.65], [3.1, 2.4], [4.05, 3.0]], 0.2, 0.045],
  ];
  main.forEach(([pts, w0, w1], k) => {
    const line = limb(pts, w0, w1);
    if (!k) return;
    let side = 1;
    for (let i = Math.round(line.length * 0.3); i < line.length - 3; i += Math.round(8 + rnd() * 7)) {
      const [p, q] = [line[i], line[i + 2]];
      const a = Math.atan2(q[1] - p[1], q[0] - p[0]);
      side = -side;
      if (k === 1 && Math.abs(p[0] + 2.4) < 1.15) { if (side < 0 || p[0] > -2.9) continue; } // 까치와 까치밥 둘레는 비워 둠
      twig(p[0], p[1], a + side * (0.6 + rnd() * 0.55), (0.75 + rnd() * 0.75) * (1.15 - 0.4 * (i / line.length)), 0.075, 0);
    }
    const [e, f] = [line.at(-1), line.at(-4)];
    twig(e[0], e[1], Math.atan2(e[1] - f[1], e[0] - f[0]), 0.7, 0.05, 1);
  });
  // 뿌리 언저리와 옹이
  for (const [dx, w] of [[-0.62, 0.2], [0.55, 0.22], [0.1, 0.25]]) stroke([[1.55 + dx * 0.15, -3.35], [1.6 + dx * 0.5, -3.8], [1.62 + dx * 1.5, -4.02]], w, 0.03, barks[1]);
  for (let i = 0; i < 16; i++) { const y = -3.7 + rnd() * 3; const x = 1.38 + vary(0.3); stroke([[x, y], [x + vary(0.08), y + 0.18], [x + vary(0.1), y + 0.34 + rnd() * 0.2]], 0.035, 0.01, pigment('#3d3638')); }
  // 까치밥의 꼭지
  stroke([[LAST.x + 0.02, 1.02], [LAST.x + 0.03, 0.9], [LAST.x, LAST.y + 0.27]], 0.05, 0.045, barks[3]);

  // ---- 가지 위의 눈 ----
  for (const [line, w0, w1] of snows) {
    for (let i = 0; i < line.length - 3;) {
      const n = 4 + Math.floor(rnd() * 16);
      const part = line.slice(i, i + n);
      i += n + Math.floor(rnd() * 3);
      if (part.length < 3) continue;
      const w = w0 + (w1 - w0) * (i / line.length);
      const steep = Math.abs(part.at(-1)[1] - part[0][1]) / (Math.abs(part.at(-1)[0] - part[0][0]) + 0.01);
      if (steep > 1.5 && w > 0.1) continue;
      const h = Math.min(0.15, 0.035 + w * 0.42);
      stroke(part.map(([x, y]) => [x + w * 0.1, y + w * 0.36 + h * 0.2]), h, h, [0.05, 0.035, 0.012], SNOW, { press: (t) => Math.sin(Math.PI * Math.min(1, t * 0.96 + 0.02)) ** 0.4 });
    }
  }

  // ---- 까치 ----
  const [px, py] = [-2.12, 0.83];
  const B = (pts, w, color, press) => stroke(pts.map(([x, y]) => [px + x, py + y]), w, w, pigment(color), BIRD, { press, step: 0.03 });
  const oval = (t) => Math.sin(Math.PI * Math.min(1, t * 0.97 + 0.015)) ** 0.5;
  B([[0.24, 0.22], [0.62, 0.04], [1.12, -0.2]], 0.13, '#27324a', (t) => 0.6 + 0.4 * Math.sin(t * 3));  // 꼬리
  B([[0.24, 0.19], [0.6, -0.02], [1.0, -0.22]], 0.07, '#1c1d24', (t) => 1 - t * 0.4);
  B([[-0.04, 0.12], [-0.05, 0.02], [-0.08, -0.05]], 0.025, '#2a2526', () => 1);
  B([[0.06, 0.12], [0.06, 0.02], [0.03, -0.05]], 0.025, '#2a2526', () => 1);
  B([[-0.3, 0.42], [-0.08, 0.24], [0.26, 0.18]], 0.34, '#1b1c22', oval); // 몸
  B([[-0.25, 0.27], [-0.08, 0.15], [0.16, 0.13]], 0.17, '#f7f5f0', oval); // 흰 배
  B([[-0.1, 0.4], [0.12, 0.3], [0.42, 0.14]], 0.17, '#2c3d5e', (t) => (1 - t * 0.55) * oval(Math.min(1, t * 0.9 + 0.1))); // 푸른 날개
  B([[-0.17, 0.41], [-0.02, 0.36], [0.1, 0.3]], 0.085, '#f4f2ee', oval);
  B([[-0.43, 0.52], [-0.32, 0.54], [-0.2, 0.47]], 0.24, '#17181d', oval); // 머리
  B([[-0.4, 0.52], [-0.5, 0.49], [-0.61, 0.45]], 0.075, '#22201f', (t) => 1 - t * 0.85); // 부리
  B([[-0.375, 0.56], [-0.365, 0.562], [-0.355, 0.56]], 0.022, '#d8d6d0', () => 1);

  const wood = new THREE.BufferGeometry();
  wood.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  wood.setAttribute('along', new THREE.Float32BufferAttribute(along, 4));
  wood.setAttribute('tint', new THREE.Float32BufferAttribute(tint, 4));
  wood.setIndex(index);

  // ---- 잎, 꽃, 번진 잎무리, 감 ----
  const stamp = (list) => { // [x, y, 크기, 각도 | 태어남, 물듦, 짐, 종류 | 떨어질 x, y, 씨앗, 씨앗]
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    ['a', 'b', 'c'].forEach((n, k) => g.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((v) => v.slice(k * 4, k * 4 + 4))), 4)));
    g.instanceCount = list.length;
    return g;
  };
  const ground = () => -3.66 - rnd() * 0.56;
  const clear = (x, y) => Math.hypot(x - LAST.x, y - LAST.y) < 0.6;
  const leaves = [];
  const blooms = [];
  for (const n of nodes) {
    const many = n.tip ? 3 : rnd() < 0.55 ? 1 : 2;
    for (let i = 0; i < many; i++) {
      const size = 0.15 + rnd() ** 1.3 * 0.2;
      const a = n.a + (i % 2 ? 1 : -1) * (0.5 + rnd() * 0.9) + vary(0.9) - 0.75 * Math.cos(n.a);
      const [x, y] = [n.x + Math.cos(a) * size * 0.95, n.y + Math.sin(a) * size * 0.95 - 0.03];
      const early = 3.0 + rnd() * 0.75;
      leaves.push([x, y, size, a, early, 8.35 + rnd() * 1.0, 10.0 + rnd() ** 0.8 * 1.05, 0, x + 0.6 + vary(5), ground(), rnd(), rnd()]);
    }
    if (rnd() < 0.3) blooms.push([n.x + vary(0.1), n.y - 0.07, 0.055 + rnd() * 0.03, vary(3), 4.35 + rnd() * 0.3, 20, 5.1 + rnd() * 0.45, 1, n.x + vary(1.2), ground(), rnd(), rnd()]);
  }
  for (let i = leaves.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [leaves[i], leaves[j]] = [leaves[j], leaves[i]]; }
  const masses = [];
  for (let i = 0; i < 58; i++) {
    const n = nodes[Math.floor(rnd() * nodes.length)];
    masses.push([n.x + vary(0.7), n.y + vary(0.6), 0.45 + rnd() * 0.75, rnd() * 6.3, 3.2 + rnd() * 1.1, 8.7 + rnd() * 1.0, 10.1 + rnd() * 0.75, 2, 0, 0, rnd(), rnd()]);
  }
  const fruits = [];
  for (const n of [...nodes].sort(() => rnd() - 0.5)) {
    if (fruits.length >= 38) break;
    const r = 0.215 + rnd() * 0.08;
    const [x, y] = [n.x + vary(0.06), n.y - r * 0.95];
    if (y < -1.2 || clear(x, y) || fruits.some((f) => Math.hypot(f[0] - x, f[1] - y) < 0.44)) continue;
    fruits.push([x, y, r, vary(0.35), 6.0 + rnd() * 0.7, 7.7 + rnd() * 0.85, 10.65 + rnd() * 0.75, 0, 0, 0, rnd(), rnd()]);
  }
  fruits.push([LAST.x, LAST.y, LAST.r, 0.04, 6.0, 8.5, 99, 1, 0, 0, 0.31, 0.62]);
  const back = Math.round(leaves.length * 0.2);
  return { wood, leaves: stamp([...leaves.slice(back), ...blooms]), front: stamp(leaves.slice(0, back)), // 감 앞으로 드리운 잎
    masses: stamp(masses), fruits: stamp(fruits), counts: [leaves.length, blooms.length, fruits.length, index.length / 3] };
}
