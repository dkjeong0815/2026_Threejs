import * as THREE from 'three/webgpu';
import { Fn, uniform, uv, vec2, vec3, float, texture, mix, smoothstep, exp, length, mx_noise_float } from 'three/tsl';
import { $, createRenderer, createPost, createPointer, fullscreen, onResize, slider, startLoop } from './stage.js';
import { createNetwork, FOODS } from './network.js';

const renderer = await createRenderer({ webgpuOnly: true, antialias: false });
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
const trail = texture(new THREE.DataTexture(new Uint8Array(4), 1, 1));
const cell = uniform(new THREE.Vector2(1 / 1200, 1 / 760));
const uAspect = uniform(1);

scene.add(fullscreen(Fn(() => {
  const st = uv();
  const at = (x, y) => trail.sample(st.add(cell.mul(vec2(x, y)))).r;
  const c = at(0, 0).toVar();
  const wide = at(4, 0).add(at(-4, 0)).add(at(0, 4)).add(at(0, -4)).add(at(8, 8)).add(at(-8, 8)).add(at(8, -8)).add(at(-8, -8)).div(8);
  const slope = vec2(at(1, 0).sub(at(-1, 0)), at(0, 1).sub(at(0, -1)));
  const p = st.sub(0.5).mul(vec2(uAspect, 1));
  const soil = mix(vec3(0.02, 0.019, 0.018), vec3(0.004, 0.004, 0.0045), smoothstep(0, 0.9, length(p))).mul(mx_noise_float(p.mul(60)).mul(0.25).add(mx_noise_float(p.mul(9)).mul(0.3)).add(1));
  const thread = float(1).sub(exp(c.mul(-0.8)));
  const lit = slope.x.mul(-0.5).add(slope.y.mul(0.7)).mul(0.12).clamp(-0.25, 0.35);
  const col = soil.add(vec3(0.93, 0.915, 0.88).mul(thread.mul(thread).mul(lit.add(0.92)))).add(vec3(0.5, 0.52, 0.56).mul(float(1).sub(exp(wide.mul(-0.4)))).mul(0.1));
  return col;
})()));
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.24, radius: 0.6, threshold: 0.72, edge: 0.5, grain: 0.05 });

let net;
let branch = 0.4;
let next = 0;
const life = new Float32Array(FOODS);
function feed(x, y, seconds) {
  net.foods[next].set(x, y, 0, 1);
  life[next] = seconds;
  next = (next + 1) % FOODS;
}
function begin() {
  for (const f of net.foods) f.z = 0;
  life.fill(0);
  net.u.start.value.set(net.W * (0.42 + Math.random() * 0.16), net.H * (0.42 + Math.random() * 0.16));
  net.start(renderer);
  // 첫 먹이 몇 곳: 길이 이곳들을 이음
  for (let k = 0; k < 6; k++) {
    const a = ((k + Math.random() * 0.6) / 6) * Math.PI * 2;
    feed(net.W * (0.5 + Math.cos(a) * (0.26 + Math.random() * 0.14)), net.H * (0.5 + Math.sin(a) * (0.26 + Math.random() * 0.14)), 60);
  }
}
function tune() {
  // 멀리 맡을수록 그물이 성기고, 가까이 맡을수록 잔가지가 많음
  net.u.reach.value = 20 - branch * 14;
  net.u.angle.value = 0.32 + branch * 0.4;
}
function build(aspect) {
  net?.dispose();
  net = createNetwork(THREE.MathUtils.clamp(aspect, 0.4, 2.4));
  trail.value = net.map;
  cell.value.set(1 / net.W, 1 / net.H);
  uAspect.value = aspect;
  tune();
  begin();
}
let timer;
onResize(renderer, (aspect) => {
  if (!net) build(aspect);
  clearTimeout(timer);
  if (Math.abs(net.aspect - aspect) > 0.01) timer = setTimeout(() => build(aspect), 200);
});
let speed = 1;
slider('speed', (v) => { speed = v; });
slider('branch', (v) => { branch = v; tune(); });
$('reset').addEventListener('click', begin);
const pointer = createPointer({
  down: (p) => feed(((p.x + 1) / 2) * net.W, ((p.y + 1) / 2) * net.H, 30),
});

let owed = 0;
let quiet = 0;
startLoop(renderer, pipeline, (dt) => {
  quiet += dt;
  // 가끔 새 먹이가 떨어져 길이 계속 바뀜
  if (quiet > 9 && pointer.idle > 9) {
    quiet = 0;
    feed(net.W * (0.1 + Math.random() * 0.8), net.H * (0.12 + Math.random() * 0.76), 26);
  }
  for (let k = 0; k < FOODS; k++) {
    life[k] -= dt;
    net.foods[k].z += ((life[k] > 0 ? 1 : 0) - net.foods[k].z) * (1 - Math.exp(-dt * 1.5));
  }
  owed = Math.min(owed + dt * 60 * speed, 2);
  const n = Math.floor(owed);
  owed -= n;
  net.run(renderer, n);
  net.bake(renderer);
}, pointer);
