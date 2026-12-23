// 실 — 붉은 털실 한 가닥이 풀리며 양과 2027을 한 줄로 그립니다
import * as THREE from 'three/webgpu';
import { Fn, uniform, vec3, vec4, uv, positionLocal, normalLocal, normalView, normalWorld, mix, smoothstep, sin, dot, length, mx_noise_float, instancedBufferAttribute, positionGeometry, normalize, cameraPosition, cross, step } from 'three/tsl';
import { createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { createStudio, createTimeline, fitDistance, mulberry, smooth, V } from './kit.js';
import { yarnPath } from './path.js';

const RADIUS = 0.026;
const SEGMENTS = 3400;
const SIDES = 10;
const random = mulberry(70);
const renderer = await createRenderer();
const { scene, camera, u } = createStudio({ sky: '#b9aa98', glow: '#f5ede1', floor: false, center: [0.5, 0.48] });
const thick = uniform(1);
const drawn = uniform(0); // 지금까지 그린 비율
const curve = yarnPath();
curve.arcLengthDivisions = 3000;
const LENGTH = curve.getLength();

const LIGHT = vec3(-0.45, 0.68, 0.58);
const red = Fn(([n, twist]) => {
  const light = dot(n, LIGHT).mul(0.45).add(0.62);
  const ply = sin(twist).mul(0.5).add(0.5); // 꼬인 가닥 사이의 골
  return mix(vec3(0.27, 0.006, 0.014), vec3(0.74, 0.045, 0.05), smoothstep(0.05, 0.75, ply)).mul(light);
});

// ---- 실 ----
const tube = new THREE.TubeGeometry(curve, SEGMENTS, RADIUS, SIDES);
const strand = new THREE.MeshBasicNodeMaterial();
const twist = uv().x.mul(LENGTH * 62).add(uv().y.mul(Math.PI * 2 * 3));
strand.positionNode = positionLocal.add(normalLocal.mul(thick.sub(1).add(sin(twist).mul(0.13)).mul(RADIUS)));
strand.colorNode = red(normalWorld, twist);
const line = new THREE.Mesh(tube, strand);
line.frustumCulled = false;
scene.add(line);

// 종이에 드리운 그림자
const shade = new THREE.MeshBasicNodeMaterial({ transparent: true });
shade.positionNode = positionLocal.mul(vec3(1, 1, 0.05)).add(normalLocal.mul(thick.mul(RADIUS * 0.7))).add(vec3(0.05, -0.065, -0.17));
shade.colorNode = vec4(vec3(0.34, 0.2, 0.13), smoothstep(0.1, 0.95, normalView.z).mul(0.3));
const shadow = new THREE.Mesh(tube, shade);
shadow.frustumCulled = false;
shadow.renderOrder = -1;
scene.add(shadow);

// ---- 보풀 ----
const FUZZ = 9000;
const roots = new Float32Array(FUZZ * 4);
const hairs = new Float32Array(FUZZ * 4);
const p = V(0, 0, 0);
const samples = curve.getSpacedPoints(3000);
for (let i = 0; i < FUZZ; i++) {
  const k = random();
  const s = k * 3000;
  const a = Math.floor(s);
  p.copy(samples[a]).lerp(samples[Math.min(3000, a + 1)], s - a);
  const d = V(random() - 0.5, random() - 0.5, random() - 0.5).normalize();
  roots.set([p.x, p.y, p.z, k], i * 4);
  hairs.set([d.x, d.y, d.z, RADIUS * (1.25 + random() * 1.1)], i * 4);
}
const attr = (a) => instancedBufferAttribute(new THREE.InstancedBufferAttribute(a, 4), 'vec4');
const root = attr(roots);
const hair = attr(hairs);
const blade = new THREE.BufferGeometry();
blade.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 0, 1, 0], 3));
const fuzz = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false });
fuzz.positionNode = Fn(() => {
  const g = positionGeometry;
  const side = normalize(cross(hair.xyz, cameraPosition.sub(root.xyz)));
  const bend = vec3(0, g.y.mul(g.y).mul(-0.012), 0);
  return root.xyz.add(hair.xyz.mul(g.y.mul(hair.w).mul(thick))).add(side.mul(g.x.mul(0.0022))).add(bend).mul(step(root.w, drawn));
})();
fuzz.colorNode = vec4(vec3(0.72, 0.09, 0.08), 0.5);
const lint = new THREE.Mesh(blade, fuzz);
lint.count = FUZZ;
lint.frustumCulled = false;
scene.add(lint);

// ---- 실뭉치 ----
const ball = new THREE.Group();
const wound = new THREE.MeshBasicNodeMaterial();
wound.colorNode = Fn(() => {
  // 방향이 다른 감김을 겹쳐, 자리마다 가장 위의 감김만 보이게
  const n = positionGeometry.normalize();
  const q = n.add(mx_noise_float(n.mul(2.3)).mul(0.05));
  let phase = q.y.mul(46).add(q.x.mul(5));
  const top = mx_noise_float(q.mul(1.9)).toVar();
  const col = phase.toVar();
  for (const [x, y, z, seed] of [[0.8, 0.5, 0.33, 7], [-0.6, 0.62, 0.5, 13], [0.2, -0.35, 0.92, 23], [0.9, -0.4, -0.2, 31]]) {
    phase = dot(q, vec3(x, y, z)).mul(46);
    const h = mx_noise_float(q.mul(1.9).add(seed));
    col.assign(mix(col, phase, step(top, h)));
    top.assign(top.max(h));
  }
  return red(normalWorld, col).mul(smoothstep(-0.5, 0.35, top).mul(0.35).add(0.7));
})();
const core = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48), wound);
ball.add(core);
scene.add(ball);
const under = new THREE.Sprite(new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false }));
under.material.colorNode = vec4(vec3(0.34, 0.2, 0.13), smoothstep(0.5, 0.05, length(uv().sub(0.5))).mul(0.42));
under.renderOrder = -1;
scene.add(under);

// ---- 다 그린 뒤 찍히는 눈과 볼 ----
const face = uniform(0);
const dot2 = (x, y, r, color, alpha, soft) => {
  const m = new THREE.Mesh(new THREE.CircleGeometry(1, 32), new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }));
  m.material.colorNode = vec4(vec3(...color), smoothstep(0.5, soft, length(uv().sub(0.5))).mul(alpha).mul(face));
  m.position.set(x, y, -0.02);
  m.scale.setScalar(r);
  scene.add(m);
};
dot2(-0.78, 1.5, 0.036, [0.13, 0.015, 0.018], 1, 0.44);
dot2(-0.79, 1.36, 0.1, [0.9, 0.2, 0.14], 0.42, 0.0);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0, threshold: 2, edge: 0.74, grain: 0.035 });

let far = 9;
onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  u.aspect.value = aspect;
  far = fitDistance(camera, 7.9, 3.5);
});
let time;
const pointer = createPointer({ wheel: (dy) => time.scroll(dy) });
time = createTimeline({ max: 1, seconds: 26, rest: 12, pointer, wheel: 0.0007 });
slider('thick', (v) => { thick.value = v; });
const tip = V(0, 0, 0);
const before = curve.getPointAt(0);
const axis = V(0, 0, 0);
const spin = new THREE.Quaternion();

startLoop(renderer, pipeline, (dt) => {
  u.time.value += dt;
  const s = time.step(dt);
  const k = THREE.MathUtils.clamp(s / 0.96, 0, 1);
  drawn.value = k;
  tube.setDrawRange(0, Math.floor(k * SEGMENTS) * SIDES * 6);
  curve.getPointAt(k, tip);
  const r = THREE.MathUtils.lerp(0.36, 0.15, k ** 0.8);
  // 실뭉치는 실 끝을 따라 구르며 작아짐
  axis.set(-(tip.y - before.y), tip.x - before.x, 0);
  const moved = axis.length();
  if (moved > 1e-6) core.quaternion.premultiply(spin.setFromAxisAngle(axis.normalize(), moved / r));
  before.copy(tip);
  const landing = smooth(k, 0.985, 1);
  ball.position.set(tip.x + r * 0.55 * (1 - landing) + r * 0.6 * landing, tip.y + r * (0.45 + 0.42 * landing), 0.06 + r * 0.8);
  ball.scale.setScalar(r);
  under.position.set(ball.position.x + r * 0.35, ball.position.y - r * 0.45, -0.25);
  under.scale.setScalar(r * 3.2);
  face.value = smooth(s, 0.965, 1);
  const yaw = Math.sin(u.time.value * 0.11) * 0.09 + (pointer.inside ? pointer.x * 0.12 : 0);
  camera.position.set(Math.sin(yaw) * far, 1.0, Math.cos(yaw) * far);
  camera.lookAt(0, 0.86, 0);
  camera.updateMatrixWorld();
}, pointer);
window.__time = time.set;
