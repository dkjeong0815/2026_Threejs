// Knit: 모눈종이의 도안 위로 붉은 실이 한 코씩 짜여 올라감. 코마다 두 가닥의 꼰 실을 셰이더로 계산
import * as THREE from 'three/webgpu';
import { Fn, uniform, texture, uv, float, vec2, vec3, mix, smoothstep, step, length, max, min, abs, sin, cos, floor, fract, dot, exp, sign, If, mx_noise_float } from 'three/tsl';
import { $, createRenderer, createPointer, fullscreen, onResize, slider, startLoop } from './stage.js';
import { createTimeline } from './time.js';
import { createChart } from './chart.js';

const renderer = await createRenderer({ antialias: false });
renderer.toneMapping = THREE.NoToneMapping;
const K = 0.8; // 한 코의 높이 ÷ 너비
const c3 = (h) => new THREE.Color(h);
const YARNS = [
  ['붉은색', '#c4261d', '#f6ead3', '#3a2a2b', '#f0a183'],
  ['솔빛', '#1f5a44', '#f6ead3', '#1d2422', '#e0b04c'],
  ['남색', '#24416f', '#f6ead3', '#171c28', '#e88f73'],
];
const u = {
  grid: uniform(new THREE.Vector2(96, 67)),
  view: uniform(new THREE.Vector2(96, 67)), // 화면에 보이는 칸
  row: uniform(0), col: uniform(0), dir: uniform(1), done: uniform(0),
  tip: uniform(new THREE.Vector2()), // 지금 뜨는 자리(코 단위, 높이는 K를 곱한 값)
  ball: uniform(new THREE.Vector4(40, 20, 6, 0)), // x, y, 반지름, 구른 각도
  poke: uniform(new THREE.Vector3(0, 0, 0)),
  time: uniform(0), fuzz: uniform(0.45), slack: uniform(0),
  yarn: [1, 2, 3, 4].map((i) => uniform(c3(YARNS[0][i]))),
};
const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
const chartMap = texture(blank);
const kind = (cell) => chartMap.sample(cell.add(0.5).div(u.grid)).level(0).r.mul(255).add(0.5).floor();
const yarnOf = (k) => mix(mix(u.yarn[0], u.yarn[1], step(0.5, k)), mix(u.yarn[2], u.yarn[3], step(2.5, k)), step(1.5, k));
/** 이 코가 이미 짜였는지 */
const knitted = (cell) => {
  const now = step(abs(cell.y.sub(u.row)), 0.5);
  const order = mix(u.grid.x.sub(1).sub(cell.x), cell.x, step(0, u.dir));
  return max(step(cell.y, u.row.sub(0.5)), now.mul(step(order, u.col.sub(0.5))));
};
const seg = (p, a, b) => { const [q, d] = [p.sub(a), b.sub(a)]; const h = dot(q, d).div(dot(d, d)).clamp(0, 1); return vec2(length(q.sub(d.mul(h))), h); };

const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
scene.add(fullscreen(Fn(() => {
  // 칸 좌표. 만진 자리는 옷감이 살짝 밀림
  const p = uv().mul(u.view).add(u.grid.sub(u.view).mul(0.5)).toVar();
  const w = p.mul(vec2(1, K)).toVar(); // 정사각 단위
  const away = w.sub(u.poke.xy);
  const push = exp(dot(away, away).mul(-0.035)).mul(u.poke.z);
  const q = p.sub(away.mul(push).mul(0.22)).toVar();
  q.addAssign(vec2(mx_noise_float(p.mul(0.09)), mx_noise_float(p.mul(0.09).add(7))).mul(0.32)); // 손으로 뜬 옷감의 일렁임

  // ---- 도안 종이 ----
  const cell = floor(p);
  const f = p.sub(cell);
  const grain = mx_noise_float(w.mul(vec2(3, 3.4))).mul(0.012).add(mx_noise_float(w.mul(9)).mul(0.012));
  const paper = vec3(0.875, 0.815, 0.70).add(grain).toVar();
  const near = min(min(f.x, f.x.oneMinus()), min(f.y, f.y.oneMinus()).mul(K));
  const ten = vec2(abs(fract(p.x.sub(u.grid.x.mul(0.5).floor()).div(10).add(0.5)).sub(0.5)).mul(10), abs(fract(p.y.div(10).add(0.5)).sub(0.5)).mul(10).mul(K));
  const rule = smoothstep(0.055, 0.02, near).mul(0.28).add(smoothstep(0.08, 0.035, min(ten.x, ten.y)).mul(0.4));
  paper.assign(mix(paper, vec3(0.42, 0.52, 0.56), rule));
  const k0 = kind(cell);
  const m = abs(f.sub(0.5)).mul(vec2(1, K));
  const ring = smoothstep(0.07, 0.035, abs(length(m).sub(0.24)));
  const fill = smoothstep(0.03, 0, max(m.x.sub(0.42), m.y.sub(0.33)));
  const cross = smoothstep(0.075, 0.035, abs(m.x.sub(m.y))).mul(step(m.x, 0.27));
  const print = mix(vec3(0.70, 0.22, 0.16), vec3(0.2, 0.17, 0.18), step(1.5, k0));
  const mark = mix(max(fill.mul(0.18), ring.mul(0.8)), mix(fill.mul(0.74), max(fill.mul(0.3), cross.mul(0.75)), step(2.5, k0)), step(1.5, k0));
  paper.assign(mix(paper, mix(print, vec3(0.78, 0.36, 0.22), step(2.5, k0)), mark.mul(step(0.5, k0)).mul(mx_noise_float(w.mul(5)).mul(0.2).add(0.85))));
  const c = paper.toVar();

  // ---- 짜인 코 ----
  const L = vec2(-0.55, 0.83);
  const base = floor(q);
  const best = float(-1).toVar();
  const cloth = vec3(0).toVar();
  const shade = float(0).toVar();
  for (const dy of [-1, 1, 0]) {
    const own = base.add(vec2(0, dy));
    const g = q.sub(own); // 이 코 안에서의 자리
    const side = sign(g.x.sub(0.5));
    const x = abs(g.x.sub(0.5));
    const v = g.y;
    const t = v.add(0.22).div(1.5); // 다리를 따라 0..1
    const axis = mix(float(0.09), float(0.335), smoothstep(-0.1, 1, t));
    const wide = float(0.215).mul(max(float(1).sub(abs(t.sub(0.5)).mul(2).pow(3.2)), 0).pow(0.5));
    const hair = mx_noise_float(vec2(q.x.mul(9), q.y.mul(15)).add(own.mul(3.7))).mul(u.fuzz).mul(0.32);
    const d = x.sub(axis).div(max(wide, 0.001)).add(hair);
    const on = step(abs(d), 1).mul(step(0, t)).mul(step(t, 1)).mul(knitted(own)).mul(step(0, own.x)).mul(step(own.x, u.grid.x.sub(1)));
    const round = max(float(1).sub(d.mul(d)), 0).sqrt();
    const h = round.mul(0.2).add(mix(0.1, -0.13, t)).add(0.3); // 아래쪽이 앞으로 나와 윗코의 발을 덮음
    // 두 가닥으로 꼰 결
    const ply = sin(t.mul(3.1).add(d.mul(0.42)).mul(Math.PI * 2).add(own.x.mul(1.7)));
    const n = vec2(d.mul(side), t.sub(0.45).mul(0.6));
    const light = dot(n, L).mul(0.36).add(0.72).add(ply.mul(0.085)).sub(smoothstep(0.55, 1, abs(d)).mul(0.34)).sub(smoothstep(0.7, 1, t).mul(0.3)).add(hair.mul(0.22));
    const pick = on.mul(step(best, h));
    const tone = yarnOf(kind(own));
    const vary = mx_noise_float(own.mul(0.71)).mul(0.07).add(1);
    cloth.assign(mix(cloth, tone.mul(vary), pick));
    shade.assign(mix(shade, light, pick));
    best.assign(mix(best, h, pick));
  }
  const inCloth = knitted(base);
  const gap = yarnOf(kind(base)).mul(0.22); // 코 사이로 보이는 그늘
  const big = mx_noise_float(p.mul(0.09).add(3)).mul(0.1).add(1).add(push.mul(dot(away, L)).mul(0.12));
  // 짜인 천이 도안에 드리운 그림자
  const drop = knitted(floor(q.add(vec2(0.35, -0.75))));
  c.mulAssign(mix(float(1), 0.62, drop.mul(inCloth.oneMinus())));
  c.assign(mix(c, gap, inCloth));
  c.assign(mix(c, cloth.mul(shade).mul(1.12), step(0, best)).mul(mix(float(1), big, max(inCloth, step(0, best)))));

  // ---- 바늘, 실, 실뭉치 ----
  const act = u.done.oneMinus();
  const wood = (col, d, r) => { const z = d.div(r); const lit = float(1).sub(z.mul(z)).max(0).sqrt(); return col.mul(lit.mul(0.62).add(0.42)); };
  const S = u.view.x.div(96).max(0.62); // 도구의 크기
  const needle = (a, b) => {
    const R = S.mul(0.62);
    const s = seg(w, a, b);
    const taper = smoothstep(0, 0.045, s.y).mul(0.8).add(0.2);
    const sh = seg(w.sub(vec2(0.5, -0.9)), a, b);
    c.mulAssign(mix(float(1), 0.6, smoothstep(R.mul(1.5), R.mul(0.4), sh.x).mul(act)));
    const vein = mx_noise_float(vec2(s.y.mul(9), s.x.mul(7))).mul(0.12).add(1);
    c.assign(mix(c, wood(vec3(0.80, 0.55, 0.30).mul(vein), s.x, R.mul(taper)), smoothstep(R.mul(taper).add(0.05), R.mul(taper).sub(0.05), s.x).mul(act)));
  };
  const tip = u.tip;
  const sway = sin(u.time.mul(9)).mul(0.25).mul(u.slack);
  needle(tip.add(vec2(3.4, 1.3)), tip.add(vec2(-70, -1.4)));
  needle(tip.add(vec2(-3.6, float(2.1).add(sway))), tip.add(vec2(64, -9)));
  // 바늘에 걸린 코: 바늘을 감싼 짧은 고리
  {
    const lx = fract(p.x).sub(0.5);
    const cy = mix(tip.y.add(p.x.sub(tip.x).mul(0.037)), tip.y.add(p.x.sub(tip.x).mul(-0.135)), step(tip.x, p.x));
    const onLeft = step(p.x, tip.x.add(1));
    const span = max(onLeft, step(floor(p.x), tip.x.add(6)));
    const yy = w.y.sub(cy);
    const loop = smoothstep(0.3, 0.2, abs(lx.sub(yy.mul(0.12)))).mul(smoothstep(0.98, 0.8, abs(yy).div(S))).mul(span).mul(act);
    const tone = yarnOf(kind(vec2(floor(p.x), u.row)));
    c.assign(mix(c, tone.mul(float(1).sub(lx.mul(lx).mul(7)).max(0.2).mul(0.75).add(0.28)).mul(sin(yy.mul(9).add(lx.mul(5))).mul(0.08).add(1)), loop));
  }
  // 늘어진 실: 세 토막의 곡선
  const B = u.ball;
  const R = B.z;
  {
    const start = tip.add(vec2(0.2, 0.9));
    const end = B.xy.add(vec2(0, R.mul(0.9)));
    const ctrl = mix(start, end, 0.5).add(vec2(0, abs(end.x.sub(start.x)).mul(0.16).add(4)));
    const near = float(99).toVar();
    const along = float(0).toVar();
    const shadow = float(99).toVar();
    let a = start;
    for (let i = 1; i <= 14; i++) {
      const t = i / 14;
      const b = mix(mix(start, ctrl, t), mix(ctrl, end, t), t);
      const s = seg(w, a, b);
      along.assign(mix(along, s.y.add(i), step(s.x, near)));
      near.assign(min(near, s.x));
      shadow.assign(min(shadow, seg(w.sub(vec2(0.5, -0.8)), a, b).x));
      a = b;
    }
    c.mulAssign(mix(float(1), 0.7, smoothstep(0.6, 0.15, shadow).mul(act)));
    const r = 0.27;
    const fuzz = mx_noise_float(w.mul(7)).mul(u.fuzz).mul(0.09);
    c.assign(mix(c, wood(u.yarn[0].mul(sin(along.mul(26)).mul(0.12).add(1.12)), near, r + 0.06), smoothstep(r + 0.03, r - 0.03, near.add(fuzz)).mul(act)));
  }
  {
    const o = w.sub(B.xy);
    const r = length(o);
    c.mulAssign(mix(float(1), 0.55, smoothstep(R.mul(1.22), R.mul(0.7), length(o.sub(vec2(1.1, -1.6)).mul(vec2(1, 1.1)))).mul(act)));
    const z = float(1).sub(r.div(R).pow(2)).max(0).sqrt();
    // 감긴 결: 방향이 다른 네 묶음이 서로를 덮음
    const ca = cos(B.w); const sa = sin(B.w);
    const e = vec2(o.x.mul(ca).sub(o.y.mul(sa)), o.x.mul(sa).add(o.y.mul(ca))).div(R);
    const wind = (ang, lean) => { const v = e.x.mul(Math.cos(ang)).add(e.y.mul(Math.sin(ang))); const t = e.y.mul(Math.cos(ang)).sub(e.x.mul(Math.sin(ang))); return v.add(t.mul(t).mul(lean)); };
    const lay = float(0).toVar();
    const hit = float(0).toVar();
    for (const [ang, lean, at, half] of [[0.3, 0.3, 0, 2], [2.2, -0.35, -0.32, 0.42], [1.25, 0.4, 0.3, 0.36], [-0.55, 0.25, 0.02, 0.3]]) {
      const v = wind(ang, lean).sub(at);
      const inn = step(abs(v), half);
      const s = sin(v.mul(R.mul(9.5)));
      lay.assign(mix(lay, s.mul(0.3).add(0.78).sub(smoothstep(half - 0.06, half, abs(v)).mul(0.25)), inn));
      hit.assign(max(hit, inn));
    }
    const lit = z.mul(0.55).add(0.5).add(dot(o.div(R), L).mul(0.3));
    const edge = mx_noise_float(w.mul(5)).mul(0.12).add(mx_noise_float(w.mul(11)).mul(u.fuzz).mul(0.18));
    c.assign(mix(c, u.yarn[0].mul(lay).mul(lit), smoothstep(R.add(0.06), R.sub(0.06), r.add(edge)).mul(act)));
  }
  return c.max(0);
})()));

// ---- 도안과 진행 ----
let cols = 96;
let rows = 67;
let data = null;
let map = null;
function build(aspect) {
  cols = aspect < 1 ? 54 : Math.min(140, Math.round(62 * K * aspect * 1.12) & ~1);
  const seen = cols / aspect / K;
  rows = Math.ceil(seen) + 1;
  u.grid.value.set(cols, rows);
  u.view.value.set(cols, seen);
  const chart = createChart(cols, rows);
  data = new Uint8Array(cols * rows * 4);
  chart.forEach((v, i) => { data[i * 4] = v; });
  const old = map;
  map = new THREE.DataTexture(data, cols, rows);
  map.needsUpdate = true;
  chartMap.value = map;
  old?.dispose();
}
const toCell = (p) => [((p.x + 1) / 2) * cols, ((p.y + 1) / 2) * u.view.value.y + (rows - u.view.value.y) / 2];
let ink = 1;
let last = null;
function paint(p, first) {
  const [x, y] = toCell(p).map(Math.floor);
  if (x < 0 || y < 0 || x >= cols || y >= rows) return;
  const at = (i, j) => (j * cols + i) * 4;
  if (first) { ink = data[at(x, y)] ? 0 : 1; last = [x, y]; } // 빈 칸이면 채우고, 채워진 칸이면 지움
  const n = Math.max(Math.abs(x - last[0]), Math.abs(y - last[1]), 1);
  for (let i = 0; i <= n; i++) data[at(Math.round(last[0] + ((x - last[0]) * i) / n), Math.round(last[1] + ((y - last[1]) * i) / n))] = ink;
  last = [x, y];
  map.needsUpdate = true;
}
const pointer = createPointer({ down: (p) => paint(p, true), move: (p) => { if (p.down) paint(p, false); }, wheel: (dy) => timeline.scroll(dy) });
const timeline = createTimeline({ max: 1, seconds: 75, rest: 24, pointer, wheel: 0.00025 });
let palette = 0;
$('color').addEventListener('click', () => { palette = (palette + 1) % YARNS.length; $('color').textContent = `실: ${YARNS[palette][0]}`; });
slider('fuzz', (v) => { u.fuzz.value = v; });
let timer = 0;
onResize(renderer, (aspect) => { if (!data) build(aspect); else { clearTimeout(timer); timer = setTimeout(() => build(aspect), 250); } });

let before = 0;
const poke = new THREE.Vector2();
startLoop(renderer, { render: () => renderer.render(scene, camera) }, (dt) => {
  u.time.value += dt;
  const total = rows * cols;
  const n = Math.min(total, Math.floor(timeline.step(dt) * total * 1.0001));
  const row = Math.min(rows - 1, Math.floor(n / cols));
  const col = n - row * cols;
  const dir = row % 2 ? -1 : 1;
  u.row.value = row; u.col.value = col; u.dir.value = dir;
  const x = dir > 0 ? col : cols - col;
  const k = 1 - Math.exp(-dt * 14);
  if (Math.abs(n - before) > cols * 3) u.tip.value.set(x, (row + 1) * K);
  u.tip.value.x += (x - u.tip.value.x) * k;
  u.tip.value.y += ((row + 1) * K + 0.1 - u.tip.value.y) * k;
  u.slack.value += (Math.min(1, Math.abs(n - before) / 2) - u.slack.value) * 0.1;
  const left = 1 - n / total;
  const b = u.ball.value;
  const size = (cols > 60 ? 7.2 : 5.4) * (0.45 + 0.55 * Math.cbrt(left));
  const bx = cols * (cols > 60 ? 0.86 : 0.8) + Math.sin(n / 900) * 2.2;
  b.w += (b.x - bx) / size + (n - before) * 0.004;
  b.set(bx, Math.min(rows * K - size - 1.5, u.tip.value.y + size + 6.5) + (u.tip.value.y > rows * K - 16 ? 0 : 0), size, b.w);
  const done = THREE.MathUtils.smoothstep(n / total, 0.985, 0.9995);
  u.done.value = done;
  before = n;
  // 마우스가 지나는 자리의 옷감이 눌림
  const [cx, cy] = toCell(pointer);
  poke.set(cx, cy * K);
  u.poke.value.x += (poke.x - u.poke.value.x) * k;
  u.poke.value.y += (poke.y - u.poke.value.y) * k;
  u.poke.value.z += ((pointer.inside && pointer.idle < 2 ? 1 : 0) - u.poke.value.z) * (1 - Math.exp(-dt * 4));
  YARNS[palette].slice(1).forEach((h, i) => u.yarn[i].value.lerp(c3(h), 1 - Math.exp(-dt * 4)));
  $('count').textContent = n.toLocaleString('ko');
  $('caption').classList.toggle('on', done > 0.9);
}, pointer);

window.__time = (v) => { timeline.set(v); for (let i = 0; i < 40; i++) window.__run(1 / 60); };
window.__state = () => [cols, rows, before, ink, palette].join();
window.__ready = true;
