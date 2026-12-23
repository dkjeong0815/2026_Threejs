import * as THREE from 'three/webgpu';
import { createRenderer, createPost, createPointer, fullscreen, onResize, slider, startLoop } from './stage.js';
import { createSun } from './sun.js';

const PERIOD = 46; // 달이 한 번 갔다 돌아오는 시간(초)
const REACH = 1.0; // 달이 물러나는 거리
const IDLE = 5; // 조작 후 이 시간(초)이 지나면 다시 저절로 움직임

const renderer = await createRenderer({ antialias: false });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 10);
const sun = createSun();
scene.add(fullscreen(sun.color));
const { pipeline, glow } = createPost(renderer, scene, camera, { strength: 0.55, radius: 0.7, threshold: 1, edge: 0.6 });

onResize(renderer, (aspect) => {
  sun.u.aspect.value = aspect;
  sun.u.zoom.value = Math.min(1, aspect * 0.8); // 세로 화면에서는 작게
});

// 달의 위치: phase를 세제곱해 해를 완전히 가린 순간에 오래 머묾
let phase = -1.1;
let offset = REACH * Math.sin(phase) ** 3;
let target = offset;
let auto = true;

const move = (d) => {
  auto = false;
  target = THREE.MathUtils.clamp(target + d, -REACH, REACH);
};
const pointer = createPointer({
  move: (p, { dx }) => { if (p.down) move(dx * innerWidth / innerHeight * 0.5); },
  wheel: (delta) => move(delta * 0.0004),
});
slider('corona', (v) => { sun.u.corona.value = v; });

startLoop(renderer, pipeline, (dt) => {
  sun.u.time.value += dt;
  if (!auto && pointer.idle > IDLE && !pointer.down) {
    auto = true;
    phase = Math.asin(Math.cbrt(offset / REACH));
  }
  if (auto) {
    phase += (dt * Math.PI * 2) / PERIOD;
    target = REACH * Math.sin(phase) ** 3;
  }
  offset += (target - offset) * (auto ? 1 : 1 - Math.exp(-dt * 5));

  const d = Math.abs(offset);
  const total = 1 - THREE.MathUtils.smoothstep(d, 0.012, 0.06);
  sun.u.offset.value = offset;
  sun.u.total.value = total;
  sun.u.side.value = offset > 0 ? -1 : 1;
  sun.u.diamond.value = THREE.MathUtils.smoothstep(d, 0.011, 0.018) * (1 - THREE.MathUtils.smoothstep(d, 0.022, 0.07));
  // 가는 틈으로 새는 빛은 눈부시게, 많이 드러난 해는 눈이 적응하듯 눌러 줌
  const open = THREE.MathUtils.smoothstep(d, 0.02, 0.4);
  sun.u.blaze.value = THREE.MathUtils.lerp(12, 1.5, open ** 0.6);
  glow.strength.value = THREE.MathUtils.lerp(0.26, 0.1, open);
}, pointer);

// 디버그: 달 위치 지정 (0 = 개기식, 0.02 = 다이아몬드 링)
window.__moon = (x) => { auto = false; pointer.idle = -1e9; offset = target = x; };
