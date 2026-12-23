// 모래시계 — 위의 2026이 아래쪽 알갱이부터 흘러내려 아래에 2027로 쌓입니다. 진행 p 하나로 모든 알갱이의 자리가 정해짐
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, vec2, vec3, vec4, float, uv, normalView, positionViewDirection, instancedBufferAttribute, mix, smoothstep, sin, cos, abs, max, dot, length,
} from 'three/tsl';
import { $, createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { createStudio, createEnvironment, fitDistance, aim, loadFont, sampleText, mulberry, smooth, V } from './kit.js';

const COUNT = 52000;
const FALL = 0.09; // 한 알이 떨어지는 데 걸리는 진행량
const random = mulberry(63);
const renderer = await createRenderer();
renderer.toneMapping = THREE.NeutralToneMapping;
await loadFont();
const { scene, camera, u } = createStudio({ sky: '#14131a', glow: '#6d5a5c', shade: [2.2, 0.9, 1.3], shadeAt: [0.2, 0] });
u.shade.value = 0.6;
const progress = uniform(0);
const turned = uniform(0); // 유리가 돌아간 각도
const mess = uniform(0); // 뒤집을 때 흩어지는 정도
scene.add(new THREE.HemisphereLight('#ffe9d2', '#4a2f20', 1.4));
const key = new THREE.DirectionalLight('#ffe2bd', 2.4);
key.position.set(-3, 5, 4);
scene.add(key);
const environment = createEnvironment(renderer, '#1c120c', [[2.4, 7, [-7, 3, 4], '#ffe6c8', 4], [1.5, 6, [7, 2, 1], '#ff9d5c', 2.4], [8, 1.2, [0, 8, 1], '#ffffff', 1.5]]);

const CENTER = 1.82;
const glass = new THREE.Group();
glass.position.y = CENTER;
scene.add(glass);

// ---- 유리 ----
const half = new THREE.CatmullRomCurve3([[0.05, 0], [0.085, 0.1], [0.33, 0.31], [0.78, 0.58], [1.02, 0.9], [1.02, 1.22], [0.9, 1.46]].map(([x, y]) => V(x, y, 0))).getPoints(48);
const outline = [...half.slice(1).reverse().map((p) => new THREE.Vector2(p.x, -p.y)), ...half.map((p) => new THREE.Vector2(p.x, p.y))];
const shellMaterial = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
shellMaterial.colorNode = Fn(() => {
  const rim = dot(normalView, positionViewDirection).clamp(0, 1).oneMinus().pow(3);
  const n = normalView;
  const pane = (x, y, w, h) => { const p = abs(n.xy.sub(vec2(x, y)).div(vec2(w, h))); return smoothstep(1, 0.75, max(p.x, p.y)); };
  const spots = pane(-0.6, 0.28, 0.1, 0.24).mul(0.3).add(pane(0.72, 0.1, 0.03, 0.3).mul(0.16)).add(pane(-0.55, -0.45, 0.07, 0.12).mul(0.1));
  return vec4(vec3(1, 0.86, 0.72).mul(rim.mul(0.55).add(0.012).add(spots)), 1);
})();
const shell = new THREE.Mesh(new THREE.LatheGeometry(outline, 96), shellMaterial);
shell.renderOrder = 3;
glass.add(shell);

// ---- 나무 틀 ----
const wood = new THREE.MeshStandardMaterial({ color: '#2b1a12', roughness: 0.35, envMap: environment });
const brass = new THREE.MeshStandardMaterial({ color: '#c79556', metalness: 1, roughness: 0.25, envMap: environment });
for (const s of [-1, 1]) {
  const plate = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [1.26, 0], [1.3, 0.04], [1.3, 0.1], [1.22, 0.16], [0, 0.16]].map((p) => new THREE.Vector2(...p)), 96), wood);
  plate.position.y = s * 1.46;
  if (s < 0) plate.rotation.x = Math.PI;
  glass.add(plate);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.025, 12, 96).rotateX(Math.PI / 2), brass);
  collar.position.y = s * 1.45;
  glass.add(collar);
}
for (const a of [0.6, Math.PI - 0.6, Math.PI + 0.6, -0.6]) {
  const post = new THREE.Mesh(new THREE.LatheGeometry(Array.from({ length: 41 }, (_, k) => { const y = -1.46 + (k / 40) * 2.92; return new THREE.Vector2(0.036 + 0.016 * Math.cos(y * 6.5) + 0.018 * Math.exp(-y * y * 60), y); }), 20), wood);
  post.position.set(Math.cos(a) * 1.16, 0, Math.sin(a) * 1.16);
  glass.add(post);
}

// ---- 모래 ----
const byHeight = (text, y) => {
  const pts = sampleText(text, COUNT, 1.62, 1.2, random);
  const list = Array.from({ length: COUNT }, (_, i) => [pts[i * 2], pts[i * 2 + 1] + y]);
  // 아래쪽부터. 조금씩 뒤섞어 경계가 모래처럼 흐트러지게
  return list.map((p) => [p, p[1] + (random() - 0.5) * 0.09 + Math.abs(p[0]) * (y > 0 ? 0.12 : 0)]).sort((a, b) => a[1] - b[1]).map(([p]) => p);
};
const from = byHeight('2026', 0.9);
const to = byHeight('2027', -0.92);
const ends = new Float32Array(COUNT * 4);
const seeds = new Float32Array(COUNT * 4);
for (let i = 0; i < COUNT; i++) {
  ends.set([...from[i], ...to[i]], i * 4);
  seeds.set([(i / COUNT) * (1 - FALL), random(), random(), random()], i * 4);
}
const end = instancedBufferAttribute(new THREE.InstancedBufferAttribute(ends, 4), 'vec4');
const seed = instancedBufferAttribute(new THREE.InstancedBufferAttribute(seeds, 4), 'vec4');
const sand = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
const travel = progress.sub(seed.x).div(FALL).clamp(0, 1);
sand.positionNode = Fn(() => {
  const thick = seed.y.sub(0.5).mul(0.16);
  const slide = smoothstep(0, 0.45, travel); // 목까지 미끄러짐
  const drop = travel.sub(0.42).div(0.58).clamp(0, 1); // 목에서 떨어짐
  const narrow = vec2(seed.z.sub(0.5), seed.w.sub(0.5)).mul(0.045);
  const upper = vec3(mix(end.x, narrow.x, slide), end.y.mul(slide.oneMinus().pow(1.15)), mix(thick, narrow.y, slide));
  const splash = drop.pow(5);
  const lower = vec3(mix(narrow.x, end.z, splash), end.w.mul(drop.mul(drop)), mix(narrow.y, thick, splash));
  const p = mix(upper, lower, smoothstep(0.42, 0.46, travel)).toVar();
  // 뒤집는 동안: 유리 안을 떠도는 먼지가 됨
  const a = seed.y.mul(6.283).add(u.time.mul(seed.z.add(0.5)).mul(1.6));
  const h = seed.w.sub(0.5).mul(2.1);
  const r = seed.z.sqrt().mul(abs(h).mul(0.72).add(0.05));
  const x = cos(a).mul(r);
  const dust = vec3(x.mul(cos(turned)).sub(h.mul(sin(turned))), x.mul(sin(turned)).add(h.mul(cos(turned))), sin(a).mul(r));
  return mix(p, dust, mess);
})();
sand.scaleNode = seed.w.mul(0.007).add(0.0085);
sand.colorNode = Fn(() => {
  const glint = smoothstep(0.985, 1, sin(u.time.mul(1.4).add(seed.y.mul(700)))).mul(1.6);
  const moving = smoothstep(0, 0.1, travel).mul(smoothstep(1, 0.85, travel));
  const warm = mix(vec3(0.95, 0.72, 0.45), vec3(1, 0.93, 0.82), seed.z);
  const old = mix(warm, vec3(0.75, 0.68, 0.62), 0.35); // 지난해는 조금 바랜 빛
  return vec4(mix(old, warm.mul(1.08), smoothstep(0.45, 1, travel)).mul(moving.mul(0.35).add(seed.y.mul(0.35).add(0.68))).add(glint), smoothstep(0.5, 0.3, length(uv().sub(0.5))));
})();
const grains = new THREE.Sprite(sand);
grains.count = COUNT;
grains.frustumCulled = false;
grains.position.y = CENTER; // 유리가 돌아도 글자는 바로 서 있음
grains.renderOrder = 1;
scene.add(grains);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.3, radius: 0.55, threshold: 1, edge: 0.6, grain: 0.035 });

let far = 8;
onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  u.aspect.value = aspect;
  far = fitDistance(camera, 3.4, 4.2);
});
let seconds = 20;
let turning = 0; // 0이면 서 있음, 0..1 뒤집는 중
let rest = 0;
const flip = () => { if (!turning) turning = 1e-4; };
const pointer = createPointer({ up: flip });
$('flip').addEventListener('click', flip);
slider('length', (v) => { seconds = v; });
startLoop(renderer, pipeline, (dt) => {
  u.time.value += dt;
  if (turning) {
    const was = turning;
    turning = Math.min(1, turning + dt / 2.6);
    if (was < 0.5 && turning >= 0.5) progress.value = 0;
    const k = smooth(turning, 0.05, 0.95);
    glass.rotation.z = turned.value = -k * Math.PI;
    glass.position.y = CENTER + Math.sin(k * Math.PI) * 0.22;
    grains.position.y = glass.position.y;
    mess.value = smooth(turning, 0, 0.3) * (1 - smooth(turning, 0.62, 1));
    if (turning === 1) { turning = 0; glass.rotation.z = 0; rest = 0; } // 위아래가 같은 모양이라 그대로 되돌림
  } else {
    progress.value = Math.min(1, progress.value + dt / seconds);
    rest = progress.value >= 1 ? rest + dt : 0;
    if (rest > 9) flip();
  }
  aim(camera, Math.sin(u.time.value * 0.13) * 0.2, far, 2.05, 1.8);
}, pointer);
window.__progress = (v) => { progress.value = v; };
