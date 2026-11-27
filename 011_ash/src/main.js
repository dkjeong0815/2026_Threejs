import * as THREE from 'three/webgpu';
import { pass, screenUV, smoothstep, length, vec2, float, mix, uniform } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { film } from 'three/addons/tsl/display/FilmNode.js';
import { createBurnField } from './burn.js';
import { createPaper, loadFont } from './paper.js';
import { createAsh } from './ashParticles.js';

const ASPECT = 1.5; // 종이 가로세로비
const SENTENCES = [
  '오늘의 걱정은 오늘 태워 보낸다',
  '지나간 일은 재가 되어 가볍게 날아간다',
  '다 타고 난 자리에 새 종이 한 장',
];
const APPEAR_TIME = 1.6; // 새 종이가 나타나는 시간(초)
const WAIT_BEFORE_FIRE = 2.5; // 클릭이 없으면 이만큼 기다렸다가 저절로 불이 붙음
const SECOND_SPARK = 7; // 불이 하나뿐이면 이 시간 뒤 다른 곳에도 불씨
const AFTER_BURN = 3; // 다 탄 뒤 재가 날리는 시간

const $ = (id) => document.getElementById(id);

// ---- 렌더러 -----------------------------------------------------------------
const renderer = new THREE.WebGPURenderer({ canvas: $('canvas'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
await renderer.init();
$('backend').textContent = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';

const scene = new THREE.Scene();
scene.background = new THREE.Color('#000000');
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10);

const burn = createBurnField(ASPECT);
const paper = createPaper(burn, ASPECT);
const ash = createAsh(burn, ASPECT);
scene.add(paper.mesh, ash.sprite);
await loadFont();

// ---- 후처리: 불씨만 번지는 블룸 · 비네트 · 그레인 ------------------------------
const scenePass = pass(scene, camera);
const sceneColor = scenePass.getTextureNode('output');
const glow = bloom(sceneColor, 0.75, 0.35, 1.0);
const vignette = smoothstep(1.1, 0.35, length(screenUV.sub(0.5).mul(vec2(1.2, 1.0))));
const pipeline = new THREE.RenderPipeline(renderer);
pipeline.outputNode = film(sceneColor.add(glow).mul(mix(float(0.6), float(1), vignette)), uniform(0.06));

function resize() {
  const a = innerWidth / innerHeight;
  // 종이가 화면 높이의 60%, 너비의 82%를 넘지 않게
  const viewH = Math.max(1 / 0.6, ASPECT / (0.82 * a));
  camera.top = viewH / 2;
  camera.bottom = -viewH / 2;
  camera.left = (-viewH * a) / 2;
  camera.right = (viewH * a) / 2;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight, false);
}
addEventListener('resize', resize);
resize();

// ---- 흐름: 나타남 → 기다림 → 타는 중 → 다 탐 → (다음 종이) ----------------------
let state = 'appear';
let stateTime = 0;
let sentenceIndex = 0;
let customText = null;
let lastSpark = 0;

async function newPaper(text) {
  const t = text ?? SENTENCES[sentenceIndex++ % SENTENCES.length];
  burn.reset();
  paper.uAppear.value = 0;
  await paper.write(t);
  state = 'appear';
  stateTime = 0;
}

function igniteAt(u, v) {
  if (state === 'after' || !burn.isUnburnt(u, v)) return false;
  if (!burn.ignite(u, v)) return false;
  lastSpark = burn.uTime.value;
  if (state !== 'burning') { state = 'burning'; stateTime = 0; }
  return true;
}

/** 종이 가장자리 아무 곳에 불씨 */
function igniteEdge() {
  const side = Math.floor(Math.random() * 4);
  const t = 0.15 + Math.random() * 0.7;
  const [u, v] = [[t, 0.0], [t, 1.0], [0.0, t], [1.0, t]][side];
  igniteAt(u, v);
}

$('canvas').addEventListener('pointerdown', (e) => {
  const x = THREE.MathUtils.lerp(camera.left, camera.right, e.clientX / innerWidth);
  const y = THREE.MathUtils.lerp(camera.top, camera.bottom, e.clientY / innerHeight);
  const u = x / ASPECT + 0.5;
  const v = y + 0.5;
  if (u < 0 || u > 1 || v < 0 || v > 1) return;
  igniteAt(u, v);
});

// ---- UI ---------------------------------------------------------------------
let paused = false;
$('speed').addEventListener('input', (e) => { burn.uSpeed.value = Number(e.target.value); });
$('amount').addEventListener('input', (e) => { ash.uSpawn.value = Number(e.target.value); });
$('pause').addEventListener('click', () => {
  paused = !paused;
  $('pause').textContent = paused ? '재생' : '일시정지';
});
$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = $('text').value.trim();
  if (!text) return;
  customText = text;
  newPaper(customText);
  $('text').blur();
});
$('next').addEventListener('click', () => newPaper(customText ?? undefined));
addEventListener('keydown', (e) => {
  if (document.activeElement === $('text')) return;
  if (e.key === 'h' || e.key === 'H' || e.key === 'ㅗ') document.body.classList.toggle('hide-ui');
});

await newPaper();

// ---- 루프 -------------------------------------------------------------------
let last = performance.now();
let frames = 0;
let fpsTime = last;

renderer.setAnimationLoop((now) => {
  const dt = Math.min((now - last) / 1000, 1 / 20);
  last = now;

  if (!paused) {
    stateTime += dt;
    burn.uTime.value += dt;

    switch (state) {
      case 'appear':
        paper.uAppear.value = Math.min(1, stateTime / APPEAR_TIME);
        if (stateTime >= APPEAR_TIME) { state = 'wait'; stateTime = 0; }
        break;
      case 'wait':
        if (stateTime >= WAIT_BEFORE_FIRE) igniteEdge();
        break;
      case 'burning':
        if (burn.count === 1 && burn.uTime.value - lastSpark > SECOND_SPARK) igniteEdge();
        if (burn.allBurnt()) { state = 'after'; stateTime = 0; }
        break;
      case 'after':
        if (stateTime >= AFTER_BURN) newPaper(customText ?? undefined);
        break;
    }

    ash.uDt.value = dt;
    ash.uTime.value += dt;
    ash.uSeed.value = Math.random() * 1e6;
    ash.uAlive.value = state === 'burning' || state === 'after' ? 1 : 0;
    renderer.compute(ash.update);
  }

  pipeline.render();

  frames++;
  if (now - fpsTime > 500) {
    $('fps').textContent = Math.round((frames * 1000) / (now - fpsTime));
    frames = 0;
    fpsTime = now;
  }
});

// 테스트·디버그용
window.__ash = {
  ignite: (u = 0.5, v = 0.5) => igniteAt(u, v),
  next: (text) => newPaper(text),
  /** 불이 붙은 뒤 시간을 sec초 앞당김 */
  skip(sec) { burn.uTime.value += sec; },
  pause: (v = true) => { paused = v; },
  get state() { return state; },
  async alive() {
    const data = new Float32Array(await renderer.getArrayBufferAsync(ash.buffer.value));
    let n = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 0) n++;
    return n;
  },
};
