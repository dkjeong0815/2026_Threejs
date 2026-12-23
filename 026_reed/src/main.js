import * as THREE from 'three/webgpu';
import { createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { createWindMap } from './wind.js';
import { createField } from './field.js';

const renderer = await createRenderer();
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 80);
const wind = createWindMap();
const field = createField(wind.map);
scene.backgroundNode = field.background;
scene.add(field.mesh);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.22, radius: 0.7, threshold: 0.9, edge: 0.45, grain: 0.07 });

onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.fov = aspect < 1 ? 48 : 36;
  field.u.aspect.value = aspect;
  field.u.moon.value.set(aspect < 1 ? 0.6 : 0.64, 0.36);
  camera.updateProjectionMatrix();
});

// 마우스가 가리키는 이삭 높이의 땅에 바람을 일으킴
const ray = new THREE.Raycaster();
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.5);
const at = (p) => {
  ray.setFromCamera(new THREE.Vector2(p.x, p.y), camera);
  const hit = ray.ray.intersectPlane(plane, new THREE.Vector3());
  return hit && hit.z > -34 ? hit : null;
};
let last = null;
const pointer = createPointer({
  move: (p) => {
    const now = at(p);
    if (now && last) {
      const d = now.clone().sub(last);
      const far = 1 + -now.z * 0.09; // 먼 곳은 넓게
      const f = Math.min(1, d.length() * 0.7 / far);
      if (f > 0.01) {
        d.normalize().multiplyScalar(f);
        wind.push(now.x, now.z, d.x, d.z, 1.3 * far);
      }
    }
    last = now;
  },
});
slider('wind', (v) => { field.u.wind.value = v; });
slider('density', (v) => field.setDensity(v));

let time = 0;
startLoop(renderer, pipeline, (dt) => {
  time += dt;
  field.u.time.value += dt;
  wind.step(dt);
  camera.position.set(Math.sin(time * 0.09) * 0.25, 1.95 + Math.sin(time * 0.13) * 0.05, 2.2);
  camera.lookAt(camera.position.x * 0.5, 3.0, -10);
  camera.updateMatrixWorld();
}, pointer);
