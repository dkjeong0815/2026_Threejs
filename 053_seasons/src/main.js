// 사계 — 계절 s(0 봄 · 1 여름 · 2 가을 · 3 겨울 · 4 다시 봄) 하나로 모든 것이 정해져, 앞으로도 뒤로도 넘길 수 있습니다
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, vec2, vec3, vec4, float, uv, attribute, instancedBufferAttribute, positionGeometry, positionWorld, normalGeometry, screenUV, mix, smoothstep, sin, cos, fract, length, dot, max, hash, instanceIndex, step,
} from 'three/tsl';
import { $, createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { growTree } from './tree.js';

const YEAR = 56; // 한 해가 지나는 시간(초)
const LEAVES = 9000;
const FLAKES = 2200;
const random = mulberry(20);
const renderer = await createRenderer();
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 40);
const u = { s: uniform(0), time: uniform(0), wind: uniform(0.7), grow: uniform(0), snow: uniform(0), aspect: uniform(1), sky: uniform(new THREE.Color()), glow: uniform(new THREE.Color()) };
const backdrop = mix(u.glow, u.sky, smoothstep(0.05, 0.75, length(screenUV.sub(vec2(0.5, 0.44)).mul(vec2(u.aspect.mul(0.6), 1)))));
scene.backgroundNode = backdrop;

/** 높은 곳일수록 크게 흔들림 */
const sway = (p) => vec3(
  sin(u.time.mul(1.1).add(p.x.mul(1.3))).add(sin(u.time.mul(2.3).add(p.y.mul(2.6))).mul(0.45)).add(0.5),
  0,
  cos(u.time.mul(0.9).add(p.z.mul(1.7))).mul(0.6),
).mul(p.y.max(0).pow(1.6)).mul(0.0085).mul(u.wind);

// ---- 줄기와 가지 ----
const { geometry, twigs } = growTree(random);
const bark = new THREE.MeshBasicNodeMaterial();
bark.positionNode = Fn(() => {
  const birth = attribute('birth', 'vec2');
  const k = smoothstep(0, 1, u.grow.sub(birth.x).div(birth.y.max(0.02)));
  const p = mix(attribute('root', 'vec3'), positionGeometry, k);
  return p.add(sway(p));
})();
bark.colorNode = Fn(() => {
  const n = normalGeometry.normalize();
  const light = max(dot(n, vec3(-0.45, 0.62, 0.64)), 0);
  const wood = mix(vec3(0.018, 0.016, 0.016), vec3(0.11, 0.1, 0.095), light.mul(light));
  const white = smoothstep(0.05, 0.5, n.y).mul(u.snow);
  return mix(wood, vec3(0.86, 0.89, 0.93), white);
})();
const tree = new THREE.Mesh(geometry, bark);
tree.frustumCulled = false;
scene.add(tree);

// ---- 땅: 배경으로 녹아드는 원 ----
const ground = new THREE.Mesh(new THREE.CircleGeometry(7, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }));
ground.material.colorNode = Fn(() => {
  const r = length(positionWorld.xz);
  const shade = smoothstep(1.9, 0, length(positionWorld.xz.sub(vec2(0.35, -0.15)).mul(vec2(0.8, 1.25)))).mul(0.42);
  const soil = u.glow.mul(0.62);
  const white = vec3(0.86, 0.885, 0.92);
  return vec4(mix(soil, white, u.snow.mul(0.92)).mul(float(1).sub(shade)), smoothstep(4.6, 0.7, r).mul(0.85));
})();
ground.renderOrder = -1;
scene.add(ground);

// ---- 잎: 꽃 → 새잎 → 단풍 → 떨어져 땅에 쌓임. 모두 계절 s의 함수 ----
const spots = new Float32Array(LEAVES * 4);
const seeds = new Float32Array(LEAVES * 4);
for (let i = 0; i < LEAVES; i++) {
  const [p, t] = twigs[Math.floor(random() * twigs.length)];
  const j = () => (random() - 0.5) * 0.085;
  spots.set([p.x + j(), p.y + j(), p.z + j(), t], i * 4);
  seeds.set([random(), random(), random(), random()], i * 4);
}
const spot = instancedBufferAttribute(new THREE.InstancedBufferAttribute(spots, 4), 'vec4');
const seed = instancedBufferAttribute(new THREE.InstancedBufferAttribute(seeds, 4), 'vec4');
const fallAt = seed.x.mul(seed.x).mul(-0.62).add(2.9); // 떨어지기 시작하는 때. 가을 깊을수록 많이
const falling = u.s.sub(fallAt).div(seed.y.mul(0.1).add(0.13)).toVar();
const leaf = new THREE.SpriteNodeMaterial({ alphaTest: 0.5 });
leaf.positionNode = Fn(() => {
  const q = falling.clamp(0, 1).toVar();
  const home = spot.xyz.add(sway(spot.xyz));
  const drop = q.mul(q).mul(0.35).add(q.mul(0.65));
  const drift = vec3(sin(q.mul(11).add(seed.z.mul(6.3))).mul(0.16).add(u.wind.mul(q).mul(0.5)), 0, cos(q.mul(9).add(seed.w.mul(6.3))).mul(0.16).add(seed.z.sub(0.5).mul(q).mul(0.7)));
  return vec3(home.x, mix(home.y, seed.w.mul(0.012).add(0.006), drop), home.z).add(drift.mul(q));
})();
const bloomed = smoothstep(0, 1, u.s.sub(seed.y.mul(0.32).add(0.1)).div(0.22));
const melted = smoothstep(0, 1, u.s.sub(seed.z.mul(0.2).add(3.12)).div(0.16)).oneMinus(); // 눈에 덮여 사라짐
const grown = smoothstep(0.7, 1.25, u.s);
const landed = smoothstep(0.92, 1, falling);
leaf.scaleNode = vec2(1, mix(float(1), float(0.42), landed)).mul(mix(float(0.042), float(0.062), grown)).mul(seed.w.mul(0.55).add(0.7)).mul(bloomed).mul(melted).mul(step(spot.w, u.grow));
leaf.rotationNode = seed.z.mul(6.283).add(sin(u.time.mul(1.6).add(seed.w.mul(20))).mul(0.12).mul(u.wind)).add(falling.clamp(0, 1).mul(seed.x.sub(0.5)).mul(14));
leaf.colorNode = Fn(() => {
  const p = uv().sub(0.5).mul(2).toVar();
  const petal = smoothstep(1, 0.86, length(p.mul(vec2(1.05, 1.15))));
  const blade = smoothstep(1, 0.86, length(vec2(p.x, p.y.mul(1.9).div(p.x.mul(p.x).oneMinus().max(0.05).sqrt().mul(0.3).add(0.75)))));
  const tone = seed.y.mul(0.35).add(0.8);
  const blossom = mix(vec3(0.95, 0.84, 0.86), vec3(0.86, 0.58, 0.64), seed.x.mul(0.6));
  const fresh = mix(vec3(0.3, 0.42, 0.2), vec3(0.12, 0.2, 0.12), smoothstep(0.9, 1.6, u.s));
  const amber = mix(vec3(0.72, 0.36, 0.07), vec3(0.5, 0.12, 0.05), seed.w);
  // 잎마다 조금씩 다른 때에 물듦
  const turned = smoothstep(0, 1, u.s.sub(seed.z.mul(0.45).add(1.85)).div(0.4));
  const green = smoothstep(0, 1, u.s.sub(seed.w.mul(0.3).add(0.62)).div(0.22));
  const col = mix(mix(blossom, fresh, green), amber, turned).mul(tone);
  // 나무 위쪽과 바깥쪽 잎이 밝음
  const light = smoothstep(0.9, 2.7, spot.y).mul(0.5).add(length(spot.xz).mul(0.22)).add(0.42);
  return vec4(mix(col.mul(light), col.mul(0.6), landed), mix(petal, blade, green));
})();
const leaves = new THREE.Sprite(leaf);
leaves.count = LEAVES;
leaves.frustumCulled = false;
scene.add(leaves);

// ---- 눈 ----
const flake = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
const h = (n) => hash(instanceIndex.add(n));
const pace = h(1).mul(0.16).add(0.16);
const down = fract(h(5000).sub(u.time.mul(pace).mul(0.34)));
flake.positionNode = vec3(
  h(10000).sub(0.5).mul(9).add(sin(u.time.mul(0.7).add(h(15000).mul(6.3))).mul(0.12)).add(u.wind.mul(down.oneMinus()).mul(0.7)),
  down.mul(4.6),
  h(20000).sub(0.5).mul(5),
);
const snowing = uniform(0);
flake.scaleNode = h(25000).mul(0.022).add(0.012).mul(step(h(30000), snowing));
flake.colorNode = vec4(vec3(1), smoothstep(0.5, 0.15, length(uv().sub(0.5))).mul(smoothstep(0, 0.06, down)).mul(0.9));
const flakes = new THREE.Sprite(flake);
flakes.count = FLAKES;
flakes.frustumCulled = false;
scene.add(flakes);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0, threshold: 2, edge: 0.72, grain: 0.03 });

let far = 6;
onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  u.aspect.value = aspect;
  far = Math.max(8.1, 7.6 / aspect);
});

// 계절의 배경: 가장자리, 가운데
const SKY = [['#a9a5a6', '#efe9e8'], ['#8d9c96', '#e3eae2'], ['#a08a72', '#efdfc8'], ['#8a97a6', '#dfe6ec'], ['#a9a5a6', '#efe9e8']].map((pair) => pair.map((c) => new THREE.Color(c)));
const smooth = (x, a, b) => THREE.MathUtils.smoothstep(x, a, b);
let season = 0;
let target = 0;
let holding = false;
const pointer = createPointer({ wheel: (dy) => { target += dy * 0.0011; } });
slider('wind', (v) => { u.wind.value = v; });
$('season').addEventListener('input', () => {
  const v = Number($('season').value);
  target = season = Math.floor(season / 4) * 4 + Math.min(v, 3.999);
  pointer.idle = 0;
});
$('season').addEventListener('pointerdown', () => { holding = true; });
addEventListener('pointerup', () => { holding = false; });

startLoop(renderer, pipeline, (dt) => {
  u.time.value += dt;
  u.grow.value = Math.min(1.2, u.grow.value + dt / 6.5); // 처음 한 번, 씨앗에서 나무로
  if (pointer.idle > 3 && !holding && u.grow.value > 0.8) target += (dt * 4) / YEAR;
  season += (target - season) * (1 - Math.exp(-dt * 3.5));
  const s = ((season % 4) + 4) % 4;
  u.s.value = s;
  if (!holding) $('season').value = s;
  u.snow.value = smooth(s, 3.05, 3.5) * (1 - smooth(s, 3.72, 3.98));
  snowing.value = smooth(s, 2.92, 3.2) * (1 - smooth(s, 3.55, 3.82));
  // 계절의 색은 그 계절 한가운데(0.45 지점)에서 가장 또렷함
  const c = (s + 3.55) % 4;
  const i = Math.floor(c);
  const k = smooth(c - i, 0.15, 0.85);
  u.sky.value.copy(SKY[i][0]).lerp(SKY[i + 1][0], k);
  u.glow.value.copy(SKY[i][1]).lerp(SKY[i + 1][1], k);
  const yaw = Math.sin(u.time.value * 0.07) * 0.35;
  camera.position.set(Math.sin(yaw) * far, 1.8, Math.cos(yaw) * far);
  camera.lookAt(0, 1.66, 0);
}, pointer);
window.__season = (v) => { target = season = v; u.grow.value = 1.2; pointer.idle = 0; };

/** 씨앗이 같으면 늘 같은 나무가 되는 난수 */
function mulberry(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
