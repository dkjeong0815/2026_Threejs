import * as THREE from 'three/webgpu';
import { pass, screenUV, smoothstep, length, vec2, float, mix, uniform, color } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { film } from 'three/addons/tsl/display/FilmNode.js';
import { createMonolith, SIZE } from './monolith.js';
import { createFloor } from './floor.js';
import { createLightStrip } from './lighting.js';

const ORBIT_SECONDS = 24; // 빛이 한 바퀴 도는 시간 (뒤 → 앞 지나가기 약 12초)
const ORBIT_RADIUS = 4.6;
const LIGHT_HEIGHT = 3.0;
const RESUME_AFTER = 1.5; // 드래그를 놓은 뒤 자동 회전을 다시 시작하기까지(초)

const $ = (id) => document.getElementById(id);

// ---- 렌더러 / 씬 -----------------------------------------------------------
const renderer = new THREE.WebGPURenderer({ canvas: $('canvas'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
await renderer.init();
$('backend').textContent = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';

const scene = new THREE.Scene();
// 끝이 보이지 않는 어둠: 아주 옅은 세로 그라디언트
scene.backgroundNode = mix(color('#060607'), color('#000000'), smoothstep(0.2, 0.9, screenUV.y));
const hemi = new THREE.HemisphereLight(0x9aa0aa, 0x000000, 0.14); // 완전한 암흑 대신 아주 희미한 형태감
scene.add(hemi);

const monolith = createMonolith();
scene.add(monolith);

const floor = createFloor();
scene.add(floor.mesh, floor.reflectionTarget);

const center = new THREE.Vector3(0, SIZE.height * 0.5, 0);
const shadowTarget = new THREE.Object3D();
shadowTarget.position.copy(center);
scene.add(shadowTarget);
const strip = createLightStrip(shadowTarget);
scene.add(strip.group);
floor.useLights([strip.shadow, hemi]);

const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
const CAM = new THREE.Vector3(0, 1.5, 12.5);
camera.position.copy(CAM);
camera.lookAt(0, 2.3, 0);

// ---- 후처리: 블룸(빛 막대 · 모서리 반짝임만) · 비네트 · 그레인 ---------------
const scenePass = pass(scene, camera);
const sceneColor = scenePass.getTextureNode('output');
const glow = bloom(sceneColor, 0.55, 0.5, 0.9);
const vignette = smoothstep(1.05, 0.3, length(screenUV.sub(0.5).mul(vec2(1.2, 1.0))));
const pipeline = new THREE.RenderPipeline(renderer);
pipeline.outputNode = film(sceneColor.add(glow).mul(mix(float(0.45), float(1), vignette)), uniform(0.07));

function resize() {
  camera.aspect = innerWidth / innerHeight;
  // 세로로 긴 화면에서도 기둥이 다 보이도록 거리 조정
  camera.position.z = CAM.z / Math.min(1, camera.aspect * 0.85);
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight, false);
}
addEventListener('resize', resize);
resize();

// ---- 드래그: 빛 각도 바꾸기 ----------------------------------------------------
let angle = Math.PI * 0.9; // 처음엔 기둥 뒤쪽에서 시작
let dragging = null;
let idle = Infinity; // 드래그를 놓은 뒤 지난 시간
let autoBlend = 1; // 0 = 멈춤, 1 = 자동 회전

$('canvas').addEventListener('pointerdown', (e) => {
  $('canvas').setPointerCapture(e.pointerId);
  dragging = { x: e.clientX };
  autoBlend = 0;
});
$('canvas').addEventListener('pointermove', (e) => {
  if (!dragging) return;
  angle += (e.clientX - dragging.x) * 0.006;
  dragging.x = e.clientX;
});
const endDrag = () => {
  if (!dragging) return;
  dragging = null;
  idle = 0;
};
$('canvas').addEventListener('pointerup', endDrag);
$('canvas').addEventListener('pointercancel', endDrag);

// ---- UI ---------------------------------------------------------------------
let speed = 1;
let paused = false;
$('speed').addEventListener('input', (e) => { speed = Number(e.target.value); });
$('intensity').addEventListener('input', (e) => strip.setIntensity(Number(e.target.value)));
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

  if (!dragging) {
    idle += dt;
    if (idle > RESUME_AFTER) autoBlend = Math.min(1, autoBlend + dt / 2); // 2초에 걸쳐 다시 가속
  }
  if (!paused && !dragging) angle -= ((Math.PI * 2) / ORBIT_SECONDS) * speed * autoBlend * dt;

  strip.place(angle, ORBIT_RADIUS, LIGHT_HEIGHT, center);
  pipeline.render();

  frames++;
  if (now - fpsTime > 500) {
    $('fps').textContent = Math.round((frames * 1000) / (now - fpsTime));
    frames = 0;
    fpsTime = now;
  }
});

// 테스트·디버그용: 빛 각도 지정(도, 0 = 카메라 쪽) 후 멈춤
window.__angle = (deg) => {
  angle = THREE.MathUtils.degToRad(deg);
  paused = true;
};
