// 붓으로 그리는 범종과 횟수를 세는 正 자. 산수는 겸재 정선의 「인왕제색도」 원화를 씀(tools/extract.py)
import { createBrush, mulberry } from './brush.js';

export const BELL = { x: 3.7, top: 3.55, mouth: 0.35, r: 1.16 };
export const HIT = { x: BELL.x + 0.95, y: 1.25 };
export const STRIKES = 33;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/** 종의 옆선: 어깨에서 배로 불렀다가 입에서 살짝 오므라듦. v는 위 0 → 아래 1 */
const waist = (v) => BELL.r * (0.62 + 0.3 * Math.min(1, v / 0.12) ** 0.6 + 0.12 * Math.sin(Math.min(1, v * 1.12) * Math.PI * 0.62) - 0.04 * clamp((v - 0.85) / 0.15));
const bellY = (v) => BELL.top + (BELL.mouth - BELL.top) * v;

function bell(b, rnd) {
  const vary = (k) => (rnd() - 0.5) * k;
  const L = 0;
  const on = (v, s) => [BELL.x + waist(v) * s, bellY(v) - 0.13 * (1 - s * s) * (0.3 + 0.7 * v)];
  // 몸: 세로로 내려 그은 넓은 붓질. 왼쪽 위에 빛을 남겨 둠
  const n = 13;
  for (let i = 0; i < n; i++) {
    const s = -0.93 + (1.86 * i) / (n - 1);
    const light = Math.exp(-(((s + 0.38) / 0.24) ** 2));
    const ink = 0.62 - 0.52 * light + 0.32 * clamp((s - 0.2) / 0.8) + rnd() * 0.05;
    b.stroke(L, Array.from({ length: 7 }, (_, j) => on(0.015 + (j / 6) * 0.965, s)), 0.36, ink, { wet: 0.4, dry: 0.1 + 0.5 * light, press: () => 1 });
  }
  // 윤곽
  for (const s of [-1, 1]) b.stroke(L, Array.from({ length: 9 }, (_, j) => on(j / 8, s)), 0.075, 1.25, { wet: 0.25, dry: 0.15, press: (t) => 0.6 + 0.4 * Math.sin(t * 9) ** 2 });
  const ring = (v, w, ink, o) => b.stroke(L, Array.from({ length: 11 }, (_, j) => on(v, -1 + j / 5)), w, ink, { wet: 0.22, dry: 0.3, press: () => 1, ...o });
  ring(0, 0.09, 1.3); ring(0.035, 0.035, 0.9); ring(0.15, 0.04, 1.1); ring(0.17, 0.02, 0.9);
  ring(0.86, 0.035, 1.1); ring(0.885, 0.02, 0.9); ring(1, 0.13, 1.6, { dry: 0.12 });
  for (let i = 0; i < 26; i++) { // 띠 속의 덩굴무늬
    const s = -0.93 + (1.86 * i) / 25;
    for (const [v, h] of [[0.095, 0.05], [0.94, 0.05]]) { const [x, y] = on(v, s); b.stroke(L, [[x - 0.035, y - h], [x + 0.02, y], [x - 0.02, y + h]], 0.024, 1.1, { wet: 0.12, dry: 0.1 }); }
  }
  // 유곽과 아홉 꼭지
  for (const c of [-0.5, 0.42]) {
    const q = (v, s) => on(v, c + s);
    b.stroke(L, [q(0.2, -0.27), q(0.33, -0.27), q(0.46, -0.27)], 0.035, 1.1, { wet: 0.14 });
    b.stroke(L, [q(0.2, 0.27), q(0.33, 0.27), q(0.46, 0.27)], 0.035, 1.1, { wet: 0.14 });
    b.stroke(L, [q(0.46, -0.27), q(0.46, 0), q(0.46, 0.27)], 0.035, 1.1, { wet: 0.14 });
    for (let i = -1; i <= 1; i++) for (let j = 0; j < 3; j++) { const [x, y] = q(0.245 + j * 0.077, i * 0.165); b.dab(L, x, y, 0.085, 0.085, 1.5, { wet: 0.16 }); }
  }
  // 당좌: 종을 치는 자리의 연꽃
  for (const c of [-0.05]) {
    const [x, y] = on(0.68, c);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; b.dab(L, x + Math.cos(a) * 0.15, y + Math.sin(a) * 0.15, 0.13, 0.07, 1.2, { turn: a, wet: 0.16 }); }
    b.dab(L, x, y, 0.09, 0.09, 1.5, { wet: 0.16 });
  }
  // 용뉴(고리)와 음통
  const T = BELL.top;
  b.stroke(L, [[BELL.x - 0.36, T + 0.0], [BELL.x - 0.42, T + 0.34], [BELL.x - 0.12, T + 0.68], [BELL.x + 0.24, T + 0.48], [BELL.x + 0.22, T + 0.02]], 0.17, 1.35, { wet: 0.28, dry: 0.25, press: (t) => 0.7 + 0.3 * Math.sin(t * 14) });
  b.stroke(L, [[BELL.x + 0.44, T + 0.0], [BELL.x + 0.45, T + 0.3], [BELL.x + 0.44, T + 0.56]], 0.19, 1.1, { wet: 0.25, dry: 0.2, press: () => 1 });
  // 종각의 들보
  for (let i = 0; i < 4; i++) b.stroke(L, [[1.55 + i * 0.05, T + 0.98 - i * 0.075], [4.6, T + 1.02 - i * 0.075], [7.7 + vary(0.3), T + 0.99 - i * 0.075]], 0.105, 0.5 + i * 0.24, { wet: 0.22, dry: 0.85, press: () => 1 });
  b.stroke(L, [[BELL.x - 0.1, T + 0.8], [BELL.x - 0.13, T + 0.62], [BELL.x - 0.05, T + 0.5]], 0.09, 1.5, { wet: 0.16, press: () => 1 });
  // 당목: 두 줄에 매달린 통나무
  const [lx, ly] = [BELL.x + 1.75, HIT.y];
  for (let i = 0; i < 4; i++) b.stroke(L, [[lx - 0.02, ly + 0.12 - i * 0.075], [lx + 1.0, ly + 0.14 - i * 0.075], [lx + 2.0, ly + 0.13 - i * 0.075]], 0.1, 0.55 + i * 0.22, { wet: 0.24, dry: 0.75, press: () => 1 });
  b.stroke(L, [[lx, ly + 0.15], [lx - 0.05, ly], [lx, ly - 0.15]], 0.06, 1.3, { wet: 0.18 });
  for (const d of [0.45, 1.5]) {
    b.stroke(L, [[lx + d, ly + 0.18], [lx + d + 0.03, ly + 1.5], [lx + d + 0.06, ly + 3.0]], 0.032, 0.95, { wet: 0.1, dry: 0.5, press: () => 1 });
    b.stroke(L, [[lx + d - 0.04, ly + 0.17], [lx + d + 0.05, ly], [lx + d - 0.02, ly - 0.17]], 0.045, 1.4, { wet: 0.14 });
  }
}

export function createPainting(seed) {
  const rnd = mulberry(seed);
  const b = createBrush(rnd);
  bell(b, rnd);
  // 正 자로 세는 서른세 번
  const tally = [[[-1, 0.92], [1, 0.95]], [[0.02, 0.92], [0, -0.85]], [[0.05, 0.1], [0.8, 0.14]], [[-0.55, 0.25], [-0.55, -0.85]], [[-1.1, -0.88], [1.1, -0.84]]];
  for (let i = 0; i < STRIKES; i++) {
    const [p, q] = tally[i % 5];
    const [x, y, s] = [8.15, 4.1 - Math.floor(i / 5) * 0.52, 0.16];
    b.stroke(i + 1, [[x + p[0] * s, y + p[1] * s], [x + ((p[0] + q[0]) / 2) * s + 0.008, y + ((p[1] + q[1]) / 2) * s + 0.008], [x + q[0] * s, y + q[1] * s]], 0.05, 1.35, { wet: 0.12, dry: 0.2, press: (t) => 1 - 0.45 * Math.sin(Math.PI * t) });
  }
  return { geometry: b.geometry() };
}
