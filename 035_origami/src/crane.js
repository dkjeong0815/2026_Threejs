// 종이학 — 접는 선으로 나눈 종이 한 장. 단계마다 꼭짓점이 놓일 자리를 접기 규칙(선 대칭)으로 정확히 구하고,
// 그 사이는 "종이는 늘어나지 않는다"는 조건(모서리 길이 유지)을 풀어 잇습니다.
// 종이 좌표: 가운데가 0, 네 꼭짓점이 (±1, 0), (0, ±1). N·S는 날개, E는 머리와 목, W는 꼬리가 됩니다.
import * as THREE from 'three/webgpu';

const R = 1 - Math.SQRT1_2; // 0.2929: 접는 선이 만나는 자리
const HINGE = -R;
const REACH = Math.SQRT1_2; // 날개 길이
const FRAMES = 28; // 단계마다 미리 구해 둘 장면 수
export const STAGES = 4;

const names = [];
const paper = [];
const id = (name) => names.indexOf(name);
const point = (name, x, y) => { names.push(name); paper.push([x, y]); };
point('O', 0, 0);
for (const [n, s] of [['N', 1], ['S', -1]]) {
  point(n, 0, s);
  point(`h${n}`, 0, s * R);
}
const NECK = 0.833; // 목을 접는 선이 다리 옆선을 지나는 자리
const BEAK = 0.2; // 부리 길이 (가운데 선)
const BEAK_SIDE = 0.115; // 부리 길이 (옆선)
for (const [e, s] of [['E', 1], ['W', -1]]) {
  point(e, s, 0);
  point(`q${e}`, s * R, 0);
  point(`u${e}`, s * (1 - BEAK), 0);
}
const quads = [['E', 'N'], ['E', 'S'], ['W', 'N'], ['W', 'S']];
const side = Math.hypot(1 - R, R);
for (const [e, n] of quads) {
  const sx = e === 'E' ? 1 : -1;
  const sy = n === 'N' ? 1 : -1;
  const k = `${n}${e}`;
  const on = (t) => [sx * (1 - (1 - R) * t), sy * R * t]; // 꼭짓점 E(0) → 만나는 자리 i(1)
  point(`m${k}`, sx * 0.5, sy * 0.5);
  point(`i${k}`, sx * R, sy * R);
  point(`a${k}`, ...on(NECK));
  point(`v${k}`, ...on(BEAK_SIDE / side));
  point(`w${k}`, sx * (1 - BEAK * Math.SQRT1_2), sy * BEAK * Math.SQRT1_2);
}
const COUNT = names.length;

// ---- 면: 접는 선으로 둘러싸인 조각을 삼각형으로 ----
const faces = [];
for (const [e, n] of quads) {
  const k = `${n}${e}`;
  const [m, i, a, v, w, h, q, u] = [`m${k}`, `i${k}`, `a${k}`, `v${k}`, `w${k}`, `h${n}`, `q${e}`, `u${e}`];
  for (const t of [[n, h, i], [h, 'O', i], [n, i, m], ['O', q, i], [q, a, i], [q, u, a], [u, v, a], [u, e, v], [m, i, a], [m, a, w], [a, v, w], [v, e, w]]) {
    const f = t.map(id);
    const [p0, p1, p2] = f.map((j) => paper[j]);
    if ((p1[0] - p0[0]) * (p2[1] - p0[1]) - (p1[1] - p0[1]) * (p2[0] - p0[0]) < 0) f.reverse();
    faces.push(f);
  }
}
const bars = new Map();
for (const f of faces) {
  for (let k = 0; k < 3; k++) {
    const [a, b] = [f[k], f[(k + 1) % 3]].sort((x, y) => x - y);
    bars.set(a * 100 + b, [a, b, Math.hypot(paper[a][0] - paper[b][0], paper[a][1] - paper[b][1])]);
  }
}

// ---- 단계마다의 자리 ----
const pose = (fill) => {
  const p = new Float32Array(COUNT * 3);
  const set = (name, x, y, z) => p.set([x, y, z], id(name) * 3);
  fill(set);
  return p;
};
const flat = pose((set) => names.forEach((n, i) => set(n, paper[i][0], 0, paper[i][1])));
/** 다리(목·꼬리)의 점들: 아래로 모인 상태 */
function legs(set, layer) {
  for (const [e, n] of quads) {
    const sx = e === 'E' ? 1 : -1;
    const z = (n === 'N' ? 1 : -1) * layer;
    const k = `${n}${e}`;
    set(e, 0, -1, 0);
    set(`q${e}`, 0, -R, 0);
    set(`u${e}`, 0, -1 + BEAK, 0);
    set(`i${k}`, sx * R, -R, z * 0.5);
    const t = BEAK_SIDE / side;
    set(`a${k}`, sx * R * NECK, -1 + (1 - R) * NECK, z * 0.5);
    set(`v${k}`, sx * R * t, -1 + (1 - R) * t, z * 0.4);
  }
}
// 1단계: 네 꼭짓점을 아래로 모은 네모 (사각 주머니 접기)
const square = pose((set) => {
  set('O', 0, 0, 0);
  legs(set, 0.03);
  for (const [n, s] of [['N', 1], ['S', -1]]) {
    set(n, 0, -1, s * 0.05);
    set(`h${n}`, 0, -R, s * 0.05);
  }
  for (const [e, n] of quads) {
    const sx = e === 'E' ? 1 : -1;
    const s = n === 'N' ? 1 : -1;
    set(`m${n}${e}`, sx * 0.5, -0.5, s * 0.025);
    set(`w${n}${e}`, sx * BEAK * Math.SQRT1_2, -1 + BEAK * Math.SQRT1_2, s * 0.02);
  }
});
// 2단계: 옆을 가운데로 접고 앞뒤 자락을 위로 올린 긴 마름모 (학 기본형)
const bird = pose((set) => {
  set('O', 0, 0, 0);
  legs(set, 0.05);
  for (const [n, s] of [['N', 1], ['S', -1]]) {
    set(n, 0, HINGE + REACH, s * 0.06);
    set(`h${n}`, 0, HINGE, s * 0.035);
  }
  for (const [e, n] of quads) {
    const s = n === 'N' ? 1 : -1;
    const sx = e === 'E' ? 1 : -1;
    set(`m${n}${e}`, sx * 0.002, HINGE, s * 0.07);
    set(`w${n}${e}`, sx * 0.002, -1 + BEAK, s * 0.03);
  }
});
/** 두 점 a, b를 잇는 선(옆에서 본 평면)에 대해 뒤집음 */
const mirror = (p, i, a, b) => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = dx * dx + dy * dy;
  const x = p[i * 3] - a[0];
  const y = p[i * 3 + 1] - a[1];
  const t = (x * dx + y * dy) / l;
  p[i * 3] = a[0] + 2 * t * dx - x;
  p[i * 3 + 1] = a[1] + 2 * t * dy - y;
};
const xy = (p, name) => [p[id(name) * 3], p[id(name) * 3 + 1]];
// 3단계: 목과 꼬리를 안쪽으로 뒤집어 비스듬히 세움
const neck = bird.slice();
for (const e of ['E', 'W']) {
  const a = xy(neck, `q${e}`);
  const b = xy(neck, `aN${e}`);
  for (const name of [e, `u${e}`, `vN${e}`, `vS${e}`, `wN${e}`, `wS${e}`]) mirror(neck, id(name), a, b);
}
// 4단계: 부리를 꺾고 날개를 내림
const crane = neck.slice();
{
  const a = xy(crane, 'uE');
  const b = xy(crane, 'vNE');
  mirror(crane, id('E'), a, b);
}
/** 날개 끝의 자리. angle 0 = 위로 접힌 상태, π/2 = 수평 */
export function wing(p, angle) {
  for (const [n, s] of [['N', 1], ['S', -1]]) {
    p.set([0, HINGE + Math.cos(angle) * REACH, s * (0.05 + Math.sin(angle) * REACH)], id(n) * 3);
  }
}
export const SPREAD = 1.42;
wing(crane, SPREAD);

/** 가운데 점 둘레로 돌려 잇기 (앞에서 본 평면) */
function turn(out, from, to, i, center, t) {
  const at = (p) => {
    const x = p[i * 3] - center[0];
    const y = p[i * 3 + 1] - center[1];
    return [Math.atan2(y, x), Math.hypot(x, y)];
  };
  const [a0, r0] = at(from);
  let [a1, r1] = at(to);
  const way = i === id('W') || names[i].endsWith('W') ? -1 : 1; // 목은 오른쪽, 꼬리는 왼쪽으로 돎
  if (r0 < 1e-4 || r1 < 1e-4) return;
  while ((a1 - a0) * way < 0) a1 += Math.PI * 2 * way;
  while ((a1 - a0) * way > Math.PI * 2) a1 -= Math.PI * 2 * way;
  const a = a0 + (a1 - a0) * t;
  const r = r0 + (r1 - r0) * t;
  out[i * 3] = center[0] + Math.cos(a) * r;
  out[i * 3 + 1] = center[1] + Math.sin(a) * r;
}
const poses = [flat, square, bird, neck, crane];

function between(stage, t) {
  const from = poses[stage];
  const to = poses[stage + 1];
  const p = new Float32Array(COUNT * 3);
  for (let i = 0; i < p.length; i++) p[i] = from[i] + (to[i] - from[i]) * t;
  const hump = Math.sin(t * Math.PI);
  if (stage === 0) {
    // 우산이 접히듯: 네 꼭짓점과 네 변의 가운데가 원을 그리며 내려옴
    const a = (t * Math.PI) / 2;
    const place = (name, x, z, r) => p.set([x * Math.cos(a) * r, -Math.sin(a) * r, z * Math.cos(a) * r], id(name) * 3);
    place('N', 0, 1, 1);
    place('S', 0, -1, 1);
    place('E', 1, 0, 1);
    place('W', -1, 0, 1);
  } else if (stage === 1) {
    // 앞뒤 자락이 경첩을 따라 크게 돌아 올라감
    for (const [n, s] of [['N', 1], ['S', -1]]) {
      const a = t * Math.PI;
      p.set([0, HINGE - Math.cos(a) * REACH, s * (0.05 + Math.sin(a) * REACH)], id(n) * 3);
      for (const e of ['E', 'W']) p[id(`m${n}${e}`) * 3 + 2] += s * hump * 0.24;
    }
  } else if (stage === 2) {
    for (const e of ['E', 'W']) {
      const c = [0, -R];
      for (const name of [e, `u${e}`, `vN${e}`, `vS${e}`, `wN${e}`, `wS${e}`]) turn(p, from, to, id(name), c, t);
      for (const [n, s] of [['N', 1], ['S', -1]]) for (const k of ['a', 'v', 'w', 'm']) p[id(`${k}${n}${e}`) * 3 + 2] += s * hump * 0.07;
    }
  } else {
    turn(p, from, to, id('E'), [(xy(crane, 'uE')[0] + xy(crane, 'vNE')[0]) / 2, (xy(crane, 'uE')[1] + xy(crane, 'vNE')[1]) / 2], t);
    wing(p, SPREAD * t);
  }
  // 종이가 늘어나지 않게: 모든 모서리를 원래 길이로 되돌리기를 되풀이
  const list = [...bars.values()];
  if (t > 0 && t < 1) {
    for (let k = 0; k < 260; k++) {
      for (const [a, b, l] of list) {
        const x = p[b * 3] - p[a * 3];
        const y = p[b * 3 + 1] - p[a * 3 + 1];
        const z = p[b * 3 + 2] - p[a * 3 + 2];
        const d = Math.hypot(x, y, z) || 1e-6;
        const f = ((d - l) / d) * 0.45;
        p[a * 3] += x * f;
        p[a * 3 + 1] += y * f;
        p[a * 3 + 2] += z * f;
        p[b * 3] -= x * f;
        p[b * 3 + 1] -= y * f;
        p[b * 3 + 2] -= z * f;
      }
    }
  }
  return p;
}
const film = [];
for (let s = 0; s < STAGES; s++) for (let f = 0; f < FRAMES; f++) film.push(between(s, f / FRAMES));
film.push(crane);

/** 가장 많이 늘어난 모서리의 비율 (확인용) */
export const strain = () => film.map((p) => Math.max(...[...bars.values()].map(([a, b, l]) => Math.abs(Math.hypot(p[b * 3] - p[a * 3], p[b * 3 + 1] - p[a * 3 + 1], p[b * 3 + 2] - p[a * 3 + 2]) / l - 1))));

export function createCrane() {
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(faces.length * 9), 3).setUsage(THREE.DynamicDrawUsage);
  const sheet = new Float32Array(faces.length * 6);
  faces.flat().forEach((v, i) => sheet.set(paper[v], i * 2));
  geometry.setAttribute('position', position);
  geometry.setAttribute('sheet', new THREE.BufferAttribute(sheet, 2));
  const now = new Float32Array(COUNT * 3);
  return {
    geometry,
    /** fold: 0(펼친 종이)..1(학), flap: 날개를 더 내리고 올리는 각도 */
    shape(fold, flap = 0) {
      const f = THREE.MathUtils.clamp(fold, 0, 1) * (film.length - 1);
      const a = film[Math.floor(f)];
      const b = film[Math.min(film.length - 1, Math.floor(f) + 1)];
      const t = f % 1;
      for (let i = 0; i < now.length; i++) now[i] = a[i] + (b[i] - a[i]) * t;
      if (fold >= 1) wing(now, SPREAD + flap);
      let k = 0;
      for (const face of faces) for (const v of face) for (let c = 0; c < 3; c++) position.array[k++] = now[v * 3 + c];
      position.needsUpdate = true;
    },
  };
}
