// 숨은 글자 — 문장을 조각낸 뒤, 조각마다 정해진 한 시점(E)을 향한 직선을 따라 앞뒤로 옮기고 거리만큼 키웁니다.
// E에서 보면 모든 조각이 제자리에 겹쳐 문장이 되고, 다른 곳에서는 흩어져 보입니다.
import * as THREE from 'three/webgpu';
import { Fn, uniform, texture, attribute, positionGeometry, positionWorld, cameraPosition, uv, vec2, vec3, vec4, float, mix, length, smoothstep, screenUV } from 'three/tsl';
import { $, createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { loadFont, writeText } from './text.js';

const COLS = 32;
const ROWS = 11;
const WIDTH = 4.4;
const RATIO = 2.6;
let sentence = '보는 만큼 보인다';

const renderer = await createRenderer();
await loadFont();
const scene = new THREE.Scene();
const paper = mix(vec3(0.86, 0.855, 0.84), vec3(0.56, 0.565, 0.575), smoothstep(0.1, 0.85, length(screenUV.sub(vec2(0.5, 0.46)))));
scene.backgroundNode = paper;
const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 60);

// ---- 조각: 흔들린 격자를 삼각형으로 ----
const H = WIDTH / RATIO;
const grid = [];
for (let j = 0; j <= ROWS; j++) {
  for (let i = 0; i <= COLS; i++) {
    const edge = i === 0 || j === 0 || i === COLS || j === ROWS;
    const wobble = () => (edge ? 0 : (Math.random() - 0.5) * 0.75);
    grid.push([(i + wobble()) / COLS, (j + wobble()) / ROWS]);
  }
}
const position = [];
const st = [];
const depth = [];
const phase = [];
const triangle = (a, b, c) => {
  const k = Math.random() ** 1.25 * (Math.random() < 0.5 ? -0.62 : 1); // 앞으로는 0.62, 뒤로는 1까지
  const r = Math.random() * 6.28;
  for (const i of [a, b, c]) {
    const [s, t] = grid[i];
    position.push((s - 0.5) * WIDTH, (t - 0.5) * H, 0);
    st.push(s, t);
    depth.push(k);
    phase.push(r);
  }
};
for (let j = 0; j < ROWS; j++) {
  for (let i = 0; i < COLS; i++) {
    const a = j * (COLS + 1) + i;
    const [b, c, d] = [a + 1, a + COLS + 1, a + COLS + 2];
    if (Math.random() < 0.5) { triangle(a, b, d); triangle(a, d, c); } else { triangle(a, b, c); triangle(b, d, c); }
  }
}
const geometry = new THREE.BufferGeometry();
geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
geometry.setAttribute('uv', new THREE.Float32BufferAttribute(st, 2));
geometry.setAttribute('depth', new THREE.Float32BufferAttribute(depth, 1));
geometry.setAttribute('phase', new THREE.Float32BufferAttribute(phase, 1));

const u = { eye: uniform(new THREE.Vector3(0, 0, 9)), spread: uniform(1), aligned: uniform(0), time: uniform(0), far: uniform(9), show: uniform(0) };
const map = texture(writeText(sentence, RATIO));
const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, transparent: true, alphaTest: 0.02 });
material.positionNode = Fn(() => {
  // 시선을 따라서만 떠다니므로 E에서는 움직임이 보이지 않음
  const drift = u.time.mul(0.5).add(attribute('phase', 'float')).sin().mul(0.035);
  const k = attribute('depth', 'float').mul(0.52).mul(u.spread).add(drift.mul(u.spread)).add(1);
  return u.eye.add(positionGeometry.sub(u.eye).mul(k));
})();
material.colorNode = Fn(() => {
  const ink = map.sample(uv()).a;
  const gap = length(positionWorld.sub(cameraPosition));
  const haze = smoothstep(u.far.mul(0.62), u.far.mul(1.75), gap).mul(float(1).sub(u.aligned)).mul(0.82); // 멀수록 안개에 묻힘. 문장이 맞으면 고르게
  return vec4(mix(vec3(0.012, 0.012, 0.014), paper, haze), smoothstep(0.35, 0.6, ink).mul(u.show));
})();
const shards = new THREE.Mesh(geometry, material);
shards.frustumCulled = false;
scene.add(shards);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0, threshold: 2, edge: 0.8, grain: 0.03 });

let far = 9;
onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  far = Math.max(6.7, 10 / aspect);
  u.eye.value.set(0, 0, far);
  u.far.value = far;
});
slider('spread', (v) => { u.spread.value = v; });

let shown = 1;
$('text').value = sentence;
$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  sentence = $('text').value.trim() || sentence;
  $('text').blur();
  shown = 0; // 사라진 뒤 새 문장으로
});

// 처음에는 옆에서 시작해 제자리로 다가갔다가 다시 떠남
let yaw = 1.05;
let pitch = 0.3;
let time = 0;
let auto = 0;
const pointer = createPointer({
  move: (p, { dx, dy }) => {
    if (!p.down) return;
    yaw -= dx * 1.5;
    pitch = THREE.MathUtils.clamp(pitch - dy * 1.1, -1.1, 1.1);
  },
});
const PERIOD = 20;
const ease = (x) => x * x * x * (x * (x * 6 - 15) + 10);
function tour(t) {
  // 0..1: 멀리 → 제자리(머무름) → 반대쪽 멀리
  const k = (t / PERIOD) % 1;
  const side = Math.floor(t / PERIOD) % 2 ? -1 : 1;
  const away = k < 0.42 ? 1 - ease(k / 0.42) : k < 0.68 ? 0 : ease((k - 0.68) / 0.32);
  return [away * 1.05 * side * (k < 0.5 ? 1 : -1), away * 0.32 * Math.cos(Math.floor(t / PERIOD + 0.5) * 2.1)];
}
startLoop(renderer, pipeline, (dt) => {
  u.time.value += dt;
  if (!pointer.down && pointer.idle > 7) {
    time += dt;
    auto = Math.min(1, auto + dt / 4);
    const [a, b] = tour(time);
    const k = 1 - Math.exp(-dt * (0.4 + auto * 5));
    yaw += (a - yaw) * k;
    pitch += (b - pitch) * k;
  } else {
    auto = 0;
    // 제자리 가까이에서 손을 놓으면 살며시 맞춰 줌
    if (!pointer.down && Math.hypot(yaw, pitch) < 0.14) {
      const k = Math.exp(-dt * 3);
      yaw *= k;
      pitch *= k;
    }
  }
  u.aligned.value = 1 - THREE.MathUtils.smoothstep(Math.hypot(yaw, pitch), 0.004, 0.11);
  u.show.value = THREE.MathUtils.clamp(u.show.value + (shown ? dt : -dt) / 0.7, 0, 1);
  if (!shown && u.show.value === 0) {
    map.value.dispose();
    map.value = writeText(sentence, RATIO);
    shown = 1;
  }
  camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(far);
  camera.lookAt(0, 0, 0);
}, pointer);
window.__look = (a, b = 0) => { yaw = a; pitch = b; pointer.idle = 0; };
