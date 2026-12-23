import * as THREE from 'three/webgpu';
import { createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { createForest } from './trees.js';
import { createLanterns } from './lanterns.js';

const EYE = 1.55; // 눈높이
const PACE = 0.85; // 걷는 속도(월드/초)

const renderer = await createRenderer();
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 120);
const forest = createForest();
const lanterns = createLanterns();
scene.backgroundNode = forest.fogColor();
scene.add(forest.group, lanterns.group);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.35, radius: 0.7, threshold: 1, edge: 0.42, grain: 0.07 });

onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.fov = aspect < 1 ? 62 : 46;
  camera.updateProjectionMatrix();
});

const ray = new THREE.Raycaster();
/** 화면 좌표(-1..1)가 가리키는 방향으로 distance만큼 떨어진 곳에 등불 */
function light(x, y, distance = 9) {
  camera.updateMatrixWorld();
  ray.setFromCamera(new THREE.Vector2(x, y), camera);
  const p = ray.ray.at(distance, new THREE.Vector3());
  p.y = Math.max(p.y, 0.35);
  lanterns.add(p);
}
const pointer = createPointer({ down: (p) => light(p.x, p.y) });

let speed = 1;
slider('speed', (v) => { speed = v; });
slider('fog', (v) => { forest.u.fog.value = v; });

let walked = 0;
let pace = 1;
let yaw = 0;
let pitch = 0;
startLoop(renderer, pipeline, (dt) => {
  forest.u.time.value += dt;
  pace += (speed - pace) * (1 - Math.exp(-dt * 2));
  const d = pace * PACE * dt;
  walked += d;
  forest.walk(d);
  lanterns.update(dt, d);

  // 시선은 마우스를 천천히 따라가고, 걸음에 맞춰 살짝 흔들림
  const k = 1 - Math.exp(-dt * 1.8);
  yaw += ((pointer.inside ? pointer.x * 0.3 : Math.sin(walked * 0.05) * 0.08) - yaw) * k;
  pitch += ((pointer.inside ? pointer.y * 0.12 : 0) - pitch) * k;
  const sway = Math.min(pace, 1);
  camera.position.set(Math.sin(walked * 2.1) * 0.025 * sway, EYE + Math.abs(Math.sin(walked * 2.1)) * 0.03 * sway, 0);
  camera.rotation.set(pitch + 0.05, -yaw, 0, 'YXZ');
}, pointer);

window.__lantern = light;
