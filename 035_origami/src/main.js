import * as THREE from 'three/webgpu';
import { attribute, screenUV, smoothstep, length, vec2, vec3, mix, uniform, normalFlat, mx_noise_float, abs } from 'three/tsl';
import { $, createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { createCrane, strain, STAGES } from './crane.js';

const FOLDING = 13; // 저절로 다 접히는 데 걸리는 시간
const HOVER = 5; // 다 접힌 뒤 날아가기까지
const AWAY = 7; // 날아가는 시간
const WAIT = 5; // 손을 뗀 뒤 저절로 이어서 접기까지

const renderer = await createRenderer();
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
const wall = mix(vec3(0.25, 0.255, 0.268), vec3(0.05, 0.052, 0.058), smoothstep(0.05, 0.85, length(screenUV.sub(vec2(0.46, 0.4)).mul(vec2(1.15, 1)))));
scene.backgroundNode = wall;
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
const sky = new THREE.HemisphereLight('#f3f6ff', '#8d8a86', 1.5);
const key = new THREE.DirectionalLight('#fff3e2', 3.1);
key.position.set(-2.6, 5.5, 3.2);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -2.4, right: 2.4, top: 2.4, bottom: -2.4, near: 1, far: 14 });
key.shadow.radius = 6;
key.shadow.normalBias = 0.012;
key.shadow.bias = -0.0004;
scene.add(sky, key);

const GROUND = -0.95;
const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30).rotateX(-Math.PI / 2), new THREE.ShadowNodeMaterial({ transparent: true, opacity: 0.4 }));
floor.position.y = GROUND;
floor.receiveShadow = true;
scene.add(floor);

const crane = createCrane();
const uTint = uniform(0);
const paper = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.92, transparent: true });
const sheet = attribute('sheet', 'vec2');
const fiber = mx_noise_float(sheet.mul(vec2(60, 11))).mul(0.014).add(mx_noise_float(sheet.mul(90)).mul(0.016)).add(1);
// 종이 가장자리(|x|+|y| = 1)는 아주 조금 어둡게
const border = smoothstep(0.985, 1, abs(sheet.x).add(abs(sheet.y))).mul(0.12).oneMinus();
paper.colorNode = mix(vec3(0.9, 0.895, 0.88), vec3(0.42, 0.028, 0.022), uTint).mul(fiber).mul(border);
paper.normalNode = normalFlat;
const uFade = uniform(1);
paper.opacityNode = uFade;
const mesh = new THREE.Mesh(crane.geometry, paper);
mesh.castShadow = mesh.receiveShadow = true;
mesh.frustumCulled = false;
const body = new THREE.Group();
body.add(mesh);
scene.add(body);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0, threshold: 2, edge: 0.6, grain: 0.03 });
let reach = 1; // 화면 비율에 맞춘 거리
onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  reach = Math.max(0.86, 1.05 / aspect);
  camera.updateProjectionMatrix();
});

let want = 0;
let fold = 0;
let hands = Infinity; // 마지막으로 직접 접은 뒤 지난 시간
let flight = 0; // 다 접힌 뒤 지난 시간
let yaw = 0;
let spin = 0;
let born = 0; // 새 종이가 나타난 정도
const byHand = (v) => {
  want = THREE.MathUtils.clamp(v, 0, 1);
  hands = 0;
  $('fold').value = want;
};
const pointer = createPointer({
  move: (p, { dx }) => { if (p.down) { spin = dx * 2.4; yaw += spin; } },
  wheel: (d) => { byHand(want + d * 0.00045); },
});
$('fold').addEventListener('input', () => { hands = 0; });
slider('fold', (v) => { want = v; });
slider('tint', (v) => { uTint.value = v; });

const ease = THREE.MathUtils.smootherstep;
let time = 0;
startLoop(renderer, pipeline, (dt) => {
  time += dt;
  hands += dt;
  if (hands > WAIT && want < 1) {
    want = Math.min(1, want + dt / FOLDING);
    $('fold').value = want;
  }
  fold += (want - fold) * (1 - Math.exp(-dt * 7));
  if (want === 1 && fold > 0.9995) fold = 1;
  const done = fold === 1;
  flight = done ? flight + dt : Math.max(0, Math.min(flight, 1) - dt * 1.5);

  // 단계 사이마다 손을 멈추듯 천천히
  const s = Math.min(STAGES - 1e-6, fold * STAGES);
  const shape = done ? 1 : (Math.floor(s) + ease(s % 1, 0.04, 0.96)) / STAGES;
  const beat = ease(flight, 0.4, 2);
  const go = Math.max(0, flight - HOVER) / AWAY;
  const flap = Math.sin(flight * (3.4 + Math.min(go, 0.4) * 5)) * (0.34 + Math.min(go, 0.5) * 0.5) * beat;
  crane.shape(shape, flap);

  // 종이가 작아지는 만큼 다가감
  const close = ease(shape, 0.1, 0.9);
  camera.position.set(0, THREE.MathUtils.lerp(1.9, 1.5, close), THREE.MathUtils.lerp(5.6, 3.7, close)).multiplyScalar(reach);
  camera.lookAt(0, THREE.MathUtils.lerp(-0.12, 0.06, close), 0);

  // 펼친 종이는 바닥 가까이, 접힐수록 떠오름. 다 접히면 날개짓에 맞춰 오르내리다 날아감
  const lift = ease(shape, 0, 0.25);
  const far = go * go;
  body.position.set(far * 4.5, THREE.MathUtils.lerp(GROUND + 0.12, 0.38, lift) - 0.12 * beat * Math.cos(flight * 3.4 - 0.9) * 0.4 + Math.sin(time * 0.8) * 0.02 * lift + far * 1.3, -far * 3);
  body.rotation.set(0, yaw + THREE.MathUtils.lerp(0.35, -0.42, lift) + Math.min(go, 1) * 0.5, beat * 0.08 + Math.min(go, 1) * 0.3);
  uFade.value = Math.min(1 - ease(go, 0.75, 1), 1);
  if (go >= 1) {
    // 새 종이
    want = fold = flight = 0;
    hands = WAIT - 1.5;
    yaw = spin = 0;
    born = 0;
  }
  born = Math.min(1, born + dt / 1.2);
  uFade.value = Math.min(uFade.value, ease(born, 0, 1));
  mesh.castShadow = uFade.value > 0.6;
  if (!pointer.down) {
    spin *= Math.exp(-dt * 4);
    yaw += spin + dt * 0.05;
  }
}, pointer);
window.__fold = (v, t = 1.3) => {
  byHand(v);
  fold = v;
  flight = v === 1 ? t : 0;
  born = 1;
};
window.__strain = strain;
