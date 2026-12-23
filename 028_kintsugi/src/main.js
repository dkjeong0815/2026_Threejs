import * as THREE from 'three/webgpu';
import { screenUV, smoothstep, length, vec2, vec3, mix, positionWorld } from 'three/tsl';
import { createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { createStudioEnvironment } from './environment.js';
import { createBowl } from './bowl.js';

const FLOAT = 2.6; // 깨진 조각이 떠 있는 시간
const FLOW = 3.2; // 금이 이음선을 채우는 시간
const KEEP = 15; // 가만두면 이만큼 뒤에 저절로 다시 깨짐

const renderer = await createRenderer();
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
scene.environment = createStudioEnvironment(renderer);
scene.environmentIntensity = 1.1;
const wall = mix(vec3(0.13, 0.132, 0.138), vec3(0.012, 0.0125, 0.014), smoothstep(0.02, 0.8, length(screenUV.sub(vec2(0.5, 0.45)).mul(vec2(1.25, 1)))));
scene.backgroundNode = wall;
const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 40);
const key = new THREE.DirectionalLight('#fff1df', 3.2);
key.position.set(-2.6, 4.6, 2.2);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 12 });
key.shadow.radius = 5;
key.shadow.normalBias = 0.02;
scene.add(key);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(30, 30).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ roughness: 0.6, transparent: true, envMapIntensity: 0.25 }));
floor.material.colorNode = vec3(0.085, 0.086, 0.09);
floor.material.opacityNode = smoothstep(4.2, 0.6, length(positionWorld.xz));
floor.receiveShadow = true;
scene.add(floor);
const bowl = createBowl();
scene.add(bowl.group);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.14, radius: 0.5, threshold: 0.9, edge: 0.5, grain: 0.05 });
onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.position.set(0, 3.1, 5.4).multiplyScalar(Math.max(1, 1.15 / aspect));
  camera.lookAt(0, 0.56, 0);
  camera.updateProjectionMatrix();
});

let pieces = 12;
let phase = 'rest'; // rest → apart → join → flow → rest
let clock = 0;
let spin = 0;
/** 이미 이어진 그릇을 새 선을 따라 깨뜨림 */
function shatter() {
  if (phase === 'rest') bowl.split(pieces);
  phase = 'apart';
  clock = 0;
  bowl.u.heal.value = 0;
  const order = bowl.shards.slice(0, bowl.u.count.value).sort((a, b) => a.center.y - b.center.y); // 바닥 조각부터 돌아옴
  order.forEach((s, i) => { s.delay = (i / order.length) * 2.4; });
}
const pointer = createPointer({
  move: (p, { dx }) => { if (p.down) spin = dx * 2.6; if (p.down) bowl.group.rotation.y += dx * 2.6; },
  up: (p) => { if (p.moved < 0.02) shatter(); },
});
slider('pieces', (v) => {
  pieces = v;
  if (phase === 'rest') bowl.split(pieces);
});
slider('gold', (v) => { bowl.u.gold.value = v; });

const q = new THREE.Quaternion();
const at = new THREE.Vector3();
const one = new THREE.Vector3(1, 1, 1);
const back = new THREE.Matrix4();
let time = 0;
startLoop(renderer, pipeline, (dt) => {
  time += dt;
  clock += dt;
  let joined = true;
  for (const s of bowl.shards) {
    if (!s.mesh.visible) continue;
    const out = phase === 'apart' || (phase === 'join' && clock < s.delay);
    // 터질 때는 빠르게, 돌아올 때는 부드러운 용수철로
    const stiff = out ? 26 : 9;
    const damp = out ? 10.2 : 6.2;
    s.v += ((out ? 1 : 0) - s.k) * stiff * dt - s.v * damp * dt;
    s.k += s.v * dt;
    if (!out && Math.abs(s.k) < 0.0015 && Math.abs(s.v) < 0.01) s.k = s.v = 0;
    if (s.k !== 0) joined = false;
    const drift = s.k * 0.045;
    at.copy(s.center).addScaledVector(s.out, s.k);
    at.y += Math.sin(time * 1.1 + s.spin * 9) * drift;
    q.setFromAxisAngle(s.axis, s.k * s.spin + Math.sin(time * 0.6 + s.spin * 5) * drift);
    s.mesh.matrix.compose(at, q, one).multiply(back.makeTranslation(-s.center.x, -s.center.y, -s.center.z));
    s.mesh.matrixWorldNeedsUpdate = true;
  }
  if (phase === 'apart' && clock > FLOAT) {
    phase = 'join';
    clock = 0;
  } else if (phase === 'join' && joined && clock > 1) {
    phase = 'flow';
    clock = 0;
  } else if (phase === 'flow') {
    bowl.u.heal.value = Math.min(1, clock / FLOW);
    if (clock > FLOW) phase = 'rest';
  } else if (phase === 'rest' && clock > FLOW + KEEP && pointer.idle > 6) shatter();
  if (!pointer.down) {
    spin *= Math.exp(-dt * 3);
    bowl.group.rotation.y += spin * dt * 10 + dt * 0.09;
  }
}, pointer);
