// 민들레 — 홀씨마다 자루와 갓털이 있고, 바람을 받으면 떨어져 나가 갓털을 위로 한 채 떠갑니다
import * as THREE from 'three/webgpu';
import { Fn, vec2, vec3, vec4, cross, mix, exp, smoothstep, length, screenUV, attribute, positionGeometry, normalGeometry, instancedDynamicBufferAttribute, uniform } from 'three/tsl';
import { $, createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { openMic } from './mic.js';

const SEEDS = 210;
const STALK = 0.6;
const CORE = 0.075;
const renderer = await createRenderer();
const scene = new THREE.Scene();
const uAspect = uniform(1);
const sunAt = vec2(0.6, 0.36);
scene.backgroundNode = Fn(() => {
  const p = screenUV.sub(sunAt).mul(vec2(uAspect, 1));
  const d = length(p);
  const base = mix(vec3(0.05, 0.054, 0.062), vec3(0.006, 0.0065, 0.009), smoothstep(0, 1.1, d));
  return base.add(vec3(0.95, 0.88, 0.76).mul(exp(d.mul(d).mul(-9))).mul(0.17)).add(vec3(1, 0.93, 0.82).mul(exp(d.mul(-7))).mul(0.12));
})();
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 40);
const head = new THREE.Vector3();

// ---- 홀씨 하나의 모양 (+Y가 갓털 쪽) ----
const line = [];
const glow = [];
const seg = (a, b, ga, gb) => { line.push(...a, ...b); glow.push(ga, gb); };
seg([0, 0.03, 0], [0, STALK, 0], 0.35, 0.75);
const HAIRS = 30;
for (let i = 0; i < HAIRS; i++) {
  const a = (i / HAIRS) * Math.PI * 2 + Math.sin(i * 7.3) * 0.08;
  const r = 0.205 * (0.86 + Math.abs(Math.sin(i * 12.7)) * 0.2);
  const lift = 0.06 + Math.sin(i * 5.1) * 0.022;
  const at = (k) => [Math.cos(a) * r * k, STALK + lift * k ** 1.7 + 0.012 * k, Math.sin(a) * r * k];
  seg(at(0), at(0.5), 0.9, 0.8);
  seg(at(0.5), at(1), 0.8, 0.5);
}
const place = new THREE.InstancedBufferAttribute(new Float32Array(SEEDS * 4), 4); // 위치, 크기
const turn = new THREE.InstancedBufferAttribute(new Float32Array(SEEDS * 4), 4); // 회전
const aPlace = instancedDynamicBufferAttribute(place, 'vec4');
const aTurn = instancedDynamicBufferAttribute(turn, 'vec4');
const spin = (v) => v.add(cross(aTurn.xyz, cross(aTurn.xyz, v).add(v.mul(aTurn.w))).mul(2));

const hairGeometry = new THREE.BufferGeometry();
hairGeometry.setAttribute('position', new THREE.Float32BufferAttribute(line, 3));
hairGeometry.setAttribute('glow', new THREE.Float32BufferAttribute(glow, 1));
const hairMaterial = new THREE.LineBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
hairMaterial.positionNode = spin(positionGeometry.mul(aPlace.w)).add(aPlace.xyz);
hairMaterial.colorNode = Fn(() => {
  // 역광: 빛이 있는 쪽 홀씨일수록 환하게 비침
  const d = length(screenUV.sub(sunAt).mul(vec2(uAspect, 1)));
  const back = exp(d.mul(-2.6)).mul(1.1).add(0.2);
  return vec4(mix(vec3(0.8, 0.87, 1), vec3(1, 0.93, 0.82), back.clamp(0, 1)).mul(attribute('glow', 'float')).mul(back).mul(0.19), 1);
})();
const hairs = new THREE.LineSegments(hairGeometry, hairMaterial);
hairs.count = SEEDS;
hairs.frustumCulled = false;

const grain = new THREE.SphereGeometry(1, 6, 8).scale(0.0105, 0.05, 0.0105);
const grainMaterial = new THREE.MeshBasicNodeMaterial();
grainMaterial.positionNode = spin(positionGeometry.mul(aPlace.w)).add(aPlace.xyz);
grainMaterial.colorNode = mix(vec3(0.02, 0.016, 0.013), vec3(0.24, 0.17, 0.11), smoothstep(-0.2, 1, spin(normalGeometry).x));
const grains = new THREE.Mesh(grain, grainMaterial);
grains.count = SEEDS;
grains.frustumCulled = false;

// ---- 꽃대와 꽃받침 ----
const uSway = uniform(new THREE.Vector2());
const stemMaterial = new THREE.MeshBasicNodeMaterial();
const bend = smoothstep(-2.6, 0, positionGeometry.y);
stemMaterial.positionNode = positionGeometry.add(vec3(uSway.x, 0, uSway.y).mul(bend.mul(bend)));
stemMaterial.colorNode = mix(vec3(0.006, 0.0065, 0.007), vec3(0.34, 0.31, 0.26), smoothstep(0.35, 1, normalGeometry.x)).mul(smoothstep(-2.4, 0.2, positionGeometry.y).mul(0.8).add(0.2));
const curve = new THREE.CatmullRomCurve3([[-0.34, -2.8, 0], [-0.2, -1.8, 0], [-0.05, -0.8, 0], [0, 0, 0]].map((p) => new THREE.Vector3(...p)));
const stem = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.021, 10), stemMaterial);
const core = new THREE.Mesh(new THREE.SphereGeometry(CORE, 24, 16), stemMaterial);
stem.frustumCulled = core.frustumCulled = false;
scene.add(stem, core, grains, hairs);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.26, radius: 0.75, threshold: 0.5, edge: 0.5, grain: 0.05 });

let halfW = 2;
let halfH = 1;
onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  uAspect.value = aspect;
  const far = Math.max(4.6, 3.4 / aspect);
  camera.position.set(0.12, -0.12, far);
  camera.lookAt(0.12, -0.12, 0);
  halfH = Math.tan(THREE.MathUtils.degToRad(15)) * far;
  halfW = halfH * aspect;
});

// ---- 홀씨의 상태 ----
const UP = new THREE.Vector3(0, 1, 0);
const seeds = [];
for (let i = 0; i < SEEDS; i++) {
  const y = 1 - ((i + 0.5) / SEEDS) * 1.86; // 아래쪽 꽃대 자리는 비움
  const r = Math.sqrt(1 - y * y);
  const a = i * 2.39996;
  const dir = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
  seeds.push({
    dir, home: new THREE.Quaternion().setFromUnitVectors(UP, dir).multiply(new THREE.Quaternion().setFromAxisAngle(UP, i * 1.3)),
    p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), free: false, size: 1, age: 0, phase: Math.random() * 6.28,
  });
}
const kick = new THREE.Vector3();
function release(s, x, y, z = 0) {
  if (s.free || s.size < 0.9) return;
  s.free = true;
  s.age = 0;
  s.v.copy(s.dir).multiplyScalar(0.25).add(kick.set(x, y, z));
}
const locate = (p) => [p.x * halfW + 0.12, p.y * halfH - 0.12];
const pointer = createPointer({
  move: (p, { dx, dy }) => {
    const [x, y] = locate(p);
    const vx = dx * halfW * 18;
    const vy = dy * halfH * 18;
    const fast = Math.hypot(vx, vy);
    if (fast < 0.8) return;
    sway.v.x += vx * 0.02 * Math.exp(-((x - head.x) ** 2 + (y - head.y) ** 2) * 2);
    for (const s of seeds) {
      const tx = s.p.x + (s.free ? 0 : s.dir.x * STALK);
      const ty = s.p.y + (s.free ? 0 : s.dir.y * STALK);
      const near = Math.exp(-((tx - x) ** 2 + (ty - y) ** 2) * 14);
      if (s.free) s.v.addScaledVector(kick.set(vx, vy, 0), near * 0.12);
      else if (Math.random() < near * Math.min(0.5, fast * 0.06)) release(s, Math.min(2, Math.max(-2, vx * 0.3)), Math.min(1.2, vy * 0.3) + 0.2);
    }
  },
  up: (p) => { if (p.moved < 0.02) puff(...locate(p), 1); },
});
/** (x, y)에서 꽃을 향해 부는 입김 */
function puff(x, y, power) {
  const bx = head.x - x;
  const by = head.y - y;
  const far = Math.hypot(bx, by) || 1;
  const [ux, uy] = far < 0.25 ? [0.9, 0.3] : [bx / far, by / far];
  sway.v.x += ux * power * 0.9;
  for (const s of seeds) {
    if (Math.random() < power * (0.3 + 0.25 * Math.max(0, -(s.dir.x * ux + s.dir.y * uy)))) {
      const k = power * (0.9 + Math.random() * 1.3);
      release(s, ux * k, uy * k + 0.25, (Math.random() - 0.5) * 0.9);
    }
  }
}
let breeze = 0.2;
slider('wind', (v) => { breeze = v; });
let mic = null;
$('mic').addEventListener('click', async () => {
  if (mic) {
    mic.close();
    mic = null;
  } else {
    try {
      mic = await openMic();
    } catch {
      $('mic').textContent = '마이크를 쓸 수 없음';
      return;
    }
  }
  $('mic').textContent = mic ? '마이크 끄기' : '마이크 켜기';
});

const sway = { x: 0, v: new THREE.Vector2() };
let time = 0;
let due = 2.5;
const want = new THREE.Quaternion();
const lean = new THREE.Vector3();
const tilt = new THREE.Quaternion();
startLoop(renderer, pipeline, (dt) => {
  time += dt;
  const gust = 0.5 + 0.5 * Math.sin(time * 0.41) * Math.sin(time * 0.17 + 1);
  const wind = 0.1 + breeze * (0.5 + gust);
  const breath = mic?.read() ?? 0;
  if (breath > 0.12 && Math.random() < breath * dt * 22) puff(-1.6, 0, breath * 0.35);
  due -= dt * (0.12 + breeze * (1.6 + gust * 2.2));
  if (due < 0) {
    due = 0.4 + Math.random() * 1.1;
    const ready = seeds.filter((s) => !s.free && s.size > 0.9 && s.dir.x > -0.2);
    if (ready.length) release(ready[Math.floor(Math.random() * ready.length)], wind * 0.7, 0.18);
  }
  // 꽃대: 바람에 밀렸다 돌아오는 용수철
  sway.v.x += ((wind * 0.16 + breath * 0.3 - sway.x) * 9 - sway.v.x * 1.7) * dt;
  sway.x = THREE.MathUtils.clamp(sway.x + sway.v.x * dt, -0.5, 0.5);
  head.set(sway.x, -Math.abs(sway.x) * 0.12, 0);
  uSway.value.set(sway.x, 0);
  tilt.setFromAxisAngle(lean.set(0, 0, 1), -sway.x * 0.5);

  seeds.forEach((s, i) => {
    if (s.free) {
      s.age += dt;
      const flow = wind * 1.15 + Math.sin(time * 0.9 + s.phase + s.p.y * 2) * 0.12;
      s.v.x += (flow - s.v.x) * 1.5 * dt;
      s.v.y += (0.07 + Math.sin(time * 0.7 + s.phase * 2 + s.p.x * 1.7) * 0.17 - s.v.y) * 1.5 * dt;
      s.v.z += (Math.cos(time * 0.6 + s.phase) * 0.14 - s.v.z) * 1.5 * dt;
      s.p.addScaledVector(s.v, dt);
      // 갓털이 위로 오도록 서서히 일어서며 흔들림
      lean.set(s.v.x * 0.45 + Math.sin(time * 1.7 + s.phase) * 0.22, 1, s.v.z * 0.45 + Math.cos(time * 1.3 + s.phase) * 0.22).normalize();
      want.setFromUnitVectors(UP, lean);
      s.q.slerp(want, 1 - Math.exp(-dt * 1.3));
      if (Math.abs(s.p.x) > halfW + 1 || Math.abs(s.p.y) > halfH + 1.2 || s.age > 26) {
        s.free = false;
        s.size = -0.35 - Math.random() * 0.5; // 잠시 비었다가 새로 돋음
      }
    } else {
      s.size = Math.min(1, s.size + dt * 0.13);
      s.q.copy(tilt).multiply(s.home);
      s.p.copy(s.dir).applyQuaternion(tilt).multiplyScalar(CORE).add(head);
    }
    const g = Math.max(0, s.size);
    place.array.set([s.p.x, s.p.y, s.p.z, g * g * (3 - 2 * g)], i * 4);
    turn.array.set([s.q.x, s.q.y, s.q.z, s.q.w], i * 4);
  });
  place.needsUpdate = turn.needsUpdate = true;
}, pointer);
window.__puff = () => puff(-1.2, -0.2, 0.75);
