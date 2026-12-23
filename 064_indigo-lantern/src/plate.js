// 판화의 두 판: 뒤(하늘 · 산 · 마을)와 앞(눈 덮인 둑 · 사람들 · 나무 · 배).
// 색 대신 값을 칠함. R 농담(0 종이 ~ 8 가장 짙은 남색) · G 불빛을 받는 정도 · B 칠한 자리
import * as THREE from 'three/webgpu';

export const WIDE = 24;
export const TALL = 10;
export const HORIZON = -1.2;
export const HAND = { x: 3.62, y: -1.62, s: 0.66 }; // 손에 든 풍등
export const BOAT = { x: -2.95, y: -2.42, s: 0.15 };
const PX = 160;

export function mulberry(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shade = (t, r = 1) => `rgb(${Math.round((t / 8) * 255)},${Math.round(r * 255)},255)`;

const ink = shade;

function sheet() {
  const canvas = document.createElement('canvas');
  canvas.width = WIDE * PX;
  canvas.height = TALL * PX;
  const c = canvas.getContext('2d');
  c.fillStyle = '#000';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.setTransform(PX, 0, 0, -PX, canvas.width / 2, canvas.height / 2);
  c.lineCap = c.lineJoin = 'round';
  return c;
}
function finish(c) {
  const t = new THREE.CanvasTexture(c.canvas);
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}
const blob = (c, pts, color) => { // 점을 부드럽게 잇는 닫힌 모양
  c.beginPath();
  const n = pts.length;
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  c.moveTo(...mid(pts[n - 1], pts[0]));
  pts.forEach((p, i) => c.quadraticCurveTo(...p, ...mid(p, pts[(i + 1) % n])));
  c.fillStyle = color;
  c.fill();
};
const poly = (c, pts, color) => { c.beginPath(); pts.forEach((p) => c.lineTo(...p)); c.closePath(); c.fillStyle = color; c.fill(); };
const line = (c, pts, w, color) => {
  c.beginPath();
  c.moveTo(...pts[0]);
  if (pts.length === 3) c.quadraticCurveTo(...pts[1], ...pts[2]);
  else pts.slice(1).forEach((p) => c.lineTo(...p));
  c.lineWidth = w;
  c.strokeStyle = color;
  c.stroke();
};
const disc = (c, x, y, r, color, ry = r) => { c.beginPath(); c.ellipse(x, y, r, ry, 0, 0, 7); c.fillStyle = color; c.fill(); };

function noise1(rnd) {
  const v = Array.from({ length: 256 }, rnd);
  return (x) => { const i = Math.floor(x); const f = x - i; const s = f * f * (3 - 2 * f); return v[i & 255] * (1 - s) + v[(i + 1) & 255] * s; };
}

/** 옆으로 길게 누운 납작한 구름 */
function cloud(c, rnd, x, y, w, tone) {
  c.fillStyle = ink(tone);
  const rows = 3 + Math.floor(rnd() * 2);
  const h = 0.13;
  for (let i = 0; i < rows; i++) {
    const k = w * (0.45 + 0.55 * Math.sin(((i + 0.7) / rows) * Math.PI)) * (0.8 + rnd() * 0.4);
    const cx = x + (rnd() - 0.5) * w * 0.5;
    c.beginPath();
    c.roundRect(cx - k / 2, y + i * h * 0.96, k, h, h / 2);
    c.fill();
  }
}

function pine(c, rnd, x, y, h, tone, snow) {
  const lean = (rnd() - 0.5) * 0.35 * h;
  line(c, [[x, y], [x - lean * 0.5, y + h * 0.5], [x + lean, y + h * 0.9]], h * 0.055, ink(tone + 0.4));
  for (let i = 0; i < 6; i++) {
    const t = 0.42 + (i / 5) * 0.55;
    const w = h * (0.42 - 0.26 * (i / 5)) * (0.8 + rnd() * 0.4);
    const [px, py] = [x + lean * t + (i % 2 ? 1 : -1) * w * 0.35 * (1 - i / 6), y + h * t];
    line(c, [[x + lean * t * 0.8, py - h * 0.07], [px, py]], h * 0.025, ink(tone + 0.4));
    blob(c, [[px - w, py - h * 0.015], [px - w * 0.6, py + h * 0.06], [px, py + h * 0.1], [px + w * 0.65, py + h * 0.055], [px + w, py - h * 0.01], [px, py - h * 0.03]], ink(tone));
    if (snow) blob(c, [[px - w * 0.75, py + h * 0.035], [px - w * 0.4, py + h * 0.075], [px, py + h * 0.1], [px + w * 0.5, py + h * 0.065], [px + w * 0.7, py + h * 0.03], [px, py + h * 0.058]], ink(snow));
  }
}

function hanok(c, x, y, w, lit) {
  const h = w * 0.26;
  poly(c, [[x - w * 0.4, y], [x + w * 0.4, y], [x + w * 0.4, y + h], [x - w * 0.4, y + h]], ink(6.1));
  for (let i = -1; i <= 1; i++) if (lit[i + 1]) {
    poly(c, [[x + i * w * 0.24 - w * 0.085, y + h * 0.2], [x + i * w * 0.24 + w * 0.085, y + h * 0.2], [x + i * w * 0.24 + w * 0.085, y + h * 0.82], [x + i * w * 0.24 - w * 0.085, y + h * 0.82]], ink(0.2));
    if (w > 0.6) { line(c, [[x + i * w * 0.24, y + h * 0.2], [x + i * w * 0.24, y + h * 0.82]], w * 0.012, ink(5)); line(c, [[x + i * w * 0.24 - w * 0.085, y + h * 0.5], [x + i * w * 0.24 + w * 0.085, y + h * 0.5]], w * 0.012, ink(5)); }
  }
  const roof = (k, tone, up) => {
    c.beginPath();
    c.moveTo(x - w * 0.6 * k, y + h * 1.12 + up);
    c.quadraticCurveTo(x - w * 0.38 * k, y + h * 1.2 + up, x - w * 0.3 * k, y + h * 2.05);
    c.quadraticCurveTo(x, y + h * 1.93, x + w * 0.3 * k, y + h * 2.05);
    c.quadraticCurveTo(x + w * 0.38 * k, y + h * 1.2 + up, x + w * 0.6 * k, y + h * 1.12 + up);
    c.quadraticCurveTo(x, y + h * 0.84 + up, x - w * 0.6 * k, y + h * 1.12 + up);
    c.fillStyle = ink(tone);
    c.fill();
  };
  roof(1, 7.2, 0);
  roof(0.97, 3.6, h * 0.17);
}

export function backPlate() {
  const rnd = mulberry(64);
  const c = sheet();
  c.fillStyle = ink(6.6);
  c.fillRect(-12, -5, 24, 10);
  for (let i = 0; i < 150; i++) disc(c, (rnd() - 0.5) * 24, -0.5 + rnd() * 5.4, 0.008 + rnd() ** 4 * 0.022, ink(1.5 + rnd() * 3));
  for (const [x, y, w] of [[-8.6, 3.35, 5], [-1.8, 4.1, 3.2], [8.2, 3.7, 4.8], [4.4, 2.15, 3.4], [-5.2, 1.75, 3.6], [10.2, 1.35, 3.6]]) cloud(c, rnd, x, y, w, 6.05);
  // 산: 멀수록 옅게. 능선 한쪽에 쌓인 눈은 한 단 밝은 면으로
  const ridges = [[0.35, 1.5, 0.34, 5.5], [-0.25, 1.15, 0.5, 6.0], [-0.8, 0.8, 0.8, 6.7]];
  ridges.forEach(([base, amp, f, tone], k) => {
    const [a, b, d] = [noise1(rnd), noise1(rnd), noise1(rnd)];
    const top = (x) => base + amp * (a(x * f + 40) - 0.35 + 0.42 * Math.abs(b(x * f * 2.3 + 90) - 0.5) + 0.12 * d(x * f * 7 + 60));
    const area = new Path2D();
    area.moveTo(-12, -5);
    for (let x = -12; x <= 12.01; x += 0.04) area.lineTo(x, top(x));
    area.lineTo(12, -5);
    c.fillStyle = ink(tone);
    c.fill(area);
    c.save();
    c.clip(area);
    c.beginPath(); // 눈
    for (let x = -12; x <= 12.01; x += 0.04) c.lineTo(x, top(x) + 0.05);
    for (let x = 12; x >= -12.01; x -= 0.04) c.lineTo(x, top(x + 0.16) - 0.05 - 0.55 * amp * Math.max(0, top(x + 0.14) - top(x - 0.14)) - 0.16 * d(x * 5 + 7));
    c.fillStyle = ink(tone - 1.5);
    c.fill();
    c.restore();
    for (let i = 0; i < 5; i++) cloud(c, rnd, -10.5 + i * 5 + rnd() * 2.5, base - 0.62 + rnd() * 0.2, 3 + rnd() * 2.4, tone - 0.75);
    if (k === 2) for (let i = 0; i < 46; i++) { const x = -11.8 + i * 0.52 + rnd() * 0.3; pine(c, rnd, x, Math.min(top(x) - 0.04, -0.75), 0.24 + rnd() * 0.22, 7.2, 0); }
  });
  // 건너 마을
  c.beginPath();
  c.moveTo(-12, -5);
  for (let x = -12; x <= 12; x += 0.1) c.lineTo(x, HORIZON + 0.09 + 0.045 * Math.sin(x * 0.9) + 0.03 * Math.sin(x * 2.7));
  c.lineTo(12, -5);
  c.fillStyle = ink(4.2);
  c.fill();
  const houses = [];
  for (let x = -10.6; x < 9.6;) { const w = 0.42 + rnd() * 0.42; if (Math.abs(x + 6.6) > 1.15 && rnd() < 0.78) houses.push([x, HORIZON + 0.1 + rnd() * 0.07, w]); x += w * (0.95 + rnd() * 0.9); }
  houses.sort((a, b) => b[1] - a[1]).forEach(([x, y, w]) => { if (rnd() < 0.5) pine(c, rnd, x + w * 0.62, y, 0.4 + rnd() * 0.3, 7.1, 4.6); hanok(c, x, y, w, [rnd() < 0.45, rnd() < 0.7, rnd() < 0.45]); });
  // 물가 바위 위의 정자
  blob(c, [[-8.1, -1.25], [-7.7, -0.95], [-7.25, -0.72], [-6.6, -0.62], [-5.95, -0.72], [-5.5, -0.98], [-5.2, -1.25]], ink(7));
  blob(c, [[-7.5, -0.78], [-7.0, -0.63], [-6.5, -0.61], [-6.0, -0.7], [-5.72, -0.83], [-6.6, -0.76]], ink(3.8));
  pine(c, rnd, -7.45, -0.85, 1.35, 7.3, 4.3);
  pine(c, rnd, -5.7, -0.9, 0.9, 7.3, 4.3);
  const [px, py] = [-6.55, -0.66];
  for (const dx of [-0.42, -0.16, 0.16, 0.42]) line(c, [[px + dx, py], [px + dx, py + 0.62]], 0.05, ink(7.4));
  poly(c, [[px - 0.36, py + 0.24], [px + 0.36, py + 0.24], [px + 0.36, py + 0.54], [px - 0.36, py + 0.54]], ink(0.4));
  for (const dx of [-0.16, 0.16]) line(c, [[px + dx, py], [px + dx, py + 0.62]], 0.05, ink(7.4));
  poly(c, [[px - 0.52, py + 0.14], [px + 0.52, py + 0.14], [px + 0.52, py + 0.24], [px - 0.52, py + 0.24]], ink(7.4));
  for (const [k, t, u] of [[1, 7.4, 0], [0.95, 3.4, 0.055]]) {
    c.beginPath();
    c.moveTo(px - 0.78 * k, py + 0.66 + u);
    c.quadraticCurveTo(px - 0.35 * k, py + 0.72 + u, px, py + 1.17);
    c.quadraticCurveTo(px + 0.35 * k, py + 0.72 + u, px + 0.78 * k, py + 0.66 + u);
    c.quadraticCurveTo(px, py + 0.5 + u, px - 0.78 * k, py + 0.66 + u);
    c.fillStyle = ink(t);
    c.fill();
  }
  disc(c, px, py + 1.18, 0.045, ink(7.4));
  return finish(c);
}

/** 뒷모습의 사람. x, y는 발밑, h는 키 */
function person(c, x, y, h, o = {}) {
  const ink = (t) => shade(t, 0.38); // 등을 돌린 쪽이라 빛을 덜 받음
  const T = o.tone ?? 7.2;
  const P = (dx, dy) => [x + dx * h, y + dy * h];
  const w = o.wide ?? 1;
  for (const s of [-1, 1]) { line(c, [P(s * 0.06 * w, 0.02), P(s * 0.062 * w, 0.4)], h * 0.085, ink(7.7)); line(c, [P(s * 0.06 * w, 0.018), P(s * 0.085 * w, 0.018)], h * 0.06, ink(7.9)); }
  const hem = o.long ?? 0.3;
  blob(c, [P(-0.17 * w, hem), P(-0.165 * w, 0.55), P(-0.15 * w, 0.74), P(-0.08, 0.835), P(0.08, 0.835), P(0.15 * w, 0.74), P(0.165 * w, 0.55), P(0.17 * w, hem), P(0, hem - 0.02)], ink(T));
  line(c, [P(0, hem + 0.02), P(0.005, 0.6)], h * 0.012, ink(T - 0.9)); // 등솔기
  for (const [i, a] of (o.arms ?? []).entries()) line(c, [P((i ? 1 : -1) * 0.135 * w, 0.75), P(a[0], a[1]), P(a[2], a[3])], h * 0.078, ink(T + 0.3));
  for (const a of o.arms ?? []) disc(c, ...P(a[2], a[3]), h * 0.036, ink(3.2));
  line(c, [P(0, 0.8), P(0, 0.88)], h * 0.075, ink(4.4));
  disc(c, ...P(o.turn ?? 0, 0.925), h * 0.072, ink(o.hair ?? 7.7), h * 0.08);
  if (o.bun) disc(c, ...P(0, 0.965), h * 0.045, ink(o.hair ?? 7.7));
  if (o.bob) blob(c, [P(-0.085, 0.95), P(-0.095, 0.83), P(-0.05, 0.8), P(0.05, 0.8), P(0.095, 0.83), P(0.085, 0.95), P(0, 1.02)], ink(7.7));
  if (o.beanie) { blob(c, [P(-0.088, 0.915), P(-0.09, 0.99), P(0, 1.045), P(0.09, 0.99), P(0.088, 0.915)], ink(o.beanie)); disc(c, ...P(0, 1.045), h * 0.033, ink(o.beanie - 1.2)); }
  if (o.scarf) { blob(c, [P(-0.1, 0.865), P(-0.09, 0.805), P(0.09, 0.805), P(0.1, 0.865), P(0, 0.885)], ink(o.scarf)); line(c, [P(0.05, 0.83), P(0.075, 0.62)], h * 0.05, ink(o.scarf)); }
}

export function frontPlate() {
  const rnd = mulberry(7);
  const c = sheet();
  // 배와 사공
  const [bx, by] = [-3.6, -2.95];
  for (let i = 0; i < 6; i++) { c.beginPath(); const w = 2.3 - i * 0.3; c.roundRect(bx - w / 2 + rnd() * 0.3, by - 0.2 - i * 0.075, w, 0.035, 0.018); c.fillStyle = ink(7.5, 0.5); c.fill(); }
  blob(c, [[bx - 1.25, by + 0.24], [bx - 0.95, by - 0.12], [bx - 0.5, by - 0.18], [bx + 0.5, by - 0.18], [bx + 0.95, by - 0.12], [bx + 1.25, by + 0.24], [bx + 0.7, by + 0.03], [bx - 0.7, by + 0.03]], ink(7.6, 0.6));
  line(c, [[bx - 1.0, by + 0.1], [bx, by - 0.1], [bx + 1.0, by + 0.1]], 0.04, ink(3.6, 1));
  person(c, bx - 0.5, by - 0.02, 0.88, { tone: 6.9, long: 0.22, arms: [[-0.2, 0.72, -0.18, 0.62], [0.05, 0.62, -0.17, 0.52]] });
  blob(c, [[bx - 0.72, by + 0.77], [bx - 0.5, by + 0.95], [bx - 0.28, by + 0.77], [bx - 0.5, by + 0.735]], ink(5.4)); // 삿갓
  line(c, [[bx - 0.74, by + 1.05], [bx - 0.6, by - 0.75]], 0.026, ink(7.6));
  line(c, [[BOAT.x + 0.05, by], [BOAT.x + 0.09, by + 0.75]], 0.026, ink(7.6));
  // 눈 덮인 둑: 세 단
  const bank = (dx, dy, tone) => { c.beginPath(); c.moveTo(0.2 + dx, -5.1); c.bezierCurveTo(1.0 + dx, -4.6 + dy, 1.5 + dx, -3.75 + dy, 3.0 + dx, -3.55 + dy); c.bezierCurveTo(5.2 + dx, -3.25 + dy, 7.4, -3.45 + dy, 12.2, -2.75 + dy); c.lineTo(12.2, -5.1); c.closePath(); c.fillStyle = ink(tone); c.fill(); };
  bank(-0.22, -0.05, 7.4);
  bank(0, 0, 4.0);
  bank(1.5, -0.62, 4.7);
  bank(3.4, -1.05, 5.4);
  for (let i = 0; i < 15; i++) disc(c, 4.1 + i * 0.36 + (i % 2) * 0.05, -3.86 - i * 0.055 - (i % 2) * 0.09, 0.055, ink(5.9), 0.026); // 걸어온 발자국
  // 사람들의 그림자 자리와 마른 풀
  for (let i = 0; i < 46; i++) { const x = 1.6 + rnd() * 10; const y = -3.95 + x * 0.06 - rnd() * 0.75; const h = 0.12 + rnd() * 0.22; line(c, [[x, y], [x + 0.01, y + h * 0.6], [x + (rnd() - 0.35) * 0.16, y + h]], 0.014, ink(6.6)); }
  // 큰 나무가 오른쪽에서 들어옴
  const limb = (x, y, a, l, w, d) => {
    const bend = (rnd() - 0.5) * 0.5;
    const [mx, my] = [x + Math.cos(a) * l * 0.5, y + Math.sin(a) * l * 0.5];
    const [ex, ey] = [mx + Math.cos(a + bend) * l * 0.5, my + Math.sin(a + bend) * l * 0.5];
    line(c, [[x, y], [mx, my], [ex, ey]], w, ink(7.7));
    if (w > 0.03 && Math.abs(Math.cos(a)) > 0.45) line(c, [[x, y + w * 0.4], [mx, my + w * 0.5], [ex, ey + w * 0.35]], Math.max(0.022, w * 0.3), ink(3.6)); // 눈
    if (d > 6 || w < 0.012) return;
    limb(ex, ey, a + bend * 0.6 + (rnd() - 0.5) * 0.3, l * 0.84, w * 0.76, d + 1);
    if (d > 0) limb(ex, ey, a + (rnd() < 0.5 ? -1 : 1) * (0.45 + rnd() * 0.5), l * 0.66, w * 0.55, d + 1);
  };
  const trunk = (k, dx, tone) => poly(c, Array.from({ length: 41 }, (_, i) => { // 밑동은 벌어지고 위로 화면을 벗어남
    const side = i <= 20 ? -1 : 1;
    const t = (i <= 20 ? i : 40 - i) / 20;
    const y = -3.78 + t * 8.96;
    return [7.98 + Math.sin(t * 5.2) * 0.2 + t * 0.55 + dx + side * k * (0.36 * (1 - t * 0.62) + 0.34 * Math.exp(-t * 17) + Math.sin(t * 40 + side) * 0.012), y];
  }), ink(tone));
  trunk(1, 0, 7.7);
  c.save();
  c.beginPath(); c.rect(7, -3.6, 5, 9); c.clip();
  const edge = (t) => 7.98 + Math.sin(t * 5.2) * 0.2 + t * 0.55 - (0.36 * (1 - t * 0.62) + 0.34 * Math.exp(-t * 17));
  for (const [p, q] of [[0.02, 0.17], [0.19, 0.42], [0.45, 0.6], [0.63, 0.99]]) { // 바람 맞은 쪽의 눈
    const n = 24;
    const side = (i, k) => { const t = p + (q - p) * (i / n); return [edge(t) + 0.045 + k * (0.035 + 0.05 * Math.sin((i / n) * Math.PI) ** 0.6 * (0.7 + 0.3 * Math.sin(i * 1.9))), -3.78 + t * 8.96]; };
    poly(c, [...Array.from({ length: n + 1 }, (_, i) => side(i, 0)), ...Array.from({ length: n + 1 }, (_, i) => side(n - i, 1))], ink(3.8));
  }
  c.restore();
  limb(8.15, 0.1, 2.35, 0.98, 0.25, 0);
  limb(8.3, 1.9, 2.6, 0.8, 0.17, 1);
  blob(c, [[6.7, -3.86], [7.3, -3.62], [7.75, -3.5], [8.2, -3.56], [8.8, -3.46], [9.6, -3.4], [10.2, -3.9], [8.4, -4.1]], ink(4.0)); // 밑동에 쌓인 눈
  // 왼쪽 앞의 갈대
  for (let i = 0; i < 40; i++) {
    const x = -10.6 + rnd() * 4.6;
    const h = (1.1 + rnd() * 1.7) * (1 - Math.max(0, x + 7.6) * 0.33);
    const b = 0.25 + rnd() * 0.55;
    const tip = [x + b, -5.05 + h];
    line(c, [[x, -5.1], [x + 0.03, -5 + h * 0.6], tip], 0.028, ink(7.7));
    if (rnd() < 0.62) { const tone = rnd() < 0.5 ? 4.4 : 6; const L = 0.42 + rnd() * 0.22; const [vx, vy] = [0.42, 0.9]; // 바람에 한쪽으로 기운 이삭
      const at = (k, side) => [tip[0] - vx * L * (1 - k) + side, tip[1] - vy * L * (1 - k)];
      blob(c, [at(0, 0), at(0.35, 0.09), at(0.7, 0.15), at(1.08, 0.13), at(1.15, 0.05), at(0.8, -0.01), at(0.4, -0.02)], ink(tone));
      for (let j = 0; j < 6; j++) line(c, [at(0.25 + j * 0.13, 0.04), at(0.32 + j * 0.13, 0.14), [at(0.2 + j * 0.13, 0)[0] + 0.21, at(0.2 + j * 0.13, 0)[1]]], 0.017, ink(tone)); }
  }
  // 가족
  const y0 = -3.62;
  person(c, 5.35, y0 + 0.12, 1.3, { tone: 6.6, long: 0.2, bun: true, hair: 3.4, scarf: 4.6, wide: 1.05, turn: -0.012 }); // 할머니
  person(c, 4.72, y0 - 0.02, 0.92, { tone: 5.2, long: 0.27, beanie: 3.4, wide: 1.12, arms: [[-0.3, 0.92, -0.42, 1.02], [0.24, 0.6, 0.2, 0.45]] }); // 아이
  person(c, 2.72, y0 - 0.07, 1.46, { tone: 6.3, long: 0.24, bob: true, scarf: 3.0, arms: [[-0.19, 0.6, -0.16, 0.44], [0.24, 0.84, 0.33, 0.93]] }); // 엄마
  person(c, HAND.x, y0 - 0.06, 1.6, { tone: 7.3, long: 0.33, wide: 1.08, arms: [[-0.24, 0.93, -0.165, 1.02], [0.24, 0.93, 0.165, 1.02]] }); // 아빠
  return finish(c);
}

/** 풍등에 쓰는 글씨: 4 × 4 칸, 세로쓰기 */
export function createWishes() {
  const N = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = N * 4;
  const c = canvas.getContext('2d');
  c.fillRect(0, 0, N * 4, N * 4);
  const map = finish(c);
  const write = (slot, text) => {
    const [x, y] = [(slot % 4) * N, Math.floor(slot / 4) * N];
    c.fillStyle = '#000';
    c.fillRect(x, y, N, N);
    c.fillStyle = '#fff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const cols = text.trim().split(/\s+/).flatMap((w) => { const l = [...w]; const n = l.length > 5 ? Math.ceil(l.length / Math.ceil(l.length / 4)) : 5; return Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n)); }).filter((v) => v.length);
    const rows = Math.max(1, ...cols.map((v) => v.length));
    const size = Math.min(112, (N * 0.98) / rows, (N * 0.8) / Math.max(1, cols.length) / 1.06);
    c.font = `700 ${size}px Gungsuh, 'Nanum Myeongjo', Batang, 'Noto Serif KR', serif`;
    cols.forEach((v, i) => v.forEach((ch, j) => c.fillText(ch, x + N / 2 + ((cols.length - 1) / 2 - i) * size * 1.12, y + N / 2 + (j - (rows - 1) / 2) * size * 1.03)));
    map.needsUpdate = true;
  };
  return { map, write };
}
