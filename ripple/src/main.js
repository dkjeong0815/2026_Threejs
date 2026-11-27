import * as THREE from 'three/webgpu';
import { pass, screenUV, smoothstep, length, vec2, float, mix, uniform } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { film } from 'three/addons/tsl/display/FilmNode.js';
import { createWave } from './wave.js';
import { createWater } from './water.js';
import { createSkyDome } from './sky.js';
import { openMic } from './mic.js';

const SIM = 512; // 파동 격자 칸 수 (한 변)
const SPAN = 26; // 격자가 덮는 수면 한 변 길이(월드 단위)
const AUTO_IDLE = 3; // 마지막 조작 후 이 시간(초)이 지나면 저절로 물방울
const AUTO_EVERY = [1.2, 3.5];

const $ = (id) => document.getElementById(id);

// ---- 렌더러 -----------------------------------------------------------------
const renderer = new THREE.WebGPURenderer({ canvas: $('canvas'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
await renderer.init();
if (!renderer.backend.isWebGPUBackend) {
  // 파동 계산(스토리지 텍스처 컴퓨트)은 WebGPU에서만 동작합니다.
  $('notice').hidden = false;
  $('panel').hidden = true;
  throw new Error('WebGPU가 필요합니다');
}
$('backend').textContent = 'WebGPU';

const scene = new THREE.Scene();
const wave = createWave(SIM);
const water = createWater(wave.texture, SPAN);
scene.add(createSkyDome(), water.mesh);

const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 1000);
camera.position.set(0, 5.2, 13);
camera.lookAt(0, 0, -5);
camera.updateMatrixWorld(); // 첫 렌더 전에도 클릭 좌표 변환이 맞도록

// ---- 후처리: 달빛만 번지는 블룸 · 비네트 · 그레인 ------------------------------
const scenePass = pass(scene, camera);
const sceneColor = scenePass.getTextureNode('output');
const glow = bloom(sceneColor, 0.9, 0.45, 1.0);
const vignette = smoothstep(1.1, 0.3, length(screenUV.sub(0.5).mul(vec2(1.25, 1.0))));
const pipeline = new THREE.RenderPipeline(renderer);
pipeline.outputNode = film(sceneColor.add(glow).mul(mix(float(0.55), float(1), vignette)), uniform(0.05));

function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.aspect < 1 ? 58 : 42; // 세로 화면에서는 더 넓게
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight, false);
}
addEventListener('resize', resize);
resize();

// ---- 물방울 -----------------------------------------------------------------
let dropScale = 1;
const raycaster = new THREE.Raycaster();
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hit = new THREE.Vector3();

/** 화면 좌표 → 수면 위 월드 좌표 (없으면 null) */
function pick(clientX, clientY) {
  const ndc = new THREE.Vector2((clientX / innerWidth) * 2 - 1, -(clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  return raycaster.ray.intersectPlane(plane, hit) ? hit.clone() : null;
}

/** 월드 좌표 (x, z)에 물방울 */
function dropAt(x, z, size = 1, strength = 1) {
  const gx = (x / SPAN + 0.5) * (SIM - 1);
  const gy = (z / SPAN + 0.5) * (SIM - 1);
  if (gx < 4 || gy < 4 || gx > SIM - 5 || gy > SIM - 5) return;
  wave.drop(gx, gy, 3.2 * size * dropScale, 1.4 * strength);
}

let idle = 0;
let nextAuto = 1;
let pressed = null;

$('canvas').addEventListener('pointerdown', (e) => {
  $('canvas').setPointerCapture(e.pointerId);
  const p = pick(e.clientX, e.clientY);
  if (p) dropAt(p.x, p.z, 1.4, 1.3);
  pressed = { t: 0 };
  idle = 0;
});
$('canvas').addEventListener('pointermove', (e) => {
  if (!pressed) return;
  idle = 0;
  if (pressed.t < 0.06) return; // 끌 때는 60ms마다 작은 물방울
  pressed.t = 0;
  const p = pick(e.clientX, e.clientY);
  if (p) dropAt(p.x, p.z, 0.8, 0.45);
});
const release = () => { pressed = null; };
$('canvas').addEventListener('pointerup', release);
$('canvas').addEventListener('pointercancel', release);

// 저절로 떨어지는 물방울: 화면에 보이는 수면(카메라 앞쪽) 안에서
function autoDrop() {
  const x = (Math.random() - 0.5) * 16;
  const z = -10 + Math.random() * 16;
  dropAt(x, z, 0.8 + Math.random() * 0.8, 0.7 + Math.random() * 0.6);
}

// ---- 마이크 -----------------------------------------------------------------
let mic = null;
let micLevel = 0;
let micCooldown = 0;
$('mic').addEventListener('click', async () => {
  if (mic) {
    mic.close();
    mic = null;
    micLevel = 0;
    wave.setNoise(0);
    $('mic').textContent = '🎤 마이크 켜기';
    $('micMeter').style.width = '0%';
    return;
  }
  try {
    $('mic').textContent = '권한 요청 중…';
    mic = await openMic();
    $('mic').textContent = '🎤 마이크 끄기';
  } catch (err) {
    console.warn('마이크를 열 수 없습니다', err);
    $('mic').textContent = '🎤 마이크 (권한 없음)';
  }
});

// ---- UI ---------------------------------------------------------------------
let paused = false;
let autoOn = true;
$('damp').addEventListener('input', (e) => { wave.uDamp.value = Number(e.target.value); });
$('size').addEventListener('input', (e) => { dropScale = Number(e.target.value); });
$('auto').addEventListener('change', (e) => { autoOn = e.target.checked; });
$('pause').addEventListener('click', () => {
  paused = !paused;
  $('pause').textContent = paused ? '재생' : '일시정지';
});
$('calm').addEventListener('click', () => wave.clear(renderer));
addEventListener('keydown', (e) => {
  if (e.key === 'h' || e.key === 'H' || e.key === 'ㅗ') document.body.classList.toggle('hide-ui');
});

// ---- 루프 -------------------------------------------------------------------
let last = performance.now();
let frames = 0;
let fpsTime = last;

renderer.setAnimationLoop((now) => {
  const dt = Math.min((now - last) / 1000, 1 / 20);
  last = now;
  if (pressed) pressed.t += dt;

  if (!paused) {
    water.uTime.value += dt;

    idle += dt;
    if (autoOn && idle > AUTO_IDLE) {
      nextAuto -= dt;
      if (nextAuto <= 0) {
        autoDrop();
        nextAuto = AUTO_EVERY[0] + Math.random() * (AUTO_EVERY[1] - AUTO_EVERY[0]);
      }
    }

    if (mic) {
      micLevel = mic.read(dt);
      $('micMeter').style.width = `${Math.round(micLevel * 100)}%`;
      wave.setNoise(micLevel * 0.35); // 수면 전체가 잘게 떨림
      micCooldown -= dt;
      if (micLevel > 0.35 && micCooldown <= 0) { // 큰 소리 = 물방울
        autoDrop();
        micCooldown = 0.12;
      }
    }

    wave.step(renderer);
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
window.__ripple = {
  drop: (x, z, size = 1.4) => dropAt(x, z, size, 1.3),
  rain: (n = 12) => { for (let i = 0; i < n; i++) autoDrop(); },
  calm: () => wave.clear(renderer),
  pause: (v = true) => { paused = v; },
  /** 파동 높이 버퍼의 최소·최대 (수치 진단용) */
  async range() {
    const data = new Float32Array(await renderer.getArrayBufferAsync(wave.buffer.value));
    let lo = Infinity, hi = -Infinity;
    for (const v of data) { if (v < lo) lo = v; if (v > hi) hi = v; }
    return { lo, hi };
  },
  camera,
};
