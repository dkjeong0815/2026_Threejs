// 키네틱 조각 — 천장의 줄 길이를 하나씩 바꿔, 구슬들이 허공에 모양을 그립니다
import * as THREE from 'three/webgpu';
import { screenUV, smoothstep, length, vec2, vec3, mix, positionWorld } from 'three/tsl';
import { createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { createStudioEnvironment } from './environment.js';

const MAX = 30;
const SPAN = 4.2;
const TOP = 3.4;
const HOLD = 11;

/** 모양마다 (가로, 세로, 시간, 바둑판 홀짝) → 높이 */
const SHAPES = [
  (x, z, t) => Math.sin(x * 1.5 + t * 1.1) * 0.42 + Math.sin(z * 1.2 - t * 0.7) * 0.3, // 물결
  (x, z, t, odd) => { // 구체: 홀짝으로 위아래 껍질을 나눠 그림
    const r = 1.6 + Math.sin(t * 0.8) * 0.08;
    const h = r * r - x * x - z * z;
    return h > 0 ? Math.sqrt(h) * (odd ? 1 : -1) : 2.1 + Math.min(0.5, Math.hypot(x, z) * 0.12);
  },
  (x, z, t) => { // 가운데서 퍼지는 파문
    const r = Math.hypot(x, z);
    return (Math.cos(r * 3.4 - t * 2) * 0.75) / (1 + r * 0.75);
  },
  (x, z, t) => (x * Math.cos(t * 0.35) + z * Math.sin(t * 0.35)) * (x * -Math.sin(t * 0.35) + z * Math.cos(t * 0.35)) * 0.36, // 안장
  (x, z, t) => { // 나선 계단
    const a = Math.atan2(z, x) / (Math.PI * 2) + t * 0.08;
    return ((a - Math.floor(a)) * 2 - 1) * 1.15 * Math.min(1, Math.hypot(x, z) * 1.4);
  },
];

const renderer = await createRenderer();
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
scene.environment = createStudioEnvironment(renderer);
scene.backgroundNode = mix(vec3(0.085, 0.088, 0.096), vec3(0.008, 0.0085, 0.01), smoothstep(0, 0.72, length(screenUV.sub(vec2(0.5, 0.48)).mul(vec2(1.15, 1)))));
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
const key = new THREE.DirectionalLight('#fff7ec', 2.6);
key.position.set(1.2, 9, 1.6);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 16 });
key.shadow.normalBias = 0.02;
key.shadow.radius = 5;
scene.add(key);

const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ roughness: 0.6, envMapIntensity: 0.12, transparent: true }));
floor.material.colorNode = vec3(0.16, 0.162, 0.17);
floor.material.opacityNode = smoothstep(5.2, 1.2, length(positionWorld.xz));
floor.position.y = -2.1;
floor.receiveShadow = true;
scene.add(floor);

const steel = new THREE.MeshStandardNodeMaterial({ color: '#eceef2', metalness: 1, roughness: 0.13 });
const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 28, 20), steel, MAX * MAX);
balls.castShadow = true;
balls.frustumCulled = false;
const cords = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicNodeMaterial({ color: '#9a9ea8', transparent: true, opacity: 0.075, depthWrite: false }));
cords.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * MAX * 6), 3).setUsage(THREE.DynamicDrawUsage));
cords.frustumCulled = false;
scene.add(balls, cords);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.16, radius: 0.5, threshold: 0.95, edge: 0.5, grain: 0.04 });

let n = 22;
slider('count', (v) => {
  n = v;
  balls.count = n * n;
  cords.geometry.setDrawRange(0, n * n * 2);
});
let speed = 1;
slider('speed', (v) => { speed = v; });

let far = 12;
onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  far = Math.max(11.8, 14 / aspect);
});

let from = 0;
let to = 0;
let since = 2.5;
function next(k = to + 1) {
  if (since < 1) return; // 바뀌는 중에는 잠시 기다림
  from = to;
  to = k % SHAPES.length;
  since = 0;
}
let yaw = 0.5;
let pitch = 0.16;
let push = 0;
const pointer = createPointer({
  move: (p, { dx, dy }) => {
    if (!p.down) return;
    push = -dx * 1.8;
    yaw += push;
    pitch = THREE.MathUtils.clamp(pitch - dy * 0.9, -0.1, 1.1);
  },
  up: (p) => { if (p.moved < 0.02) next(); },
});

let time = 0;
const matrix = new THREE.Matrix4();
startLoop(renderer, pipeline, (dt) => {
  time += dt * speed;
  since += dt;
  if (since > HOLD && !pointer.down) next();
  const step = SPAN / (n - 1);
  const radius = Math.min(0.11, step * 0.38);
  const line = cords.geometry.attributes.position;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      const x = i * step - SPAN / 2;
      const z = j * step - SPAN / 2;
      const odd = (i + j) & 1;
      // 가운데 구슬부터 차례로 다음 모양으로
      const w = THREE.MathUtils.smootherstep(since - Math.hypot(x, z) * 0.45, 0, 2.4);
      const a = w < 1 ? SHAPES[from](x, z, time, odd) : 0;
      const y = w > 0 ? a + (SHAPES[to](x, z, time, odd) - a) * w : a;
      matrix.makeScale(radius, radius, radius).setPosition(x, y, z);
      balls.setMatrixAt(k, matrix);
      line.array.set([x, TOP, z, x, y + radius, z], k * 6);
    }
  }
  balls.instanceMatrix.needsUpdate = true;
  line.needsUpdate = true;
  if (!pointer.down) {
    yaw += push + dt * 0.06;
    push *= Math.exp(-dt * 4);
  }
  camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(far);
  camera.position.y += 0.1;
  camera.lookAt(0, 0.1, 0);
}, pointer);
window.__shape = (k) => { since = 99; next(k); };
