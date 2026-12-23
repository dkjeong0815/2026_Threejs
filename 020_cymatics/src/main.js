import * as THREE from 'three/webgpu';
import { $, createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { createPlate, MODES } from './plate.js';
import { createTone, openMic } from './sound.js';

const IDLE = 7; // 조작이 없으면 저절로 다음 음으로
const HOLD = 9;

const renderer = await createRenderer();
const scene = new THREE.Scene();
scene.background = new THREE.Color('#030304');
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 30);
const light = new THREE.DirectionalLight('#ffffff', 2.4);
light.position.set(-2, 3, -3);
scene.add(light, new THREE.HemisphereLight('#a8b4cc', '#000000', 0.5));
const plate = createPlate();
scene.add(plate.group);
await plate.init(renderer);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.18, radius: 0.5, threshold: 0.75, edge: 0.45 });

let distance = 5;
onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  distance = Math.max(4.7, 5.6 / aspect);
  camera.updateProjectionMatrix();
});

let mode = 3;
let held = 0;
let tone = null;
let mic = null;
function play(i, byUser = true) {
  held = 0;
  if (i !== mode) plate.setMode(i);
  mode = i;
  $('pitch').value = i;
  tone?.set(i);
  if (byUser) pointer.idle = 0;
}

const ray = new THREE.Raycaster();
const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const kick = (p, power) => {
  ray.setFromCamera(new THREE.Vector2(p.x, p.y), camera);
  const hit = ray.ray.intersectPlane(ground, new THREE.Vector3());
  if (!hit) return;
  plate.u.kickAt.value.set(hit.x, hit.z);
  plate.u.kick.value = Math.max(plate.u.kick.value, power);
};
const pointer = createPointer({
  down: (p) => kick(p, 1),
  move: (p) => { if (p.down) kick(p, 0.5); },
});
slider('pitch', (v) => { if (v !== mode) play(v); });
addEventListener('keydown', (e) => {
  const n = Number(e.key);
  if (n >= 1 && n <= 9 && !e.ctrlKey && !e.metaKey && !e.altKey) play(n - 1);
});

$('sound').addEventListener('click', () => {
  if (tone) {
    tone.close();
    tone = null;
  } else {
    tone = createTone();
    tone.set(mode);
  }
  $('sound').textContent = tone ? '소리 끄기' : '소리 켜기';
});
$('mic').addEventListener('click', async () => {
  if (mic) {
    mic.close();
    mic = null;
    $('mic').textContent = '마이크 켜기';
    return;
  }
  try {
    $('mic').textContent = '권한 요청 중…';
    mic = await openMic();
    $('mic').textContent = '마이크 끄기';
  } catch (err) {
    console.warn('마이크를 열 수 없습니다', err);
    $('mic').textContent = '마이크 권한 없음';
  }
});

let time = 0;
startLoop(renderer, pipeline, (dt) => {
  time += dt;
  held += dt;
  let amp = 1;
  if (mic) {
    const { level, mode: heard } = mic.read();
    amp = Math.min(1.6, level * 2.2);
    if (level > 0.15 && heard !== mode && held > 0.35) play(heard);
  } else if (pointer.idle > IDLE && held > HOLD) {
    play((mode + 1) % MODES.length, false);
  }
  plate.u.amp.value += (amp - plate.u.amp.value) * (1 - Math.exp(-dt * 8));
  plate.step(renderer, dt);

  const turn = Math.PI / 4 + Math.sin(time * 0.07) * 0.35;
  camera.position.set(Math.sin(turn) * distance * 0.66, distance * 0.75, Math.cos(turn) * distance * 0.66);
  camera.lookAt(0, -0.08, 0);
  camera.updateMatrixWorld();
}, pointer);

window.__mode = (i) => play(i);
