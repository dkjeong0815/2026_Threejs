// 한 줄로 이어진 서울. 왼쪽 끝에서 오른쪽 끝까지 펜을 떼지 않는 윤곽선과, 건물 속 가는 선
export const GROUND = -2.35;
const mulberry = (a) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const rnd = mulberry(27);

export const outline = [[-14.45, 0]]; // y는 땅에서 잰 높이
export const fine = []; // [x1, y1, x2, y2, 굵기, 진하기]
export const lamps = []; // 이따금 붉게 켜지는 창 [x, y, 길이]
export const peaks = {}; // 붉은 점이 자정에 닿는 꼭대기. 세로 화면에서는 서울타워
export const wheel = { x: 0, y: 0, r: 0 };
let at = -14.45;

const add = (...pts) => { for (const [x, y] of pts) outline.push([at + x, y]); };
const inner = (x1, y1, x2, y2, w = 0.6, a = 0.75) => fine.push([at + x1, y1, at + x2, y2, w, a]);
const move = (w) => { at += w; };
const gap = (w) => { move(w); add([0, 0]); };

function windows(x, y, w, h, cols, rows, tall = 0.5) {
  const [dx, dy] = [w / cols, h / rows];
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      if (rnd() < 0.16) continue;
      const px = x + (i + 0.5) * dx;
      const py = y + (j + 0.5 - tall / 2) * dy;
      inner(px, py, px, py + dy * tall, 0.75, 0.8);
      if (rnd() < 0.12) lamps.push([at + px, py, dy * tall]);
    }
  }
}
function block(w, h, style, o = {}) {
  add([0, 0], [0, h]);
  if (o.box) add([w * 0.25, h], [w * 0.25, h + 0.14], [w * 0.62, h + 0.14], [w * 0.62, h]);
  if (o.mast) add([w * 0.5, h], [w * 0.5, h + o.mast], [w * 0.5, h]);
  if (o.slant) add([w, h + o.slant]);
  else add([w, h]);
  add([w, 0]);
  const top = (x) => h + ((o.slant ?? 0) * x) / w;
  if (style === 'v') { const n = Math.round(w / 0.075); for (let i = 1; i < n; i++) inner((w * i) / n, 0, (w * i) / n, top((w * i) / n)); }
  if (style === 'h') { const n = Math.round(h / 0.085); for (let i = 1; i < n; i++) inner(0, (h * i) / n, w, (h * i) / n); }
  if (style === 'w') windows(0.05, 0.06, w - 0.1, h - 0.12, Math.round(w / 0.12), Math.round(h / 0.17));
  if (style === 'half') { const n = Math.round(w / 0.05); for (let i = Math.ceil(n * 0.55); i < n; i++) inner((w * i) / n, 0, (w * i) / n, top((w * i) / n), 0.6, 0.8); inner(w * 0.52, 0, w * 0.52, h, 0.8, 1); }
  if (style === 'x') {
    const s = w / 2;
    for (let y = 0; y < h - 0.01; y += s) {
      const t = Math.min(s, h - y);
      inner(0, y, t, y + t); inner(w, y, w - t, y + t);
      inner(s, y, Math.min(w, s + t), y + t); inner(s, y, Math.max(0, s - t), y + t);
    }
  }
  move(w);
}
function apartments(n, w, h, step) {
  for (let i = 0; i < n; i++) {
    const hh = h + step * i;
    add([0, 0], [0, hh], [w * 0.4, hh], [w * 0.4, hh + 0.1], [w * 0.6, hh + 0.1], [w * 0.6, hh], [w, hh], [w, 0]);
    const rows = Math.round(hh / 0.12);
    for (let j = 1; j < rows; j++) { const y = (hh * j) / rows; inner(0.04, y, w * 0.42, y); inner(w * 0.58, y, w - 0.04, y); }
    inner(w * 0.5, 0, w * 0.5, hh, 0.7, 0.9);
    move(w);
    gap(0.09);
  }
}
/** 사장교: 주탑에서 곧은 줄이 부챗살처럼 내려옴 */
function bridge(w, deck, h) {
  const m = w / 2;
  add([0, 0], [0, deck], [m - 0.09, deck], [m - 0.03, deck + h], [m + 0.03, deck + h], [m + 0.09, deck], [w, deck], [w, 0]);
  for (let i = 1; i <= 13; i++) {
    const k = i / 13.6;
    const y = deck + h * (0.5 + 0.46 * k);
    inner(m, y, m - m * k, deck, 0.6, 0.85);
    inner(m, y, m + m * k, deck, 0.6, 0.85);
  }
  for (const k of [0.12, 0.31, 0.69, 0.88]) { inner(w * k - 0.03, 0, w * k - 0.03, deck); inner(w * k + 0.03, 0, w * k + 0.03, deck); }
  inner(0, deck - 0.05, w, deck - 0.05);
  move(w);
}
function sixtyThree() {
  const [w, h] = [0.62, 2.35];
  add([0, 0], [0.05, h * 0.25], [0.09, h * 0.6], [0.1, h], [w - 0.1, h], [w - 0.09, h * 0.6], [w - 0.05, h * 0.25], [w, 0]);
  const edge = (y) => (y < h * 0.25 ? (0.05 * y) / (h * 0.25) : y < h * 0.6 ? 0.05 + (0.04 * (y - h * 0.25)) / (h * 0.35) : 0.09 + (0.01 * (y - h * 0.6)) / (h * 0.4));
  for (let i = 1; i < 34; i++) { const y = (h * i) / 34; inner(edge(y), y, w - edge(y), y); }
  inner(w * 0.5, 0, w * 0.5, h, 0.6, 0.9);
  move(w);
}
/** 국회의사당: 기둥과 정확한 반원 지붕 */
function assembly() {
  const [w, h, r] = [1.9, 0.5, 0.42];
  const dome = Array.from({ length: 25 }, (_, i) => { const a = Math.PI * (1 - i / 24); return [w / 2 + Math.cos(a) * r, h + 0.1 + Math.sin(a) * r]; });
  add([0, 0], [0, h], [w / 2 - r, h], ...dome, [w / 2 + r, h], [w, h], [w, 0]);
  for (let i = 0; i <= 12; i++) inner(0.1 + ((w - 0.2) * i) / 12, 0.08, 0.1 + ((w - 0.2) * i) / 12, h - 0.09, 1, 0.9);
  inner(0, h - 0.09, w, h - 0.09); inner(0, 0.08, w, 0.08); inner(w / 2 - r, h + 0.1, w / 2 + r, h + 0.1);
  for (let i = 1; i < 10; i++) { const a = (Math.PI * i) / 10; inner(w / 2, h + 0.1, w / 2 + Math.cos(a) * r, h + 0.1 + Math.sin(a) * r); }
  move(w);
}
/** 남산과 서울타워 */
function namsan() {
  const [w, h, c] = [3.1, 1.25, 1.62];
  const T = 1.55;
  const l = [[0, 0], [0.5, 0.42], [0.95, 0.74], [1.34, h]];
  const r = [[1.9, h], [2.3, 0.82], [2.72, 0.36], [w, 0]];
  add(...l, [c - 0.055, h], [c - 0.04, h + T * 0.42], [c - 0.17, h + T * 0.5], [c - 0.17, h + T * 0.6], [c - 0.06, h + T * 0.66], [c - 0.05, h + T * 0.74], [c - 0.018, h + T * 0.74], [c, h + T * 1.32]); peaks.tall = outline.at(-1);
  add([c + 0.018, h + T * 0.74], [c + 0.05, h + T * 0.74], [c + 0.06, h + T * 0.66], [c + 0.17, h + T * 0.6], [c + 0.17, h + T * 0.5], [c + 0.04, h + T * 0.42], [c + 0.055, h], ...r);
  for (const k of [0.53, 0.565]) inner(c - 0.17, h + T * k, c + 0.17, h + T * k, 0.8, 1);
  const top = (x) => { const p = [...l, ...r]; for (let i = 1; i < p.length; i++) if (x <= p[i][0]) return p[i - 1][1] + ((p[i][1] - p[i - 1][1]) * (x - p[i - 1][0])) / (p[i][0] - p[i - 1][0]); return 0; };
  // 산은 한 방향 빗금으로
  for (let s = -1.2; s < w; s += 0.085) {
    let from = null;
    let last = null;
    for (let i = 0; i <= 80; i++) {
      const y = (h * i) / 80;
      const x = s + y * 0.9;
      const ok = x > 0 && x < w && y < top(x) - 0.03;
      if (ok) { from ??= [x, y]; last = [x, y]; } else if (from) break;
    }
    if (from) inner(...from, ...last, 0.55, 0.62);
  }
  move(w);
}
/** 광화문: 돌 축대의 무지개문 셋과 두 겹 지붕 */
function gate() {
  const w = 1.9;
  const m = w / 2;
  add([0, 0], [0, 0.42], [0.28, 0.42], [0.28, 0.6], [0.08, 0.66], [0.02, 0.73], [0.42, 0.86], [0.42, 0.96], [0.26, 1.01], [0.21, 1.08], [0.6, 1.26], [w - 0.6, 1.26], [w - 0.21, 1.08], [w - 0.26, 1.01], [w - 0.42, 0.96], [w - 0.42, 0.86], [w - 0.02, 0.73], [w - 0.08, 0.66], [w - 0.28, 0.6], [w - 0.28, 0.42], [w, 0.42], [w, 0]);
  for (const [x, r, h] of [[m, 0.13, 0.16], [m - 0.46, 0.095, 0.14], [m + 0.46, 0.095, 0.14]]) {
    inner(x - r, 0, x - r, h, 0.9, 1); inner(x + r, 0, x + r, h, 0.9, 1);
    for (let i = 0; i < 12; i++) { const [a, b] = [(Math.PI * i) / 12, (Math.PI * (i + 1)) / 12]; inner(x + Math.cos(a) * r, h + Math.sin(a) * r, x + Math.cos(b) * r, h + Math.sin(b) * r, 0.9, 1); }
  }
  inner(0, 0.42, w, 0.42, 0.8, 1); inner(0.08, 0.66, w - 0.08, 0.66, 0.7, 0.9); inner(0.26, 1.01, w - 0.26, 1.01, 0.7, 0.9);
  inner(0.28, 0.6, w - 0.28, 0.6); inner(0.42, 0.86, w - 0.42, 0.86); inner(0.42, 0.96, w - 0.42, 0.96);
  for (let i = 1; i < 9; i++) inner(0.28 + ((w - 0.56) * i) / 9, 0.42, 0.28 + ((w - 0.56) * i) / 9, 0.6);
  for (let i = 0; i <= 22; i++) { const k = i / 22; inner(0.08 + (w - 0.16) * k, 0.67, 0.42 + (w - 0.84) * k, 0.86, 0.5, 0.7); inner(0.27 + (w - 0.54) * k, 1.03, 0.6 + (w - 1.2) * k, 1.26, 0.5, 0.7); }
  move(w);
}
/** 롯데월드타워. 붉은 점은 이 꼭대기에서 자정을 맞음 */
function lotte() {
  const [w, h] = [0.86, 4.35];
  const left = [[0, 0], [0.04, h * 0.3], [0.12, h * 0.62], [0.27, h * 0.93], [w / 2 - 0.045, h]];
  add(...left);
  peaks.wide = outline.at(-1);
  add([w / 2 - 0.02, h * 0.945], [w / 2 + 0.02, h * 0.945], [w / 2 + 0.045, h], ...left.slice(0, -1).reverse().map(([x, y]) => [w - x, y]));
  const edge = (y) => { for (let i = 1; i < left.length; i++) if (y <= left[i][1]) return left[i - 1][0] + ((left[i][0] - left[i - 1][0]) * (y - left[i - 1][1])) / (left[i][1] - left[i - 1][1]); return w / 2; };
  for (let k = 1; k < 9; k++) {
    let p = null;
    for (const y of [0, 0.3, 0.62, 0.9].map((v) => v * h)) { const x = edge(y) + (w - 2 * edge(y)) * (k / 9); if (p) inner(...p, x, y, 0.55, k > 4 ? 0.85 : 0.45); p = [x, y]; }
  }
  for (let i = 1; i < 12; i++) { const y = (h * i) / 12.4; inner(edge(y), y, w - edge(y), y, 0.6, 0.8); }
  move(w);
}
/** 대관람차: 정확한 원과 바퀴살(살은 움직이므로 따로 그림) */
function ferris() {
  const r = 0.78;
  const c = [r + 0.06, r + 0.2];
  add([c[0] - 0.42, 0], [c[0], c[1]], [c[0] + 0.42, 0]);
  Object.assign(wheel, { x: at + c[0], y: GROUND + c[1], r });
  move(r * 2 + 0.12);
}

apartments(3, 0.62, 0.95, 0.12);
gap(0.12); block(0.5, 0.7, 'h'); gap(0.1);
bridge(2.5, 0.26, 1.35);
gap(0.12); block(0.42, 1.1, 'v', { box: 1 }); gap(0.06); sixtyThree(); gap(0.08); block(0.52, 1.35, 'w');
gap(0.14); assembly(); gap(0.14);
block(0.44, 1.5, 'half', { mast: 0.4 }); gap(0.05); block(0.5, 1.02, 'w', { box: 1 });
gap(0.06); namsan(); gap(0.05);
block(0.4, 0.92, 'v'); gap(0.06); block(0.46, 0.68, 'w');
gap(0.16); gate(); gap(0.16);
block(0.46, 0.78, 'h'); gap(0.05); block(0.36, 1.12, 'half'); gap(0.05); block(0.56, 1.45, 'x'); gap(0.06); block(0.42, 1.0, 'w', { box: 1 });
gap(0.1); lotte(); gap(0.1);
block(0.5, 1.28, 'w'); gap(0.05); block(0.4, 1.75, 'v', { slant: 0.28 }); gap(0.06); block(0.5, 0.86, 'h');
gap(0.17); ferris(); gap(0.12);
bridge(2.7, 0.26, 1.5);
gap(0.12); block(0.5, 0.8, 'w'); gap(0.08); apartments(4, 0.6, 1.3, -0.1);
gap(0.2); block(0.6, 0.9, 'v'); gap(3);
export const extent = at;

for (const p of outline) p[1] += GROUND;
for (const f of fine) { f[1] += GROUND; f[3] += GROUND; }
for (const l of lamps) l[1] += GROUND;

// 뒤편에 흐리게 서 있는 건물들
export const behind = [];
export const behindFine = [];
for (let x = -14; x < 14;) {
  const w = 0.35 + rnd() * 0.6;
  const h = (0.7 + rnd() ** 2 * 1.5) * (Math.abs(x) < 2.4 ? 0.72 : 1);
  const y = GROUND + h;
  behind.push([[x, GROUND], [x, y], [x + w, y], [x + w, GROUND]]);
  const n = Math.round(w / 0.09);
  const kind = rnd();
  if (kind < 0.45) for (let i = 1; i < n; i++) behindFine.push([x + (w * i) / n, GROUND, x + (w * i) / n, y]);
  else if (kind < 0.8) for (let i = 1; i < h / 0.1; i++) behindFine.push([x, GROUND + i * 0.1, x + w, GROUND + i * 0.1]);
  x += w + rnd() * 0.18;
}

// 윤곽선의 길이표
export const lengths = [0];
for (let i = 1; i < outline.length; i++) lengths.push(lengths[i - 1] + Math.hypot(outline[i][0] - outline[i - 1][0], outline[i][1] - outline[i - 1][1]));
export const pointAt = (d) => {
  let i = lengths.findIndex((l) => l >= d);
  if (i < 1) i = d <= 0 ? 1 : lengths.length - 1;
  const k = (d - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1);
  return [outline[i - 1][0] + (outline[i][0] - outline[i - 1][0]) * k, outline[i - 1][1] + (outline[i][1] - outline[i - 1][1]) * k];
};
export const lengthTo = (p) => lengths[outline.indexOf(p)];
