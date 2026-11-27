import * as THREE from 'three/webgpu';
import { createBreathingSphere, createFloorGlow, LOOKS } from './sphere.js';
import { applyBackground, createPipeline } from './background.js';
import { createStudioEnvironment } from './environment.js';

const INHALE_RATIO = 2.5 / 6; // 한 주기 중 들숨 비율 (6초 기준 들숨 2.5초 · 날숨 3.5초)
const DEEP_LENGTH = 4.5; // 깊은 숨 길이(초)

const $ = (id) => document.getElementById(id);

// ---- 렌더러 / 씬 -----------------------------------------------------------
const renderer = new THREE.WebGPURenderer({ canvas: $('canvas'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
await renderer.init();
$('backend').textContent = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';

const scene = new THREE.Scene();
applyBackground(scene);
scene.environment = createStudioEnvironment(renderer); // 반사·굴절용 (배경에는 보이지 않음)

const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
camera.position.set(0, 0.15, 7.2);
camera.lookAt(0, -0.05, 0);

// 빛: 왼쪽 위 키 라이트 · 오른쪽 아래 약한 채움 · 뒤쪽 림 라이트
const key = new THREE.DirectionalLight(0xffffff, 1.7);
key.position.set(-3, 4, 3);
const fill = new THREE.DirectionalLight(0xc9ccd6, 0.35);
fill.position.set(3, -1, 2);
const rim = new THREE.DirectionalLight(0xffffff, 1.6);
rim.position.set(1.5, 2, -4);
scene.add(key, fill, rim, new THREE.HemisphereLight(0x8a8a90, 0x050506, 0.25));

const sphere = createBreathingSphere();
scene.add(sphere.mesh);
const floor = createFloorGlow();
scene.add(floor.mesh);

const { pipeline } = createPipeline(renderer, scene, camera);

function resize() {
  const w = innerWidth;
  const h = innerHeight;
  camera.aspect = w / h;
  // 좁은 화면에서도 구체가 잘리지 않도록 거리 조정
  camera.position.z = Math.max(7.2, 7.2 / Math.min(1, camera.aspect * 1.1));
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
}
addEventListener('resize', resize);
resize();

// ---- 숨 곡선 ----------------------------------------------------------------
const easeInOut = (t) => 0.5 - 0.5 * Math.cos(Math.PI * t);
/** 주기 안의 위치 phase(0..1) → 숨 크기(0..1) */
function breathAt(phase) {
  if (phase < INHALE_RATIO) return easeInOut(phase / INHALE_RATIO);
  return 1 - easeInOut((phase - INHALE_RATIO) / (1 - INHALE_RATIO));
}

// ---- 마우스: 구체 근처에 오면 그쪽으로 당겨짐 ---------------------------------
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const pullSphere = new THREE.Sphere(new THREE.Vector3(), 1.35); // 당김이 시작되는 범위
const hit = new THREE.Vector3();
let mouseTarget = 0;

addEventListener('pointermove', (e) => {
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  if (ray.ray.intersectSphere(pullSphere, hit)) {
    sphere.uMouseDir.value.copy(hit).normalize();
    mouseTarget = 1;
  } else {
    // 구체 밖이면 가장 가까운 쪽으로 약하게
    ray.ray.closestPointToPoint(pullSphere.center, hit);
    const dist = hit.length();
    sphere.uMouseDir.value.copy(hit).normalize();
    mouseTarget = Math.max(0, 1 - (dist - pullSphere.radius) / 0.6);
  }
});
addEventListener('pointerleave', () => {
  mouseTarget = 0;
});

// 클릭: 깊은 숨 + 클릭한 쪽에서 잔물결
let deepClock = Infinity;
$('canvas').addEventListener('pointerdown', (e) => {
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const target = ray.ray.intersectSphere(pullSphere, hit) ? hit.clone() : camera.position.clone();
  sphere.uDeepDir.value.copy(target).normalize();
  deepClock = 0;
});

// ---- UI ---------------------------------------------------------------------
let period = Number($('period').value);
let paused = false;
$('period').addEventListener('input', (e) => {
  period = Number(e.target.value);
  $('period-value').textContent = `${period}초`;
});
$('ripple').addEventListener('input', (e) => {
  sphere.uRipple.value = Number(e.target.value);
});
$('pause').addEventListener('click', () => {
  paused = !paused;
  $('pause').textContent = paused ? '재생' : '일시정지';
});
const lookNames = Object.keys(LOOKS);
function setLook(name) {
  sphere.setLook(name);
  $('look').value = name;
}
$('look').addEventListener('change', (e) => setLook(e.target.value));
addEventListener('keydown', (e) => {
  if (e.key === 'h' || e.key === 'H' || e.key === 'ㅗ') document.body.classList.toggle('hide-ui');
  const n = Number(e.key);
  if (n >= 1 && n <= lookNames.length) setLook(lookNames[n - 1]); // 1~4: 질감 바로 바꾸기
});

// ---- 루프 -------------------------------------------------------------------
let phase = 0;
let time = 0;
let mouse = 0;
let last = performance.now();
let frames = 0;
let fpsTime = last;

renderer.setAnimationLoop((now) => {
  const dt = Math.min((now - last) / 1000, 1 / 20);
  last = now;

  if (!paused) {
    time += dt;
    phase = (phase + dt / period) % 1;
    deepClock += dt;
  }

  const breath = breathAt(phase);
  // 깊은 숨: 빠르게 들이쉬고(1초) 천천히 내쉼
  const deep = deepClock < DEEP_LENGTH
    ? (deepClock < 1 ? easeInOut(deepClock) : 1 - easeInOut((deepClock - 1) / (DEEP_LENGTH - 1)))
    : 0;
  mouse += (mouseTarget - mouse) * (1 - Math.exp(-dt * (mouseTarget > mouse ? 3 : 1.2)));

  sphere.update(dt);
  sphere.uTime.value = time;
  sphere.uBreath.value = breath;
  sphere.uDeep.value = deep;
  sphere.uDeepTime.value = Math.min(deepClock, 100);
  sphere.uMouse.value = mouse;
  sphere.mesh.position.y = Math.sin(time * 0.35) * 0.04; // 아주 느리게 떠 있는 느낌
  floor.uGlow.value = 0.35 + breath * 0.5 + deep * 0.4;

  pipeline.render();

  frames++;
  if (now - fpsTime > 500) {
    $('fps').textContent = Math.round((frames * 1000) / (now - fpsTime));
    $('phase').textContent = phase < INHALE_RATIO ? '들숨' : '날숨';
    frames = 0;
    fpsTime = now;
  }
});

// 테스트·디버그용: 숨 위치 이동 (0 = 날숨 끝, INHALE_RATIO = 들숨 끝), 깊은 숨
window.__phase = (p) => { phase = p; };
window.__pause = (v = true) => { paused = v; };
