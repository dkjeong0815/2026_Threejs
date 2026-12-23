import * as THREE from 'three/webgpu';
import { screenUV, smoothstep, length, vec2, vec3, mix } from 'three/tsl';
import { createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { createStudioEnvironment } from './environment.js';
import { createFerro } from './ferro.js';

const renderer = await createRenderer();
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
scene.environment = createStudioEnvironment(renderer);
// 검은 액체의 윤곽이 드러나도록 뒤쪽은 회색으로 은은하게 밝힘
scene.backgroundNode = mix(vec3(0.2, 0.205, 0.215), vec3(0.018, 0.019, 0.021), smoothstep(0.0, 0.72, length(screenUV.sub(vec2(0.5, 0.48)).mul(vec2(1.35, 1)))));

const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
const key = new THREE.DirectionalLight('#ffffff', 3);
key.position.set(-3, 4, 3);
const rim = new THREE.DirectionalLight('#dfe6f2', 2.4);
rim.position.set(3, 1.5, -3);
scene.add(key, rim);

const ferro = createFerro();
scene.add(ferro.mesh);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.2, radius: 0.5, threshold: 1, edge: 0.6 });

onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.position.set(0, 0, Math.max(6.4, 5.2 / aspect));
  camera.updateProjectionMatrix();
});

// 자석: 마우스가 가리키는 쪽. 가만두면 저절로 천천히 돎
const want = new THREE.Vector3(0, 0, 1);
let auto = 0;
const aim = (p) => {
  const x = p.x * camera.aspect * 1.25;
  const y = p.y * 1.25;
  const r = Math.hypot(x, y);
  const s = r > 1 ? 1 / r : 1;
  want.set(x * s, y * s, Math.sqrt(Math.max(0, 1 - Math.min(r, 1) ** 2)) + 0.12).normalize();
};
const { u } = ferro;
let burst = 0;
let burstSpeed = 0;
const pointer = createPointer({
  move: aim,
  down: (p) => {
    aim(p);
    burstSpeed = 7;
    u.ringDir.value.copy(want);
    u.ring.value = 0;
  },
});
let power = 1;
slider('power', (v) => { power = v; });
slider('spikes', (v) => { u.count.value = v; });

let strength = 0;
startLoop(renderer, pipeline, (dt) => {
  u.time.value += dt;
  if (!pointer.inside || pointer.idle > 4) {
    auto += dt;
    want.set(Math.sin(auto * 0.5) * 0.85, Math.sin(auto * 0.83) * 0.5, 0.75).normalize();
  }
  // 액체라서 자석을 한 박자 늦게 따라감
  u.magnet.value.lerp(want, 1 - Math.exp(-dt * 3)).normalize();
  strength += (power * (0.82 + Math.sin(u.time.value * 0.9) * 0.18) - strength) * (1 - Math.exp(-dt * 2.5));
  u.power.value = strength;
  // 솟구침: 감쇠하는 용수철
  burstSpeed += (-burst * 60 - burstSpeed * 5) * dt;
  burst += burstSpeed * dt;
  u.burst.value = Math.max(burst, 0);
  u.ring.value += dt * 2.4;
  ferro.mesh.rotation.y = Math.sin(u.time.value * 0.1) * 0.2;
}, pointer);
