// 위에서 내려다본 들판을 과슈로. 불투명한 색을 넓은 붓에서 좁은 붓으로 세 번 덮어 칠함
import { mulberry, smooth } from './time.js';

export const TALL = 10;
export const SUN = [0.88, -0.47]; // 그림자가 눕는 쪽
const mix = (a, b, t) => a + (b - a) * t;
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

function noise(rnd) {
  const v = Float32Array.from({ length: 4096 }, rnd);
  const at = (i, j) => v[((j & 63) << 6) | (i & 63)];
  return (x, y) => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [f, g] = [x - i, y - j];
    const [s, t] = [f * f * (3 - 2 * f), g * g * (3 - 2 * g)];
    return mix(mix(at(i, j), at(i + 1, j), s), mix(at(i, j + 1), at(i + 1, j + 1), s), t);
  };
}

export function createField(wide, seed) {
  const rnd = mulberry(seed);
  const vary = (k) => (rnd() - 0.5) * k;
  const n = noise(rnd);
  const tall = wide < 9;
  const [ex, ey] = tall ? [wide * 0.43, 4.35] : [wide * 0.415, 4.2];
  const cx = tall ? 0 : -wide * 0.035;
  /** 풀밭 안이면 +, 밖이면 - (대략의 거리) */
  const meadow = (x, y) => {
    const r = (Math.abs((x - cx) / ex) ** 3 + Math.abs(y / ey) ** 3) ** (1 / 3);
    return (1 - r) * Math.min(ex, ey) + (n(x * 0.5 + 9, y * 0.5) - 0.5) * 0.9;
  };
  const river = (x, y) => Math.abs(x - wide * 0.455 - 0.42 * Math.sin(y * 0.62 + seed) - 0.16 * Math.sin(y * 1.7)) - 0.27;
  /** 양 떼가 도는 길 */
  const p0 = rnd() * 6.28;
  const route = (s) => {
    const a = s * Math.PI * 2;
    return tall
      ? [ex * (0.62 * Math.sin(a * 2 + 0.4) + 0.1 * Math.sin(a * 3 + p0)), ey * 0.74 * Math.cos(a)]
      : [cx + ex * (0.74 * Math.cos(a) + 0.07 * Math.sin(a * 3 + p0)), ey * (0.6 * Math.sin(a * 2) + 0.13 * Math.sin(a * 3 + p0))];
  };
  const way = Array.from({ length: 240 }, (_, i) => route(i / 240));
  const near = (x, y) => Math.min(...way.map(([a, b]) => Math.hypot(a - x, b - y)));

  // ---- 나무, 연못, 바위 ----
  const things = []; // [x, y, r, 종류]
  const put = (kind, count, r0, r1, ok) => { for (let i = 0, k = 0; i < 1500 && k < count; i++) { const r = r0 + rnd() * (r1 - r0); const [x, y] = [(rnd() - 0.5) * wide, (rnd() - 0.5) * TALL]; if (ok(x, y, r) && things.every((t) => Math.hypot(t[0] - x, t[1] - y) > t[2] + r + 0.12)) { things.push([x, y, r, kind]); k++; } } };
  put('pond', 1, tall ? 0.42 : 0.62, tall ? 0.5 : 0.78, (x, y, r) => meadow(x, y) > 0.9 && near(x, y) > r + 0.55);
  put('tree', tall ? 5 : 9, 0.24, 0.42, (x, y, r) => meadow(x, y) > 0.35 && near(x, y) > r + 0.5);
  put('house', tall ? 2 : 4, 0.3, 0.4, (x, y) => meadow(x, y) < -0.42 && river(x, y) > 0.4 && Math.abs(x) < wide / 2 - 0.35 && Math.abs(y) < 4.6);
  put('tree', tall ? 26 : 64, 0.16, 0.34, (x, y) => meadow(x, y) < 0.05 && river(x, y) > 0.2);

  // ---- 붓질 ----
  const px = 144;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(wide * px);
  canvas.height = TALL * px;
  const c = canvas.getContext('2d');
  c.setTransform(px, 0, 0, -px, canvas.width / 2, canvas.height / 2);
  c.lineCap = 'butt';
  const greens = ['#5d8a63', '#6f9a68', '#83a96c', '#98b875', '#adc583'].map(rgb);
  const lands = ['#d8b15c', '#ead08c', '#cf8f74', '#7ba383', '#4f8078', '#b9764f', '#e3bfa0', '#9db56b'].map(rgb);
  const plot = (x, y) => { // 밭뙈기
    const a = 0.32 + (n(x * 0.12, y * 0.12) - 0.5) * 0.5;
    const [u, v] = [x * Math.cos(a) + y * Math.sin(a), -x * Math.sin(a) + y * Math.cos(a)];
    const i = Math.floor(u / 1.55);
    const j = Math.floor((v + (i & 1) * 0.6) / 1.05);
    const q = mulberry(i * 131 + j * 977 + seed)();
    return { q, angle: a + (q > 0.5 ? Math.PI / 2 : 0), v: q > 0.5 ? u : v, edge: Math.min(u / 1.55 - i, i + 1 - u / 1.55) };
  };
  const pick = (x, y) => {
    const w = river(x, y);
    if (w < 0) return [w > -0.07 ? rgb('#cfe0cf') : rgb(n(x * 2, y * 0.7) > 0.55 ? '#8dbfc0' : '#6fa9b2'), Math.PI / 2 + 0.2 * Math.cos(y * 0.6)];
    const m = meadow(x, y);
    if (m > 0) { // 풀밭: 몇 가지 초록이 뚜렷이 나뉨
      const v = n(x * 0.42, y * 0.55) * 0.62 + n(x * 1.3 + 7, y * 1.6) * 0.38 + (0.09 * (y - x * 0.4)) / 4;
      return [greens[Math.max(0, Math.min(4, Math.floor((v - 0.17) * 7.4)))], 0.35 + (n(x * 0.3 + 30, y * 0.3) - 0.5) * 2.2];
    }
    const p = plot(x, y);
    const base = lands[Math.floor(p.q * 7.99)];
    const furrow = Math.sin(p.v * 38) > 0.25 ? 0.88 : 1.03;
    return [base.map((k) => k * furrow), p.angle];
  };
  /** 납작붓 한 번. 털 가닥마다 색이 조금씩 다름 */
  const stroke = (x, y, a, l, w, col, alpha = 1, bend = 0) => {
    const [dx, dy] = [Math.cos(a), Math.sin(a)];
    const hairs = Math.max(2, Math.round(w / 0.026));
    c.globalAlpha = alpha;
    for (let i = 0; i < hairs; i++) {
      const o = ((i + 0.5) / hairs - 0.5) * w;
      const k = 1 + vary(0.1);
      c.strokeStyle = `rgb(${col.map((v) => Math.min(255, v * k) | 0).join()})`;
      c.lineWidth = (w / hairs) * 1.35;
      const [s, e] = [-l / 2 + vary(l * 0.16), l / 2 + vary(l * 0.3)];
      c.beginPath();
      c.moveTo(x + dx * s - dy * o, y + dy * s + dx * o);
      c.quadraticCurveTo(x - dy * (o + bend), y + dx * (o + bend), x + dx * e - dy * o, y + dy * e + dx * o);
      c.stroke();
    }
    c.globalAlpha = 1;
  };
  c.fillStyle = '#83a96c';
  c.fillRect(-wide / 2, -5, wide, 10);
  for (const [count, l, w] of [[45, 0.85, 0.34], [120, 0.42, 0.17], [150, 0.22, 0.075]]) for (let i = 0; i < count * wide; i++) {
    const [x, y] = [(rnd() - 0.5) * (wide + 0.4), (rnd() - 0.5) * 10.4];
    const [col, a] = pick(x, y);
    const fine = Math.min(1, 0.35 + Math.abs(meadow(x, y)) * 1.5); // 경계에서는 짧게
    stroke(x, y, a + vary(0.4), l * fine * (0.7 + rnd() * 0.6), w * (0.4 + 0.6 * fine), col, 0.94, vary(0.05));
  }
  // 풀밭의 마른 붓 자국과 풀꽃
  for (let i = 0; i < wide * 70; i++) {
    const [x, y] = [(rnd() - 0.5) * wide, (rnd() - 0.5) * 10];
    if (meadow(x, y) < 0.1) continue;
    if (rnd() < 0.72) stroke(x, y, 1.2 + vary(0.9), 0.07 + rnd() * 0.08, 0.02, rgb(rnd() < 0.55 ? '#c3d596' : '#4c7a59'), 0.9);
    else if (n(x * 0.8 + 40, y * 0.8) > 0.56) { c.fillStyle = rnd() < 0.7 ? '#f5ecd2' : '#e79a77'; c.beginPath(); c.arc(x, y, 0.014 + rnd() * 0.014, 0, 7); c.fill(); }
  }
  // 울타리 덤불
  const dab = (x, y, r, col) => { c.fillStyle = `rgb(${col.map((v) => Math.min(255, v * (1 + vary(0.09))) | 0).join()})`; c.beginPath(); c.ellipse(x, y, r * (0.8 + rnd() * 0.5), r * (0.65 + rnd() * 0.4), rnd() * 3, 0, 7); c.fill(); };
  const rim = [];
  for (let i = 0; i < 9000; i++) { const [x, y] = [(rnd() - 0.5) * wide, (rnd() - 0.5) * 10]; if (Math.abs(meadow(x, y)) < 0.055 && river(x, y) > 0.05) rim.push([x, y]); }
  rim.forEach(([x, y]) => dab(x + SUN[0] * 0.12, y + SUN[1] * 0.12, 0.085, rgb('#3f6a5f')));
  rim.forEach(([x, y]) => dab(x, y, 0.07, rgb('#55825a')));
  rim.forEach(([x, y]) => rnd() < 0.6 && dab(x - 0.025, y + 0.025, 0.036, rgb('#a5bf74')));

  const shadow = rgb('#40695f');
  things.sort((a, b) => b[1] - a[1]);
  for (const [x, y, r, kind] of things) {
    if (kind === 'pond') {
      const blob = (k, col) => { c.fillStyle = col; c.beginPath(); for (let i = 0; i <= 60; i++) { const a = (i / 60) * 6.283; const q = r * k * (1 + 0.13 * Math.sin(a * 2 + 1) + 0.06 * Math.sin(a * 3)); c.lineTo(x + Math.cos(a) * q * 1.15, y + Math.sin(a) * q * 0.8); } c.fill(); };
      blob(1.12, '#cdb97d'); blob(1.02, '#dfe6cd'); blob(0.96, '#6fa9b2');
      for (let i = 0; i < 46; i++) { const a = rnd() * 6.28; const q = Math.sqrt(rnd()) * r * 0.72; stroke(x + Math.cos(a) * q * 1.1, y + Math.sin(a) * q * 0.75, 0.1 + vary(0.2), 0.12 + rnd() * 0.25, 0.03, rgb(rnd() < 0.6 ? '#8fc1c1' : '#d7e7da'), 0.95); }
      continue;
    }
    if (kind === 'house') {
      const a = 0.32 + vary(0.5);
      const [ux, uy] = [Math.cos(a), Math.sin(a)];
      const at = (p, q) => [x + ux * p - uy * q, y + uy * p + ux * q];
      const poly = (pts, col) => { c.fillStyle = col; c.beginPath(); pts.forEach((p) => c.lineTo(...p)); c.fill(); };
      const [w, h] = [r * 1.25, r * 0.72];
      const box = [at(-w, -h), at(w, -h), at(w, h), at(-w, h)];
      for (let k = 0; k <= 8; k++) poly(box.map(([p, q]) => [p + SUN[0] * 0.075 * k, q + SUN[1] * 0.075 * k]), '#456a5e');
      poly([at(-w, 0), at(w, 0), at(w, h), at(-w, h)], '#e98a68');
      poly([at(-w, -h), at(w, -h), at(w, 0), at(-w, 0)], '#b85c4a');
      for (let k = 0; k < 26; k++) { const [p, q] = [vary(1.8) * w, vary(1.8) * h]; const [sx, sy] = at(p, q); stroke(sx, sy, a + Math.PI / 2, 0.16, 0.03, rgb(q > 0 ? '#f4a883' : '#a64f41'), 0.8); }
      c.strokeStyle = '#f7dcc0'; c.lineWidth = 0.035; c.beginPath(); c.moveTo(...at(-w, 0)); c.lineTo(...at(w, 0)); c.stroke();
      continue;
    }
    // 나무: 긴 그림자, 어두운 바탕, 해를 받는 쪽의 밝은 점들
    const long = r * 3.4;
    for (let k = 0; k < 26; k++) { const t = k / 25; const q = r * (0.35 + 0.65 * smooth(t, 0.25, 0.7)); dab(x + SUN[0] * long * t, y + SUN[1] * long * t, q * 0.95, shadow); }
    const warm = rnd() < 0.16;
    const tone = (warm ? ['#a8573f', '#d17a52', '#eda673', '#f8cf9c'] : rnd() < 0.5 ? ['#2f5c4d', '#44765a', '#6d9a62', '#b3c87d'] : ['#3a6455', '#568764', '#86ab72', '#cbd691']).map(rgb);
    for (const [k, count, size, off, spread] of [[0, 34, 0.42, 0, 0.72], [1, 44, 0.27, 0.12, 0.72], [2, 40, 0.2, 0.28, 0.58], [3, 26, 0.12, 0.44, 0.44]]) for (let i = 0; i < count; i++) { const a = rnd() * 6.28; const q = Math.sqrt(rnd()) * r * spread; dab(x + Math.cos(a) * q - SUN[0] * off * r, y + Math.sin(a) * q - SUN[1] * off * r, size * r, tone[k]); }
  }
  const solid = things.filter((t) => t[3] === 'pond' || (t[3] === 'tree' && meadow(t[0], t[1]) > -0.3)).map(([x, y, r, k]) => [x, y, k === 'pond' ? r * 1.12 : r]);
  return { canvas, meadow, route, solid, tall };
}
