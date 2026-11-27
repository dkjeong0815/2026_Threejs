import * as THREE from 'three/webgpu';
import { pass, uniform } from 'three/tsl';
import { film } from 'three/addons/tsl/display/FilmNode.js';
import { createBokeh } from './bokeh.js';
import { createDrops } from './drops.js';
import { createGlass } from './glass.js';

const $ = (id) => document.getElementById(id);

// ---- 렌더러 -----------------------------------------------------------------
const renderer = new THREE.WebGPURenderer({ canvas: $('canvas'), antialias: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
await renderer.init();
$('backend').textContent = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';

const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

const bokeh = createBokeh();
const drops = createDrops();
const glass = createGlass(bokeh, drops);
scene.add(glass.mesh);

// ---- 후처리: 고운 필름 그레인 --------------------------------------------------
const scenePass = pass(scene, camera);
const pipeline = new THREE.RenderPipeline(renderer);
pipeline.outputNode = film(scenePass.getTextureNode('output'), uniform(0.05));

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  glass.uScreenAspect.value = innerWidth / innerHeight;
  drops.resize(innerWidth, innerHeight);
}
addEventListener('resize', resize);
resize();
// 시작할 때 이미 맺혀 있는 방울들
for (let i = 0; i < 260; i++) drops.spawn();

// ---- 문질러 닦기 ---------------------------------------------------------------
let wiping = null;
function wipeLine(x0, y0, x1, y1) {
  const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 14));
  for (let i = 1; i <= steps; i++) drops.wipe(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, wipeRadius);
}
let wipeRadius = 56;
$('canvas').addEventListener('pointerdown', (e) => {
  $('canvas').setPointerCapture(e.pointerId);
  wiping = { x: e.clientX, y: e.clientY };
  drops.wipe(e.clientX, e.clientY, wipeRadius);
});
$('canvas').addEventListener('pointermove', (e) => {
  if (!wiping) return;
  wipeLine(wiping.x, wiping.y, e.clientX, e.clientY);
  wiping = { x: e.clientX, y: e.clientY };
});
const stop = () => { wiping = null; };
$('canvas').addEventListener('pointerup', stop);
$('canvas').addEventListener('pointercancel', stop);

// ---- UI ---------------------------------------------------------------------
let paused = false;
$('rain').addEventListener('input', (e) => { drops.params.rain = Number(e.target.value); });
$('fog').addEventListener('input', (e) => { drops.params.fogReturn = Number(e.target.value); });
$('brush').addEventListener('input', (e) => { wipeRadius = Number(e.target.value); });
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

renderer.setAnimationLoop((now) => {
  const dt = Math.min((now - last) / 1000, 1 / 20);
  last = now;
  if (!paused) {
    glass.uTime.value += dt;
    drops.update(dt);
  }
  pipeline.render();

  frames++;
  if (now - fpsTime > 500) {
    $('fps').textContent = Math.round((frames * 1000) / (now - fpsTime));
    $('count').textContent = drops.count;
    frames = 0;
    fpsTime = now;
  }
});

// 테스트·디버그용
window.__rain = {
  wipe: (x0, y0, x1, y1) => wipeLine(x0, y0, x1, y1),
  spawn: (n = 50) => { for (let i = 0; i < n; i++) drops.spawn(); },
  big: (x, y, r = 14) => drops.spawn(x, y, r),
  pause: (v = true) => { paused = v; },
  step: (sec = 1) => { for (let t = 0; t < sec; t += 1 / 60) drops.update(1 / 60); },
  get count() { return drops.count; },
};
