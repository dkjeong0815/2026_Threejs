// 마지막 잎 — 열두 잎이 달마다 하나씩 지고, 12월의 잎 하나만 끝까지 남습니다
import * as THREE from 'three/webgpu';
import { Fn, uniform, vec2, vec3, vec4, float, uv, attribute, positionGeometry, normalGeometry, normalWorld, instancedBufferAttribute, mix, smoothstep, sin, cos, abs, exp, length, dot, max, frontFacing } from 'three/tsl';
import { $, createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { createStudio, createSnow, createTimeline, fitDistance, aim, loadFont, mulberry, smooth, V } from './kit.js';
import { growTree } from './tree.js';

const random = mulberry(20);
const renderer = await createRenderer();
await loadFont();
const { scene, camera, u } = createStudio({ sky: '#8d8a86', glow: '#ece6de' });
Object.assign(u, { wind: uniform(0.7), grow: uniform(0), lamp: uniform(0) });

const sway = (p) => vec3(
  sin(u.time.mul(1.1).add(p.x.mul(1.3))).add(sin(u.time.mul(2.3).add(p.y.mul(2.6))).mul(0.45)).add(0.5), 0, cos(u.time.mul(0.9).add(p.z.mul(1.7))).mul(0.6),
).mul(p.y.max(0).pow(1.6)).mul(0.0085).mul(u.wind);
/** 셰이더의 sway와 같은 식: 잎이 가지에서 떨어지지 않도록 */
const swayAt = (p, t, wind) => {
  const k = Math.max(0, p.y) ** 1.6 * 0.0085 * wind;
  return V((Math.sin(t * 1.1 + p.x * 1.3) + Math.sin(t * 2.3 + p.y * 2.6) * 0.45 + 0.5) * k, 0, Math.cos(t * 0.9 + p.z * 1.7) * 0.6 * k);
};

const { geometry, twigs } = growTree(random);
const bark = new THREE.MeshBasicNodeMaterial();
bark.positionNode = Fn(() => {
  const birth = attribute('birth', 'vec2');
  const p = mix(attribute('root', 'vec3'), positionGeometry, smoothstep(0, 1, u.grow.sub(birth.x).div(birth.y.max(0.02))));
  return p.add(sway(p));
})();
bark.colorNode = Fn(() => {
  const n = normalGeometry.normalize();
  const light = max(dot(n, vec3(-0.45, 0.62, 0.64)), 0);
  const wood = mix(vec3(0.016, 0.014, 0.014), vec3(0.1, 0.09, 0.085), light.mul(light));
  return mix(wood, vec3(0.8, 0.83, 0.88), smoothstep(0.1, 0.6, n.y).mul(u.snow)).add(u.glow.mul(max(n.x, 0).pow(2)).mul(0.06));
})();
const tree = new THREE.Mesh(geometry, bark);
tree.frustumCulled = false;
scene.add(tree);

// ---- 열두 자리: 서로 멀리 떨어진 바깥 가지 끝 ----
const outer = twigs.map(([p]) => p).filter((p) => p.y > 1.45 && Math.hypot(p.x, p.z) > 0.35 && Math.abs(p.z) < 0.85);
const last = outer.reduce((a, b) => (Math.hypot(b.x - 1.25, b.y - 1.95, b.z - 0.3) < Math.hypot(a.x - 1.25, a.y - 1.95, a.z - 0.3) ? b : a));
const places = [last];
const flat = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z - b.z) * 0.25);
while (places.length < 12) places.push(outer.reduce((best, p) => (Math.min(...places.map((q) => flat(p, q))) > Math.min(...places.map((q) => flat(best, q))) ? p : best)));
const order = [...places.slice(1).sort((a, b) => b.y - a.y + (random() - 0.5) * 0.9), last];

// ---- 잎: 끝이 뾰족하고 가운데가 접힌 넓은 잎 ----
const blade = new THREE.PlaneGeometry(1, 1, 8, 12).translate(0, -0.5, 0);
const bp = blade.attributes.position;
for (let i = 0; i < bp.count; i++) {
  const k = -bp.getY(i); // 0 꼭지 · 1 끝
  const w = k < 0.12 ? 0.012 : 0.37 * Math.sin(Math.PI * ((k - 0.12) / 0.88) ** 0.72) ** 0.85 + 0.002;
  const x = bp.getX(i) * 2 * w;
  bp.setXYZ(i, x, -k, Math.abs(x) * 0.42 - k * k * 0.2 + Math.sin(k * 14) * Math.abs(x) * 0.06);
}
blade.computeVertexNormals();
const seeds = instancedBufferAttribute(new THREE.InstancedBufferAttribute(Float32Array.from({ length: 24 }, (_, i) => (i % 2 ? random() : Number(i === 22))), 2), 'vec2');
const tone = uniform(new THREE.Color());
const lastTone = uniform(new THREE.Color());
const skin = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
skin.colorNode = Fn(() => {
  const x = uv().x.sub(0.5).mul(2);
  const k = uv().y.oneMinus();
  const mid = smoothstep(0.07, 0.02, abs(x));
  const ribs = smoothstep(0.12, 0.03, abs(sin(k.mul(20).sub(abs(x).mul(6))))).mul(smoothstep(0.1, 0.3, k));
  const n = normalWorld.mul(mix(float(-1), float(1), float(frontFacing)));
  const light = dot(n, vec3(-0.4, 0.6, 0.69)).mul(0.35).add(0.75);
  const base = mix(tone, lastTone, seeds.x).mul(seeds.y.mul(0.35).add(0.82));
  return base.mul(light).mul(mid.max(ribs.mul(0.5)).mul(0.4).add(1)).add(vec3(0.9, 0.24, 0.07).mul(seeds.x).mul(u.lamp).mul(mid.mul(0.5).add(0.55)));
})();
const leaves = new THREE.InstancedMesh(blade, skin, 12);
leaves.frustumCulled = false;
scene.add(leaves);
const halo = new THREE.Sprite(new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
halo.material.colorNode = vec4(vec3(1, 0.38, 0.13).mul(exp(length(uv().sub(0.5)).mul(-9)).mul(smoothstep(0.5, 0.15, length(uv().sub(0.5))))).mul(u.lamp).mul(0.42), 1);
halo.scale.setScalar(2.3);
scene.add(halo);

const snow = createSnow(u, { count: 2000 });
scene.add(snow.mesh);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.25, radius: 0.6, threshold: 1, edge: 0.7, grain: 0.03 });
let far = 8;
onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  u.aspect.value = aspect;
  far = fitDistance(camera, 4, 4.3);
});
let time;
const pointer = createPointer({ wheel: (dy) => time.scroll(dy) });
time = createTimeline({ max: 12, seconds: 48, rest: 12, pointer });
slider('wind', (v) => { u.wind.value = v; });

// 한 해를 하루처럼: 아침 → 한낮 → 노을 → 밤 [달, 가장자리, 가운데]
const SKY = [[0, '#8f8d8a', '#ece8e2'], [4, '#8f9a92', '#eef0e6'], [7.5, '#a47d58', '#f3dcb8'], [9.6, '#6b3428', '#ee9a5e'], [11, '#2c1a22', '#a4523c'], [12, '#0d0f16', '#3b3d4a']].map(([m, a, b]) => [m, new THREE.Color(a), new THREE.Color(b)]);
// 잎의 색 [달, 색]
const TONE = [[0, '#a9b77f'], [3, '#5f8a4c'], [6, '#3d6b3f'], [8, '#c98a2f'], [10, '#b3481f'], [12, '#7d2a18']].map(([m, a]) => [m, new THREE.Color(a)]);
const pick = (stops, m, ...outs) => {
  let i = 0;
  while (i < stops.length - 2 && m > stops[i + 1][0]) i++;
  const k = smooth(m, stops[i][0], stops[i + 1][0]);
  outs.forEach((o, n) => o.copy(stops[i][n + 1]).lerp(stops[i + 1][n + 1], k));
};
const e = new THREE.Euler();
const q = new THREE.Quaternion();
const mat = new THREE.Matrix4();
const caption = $('caption');
let said = '';

startLoop(renderer, pipeline, (dt) => {
  u.time.value += dt;
  const t = u.time.value;
  u.grow.value = Math.min(1.2, u.grow.value + dt / 4);
  if (u.grow.value < 1) pointer.idle = Math.min(pointer.idle, 1); // 나무가 다 자란 뒤에 한 해가 시작됨
  const m = time.step(dt);
  pick(SKY, m, u.sky.value, u.glow.value);
  pick(TONE, m, tone.value);
  lastTone.value.copy(tone.value).lerp(new THREE.Color('#c22d16'), smooth(m, 9, 11));
  u.lamp.value = smooth(m, 10.8, 12) * (0.8 + Math.sin(t * 1.3) * 0.08);
  u.snow.value = smooth(m, 11, 12) * 0.9;
  snow.amount.value = smooth(m, 10.9, 11.8) * 0.6;
  order.forEach((p, i) => {
    const wind = u.wind.value;
    const fall = i === 11 ? 0 : THREE.MathUtils.clamp((m - i - 0.62) / 1.05, 0, 1);
    const at = p.clone().add(swayAt(p, t, wind));
    const flutter = Math.sin(t * 1.7 + i * 2.1) * 0.16 * wind;
    e.set(0.15 + Math.sin(t * 1.2 + i) * 0.08 * wind, i * 1.9 % 1.4 - 0.7, flutter + (p.x > 0 ? 0.25 : -0.25));
    if (fall > 0) {
      const swing = Math.sin(fall * 15 + i) * (1 - fall) * Math.min(1, fall * 6);
      at.x += swing * 0.3 + fall * 0.35 * wind + (i % 3 - 1) * 0.2 * fall;
      at.z += Math.cos(fall * 11 + i) * 0.2 * Math.min(1, fall * 5) + fall * (0.25 + (i % 4) * 0.12);
      at.y += (0.03 - p.y) * (fall * 0.6 + fall * fall * 0.4);
      const rest = smooth(fall, 0.86, 1);
      e.x = THREE.MathUtils.lerp(e.x + swing * 1.2, -Math.PI / 2 + 0.06, rest);
      e.y = THREE.MathUtils.lerp(e.y + fall * 5, 0, rest);
      e.z = THREE.MathUtils.lerp(e.z + swing, i * 1.7, rest);
    }
    // 진 잎은 두어 달 뒤 천천히 사라짐
    const size = 0.36 * smooth(u.grow.value, 0.85, 1.15) * (i === 11 ? 1.12 : 1 - smooth(m, i + 3, i + 4.4));
    mat.compose(at, q.setFromEuler(e), V(size, size, size));
    leaves.setMatrixAt(i, mat);
    if (i === 11) halo.position.copy(at).add(V(0, -0.18, 0.05));
  });
  leaves.instanceMatrix.needsUpdate = true;
  const text = u.grow.value < 0.9 ? '' : m > 11.75 ? '올 한 해도 수고 많으셨습니다' : `${Math.min(12, Math.floor(m) + 1)}월`;
  if (text !== said) caption.textContent = said = text;
  caption.style.color = m > 8.6 ? 'rgba(255,240,228,0.9)' : 'rgba(40,34,30,0.8)';
  aim(camera, Math.sin(t * 0.07) * 0.22, far, 1.75, 1.42);
}, pointer);
window.__time = (v) => { u.grow.value = 1.2; time.set(v); };
