import * as THREE from 'three/webgpu';
import { Fn, vec2, vec3, float, positionWorld, normalWorld, length, smoothstep, mix, max, dot, normalize, exp, mx_noise_float } from 'three/tsl';
import { createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { createWater } from './water.js';

const BALL = { x: 1.5, y: 0.85, z: -0.7, r: 0.85 };

const renderer = await createRenderer();
renderer.setClearColor(0x000000, 0);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
const deep = vec3(0.045, 0.075, 0.095);
scene.backgroundNode = deep;
const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
const water = createWater();
const { u } = water;

// 높이 y의 점에 닿는 빛은 기울어진 만큼 옆에서 옴
const lightAt = (p) => water.light(p.xz.add(u.sun.mul(p.y)));
const toSun = normalize(vec3(u.sun.x.negate(), 1, u.sun.y.negate()));
const center = vec3(BALL.x, BALL.y, BALL.z);

const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshBasicNodeMaterial());
floor.material.colorNode = Fn(() => {
  const p = positionWorld.toVar();
  // 공의 그림자와 바닥에 닿은 자리의 어두움
  const d = center.sub(p);
  const off = length(d.sub(toSun.mul(dot(d, toSun))));
  const shadow = smoothstep(BALL.r * 0.86, BALL.r * 1.12, off);
  const near = length(p.xz.sub(vec2(BALL.x, BALL.z)));
  const contact = float(1).sub(exp(near.mul(near).mul(-1.5)).mul(0.62));
  // 물을 지나 보이는 바닥은 살짝 일렁임
  const wobble = p.xz.add(water.slope(p.xz).mul(0.16));
  const c = water.light(wobble).mul(shadow);
  const stone = mx_noise_float(p.xz.mul(1.3)).mul(0.03).add(mx_noise_float(p.xz.mul(34)).mul(0.018)).add(1);
  const col = vec3(0.86, 0.9, 0.92).mul(stone).mul(c.mul(vec3(0.47, 0.475, 0.455)).add(vec3(0.115, 0.16, 0.185).mul(contact)));
  return mix(col, deep, smoothstep(2.5, 10, length(p.xz.sub(vec2(0, 0.5)))));
})();
const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL.r, 96, 64), new THREE.MeshBasicNodeMaterial());
ball.position.set(BALL.x, BALL.y, BALL.z);
ball.material.colorNode = Fn(() => {
  const n = normalize(normalWorld);
  const direct = max(dot(n, toSun), 0);
  const c = lightAt(positionWorld).mul(direct);
  const sky = n.y.mul(0.5).add(0.5);
  const bounce = smoothstep(0.3, -1, n.y).mul(smoothstep(0, 0.9, positionWorld.y)).mul(0.16);
  return vec3(0.9, 0.92, 0.93).mul(c.mul(vec3(0.62, 0.62, 0.59)).add(vec3(0.13, 0.18, 0.205).mul(sky.mul(0.9).add(0.1))).add(vec3(0.8, 0.9, 0.95).mul(bounce)));
})();
scene.add(floor, ball);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.22, radius: 0.6, threshold: 0.85, edge: 0.5, grain: 0.05 });

onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.position.set(0, 7.2, Math.max(8.2, 8 / aspect ** 0.5));
  camera.lookAt(0, 0, -0.1);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
});

const ray = new THREE.Raycaster();
const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const at = (p) => {
  ray.setFromCamera(new THREE.Vector2(p.x, p.y), camera);
  return ray.ray.intersectPlane(ground, new THREE.Vector3());
};
let last = null;
const pointer = createPointer({
  down: (p) => {
    const hit = at(p);
    if (hit) water.drop(hit.x, hit.z, 0.42);
  },
  move: (p) => {
    const hit = at(p);
    if (!hit) return;
    if (last && hit.distanceTo(last) < 0.55) return;
    if (last) water.drop(hit.x, hit.z, 0.16);
    last = hit;
  },
});
slider('wave', (v) => { u.wave.value = v; });
slider('depth', (v) => { u.depth.value = v; });

let rain = 2;
startLoop(renderer, { render: () => { water.render(renderer); pipeline.render(); } }, (dt) => {
  water.step(dt);
  // 가만두면 이따금 물방울 하나
  rain -= dt;
  if (rain < 0) {
    rain = 3.5 + Math.random() * 4;
    if (pointer.idle > 3) water.drop((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 5, 0.26);
  }
}, pointer);
