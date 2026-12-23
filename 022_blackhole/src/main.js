import * as THREE from 'three/webgpu';
import { createRenderer, createPost, createPointer, fullscreen, onResize, slider, startLoop } from './stage.js';
import { createHole } from './hole.js';

const renderer = await createRenderer({ antialias: false });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
const hole = createHole();
const { u } = hole;
scene.add(fullscreen(hole.node));
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.2, radius: 0.55, threshold: 0.9, edge: 0.4, grain: 0.06 });

let portrait = 1;
onResize(renderer, (aspect) => {
  u.aspect.value = aspect;
  portrait = aspect < 1 ? aspect : 1;
  u.zoom.value = 1.9 * Math.max(portrait, 0.55);
});

// ---- 끌면 궤도를 돌고, 스크롤로 다가감 ----
let turn = 0.4;
let lift = 0.13; // 원반 면에서 올라온 각도
let dist = 17;
const want = { turn, lift, dist };
const pointer = createPointer({
  move: (p, { dx, dy }) => {
    if (!p.down) return;
    want.turn -= dx * 1.6;
    want.lift = THREE.MathUtils.clamp(want.lift - dy * 1.1, -1.45, 1.45);
  },
  wheel: (delta) => { want.dist = THREE.MathUtils.clamp(want.dist * Math.exp(delta * 0.0008), 6, 28); },
});
slider('disk', (v) => { u.disk.value = v; });
slider('quality', (v) => {
  u.steps.value = Math.round(80 + 130 * v);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5) * (0.4 + 0.6 * v));
});

const eye = new THREE.Vector3();
startLoop(renderer, pipeline, (dt) => {
  u.time.value += dt;
  if (!pointer.down) want.turn += dt * 0.025;
  const k = 1 - Math.exp(-dt * 4);
  turn += (want.turn - turn) * k;
  lift += (want.lift - lift) * k;
  dist += (want.dist - dist) * k;
  eye.set(Math.sin(turn) * Math.cos(lift), Math.sin(lift), Math.cos(turn) * Math.cos(lift));
  u.eye.value.copy(eye).multiplyScalar(dist);
  u.front.value.copy(eye).negate();
  // 살짝 기울인 구도
  const roll = 0.12;
  const right = new THREE.Vector3(Math.cos(turn), 0, -Math.sin(turn));
  const up = new THREE.Vector3().crossVectors(right, u.front.value);
  u.right.value.copy(right).multiplyScalar(Math.cos(roll)).addScaledVector(up, Math.sin(roll));
  u.up.value.copy(up).multiplyScalar(Math.cos(roll)).addScaledVector(right, -Math.sin(roll));
}, pointer);
