import * as THREE from 'three/webgpu';
import { screenUV, smoothstep, length, vec2, vec3, mix } from 'three/tsl';
import { createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { createCloth } from './cloth.js';

const renderer = await createRenderer({ webgpuOnly: true });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;

const scene = new THREE.Scene();
scene.backgroundNode = mix(vec3(0.022, 0.023, 0.026), vec3(0.002, 0.002, 0.003), smoothstep(0.0, 0.8, length(screenUV.sub(0.5).mul(vec2(1.3, 1)))));
const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);

// 옆에서 길게 스치는 빛 하나로 주름을 드러내고, 뒤에서 약하게 비춤
const key = new THREE.DirectionalLight('#fff8ee', 3.6);
key.position.set(-6, 3.2, 3.4);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -4.5, right: 4.5, top: 4, bottom: -4, near: 0.5, far: 18 });
key.shadow.radius = 5;
key.shadow.bias = -0.0015;
key.shadow.normalBias = 0.05;
const back = new THREE.DirectionalLight('#c6d4f0', 1.1);
back.position.set(5, 2, -4);
scene.add(key, back, new THREE.HemisphereLight('#aab4c8', '#08080a', 0.22));

const cloth = createCloth();
scene.add(cloth.mesh);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.12, radius: 0.6, threshold: 0.9, edge: 0.5 });

onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.position.set(0, -0.15, Math.max(8.4, 10.5 / aspect));
  camera.lookAt(0, -0.2, 0);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
});

// ---- 마우스: 움직이면 바람, 누르면 천을 잡음 ----
const { u } = cloth;
const ray = new THREE.Raycaster();
const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
const at = (p) => {
  ray.setFromCamera(new THREE.Vector2(p.x, p.y), camera);
  return ray.ray.intersectPlane(plane, new THREE.Vector3());
};
let from = null;
const gust = new THREE.Vector3();
const pointer = createPointer({
  down: (p) => {
    from = at(p);
    u.rayFrom.value.copy(ray.ray.origin);
    u.rayDir.value.copy(ray.ray.direction);
    u.grabMove.value.set(0, 0, 0);
    u.grab.value = 1;
    cloth.pick(renderer);
  },
  move: (p, { dx, dy }) => {
    const now = at(p);
    if (p.down && from) {
      u.grabMove.value.copy(now).sub(from).clampLength(0, 2.4);
      u.grabMove.value.z = u.grabMove.value.length() * 0.35; // 끌수록 앞으로도 당겨짐
    } else {
      u.gustAt.value.copy(now);
      gust.set(dx * 60, dy * 40, -Math.hypot(dx, dy) * 130).clampLength(0, 16);
    }
  },
  up: () => { u.grab.value = 0; },
});
slider('wind', (v) => { u.wind.value = v; });
slider('weight', (v) => { u.weight.value = v; });

let time = 0;
startLoop(renderer, pipeline, (dt) => {
  time += dt;
  gust.multiplyScalar(Math.exp(-dt * 2.2));
  u.gust.value.lerp(gust, 1 - Math.exp(-dt * 10));
  cloth.step(renderer, dt);
  camera.position.x = Math.sin(time * 0.12) * 0.7;
  camera.lookAt(0, -0.2, 0);
}, pointer);

/** 디버그: 가장 멀리 간 점과 잘못된 값의 개수 */
window.__stats = async () => {
  const d = new Float32Array(await renderer.getArrayBufferAsync(cloth.buffer.value));
  let far = 0, bad = 0;
  for (let i = 0; i < d.length; i += 4) {
    const r = Math.hypot(d[i], d[i + 1], d[i + 2]);
    if (!Number.isFinite(r)) bad++;
    else far = Math.max(far, r);
  }
  return { far: +far.toFixed(2), bad };
};
