import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { sampleText, makeExplosionTargets } from './textSampler.js';
import { createTextParticles } from './particles.js';

const TEXT = '대한민국';
const COUNT = 10_000;
const WORLD_WIDTH = 8;

// 타임라인 (초): 텍스트 유지 → 3초 폭발 → 3초 복귀 → 반복
const HOLD = 1.0;
const EXPLODE = 3.0;
const RETURN = 3.0;
const CYCLE = HOLD + EXPLODE + RETURN;

const $ = (id) => document.getElementById(id);
const setStatus = (id, text, cls = '') => {
  $(id).textContent = text;
  $(id).className = cls;
};

// ---- 렌더러 / 씬 -----------------------------------------------------------
const renderer = new THREE.WebGPURenderer({ canvas: $('canvas'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setClearColor(0x05070f, 1);
await renderer.init();
setStatus(
  'backend',
  renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2 (폴백)',
  renderer.backend.isWebGPUBackend ? 'ok' : 'warn',
);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

function resize() {
  const w = innerWidth;
  const h = innerHeight;
  camera.aspect = w / h;
  // 텍스트가 화면 너비의 약 70%를 차지하도록 거리 조정 (좁은 화면 대응)
  const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
  const fitDist = WORLD_WIDTH / 0.7 / 2 / (Math.tan(halfFov) * camera.aspect);
  camera.position.setLength(Math.max(11, fitDist));
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
}
camera.position.set(0, 0, 11);
addEventListener('resize', resize);
resize();

// ---- 파티클 -----------------------------------------------------------------
async function buildPositions(family) {
  setStatus('font-status', `${family} 로딩 중…`);
  const { positions, fontLoaded } = await sampleText(TEXT, family, COUNT, WORLD_WIDTH);
  setStatus(
    'font-status',
    fontLoaded ? family : `${family} 로드 실패 → 시스템 폰트`,
    fontLoaded ? 'ok' : 'warn',
  );
  return { homes: positions, targets: makeExplosionTargets(positions, COUNT) };
}

const initial = await buildPositions($('font').value);
const particles = createTextParticles(initial.homes, initial.targets, COUNT);
scene.add(particles.sprite);

// ---- 타임라인 ---------------------------------------------------------------
let elapsed = 0;
let paused = false;
let last = performance.now();

function updateTimeline(t) {
  let label;
  if (t < HOLD) {
    particles.uMode.value = 0;
    particles.uPhase.value = 0;
    label = '텍스트';
  } else if (t < HOLD + EXPLODE) {
    particles.uMode.value = 0;
    particles.uPhase.value = (t - HOLD) / EXPLODE;
    label = `폭발 ${(t - HOLD).toFixed(1)}s / 3s`;
  } else {
    particles.uMode.value = 1;
    particles.uPhase.value = (t - HOLD - EXPLODE) / RETURN;
    label = `복귀 ${(t - HOLD - EXPLODE).toFixed(1)}s / 3s`;
  }
  $('phase').textContent = label;
  $('bar-fill').style.width = `${(t / CYCLE) * 100}%`;
}

$('replay').addEventListener('click', () => {
  elapsed = 0;
});
$('pause').addEventListener('click', () => {
  paused = !paused;
  $('pause').textContent = paused ? '재생' : '일시정지';
});
$('font').addEventListener('change', async (e) => {
  const { homes, targets } = await buildPositions(e.target.value);
  particles.setHomes(homes);
  particles.setTargets(targets);
  elapsed = 0;
});

renderer.setAnimationLoop((now) => {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (!paused) elapsed = (elapsed + dt) % CYCLE;

  updateTimeline(elapsed);
  controls.update(dt);
  renderer.render(scene, camera);
});

// 테스트·디버그용: 특정 시점으로 이동 (예: window.__seek(2.5))
window.__seek = (t) => {
  elapsed = t % CYCLE;
  paused = true;
  $('pause').textContent = '재생';
};
