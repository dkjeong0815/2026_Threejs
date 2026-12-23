// 양 — 솜털 한 올 한 올이 몸의 자리를 기억하고 있어, 흩어졌다가도 다시 한 마리로 모입니다
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, vec3, vec4, float, positionGeometry, cameraPosition, instancedBufferAttribute, mix, smoothstep, sin, cos, dot, length, cross, normalize, uv, exp, max, step, fract,
} from 'three/tsl';
import { $, createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { createStudio, createEnvironment, fitDistance, mulberry, smooth, V } from './kit.js';

const random = mulberry(67);
const renderer = await createRenderer();
renderer.toneMapping = THREE.NeutralToneMapping;
const { scene, camera, u } = createStudio({ sky: '#7d1f22', glow: '#d97b68', shade: [2, 0.85, 1.5], shadeAt: [0.15, 0], soil: 0.68 });
Object.assign(u, { gather: uniform(0), fluff: uniform(1), wind: uniform(0.6), nod: uniform(0), brush: uniform(V(0, -9, 0)), sweep: uniform(V(0, 0, 0)), breath: uniform(0) });
scene.add(new THREE.HemisphereLight('#fff4ea', '#a5564a', 2));
const key = new THREE.DirectionalLight('#fff1de', 2);
key.position.set(-3, 5, 4);
scene.add(key);
const LIGHT = vec3(-0.42, 0.7, 0.57);

const sheep = new THREE.Group(); // 머리는 +x
sheep.rotation.y = -0.5;
scene.add(sheep);
const BODY = { c: V(0, 1.13, 0), r: V(0.74, 0.5, 0.45) };
const HEAD = { c: V(0.98, 1.62, 0), r: V(0.27, 0.23, 0.215) };
const NECK = V(0.62, 1.3, 0); // 고개를 끄덕일 때의 축
const skin = new THREE.MeshStandardMaterial({ color: '#ecd6c1', roughness: 0.85 });
const dark = new THREE.MeshStandardMaterial({ color: '#3a2521', roughness: 0.7 });
const ellipsoid = (c, r, material, parent) => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), material);
  m.position.copy(c);
  m.scale.copy(r);
  parent.add(m);
  return m;
};
const torso = ellipsoid(BODY.c, BODY.r, new THREE.MeshStandardMaterial({ color: '#d9bfa6', roughness: 1 }), sheep);
for (const [x, z] of [[0.42, 0.21], [0.42, -0.21], [-0.42, 0.21], [-0.42, -0.21]]) {
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.06, 0.78, 18).translate(0, 0.5, 0), skin);
  leg.position.set(x, 0, z);
  const hoof = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.082, 0.13, 18).translate(0, 0.065, 0), dark);
  hoof.position.copy(leg.position);
  sheep.add(leg, hoof);
}

// ---- 머리 ----
const head = new THREE.Group();
head.position.copy(NECK);
sheep.add(head);
const local = (x, y, z) => V(x, y, z).sub(NECK);
const throat = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.3, 8, 20), skin);
throat.position.copy(local(0.76, 1.43, 0));
throat.rotation.z = -0.85;
head.add(throat);
ellipsoid(local(1.0, 1.58, 0), V(0.25, 0.23, 0.2), skin, head);
const muzzle = ellipsoid(local(1.15, 1.5, 0), V(0.21, 0.135, 0.14), skin, head);
muzzle.rotation.z = -0.5;
const ears = [-1, 1].map((s) => {
  const ear = new THREE.Group();
  ear.position.copy(local(0.93, 1.66, s * 0.17));
  ellipsoid(V(0, -0.02, s * 0.15), V(0.075, 0.035, 0.17), skin, ear);
  ellipsoid(V(0.012, -0.03, s * 0.16), V(0.05, 0.03, 0.125), new THREE.MeshStandardMaterial({ color: '#d98f80', roughness: 0.9 }), ear);
  head.add(ear);
  return ear;
});
const line = (points, r, material) => new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 30, r, 8), material);
for (const s of [-1, 1]) {
  // 감은 듯 웃는 눈
  head.add(line([local(1.09, 1.6, s * 0.178), local(1.14, 1.632, s * 0.17), local(1.185, 1.6, s * 0.15)], 0.0095, dark));
  const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.045, 24), new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }));
  cheek.material.colorNode = vec4(vec3(0.86, 0.2, 0.16), smoothstep(0.5, 0.05, length(uv().sub(0.5))).mul(0.5));
  cheek.position.copy(local(1.135, 1.525, s * 0.183));
  cheek.lookAt(cheek.position.clone().add(V(0.35, -0.1, s)));
  head.add(cheek);
  // 콧구멍
  ellipsoid(local(1.325, 1.425, s * 0.042), V(0.012, 0.014, 0.015), dark, head);
  // 말린 뿔
  const spiral = Array.from({ length: 26 }, (_, i) => {
    const k = i / 25;
    const a = 1.9 + k * 5.4;
    const r = 0.2 * (1 - k * 0.62);
    return local(0.87 - Math.cos(a) * r - 0.05, 1.69 + Math.sin(a) * r - 0.03, s * (0.22 + k * 0.19));
  });
  const horn = line(spiral, 0.05, new THREE.MeshStandardMaterial({ color: '#b98a5b', roughness: 0.55 }));
  const p = horn.geometry.attributes.position;
  const curve = new THREE.CatmullRomCurve3(spiral);
  for (let i = 0; i <= 30; i++) { // 끝으로 갈수록 가늘고, 마디가 있음
    const c = curve.getPointAt(i / 30);
    const k = (1.05 - i / 30) * (1 + 0.1 * Math.sin(i * 2.6));
    for (let j = 0; j <= 8; j++) { const n = i * 9 + j; p.setXYZ(n, c.x + (p.getX(n) - c.x) * k, c.y + (p.getY(n) - c.y) * k, c.z + (p.getZ(n) - c.z) * k); }
  }
  horn.geometry.computeVertexNormals();
  head.add(horn);
}
head.add(line([local(1.268, 1.375, -0.06), local(1.298, 1.368, 0), local(1.268, 1.375, 0.06)], 0.006, dark));
// 붉은 끈과 방울
const environment = createEnvironment(renderer, '#4a2620', [[3, 6, [-6, 5, 5], '#fff0d8', 5], [2, 5, [7, 1, 3], '#ffd0a0', 2]]);
const cord = new THREE.Mesh(new THREE.TorusGeometry(0.265, 0.034, 14, 60), new THREE.MeshStandardMaterial({ color: '#b3131f', roughness: 0.5 }));
cord.position.copy(local(0.76, 1.4, 0));
cord.rotation.set(0, Math.PI / 2, 0);
cord.rotation.order = 'ZYX';
cord.rotation.z = 0.72;
head.add(cord);
const bell = new THREE.Mesh(new THREE.SphereGeometry(0.075, 28, 20), new THREE.MeshStandardMaterial({ color: '#d8a349', metalness: 1, roughness: 0.22, envMap: environment }));
bell.position.copy(local(0.985, 1.2, 0));
head.add(bell);

// ---- 솜털 ----
const COUNT = 34000;
const root = new Float32Array(COUNT * 4); // 자리, 머리에 난 털이면 1
const norm = new Float32Array(COUNT * 4); // 자라는 방향, 길이
const seeds = new Float32Array(COUNT * 4);
const clumps = (n) => Array.from({ length: n }, (_, i) => { // 공 위에 고르게 놓인 뭉치 자리
  const y = 1 - (2 * (i + 0.5)) / n;
  const a = i * 2.39996 + random() * 0.25;
  const r = Math.sqrt(1 - y * y);
  return V(Math.cos(a) * r, y, Math.sin(a) * r);
});
const bodyClumps = clumps(460);
const headClumps = clumps(120);
const dir = V(0, 0, 0);
for (let i = 0; i < COUNT; i++) {
  const part = i < COUNT * 0.86 ? 0 : i < COUNT * 0.965 ? 1 : 2; // 몸, 머리, 꼬리
  let ok = false;
  let near;
  let away;
  while (!ok) {
    dir.set(random() * 2 - 1, random() * 2 - 1, random() * 2 - 1);
    const l = dir.length();
    if (l > 1 || l < 0.1) continue;
    dir.divideScalar(l);
    ok = part === 0 ? dir.y > -0.88 && !(dir.x > 0.86 && dir.y > 0.1) : part === 1 ? dir.y > 0.42 - Math.max(0, -dir.x) * 0.7 && dir.x < 0.6 : true;
  }
  const set = part === 0 ? bodyClumps : headClumps;
  near = set[0];
  for (const c of set) if (c.dot(dir) > near.dot(dir)) near = c;
  away = near.clone().sub(dir).multiplyScalar(part === 0 ? 2.9 : 2.2); // 뭉치 가운데로 모여 몽글몽글해짐
  const { c, r } = part === 0 ? BODY : part === 1 ? HEAD : { c: V(-0.82, 1.22, 0), r: V(0.11, 0.13, 0.11) };
  const n = V(dir.x / r.x, dir.y / r.y, dir.z / r.z).normalize().add(away).normalize();
  root.set([c.x + dir.x * r.x * 0.97, c.y + dir.y * r.y * 0.97, c.z + dir.z * r.z * 0.97, part === 1 ? 1 : 0], i * 4);
  const bulge = Math.max(0, 1 - near.distanceTo(dir) * (part === 0 ? 5 : 3)); // 뭉치 가운데가 더 길게
  norm.set([n.x, n.y, n.z, (part === 0 ? 0.2 : part === 1 ? 0.1 : 0.15) * (0.72 + bulge * 0.42 + random() * 0.12)], i * 4);
  seeds.set([random(), random(), random(), bulge], i * 4);
}
const attr = (a) => instancedBufferAttribute(new THREE.InstancedBufferAttribute(a, 4), 'vec4');
const aRoot = attr(root);
const aNorm = attr(norm);
const seed = attr(seeds);
const strand = new THREE.BufferGeometry();
const SEG = 5;
strand.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: SEG + 1 }, (_, i) => [-1, i / SEG, 0, 1, i / SEG, 0]).flat(), 3));
strand.setIndex(Array.from({ length: SEG }, (_, i) => [0, 1, 2, 1, 3, 2].map((k) => k + i * 2)).flat());
const wool = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
const eye = uniform(V(0, 0, 0)); // 양의 좌표로 옮긴 카메라
const home = smoothstep(0, 1, u.gather.mul(1.5).sub(seed.x.mul(0.5)));
wool.positionNode = Fn(() => {
  const k = positionGeometry.y;
  const n = aNorm.xyz.toVar();
  const at = aRoot.xyz.toVar();
  const breathe = u.breath.mul(0.012);
  at.addAssign(n.mul(breathe));
  // 빗질: 가까운 털이 손길을 따라 눕고 부풀어 오름
  const touch = exp(length(at.sub(u.brush)).mul(4.2).pow(2).negate());
  const breeze = sin(u.time.mul(1.5).add(at.x.mul(4)).add(at.y.mul(2))).mul(0.13).add(0.05).mul(u.wind);
  const lean = u.sweep.mul(touch).mul(1.5).add(vec3(breeze.negate(), 0, breeze.mul(0.4)));
  const side = normalize(cross(n, vec3(0.31, 0.2, 0.93)));
  const other = cross(n, side);
  const curl = k.mul(seed.y.mul(3).add(5.2)).add(seed.z.mul(6.283));
  const long = aNorm.w.mul(u.fluff).mul(touch.mul(length(u.sweep)).mul(0.5).add(1));
  const spin = side.mul(cos(curl)).add(other.mul(sin(curl))).mul(k).mul(0.036);
  const p = at.add(n.mul(k.mul(long))).add(spin).add(lean.mul(k.mul(k)).mul(long)).toVar();
  // 머리털은 고개와 함께 움직임
  const q = p.sub(vec3(NECK.x, NECK.y, NECK.z));
  const turned = vec3(q.x.mul(cos(u.nod)).sub(q.y.mul(sin(u.nod))), q.x.mul(sin(u.nod)).add(q.y.mul(cos(u.nod))), q.z).add(vec3(NECK.x, NECK.y, NECK.z));
  p.assign(mix(p, turned, aRoot.w));
  // 흩어진 자리: 바람을 타고 느리게 떠다님
  const a = seed.y.mul(6.283).add(u.time.mul(0.14)).add(home.mul(3.5));
  const r = seed.z.mul(2.1).add(0.9);
  const loose = vec3(cos(a).mul(r), seed.w.mul(0.5).add(seed.x.mul(2.9)).add(sin(u.time.mul(0.5).add(seed.z.mul(20))).mul(0.12)).add(0.15), sin(a).mul(r.mul(0.75))).add(p.sub(at).mul(0.62));
  p.assign(mix(loose, p, home));
  // 떠다닐 때는 넷 중 하나만 보여 가볍게 흩날림
  const seen = max(smoothstep(0.35, 0.8, home), step(fract(seed.x.mul(91.7).add(seed.z.mul(47.3))), 0.24).mul(0.62));
  const view = normalize(cross(n.add(spin.mul(8)), eye.sub(p)));
  return p.add(view.mul(positionGeometry.x).mul(k.mul(-0.6).add(1)).mul(0.0062).mul(seen));
})();
wool.colorNode = Fn(() => {
  const k = positionGeometry.y;
  const n = aNorm.xyz;
  const world = vec3(n.x.mul(cos(-0.5)).add(n.z.mul(sin(-0.5))), n.y, n.x.negate().mul(sin(-0.5)).add(n.z.mul(cos(-0.5))));
  const light = dot(world, LIGHT).mul(0.36).add(0.68);
  const deep = mix(vec3(0.52, 0.3, 0.22), vec3(0.98, 0.93, 0.85), smoothstep(-0.05, 0.75, k.mul(0.75).add(seed.w.mul(0.45)))); // 뭉치 사이의 골은 어둡고 붉음
  const bounce = vec3(0.32, 0.07, 0.05).mul(smoothstep(0.2, -0.9, n.y));
  return mix(vec3(0.95, 0.88, 0.8).mul(0.9), deep.mul(light).add(bounce.mul(0.5)), home).mul(seed.y.mul(0.1).add(0.93));
})();
const fleece = new THREE.Mesh(strand, wool);
fleece.count = COUNT;
fleece.frustumCulled = false;
sheep.add(fleece);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0, threshold: 2, edge: 0.66, grain: 0.03 });

let far = 7;
onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  u.aspect.value = aspect;
  far = fitDistance(camera, 3.4, 3.3);
});

const ray = new THREE.Raycaster();
const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16)); // 털 바깥 표면. 손길이 닿는 자리를 찾는 데만 씀
hull.position.copy(BODY.c);
hull.scale.copy(BODY.r).addScalar(0.2);
hull.visible = false;
sheep.add(hull);
const touchAt = V(0, -9, 0);
const lastTouch = V(0, 0, 0);
let touching = false;
let target = 1;
let away = 0;
const scatter = () => { target = 0; away = 0; };
const pointer = createPointer({
  up: (p) => { if (p.moved < 0.03) scatter(); },
});
$('scatter').addEventListener('click', scatter);
slider('fluff', (v) => { u.fluff.value = v; });
slider('wind', (v) => { u.wind.value = v; });
let gather = 0;
startLoop(renderer, pipeline, (dt) => {
  u.time.value += dt;
  const t = u.time.value;
  if (target === 0 && (away += dt) > 3.4) target = 1;
  gather = THREE.MathUtils.clamp(gather + Math.sign(target - gather) * dt * (target ? 0.4 : 0.75), 0, 1);
  u.gather.value = gather;
  const yaw = Math.sin(t * 0.12) * 0.3;
  camera.position.set(Math.sin(yaw) * far, 1.75, Math.cos(yaw) * far);
  camera.lookAt(0.12, 1.12, 0);
  camera.updateMatrixWorld();
  sheep.updateMatrixWorld();
  eye.value.copy(camera.position);
  sheep.worldToLocal(eye.value);

  let hit = null;
  if (pointer.inside && pointer.idle < 1.5) {
    ray.setFromCamera(pointer, camera);
    hull.visible = true;
    hit = ray.intersectObject(hull)[0];
    hull.visible = false;
  }
  if (hit) {
    touchAt.copy(sheep.worldToLocal(hit.point.clone()));
    if (touching) u.sweep.value.add(touchAt.clone().sub(lastTouch).multiplyScalar(5)).clampLength(0, 1.1);
    lastTouch.copy(touchAt);
    u.brush.value.copy(touchAt);
  }
  touching = Boolean(hit);
  u.sweep.value.multiplyScalar(Math.exp(-dt * 2.6));
  u.breath.value = Math.sin(t * 1.7);
  torso.scale.copy(BODY.r).multiplyScalar(1 + Math.sin(t * 1.7) * 0.012);
  // 가끔 고개를 끄덕이고 귀를 턺
  const nod = Math.sin(t * 0.7) * 0.05 + smooth(Math.sin(t * 0.43), 0.75, 1) * -0.13;
  u.nod.value = head.rotation.z = nod;
  const flick = smooth(Math.sin(t * 0.9 + 1), 0.93, 1) * Math.sin(t * 26) * 0.35;
  ears.forEach((e, i) => { e.rotation.x = (i ? 1 : -1) * (0.28 + Math.sin(t * 1.1) * 0.04 + (i ? flick : 0)); });
  bell.position.z = Math.sin(t * 2.1) * 0.012;
}, pointer);
window.__gather = (v) => { gather = v; target = v; };
