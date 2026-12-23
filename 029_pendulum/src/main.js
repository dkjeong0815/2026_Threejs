import * as THREE from 'three/webgpu';
import { screenUV, smoothstep, length, vec2, vec3, mix, positionWorld, instancedDynamicBufferAttribute } from 'three/tsl';
import { $, createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { createStudioEnvironment } from './environment.js';
import { createChimes } from './sound.js';

// 60초 동안 맨 앞 추는 24번, 그다음은 25번, 26번 … 흔들리도록 줄 길이를 정함
// → 1분마다 모두가 정확히 한 줄로 돌아옴
const CYCLE = 60;
const FIRST = 24;
const MAX = 24;
const G = 9.8;
const PIVOT = 2.25;
const RADIUS = 0.105;
const lengthOf = (i) => G * (CYCLE / (2 * Math.PI * (FIRST + i))) ** 2;

const renderer = await createRenderer();
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
scene.environment = createStudioEnvironment(renderer);
scene.environmentIntensity = 0.9;
const dark = vec3(0.006, 0.0065, 0.008);
const wall = mix(vec3(0.06, 0.063, 0.07), dark, smoothstep(0.0, 0.75, length(screenUV.sub(vec2(0.5, 0.42)).mul(vec2(1.2, 1)))));
scene.backgroundNode = wall;
const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 40);
const key = new THREE.DirectionalLight('#fff6ea', 3);
key.position.set(-2.4, 6, 1.6);
key.target.position.set(0, 0, -0.6);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -3, right: 3, top: 4, bottom: -4, near: 1, far: 12 });
key.shadow.radius = 4;
key.shadow.normalBias = 0.02;
scene.add(key, key.target);

const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ roughness: 0.55, envMapIntensity: 0.15, transparent: true }));
floor.material.colorNode = vec3(0.12, 0.122, 0.128);
floor.material.opacityNode = smoothstep(6, 0.6, length(positionWorld.xz.add(vec2(0, 0.4)))); // 가장자리는 벽으로 녹아듦
floor.position.y = 0.32;
floor.receiveShadow = true;
scene.add(floor);

// ---- 추와 줄 ----
const flash = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1);
const steel = new THREE.MeshStandardNodeMaterial({ color: '#e9eaee', metalness: 1, roughness: 0.16 });
steel.emissiveNode = vec3(1, 0.93, 0.82).mul(instancedDynamicBufferAttribute(flash, 'float')).mul(1.1);
const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(RADIUS, 48, 32), steel, MAX);
balls.castShadow = true;
balls.frustumCulled = false;
const cords = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicNodeMaterial({ color: '#8b8f98', transparent: true, opacity: 0.55 }));
cords.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage));
cords.frustumCulled = false;
const rails = new THREE.Group();
const railMaterial = new THREE.MeshStandardNodeMaterial({ color: '#16171a', metalness: 0.8, roughness: 0.35 });
for (const side of [-1, 1]) {
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.025, 1), railMaterial);
  rail.position.x = side * 0.09;
  rails.add(rail);
}
scene.add(balls, cords, rails);

let count = 15;
let zOf = () => 0;
slider('count', (v) => {
  count = v;
  const gap = Math.min(0.29, 4.6 / count);
  const depth = gap * (count - 1);
  zOf = (i) => 1.35 - i * gap;
  rails.scale.z = depth + 0.4;
  rails.position.set(0, PIVOT, 1.35 - depth / 2);
  balls.count = count;
  cords.geometry.setDrawRange(0, count * 4);
});

onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  camera.position.set(0, 2.05, Math.max(5.9, 5.2 / aspect + 1.6));
  camera.lookAt(0, 1.18, -0.6);
});

let time = 0;
let swing = 0.46; // 진폭(라디안)
let pull = null; // 끌고 있는 동안의 각도
const angleOf = (p) => THREE.MathUtils.clamp(Math.atan(p.x * camera.aspect * 1.35), -0.75, 0.75);
const pointer = createPointer({
  down: () => { pull = angles[0] ?? 0; },
  up: (p) => {
    const a = angleOf(p);
    swing = Math.abs(a) < 0.06 ? 0.46 : a;
    time = 0;
    pull = null;
  },
});
let chimes = null;
$('sound').addEventListener('click', () => {
  if (chimes) {
    chimes.close();
    chimes = null;
  } else chimes = createChimes();
  $('sound').textContent = chimes ? '소리 끄기' : '소리 켜기';
});

const angles = new Float32Array(MAX);
const matrix = new THREE.Matrix4();
startLoop(renderer, pipeline(), (dt) => {
  if (pull === null) time += dt;
  else pull += (angleOf(pointer) - pull) * (1 - Math.exp(-dt * 9));
  const line = cords.geometry.attributes.position;
  for (let i = 0; i < count; i++) {
    const before = angles[i];
    let a = swing * Math.cos((2 * Math.PI * (FIRST + i) * time) / CYCLE);
    if (pull !== null) a = before + (pull - before) * (1 - Math.exp(-dt * (10 - i * 0.2))); // 뒤쪽 추가 조금 늦게 따라옴
    angles[i] = a;
    flash.array[i] *= Math.exp(-dt * 5);
    if (pull === null && before * a < 0) {
      flash.array[i] = 1;
      chimes?.play(i, Math.min(1, Math.abs(swing) * 2));
    }
    const L = lengthOf(i);
    const x = Math.sin(a) * L;
    const y = PIVOT - Math.cos(a) * L;
    const z = zOf(i);
    balls.setMatrixAt(i, matrix.makeTranslation(x, y, z));
    const up = RADIUS * 0.9;
    line.array.set([-0.09, PIVOT, z, x + Math.sin(-a) * up, y + Math.cos(a) * up, z, 0.09, PIVOT, z, x + Math.sin(-a) * up, y + Math.cos(a) * up, z], i * 12);
  }
  balls.instanceMatrix.needsUpdate = true;
  flash.needsUpdate = true;
  line.needsUpdate = true;
}, pointer);

function pipeline() {
  return createPost(renderer, scene, camera, { strength: 0.16, radius: 0.5, threshold: 0.95, edge: 0.45 }).pipeline;
}
window.__at = (sec) => { time = sec; };
