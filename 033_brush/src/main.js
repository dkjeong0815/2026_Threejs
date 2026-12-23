import * as THREE from 'three/webgpu';
import { Fn, uv, vec2, vec3, float, texture, mix, smoothstep, exp, length, uniform, max, mx_noise_float, mx_fractal_noise_float } from 'three/tsl';
import { $, createRenderer, createPost, createPointer, fullscreen, onResize, slider, startLoop } from './stage.js';
import { createInk } from './ink.js';
import { Brush } from './brush.js';

const IDLE = 14; // 가만두면 새 종이를 펴고 원을 그림

const renderer = await createRenderer({ webgpuOnly: true });
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
const inkMap = texture(new THREE.DataTexture(new Uint8Array(4), 1, 1));
const uAspect = uniform(1);
scene.add(fullscreen(Fn(() => {
  const st = uv();
  const p = vec2(st.x.mul(uAspect), st.y);
  // 한지: 성긴 섬유와 구름 같은 두께 차이, 비스듬한 빛
  const cloud = mx_fractal_noise_float(p.mul(3), 3).mul(0.018);
  const f1 = mx_noise_float(vec2(p.x.mul(30).add(p.y.mul(12)), p.y.mul(210)));
  const f2 = mx_noise_float(vec2(p.x.mul(190).add(9), p.y.mul(26).sub(p.x.mul(18))));
  const fiber = smoothstep(0.35, 0.8, max(f1, f2)).mul(0.026);
  const grain = mx_noise_float(p.mul(330)).mul(0.012);
  const shade = smoothstep(1.35, 0.1, length(st.sub(vec2(0.36, 0.7)))).mul(0.09).add(0.84);
  const paper = vec3(0.975, 0.962, 0.93).mul(float(1).add(cloud).add(fiber).add(grain).mul(shade));
  const e = 1.4 / 800;
  const c = inkMap.sample(st);
  const around = inkMap.sample(st.add(vec2(e, 0).div(vec2(uAspect, 1)))).y.add(inkMap.sample(st.sub(vec2(e, 0).div(vec2(uAspect, 1)))).y)
    .add(inkMap.sample(st.add(vec2(0, e))).y).add(inkMap.sample(st.sub(vec2(0, e))).y).mul(0.25);
  const line = max(c.y.sub(around), 0).mul(1.6); // 마르며 가장자리에 모인 먹
  const d = c.x.add(c.y).add(line);
  const wet = smoothstep(0.1, 0.8, c.z).mul(smoothstep(0.05, 0.5, d)); // 젖은 먹은 조금 더 짙음
  const pass = exp(vec3(4.7, 4.6, 4.4).mul(d.mul(wet.mul(0.2).add(1)))); // 먹을 지난 빛
  return mix(vec3(0.02, 0.02, 0.023), paper, pass.reciprocal());
})()));
const { pipeline } = createPost(renderer, scene, camera, { strength: 0, threshold: 2, edge: 0.72, grain: 0.03 });

let ink;
function build(aspect) {
  ink?.dispose();
  ink = createInk(THREE.MathUtils.clamp(aspect, 0.4, 2.4));
  ink.u.ink.value = strength;
  inkMap.value = ink.map;
  uAspect.value = ink.aspect;
  ink.clear(renderer);
  demo = null;
  rest = 0.6;
}
const brush = new Brush();
let strength = 1;
let demo = null; // 저절로 그리는 원
let rest = 0.6; // 그리기 전 숨 고르는 시간
let wipe = 0; // 새 종이로 바꾸는 중
let quiet = 0; // 마지막 획이 끝난 뒤 지난 시간
let drawn = false; // 사용자가 그린 것이 있는지
let timer;
onResize(renderer, (aspect) => {
  if (!ink) build(aspect);
  clearTimeout(timer);
  if (Math.abs(ink.aspect - aspect) > 0.01) timer = setTimeout(() => build(aspect), 200);
});
slider('width', (v) => { brush.size = v; });
slider('ink', (v) => { strength = v; ink.u.ink.value = v; });
$('clear').addEventListener('click', () => {
  wipe = 1;
  drawn = true; // 비운 종이는 그대로 두고 기다림
  demo = null;
  rest = Infinity;
});

const at = (p) => [(p.x + 1) / 2 * ink.W, (p.y + 1) / 2 * ink.H];
const pointer = createPointer({
  down: (p) => {
    demo = null;
    rest = Infinity;
    if (!drawn) wipe = Math.max(wipe, 1); // 첫 획을 그으면 원은 사라짐
    drawn = true;
    brush.pen = null;
    brush.begin(...at(p));
  },
  up: () => brush.end(),
});

/** 한 호흡에 긋는 원: 왼쪽 아래에서 시작해 거의 한 바퀴 */
function circle(t) {
  const k = t < 0.5 ? 2 * t * t : 1 - (1 - t) * (1 - t) * 1.55 - 0.1125 * (1 - (t - 0.5) * 2);
  const a = -2.25 - k * 5.75;
  const r = ink.H * (0.285 + 0.018 * Math.sin(a * 2 + 1) - k * 0.012);
  return [ink.W / 2 + Math.cos(a) * r * 1.05, ink.H / 2 + Math.sin(a) * r];
}

startLoop(renderer, pipeline, (dt) => {
  quiet = pointer.down || brush.busy || demo ? 0 : quiet + dt;
  if (pointer.down) brush.update(ink, renderer, ...at(pointer), dt, ink.H);
  else if (demo) {
    demo.t = Math.min(1, demo.t + dt / 2.3);
    if (demo.t >= 1 && !demo.done) {
      demo.done = true;
      brush.end();
    }
    brush.update(ink, renderer, ...circle(demo.t), dt, ink.H);
    if (demo.done && !brush.busy) demo = null;
  } else if (brush.busy) brush.update(ink, renderer, 0, 0, dt, ink.H);
  else if (rest < Infinity) {
    rest -= dt;
    if (rest <= 0) {
      rest = Infinity;
      demo = { t: 0 };
      brush.begin(...circle(0));
    }
  } else if (quiet > IDLE * (drawn ? 3 : 1) && wipe === 0) {
    wipe = 1;
    drawn = false;
    rest = 2.2;
    quiet = 0;
  }
  let fade = 0;
  if (wipe > 0) {
    // 사용자가 새로 긋는 획까지 지워지지 않도록 빠르게
    wipe = Math.max(0, wipe - dt / (pointer.down ? 0.12 : 1.1));
    fade = 1 - Math.exp(-dt * (pointer.down ? 40 : 5));
    if (wipe === 0 && !pointer.down) ink.clear(renderer);
  }
  ink.step(renderer, dt, fade);
}, pointer);
