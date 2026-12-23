import * as THREE from 'three/webgpu';
import { $, createRenderer, createPost, createPointer, fullscreen, onResize, slider, startLoop } from './stage.js';
import { createPattern, KINDS } from './pattern.js';

const IDLE = 5; // 가만두면 저절로 천천히 돎
const HOLD = 16; // 저절로 다음 무늬로 넘어가는 시간

const renderer = await createRenderer({ antialias: false });
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
const { node, u } = createPattern();
scene.add(fullscreen(node));
const { pipeline } = createPost(renderer, scene, camera, { strength: 0, threshold: 2, edge: 0.7, grain: 0.03 });

onResize(renderer, (aspect) => {
  u.aspect.value = aspect;
  u.pixel.value = 2 / renderer.domElement.height;
});

let kind = 0;
let held = 0;
function show(k) {
  k = ((k % KINDS) + KINDS) % KINDS;
  held = 0;
  if (k === kind) return;
  if (u.blend.value > 0.5) u.from.value = kind;
  u.to.value = kind = k;
  u.blend.value = 0;
  $('kind').value = k;
}
const pointer = createPointer({ up: (p) => { if (p.moved < 0.02) show(kind + 1); } });
slider('gap', (v) => { u.gap.value = v; });
slider('kind', show);

let time = 0;
let turn = 0.05;
const shift = new THREE.Vector2();
startLoop(renderer, pipeline, (dt) => {
  time += dt;
  held += dt;
  const auto = !pointer.inside || pointer.idle > IDLE;
  if (auto && held > HOLD) show(kind + 1);
  const wantTurn = auto ? Math.sin(time * 0.13) * 0.16 : pointer.x * 0.35;
  shift.set(auto ? Math.sin(time * 0.21) * 0.16 : pointer.x * 0.12, auto ? Math.cos(time * 0.17) * 0.12 : pointer.y * 0.2);
  const k = 1 - Math.exp(-dt * 2.2);
  turn += (wantTurn - turn) * k;
  u.turn.value = turn;
  u.shift.value.lerp(shift, k);
  u.scale.value = 1.03 + Math.sin(time * 0.1) * 0.02;
  u.blend.value = Math.min(1, u.blend.value + dt / 1.6);
}, pointer);
window.__kind = show;
