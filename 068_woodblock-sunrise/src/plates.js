// 색판 새기기: 판마다 물감이 묻을 자리만 남기고, 끌로 파낸 자국은 종이색으로 남김
import { mulberry, smooth } from './time.js';

export const TALL = 10;
export const NAMES = ['바탕', '해', '노을', '새벽하늘', '구름', '먼 산', '가운데 산', '앞산', '언덕과 소나무', '먹선과 낙관'];
const [BASE, SUN, GLOW, SKY, CLOUD, FAR, MID, NEAR, HILL, KEY, SEAL, OPEN] = Array.from({ length: 12 }, (_, i) => i);

export function carve(wide, height = 1296) {
  const rnd = mulberry(2027);
  const vary = (k) => (rnd() - 0.5) * k;
  const px = height / TALL;
  const [w, h] = [Math.round(wide * px), height];
  const L = -wide / 2;
  const R = wide / 2;
  const tall = wide < 9;
  const c = Array.from({ length: 12 }, () => {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#000';
    g.fillRect(0, 0, w, h);
    g.setTransform(px, 0, 0, -px, w / 2, h);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    return g;
  });
  const ink = (v) => `rgb(${Math.round(v * 255)},${Math.round(v * 255)},${Math.round(v * 255)})`;
  const path = (g, pts, close = true) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (close) g.closePath(); };
  const fill = (k, pts, v = 1) => { c[k].fillStyle = ink(v); path(c[k], pts); c[k].fill(); };
  /** 끌 자국: 가운데가 넓고 양 끝이 뾰족한 홈 */
  const gouge = (k, x0, y0, x1, y1, width, v = 0, bend = 0) => {
    const [dx, dy] = [x1 - x0, y1 - y0];
    const l = Math.hypot(dx, dy) || 1;
    const [nx, ny] = [-dy / l, dx / l];
    const [mx, my] = [x0 + dx * 0.42 + nx * bend, y0 + dy * 0.42 + ny * bend];
    const g = c[k];
    g.fillStyle = ink(v);
    g.beginPath();
    g.moveTo(x0, y0);
    g.quadraticCurveTo(mx + nx * width, my + ny * width, x1, y1);
    g.quadraticCurveTo(mx - nx * width, my - ny * width, x0, y0);
    g.fill();
  };
  /** 칼로 깎아 살짝 모난 윤곽 */
  const cut = (pts, k = 0.012) => pts.map(([x, y]) => [x + vary(k), y + vary(k)]);
  const wave = (seed) => { const r = mulberry(seed); const p = Array.from({ length: 9 }, () => r() * 6.28); return (x) => p.reduce((s, q, i) => s + Math.sin(x * 0.55 * 1.62 ** i + q) / 1.72 ** i, 0); };

  // ---- 능선 ----
  const s = tall ? 0.8 : 1;
  const sunX = tall ? wide * 0.14 : wide * 0.17;
  const dip = (x, d, r) => d * Math.exp(-(((x - sunX) / r) ** 2)); // 해가 오를 골짜기
  const [n1, n2, n3] = [wave(5), wave(23), wave(41)];
  const ridge1 = (x) => 5.05 + 0.42 * n1(x * 1.05) - dip(x, 0.75, 2.6 * s);
  const ridge2 = (x) => 4.1 + 0.4 * n2(x * 0.95) + 0.32 * Math.abs(x - sunX) * 0.35 - dip(x, 0.35, 2.4 * s);
  const ridge3 = (x) => 3.0 + 0.3 * n3(x) + 0.55 * smooth(x, wide * 0.12, R);
  const ridge = (k, f, depth, low, edge) => {
    const g = c[k];
    for (let i = 0; i < w; i += 2) {
      const x = (i + 1 - w / 2) / px;
      const y = f(x) + edge * (Math.sin(x * 19) * Math.sin(x * 47) + Math.sin(x * 83) * 0.5);
      const grad = g.createLinearGradient(0, y, 0, y - depth); // 능선이 짙고 아래는 안개로 닦아 냄
      grad.addColorStop(0, ink(1)); grad.addColorStop(0.35, ink(0.86)); grad.addColorStop(1, ink(low));
      g.fillStyle = grad;
      g.fillRect(x - 1.2 / px, 0, 2.6 / px, y);
    }
  };
  /** 산줄기를 따라 흘러내리는 끌 자국. 해를 보는 비탈이 더 많이 파임 */
  const spurs = (k, f, count, long, width) => {
    for (let i = 0; i < count; i++) {
      const x = L + ((i + rnd()) / count) * wide;
      const slope = (f(x + 0.3) - f(x - 0.3)) / 0.6; // 봉우리 하나의 큰 비탈
      const lit = smooth(slope * (Math.sign(x - sunX) || 1), -0.05, 0.22); // 해를 보는 쪽만 파냄
      if (rnd() > lit) continue;
      const y = f(x) - 0.05 - rnd() ** 2.2 * long * 0.9;
      const l = long * (0.16 + rnd() ** 2 * 0.5);
      const lean = -Math.sign(slope || 1) * (0.5 + rnd() * 0.14);
      gouge(k, x, y, x + lean * l, y - l, width * (0.5 + rnd() * 0.8), 0, vary(0.12));
    }
  };
  ridge(FAR, ridge1, 1.9, 0.12, 0.012);
  spurs(FAR, ridge1, wide * 16, 0.8, 0.017);
  ridge(MID, ridge2, 1.9, 0.14, 0.014);
  spurs(MID, ridge2, wide * 17, 0.95, 0.023);
  ridge(NEAR, ridge3, 2.6, 0.42, 0.02);
  // 앞산 등성이에 선 작은 나무들
  for (let x = L; x < R; x += 0.05 + rnd() * 0.12) {
    if (n1(x * 2.3 + 7) < 0.1) continue;
    const y = ridge3(x) - 0.03;
    const t = 0.1 + rnd() * 0.17;
    fill(NEAR, cut([[x - t * 0.34, y], [x - t * 0.12, y + t * 0.55], [x, y + t], [x + t * 0.14, y + t * 0.5], [x + t * 0.36, y]], 0.02));
  }
  spurs(NEAR, ridge3, wide * 20, 0.95, 0.028);

  // 골짜기의 다랑논: 완만하게 휘는 논두렁
  for (let j = 0; j < 9; j++) for (let x = wide * 0.1; x < R; x += 0.5 + rnd() * 0.5) {
    const y = (q) => 1.78 - j * 0.2 - j * j * 0.012 + 0.09 * Math.sin(q * 0.9 + j * 0.7) + 0.05 * Math.sin(q * 2.1 + j);
    const l = 0.55 + rnd() * 0.5;
    gouge(NEAR, x, y(x), x + l, y(x + l), 0.02 + j * 0.0035, 0);
    if (j > 0) for (let i = 0; i < 3; i++) { const a = x + rnd() * 0.6; const b = y(a) + 0.05 + rnd() * 0.1; gouge(NEAR, a, b, a + 0.12 + rnd() * 0.16, b, 0.01, 0.1); }
  }

  // ---- 언덕 ----
  const edgeX = tall ? wide * 0.34 : wide * 0.13;
  const top = (x) => (x < edgeX ? 2.02 + 0.5 * smooth(-x, -edgeX, wide * 0.45) + 0.05 * n2(x * 2) - 0.45 * smooth(x, edgeX - 1.6 * s, edgeX) : 1.57 - 1.5 * smooth(x, edgeX, edgeX + 4.2 * s) ** 0.8 + 0.05 * n3(x * 2.4));
  const hill = [];
  for (let x = L; x <= R; x += 0.04) hill.push([x, Math.max(-0.1, top(x) + 0.012 * Math.sin(x * 60) * Math.sin(x * 23))]);
  const hillShape = [...hill, [R, -0.2], [L, -0.2]];
  for (const k of [MID, NEAR]) fill(k, hillShape, 0.62); // 언덕에 가릴 자리는 파지 않고 남김
  fill(HILL, hillShape);
  for (let i = 0; i < wide * 62; i++) { // 풀결: 비탈을 따라 누운 짧은 끌 자국
    const x = L + rnd() * wide;
    const d = rnd() ** 0.8 * 2.3;
    const y = top(x) - 0.07 - d;
    if (y < -0.1) continue;
    const k = (top(x + 0.1) - top(x - 0.1)) / 0.2;
    const l = (0.16 + rnd() * 0.4) * (0.7 + d * 0.35);
    if (n1(x * 1.3 + d * 1.9) + 0.35 * (x - sunX * 0.3) * 0.25 < -0.35 + d * 0.22) continue;
    gouge(HILL, x - l / 2, y - (k * l) / 2, x + l / 2, y + (k * l) / 2 + vary(0.03), 0.01 + rnd() * 0.02, 0, vary(0.05));
  }
  fill(KEY, []);
  for (let x = L; x < edgeX + 3 * s; x += 0.045 + rnd() * 0.07) { // 등성이의 풀
    const y = top(x) - 0.03;
    const l = 0.05 + rnd() ** 2 * 0.2;
    gouge(HILL, x, y, x + 0.02 + vary(0.08), y + l, 0.013, 1);
  }

  // ---- 구름: 판화식 가로 띠 ----
  const cloud = (x, y, l, t, v = 0.9) => {
    const g = c[CLOUD];
    g.strokeStyle = ink(v);
    for (const [dx, dy, dl, dt] of [[0, 0, 1, 1], [-0.12, 0.85, 0.62, 0.8], [0.17, -0.85, 0.7, 0.72], [0.05, 1.6, 0.3, 0.6]]) {
      g.lineWidth = t * dt;
      g.beginPath(); g.moveTo(x + (dx - dl / 2) * l, y + dy * t); g.lineTo(x + (dx + dl / 2) * l, y + dy * t); g.stroke();
    }
    for (let i = 0; i < l * 9; i++) { const gx = x + vary(l * 0.95); const gl = 0.3 + rnd() * 0.8; const gy = y + vary(t * 2.4); gouge(CLOUD, gx - gl / 2, gy, gx + gl / 2, gy, 0.012, 0); }
  };
  const clouds = tall ? [[-1.4, 8.15, 2.6, 0.2], [1.7, 7.2, 2.4, 0.17], [-1.9, 6.45, 1.9, 0.14]] : [[-5.4, 8.35, 4.4, 0.24], [-1.2, 7.2, 3.0, 0.17], [5.6, 8.0, 4.0, 0.2], [1.6, 6.32, 2.9, 0.15], [7.2, 6.55, 2.8, 0.16]];
  clouds.forEach((p) => cloud(...p));

  // ---- 하늘을 칠하는 판들 ----
  const over = []; // 먼 산보다 위
  for (let x = L; x <= R + 0.02; x += 0.03) over.push([x, ridge1(x) + 0.01]);
  const skyShape = [...over, [R, 10.1], [L, 10.1]];
  // 하늘이 열린 자리: 먼 산이나 가운데 산이 가리지 않는 곳
  fill(OPEN, [[L, -0.1], [R, -0.1], [R, 10.1], [L, 10.1]]);
  c[OPEN].fillStyle = ink(0);
  for (let i = 0; i < w; i += 2) { const x = (i + 1 - w / 2) / px; c[OPEN].fillRect(x - 1.2 / px, -0.1, 2.6 / px, Math.max(ridge1(x), ridge2(x)) + 0.1); }
  fill(BASE, [[L, -0.1], [R, -0.1], [R, 10.1], [L, 10.1]]);
  fill(GLOW, [[L, -0.1], [R, -0.1], [R, 10.1], [L, 10.1]]);
  fill(SKY, skyShape);
  for (let i = 0; i < wide * 11; i++) { // 하늘의 가는 가로결
    const x = L + rnd() * wide;
    const y = 5.6 + rnd() * 4.2;
    const l = 0.3 + rnd() * 1.4;
    gouge(rnd() < 0.5 ? SKY : GLOW, x - l / 2, y, x + l / 2, y + vary(0.02), 0.008 + rnd() * 0.008, 0);
  }
  c[SUN].fillStyle = ink(1); c[SUN].fillRect(L, 0, wide, 10); // 해는 자리가 움직여 계산으로 새김

  // ---- 골짜기의 마을 ----
  const wipe = (pts, from = BASE, to = HILL) => { for (let k = from; k <= to; k++) if (k !== SUN) fill(k, pts, 0); };
  const vx = tall ? wide * 0.3 : wide * 0.29;
  const vy = tall ? 2.55 : 1.95;
  for (const [hx, hy, hs] of [[-0.95, 0.24, 0.8], [0.05, 0.4, 0.72], [0.85, 0.16, 0.92], [-0.25, -0.12, 1.05], [1.75, 0.38, 0.75]]) {
    const [x, y, k] = [vx + hx * (tall ? 0.62 : 1.1), vy + hy, hs * (tall ? 0.34 : 0.52)];
    wipe([[x - 0.62 * k, y], [x + 0.62 * k, y], [x + 0.62 * k, y + 0.42 * k], [x - 0.62 * k, y + 0.42 * k]], FAR, HILL);
    const roof = [[x - 0.98 * k, y + 0.42 * k], [x - 0.8 * k, y + 0.5 * k], [x - 0.55 * k, y + 0.82 * k], [x + 0.55 * k, y + 0.82 * k], [x + 0.8 * k, y + 0.5 * k], [x + 0.98 * k, y + 0.42 * k], [x + 0.6 * k, y + 0.36 * k], [x - 0.6 * k, y + 0.36 * k]];
    fill(KEY, roof, 0.95);
    for (let i = -4; i <= 4; i++) gouge(KEY, x + i * 0.12 * k, y + 0.78 * k, x + i * 0.17 * k, y + 0.46 * k, 0.012, 0);
    for (const d of [-0.6, -0.2, 0.2, 0.6]) gouge(KEY, x + d * k, y, x + d * k, y + 0.4 * k, 0.016, 1);
    fill(KEY, [[x - 0.12 * k, y + 0.02], [x + 0.12 * k, y + 0.02], [x + 0.12 * k, y + 0.27 * k], [x - 0.12 * k, y + 0.27 * k]], 0.8);
  }

  // ---- 소나무 ----
  const pineX = tall ? L + 0.75 : L + 2.15;
  const P = (x, y) => [pineX + x * s, top(pineX) + y * s];
  const limb = (pts, w0, w1) => {
    const pt = [];
    for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < 10; j++) {
      const t = j / 10;
      const [a, b, d, e] = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(pts.length - 1, i + 2)]];
      pt.push([0, 1].map((q) => 0.5 * (2 * b[q] + (d[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * d[q] - e[q]) * t * t + (3 * b[q] - a[q] - 3 * d[q] + e[q]) * t ** 3)));
    }
    pt.push(pts.at(-1));
    const side = (q) => pt.map(([x, y], i) => { const [a, b] = [pt[Math.max(0, i - 1)], pt[Math.min(pt.length - 1, i + 1)]]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; const r = ((w0 + (w1 - w0) * (i / pt.length)) / 2) * (1 + vary(0.16)); return P(x - (q * (b[1] - a[1]) * r) / l, y + (q * (b[0] - a[0]) * r) / l); });
    const shape = [...side(1), ...side(-1).reverse()];
    fill(HILL, shape);
    fill(KEY, shape, 0.92);
    if (w0 > 0.2) for (let i = 0; i < pt.length * 4; i++) { // 거북 등 같은 껍질
      const j = Math.floor(rnd() * (pt.length - 2));
      const r = (w0 + (w1 - w0) * (j / pt.length)) * 0.42;
      const o = vary(2) * r;
      const [x, y] = P(pt[j][0] + o + r * 0.12, pt[j][1]);
      const [qx, qy] = P(pt[j + 1][0] + o * 0.98 + r * 0.12, pt[j + 1][1] + 0.05);
      if (rnd() < 0.42 + o / r * 0.3) gouge(KEY, x, y, qx, qy, 0.012 + rnd() * 0.014, 0);
    }
  };
  for (const [a, b, d] of [[-0.62, -0.03, 0.34], [-0.42, -0.12, 0.2], [0.16, -0.16, 0.14], [0.62, -0.1, 0.24], [0.86, -0.03, 0.4]]) { // 드러난 뿌리
    const root = [P(-0.2, d + 0.22), P(a * 0.6, d * 0.42), P(a, b), P(a * 0.62, b - 0.03), P(0.08, -0.08), P(0.32, d + 0.16)];
    fill(HILL, root); fill(KEY, root, 0.92);
  }
  const tuft = (x, y, l, t) => { // 위로 봉긋하고 아래는 평평한 솔잎 뭉치
    const g = [];
    const m = Math.round(l * 26);
    for (let i = 0; i <= m; i++) { const a = Math.PI * (i / m); const q = 1 + (i % 2 ? 0.13 : -0.05) + vary(0.06); g.push(P(x - Math.cos(a) * l * q * 0.5, y + Math.sin(a) ** 0.75 * t * q)); }
    for (let i = 0; i <= m; i++) { const u = 1 - i / m; g.push(P(x + (u - 0.5) * l * 0.95, y - 0.05 - (i % 2 ? 0.07 : 0) * Math.sin(u * 3.14))); }
    fill(HILL, g);
    for (let i = 0; i < l * t * 210; i++) { // 솔잎: 먹선은 아래쪽, 파낸 결은 해 쪽
      const u = vary(0.92);
      const v = rnd();
      const hh = Math.sqrt(Math.max(0, 1 - (u * 2) ** 2)) * t;
      const [nx, ny] = P(x + u * l, y + v * hh * 0.9);
      const a = Math.PI / 2 - u * 1.7 + vary(0.5);
      const q = 0.1 * s + rnd() * 0.07;
      if (rnd() < 0.8 - v * 0.75) gouge(KEY, nx, ny, nx + Math.cos(a) * q, ny + Math.sin(a) * q, 0.014, 1);
      else if (v > 0.35) gouge(HILL, nx, ny, nx + Math.cos(a) * q, ny + Math.sin(a) * q, 0.013, 0);
    }
  };
  limb([[0.08, -0.02], [0.05, 0.7], [-0.32, 1.7], [-0.1, 2.75], [0.45, 3.6], [0.3, 4.5], [0.55, 5.3]], 0.52, 0.17);
  limb([[-0.18, 2.3], [0.6, 2.75], [1.5, 2.72], [2.35, 3.05]], 0.2, 0.06);
  limb([[0.42, 3.55], [1.2, 4.1], [2.1, 4.12], [2.9, 4.45]], 0.19, 0.05);
  limb([[-0.02, 2.9], [-0.7, 3.4], [-1.4, 3.5]], 0.17, 0.06);
  limb([[0.33, 4.4], [-0.35, 4.85], [-1.0, 4.95]], 0.14, 0.05);
  for (const q of [[1.35, 2.82, 1.35, 0.42], [2.35, 3.05, 1.5, 0.48], [1.45, 4.18, 1.4, 0.46], [2.6, 4.42, 1.75, 0.55], [-0.95, 3.5, 1.5, 0.5], [-0.75, 4.95, 1.45, 0.5], [0.55, 5.2, 1.9, 0.68], [1.3, 5.0, 1.1, 0.4], [0.15, 4.15, 0.9, 0.35]]) tuft(...q);

  // ---- 양 ----
  const sheep = (x, y, k, { lamb = false } = {}) => {
    const Q = (a, b) => [x + a * k, y + b * k];
    const blob = (cx, cy, rx, ry, n, bump) => { // 뭉게뭉게한 윤곽
      const pts = [];
      for (let i = 0; i < n; i++) for (let j = 0; j < 9; j++) {
        const a = ((i + j / 9) / n) * Math.PI * 2;
        const r = 1 + bump * Math.sin((j / 9) * Math.PI) ** 0.8;
        pts.push(Q(cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r));
      }
      return pts;
    };
    const body = blob(0, 0.93, 0.8, 0.5, 15, 0.13);
    const neck = blob(0.72, 1.28, 0.33, 0.38, 9, 0.15);
    const legs = [[-0.52, 0.1], [-0.3, 0.02], [0.4, 0.1], [0.6, 0.02]];
    const face = [[0.78, 1.62], [0.96, 1.67], [1.12, 1.56], [1.3, 1.36], [1.36, 1.25], [1.31, 1.16], [1.2, 1.15], [1.05, 1.24], [0.9, 1.28], [0.8, 1.38]].map((p) => Q(...p));
    for (const [lx, up] of legs) {
      const leg = [[lx - 0.075, 0.62], [lx + 0.085, 0.62], [lx + 0.06, 0.3 + up], [lx + 0.05, 0.1], [lx + 0.09, -0.02], [lx - 0.06, -0.02], [lx - 0.045, 0.3 + up]].map((p) => Q(...p));
      wipe(leg);
      fill(KEY, leg, 0.95);
      gouge(KEY, ...Q(lx + 0.035, 0.5), ...Q(lx + 0.02, 0.1), 0.014 * k, 0);
    }
    for (const shape of [body, neck]) { wipe(shape); fill(KEY, shape, 0); }
    const g = c[KEY];
    g.strokeStyle = ink(1);
    g.lineWidth = 0.034 * k;
    for (const shape of [body, neck]) { path(g, cut(shape, 0.008)); g.stroke(); }
    for (const [cx, cy, rx, ry] of [[0, 0.93, 0.78, 0.48], [0.72, 1.28, 0.31, 0.36]]) { g.fillStyle = ink(0); g.beginPath(); const [ex, ey] = Q(cx, cy); g.ellipse(ex, ey, rx * k * 0.985, ry * k * 0.985, 0, 0, 7); g.fill(); }
    // 털의 그늘과 곱슬
    c[CLOUD].fillStyle = ink(0.85);
    const spots = [];
    for (let i = 0; i < 900; i++) {
      const a = rnd() * 6.28;
      const r = Math.sqrt(rnd()) * 0.86;
      const [cx, cy] = rnd() < 0.8 ? [Math.cos(a) * r * 0.8, 0.93 + Math.sin(a) * r * 0.48] : [0.72 + Math.cos(a) * r * 0.28, 1.25 + Math.sin(a) * r * 0.32];
      const gap = lamb ? 0.2 : 0.155;
      if (spots.some((p) => Math.hypot(p[0] - cx, p[1] - cy) < gap) || (cx > 0.5 && cy > 1.28)) continue;
      spots.push([cx, cy]);
      const deep = smooth(-cy, -0.86, -0.72) + smooth(-cx, 0.55, 0.62) * 0.7;
      const [ex, ey] = Q(cx, cy);
      const q = (lamb ? 0.082 : 0.066) * (0.85 + rnd() * 0.3) * k;
      if (rnd() < deep) { c[CLOUD].beginPath(); c[CLOUD].arc(ex, ey, q * 1.75, 0, 7); c[CLOUD].fill(); }
      g.lineWidth = 0.021 * k;
      g.beginPath();
      const st = rnd() * 6;
      for (let j = 0; j <= 16; j++) { const t = j / 16; const rr = q * (1 - t * 0.75); const p = [ex + Math.cos(st + t * 8) * rr, ey + Math.sin(st + t * 8) * rr]; if (j) g.lineTo(...p); else g.moveTo(...p); }
      g.stroke();
    }
    wipe(face);
    fill(KEY, face, 0.96);
    const ear = [[0.84, 1.5], [0.7, 1.52], [0.5, 1.42], [0.46, 1.34], [0.62, 1.34], [0.8, 1.4]].map((p) => Q(...p));
    wipe(ear); fill(KEY, ear, 0.96);
    gouge(KEY, ...Q(0.8, 1.46), ...Q(0.52, 1.37), 0.016 * k, 0);
    gouge(KEY, ...Q(0.99, 1.52), ...Q(1.09, 1.47), 0.024 * k, 0); // 눈
    gouge(KEY, ...Q(1.05, 1.57), ...Q(1.31, 1.29), 0.011 * k, 0);
    gouge(KEY, ...Q(1.22, 1.22), ...Q(1.32, 1.22), 0.009 * k, 0);
    // 정수리의 털
    const crown = blob(0.86, 1.65, 0.16, 0.1, 7, 0.22);
    wipe(crown); fill(KEY, crown, 0); g.lineWidth = 0.028 * k; path(g, crown); g.stroke();
    if (!lamb) { // 말린 뿔: 바탕 노랑만 남김
      const horn = [];
      for (let j = 0; j <= 40; j++) { const t = j / 40; const a = 1.75 + t * 5.2; const r = 0.27 * (1 - t * 0.62); horn.push([Q(0.72 + Math.cos(a) * r, 1.5 + Math.sin(a) * r), 0.13 * (1 - t * 0.75) * k]); }
      for (const [paint, extra] of [[(p, r) => { c[KEY].fillStyle = ink(1); c[KEY].beginPath(); c[KEY].arc(...p, r, 0, 7); c[KEY].fill(); }, 0.022 * k], [(p, r) => { for (const kk of [KEY, CLOUD, GLOW, SKY, FAR, MID, NEAR, HILL]) { c[kk].fillStyle = ink(0); c[kk].beginPath(); c[kk].arc(...p, r, 0, 7); c[kk].fill(); } c[BASE].fillStyle = ink(1); c[BASE].beginPath(); c[BASE].arc(...p, r, 0, 7); c[BASE].fill(); }, 0]]) horn.forEach(([p, r]) => paint(p, r / 2 + extra));
      for (let j = 3; j < 34; j += 3) { const [[ax, ay], r] = horn[j]; const [cx, cy] = Q(0.72, 1.5); const l = Math.hypot(ax - cx, ay - cy) || 1; const [ux, uy] = [((ax - cx) / l) * r * 0.45, ((ay - cy) / l) * r * 0.45]; gouge(KEY, ax - ux, ay - uy, ax + ux, ay + uy, 0.012 * k, 1); }
    }
  };
  const sx = tall ? wide * 0.02 : -wide * 0.115;
  sheep(sx, top(sx) + 0.02, tall ? 1.1 : 1.5);
  const lx = sx + (tall ? 1.62 : 2.32);
  sheep(lx, top(lx) + 0.03, tall ? 0.56 : 0.78, { lamb: true });
  for (let i = 0; i < 46; i++) { const x = sx - 1.4 * s + rnd() * 4.8 * s; const y = top(x) - 0.06; gouge(HILL, x, y, x + vary(0.1), y + 0.1 + rnd() * 0.16, 0.014, 1); }

  // ---- 기러기, 제목, 도장 ----
  const geese = tall ? [[-0.4, 7.6], [-0.05, 7.78], [0.3, 7.7], [0.0, 7.4], [0.6, 7.5]] : [[-1.6, 8.2], [-1.15, 8.42], [-0.7, 8.3], [-0.25, 8.52], [-1.25, 7.98], [-0.85, 7.78], [-0.4, 7.92]];
  for (const [x, y] of geese) { const k = 0.17 + rnd() * 0.05; const a = vary(0.6); gouge(KEY, x, y, x - k * 1.15, y + k * (0.45 + a), 0.026, 1, 0.05); gouge(KEY, x, y, x + k * 1.15, y + k * (0.5 - a), 0.026, 1, -0.05); gouge(KEY, x - 0.05, y - 0.03, x + 0.13, y + 0.02, 0.022, 1); }
  const write = (k, text, x, y, size, v, font = '700') => { const g = c[k]; g.save(); g.scale(1, -1); g.fillStyle = ink(v); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${font} ${size}px 'Nanum Myeongjo', 'Noto Serif KR', Batang, serif`; [...text].forEach((t, i) => g.fillText(t, x, -y + i * size * 1.18)); g.restore(); };
  const tx = R - (tall ? 0.5 : 0.72);
  const ty = 9.45;
  const box = [[tx - 0.29, ty], [tx + 0.29, ty], [tx + 0.29, ty - 3.02], [tx - 0.29, ty - 3.02]];
  wipe(box);
  c[KEY].strokeStyle = ink(1); c[KEY].lineWidth = 0.035; path(c[KEY], cut(box)); c[KEY].stroke();
  write(KEY, '정미년첫해돋이', tx, ty - 0.29, 0.345, 1);
  const sq = [[tx - 0.27, ty - 3.17], [tx + 0.27, ty - 3.17], [tx + 0.27, ty - 3.71], [tx - 0.27, ty - 3.71]];
  wipe(sq);
  fill(SEAL, cut(sq, 0.05));
  write(SEAL, '새', tx, ty - 3.44, 0.42, 0);

  // 세 장의 그림에 네 판씩 담음
  const raw = c.map((g) => g.getImageData(0, 0, w, h).data);
  const maps = [0, 1, 2].map((m) => {
    const out = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) for (let k = 0; k < 4; k++) out[i * 4 + k] = raw[m * 4 + k][i * 4];
    return out;
  });
  return { maps, w, h, sunX, sunR: tall ? 1.12 : 1.42 };
}

/** R 나뭇결, G 물감의 얼룩, B 굵은 얼룩, A 종이 섬유 (이어 붙는 무늬) */
export function grain(size = 1024) {
  const layer = (nx, ny, seed) => { const r = mulberry(seed); const v = Float32Array.from({ length: nx * ny }, r); return (x, y) => { const [a, b] = [x * nx, y * ny]; const [i, j] = [Math.floor(a), Math.floor(b)]; const [f, g] = [a - i, b - j]; const [s, t] = [f * f * (3 - 2 * f), g * g * (3 - 2 * g)]; const at = (p, q) => v[(((q % ny) + ny) % ny) * nx + (((p % nx) + nx) % nx)]; return (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t; }; };
  const [a, b, d, e, f, g, m, n] = [layer(3, 5, 1), layer(7, 11, 2), layer(10, 340, 3), layer(260, 260, 4), layer(512, 512, 5), layer(9, 9, 6), layer(30, 30, 7), layer(300, 60, 8)];
  const knots = [[0.27, 0.36], [0.74, 0.81]];
  const out = new Uint8Array(size * size * 4);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const [x, y] = [i / size, j / size];
    let ring = y * 26 + a(x, y) * 7 + b(x, y) * 1.6;
    for (const [kx, ky] of knots) { const [dx, dy] = [x - kx, y - ky]; ring += Math.sign(dy) * 2.6 * Math.exp(-(dx * dx * 60 + dy * dy * 420)); }
    const saw = ring - Math.floor(ring); // 봄결은 천천히, 여름결은 갑자기
    const k = (j * size + i) * 4;
    out[k] = 255 * Math.min(1, Math.max(0, 0.62 * Math.min(saw ** 2.2, (1 - saw) * 7) + 0.38 * d(x, y)));
    out[k + 1] = 255 * (0.55 * e(x, y) + 0.45 * f(x, y));
    out[k + 2] = 255 * (0.6 * g(x, y) + 0.4 * m(x, y));
    out[k + 3] = 255 * (0.5 * n(x, y) + 0.5 * n(y, x + 0.3));
  }
  return { data: out, size };
}
