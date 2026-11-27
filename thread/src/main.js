import * as THREE from 'three/webgpu';
import { pass, screenUV, smoothstep, length, vec2, float, mix, uniform, color } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { film } from 'three/addons/tsl/display/FilmNode.js';
import { createRope } from './rope.js';
import { createRibbon } from './ribbon.js';
import { SHAPE_ORDER, shapeName, shapeTargets } from './shapes.js';

const COUNT = 2048; // 실의 점 개수
const LENGTH = 30; // 실 길이(월드 단위)
const WIDTH = 0.022;
// 한 순환: 떠다님 → 엉킴(끄는 힘이 서서히 세짐) → 형태 유지 → 풀림
const FREE = 8;
const FORM = 3.5;
const HOLD = 3.5;
const MAX_PULL = 7;
const SUBSTEPS = 2;

const $ = (id) => document.getElementById(id);

// ---- 렌더러 -----------------------------------------------------------------
const renderer = new THREE.WebGPURenderer({ canvas: $('canvas'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
await renderer.init();
$('backend').textContent = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';

const scene = new THREE.Scene();
// 빈 공간: 가운데가 아주 조금 밝은 짙은 회색
scene.backgroundNode = mix(color('#101012'), color('#030303'), smoothstep(0.0, 0.75, length(screenUV.sub(0.5))));
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
camera.position.set(0, 0, 13);
camera.updateMatrixWorld(); // 첫 렌더 전에도 클릭 좌표 변환이 맞도록

const rope = createRope(COUNT, LENGTH);
const ribbon = createRibbon(COUNT);
scene.add(ribbon.mesh);

// ---- 후처리 -----------------------------------------------------------------
const scenePass = pass(scene, camera);
const sceneColor = scenePass.getTextureNode('output');
const glow = bloom(sceneColor, 0.35, 0.3, 0.55);
const vignette = smoothstep(1.1, 0.35, length(screenUV.sub(0.5).mul(vec2(1.2, 1.0))));
const pipeline = new THREE.RenderPipeline(renderer);
pipeline.outputNode = film(sceneColor.add(glow).mul(mix(float(0.6), float(1), vignette)), uniform(0.05));

function resize() {
  camera.aspect = innerWidth / innerHeight;
  // 세로 화면에서도 형태(지름 약 6)가 다 보이도록
  camera.position.z = camera.aspect < 1 ? 13 / Math.max(0.55, camera.aspect) : 13;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  renderer.setSize(innerWidth, innerHeight, false);
}
addEventListener('resize', resize);
resize();

// ---- 순환 -------------------------------------------------------------------
let phase = 'free';
let phaseTime = 0;
let shapeIndex = 0;
let fixedShape = 'auto'; // 'auto' = 순서대로, 아니면 그 형태만

function nextShape() {
  if (fixedShape !== 'auto') return fixedShape;
  const key = SHAPE_ORDER[shapeIndex % SHAPE_ORDER.length];
  shapeIndex++;
  return key;
}

function startForm() {
  const key = nextShape();
  rope.setTargets(shapeTargets(key, COUNT, LENGTH));
  phase = 'form';
  phaseTime = 0;
  $('phase').textContent = `${shapeName(key)}로 엉키는 중`;
}

function releaseForm() {
  phase = 'free';
  phaseTime = 0;
  rope.params.pull = 0;
  rope.kick(0.012);
  $('phase').textContent = '떠다니는 중';
}

// ---- 마우스로 잡아당기기 ----------------------------------------------------------
const raycaster = new THREE.Raycaster();
const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
const hit = new THREE.Vector3();
function toWorld(e) {
  raycaster.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), camera);
  return raycaster.ray.intersectPlane(plane, hit) ? hit : null;
}
$('canvas').addEventListener('pointerdown', (e) => {
  const p = toWorld(e);
  if (!p) return;
  if (rope.grab(p.x, p.y, 0.7) >= 0) {
    $('canvas').setPointerCapture(e.pointerId);
    document.body.classList.add('grabbing');
  }
});
$('canvas').addEventListener('pointermove', (e) => {
  const p = toWorld(e);
  if (!p) return;
  if (rope.grabbed >= 0) rope.moveGrab(p.x, p.y);
});
const release = () => {
  rope.release();
  document.body.classList.remove('grabbing');
};
$('canvas').addEventListener('pointerup', release);
$('canvas').addEventListener('pointercancel', release);

// ---- UI ---------------------------------------------------------------------
let paused = false;
$('wind').addEventListener('input', (e) => { rope.params.wind = Number(e.target.value); });
$('bend').addEventListener('input', (e) => { rope.params.bend = Number(e.target.value); });
$('shape').addEventListener('change', (e) => { fixedShape = e.target.value; });
$('tangle').addEventListener('click', () => (phase === 'free' ? startForm() : releaseForm()));
$('pause').addEventListener('click', () => {
  paused = !paused;
  $('pause').textContent = paused ? '재생' : '일시정지';
});
addEventListener('keydown', (e) => {
  if (e.key === 'h' || e.key === 'H' || e.key === 'ㅗ') document.body.classList.toggle('hide-ui');
});

// ---- 루프 -------------------------------------------------------------------
let last = performance.now();
let frames = 0;
let fpsTime = last;
let simMs = 0;

renderer.setAnimationLoop((now) => {
  const dt = Math.min((now - last) / 1000, 1 / 30);
  last = now;

  if (!paused) {
    phaseTime += dt;
    if (phase === 'free' && phaseTime > FREE) startForm();
    else if (phase === 'form') {
      const u = Math.min(1, phaseTime / FORM);
      rope.params.pull = MAX_PULL * u * u; // 처음엔 살살, 점점 세게
      if (phaseTime > FORM + HOLD) releaseForm();
    }
    // 엉키는 동안은 흐름을 약하게
    const windScale = phase === 'form' ? Math.max(0.1, 1 - phaseTime / FORM) : Math.min(1, phaseTime / 2 + 0.1);
    const baseWind = rope.params.wind;
    rope.params.wind = baseWind * windScale;
    const t0 = performance.now();
    for (let s = 0; s < SUBSTEPS; s++) rope.step(dt / SUBSTEPS);
    simMs += (performance.now() - t0 - simMs) * 0.1;
    rope.params.wind = baseWind;

    ribbon.uTime.value += dt;
  }
  ribbon.update(rope.pos, WIDTH);
  pipeline.render();

  frames++;
  if (now - fpsTime > 500) {
    $('fps').textContent = Math.round((frames * 1000) / (now - fpsTime));
    frames = 0;
    fpsTime = now;
  }
});

// 테스트·디버그용
window.__thread = {
  form: (key) => { if (key) fixedShape = key; startForm(); },
  release: releaseForm,
  pause: (v = true) => { paused = v; },
  /** sec초만큼 시뮬레이션을 앞당김 */
  run(sec) {
    for (let t = 0; t < sec; t += 1 / 60) {
      phaseTime += 1 / 60;
      if (phase === 'form') rope.params.pull = MAX_PULL * Math.min(1, phaseTime / FORM) ** 2;
      for (let s = 0; s < SUBSTEPS; s++) rope.step(1 / 60 / SUBSTEPS);
    }
  },
  get phase() { return phase; },
  /** i번째 점의 화면 좌표 (CSS px) — 잡기 테스트용 */
  screenOf(i) {
    const v = new THREE.Vector3(rope.pos[i * 3], rope.pos[i * 3 + 1], rope.pos[i * 3 + 2]).project(camera);
    return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight];
  },
  get grabbed() { return rope.grabbed; },
  get simMs() { return simMs; },
};
