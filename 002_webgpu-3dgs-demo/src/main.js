import { PerspectiveCamera, REVISION } from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { createSplatLayer } from './splatLayer.js';
import { createFxLayer } from './fxLayer.js';

// 공용 에셋 폴더(assets/splat/butterfly.spz)에 파일이 있으면 그것을, 없으면 온라인 원본을 씁니다.
const LOCAL_SPLAT = `${import.meta.env.BASE_URL}assets/splat/butterfly.spz`;
const REMOTE_SPLAT = 'https://sparkjs.dev/assets/splats/butterfly.spz';

async function resolveDefaultSplat() {
  try {
    const res = await fetch(LOCAL_SPLAT, { method: 'HEAD' });
    // 정적 호스팅에 따라 없는 파일에 index.html(200)을 돌려주기도 하므로 HTML이면 '없음'으로 봅니다.
    if (res.ok && !res.headers.get('content-type')?.includes('text/html')) return LOCAL_SPLAT;
  } catch {}
  return REMOTE_SPLAT;
}

const $ = (id) => document.getElementById(id);
const setStatus = (id, text, cls = '') => {
  const el = $(id);
  el.textContent = text;
  el.className = cls;
};

$('rev').textContent = `r${REVISION}`;

// 두 렌더러가 하나의 카메라를 공유합니다.
// three 와 three/webgpu 는 같은 three.core.js 를 쓰므로 Object3D/Camera 클래스가 호환됩니다.
const camera = new PerspectiveCamera(50, innerWidth / innerHeight, 0.01, 200);
camera.position.set(0, 0.2, 5.2);

const stage = $('stage');
const controls = new OrbitControls(camera, stage);
controls.enableDamping = true;
controls.minDistance = 1.5;
controls.maxDistance = 15;

const splat = createSplatLayer($('splat-canvas'));

let fx = null;
try {
  fx = await createFxLayer($('fx-canvas'));
  setStatus('backend', fx.isWebGPU ? 'WebGPU' : 'WebGL2 (WebGPU 미지원 → 폴백)', fx.isWebGPU ? 'ok' : 'warn');
} catch (err) {
  console.error(err);
  setStatus('backend', `초기화 실패: ${err.message}`, 'err');
}

function resize() {
  const w = innerWidth;
  const h = innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  splat.setSize(w, h);
  fx?.setSize(w, h);
}
addEventListener('resize', resize);
resize();

// ---- 스플랫 로딩 -----------------------------------------------------------
async function loadSplat(source, label) {
  setStatus('splat-status', `${label} 로딩 중…`);
  try {
    const mesh = await splat.load(source);
    if (mesh) setStatus('splat-status', `${label} · ${splat.numSplats.toLocaleString()} splats`, 'ok');
  } catch (err) {
    console.error(err);
    setStatus('splat-status', `로드 실패: ${err.message ?? err}`, 'err');
  }
}

async function loadFile(file) {
  if (!file) return;
  const fileBytes = await file.arrayBuffer();
  loadSplat({ fileBytes, fileName: file.name }, file.name);
}

loadSplat({ url: await resolveDefaultSplat() }, 'butterfly.spz');

$('file').addEventListener('change', (e) => loadFile(e.target.files[0]));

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
  loadFile(e.dataTransfer.files[0]);
});

// ---- UI 토글 ---------------------------------------------------------------
$('flip').addEventListener('change', (e) => splat.setFlip(e.target.checked));
$('frame').addEventListener('change', (e) => fx && (fx.frame.visible = e.target.checked));
$('snow').addEventListener('change', (e) => fx && (fx.particles.visible = e.target.checked));

// ---- 렌더 루프 -------------------------------------------------------------
// 한 루프에서 두 레이어를 순서대로 그려 프레임이 어긋나지 않게 합니다.
let last = performance.now();
let frames = 0;
let fpsTime = last;

function animate(now) {
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;

  if ($('spin').checked) splat.spin.rotation.y += dt * 0.4;
  controls.update(dt);

  splat.render(camera);
  fx?.render(camera, dt);

  frames++;
  if (now - fpsTime > 500) {
    $('fps').textContent = Math.round((frames * 1000) / (now - fpsTime));
    frames = 0;
    fpsTime = now;
  }
}

if (fx) fx.renderer.setAnimationLoop(animate);
else {
  const loop = (t) => {
    animate(t);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
