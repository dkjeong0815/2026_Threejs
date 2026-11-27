import * as THREE from 'three/webgpu';
import { createTerrain } from './terrain.js';
import { createSky, createPipeline } from './sky.js';
import { paletteAt } from './palette.js';

const FLOW_SPEED = 2.2; // 기본 흐름 속도(단위/초) — "지평선을 바라보는" 느린 속도
const SCROLL_TO_DAY = 0.00025; // 휠 1픽셀당 하루 비율

const $ = (id) => document.getElementById(id);

// ---- 렌더러 / 씬 -----------------------------------------------------------
const renderer = new THREE.WebGPURenderer({ canvas: $('canvas'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
await renderer.init();
$('backend').textContent = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';

const scene = new THREE.Scene();
const sky = createSky(scene);
const terrain = createTerrain();
scene.add(terrain.lines);

const camera = new THREE.PerspectiveCamera(48, 1, 0.1, 400);
const CAM_POS = new THREE.Vector3(0, 7, 10);
camera.position.copy(CAM_POS);

const pipeline = createPipeline(renderer, scene, camera);

// 지평선의 화면 높이: 아주 먼 지면 위 점을 화면에 투영해 구함
const far = new THREE.Vector3();
function updateHorizonY() {
  far.set(camera.position.x, 0, camera.position.z - 5000).project(camera);
  sky.horizonY.value = (1 - far.y) / 2;
}

function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  sky.aspect.value = camera.aspect;
  renderer.setSize(innerWidth, innerHeight, false);
}
addEventListener('resize', resize);
resize();

// ---- 스크롤 → 하루 시간 (관성) -------------------------------------------------
let day = 0; // 0 = 새벽 5시
let dayTarget = 0;
addEventListener('wheel', (e) => {
  e.preventDefault();
  dayTarget += e.deltaY * SCROLL_TO_DAY;
}, { passive: false });
let touchY = null;
addEventListener('touchstart', (e) => { touchY = e.touches[0].clientY; });
addEventListener('touchmove', (e) => {
  if (touchY === null) return;
  dayTarget += (touchY - e.touches[0].clientY) * SCROLL_TO_DAY * 3;
  touchY = e.touches[0].clientY;
});
addEventListener('touchend', () => { touchY = null; });

// ---- 마우스 → 시선 살짝 기울이기 -----------------------------------------------
const look = { x: 0, y: 0, tx: 0, ty: 0 };
addEventListener('pointermove', (e) => {
  look.tx = (e.clientX / innerWidth) * 2 - 1;
  look.ty = (e.clientY / innerHeight) * 2 - 1;
});

// ---- UI ---------------------------------------------------------------------
let speed = 1;
let paused = false;
$('speed').addEventListener('input', (e) => { speed = Number(e.target.value); });
$('height').addEventListener('input', (e) => { terrain.uHeight.value = Number(e.target.value); });
$('pause').addEventListener('click', () => {
  paused = !paused;
  $('pause').textContent = paused ? '재생' : '일시정지';
});
addEventListener('keydown', (e) => {
  if (e.key === 'h' || e.key === 'H' || e.key === 'ㅗ') document.body.classList.toggle('hide-ui');
});

// ---- 루프 -------------------------------------------------------------------
const pal = {};
const lookAt = new THREE.Vector3();
let last = performance.now();
let frames = 0;
let fpsTime = last;
let lastClock = '';

renderer.setAnimationLoop((now) => {
  const dt = Math.min((now - last) / 1000, 1 / 20);
  last = now;

  if (!paused) terrain.uOffset.value += dt * FLOW_SPEED * speed;

  // 시간: 목표로 부드럽게 따라감
  day += (dayTarget - day) * (1 - Math.exp(-dt * 3));
  paletteAt(day, pal);

  // 시선: 아주 조금만 기울어짐
  look.x += (look.tx - look.x) * (1 - Math.exp(-dt * 2));
  look.y += (look.ty - look.y) * (1 - Math.exp(-dt * 2));
  camera.position.set(CAM_POS.x + look.x * 1.2, CAM_POS.y - look.y * 0.6, CAM_POS.z);
  lookAt.set(look.x * 6, 2.2 - look.y * 1.2, -60);
  camera.lookAt(lookAt);
  camera.rotation.z += -look.x * 0.025;
  updateHorizonY();

  // 색 적용
  sky.top.value.copy(pal.top);
  sky.horizon.value.copy(pal.horizon);
  sky.ground.value.copy(pal.ground);
  sky.sun.value.copy(pal.sun);
  sky.sunGlow.value = pal.glow;
  sky.sunSize.value = pal.isMoon ? 0.03 : 0.045;
  sky.sunPos.value.set(0.64 - look.x * 0.04, sky.horizonY.value - pal.sunHeight);
  terrain.uLine.value.copy(pal.line);
  terrain.uFog.value.copy(pal.horizon);
  document.body.style.background = `#${pal.top.getHexString()}`;

  pipeline.render();

  frames++;
  if (now - fpsTime > 500) {
    $('fps').textContent = Math.round((frames * 1000) / (now - fpsTime));
    frames = 0;
    fpsTime = now;
  }
  const hh = Math.floor(pal.hour);
  const mm = Math.floor((pal.hour - hh) * 60 / 10) * 10;
  const clock = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  if (clock !== lastClock) {
    $('clock-time').textContent = clock;
    $('clock-name').textContent = pal.name;
    lastClock = clock;
  }
});

// 테스트·디버그용: 하루 위치로 바로 이동 (0 = 새벽 5시, 0.125 = 아침 8시 …)
window.__day = (t) => { day = dayTarget = t; };
