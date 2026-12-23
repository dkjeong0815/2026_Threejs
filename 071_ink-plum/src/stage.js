// 화면 준비에 쓰는 공통 도구: 렌더러, 후처리, 포인터, 슬라이더, 루프(일시정지 · FPS · H 키)
import * as THREE from 'three/webgpu';
import { pass, screenUV, smoothstep, length, vec2, vec4, float, mix, uniform, positionGeometry } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { film } from 'three/addons/tsl/display/FilmNode.js';

export const $ = (id) => document.getElementById(id);

export async function createRenderer({ webgpuOnly = false, antialias = true, maxPixelRatio = 2 } = {}) {
  const renderer = new THREE.WebGPURenderer({ canvas: $('canvas'), antialias });
  renderer.setPixelRatio(Math.min(devicePixelRatio, maxPixelRatio));
  await renderer.init();
  const isWebGPU = renderer.backend.isWebGPUBackend === true;
  if (webgpuOnly && !isWebGPU) {
    $('notice').hidden = false;
    $('panel').hidden = true;
    throw new Error('WebGPU가 필요합니다');
  }
  $('backend').textContent = isWebGPU ? 'WebGPU' : 'WebGL2';
  return renderer;
}

/** 장면 → 블룸 · 비네트 · 그레인 */
export function createPost(renderer, scene, camera, { strength = 0.6, radius = 0.5, threshold = 1, edge = 0.5, grain = 0.05 } = {}) {
  const color = pass(scene, camera).getTextureNode('output');
  const glow = bloom(color, strength, radius, threshold);
  const vignette = smoothstep(1.1, 0.3, length(screenUV.sub(0.5).mul(vec2(1.25, 1))));
  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputNode = film(color.add(glow).mul(mix(float(edge), float(1), vignette)), uniform(grain));
  return { pipeline, glow };
}

/** 화면 전체를 덮는 판 (카메라와 무관). 색은 uv()로 계산 */
export function fullscreen(colorNode) {
  const material = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
  material.vertexNode = vec4(positionGeometry.xy, 0, 1);
  material.colorNode = colorNode;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  return mesh;
}

export function onResize(renderer, fn) {
  const resize = () => {
    renderer.setSize(innerWidth, innerHeight, false);
    fn(innerWidth / innerHeight);
  };
  addEventListener('resize', resize);
  resize();
}

/** 포인터 상태. x, y는 -1..1 (위쪽이 +), idle은 마지막 조작 후 지난 시간(초) */
export function createPointer({ down, move, up, wheel } = {}) {
  const canvas = $('canvas');
  const p = { x: 0, y: 0, down: false, inside: false, idle: 1e3, moved: 0 };
  const track = (e) => {
    const x = (e.clientX / innerWidth) * 2 - 1;
    const y = 1 - (e.clientY / innerHeight) * 2;
    const d = { dx: x - p.x, dy: y - p.y };
    p.x = x;
    p.y = y;
    p.inside = true;
    p.idle = 0;
    return d;
  };
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    track(e);
    p.down = true;
    p.moved = 0;
    down?.(p, e);
  });
  canvas.addEventListener('pointermove', (e) => {
    const d = track(e);
    p.moved += Math.hypot(d.dx, d.dy);
    move?.(p, d, e);
  });
  const end = (e) => {
    if (!p.down) return;
    p.down = false;
    up?.(p, e);
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  document.documentElement.addEventListener('pointerleave', () => { p.inside = false; });
  if (wheel) {
    addEventListener('wheel', (e) => {
      p.idle = 0;
      wheel(e.deltaY * (e.deltaMode === 1 ? 32 : 1));
    }, { passive: true });
  }
  return p;
}

export function slider(id, fn) {
  const input = $(id);
  const apply = () => fn(Number(input.value));
  input.addEventListener('input', apply);
  apply();
}

export function startLoop(renderer, pipeline, update, pointer) {
  let paused = false;
  const setPaused = (v) => {
    paused = v;
    $('pause').textContent = v ? '재생' : '일시정지';
  };
  $('pause').addEventListener('click', () => setPaused(!paused));
  addEventListener('keydown', (e) => {
    if (e.target.closest?.('input[type="text"]')) return; // 문장을 쓰는 중에는 무시
    if (e.key === 'h' || e.key === 'H' || e.key === 'ㅗ') document.body.classList.toggle('hide-ui');
  });

  let last = performance.now();
  let frames = 0;
  let fpsTime = last;
  const step = (dt) => {
    if (pointer) pointer.idle += dt;
    update(dt);
  };
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(Math.max(now - last, 0) / 1000, 1 / 20);
    last = now;
    if (!paused) step(dt);
    pipeline.render();
    frames++;
    if (now - fpsTime > 500) {
      $('fps').textContent = Math.round((frames * 1000) / (now - fpsTime));
      frames = 0;
      fpsTime = now;
    }
  });
  // 테스트·디버그용: 멈춤, sec초 앞당기기
  window.__pause = (v = true) => setPaused(v);
  window.__run = (sec) => { for (let t = 0; t < sec; t += 1 / 60) step(1 / 60); };
}
