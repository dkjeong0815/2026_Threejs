import * as THREE from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { vec2, vec3, mix, smoothstep, length, positionWorld, screenUV } from 'three/tsl';
import { $, createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';
import { Chain, MAX, SIZE } from './chain.js';

const renderer = await createRenderer();
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
const scene = new THREE.Scene();
const wall = mix(vec3(0.5, 0.5, 0.505), vec3(0.2, 0.202, 0.21), smoothstep(0.05, 0.8, length(screenUV.sub(vec2(0.5, 0.45)))));
scene.backgroundNode = wall;
const camera = new THREE.PerspectiveCamera(28, 1, 0.5, 80);
scene.add(new THREE.HemisphereLight('#f4f6fb', '#747475', 1.5));
const sun = new THREE.DirectionalLight('#fff9f2', 3.1);
sun.position.set(-6, 8, -3.5);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 1, far: 24 });
sun.shadow.normalBias = 0.015;
sun.shadow.radius = 3;
scene.add(sun);

const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ roughness: 0.95, transparent: true }));
floor.material.colorNode = vec3(0.42, 0.42, 0.425);
floor.material.opacityNode = smoothstep(9, 4, length(positionWorld.xz));
floor.receiveShadow = true;
scene.add(floor);

// 넘어지는 쪽 아래 모서리가 회전축이 되도록 원점을 옮긴 도미노
const box = new RoundedBoxGeometry(SIZE.w, SIZE.h, SIZE.t, 2, 0.012).translate(0, SIZE.h / 2, -SIZE.t / 2);
const dominoes = new THREE.InstancedMesh(box, new THREE.MeshStandardMaterial({ roughness: 0.42 }), MAX);
dominoes.castShadow = dominoes.receiveShadow = true;
dominoes.frustumCulled = false;
scene.add(dominoes);
const color = new THREE.Color();
for (let i = 0; i < MAX; i++) dominoes.setColorAt(i, color.set('#fff'));

// 손으로 그리는 동안 보이는 길
const trail = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicNodeMaterial({ color: '#111', transparent: true, opacity: 0.55 }));
trail.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(600 * 3), 3));
trail.frustumCulled = false;
trail.visible = false;
scene.add(trail);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0, threshold: 2, edge: 0.6, grain: 0.03 });

const chain = new Chain();
let gap = 1;
let path = null;
let wait = 0;
let state = 'ready';
function spiral() {
  const points = [];
  for (let k = 0; k <= 200; k++) {
    const s = k / 200;
    const a = s * Math.PI * 2 * 3.35 + 0.4;
    const r = 3.05 - s * 2.5;
    points.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r));
  }
  return points;
}
function lay(points) {
  path = points;
  chain.lay(points, 0.19 * gap);
  dominoes.count = chain.places.length;
  // 흰색에서 먹색으로 이어지는 그라디언트
  for (let i = 0; i < chain.places.length; i++) {
    const s = i / Math.max(1, chain.places.length - 1);
    const v = THREE.MathUtils.lerp(0.92, 0.018, s ** 0.75);
    dominoes.setColorAt(i, color.setRGB(v, v, v * 1.01));
  }
  dominoes.instanceColor.needsUpdate = true;
  wait = 0;
  state = 'ready';
}
slider('gap', (v) => { gap = v; lay(path ?? spiral()); });
$('reset').addEventListener('click', () => lay(spiral()));
$('stand').addEventListener('click', () => { chain.stand(); state = 'rising'; });

onResize(renderer, (aspect) => {
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  const far = Math.max(14.5, 17 / aspect);
  camera.position.set(0, far * 0.74, far * 0.67);
  camera.lookAt(0, 0, 0.15);
  camera.updateMatrixWorld();
});

const ray = new THREE.Raycaster();
const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hit = new THREE.Vector3();
const locate = (p) => {
  ray.setFromCamera(new THREE.Vector2(p.x, p.y), camera);
  return ray.ray.intersectPlane(ground, hit);
};
let drawn = [];
const pointer = createPointer({
  down: (p) => { drawn = locate(p) ? [hit.clone()] : []; },
  move: (p) => {
    if (!p.down || !drawn.length || !locate(p) || hit.distanceTo(drawn.at(-1)) < 0.16 || drawn.length > 590) return;
    drawn.push(hit.clone());
    drawn.forEach((v, i) => trail.geometry.attributes.position.setXYZ(i, v.x, 0.01, v.z));
    trail.geometry.attributes.position.needsUpdate = true;
    trail.geometry.setDrawRange(0, drawn.length);
    trail.visible = drawn.length > 1;
  },
  up: (p) => {
    trail.visible = false;
    if (p.moved < 0.02 && locate(p)) {
      if (state === 'down') { chain.stand(); state = 'rising'; return; }
      let best = 0;
      let near = 1e9;
      chain.places.forEach((q, i) => {
        const d = (q.x - hit.x) ** 2 + (q.z - hit.z) ** 2;
        if (d < near) { near = d; best = i; }
      });
      chain.push(near < 0.6 ? best : 0, 3);
      state = 'falling';
    } else if (drawn.length > 5) lay(drawn);
    drawn = [];
  },
});

const matrix = new THREE.Matrix4();
const q = new THREE.Quaternion();
const euler = new THREE.Euler(0, 0, 0, 'YXZ');
const at = new THREE.Vector3();
const size = new THREE.Vector3();
startLoop(renderer, pipeline, (dt) => {
  const event = chain.update(dt);
  if (event === 'down') { state = 'down'; wait = 0; }
  if (event === 'up') { state = 'ready'; wait = 0; }
  wait += dt;
  if (!pointer.down) {
    if (state === 'ready' && wait > 4) { chain.push(0); state = 'falling'; }
    if (state === 'down' && wait > 3.5) { chain.stand(); state = 'rising'; }
  }
  chain.places.forEach((p, i) => {
    const g = chain.grow[i];
    const s = Math.max(1e-3, 1 - (1 - g) ** 3);
    const fx = Math.sin(p.yaw) * SIZE.t * 0.5;
    const fz = Math.cos(p.yaw) * SIZE.t * 0.5;
    matrix.compose(at.set(p.x + fx, 0, p.z + fz), q.setFromEuler(euler.set(chain.angle[i], p.yaw, 0)), size.set(1, s, 1));
    dominoes.setMatrixAt(i, matrix);
  });
  dominoes.instanceMatrix.needsUpdate = true;
}, pointer);
