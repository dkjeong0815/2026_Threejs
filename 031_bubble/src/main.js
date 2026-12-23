import * as THREE from 'three/webgpu';
import { screenUV, smoothstep, length, vec2, vec3, mix } from 'three/tsl';
import { createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { createBubble } from './bubble.js';

const REST = 2.4; // 터진 뒤 새 방울이 생기기까지

const renderer = await createRenderer();
const scene = new THREE.Scene();
scene.backgroundNode = mix(vec3(0.03, 0.033, 0.04), vec3(0.002, 0.002, 0.003), smoothstep(0, 0.75, length(screenUV.sub(vec2(0.5, 0.47)).mul(vec2(1.3, 1)))));
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
const bubble = createBubble();
const { u } = bubble;
scene.add(bubble.group);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.16, radius: 0.6, threshold: 0.8, edge: 0.55, grain: 0.06 });
onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.position.set(0, 0, Math.max(6.2, 5.2 / aspect));
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
});

const ray = new THREE.Raycaster();
const ball = new THREE.Sphere();
/** 화면의 점이 방울에 닿으면 그 방향, 아니면 null */
function touch(p) {
  if (u.pop.value >= 0) return null;
  ray.setFromCamera(new THREE.Vector2(p.x, p.y), camera);
  ball.center.copy(bubble.group.position);
  ball.radius = bubble.group.scale.x;
  const hit = ray.ray.intersectSphere(ball, new THREE.Vector3());
  return hit && hit.sub(bubble.group.position).normalize().applyQuaternion(bubble.group.quaternion.clone().invert());
}
let inside = false;
const push = new THREE.Vector3();
const pointer = createPointer({
  move: (p, { dx, dy }) => {
    const hit = touch(p);
    const fast = Math.hypot(dx, dy);
    if (hit && (!inside || fast > 0.05)) {
      u.pokeAt.value.copy(hit);
      u.poke.value = Math.min(1, u.poke.value * 0.5 + 0.35 + fast * 3);
      u.pokeTime.value = 0;
      push.x += dx * 1.4;
      push.y += dy * 1.4;
    }
    inside = !!hit;
  },
  up: (p) => {
    const hit = p.moved < 0.03 && touch(p);
    if (hit) pop(hit);
  },
});
function pop(dir) {
  u.popAt.value.copy(dir);
  u.pop.value = 0;
}

let size = 1;
slider('film', (v) => { u.film.value = v; });
slider('size', (v) => { size = v; });

let time = 0;
let grown = 0.75; // 새 방울이 부풀어 오른 정도
startLoop(renderer, pipeline, (dt) => {
  time += dt;
  u.time.value += dt;
  u.pokeTime.value += dt;
  u.poke.value *= Math.exp(-dt * 1.5);
  if (u.pop.value >= 0) {
    u.pop.value += dt;
    if (u.pop.value > REST) {
      u.pop.value = -1;
      grown = 0;
      u.poke.value = 0;
      push.set(0, 0, 0);
    }
  } else grown += (1 - grown) * (1 - Math.exp(-dt * 1.1));
  bubble.film.visible = u.pop.value < 0.35;
  bubble.drops.visible = u.pop.value >= 0;
  bubble.group.scale.setScalar(Math.max(0.001, grown * size * 1.12));
  push.multiplyScalar(Math.exp(-dt * 0.7));
  bubble.group.position.set(Math.sin(time * 0.31) * 0.22 + push.x, Math.sin(time * 0.47) * 0.13 + push.y + (1 - grown) * -0.5, 0);
  bubble.group.rotation.y = Math.sin(time * 0.1) * 0.4;
}, pointer);
window.__pop = () => pop(new THREE.Vector3(-0.4, 0.5, 0.75).normalize());
