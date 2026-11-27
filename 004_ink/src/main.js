import * as THREE from 'three/webgpu';
import { createFluid } from './fluid.js';
import { createInkScreen } from './inkRender.js';
import { readImage, imageToInk } from './imageLoader.js';

const SIM_LONG_SIDE = 256; // 물 격자의 긴 변 칸 수 (먹 격자는 3배)
const IMAGE_HOLD = 2; // 불러온 이미지를 멈춰 보여주는 시간(초)

// 종이 프리셋: 종이 색 / 먹 색
const PAPERS = {
  hanji: { paper: '#f2eee6', ink: '#0c0c0d' },
  white: { paper: '#fbfbfa', ink: '#0b0b0b' },
  grey: { paper: '#d9d8d5', ink: '#111112' },
  indigo: { paper: '#1b2740', ink: '#eef0f4' },
  black: { paper: '#121213', ink: '#ecebe7' },
};
const AUTO_IDLE = 4; // 마지막 조작 후 이 시간(초)이 지나면 저절로 떨어지기 시작
const AUTO_EVERY = [6, 10]; // 저절로 떨어지는 간격(초)

const $ = (id) => document.getElementById(id);

// ---- 렌더러 -----------------------------------------------------------------
const renderer = new THREE.WebGPURenderer({ canvas: $('canvas'), antialias: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
await renderer.init();

if (!renderer.backend.isWebGPUBackend) {
  // 유체 계산(스토리지 텍스처 컴퓨트)은 WebGPU에서만 동작합니다.
  $('notice').hidden = false;
  $('panel').hidden = true;
  throw new Error('WebGPU가 필요합니다');
}
$('backend').textContent = 'WebGPU';

const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

// ---- 유체 + 화면 ------------------------------------------------------------
let fluid = null;
let screen = null;

function simSize() {
  const aspect = innerWidth / innerHeight;
  // 컴퓨트 디스패치에 맞게 64의 배수 칸이 되도록 맞춤
  if (aspect >= 1) return { width: SIM_LONG_SIDE, height: Math.max(64, Math.round(SIM_LONG_SIDE / aspect / 8) * 8) };
  return { width: Math.max(64, Math.round((SIM_LONG_SIDE * aspect) / 64) * 64), height: SIM_LONG_SIDE };
}

function build() {
  if (screen) {
    scene.remove(screen.mesh);
    screen.dispose();
  }
  fluid?.dispose();
  fluid = createFluid({ ...simSize(), dyeScale: 3 });
  screen = createInkScreen(fluid.dyeTexture);
  screen.uAspect.value = innerWidth / innerHeight;
  screen.uInk.value = Number($('ink').value);
  screen.setColors(colors.paper, colors.ink);
  scene.add(screen.mesh);
}

// ---- 종이 색 ------------------------------------------------------------------
let colors = { ...PAPERS.hanji };
const isDark = (hex) => new THREE.Color(hex).getHSL({ h: 0, s: 0, l: 0 }).l < 0.45;

function applyPaper(paper, ink) {
  colors = { paper, ink };
  screen?.setColors(paper, ink);
  document.body.style.background = paper;
  document.body.classList.toggle('dark', isDark(paper));
  $('paper-color').value = paper;
}

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
}
resize();
build();

let resizeTimer = 0;
let lastAspect = innerWidth / innerHeight;
addEventListener('resize', () => {
  resize();
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    const a = innerWidth / innerHeight;
    if (Math.abs(a - lastAspect) > 0.05) {
      lastAspect = a;
      build(); // 화면 비율이 바뀌면 격자를 새로 만듦 (그려진 먹은 비워짐)
    }
  }, 250);
});

// ---- 입력: 클릭 = 먹 한 방울, 드래그 = 물 휘젓기 -----------------------------
const toGrid = (e) => ({
  x: (e.clientX / innerWidth) * fluid.W - 0.5,
  y: (1 - e.clientY / innerHeight) * fluid.H - 0.5,
});

let lastInput = -Infinity;
let pointer = null; // { x, y, moved }

function dropAt(x, y, scale = 1) {
  fluid.drop(x, y, {
    radius: (6 + Math.random() * 3) * scale,
    ink: 2.4 + Math.random() * 1.2,
    burst: 170 + Math.random() * 80,
  });
}

$('canvas').addEventListener('pointerdown', (e) => {
  $('canvas').setPointerCapture(e.pointerId);
  const g = toGrid(e);
  pointer = { ...g, startX: g.x, startY: g.y, moved: 0 };
  lastInput = clock;
  fluid.release(); // 이미지를 멈춰 보여주는 중이면 바로 번지기 시작
});
$('canvas').addEventListener('pointermove', (e) => {
  if (!pointer) return;
  const g = toGrid(e);
  const dx = g.x - pointer.x;
  const dy = g.y - pointer.y;
  pointer.moved += Math.hypot(dx, dy);
  // 드래그 속도에 비례하는 힘 (칸/초)
  fluid.stir(g.x, g.y, dx * 22, dy * 22, 6);
  pointer.x = g.x;
  pointer.y = g.y;
  lastInput = clock;
});
// 거의 움직이지 않고 뗐으면 "클릭" → 그 자리에 먹 한 방울 (드래그는 물만 휘저음)
$('canvas').addEventListener('pointerup', () => {
  if (pointer && pointer.moved < 2) dropAt(pointer.startX, pointer.startY);
  pointer = null;
});
$('canvas').addEventListener('pointercancel', () => {
  pointer = null;
});

// ---- 저절로 떨어지는 먹 --------------------------------------------------------
let nextAuto = 1.2; // 처음 열었을 때 곧 한 방울
function autoDrop() {
  const x = fluid.W * (0.2 + Math.random() * 0.6);
  const y = fluid.H * (0.22 + Math.random() * 0.56);
  dropAt(x, y, 0.9 + Math.random() * 0.5);
}

// ---- UI ---------------------------------------------------------------------
let paused = false;
$('ink').addEventListener('input', (e) => {
  screen.uInk.value = Number(e.target.value);
});
$('pause').addEventListener('click', () => {
  paused = !paused;
  $('pause').textContent = paused ? '재생' : '일시정지';
});
$('clear').addEventListener('click', () => {
  fluid.release();
  fluid.clear(renderer);
});

$('paper').addEventListener('change', (e) => {
  const preset = PAPERS[e.target.value];
  if (preset) applyPaper(preset.paper, preset.ink);
  else $('paper-color').click(); // 직접 고르기
});
$('paper-color').addEventListener('input', (e) => {
  // 직접 고른 종이: 밝으면 검정 먹, 어두우면 흰 먹
  const paper = e.target.value;
  $('paper').value = 'custom';
  applyPaper(paper, isDark(paper) ? '#ecebe7' : '#0c0c0d');
});

// ---- 이미지 → 먹 --------------------------------------------------------------
let lastImage = null;

function showImage(image) {
  lastImage = image;
  const data = imageToInk(image, fluid.DW, fluid.DH);
  fluid.loadInk(renderer, data, IMAGE_HOLD);
  lastInput = clock + 12; // 이미지가 풀리는 동안은 저절로 떨어지는 먹을 잠시 멈춤
  $('replay').disabled = false;
}

async function openImage(source) {
  try {
    showImage(await readImage(source));
  } catch (err) {
    console.warn('이미지를 열 수 없습니다', err);
  }
}

$('open').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', (e) => {
  if (e.target.files[0]) openImage(e.target.files[0]);
  e.target.value = '';
});
$('replay').addEventListener('click', () => lastImage && showImage(lastImage));

let dragDepth = 0;
addEventListener('dragenter', (e) => {
  e.preventDefault();
  dragDepth++;
  document.body.classList.add('dragging');
});
addEventListener('dragleave', () => {
  if (--dragDepth <= 0) {
    dragDepth = 0;
    document.body.classList.remove('dragging');
  }
});
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  document.body.classList.remove('dragging');
  const file = [...e.dataTransfer.files].find((f) => f.type.startsWith('image/'));
  if (file) openImage(file);
});
addEventListener('keydown', (e) => {
  if (e.key === 'h' || e.key === 'H' || e.key === 'ㅗ') document.body.classList.toggle('hide-ui');
});

// ---- 루프 -------------------------------------------------------------------
let clock = 0;
let last = performance.now();
let frames = 0;
let fpsTime = last;

renderer.setAnimationLoop((now) => {
  const dt = Math.min((now - last) / 1000, 1 / 30);
  last = now;

  if (!paused) {
    clock += dt;
    if ($('auto').checked && clock - lastInput > AUTO_IDLE && clock > nextAuto) {
      autoDrop();
      nextAuto = clock + AUTO_EVERY[0] + Math.random() * (AUTO_EVERY[1] - AUTO_EVERY[0]);
    }
    fluid.step(renderer, dt);
  }
  renderer.render(scene, camera);

  frames++;
  if (now - fpsTime > 500) {
    $('fps').textContent = Math.round((frames * 1000) / (now - fpsTime));
    frames = 0;
    fpsTime = now;
  }
});

// 테스트·디버그용: 화면 비율 좌표(0..1, 위쪽이 0)에 먹 한 방울
window.__drop = (u, v) => dropAt(u * fluid.W, (1 - v) * fluid.H);
window.__showImage = (source) => (source instanceof HTMLCanvasElement ? showImage(source) : openImage(source));
// 디버그: 먹 총량·최대 속도 읽기
window.__stats = async () => {
  const { velA, dyeA } = fluid.debugBuffers;
  const v = new Float32Array(await renderer.getArrayBufferAsync(velA.value));
  const d = new Float32Array(await renderer.getArrayBufferAsync(dyeA.value));
  let vmax = 0, ink = 0, dmax = 0;
  for (let i = 0; i < v.length; i += 2) vmax = Math.max(vmax, Math.hypot(v[i], v[i + 1]));
  for (const x of d) { ink += x; dmax = Math.max(dmax, x); }
  return { vmax: +vmax.toFixed(1), ink: +ink.toFixed(0), dmax: +dmax.toFixed(2) };
};
