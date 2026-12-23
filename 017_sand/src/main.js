import * as THREE from 'three/webgpu';
import { Fn, Loop, uv, vec2, vec3, float, texture, mix, smoothstep, normalize, dot, max, pow, uniform, hash, mx_noise_float } from 'three/tsl';
import { $, createRenderer, createPost, createPointer, fullscreen, onResize, slider, startLoop } from './stage.js';
import { createGarden, MAX_STONES, ringWidth } from './garden.js';

const IDLE = 6; // 가만두면 갈퀴가 저절로 결을 고름

const renderer = await createRenderer({ webgpuOnly: true });
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);

// ---- 낮게 비치는 빛으로 결을 드러냄 ----
const heightMap = texture(new THREE.DataTexture(new Uint8Array(4), 1, 1));
const uAspect = uniform(1);
const uSun = uniform(new THREE.Vector3());
const uTime = uniform(0);
const view = fullscreen(Fn(() => {
  const st = uv();
  const p = vec2(st.x.mul(uAspect), st.y);
  const toUv = vec2(float(1).div(uAspect), 1);
  const h = (q) => heightMap.sample(q.mul(toUv));
  const e = 1.2 / 720;
  const here = h(p).toVar();
  const nx = h(p.add(vec2(e, 0))).r.sub(h(p.sub(vec2(e, 0))).r).div(e * 2);
  const ny = h(p.add(vec2(0, e))).r.sub(h(p.sub(vec2(0, e))).r).div(e * 2);
  const rock = here.g;
  const bump = vec2(mx_noise_float(p.mul(420)), mx_noise_float(p.mul(420).add(77))).mul(mix(float(0.16), float(0.1), rock)); // 모래알
  const n = normalize(vec3(nx.negate().add(bump.x), ny.negate().add(bump.y), 1));
  const sun = normalize(uSun);

  // 빛 쪽으로 조금씩 나아가며 가로막는 높이가 있는지: 결의 그늘과 돌의 긴 그림자
  const slope = sun.z.div(sun.xy.length());
  const dir = sun.xy.div(sun.xy.length());
  const shadow = float(1).toVar();
  Loop(26, ({ i }) => {
    const s = float(i).add(1).div(26);
    const t = s.mul(s).mul(0.2).add(0.0015);
    const over = h(p.add(dir.mul(t))).r.sub(here.r.add(t.mul(slope)));
    shadow.assign(shadow.min(float(1).sub(smoothstep(0, t.mul(0.05).add(0.0007), over))));
  });
  const lit = max(dot(n, sun), 0).mul(shadow.mul(0.94).add(0.06));
  const speck = hash(p.mul(1400).floor().dot(vec2(1, 4096)).add(1e5)).mul(0.1).add(0.95);
  const tone = mx_noise_float(p.mul(1.6)).mul(0.04).add(1);
  const sandCol = vec3(0.86, 0.845, 0.815).mul(speck).mul(tone);
  const vein = smoothstep(0.35, 0.6, mx_noise_float(p.mul(vec2(14, 40)))).mul(0.05);
  const rockCol = vec3(0.1, 0.102, 0.108).add(mx_noise_float(p.mul(60)).mul(0.02)).add(vein);
  const shine = pow(max(dot(n, normalize(sun.add(vec3(0, 0, 1)))), 0), 24).mul(rock).mul(shadow).mul(0.12);
  const sky = n.z.mul(0.5).add(0.5);
  return mix(sandCol, rockCol, rock).mul(lit.mul(1.65).mul(vec3(1, 0.97, 0.92)).add(vec3(0.17, 0.18, 0.2).mul(sky))).add(shine);
})());
scene.add(view);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0, threshold: 2, edge: 0.45, grain: 0.05 });

// ---- 정원: 화면 비율이 바뀌면 새로 만듦 ----
let garden;
const LAYOUT = [[0.3, 0.6, 0.098], [0.39, 0.5, 0.05], [0.72, 0.3, 0.068]]; // 가로는 화면비에 대한 비율
function build(aspect) {
  garden?.dispose();
  garden = createGarden(THREE.MathUtils.clamp(aspect, 0.4, 2.6));
  for (const [x, y, r] of LAYOUT) garden.addStone(null, x * garden.aspect, y, r * Math.min(1, garden.aspect));
  garden.u.width.value = width;
  garden.reset(renderer);
  heightMap.value = garden.map;
  uAspect.value = garden.aspect;
}
let width = 0.08;
let wind = 0.3;
let timer;
onResize(renderer, (aspect) => {
  if (!garden) build(aspect);
  clearTimeout(timer);
  if (Math.abs(garden.aspect - aspect) > 0.01) timer = setTimeout(() => build(aspect), 200);
});
slider('width', (v) => { width = v * 0.19; garden.u.width.value = width; });
slider('wind', (v) => { wind = v; });

// ---- 돌 놓기: 단추를 누른 뒤 클릭 ----
let placing = false;
const setPlacing = (on) => {
  placing = on;
  $('stone').textContent = on ? '놓을 자리 클릭' : '돌 놓기';
};
$('stone').addEventListener('click', () => {
  if (garden.u.count.value >= MAX_STONES) $('stone').textContent = '돌이 가득 참';
  else setPlacing(!placing);
});
$('reset').addEventListener('click', () => {
  setPlacing(false);
  build(garden.aspect);
});

const at = (p) => [(p.x + 1) / 2 * garden.aspect, (p.y + 1) / 2];
let last = null;
const pointer = createPointer({
  down: (p) => {
    const [x, y] = at(p);
    last = null;
    if (placing) {
      garden.addStone(renderer, x, y, 0.04 + Math.random() * 0.05);
      setPlacing(false);
    } else last = [x, y];
  },
  move: (p) => {
    if (!p.down || !last) return;
    const now = at(p);
    if (Math.hypot(now[0] - last[0], now[1] - last[1]) < 0.006) return; // 방향이 정해질 만큼 움직였을 때만
    garden.rake(renderer, ...last, ...now);
    last = now;
  },
  up: () => { last = null; },
});

// ---- 저절로 긋는 갈퀴: 한 줄씩 오가며 화면 전체를 고름 ----
let auto = null;
let row = 0;
function autoRake(dt) {
  const step = Math.max(1, Math.floor((width * 2) / 0.021)) * 0.021; // 살 간격에 맞춰 줄이 이어지게
  if (!auto) {
    const y = ((row * step + width) % (1 + width));
    const right = row % 2 === 0;
    auto = { x: right ? -0.05 : garden.aspect + 0.05, y: Math.round(y / 0.021) * 0.021, dir: right ? 1 : -1 };
    row = y + step > 1 + width ? 0 : row + 1;
  }
  const x = auto.x + auto.dir * dt * 0.34;
  garden.rake(renderer, auto.x, auto.y, x, auto.y, true);
  auto.x = x;
  if (x < -0.06 || x > garden.aspect + 0.06) auto = null;
}

startLoop(renderer, pipeline, (dt) => {
  uTime.value += dt;
  // 해가 아주 천천히 움직여 그림자의 방향과 길이가 달라짐
  const a = 2.55 + Math.sin(uTime.value * 0.05) * 0.35;
  uSun.value.set(Math.cos(a), Math.sin(a), 0.44 + Math.sin(uTime.value * 0.037) * 0.08);
  if (pointer.idle > IDLE && !pointer.down) autoRake(dt);
  garden.step(renderer, dt, wind);
}, pointer);
