import * as THREE from 'three/webgpu';
import { loadFont, sampleText } from './textSampler.js';
import { createDustField } from './dustField.js';
import { applyBackground, createPipeline } from './background.js';

const DEFAULT_TEXT = '이 또한 지나가리!';
const WORLD_WIDTH = 9;

// 타임라인 (초): 머무름 → 흩어짐 → 떠다님 → 모임 → 머무름 … 반복
const HOLD = 4.5;
const SCATTER = 4.0;
const DRIFT = 2.5;
const GATHER = 4.5;
const CYCLE = HOLD + SCATTER + DRIFT + GATHER;
const FRONT_END = 1.3; // 바람 전선이 끝까지 지나간 값

const $ = (id) => document.getElementById(id);

// ---- 렌더러 / 씬 -----------------------------------------------------------
const renderer = new THREE.WebGPURenderer({ canvas: $('canvas'), antialias: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
await renderer.init();
const isWebGPU = renderer.backend.isWebGPUBackend === true;
$('backend').textContent = isWebGPU ? 'WebGPU' : 'WebGL2';
$('backend').className = isWebGPU ? 'ok' : 'warn';

const scene = new THREE.Scene();
applyBackground(scene);

const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
camera.position.set(0, 0, 18);

const { pipeline } = createPipeline(renderer, scene, camera);

function resize() {
  const w = innerWidth;
  const h = innerHeight;
  camera.aspect = w / h;
  // 문장이 화면 너비의 약 72%를 차지하도록 거리 조정 (좁은 화면 대응)
  const halfFov = THREE.MathUtils.degToRad(camera.fov / 2);
  const fitDist = WORLD_WIDTH / 0.72 / 2 / (Math.tan(halfFov) * camera.aspect);
  camera.position.z = Math.max(18, fitDist);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
}
addEventListener('resize', resize);
resize();

// ---- 입자장 -----------------------------------------------------------------
const fontOk = await loadFont();
if (!fontOk) $('backend').textContent += ' · 시스템 폰트';

let text = DEFAULT_TEXT;
let count = Number($('particles').value);
let field = null;

async function rebuild() {
  if (field) {
    scene.remove(field.sprite);
    field.dispose();
  }
  field = createDustField(sampleText(text, count, WORLD_WIDTH), count);
  scene.add(field.sprite);
  await renderer.computeAsync(field.init);
  $('count').textContent = count.toLocaleString();
  elapsed = 0;
}

let elapsed = 0;
await rebuild();

// ---- 마우스 → 문장 평면(z = 0) 위의 점 -----------------------------------------
const ndc = new THREE.Vector2();
const ray = new THREE.Raycaster();
const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
const hit = new THREE.Vector3();
let mouseEnergy = 0;
let lastPointer = null;

addEventListener('pointermove', (e) => {
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  if (!ray.ray.intersectPlane(plane, hit)) return;
  field.uMouse.value.copy(hit);
  if (lastPointer) {
    const moved = Math.hypot(e.clientX - lastPointer.x, e.clientY - lastPointer.y);
    mouseEnergy = Math.min(1, mouseEnergy + moved / 60);
  }
  lastPointer = { x: e.clientX, y: e.clientY };
});
addEventListener('pointerleave', () => {
  lastPointer = null;
  field.uMouse.value.set(999, 999, 0);
});

// ---- UI ---------------------------------------------------------------------
let paused = false;
$('text').value = text;
$('text-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const next = $('text').value.trim();
  if (!next || next === text) return;
  text = next;
  await rebuild();
});
$('particles').addEventListener('change', async (e) => {
  count = Number(e.target.value);
  await rebuild();
});
$('pause').addEventListener('click', () => {
  paused = !paused;
  $('pause').textContent = paused ? '재생' : '일시정지';
});
addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
  if (e.key === 'h' || e.key === 'H' || e.key === 'ㅗ') document.body.classList.toggle('hide-ui');
});

// ---- 타임라인 ---------------------------------------------------------------
const smooth = (t) => t * t * (3 - 2 * t);
function fronts(t) {
  let scatter = 0;
  let gather = 0;
  if (t >= HOLD) scatter = smooth(Math.min(1, (t - HOLD) / SCATTER)) * FRONT_END;
  if (t >= HOLD + SCATTER + DRIFT) gather = smooth(Math.min(1, (t - HOLD - SCATTER - DRIFT) / GATHER)) * FRONT_END;
  return { scatter, gather };
}

// ---- 루프 -------------------------------------------------------------------
let last = performance.now();
let time = 0;
let frames = 0;
let fpsTime = last;

renderer.setAnimationLoop((now) => {
  const dt = Math.min((now - last) / 1000, 1 / 30);
  last = now;

  if (!paused) {
    elapsed = (elapsed + dt) % CYCLE;
    time += dt;
    const { scatter, gather } = fronts(elapsed);
    field.uScatter.value = scatter;
    field.uGather.value = gather;
    field.uTime.value = time;
    field.uDt.value = dt;

    mouseEnergy *= Math.exp(-dt * 2.5);
    field.uMouseForce.value = mouseEnergy;
    renderer.compute(field.update);
  }

  pipeline.render();

  frames++;
  if (now - fpsTime > 500) {
    $('fps').textContent = Math.round((frames * 1000) / (now - fpsTime));
    frames = 0;
    fpsTime = now;
  }
});

// 테스트·디버그용: 타임라인 특정 시점으로 이동 (예: window.__seek(9))
window.__seek = (t) => {
  elapsed = t % CYCLE;
};
