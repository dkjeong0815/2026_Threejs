// 양 한 마리를 색연필 획으로. 털은 바깥에서 안으로 감겨 들어가는 하나의 곱슬선
import * as THREE from 'three/webgpu';
import { mulberry } from './time.js';

export const [STILL, WOOL, EYE, EAR, TAIL] = [0, 1, 2, 3, 4];
export const HEAD = { x: -3.2, y: 1.72, k: 1.22 };
const h = (x, y) => [HEAD.x + x * HEAD.k, HEAD.y + y * HEAD.k];
export const EAR_ROOT = h(0.12, 0.36);
export const EYE_AT = h(-0.47, 0.17);

function spline(pts, step = 0.03, closed = false) {
  const n = pts.length;
  const at = (i) => (closed ? pts[((i % n) + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  const out = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const m = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let j = 0; j < m; j++) {
      const t = j / m;
      out.push([0, 1].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3)));
    }
  }
  if (!closed) out.push(at(n - 1));
  return out;
}
const inside = (poly, x, y) => {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [[a, b], [c, d]] = [poly[i], poly[j]];
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) r = !r;
  }
  return r;
};
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

const FACE = [[0.2, 0.62], [-0.08, 0.7], [-0.36, 0.56], [-0.68, 0.24], [-1.0, -0.12], [-1.27, -0.42], [-1.37, -0.62], [-1.31, -0.78], [-1.2, -0.84], [-1.18, -0.95], [-1.0, -1.02], [-0.76, -0.92], [-0.42, -0.72], [-0.08, -0.58], [0.2, -0.4], [0.38, 0.0]].map((p) => h(...p));
const EARS = [[0.06, 0.4], [0.22, 0.58], [0.56, 0.66], [0.98, 0.5], [1.22, 0.2], [1.02, 0.12], [0.62, 0.12], [0.28, 0.2]].map((p) => h(...p));
const BODY = [[-3.3, 2.32], [-2.55, 2.5], [-1.5, 2.36], [0, 2.44], [1.7, 2.42], [2.95, 1.9], [3.6, 0.7], [3.35, -0.75], [2.3, -1.55], [0.4, -1.78], [-1.4, -1.62], [-2.55, -0.95], [-3.1, 0.0], [-3.42, 1.0]];
const SPINE = [[-2.65, 1.35], [-1.35, 0.55], [2.0, 0.42]];
const LEGS = [ // 앞쪽 윤곽, 뒤쪽 윤곽(위에서 아래로), 먼 쪽인지
  { a: [[-1.15, -1.45], [-1.2, -2.1], [-1.26, -2.55], [-1.2, -3.0], [-1.28, -3.32]], b: [[-0.55, -1.55], [-0.74, -2.1], [-0.84, -2.55], [-0.88, -3.0], [-0.84, -3.32]], far: true },
  { a: [[2.0, -1.45], [1.88, -2.05], [2.05, -2.5], [1.92, -2.98], [1.8, -3.32]], b: [[2.7, -1.2], [2.5, -1.95], [2.5, -2.42], [2.26, -2.95], [2.24, -3.32]], far: true },
  { a: [[-2.15, -1.2], [-2.12, -2.0], [-2.17, -2.55], [-2.07, -3.05], [-2.17, -3.44]], b: [[-1.35, -1.5], [-1.58, -2.05], [-1.68, -2.55], [-1.72, -3.05], [-1.66, -3.44]] },
  { a: [[2.45, -1.4], [2.52, -2.0], [2.78, -2.52], [2.68, -3.05], [2.54, -3.44]], b: [[3.4, -0.75], [3.32, -1.75], [3.3, -2.35], [3.06, -3.0], [3.06, -3.44]] },
];

export function createSheep(seed) {
  const rnd = mulberry(seed);
  const vary = (k) => (rnd() - 0.5) * k;
  const groups = [];
  let group = null;
  const begin = (from, to) => { group = { from, to, strokes: [] }; groups.push(group); };
  /** pts [x, y, 필압?], 굵기, 필압 */
  const draw = (pts, width, press, { part = STILL, tone = 0, taper = 0.12, weight = 1 } = {}) => { if (pts.length > 1) group.strokes.push({ pts, width, press, part, tone, taper, weight, seed: rnd() * 60 }); };
  const line = (pts, width, press, o) => draw(spline(pts), width, press, o);
  /** 다각형 안을 비스듬한 획으로 채움 */
  const hatch = (poly, angle, gap, width, press, o = {}) => {
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const q = poly.map(([x, y]) => [x * c + y * s, -x * s + y * c]);
    const ys = q.map((p) => p[1]);
    let flip = false;
    for (let y = Math.min(...ys) + gap * 0.4; y < Math.max(...ys); y += gap * (0.75 + rnd() * 0.5)) {
      const cuts = [];
      q.forEach((p, i) => { const r = q[(i + 1) % q.length]; if (p[1] > y !== r[1] > y) cuts.push(p[0] + ((y - p[1]) / (r[1] - p[1])) * (r[0] - p[0])); });
      cuts.sort((a, b) => a - b);
      for (let i = 0; i + 1 < cuts.length; i += 2) {
        let [a, b] = [cuts[i] + vary(gap), cuts[i + 1] + vary(gap)];
        if (o.skip) { const l = b - a; a += l * rnd() * o.skip; b -= l * rnd() * o.skip; }
        if (b - a < 0.03) continue;
        const bow = (o.bow ?? 0.04) * (b - a);
        const n = Math.max(3, Math.ceil((b - a) / 0.05));
        const pts = Array.from({ length: n + 1 }, (_, j) => { const t = j / n; const x = a + (b - a) * t; const v = y + bow * 4 * t * (1 - t) + vary(0.004); const w = [x * c - v * s, x * s + v * c]; return [...w, o.shade ? o.shade(...w) : 1]; });
        if (flip) pts.reverse();
        flip = !flip;
        draw(pts, width, press * (0.8 + rnd() * 0.4), { taper: 0.25, ...o });
      }
    }
  };

  // ---- 털: 감겨 들어가는 하나의 선 ----
  const outline = spline(BODY, 0.05, true);
  const toSpine = (x, y) => {
    let best = null;
    for (let i = 0; i < SPINE.length - 1; i++) {
      const [[ax, ay], [bx, by]] = [SPINE[i], SPINE[i + 1]];
      const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
      const p = [ax + (bx - ax) * t, ay + (by - ay) * t];
      const d = Math.hypot(p[0] - x, p[1] - y);
      if (!best || d < best[2]) best = [...p, d];
    }
    return best;
  };
  const dark = (x, y) => { // 빛은 왼쪽 위에서
    const [, , d] = toSpine(x, y);
    const under = smooth(0.9, -1.7, y + 0.22 * x * 0.4);
    return Math.min(1, 0.12 + 0.62 * under + 0.22 * smooth(1.6, 3.6, x) + 0.35 * smooth(0.75, 0.15, Math.hypot(x + 2.55, (y - 0.75) * 0.7)) - 0.1 * smooth(0.8, 0.1, d));
  };
  const hide = (x, y) => inside(FACE, x, y) || inside(EARS, x, y);
  /** 소용돌이로 말린 털 뭉치들을 한 선으로 이어 그림. 가장자리에서 시작해 안으로 */
  const locks = (gap, R, press, tone, shade, weight = 1) => {
    const spots = [];
    const far = (x, y, d) => spots.every((p) => Math.hypot(p[0] - x, p[1] - y) > d);
    outline.forEach(([x, y]) => { const [qx, qy] = toSpine(x, y); const k = 0.07 / Math.hypot(qx - x, qy - y); const p = [x + (qx - x) * k, y + (qy - y) * k]; if (far(...p, gap * (0.95 + rnd() * 0.15))) spots.push([...p, 0]); });
    for (let i = 0; i < 9000; i++) {
      const [x, y] = [-3.6 + rnd() * 7.4, -1.9 + rnd() * 4.5];
      if (inside(outline, x, y) && far(x, y, gap * 0.93)) spots.push([x, y, 1 + Math.floor(Math.min(...outline.map((p) => Math.hypot(p[0] - x, p[1] - y))) / (gap * 1.3))]);
    }
    spots.sort((p, q) => p[2] - q[2] || Math.atan2(p[1] - 0.4, p[0] - 0.3) - Math.atan2(q[1] - 0.4, q[0] - 0.3));
    const pts = [];
    for (const [x, y] of spots) {
      const v = shade(x, y);
      if (v < 0.08 || hide(x, y)) continue;
      const size = R * (0.78 + rnd() * 0.5);
      const way = rnd() < 0.72 ? 1 : -1;
      const turns = 1.9 + rnd() * 0.9;
      const start = rnd() * 6.28;
      const lean = rnd() * 3.14;
      const last = pts.at(-1);
      const n = Math.round(turns * 20);
      for (let j = 0; j <= n; j++) {
        const t = j / n;
        const phi = start + way * t * turns * 6.283;
        const rr = size * (1 - 0.86 * t ** 0.8) * (1 + 0.07 * Math.sin(phi * 2 + lean));
        const [cx, cy] = [Math.cos(phi) * rr, Math.sin(phi) * rr * 0.9];
        const [px, py] = [x + cx, y + cy];
        if (!j && last) for (let q = 1; q < 6; q++) pts.push([last[0] + ((px - last[0]) * q) / 6, last[1] + ((py - last[1]) * q) / 6, 0.05 * v, last[3] + ((x - last[3]) * q) / 6, last[4] + ((y - last[4]) * q) / 6]);
        const round = 0.66 + 0.62 * Math.max(0, (cx * 0.5 - cy * 0.86) / size); // 뭉치마다 오른쪽 아래가 짙음
        pts.push([px, py, hide(px, py) ? 0 : v * round, x, y]);
      }
    }
    draw(pts, 0.036, press, { part: WOOL, taper: 0.002, weight, tone });
  };
  begin(0, 0.52);
  locks(0.375, 0.295, 0.88, 0, (x, y) => 0.7 + 0.5 * dark(x, y));

  // ---- 얼굴 ----
  begin(0.5, 0.66);
  const F = (list, width, press, o) => line(list.map((p) => h(...p)), width, press, o);
  F([[-0.2, 0.66], [-0.4, 0.53], [-0.68, 0.24], [-1.0, -0.12], [-1.27, -0.42], [-1.37, -0.62], [-1.31, -0.78], [-1.2, -0.84]], 0.05, 0.95, { tone: 0.4 });
  F([[-0.22, 0.655], [-0.42, 0.5], [-0.7, 0.215], [-1.02, -0.14]], 0.032, 0.6);
  F([[-1.24, -0.83], [-1.05, -0.8], [-0.88, -0.7], [-0.76, -0.63], [-0.7, -0.55]], 0.042, 1, { tone: 0.8 }); // 입
  F([[-1.21, -0.86], [-1.18, -0.95], [-1.0, -1.02], [-0.76, -0.92], [-0.42, -0.72], [-0.08, -0.58], [0.16, -0.42]], 0.047, 0.92, { tone: 0.4 });
  F([[-1.2, -0.4], [-1.14, -0.46], [-1.13, -0.54], [-1.2, -0.58]], 0.055, 1.1, { tone: 1 }); // 콧구멍
  F([[-1.21, -0.41], [-1.27, -0.5], [-1.22, -0.58]], 0.03, 0.8, { tone: 0.6 });
  F([[-1.33, -0.66], [-1.26, -0.68], [-1.2, -0.74], [-1.2, -0.83]], 0.028, 0.75, { tone: 0.5 });
  F([[-0.1, -0.42], [-0.02, -0.18], [-0.08, 0.04]], 0.028, 0.45); // 볼
  F([[-0.78, 0.02], [-0.66, -0.12], [-0.6, -0.3]], 0.024, 0.35);
  // 눈
  const E = (list, width, press, o = {}) => F(list.map(([x, y]) => [-0.47 + x * 1.3, 0.17 + y * 1.4]), width, press, { part: EYE, ...o });
  E([[-0.17, -0.045], [-0.1, 0.05], [0.0, 0.095], [0.1, 0.065], [0.18, -0.02]], 0.055, 1.2, { tone: 1 });
  E([[-0.17, -0.045], [-0.07, -0.075], [0.05, -0.07], [0.18, -0.02]], 0.032, 0.9, { tone: 0.8 });
  for (let i = 0; i < 17; i++) { const t = i / 16; E([[-0.085 + t * 0.17, 0.065 - Math.abs(t - 0.5) * 0.05], [-0.09 + t * 0.175, 0], [-0.08 + t * 0.16, -0.06 + Math.abs(t - 0.5) * 0.03]], 0.06, t > 0.22 && t < 0.36 ? 0.1 : 1.3, { tone: 1, taper: 0.05 }); }
  for (let i = 0; i < 7; i++) { const t = i / 6; const x = -0.15 + t * 0.3; const y = 0.0 + 0.09 * Math.sin((t * 0.85 + 0.1) * Math.PI); F([[-0.47 + x, 0.17 + y], [-0.47 + x * 1.25 - 0.02, 0.17 + y + 0.07], [-0.47 + x * 1.5 - 0.05, 0.17 + y + 0.1]], 0.022, 0.8, { tone: 0.8, taper: 0.5 }); }
  F([[-0.68, 0.33], [-0.52, 0.4], [-0.34, 0.36], [-0.22, 0.24]], 0.026, 0.5);
  F([[-0.66, 0.03], [-0.5, 0.0], [-0.33, 0.05]], 0.022, 0.4);
  // 귀
  const ear = [...EARS];
  line([...ear, ear[0]].map(([x, y]) => [x, y]), 0.046, 0.9, { part: EAR, tone: 0.4 });
  line([[0.2, 0.34], [0.55, 0.42], [0.9, 0.34], [1.12, 0.22]].map((p) => h(...p)), 0.03, 0.6, { part: EAR });

  // ---- 다리 ----
  begin(0.64, 0.76);
  const shapes = LEGS.map(({ a, b, far }) => {
    const [l, r] = [spline(a), spline(b)];
    const [w, y] = [b.at(-1)[0] - a.at(-1)[0], a.at(-1)[1]];
    const p = far ? 0.72 : 0.95;
    draw(l, 0.045, p, { tone: 0.3, taper: 0.05 });
    draw(r, 0.047, p, { tone: 0.45, taper: 0.05 });
    const hoof = [[a.at(-1)[0] - 0.02, y + 0.03], [a.at(-1)[0] - 0.13, y - 0.22], [a.at(-1)[0] + w * 0.42, y - 0.27], [a.at(-1)[0] + w * 0.6, y - 0.26], [b.at(-1)[0] + 0.05, y - 0.23], [b.at(-1)[0] + 0.02, y + 0.03]];
    draw([...spline(hoof, 0.02), hoof[0]], 0.044, 1, { tone: 0.8 });
    line([[a.at(-1)[0] + w * 0.4, y - 0.02], [a.at(-1)[0] + w * 0.42, y - 0.25]], 0.034, 1, { tone: 1 });
    return { leg: [...l, ...[...r].reverse()], hoof, far };
  });

  // ---- 그늘과 결 ----
  begin(0.74, 1);
  const inFace = FACE.map((p) => p);
  hatch(inFace, 2.35, 0.062, 0.034, 0.36, { bow: 0.1, shade: (x, y) => 0.45 + 0.9 * smooth(HEAD.y + 0.35, HEAD.y - 1.0, y + (x - HEAD.x) * 0.45) });
  hatch(inFace, 2.75, 0.075, 0.034, 0.42, { tone: 0.4, bow: 0.08, skip: 0.1, shade: (x, y) => 1.25 * smooth(HEAD.y - 0.0, HEAD.y - 0.95, y - (x - HEAD.x) * 0.35) });
  hatch([[-1.38, -0.62], [-1.26, -0.4], [-1.05, -0.38], [-0.98, -0.62], [-1.16, -0.8], [-1.3, -0.78]].map((p) => h(...p)), 2.5, 0.05, 0.034, 0.62, { tone: 0.5 });
  hatch(ear, 0.35, 0.055, 0.034, 0.5, { part: EAR, shade: (x, y) => 0.5 + 0.8 * smooth(HEAD.y + 0.75, HEAD.y + 0.2, y) });
  hatch([[0.28, 0.26], [0.6, 0.38], [1.05, 0.27], [0.95, 0.17], [0.6, 0.15]].map((p) => h(...p)), 0.05, 0.05, 0.034, 0.85, { part: EAR, tone: 0.7 });
  shapes.forEach(({ leg, hoof, far }) => {
    hatch(leg, far ? 2.6 : 2.45, 0.066, 0.034, far ? 0.68 : 0.42, { tone: far ? 0.5 : 0.1, shade: (x, y) => 0.7 + 0.65 * smooth(-2.4, -1.4, y) });
    if (!far) hatch(leg, 1.75, 0.075, 0.032, 0.42, { tone: 0.4, skip: 0.35, shade: (x, y) => 0.4 + 0.9 * smooth(-2.5, -1.5, y) });
    hatch(hoof, 1.35, 0.036, 0.036, 1.0, { tone: 0.9 });
  });
  // 털의 그늘: 더 촘촘한 곱슬선을 어두운 곳에만
  locks(0.27, 0.17, 0.66, 0.4, (x, y) => 0.42 + 0.95 * smooth(0.25, 0.75, dark(x, y)));
  locks(0.2, 0.125, 0.82, 0.95, (x, y) => 1.25 * smooth(0.46, 0.92, dark(x, y)));
  // 정수리의 앞머리와 꼬리
  const lock = (pts, size, press, tone) => { const keep = group.strokes.length; const path = spline(pts, 0.06); const hideOff = path.map((p) => p); let phi = rnd() * 6; const out = []; for (let i = 1; i < hideOff.length; i++) for (let j = 0; j < 7; j++) { phi += 0.42; const t = j / 7; const r = size * (0.75 + 0.35 * Math.sin(i * 0.9)); out.push([hideOff[i - 1][0] + (hideOff[i][0] - hideOff[i - 1][0]) * t + Math.cos(phi) * r, hideOff[i - 1][1] + (hideOff[i][1] - hideOff[i - 1][1]) * t + Math.sin(phi) * r, 0.8 + 0.3 * Math.sin(phi)]); } draw(out, 0.036, press, { part: WOOL, tone, taper: 0.01, weight: 0.8 }); return keep; };
  lock([[0.3, 0.72], [0.05, 0.86], [-0.2, 0.8], [-0.4, 0.62], [-0.28, 0.52], [-0.05, 0.64], [0.12, 0.6]].map((p) => h(...p)), 0.125, 0.8, 0.1);
  lock([[0.2, 0.62], [-0.05, 0.72], [-0.3, 0.6], [-0.38, 0.5], [-0.15, 0.55]].map((p) => h(...p)), 0.085, 0.75, 0.5);
  // 땅의 그늘과 풀
  for (let i = 0; i < 52; i++) {
    const t = rnd();
    const y = -3.5 - t * 0.62 + vary(0.05);
    const x = 0.75 + vary(2.4) + t * 0.4;
    const l = (2.9 - Math.abs(t - 0.35) * 3.4) * (0.45 + rnd() * 0.65);
    line([[x - l, y + vary(0.03)], [x, y + vary(0.05)], [x + l, y + vary(0.03)]], 0.036, 0.34 + rnd() * 0.24, { tone: rnd() < 0.3 ? 0.5 : 0.05, taper: 0.35 });
  }
  for (const [gx, n] of [[-4.6, 9], [-2.9, 6], [0.4, 7], [4.35, 10], [5.6, 6], [-6.1, 6]]) for (let i = 0; i < n; i++) {
    const x = gx + vary(0.65);
    const y = -3.66 + vary(0.18);
    const l = 0.28 + rnd() * 0.5;
    const b = vary(0.5);
    line([[x, y], [x + b * 0.25, y + l * 0.6], [x + b, y + l]], 0.034, 0.75, { taper: 0.5, tone: rnd() * 0.5 });
  }

  // ---- 획을 띠로 ----
  const [pos, a, b, c, index] = [[], [], [], [], []];
  for (const g of groups) {
    const size = g.strokes.map((s) => s.pts.reduce((v, p, i) => v + (i ? Math.hypot(p[0] - s.pts[i - 1][0], p[1] - s.pts[i - 1][1]) : 0), 0));
    const total = size.reduce((p, q) => p + q, 0);
    let done = 0;
    g.strokes.forEach((s, k) => {
      let d = 0;
      const base = pos.length / 3;
      s.pts.forEach((p, i) => {
        const [q, r] = [s.pts[Math.max(0, i - 1)], s.pts[Math.min(s.pts.length - 1, i + 1)]];
        const l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1;
        if (i) d += Math.hypot(p[0] - q[0], p[1] - q[1]);
        const t = d / (size[k] || 1);
        const ease = Math.min(1, Math.min(t, 1 - t) / s.taper + 0.12);
        const w = s.width * (0.72 + 0.28 * ease) * 0.62;
        const [nx, ny] = [(-(r[1] - q[1]) / l) * w, ((r[0] - q[0]) / l) * w];
        const order = g.from + ((g.to - g.from) * (done + d)) / total;
        const press = s.press * (p[2] ?? 1) * ease;
        pos.push(p[0] + nx, p[1] + ny, 0, p[0] - nx, p[1] - ny, 0);
        a.push(s.seed + d, 1, order, press, s.seed + d, -1, order, press);
        b.push(s.part, s.weight, s.tone, s.seed, s.part, s.weight, s.tone, s.seed);
        const m = [p[3] ?? p[0], p[4] ?? p[1]]; // 함께 움직일 털 뭉치의 가운데
        c.push(...m, ...m);
        if (i) { const v = base + i * 2; index.push(v - 2, v - 1, v, v - 1, v + 1, v); }
      });
      done += size[k];
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('a', new THREE.Float32BufferAttribute(a, 4));
  geometry.setAttribute('b', new THREE.Float32BufferAttribute(b, 4));
  geometry.setAttribute('c', new THREE.Float32BufferAttribute(c, 2));
  geometry.setIndex(index);
  return geometry;
}
