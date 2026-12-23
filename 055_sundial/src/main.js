// 그림자 시계 — 벽에서 튀어나온 막대의 그림자가 시침입니다. 해의 방향은 지금 시각에서 거꾸로 구합니다
import * as THREE from 'three/webgpu';
import { Fn, Loop, uniform, texture, uv, vec2, vec3, float, mix, smoothstep, length, dot, normalize, max, min, abs, fract, sin, screenCoordinate, mx_noise_float } from 'three/tsl';
import { $, createRenderer, createPost, createPointer, fullscreen, onResize, startLoop } from './stage.js';
import { createDial, SIZE } from './dial.js';

const HALF = 1.12; // 화면 가운데에서 시계판 끝까지
const STEPS = 44;
const renderer = await createRenderer({ antialias: false, maxPixelRatio: 1.5 });
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
const dial = texture(await createDial());
const u = {
  span: uniform(new THREE.Vector2(1, 1)),
  sun: uniform(new THREE.Vector2(0, 1)), // 벽에서 해가 있는 쪽
  rise: uniform(0.4), // 해의 높이(벽에서 뜬 각도의 탄젠트)
  light: uniform(new THREE.Color(1, 1, 1)),
  shade: uniform(new THREE.Color(0.3, 0.34, 0.42)),
};

const height = Fn(([p]) => {
  const q = p.div(HALF * 2).add(0.5);
  const inside = smoothstep(0.5, 0.495, max(abs(p.x), abs(p.y)).div(HALF * 2));
  return dial.sample(q).r.mul(0.05).mul(inside);
});
const wall = Fn(() => {
  const p = uv().mul(2).sub(1).mul(u.span).toVar();
  const e = float((HALF * 2) / SIZE);
  const h = height(p).toVar();
  const slope = vec2(height(p.add(vec2(e, 0))).sub(height(p.sub(vec2(e, 0)))), height(p.add(vec2(0, e))).sub(height(p.sub(vec2(0, e))))).div(e.mul(2));
  const rough = vec2(mx_noise_float(p.mul(26)), mx_noise_float(p.mul(26).add(40))).mul(0.035).add(vec2(mx_noise_float(p.mul(3)), mx_noise_float(p.mul(3).add(9))).mul(0.03));
  const n = normalize(vec3(slope.mul(-0.5).add(rough), 1));
  const sun = normalize(vec3(u.sun, u.rise));

  // 해 쪽으로 조금씩 나아가며 더 높은 곳에 막히는지 확인. 멀리서 막힐수록 그림자가 흐림
  const lit = float(1).toVar();
  const jitter = fract(sin(dot(screenCoordinate.xy, vec2(12.9898, 78.233))).mul(43758.5453));
  const reach = float(0.052).div(u.rise);
  Loop(STEPS, ({ i }) => {
    const t = float(i).add(jitter).add(0.35).div(STEPS).mul(reach).toVar();
    const over = height(p.add(u.sun.mul(t))).sub(h.add(t.mul(u.rise)));
    lit.assign(min(lit, float(1).sub(smoothstep(-0.0015, float(0.002).add(t.mul(0.035)), over))));
  });
  // 가운데 막대: 그림자는 해의 반대쪽으로 뻗은 끝이 가는 띠
  const along = dot(p, u.sun).negate();
  const side = abs(dot(p, vec2(u.sun.y.negate(), u.sun.x)));
  const long = float(0.66);
  const wide = mix(float(0.023), float(0.009), along.div(long).clamp(0, 1));
  const soft = along.max(0).mul(0.012).add(0.0022);
  const rod = smoothstep(wide.add(soft), wide.sub(soft), side).mul(smoothstep(0, 0.004, along)).mul(smoothstep(long.add(0.012), long.sub(0.012), along));
  lit.mulAssign(float(1).sub(rod));

  const warm = max(dot(n, sun), 0).div(sun.z.mul(0.65).add(0.35));
  const pool = smoothstep(2.4, 0.2, length(p.sub(u.sun.mul(0.35)))).mul(0.45).add(0.55);
  const plaster = float(0.8).add(mx_noise_float(p.mul(5)).mul(0.012)).add(mx_noise_float(p.mul(70)).mul(0.01));
  const col = plaster.mul(u.light.mul(warm).mul(lit).mul(pool).add(u.shade.mul(n.z.mul(0.5).add(0.5)))).toVar();
  // 정면에서 본 막대 끝
  const cap = length(p);
  const metal = mix(vec3(0.05), vec3(0.42).mul(u.light), smoothstep(0.02, -0.02, dot(p, u.sun).negate()));
  return mix(col, metal, smoothstep(0.03, 0.027, cap));
})();
scene.add(fullscreen(wall));
const { pipeline } = createPost(renderer, scene, camera, { strength: 0, threshold: 2, edge: 0.6, grain: 0.03 });
onResize(renderer, (aspect) => {
  if (aspect > 1) u.span.value.set(aspect * 1.12, 1.12);
  else u.span.value.set(1.12, 1.12 / aspect);
});

// 시각(0~24)에 따른 빛: 밤 달빛 → 새벽 → 한낮 → 노을
const KEYS = [
  [0, [0.2, 0.27, 0.42], [0.022, 0.03, 0.055], 0.3],
  [5, [0.24, 0.29, 0.42], [0.03, 0.04, 0.068], 0.26],
  [6.5, [1.0, 0.66, 0.44], [0.11, 0.13, 0.19], 0.17],
  [9, [1.05, 0.95, 0.82], [0.2, 0.225, 0.27], 0.3],
  [12.5, [1.08, 1.05, 1.0], [0.25, 0.27, 0.3], 0.42],
  [16, [1.08, 0.94, 0.76], [0.2, 0.22, 0.27], 0.28],
  [18.3, [1.0, 0.5, 0.28], [0.1, 0.105, 0.17], 0.15],
  [20, [0.26, 0.3, 0.44], [0.032, 0.04, 0.07], 0.24],
  [24, [0.2, 0.27, 0.42], [0.022, 0.03, 0.055], 0.3],
];
function paint(hour) {
  const j = KEYS.findIndex((k) => k[0] > hour);
  const [a, b] = [KEYS[j - 1], KEYS[j]];
  const t = THREE.MathUtils.smoothstep(hour, a[0], b[0]);
  const lerp = (x, y) => x.map((v, i) => v + (y[i] - v) * t);
  u.light.value.setRGB(...lerp(a[1], b[1]));
  u.shade.value.setRGB(...lerp(a[2], b[2]));
  u.rise.value = a[3] + (b[3] - a[3]) * t;
  const turn = (hour / 12) * Math.PI * 2;
  u.sun.value.set(-Math.sin(turn), -Math.cos(turn)); // 그림자가 시각을 가리키도록 해는 반대편에
}

const now = () => {
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
};
const wrap = (h) => ((h % 24) + 24) % 24;
let offset = 0; // 지금 시각에서 돌려 본 만큼
let shift = -7; // 화면에 보이는 값. 처음에는 새벽부터 지금까지 하루가 흐름
const pointer = createPointer({ wheel: (dy) => { offset += dy * 0.0022; } });
let holding = false;
$('hour').addEventListener('input', () => {
  offset = Number($('hour').value) - now();
  pointer.idle = 0;
});
$('hour').addEventListener('pointerdown', () => { holding = true; });
addEventListener('pointerup', () => { holding = false; });
$('now').addEventListener('click', () => { offset = Math.round(offset / 24) * 24; });

startLoop(renderer, pipeline, (dt) => {
  if (pointer.idle > 25 && !holding) offset = Math.round(offset / 24) * 24; // 그냥 두면 지금으로 돌아옴
  shift += (offset - shift) * (1 - Math.exp(-dt * 2.2));
  if (Math.abs(offset - shift) < 1e-4) shift = offset;
  const hour = Math.min(wrap(now() + shift), 23.99999);
  paint(hour);
  if (!holding) $('hour').value = hour;
  const minutes = Math.floor(hour * 60 + 1e-6);
  $('clock').textContent = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}, pointer);
window.__hour = (h) => { shift = offset = h - now(); pointer.idle = 0; };
