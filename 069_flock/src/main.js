import * as THREE from 'three/webgpu';
import {
  Fn, uniform, vec2, vec3, vec4, attribute, positionGeometry, normalGeometry, positionWorld, instancedDynamicBufferAttribute, screenUV, mix, smoothstep, sin, cos, dot, length, mx_noise_float, uv,
} from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { $, createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { fitDistance, loadFont, sampleText, mulberry, smooth, V } from './kit.js';
import { Flock, MAX, height } from './flock.js';

const random = mulberry(69);
const renderer = await createRenderer();
await loadFont();
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 80);
const u = { time: uniform(0), aspect: uniform(1), above: uniform(0) };
const RED = vec3(0.47, 0.105, 0.075);
const sky = mix(vec3(0.94, 0.8, 0.68), vec3(0.72, 0.3, 0.23), smoothstep(0.1, 0.85, length(screenUV.sub(vec2(0.5, 0.36)).mul(vec2(u.aspect.mul(0.6), 1)))));
scene.backgroundNode = sky;
const LIGHT = vec3(-0.5, 0.72, 0.48).normalize();

// ---- 언덕 ----
const land = new THREE.PlaneGeometry(46, 46, 180, 180).rotateX(-Math.PI / 2);
const lp = land.attributes.position;
for (let i = 0; i < lp.count; i++) lp.setY(i, height(lp.getX(i), lp.getZ(i)));
land.computeVertexNormals();
const soil = new THREE.MeshBasicNodeMaterial();
soil.colorNode = Fn(() => {
  const p = positionWorld;
  const light = dot(normalGeometry.normalize(), LIGHT).mul(1.5).sub(0.18).clamp(0.2, 1.3);
  const tuft = mx_noise_float(p.xz.mul(vec2(2.2, 5))).mul(0.05).add(mx_noise_float(p.xz.mul(0.6)).mul(0.09)).add(1);
  const col = RED.mul(light).mul(tuft);
  const far = smoothstep(7, 17, length(p.xz.mul(vec2(0.82, 1)))); // 먼 언덕은 하늘빛에 잠김
  const edge = mix(vec3(1), vec3(0.62), smoothstep(3, 10, length(p.xz)).mul(u.above));
  return mix(col, sky, far.mul(u.above.oneMinus())).mul(edge);
})();
const hill = new THREE.Mesh(land, soil);
scene.add(hill);

// ---- 양 한 마리(머리는 +x). part: 0 털 · 1 얼굴 · 2~5 다리 ----
const parts = [];
const tag = (g, part) => {
  const f = g.index ? g.toNonIndexed() : g;
  f.deleteAttribute('uv');
  f.setAttribute('part', new THREE.Float32BufferAttribute(new Float32Array(f.attributes.position.count).fill(part), 1));
  parts.push(f);
};
const wool = new THREE.IcosahedronGeometry(1, 3);
const wp = wool.attributes.position;
for (let i = 0; i < wp.count; i++) { // 몽글몽글한 털
  const v = V(wp.getX(i), wp.getY(i), wp.getZ(i));
  const b = 1 + 0.07 * Math.sin(v.x * 9 + 1) * Math.sin(v.y * 9) * Math.sin(v.z * 9 + 2) + 0.05 * Math.sin(v.x * 17 + v.y * 13) * Math.cos(v.z * 15);
  wp.setXYZ(i, v.x * b * 0.135, v.y * b * 0.098 + 0.152, v.z * b * 0.093);
}
wool.deleteAttribute('normal');
wool.computeVertexNormals();
tag(wool, 0);
tag(new THREE.IcosahedronGeometry(0.042, 2).translate(0.128, 0.232, 0), 0);
tag(new THREE.SphereGeometry(1, 10, 8).scale(0.056, 0.034, 0.033).rotateZ(-0.5).translate(0.165, 0.205, 0), 1);
for (const s of [-1, 1]) tag(new THREE.SphereGeometry(1, 6, 5).scale(0.013, 0.01, 0.028).translate(0.13, 0.215, s * 0.05), 1);
[[0.07, 0.045], [0.07, -0.045], [-0.07, 0.045], [-0.07, -0.045]].forEach(([x, z], i) => tag(new THREE.CylinderGeometry(0.013, 0.01, 0.1, 6).translate(x, 0.05, z), 2 + i));
const body = mergeGeometries(parts);

const flock = new Flock(random);
const placeAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); // 자리, 방향
const stepAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); // 걸음, 세기, 크기, 붉은 양
const place = instancedDynamicBufferAttribute(placeAttr, 'vec4');
const stride = instancedDynamicBufferAttribute(stepAttr, 'vec4');
const turn = (p) => vec3(p.x.mul(cos(place.w)).add(p.z.mul(sin(place.w))), p.y, p.z.mul(cos(place.w)).sub(p.x.mul(sin(place.w))));
const coat = new THREE.MeshBasicNodeMaterial();
const part = attribute('part', 'float');
coat.positionNode = Fn(() => {
  const p = positionGeometry.toVar();
  const isLeg = smoothstep(1.5, 1.6, part);
  const beat = stride.x.add(part.mul(Math.PI)).add(smoothstep(3.5, 3.6, part).mul(Math.PI)); // 대각선끼리 함께 내딛음
  p.x.addAssign(sin(beat).mul(0.045).mul(stride.y).mul(smoothstep(0.1, 0, p.y)).mul(isLeg));
  p.y.addAssign(sin(stride.x.mul(2)).abs().mul(0.012).mul(stride.y).mul(isLeg.oneMinus()));
  return place.xyz.add(turn(p.mul(stride.z)));
})();
coat.colorNode = Fn(() => {
  const n = turn(normalGeometry);
  const light = dot(n, LIGHT).mul(0.42).add(0.62);
  const ivory = mix(vec3(0.97, 0.91, 0.82), vec3(0.62, 0.035, 0.035), stride.w);
  const skin = mix(vec3(0.16, 0.075, 0.06), vec3(0.1, 0.02, 0.02), stride.w);
  const under = mix(vec3(0.62, 0.3, 0.24), vec3(1), smoothstep(-0.7, 0.35, n.y)); // 땅의 붉은빛이 배에 비침
  return mix(ivory.mul(under), skin, smoothstep(0.4, 0.6, part)).mul(light).mul(1.06);
})();
const herd = new THREE.Mesh(body, coat);
herd.count = MAX;
herd.frustumCulled = false;
scene.add(herd);

const shade = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
shade.positionNode = place.xyz.add(turn(positionGeometry.mul(vec3(0.19, 1, 0.14)).mul(stride.z))).add(vec3(0.035, 0.012, -0.03));
shade.colorNode = vec4(vec3(0.1, 0.012, 0.01), smoothstep(0.5, 0.12, length(uv().sub(0.5))).mul(0.55));
const shadows = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), shade);
shadows.count = MAX;
shadows.frustumCulled = false;
shadows.renderOrder = 1;
scene.add(shadows);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0, threshold: 2, edge: 0.72, grain: 0.035 });

// ---- 2027 ----
function spread(text) { // 글자 안에 서로 떨어진 자리를 고름
  const many = sampleText(text, 9000, 13.4, 9, random);
  const chosen = [];
  let gap = 0.26;
  while (chosen.length < MAX * 2) {
    for (let i = 0; i < 9000 && chosen.length < MAX * 2; i++) {
      const x = many[i * 2];
      const z = -many[i * 2 + 1] - 0.25;
      let ok = true;
      for (let j = 0; j < chosen.length && ok; j += 2) ok = Math.hypot(chosen[j] - x, chosen[j + 1] - z) > gap;
      if (ok) chosen.push(x, z);
    }
    gap *= 0.93;
  }
  return chosen;
}
const YEAR = spread('2027');
let form = false;
let since = 0;
let above = 0;
function toggle(on = !form) {
  form = on;
  since = 0;
  if (form) flock.assign(YEAR);
  $('form').textContent = form ? '흩어지기' : '2027 만들기';
}
const ray = new THREE.Raycaster();
const pointer = createPointer({ up: (p) => { if (p.moved < 0.03) toggle(); } });
let pace = 1;
slider('pace', (v) => { pace = v; });
$('form').addEventListener('click', () => toggle());

let low = 12;
let high = 14;
onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  u.aspect.value = aspect;
  low = Math.max(13, 13 / Math.min(1, aspect));
  high = fitDistance(camera, 12.6, 7);
});
const look = V(0, 0, 0);
let dog = null;
let frame = 0;
startLoop(renderer, pipeline, (dt) => {
  u.time.value += dt;
  const t = u.time.value;
  since += dt;
  if (pointer.idle > 8 && since > (form ? 22 : 13)) toggle();
  above += ((form ? 1 : 0) - above) * (1 - Math.exp(-dt * 0.75));
  const k = smooth(above, 0, 1);
  u.above.value = k;
  // 옆에서 언덕을 바라보다가, 모이면 하늘로 올라가 내려다봄
  const pitch = THREE.MathUtils.lerp(0.27, Math.PI / 2 - 0.02, k);
  const far = THREE.MathUtils.lerp(low, high, k);
  const yaw = Math.sin(t * 0.06) * 0.22 * (1 - k);
  camera.position.set(Math.sin(yaw) * Math.cos(pitch) * far, Math.sin(pitch) * far, Math.cos(yaw) * Math.cos(pitch) * far);
  camera.lookAt(look.set(0, 0.55 * (1 - k), 0));
  camera.updateMatrixWorld();
  if (pointer.inside && pointer.idle < 1.2) {
    if (frame++ % 2 === 0) {
      ray.setFromCamera(pointer, camera);
      // 언덕의 높이를 몇 번 되짚어 손길이 닿는 땅을 찾음
      const { origin, direction } = ray.ray;
      let d = -origin.y / Math.min(-0.02, direction.y);
      for (let i = 0; i < 6; i++) d += (height(origin.x + direction.x * d, origin.z + direction.z * d) - (origin.y + direction.y * d)) / Math.min(-0.15, direction.y);
      dog = d > 0 && d < 60 ? { x: origin.x + direction.x * d, z: origin.z + direction.z * d } : null;
    }
  } else dog = null;
  flock.step(dt, { time: t, pace, form, dog });
  for (let i = 0; i < MAX; i++) {
    const { x, z, yaw: facing, gait, speed, seed } = flock;
    placeAttr.setXYZW(i, x[i], height(x[i], z[i]), z[i], facing[i]);
    stepAttr.setXYZW(i, gait[i], Math.min(1, speed[i] * 2), 0.92 + seed[i] * 0.22, i === 7 ? 1 : 0);
  }
  placeAttr.needsUpdate = stepAttr.needsUpdate = true;
}, pointer);
window.__form = toggle;
window.__formed = () => flock.formed;
