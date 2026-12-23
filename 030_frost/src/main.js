import * as THREE from 'three/webgpu';
import { Fn, uv, vec2, vec3, float, texture, mix, smoothstep, exp, length, normalize, dot, max, pow, sin, uniform, hash, floor, fract, step, mx_noise_float } from 'three/tsl';
import { $, createRenderer, createPost, createPointer, fullscreen, onResize, slider, startLoop } from './stage.js';
import { createCrystal } from './crystal.js';

const STEPS = 2.5; // 한 프레임에 자라는 걸음(두 걸음씩)
const FULL = 48; // 이만큼 자라고 나면 천천히 녹아 처음으로

const renderer = await createRenderer({ webgpuOnly: true });
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
const frost = texture(new THREE.DataTexture(new Uint8Array(4), 1, 1));
const uAspect = uniform(1);
const uPixel = uniform(new THREE.Vector2(1 / 1000, 1 / 640));

/** 창밖의 밤: 파란 어스름과 멀리 번진 불빛 몇 점 */
const night = Fn(([p]) => {
  const base = mix(vec3(0.002, 0.003, 0.006), vec3(0.014, 0.022, 0.036), smoothstep(-0.9, 1.1, p.y.add(p.x.mul(0.25)))).toVar();
  for (const [x, y, r, k] of [[-0.95, -0.42, 0.2, 0.5], [-0.35, -0.62, 0.13, 0.35], [0.5, -0.5, 0.24, 0.45], [1.15, -0.28, 0.16, 0.4], [0.1, -0.3, 0.09, 0.22]]) {
    base.addAssign(vec3(1, 0.74, 0.46).mul(smoothstep(r, r * 0.7, length(p.sub(vec2(x, y))))).mul(k * 0.13));
  }
  return base;
});

scene.add(fullscreen(Fn(() => {
  const st = uv();
  const p = st.mul(2).sub(1).mul(vec2(uAspect, 1)).toVar();
  const at = (x, y) => frost.sample(st.add(uPixel.mul(vec2(x, y)))).toVar();
  const c = at(0, 0);
  const ice = smoothstep(0.25, 0.75, c.r).toVar();
  // 두께: 가지 가운데가 두껍고 가장자리로 갈수록 얇음. 자라며 남긴 결도 살짝
  const [r, l, t, b] = [at(3, 0), at(-3, 0), at(0, 3), at(0, -3)];
  const [r2, l2, t2, b2] = [at(7, 0), at(-7, 0), at(0, 7), at(0, -7)];
  const bulk = r.r.add(l.r).add(t.r).add(b.r).add(r2.r).add(l2.r).add(t2.r).add(b2.r).div(8).toVar();
  const g = vec2(r.r.sub(l.r), t.r.sub(b.r)).mul(0.6).add(vec2(r2.r.sub(l2.r), t2.r.sub(b2.r)).mul(0.4)).toVar();
  const ring = sin(c.b.mul(26)).mul(0.5).add(0.5);
  const n = normalize(vec3(g.mul(-1.1), 1)).toVar();
  const behind = night(p.add(n.xy.mul(0.4).mul(ice)));
  const glass = night(p);

  const light = normalize(vec3(-0.5, 0.75, 0.55));
  const spec = pow(max(dot(n, normalize(light.add(vec3(0, 0, 1)))), 0), 22);
  const edge = smoothstep(0.02, 0.4, length(g));
  const core = smoothstep(0.35, 1, bulk); // 굵은 등줄기일수록 희고 두꺼움
  const icy = behind.mul(0.85)
    .add(vec3(0.66, 0.78, 0.92).mul(core.mul(0.34).add(0.1)).mul(ring.mul(0.22).add(0.84)))
    .add(vec3(0.75, 0.87, 1).mul(edge).mul(max(dot(n.xy, light.xy), 0).mul(0.9).add(0.14)).mul(0.55))
    .add(vec3(0.95, 0.98, 1).mul(spec).mul(0.3)).toVar();
  // 결정면의 반짝임
  const q = p.mul(210);
  const id = floor(q).dot(vec2(1, 517)).add(1e5);
  const glint = step(0.988, hash(id)).mul(smoothstep(0.5, 0.1, length(fract(q).sub(0.5)))).mul(ice);
  icy.addAssign(vec3(0.85, 0.93, 1).mul(glint).mul(0.8));
  // 아직 얼지 않은 유리에 낀 옅은 김: 얼음 둘레는 물기를 빼앗겨 맑음
  const near = smoothstep(0.0, 0.25, c.g);
  const fog = mx_noise_float(p.mul(2.3)).mul(0.25).add(0.75).mul(near.oneMinus()).mul(0.02);
  const col = mix(glass.add(vec3(0.5, 0.62, 0.8).mul(fog)), icy, ice);
  return col.add(vec3(0.6, 0.75, 0.95).mul(exp(length(p.sub(vec2(-0.9, 1.1))).mul(-1.6))).mul(0.045));
})()));
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.2, radius: 0.5, threshold: 0.7, edge: 0.5, grain: 0.06 });

let crystal;
let grown = 0; // 자란 시간
let melting = 0;
let branch = 0.5;
let speed = 1;
/** 가장자리 여기저기에서 시작 + 화면 안쪽 하나 */
function sow() {
  const { W, H } = crystal;
  crystal.clear(renderer);
  grown = 0;
  melting = 0;
  crystal.plant(renderer, W * (0.36 + Math.random() * 0.08), H * (0.5 + Math.random() * 0.1), 0.26);
  for (const [x, y] of [[0.02, 0.05], [0.16, 0.98], [0.62, 0.02], [0.98, 0.3], [0.84, 0.97], [0.01, 0.62]]) {
    crystal.plant(renderer, W * x + (Math.random() - 0.5) * 40, H * y + (Math.random() - 0.5) * 20);
  }
}
function build(aspect) {
  crystal?.dispose();
  crystal = createCrystal(THREE.MathUtils.clamp(aspect, 0.4, 2.4));
  crystal.u.branch.value = branch;
  frost.value = crystal.map;
  uAspect.value = crystal.aspect;
  uPixel.value.set(1 / crystal.W, 1 / crystal.H);
  sow();
}
let timer;
onResize(renderer, (aspect) => {
  if (!crystal) build(aspect);
  clearTimeout(timer);
  if (Math.abs(crystal.aspect - aspect) > 0.01) timer = setTimeout(() => build(aspect), 200);
});
slider('speed', (v) => { speed = v; });
slider('branch', (v) => { branch = v; crystal.u.branch.value = v; });
$('reset').addEventListener('click', () => { melting = Math.max(melting, 1e-3); });

const at = (p) => [(p.x + 1) / 2 * crystal.W, (p.y + 1) / 2 * crystal.H];
let last = null;
const pointer = createPointer({
  down: (p) => { last = at(p); },
  move: (p) => {
    if (!p.down || !last || p.moved < 0.02) return;
    const now = at(p);
    crystal.wipe(renderer, ...last, ...now);
    last = now;
    grown = Math.min(grown, FULL * 0.6); // 손댄 뒤에는 다시 자랄 시간을 줌
  },
  up: (p) => {
    if (p.moved < 0.02) crystal.plant(renderer, ...at(p));
    last = null;
  },
});

let owed = 0;
startLoop(renderer, pipeline, (dt) => {
  if (melting > 0) {
    melting += dt;
    crystal.thaw(renderer, dt * 0.55);
    if (melting > 3.2) sow();
  } else {
    owed = Math.min(owed + dt * 60 * STEPS * speed, STEPS * 2.5);
    const n = Math.floor(owed);
    owed -= n;
    crystal.grow(renderer, n);
    grown += dt * speed;
    if (grown > FULL && pointer.idle > 8) melting = 1e-3;
  }
  crystal.bake(renderer);
}, pointer);
