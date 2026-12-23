import * as THREE from 'three/webgpu';
import { Fn, uv, vec3, vec4, float, uniform, smoothstep, exp, length, instanceIndex, step, instancedDynamicBufferAttribute, hash, sqrt, cos, sin, cameraPosition } from 'three/tsl';
import { $, createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { Galaxies, PER, SLOTS } from './galaxies.js';

const PACE = 0.55; // 현실 1초에 흐르는 우주의 시간
const LIFE = 44; // 이만큼 지나면 처음으로

const renderer = await createRenderer({ antialias: false });
const scene = new THREE.Scene();
scene.background = new THREE.Color(0.0012, 0.0014, 0.0024);
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
const sim = new Galaxies();
const uStars = uniform(PER);
const uFade = uniform(0);

// ---- 은하의 별 ----
const positions = new THREE.InstancedBufferAttribute(sim.position, 3);
const colors = new THREE.InstancedBufferAttribute(sim.color, 4);
const material = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending });
const tint = instancedDynamicBufferAttribute(colors, 'vec4');
const shown = step(float(instanceIndex.mod(PER)), uStars); // 별 수를 줄이면 은하마다 고르게 줄임
const place = instancedDynamicBufferAttribute(positions, 'vec3');
const near = smoothstep(1.2, 5, length(place.sub(cameraPosition))); // 눈앞을 스치는 별은 작고 흐리게
material.positionNode = place;
material.scaleNode = tint.w.mul(0.03).mul(shown).mul(near.mul(0.75).add(0.25));
material.colorNode = Fn(() => {
  const d = length(uv().sub(0.5)).mul(2);
  return vec4(tint.rgb.mul(exp(d.mul(d).mul(-5))).mul(smoothstep(1, 0.7, d)).mul(uFade).mul(0.3), 1);
})();
const stars = new THREE.Sprite(material);
stars.count = PER * SLOTS;
stars.frustumCulled = false;
scene.add(stars);

// ---- 먼 배경의 별 ----
const h = (n) => hash(instanceIndex.add(n));
const far = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending });
const y = h(0).mul(2).sub(1);
const ring = sqrt(float(1).sub(y.mul(y)));
far.positionNode = vec3(cos(h(3000).mul(6.2832)).mul(ring), y, sin(h(3000).mul(6.2832)).mul(ring)).mul(90);
far.scaleNode = h(6000).pow(6).mul(0.34).add(0.12);
far.colorNode = vec4(vec3(0.8, 0.87, 1).mul(smoothstep(0.5, 0, length(uv().sub(0.5)))).mul(h(9000).pow(3).mul(0.5).add(0.05)), 1);
const sky = new THREE.Sprite(far);
sky.count = 1300;
sky.frustumCulled = false;
scene.add(sky);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.38, radius: 0.8, threshold: 0.5, edge: 0.5, grain: 0.05 });

let distance = 8;
onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  distance = Math.max(9.6, 11.5 / aspect);
});

let yaw = 0.5;
let pitch = 0.85;
const spin = new THREE.Vector2();
const ray = new THREE.Raycaster();
const pointer = createPointer({
  move: (p, { dx, dy }) => {
    if (!p.down) return;
    spin.set(-dx * 1.8, -dy * 1.2);
    yaw += spin.x;
    pitch = THREE.MathUtils.clamp(pitch + spin.y, -1.45, 1.45);
  },
  up: (p) => { if (p.moved < 0.02) spawn(p); },
  wheel: (d) => { zoom = THREE.MathUtils.clamp(zoom * Math.exp(d * 0.0008), 0.45, 1.8); },
});
let zoom = 1;
/** 누른 자리에 작은 은하를 놓아 가운데로 떨어뜨림 */
function spawn(p) {
  ray.setFromCamera(new THREE.Vector2(p.x, p.y), camera);
  const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()), new THREE.Vector3());
  const at = ray.ray.intersectPlane(plane, new THREE.Vector3());
  if (!at) return;
  const pull = Math.sqrt(3 / Math.max(at.length(), 1.2));
  const side = new THREE.Vector3().crossVectors(at, plane.normal).normalize();
  const drift = at.clone().normalize().multiplyScalar(-pull * 0.55).addScaledVector(side, pull * 0.55);
  sim.add(2, at, drift, new THREE.Euler(Math.random() * 3, 0, Math.random() * 3), 0.6, 1.1);
  sim.age = Math.min(sim.age, LIFE * PACE * 0.4);
}
slider('stars', (v) => {
  sim.stars = Math.round(v * PER);
  uStars.value = sim.stars;
});
let pace = 1;
slider('speed', (v) => { pace = v; });
let ending = false;
$('reset').addEventListener('click', () => { ending = true; });

startLoop(renderer, pipeline, (dt) => {
  sim.update(dt * PACE * pace);
  if (sim.age > LIFE * PACE) ending = true;
  uFade.value = THREE.MathUtils.clamp(uFade.value + (ending ? -dt / 1.2 : dt / 1.5), 0, 1);
  if (ending && uFade.value === 0) {
    ending = false;
    sim.reset();
  }
  positions.needsUpdate = true;
  if (sim.fresh) {
    colors.needsUpdate = true;
    sim.fresh = false;
  }
  if (!pointer.down) {
    yaw += spin.x + dt * 0.035;
    spin.multiplyScalar(Math.exp(-dt * 4));
  }
  const d = distance * zoom;
  camera.position.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(d);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
}, pointer);
