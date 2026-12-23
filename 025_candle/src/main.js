import * as THREE from 'three/webgpu';
import { $, createRenderer, createPost, createPointer, fullscreen, onResize, slider, startLoop } from './stage.js';
import { createCandle } from './candle.js';
import { openMic } from './mic.js';

const RELIGHT = 9; // 꺼진 뒤 이 시간(초)이 지나면 저절로 다시 붙음

const renderer = await createRenderer({ antialias: false });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
const { node, u } = createCandle();
scene.add(fullscreen(node));
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.28, radius: 0.7, threshold: 0.95, edge: 0.5, grain: 0.07 });
let aspect = 1;
onResize(renderer, (a) => { aspect = u.aspect.value = a; });

let lit = true;
let dark = 0; // 꺼져 있던 시간
let breath = 0; // 불어 끄는 힘이 쌓인 정도
let push = 0; // 마우스가 일으킨 바람
const pointer = createPointer({
  down: () => { if (!lit) lit = true; },
  move: (p, { dx, dy }) => {
    const near = Math.exp(-((p.x * aspect) ** 2 + (p.y - 0.02) ** 2) * 5);
    push = THREE.MathUtils.clamp(push + dx * aspect * near * 5, -2.4, 2.4);
    breath += Math.hypot(dx * aspect, dy) * near * 0.42;
  },
});
let base = 0;
slider('size', (v) => { u.size.value = v; });
slider('wind', (v) => { base = v; });

let mic = null;
$('mic').addEventListener('click', async () => {
  if (mic) {
    mic.close();
    mic = null;
    $('mic').textContent = '마이크 켜기';
    return;
  }
  try {
    $('mic').textContent = '권한 요청 중…';
    mic = await openMic();
    $('mic').textContent = '마이크 끄기';
  } catch (err) {
    console.warn('마이크를 열 수 없습니다', err);
    $('mic').textContent = '마이크 권한 없음';
  }
});

let bend = 0;
let speed = 0;
startLoop(renderer, pipeline, (dt) => {
  u.time.value += dt;
  const t = u.time.value;
  const blow = mic ? mic.read() : 0;
  breath = Math.max(0, breath + blow * dt * 2.6 - dt * 0.9);
  if (lit && breath > 1) {
    lit = false;
    dark = 0;
    u.smoke.value = 0;
  }
  if (!lit) {
    dark += dt;
    breath = 0;
    if (dark > RELIGHT) lit = true;
  }
  // 불꽃은 가벼운 용수철처럼 눕고 되돌아옴
  const draft = (Math.sin(t * 0.9) + Math.sin(t * 2.3 + 1) * 0.6 + Math.sin(t * 5.1) * 0.25) * base * 0.6;
  const want = draft + push + blow * 1.8;
  speed += ((want - bend) * 46 - speed * 7) * dt;
  bend += speed * dt;
  push *= Math.exp(-dt * 3.5);
  u.bend.value = bend;
  const squash = 1 - Math.min(0.45, Math.abs(bend) * 0.16 + breath * 0.25);
  u.life.value += ((lit ? squash : 0) - u.life.value) * (1 - Math.exp(-dt * (lit ? 3.5 : 12)));
  u.flicker.value = 1 + (Math.sin(t * 11) * 0.02 + Math.sin(t * 17.3) * 0.02 + Math.sin(t * 3.1) * 0.03) * (1 + base * 2);
  u.ember.value = lit ? 0 : Math.exp(-dark * 0.55);
  u.smoke.value += ((lit ? 0 : Math.exp(-dark * 0.3)) - u.smoke.value) * (1 - Math.exp(-dt * 3));
}, pointer);
window.__blow = () => { breath = 2; };
