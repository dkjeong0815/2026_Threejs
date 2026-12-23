import * as THREE from 'three/webgpu';
import {
  Fn, uniform, uv, vec2, vec3, vec4, float, texture, mix, smoothstep, exp, length, abs, max, instancedDynamicBufferAttribute, mx_noise_float,
} from 'three/tsl';
import { $, createRenderer, createPost, createPointer, fullscreen, onResize, slider, startLoop } from './stage.js';
import { Drift, MAX_FLAKES } from './drift.js';
import { loadFont, writeText } from './text.js';

const ROWS = 300; // 격자 세로 칸 수
let sentence = '첫눈처럼 고요하게';

const renderer = await createRenderer();
await loadFont();
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(0, 1, ROWS, 0, -10, 10);

// ---- 장면 셰이더: 가로등 빛 · 글자 · 쌓인 눈 ----
const uGrid = uniform(new THREE.Vector2(1, ROWS));
const uLamp = uniform(new THREE.Vector2());
const blank = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat);
const snowMap = texture(blank);
const textMap = texture(blank);

/** 격자 좌표 p에 닿는 가로등 빛 */
const lampLight = Fn(([p]) => {
  const d = p.sub(uLamp).div(ROWS);
  const fall = float(1).div(d.dot(d).mul(5.5).add(0.32));
  const cone = smoothstep(1.25, 0.15, abs(d.x).div(max(d.y.negate().add(0.1), 0.02))).mul(smoothstep(0.05, -0.03, d.y)); // 아래로 퍼지는 원뿔
  return fall.mul(cone.mul(0.32).add(0.12));
});

const view = fullscreen(Fn(() => {
  const st = uv();
  const p = st.mul(uGrid);
  const light = lampLight(p).toVar();
  const px = vec2(1).div(uGrid);
  // 칸 경계가 보이지 않게 둘레를 섞은 뒤 다시 또렷하게
  const taps = [[0, 0, 4], [1, 0, 2], [-1, 0, 2], [0, 1, 2], [0, -1, 2], [1, 1, 1], [-1, 1, 1], [1, -1, 1], [-1, -1, 1]];
  const soft = (at) => taps.reduce((sum, [x, y, w]) => sum.add(snowMap.sample(at.add(px.mul(vec2(x, y)))).r.mul(w / 16)), float(0));
  const s = soft(st).toVar();
  const snow = smoothstep(0.34, 0.56, s);
  const crest = s.sub(soft(st.add(px.mul(vec2(0, 2.2))))).clamp(0, 1); // 윗면일수록 밝게
  const glyph = textMap.sample(st).a;

  const air = vec3(0.62, 0.7, 0.86).mul(light.mul(0.05).add(0.004)).add(vec3(1, 0.86, 0.62).mul(light.mul(light)).mul(0.05));
  const sky = vec3(0.006, 0.009, 0.016).add(air);
  const letters = mix(sky, vec3(0.2, 0.23, 0.29).mul(light.mul(0.7).add(0.22)), glyph);
  const grain = mx_noise_float(p.mul(1.7)).mul(0.05).add(0.95);
  const white = vec3(0.9, 0.94, 1).mul(light.mul(1.05).add(0.2)).mul(crest.mul(0.7).add(0.62)).mul(grain);
  const col = mix(letters, white, snow).toVar();

  // 가로등: 기둥과 갓, 둥근 전구
  const l = p.sub(uLamp);
  const pole = smoothstep(1.3, 0.6, abs(l.x.sub(17))).mul(smoothstep(7, 6, l.y));
  const arm = smoothstep(1.0, 0.4, abs(l.y.sub(6))).mul(smoothstep(-1, 0, l.x)).mul(smoothstep(18, 17, l.x));
  const shade = smoothstep(0.6, 0, l.y.sub(6).abs().sub(l.x.abs().mul(-0.42).add(3.4))).mul(smoothstep(8, 7, abs(l.x))).mul(smoothstep(1.8, 2.6, l.y));
  col.assign(mix(col, vec3(0.012, 0.013, 0.016), max(max(pole.mul(float(1).sub(snow)), arm), shade)));
  col.addAssign(vec3(1, 0.88, 0.68).mul(exp(length(l).mul(-0.9)).mul(16).add(exp(length(l).mul(-0.055)).mul(0.2))));
  return col;
})());
view.renderOrder = -1;
scene.add(view);

// ---- 눈송이 ----
const flakeAttr = new THREE.InstancedBufferAttribute(new Float32Array(MAX_FLAKES * 4), 4);
const flake = instancedDynamicBufferAttribute(flakeAttr, 'vec4');
const material = new THREE.SpriteNodeMaterial({ transparent: true, depthTest: false, depthWrite: false });
material.positionNode = vec3(flake.xy, 0);
material.scaleNode = flake.z;
material.colorNode = Fn(() => vec4(
  vec3(0.92, 0.95, 1).mul(lampLight(flake.xy).mul(0.95).add(0.12)),
  smoothstep(0.5, 0.12, length(uv().sub(0.5))).mul(flake.w),
))();
const flakes = new THREE.Sprite(material);
flakes.frustumCulled = false;
scene.add(flakes);
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.4, radius: 0.75, threshold: 0.9, edge: 0.5 });

// ---- 화면 비율에 맞춰 격자를 새로 만듦 ----
let drift;
function rebuild(aspect = innerWidth / innerHeight) {
  const W = Math.round(ROWS * THREE.MathUtils.clamp(aspect, 0.4, 3));
  drift = new Drift(W, ROWS);
  textMap.value = writeText(sentence, W, ROWS, drift.solid);
  const map = new THREE.DataTexture(drift.snow, W, ROWS, THREE.RedFormat, THREE.UnsignedByteType);
  map.unpackAlignment = 1;
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  snowMap.value = map;
  uGrid.value.set(W, ROWS);
  uLamp.value.set(W * 0.8, ROWS * 0.86);
  camera.right = W;
  camera.updateProjectionMatrix();
  drift.time = Math.random() * 100;
  for (let i = 0; i < 480; i++) drift.step(1 / 40, 1, 0); // 처음부터 눈이 내리고 있도록 12초를 미리 계산
}
let timer;
rebuild();
onResize(renderer, (aspect) => {
  clearTimeout(timer);
  if (Math.abs(Math.round(ROWS * aspect) - drift.W) > 1) timer = setTimeout(() => rebuild(aspect), 200);
});

const pointer = createPointer({
  move: (p, { dx, dy }) => {
    if (!p.down) return;
    const { W } = drift;
    const vx = dx * W * 14;
    const vy = dy * ROWS * 14;
    // 빠르게 문질러도 끊기지 않게 지나온 길을 따라 쓸기
    const n = Math.ceil(Math.hypot(dx * W, dy * ROWS) / 10) + 1;
    for (let k = 0; k < n; k++) drift.sweep((p.x - dx * (k / n) + 1) * 0.5 * W, (p.y - dy * (k / n) + 1) * 0.5 * ROWS, 11, vx, vy);
  },
});
let amount = 1;
let wind = 0;
slider('amount', (v) => { amount = v; });
slider('wind', (v) => { wind = v; });
$('text').value = sentence;
$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  sentence = $('text').value.trim() || sentence;
  $('text').blur();
  rebuild();
});

startLoop(renderer, pipeline, (dt) => {
  drift.step(dt, amount, wind);
  flakeAttr.array.set(drift.flakes.subarray(0, drift.count * 4));
  flakeAttr.needsUpdate = true;
  flakes.count = Math.max(1, drift.count);
  if (drift.changed) {
    snowMap.value.needsUpdate = true;
    drift.changed = false;
  }
}, pointer);

window.__stats = () => ({ flakes: drift.count, settled: drift.snow.reduce((n, v) => n + (v > 0), 0) });
