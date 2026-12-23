// 겨울밤 풍경을 선으로 적어 둠. 멜로디 46음에 선 46개가 하나씩 짝을 이룸
import { melody } from './song.js';

export const MOON = { x: 3.1, y: 0.75, r: 2.05 };
const EDGE = 13;
const bump = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));
const tent = (x, c, h, s) => h - Math.abs(x - c) * s;

// ---- 땅의 높이 ----
const peaks = (x) => {
  const k = 9; // 봉우리는 살짝만 둥글게
  const list = [tent(x, -10.5, 1.0, 0.42), tent(x, -7.2, 1.75, 0.55), tent(x, -5.2, 0.9, 0.5), tent(x, -2.6, 0.55, 0.36), tent(x, 7.4, 1.05, 0.42), tent(x, 10.2, 1.5, 0.5), -0.5];
  return Math.log(list.reduce((s, v) => s + Math.exp(v * k), 0)) / k + 0.035 * Math.sin(x * 5.1) + 0.02 * Math.sin(x * 11.3);
};
export const HILLS = {
  far: peaks,
  mid: (x) => -0.75 + 0.42 * bump(x, -8, 4) - 0.35 * bump(x, -1.8, 3) + 0.3 * bump(x, 9.5, 3) + 0.05 * Math.sin(x * 0.9),
  church: (x) => -2.15 + 1.62 * bump(x, 3.1, 3.3) + 0.35 * bump(x, -4.6, 2.6) + 0.06 * Math.sin(x * 0.8 + 1),
  front: (x) => -3.25 + 1.15 * bump(x, -8.2, 3.4) + 0.75 * bump(x, 9.2, 3.2) + 0.1 * Math.sin(x * 0.55),
};
const DEPTH = { far: 1, mid: 2, church: 3, front: 5 };

export const fills = []; // { z, pts } 밤이 되면 드러나는 면
const covers = []; // { z, test }
const strokes = [];
const hill = (name) => {
  const f = HILLS[name];
  covers.push({ z: DEPTH[name], test: (x, y) => y < f(x) - 0.004 });
};
for (const name in HILLS) hill(name);

const inside = (poly) => (x, y) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i];
    const [bx, by] = poly[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) c = !c;
  }
  return c;
};
const solid = (z, pts, tone = 0) => {
  covers.push({ z, test: inside(pts) });
  fills.push({ z, pts, tone });
};

let note = 0;
/** 다음 음에 선을 붙임. parts는 [[x, y], …]의 모음(펜을 떼면 새 모음) */
const line = (z, parts, o = {}) => strokes.push({ note: o.with ? note - 1 : note++, z, parts, w: 1, hand: 0.012, ...o });

const across = (f, a = -EDGE, b = EDGE) => {
  const pts = [];
  for (let i = 0; i <= 400; i++) {
    const x = a + ((b - a) * i) / 400;
    pts.push([x, f(x)]);
  }
  return pts;
};
const curve = (pts, n = 14) => {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(pts.length - 1, i + 2)]];
    for (let j = 0; j < n; j++) {
      const t = j / n;
      out.push([0, 1].map((k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t ** 3)));
    }
  }
  out.push(pts.at(-1));
  return out;
};
const arc = (x, y, r, a, b, n = 160) => Array.from({ length: n + 1 }, (_, i) => {
  const k = a + ((b - a) * i) / n;
  return [x + Math.cos(k) * r, y + Math.sin(k) * r];
});
const flip = (pts) => [...pts].reverse();
const { front, church, mid, far } = HILLS;

// 1~2마디 · 고요한 밤, 거룩한 밤: 눈 덮인 땅
line(5, [across(front)], { w: 1.25 });
line(3, [flip(across(church))], { w: 1.15 });
line(2, [across(mid)]);
line(1, [across(far)]);
const under = (f, d, flat, a, b) => across((x) => f(x) * (1 - flat) + -3.2 * flat - d, a, b);
line(3.1, [under(church, 0.2, 0.1, 0.2, 7.4)], { w: 0.6 });
line(1.1, [across((x) => far(x) * 0.62 - 0.32, -9.3, -4.2)], { w: 0.6 });
line(3.1, [flip(under(church, 0.36, 0.22, -0.8, 6.4))], { w: 0.6 });
line(3.1, [under(church, 0.5, 0.36, -6.8, 5.2)], { w: 0.6 });

// 3~4마디 · 높은 음: 달과 달무리
const { x: mx, y: my, r } = MOON;
line(0, [arc(mx, my, r, Math.PI * 1.25, -Math.PI * 0.75, 260)], { w: 1.25, hand: 0.003 });
line(-1, [arc(mx, my, r + 0.36, Math.PI * 1.1, -Math.PI * 0.1)], { w: 0.5, hand: 0.002 });
line(-1, [arc(mx, my, r + 0.86, -Math.PI * 0.1, Math.PI * 1.1)], { w: 0.42, hand: 0.002 });
line(-1, [arc(mx, my, r + 1.5, Math.PI * 1.1, -Math.PI * 0.1)], { w: 0.36, hand: 0.002 });
line(-1, [arc(mx, my, r + 2.3, -Math.PI * 0.1, Math.PI * 1.1)], { w: 0.3, hand: 0.002 });
line(2.1, [across((x) => mid(x) - 0.2 - 0.05 * Math.sin(x), -9, -0.4)], { w: 0.6 });

// 5마디 · 교회
const cx = 3.1;
const g = church(cx) - 0.06;
const nave = [[cx + 0.3, g], [cx + 0.3, g + 0.72], [cx + 0.62, g + 1.18], [cx + 1.46, g + 1.18], [cx + 1.78, g + 0.72], [cx + 1.78, g - 0.06]];
const tower = [[cx - 0.32, g - 0.02], [cx - 0.32, g + 1.62], [cx + 0.32, g + 1.62], [cx + 0.32, g]];
const spire = [[cx - 0.42, g + 1.6], [cx, g + 3.0], [cx + 0.42, g + 1.6]];
solid(4, nave);
solid(4.1, tower);
solid(4.2, spire);
line(4, [nave, [[cx + 0.3, g + 0.72], [cx + 1.78, g + 0.72]]]);
line(4.1, [tower, [[cx - 0.32, g + 1.1], [cx + 0.32, g + 1.1]]]);
line(4.2, [[...spire, spire[0]]]);
line(4.3, [[[cx, g + 3.0], [cx, g + 3.36]], [[cx - 0.11, g + 3.22], [cx + 0.11, g + 3.22]]], { night: 1 });
const lancet = (x, y, w, h) => [[x - w, y], [x - w, y + h], ...arc(x, y + h, w, Math.PI, 0, 14), [x + w, y]];
const LIT = [lancet(cx, g + 0.0, 0.13, 0.34), lancet(cx, g + 1.24, 0.09, 0.16), ...[0.6, 0.91, 1.22, 1.53].map((d) => lancet(cx + d - 0.02, g + 0.2, 0.07, 0.26))];
line(4.4, LIT.map((p) => [...p, p[0]]), { w: 0.75, hand: 0.004 });

// 6마디 · 마을
const house = (x, w, h, roof, z = 3.5, ground = church) => {
  const y = Math.min(ground(x - w), ground(x + w)) - 0.02;
  const body = [[x - w, y], [x - w, y + h], [x - w - 0.09, y + h - 0.04], [x, y + h + roof], [x + w + 0.09, y + h - 0.04], [x + w, y + h], [x + w, y]];
  solid(z, body);
  const s = 0.075;
  const panes = [-0.42, 0.42].map((k) => [[x + w * k - s, y + h * 0.36], [x + w * k - s, y + h * 0.36 + 0.2], [x + w * k + s, y + h * 0.36 + 0.2], [x + w * k + s, y + h * 0.36]]);
  LIT.push(...panes);
  return { x, y, w, h, roof, body, panes: panes.map((p) => [...p, p[0]]) };
};
const h1 = house(-1.15, 0.42, 0.42, 0.42);
const h2 = house(0.12, 0.36, 0.38, 0.36);
const h3 = house(6.6, 0.44, 0.42, 0.44);
const h4 = house(-3.0, 0.36, 0.36, 0.34);
line(3.6, [h1.body, ...h1.panes]);
const chimney = (h, k = 0.55) => {
  const x = h.x + h.w * k;
  const y = h.y + h.h + h.roof * (1 - k) - 0.06;
  return [[x - 0.06, y + 0.04], [x - 0.06, y + 0.24], [x + 0.06, y + 0.24], [x + 0.06, y - 0.04]];
};
line(3.4, [chimney(h1), chimney(h4)]);
line(3.6, [h2.body, ...h2.panes]);
line(3.6, [h3.body, ...h3.panes, h4.body, ...h4.panes]);

// 7마디 · 전나무. 꼭대기에서 땅까지 펜을 떼지 않음
const fir = (x, y, h, z, lean = 0) => {
  const w = h * 0.25;
  solid(z, [[x + lean, y + h], [x - w, y + h * 0.1], [x + w, y + h * 0.1]]);
  const pts = [[x + lean, y + h]];
  const n = Math.round(5 + h * 2.2);
  const sag = (to, d) => { // 눈 무게에 살짝 처진 가지
    const from = pts.at(-1);
    for (let j = 1; j <= 10; j++) {
      const t = j / 10;
      pts.push([from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t - d * 4 * t * (1 - t)]);
    }
  };
  for (let i = 1; i <= n; i++) {
    const k = i / n;
    const s = i % 2 ? -1 : 1;
    sag([x + lean * (1 - k) + s * w * k ** 0.9, y + h * (1 - k * 0.88)], h * -0.022 * k);
  }
  const top = y + h * (0.142 + 0.44 / n); // 맨 아래 가지에 닿는 높이
  return [pts, [[x - h * 0.02, top], [x - h * 0.02, y - 0.02]], [[x + h * 0.02, top], [x + h * 0.02, y - 0.02]]];
};
line(5.6, [...fir(-6.35, front(-6.35) - 0.1, 2.9, 5.6)], { w: 1.1 });
line(5.5, [...fir(-7.75, front(-7.75) + 0.02, 2.2, 5.5)]);
line(5.6, [...fir(8.35, front(8.35) - 0.1, 2.7, 5.6)], { w: 1.1 });
line(3.7, [...fir(-4.6, church(-4.6) - 0.05, 1.25, 3.7)], { w: 0.85 });
line(3.7, [...fir(-5.45, church(-5.45) - 0.04, 0.95, 3.65)], { w: 0.85 });

// 8마디 · 나무 몇 그루와 교회로 오르는 길
line(5.4, [...fir(7.2, front(7.2) + 0.02, 1.7, 5.4)], { w: 0.95 });
line(3.7, [...fir(1.35, church(1.35) - 0.04, 0.85, 3.7), ...fir(5.75, church(5.75) - 0.04, 0.95, 3.7)], { w: 0.8 });
line(3.73, [...fir(-3.85, church(-3.85) - 0.04, 0.8, 3.72), ...fir(-1.95, church(-1.95) - 0.04, 0.65, 3.72)], { w: 0.8 });
const walk = (s) => curve([[-2.2 - s * 1.0, -5.3], [-0.4 - s * 0.62, -4.1], [1.5 - s * 0.36, -3.25], [1.7 - s * 0.24, -2.55], [2.55 - s * 0.16, -1.75], [2.75 - s * 0.1, -1.2], [3.1 - s * 0.09, g]], 24);
covers.push({ z: 5.95, test: inside([...walk(1), ...flip(walk(-1))]) });
line(6, [walk(1), walk(-1)], { w: 0.9 });

// 9마디 · 굴뚝 연기, 그리고 가장 높은 음에 뜨는 큰 별
const smoke = (h, k = 0.55) => {
  const x = h.x + h.w * k;
  const y = h.y + h.h + h.roof * (1 - k) + 0.24;
  return Array.from({ length: 80 }, (_, i) => { const k = i / 79; return [x + Math.sin(k * 8) * 0.16 * k ** 0.7 + k * 0.3, y + k * 1.5]; });
};
line(4, [smoke(h1)], { w: 0.6, sway: 1 });
line(4, [smoke(h4)], { w: 0.6, sway: 1 });
export const STAR = { x: 3.1, y: 4.08 };
const ray = (a, len) => [[STAR.x - Math.cos(a) * len, STAR.y - Math.sin(a) * len], [STAR.x + Math.cos(a) * len, STAR.y + Math.sin(a) * len]];
line(9, [[[STAR.x, STAR.y + 0.72], [STAR.x, STAR.y - 1.12]]], { w: 1.1, hand: 0 });
line(9, [ray(0, 0.62)], { w: 1, hand: 0 });
line(9, [ray(Math.PI / 4, 0.27), ray(-Math.PI / 4, 0.27)], { w: 0.7, hand: 0 });

// 10마디 · 평화 속에: 손을 잡고 길을 오르는 두 사람
const person = (x, y, h, z, hand) => {
  const w = h * 0.2;
  const coat = curve([[x - w * 0.42, y + h * 0.72], [x - w * 0.8, y + h * 0.4], [x - w * 1.05, y + h * 0.1], [x, y + h * 0.06], [x + w * 1.05, y + h * 0.1], [x + w * 0.8, y + h * 0.4], [x + w * 0.42, y + h * 0.72]], 8);
  const head = arc(x, y + h * 0.86, h * 0.125, -Math.PI / 2, Math.PI * 1.5, 30);
  solid(z, coat);
  solid(z, head);
  const legs = [-0.4, 0.4].map((k) => [[x + w * k, y + h * 0.09], [x + w * k, y - 0.01]]);
  return [head, [...coat, coat[0]], ...legs, ...(hand ? [hand] : [])];
};
line(7.1, person(1.2, -3.62, 0.86, 7.1), { w: 0.95, hand: 0.004 });
line(7.1, person(0.76, -3.74, 0.56, 7.1, curve([[1.08, -3.2], [0.97, -3.36], [0.84, -3.42]], 6)), { w: 0.95, hand: 0.004 });

// 11마디 · 내려오는 여섯 음: 앞쪽 눈결
const drift = (d, a, b, k) => across((x) => front(x) + (-3.3 - front(x)) * d * 0.42 - d * 0.84 - 0.06 * Math.sin(x * 0.7 + k), a, b);
line(5.2, [drift(0.3, -13, -3.2, 0), drift(0.3, 3.4, 7.2, 0)], { w: 0.6 });
line(5.2, [flip(drift(0.52, 2.6, 13, 1))], { w: 0.6 });
line(5.2, [drift(0.82, -9.2, -2.6, 2)], { w: 0.6 });
line(5.2, [flip(drift(1.02, 0.9, 9.6, 3))], { w: 0.6 });
line(5.2, [drift(1.32, -13, -3.0, 4)], { w: 0.6 });
line(5.2, [flip(drift(1.52, -0.4, 13, 5))], { w: 0.6 });

// 12마디 · 마지막 음
line(5.2, [drift(1.82, -6, 5.5, 6)], { w: 0.8 });
if (note !== melody.length) throw new Error(`선 ${note}개, 음 ${melody.length}개`);

for (const [z, name] of [[1, 'far'], [2, 'mid'], [3, 'church'], [5, 'front']]) {
  fills.push({ z, tone: z, pts: [...across(HILLS[name]), [EDGE, -16], [-EDGE, -16]] });
}
export const windows = LIT;

// ---- 음표 별: 가로는 시간, 세로는 음높이 ----
const beatTop = melody.find((n) => n.midi === 77).beat;
export const stars = melody.map((n) => ({
  x: STAR.x + (n.beat - beatTop) * 0.2,
  y: STAR.y - (77 - n.midi) * 0.098,
  size: n.dur > 1 ? 1.35 : n.dur > 0.6 ? 1 : 0.75,
  t: n.t,
}));

// ---- 선 다듬기: 고르게 나누고, 앞에 있는 것에 가려지는 곳은 비움 ----
const GAP = 0.04;
export const paths = strokes.map((s) => {
  const { t, dur, midi } = melody[s.note];
  const runs = [];
  let length = 0;
  const seed = s.note * 7.31;
  for (const part of s.parts) {
    let run = [];
    let from = length;
    for (let i = 0; i < part.length; i++) {
      const a = part[Math.max(0, i - 1)];
      const b = part[i];
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = i ? Math.max(1, Math.ceil(d / GAP)) : 1;
      for (let j = 1; j <= n; j++) {
        const k = j / n;
        const x = a[0] + (b[0] - a[0]) * k;
        const y = a[1] + (b[1] - a[1]) * k;
        const at = length + d * k;
        if (covers.some((c) => c.z > s.z + 0.001 && c.test(x, y))) {
          if (run.length > 1) runs.push(run);
          run = [];
          continue;
        }
        const q = s.hand; // 손으로 그은 듯한 아주 작은 떨림
        run.push([x + q * Math.sin(at * 3.1 + seed), y + q * Math.sin(at * 2.3 + seed * 2), at]);
      }
      length += d;
    }
    if (run.length > 1) runs.push(run);
    from = length;
  }
  return { ...s, t, dur: Math.max(0.8, dur * 1.35), midi, runs, length };
});
