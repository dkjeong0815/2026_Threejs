import * as THREE from 'three/webgpu';
import { pass, screenUV, smoothstep, length, vec2, float, mix, uniform, texture } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { film } from 'three/addons/tsl/display/FilmNode.js';
import { spectrum, refractiveIndex, triangle, edges, trace, reflect } from './optics.js';
import { createBeams } from './beams.js';
import { createPrism } from './prism.js';
import { createDust } from './dust.js';

const SIDE = 2.6; // 프리즘 한 변
const DEPTH = 1.8;
const SAMPLES = 56; // 파장 샘플 수
const BEAM_W = 0.15;
const FAN_GROW = 0.012; // 프리즘을 나온 뒤 빛줄기 폭이 넓어지는 비율 (파장 사이 틈 메우기)
const IDLE_AFTER = 4; // 마우스가 멈추고 이 시간(초)이 지나면 빛이 저절로 천천히 움직임

const $ = (id) => document.getElementById(id);

// ---- 렌더러 -----------------------------------------------------------------
const renderer = new THREE.WebGPURenderer({ canvas: $('canvas'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
await renderer.init();
$('backend').textContent = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';

const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
camera.position.set(0.9, 0.7, 13);
camera.lookAt(0.6, 0, 0);

// 빛줄기는 따로 렌더 타깃에 그린 뒤, 화면에 더하고 먼지가 그 색을 읽습니다.
const beamScene = new THREE.Scene();
const beams = createBeams();
beamScene.add(beams.mesh);
const beamTarget = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType });

const scene = new THREE.Scene();
scene.background = new THREE.Color('#000000');
const prism = createPrism(SIDE, DEPTH);
const dust = createDust(beamTarget.texture);
scene.add(prism, dust.sprite);

// ---- 후처리: 장면 + 빛줄기 → 블룸 · 비네트 · 그레인 ---------------------------
const scenePass = pass(scene, camera);
const combined = scenePass.getTextureNode('output').add(texture(beamTarget.texture, screenUV));
const glow = bloom(combined, 0.7, 0.5, 0.95);
const vignette = smoothstep(1.15, 0.35, length(screenUV.sub(0.5).mul(vec2(1.2, 1.0))));
const pipeline = new THREE.RenderPipeline(renderer);
pipeline.outputNode = film(combined.add(glow).mul(mix(float(0.5), float(1), vignette)), uniform(0.05));

function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.fov = camera.aspect < 1 ? 60 : 36;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight, false);
  const pr = renderer.getPixelRatio();
  beamTarget.setSize(Math.round(innerWidth * pr), Math.round(innerHeight * pr));
}
addEventListener('resize', resize);
resize();

// ---- 상태 -------------------------------------------------------------------
let theta = THREE.MathUtils.degToRad(0); // 프리즘 회전
let incidence = THREE.MathUtils.degToRad(16); // 빛줄기 방향 (가로 기준, 위로 +)
let targetIncidence = incidence;
let dispersion = 0.03;
let mode = 'smooth';
let spec = spectrum(SAMPLES, mode);
let idle = 0;
let paused = false;
let time = 0;

function setMode(m) {
  mode = m;
  spec = spectrum(SAMPLES, mode);
}

/** 빛 경로를 다시 계산해 빛줄기 띠를 만듦 */
function rebuild() {
  const tri = triangle([0, 0], SIDE, theta);
  const list = edges(tri);
  // 빛은 늘 왼쪽을 향한 면의 가운데를 지나도록 (프리즘을 돌려도 빛이 빗나가지 않게)
  const left = list.reduce((a, e) => (e.n[0] < a.n[0] ? e : a));
  const target = [(left.p[0] + left.q[0]) / 2, (left.p[1] + left.q[1]) / 2];
  const dir = [Math.cos(incidence), Math.sin(incidence)];
  const origin = [target[0] - dir[0] * 30, target[1] - dir[1] * 30];

  beams.begin();
  let drawnIncoming = false;
  for (const s of spec) {
    const { segments, firstHit } = trace(origin, dir, list, refractiveIndex(s.um, dispersion));
    if (!drawnIncoming) {
      // 들어오는 흰 빛 + 첫 면에서 조금 반사되는 빛
      const seg = segments[0];
      beams.add(seg.a, seg.b, BEAM_W, [1, 1, 1], 0);
      if (firstHit) {
        const r = reflect(firstHit.dir, firstHit.normal);
        beams.add(firstHit.point, [firstHit.point[0] + r[0] * 30, firstHit.point[1] + r[1] * 30], BEAM_W, [0.035, 0.035, 0.04], 30);
      }
      drawnIncoming = true;
    }
    let dist = Math.hypot(segments[0].b[0] - segments[0].a[0], segments[0].b[1] - segments[0].a[1]);
    for (let i = 1; i < segments.length; i++) {
      const seg = segments[i];
      const w = seg.weight;
      const len = Math.hypot(seg.b[0] - seg.a[0], seg.b[1] - seg.a[1]);
      // 광원에서 30 이후(프리즘을 지난 뒤)부터 조금씩 넓어짐
      const width = (d) => BEAM_W + Math.max(0, d - 32) * FAN_GROW;
      beams.add(seg.a, seg.b, width(dist), [s.rgb[0] * w, s.rgb[1] * w, s.rgb[2] * w], dist, width(dist + len));
      dist += len;
    }
  }
  beams.end();
  prism.rotation.z = theta;
}

// ---- 입력: 마우스 높이 = 입사각, 끌기 = 프리즘 회전 ------------------------------
let drag = null;
$('canvas').addEventListener('pointermove', (e) => {
  idle = 0;
  if (drag) {
    theta += (e.clientX - drag.x) * 0.006 - (e.clientY - drag.y) * 0.002;
    drag = { x: e.clientX, y: e.clientY };
    return;
  }
  // 광원이 마우스 높이를 따라감: 위에 있으면 빛이 내려오고, 아래에 있으면 올라감
  const t = e.clientY / innerHeight; // 0(위) → 1(아래)
  targetIncidence = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(-6, 38, t));
});
$('canvas').addEventListener('pointerdown', (e) => {
  $('canvas').setPointerCapture(e.pointerId);
  drag = { x: e.clientX, y: e.clientY };
});
const endDrag = () => { drag = null; };
$('canvas').addEventListener('pointerup', endDrag);
$('canvas').addEventListener('pointercancel', endDrag);

// ---- UI ---------------------------------------------------------------------
$('gain').addEventListener('input', (e) => { beams.uGain.value = Number(e.target.value); });
$('disp').addEventListener('input', (e) => { dispersion = Number(e.target.value); });
$('dust').addEventListener('input', (e) => { dust.uAmount.value = Number(e.target.value); });
$('mode').addEventListener('change', (e) => setMode(e.target.value));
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
    time += dt;
    idle += dt;
    if (idle > IDLE_AFTER && !drag) {
      // 가만두면 빛이 천천히 오르내리고 프리즘이 조금씩 흔들림
      targetIncidence = THREE.MathUtils.degToRad(16 + Math.sin(time * 0.17) * 14);
      theta += Math.sin(time * 0.11) * 0.04 * dt;
    }
    incidence += (targetIncidence - incidence) * (1 - Math.exp(-dt * 5));
    beams.uTime.value = time;
    dust.uTime.value = time;
  }

  rebuild();
  renderer.setRenderTarget(beamTarget);
  renderer.render(beamScene, camera);
  renderer.setRenderTarget(null);
  pipeline.render();

  frames++;
  if (now - fpsTime > 500) {
    $('fps').textContent = Math.round((frames * 1000) / (now - fpsTime));
    frames = 0;
    fpsTime = now;
  }
});

// 테스트·디버그용: 각도는 도 단위
window.__prism = {
  set({ incidence: inc, rotate, disp } = {}) {
    if (inc !== undefined) incidence = targetIncidence = THREE.MathUtils.degToRad(inc);
    if (rotate !== undefined) theta = THREE.MathUtils.degToRad(rotate);
    if (disp !== undefined) dispersion = disp;
    idle = -1e9; // 자동 움직임 멈춤
  },
  mode: setMode,
  pause: (v = true) => { paused = v; },
};
