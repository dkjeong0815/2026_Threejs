// 나침반 바늘 — 바늘마다 자석의 자기장 쪽으로 돌려는 힘을 받고, 관성 때문에 지나쳤다가 흔들리며 멎습니다
import * as THREE from 'three/webgpu';
import { Fn, vec2, vec3, vec4, float, sin, cos, mix, step, smoothstep, positionGeometry, instancedDynamicBufferAttribute, screenUV, length } from 'three/tsl';
import { createRenderer, createPost, createPointer, onResize, slider, startLoop } from './stage.js';

const MAX = 9000;
const renderer = await createRenderer();
const scene = new THREE.Scene();
scene.backgroundNode = mix(vec3(0.02, 0.021, 0.024), vec3(0.004, 0.004, 0.005), smoothstep(0, 0.75, length(screenUV.sub(0.5))));
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);

const state = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); // x, y, 각도, 자기장 세기
const spin = new Float32Array(MAX);
const needle = instancedDynamicBufferAttribute(state, 'vec4');

// 가운데가 도톰한 마름모. x는 길이 방향 -1..1
const geometry = new THREE.BufferGeometry();
geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 0, -1, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 0, -1, 0], 3));
const material = new THREE.MeshBasicNodeMaterial({ transparent: true, side: THREE.DoubleSide });
const scale = instancedDynamicBufferAttribute(new THREE.InstancedBufferAttribute(new Float32Array(MAX * 2), 2), 'vec2');
const scaleArray = scale.value;
material.positionNode = Fn(() => {
  const p = positionGeometry.xy.mul(scale);
  const c = cos(needle.z);
  const s = sin(needle.z);
  return vec3(p.x.mul(c).sub(p.y.mul(s)), p.x.mul(s).add(p.y.mul(c)), 0).add(vec3(needle.xy, 0));
})();
material.colorNode = Fn(() => {
  const north = step(0, positionGeometry.x);
  // 빛이 왼쪽 위에서 비껴 와, 누운 방향에 따라 결이 반짝임
  const sheen = sin(needle.z.sub(0.6)).mul(0.5).add(0.5).pow(2);
  const tone = mix(vec3(0.12, 0.125, 0.135), vec3(0.95, 0.94, 0.91), north);
  return vec4(tone.mul(sheen.mul(0.7).add(0.45)).mul(needle.w.mul(0.8).add(0.55)), 1);
})();
const needles = new THREE.Mesh(geometry, material);
needles.frustumCulled = false;
scene.add(needles);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.22, radius: 0.6, threshold: 0.8, edge: 0.55, grain: 0.04 });

let rows = 26;
let count = 0;
let ratio = 1;
function layout() {
  const gap = 2 / rows;
  const cols = Math.ceil((2 * ratio) / gap) + 1;
  count = 0;
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols && count < MAX; i++) {
      const x = (i + (j % 2) * 0.5 - cols / 2) * gap;
      const y = (j + 0.5 - rows / 2) * gap;
      state.array.set([x, y, Math.random() * 0.4, 0], count * 4);
      spin[count] = 0;
      scaleArray.array.set([gap * 0.49, gap * 0.1], count * 2);
      count++;
    }
  }
  scaleArray.needsUpdate = true;
  needles.count = count;
}
onResize(renderer, (aspect) => {
  ratio = aspect;
  camera.left = -aspect;
  camera.right = aspect;
  camera.updateProjectionMatrix();
  layout();
});
slider('count', (v) => { rows = v; layout(); });
let force = 1;
slider('force', (v) => { force = v; });

let pole = 1;
let time = 0;
const magnet = new THREE.Vector2(0.2, 0.1);
const want = new THREE.Vector2();
const pointer = createPointer({ up: (p) => { if (p.moved < 0.02) pole = -pole; } });

startLoop(renderer, pipeline, (dt) => {
  time += dt;
  if (pointer.inside && pointer.idle < 6) want.set(pointer.x * ratio, pointer.y);
  else want.set(Math.sin(time * 0.31) * ratio * 0.55, Math.sin(time * 0.43 + 1) * 0.5);
  magnet.lerp(want, 1 - Math.exp(-dt * 5));
  const turn = time * 0.22;
  const mx = Math.cos(turn) * pole;
  const my = Math.sin(turn) * pole;
  const a = state.array;
  const drag = Math.exp(-dt * 2.1);
  for (let i = 0; i < count; i++) {
    const k = i * 4;
    const x = a[k] - magnet.x;
    const y = a[k + 1] - magnet.y;
    const r2 = x * x + y * y + 0.012;
    // 막대자석(쌍극자)의 자기장 + 아주 약한 지구 자기장
    const d = (2 * (mx * x + my * y)) / r2;
    const bx = (d * x - mx) / r2 + 0.12;
    const by = (d * y - my) / r2 + 0.05;
    const b = Math.hypot(bx, by);
    const pull = Math.min(Math.sqrt(b) * 11, 46) * force;
    const c = Math.cos(a[k + 2]);
    const s = Math.sin(a[k + 2]);
    const torque = (c * by - s * bx) / b;
    spin[i] = (spin[i] + torque * pull * dt * 1.6) * drag;
    a[k + 2] += spin[i] * dt;
    a[k + 3] += (Math.min(1, b * 0.16) - a[k + 3]) * Math.min(1, dt * 5);
  }
  state.needsUpdate = true;
}, pointer);
