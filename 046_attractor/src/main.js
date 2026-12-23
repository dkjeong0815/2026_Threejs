// 끌개 — 점마다 같은 미분방정식을 따라 움직일 뿐인데, 모두 하나의 모양 위를 끝없이 돕니다
import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, uniform, instancedArray, instanceIndex, vec2, vec3, vec4, float, sin, hash, length, exp, mix, select, smoothstep, uv, screenUV,
} from 'three/tsl';
import { createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';

const COUNT = 260000;
const HOLD = 22;
// 가운데, 크기, 흐르는 속도, 색
const KINDS = [
  { center: [0, 0, 0.72], scale: 1.12, rate: 0.85, tint: '#cfe0ff' }, // 아이자와
  { center: [0, 0, 25], scale: 0.058, rate: 0.36, tint: '#ffe2c2' }, // 로렌츠
  { center: [0, 0, 0], scale: 0.4, rate: 3.2, tint: '#e6e6ea' }, // 토머스
  { center: [-2.6, -2.6, -2.6], scale: 0.15, rate: 0.62, tint: '#d5f0e6' }, // 할보르센
];

const renderer = await createRenderer({ antialias: false });
const scene = new THREE.Scene();
scene.backgroundNode = mix(vec3(0.009, 0.01, 0.014), vec3(0.001, 0.001, 0.0015), smoothstep(0, 0.7, length(screenUV.sub(0.5))));
const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 50);

const place = instancedArray(COUNT, 'vec4'); // 화면 크기로 맞춘 위치, 빠르기
const u = {
  kind: uniform(0), center: uniform(new THREE.Vector3()), scale: uniform(1), dt: uniform(0), seed: uniform(0), tint: uniform(new THREE.Color()),
};
const random3 = (n) => vec3(hash(instanceIndex.add(n)), hash(instanceIndex.add(n + 70001)), hash(instanceIndex.add(n + 140002))).sub(0.5);

const flow = Fn(([p, kind]) => {
  const { x, y, z } = p;
  const aizawa = vec3(
    z.sub(0.7).mul(x).sub(y.mul(3.5)),
    x.mul(3.5).add(z.sub(0.7).mul(y)),
    float(0.6).add(z.mul(0.95)).sub(z.mul(z).mul(z).div(3)).sub(x.mul(x).add(y.mul(y)).mul(z.mul(0.25).add(1))).add(z.mul(x).mul(x).mul(x).mul(0.1)),
  );
  const lorenz = vec3(y.sub(x).mul(10), x.mul(float(28).sub(z)).sub(y), x.mul(y).sub(z.mul(8 / 3)));
  const thomas = vec3(sin(y).sub(x.mul(0.19)), sin(z).sub(y.mul(0.19)), sin(x).sub(z.mul(0.19)));
  const halvorsen = vec3(
    x.mul(-1.89).sub(y.mul(4)).sub(z.mul(4)).sub(y.mul(y)),
    y.mul(-1.89).sub(z.mul(4)).sub(x.mul(4)).sub(z.mul(z)),
    z.mul(-1.89).sub(x.mul(4)).sub(y.mul(4)).sub(x.mul(x)),
  );
  return select(kind.lessThan(0.5), aizawa, select(kind.lessThan(1.5), lorenz, select(kind.lessThan(2.5), thomas, halvorsen)));
});

const init = Fn(() => { place.element(instanceIndex).assign(vec4(random3(1).mul(0.7), 0)); })().compute(COUNT);
const update = Fn(() => {
  const me = place.element(instanceIndex);
  const p = me.xyz.div(u.scale).add(u.center).toVar();
  const v = vec3(0).toVar();
  Loop(3, () => {
    v.assign(flow(p, u.kind));
    p.addAssign(v.mul(u.dt.div(3)));
  });
  const q = p.sub(u.center).mul(u.scale).toVar();
  // 튕겨 나간 점과 드물게 고른 점은 가운데에서 다시 시작
  If(length(q).lessThan(2.2).not().or(hash(instanceIndex.add(u.seed)).lessThan(0.0006)), () => { q.assign(random3(5).mul(0.5)); });
  me.assign(vec4(q, mix(me.w, length(v).mul(u.scale), 0.2)));
})().compute(COUNT);

const material = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending });
const dot = place.toAttribute();
material.positionNode = dot.xzy;
material.scaleNode = hash(instanceIndex.add(9)).pow(6).mul(0.012).add(0.0062);
const heat = uniform(1);
material.colorNode = Fn(() => {
  const d = length(uv().sub(0.5)).mul(2);
  const fast = smoothstep(0.1, 1, dot.w.mul(heat));
  const tone = mix(u.tint.mul(vec3(0.24, 0.3, 0.42)), u.tint, fast);
  return vec4(tone.mul(exp(d.mul(d).mul(-3.5))).mul(smoothstep(1, 0.75, d)).mul(0.16), 1);
})();
const points = new THREE.Sprite(material);
points.count = COUNT;
points.frustumCulled = false;
scene.add(points);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.3, radius: 0.7, threshold: 0.55, edge: 0.5, grain: 0.04 });

let kind = -1;
let held = 0;
const tint = new THREE.Color();
function show(k) {
  kind = k % KINDS.length;
  held = 0;
  const s = KINDS[kind];
  u.kind.value = kind;
  u.center.value.set(...s.center);
  u.scale.value = s.scale;
  heat.value = 1 / (s.rate * [3.2, 9, 1.4, 7][kind] * 0.2 + 1);
  tint.set(s.tint);
}
show(0);
u.tint.value.copy(tint);
renderer.compute(init);
slider('count', (v) => { points.count = Math.round(COUNT * v); });
let speed = 1;
slider('speed', (v) => { speed = v; });

let far = 4;
onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  far = Math.max(5.3, 6 / aspect);
});
let yaw = 0.4;
let pitch = 0.25;
let push = 0;
const pointer = createPointer({
  move: (p, { dx, dy }) => {
    if (!p.down) return;
    push = -dx * 1.8;
    yaw += push;
    pitch = THREE.MathUtils.clamp(pitch - dy * 1.2, -1.4, 1.4);
  },
  up: (p) => { if (p.moved < 0.02) show(kind + 1); },
});

startLoop(renderer, pipeline, (dt) => {
  held += dt;
  if (held > HOLD && pointer.idle > 6) show(kind + 1);
  u.dt.value = dt * KINDS[kind].rate * speed;
  u.seed.value = Math.floor(Math.random() * 1e6);
  u.tint.value.lerp(tint, 1 - Math.exp(-dt * 2));
  renderer.compute(update);
  if (!pointer.down) {
    yaw += push + dt * 0.08;
    push *= Math.exp(-dt * 4);
  }
  camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(far);
  camera.lookAt(0, 0, 0);
}, pointer);
window.__kind = show;
