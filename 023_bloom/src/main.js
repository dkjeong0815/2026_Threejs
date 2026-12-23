import * as THREE from 'three/webgpu';
import { $, createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { createFlower } from './flower.js';

const IDLE = 6; // 조작 후 이 시간(초)이 지나면 저절로 피고 짐
const CYCLE = 34;

const renderer = await createRenderer();
const scene = new THREE.Scene();
scene.background = new THREE.Color('#020304');
const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
const flower = createFlower();
scene.add(flower.group);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.22, radius: 0.6, threshold: 0.75, edge: 0.6, grain: 0.07 });

let distance = 6.4;
onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  distance = Math.max(6.4, 5.6 / aspect);
});

let target = 0.7;
let phase = 0.55; // 자동으로 피고 지는 주기 안의 위치
let auto = true;
const set = (v) => {
  auto = false;
  target = THREE.MathUtils.clamp(v, 0, 1);
  $('open').value = target;
};
const pointer = createPointer({
  up: (p) => { if (p.moved < 0.02) flower.drop(); },
  wheel: (delta) => set(target + delta * 0.0005),
});
slider('open', (v) => { target = v; });
$('open').addEventListener('input', () => { auto = false; pointer.idle = 0; });
slider('petals', (v) => { flower.u.count.value = v; });

const curve = (p) => THREE.MathUtils.smootherstep(Math.sin(p * Math.PI * 2) * 0.5 + 0.5, 0.02, 0.8);
let spin = 0;
let tilt = 0.5;
startLoop(renderer, pipeline, (dt) => {
  if (!auto && pointer.idle > IDLE) {
    auto = true;
    phase = Math.asin(THREE.MathUtils.clamp(target * 1.5 - 0.9, -0.99, 0.99)) / (Math.PI * 2); // 지금 핀 정도에서 이어서
  }
  if (auto) {
    phase += dt / CYCLE;
    target = curve(phase);
    $('open').value = target;
  }
  flower.u.open.value += (target - flower.u.open.value) * (1 - Math.exp(-dt * 1.6));
  flower.update(dt);

  // 천천히 도는 카메라. 마우스 높이로 내려다보는 각도
  spin += dt * 0.09;
  tilt += ((pointer.inside ? 0.5 + pointer.y * 0.45 : 0.5) - tilt) * (1 - Math.exp(-dt * 1.5));
  camera.position.set(Math.sin(spin) * Math.cos(tilt) * distance, 0.45 + Math.sin(tilt) * distance, Math.cos(spin) * Math.cos(tilt) * distance);
  camera.lookAt(0, 0.25, 0);
}, pointer);

window.__open = (v) => { set(v); pointer.idle = -1e9; flower.u.open.value = v; };
window.__drop = () => flower.drop();
