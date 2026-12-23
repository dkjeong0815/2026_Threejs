// 두 색(잉크 · 종이)으로만 그리는 무늬의 공통 틀
// pattern(p, u)는 점 p의 잉크 농도 0..1을 돌려줍니다. p.y는 -1..1, p.x는 -화면비..화면비
import * as THREE from 'three/webgpu';
import { Fn, Loop, uniform, uv, vec2, float, mix, smoothstep, abs, fract, fwidth } from 'three/tsl';
import { $, createRenderer, createPointer, fullscreen, onResize, startLoop } from './stage.js';

const COLORS = { mono: ['#070708', '#f3f3f0'], navy: ['#101d4d', '#eef0f6'], red: ['#c2321c', '#f7f0ea'], green: ['#0d4a43', '#edf3ee'] };

/** x가 half보다 작은 곳이 1. soft는 가장자리 폭 */
export const below = (x, half, soft) => float(1).sub(smoothstep(float(half).sub(soft), float(half).add(soft), x));

/** 연속된 값 f를 1마다 반복되는 줄로. duty는 잉크가 차지하는 비율. 픽셀보다 촘촘하면 고른 회색 */
export const stripes = Fn(([f, duty]) => {
  const soft = fwidth(f).mul(0.5).add(1e-5).toVar();
  const ink = below(abs(fract(f).sub(0.5)), duty.mul(0.5), soft);
  return mix(ink, duty, smoothstep(0.3, 0.6, soft));
});

export async function createPage({ pattern, update, click, wheel }) {
  const renderer = await createRenderer({ antialias: false, maxPixelRatio: 1.5 });
  const u = {
    aspect: uniform(1),
    pixel: uniform(2 / 720), // 한 픽셀의 크기
    time: uniform(0),
    mouse: uniform(new THREE.Vector2()),
    near: uniform(0), // 마우스가 화면 안에 있으면 1로
    invert: uniform(0),
    ink: uniform(new THREE.Color(COLORS.mono[0])),
    paper: uniform(new THREE.Color(COLORS.mono[1])),
  };
  const shade = pattern(u);
  const node = Fn(() => {
    const p = uv().mul(2).sub(1).mul(vec2(u.aspect, 1)).toVar();
    const ink = float(0).toVar();
    // 한 픽셀을 네 번 나눠 계산해 가장자리를 매끄럽게. 자리는 90도씩 돌림 (반복문이라 셰이더가 짧아 빨리 시작)
    const spot = vec2(0.125, 0.375).toVar();
    Loop({ start: 0, end: 4, type: 'int', name: 'tap' }, () => {
      ink.addAssign(shade(p.add(spot.mul(u.pixel))).mul(0.25));
      spot.assign(vec2(spot.y.negate(), spot.x));
    });
    return mix(u.paper, u.ink, mix(ink, float(1).sub(ink), u.invert));
  })();

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
  scene.add(fullscreen(node));
  onResize(renderer, (aspect) => {
    u.aspect.value = aspect;
    u.pixel.value = 2 / renderer.domElement.height;
  });

  const at = new THREE.Vector2();
  const locate = (p) => at.set(p.x * u.aspect.value, p.y);
  const pointer = createPointer({ up: (p) => { if (p.moved < 0.02) click?.(locate(p)); }, wheel });

  const ink = new THREE.Color();
  const paper = new THREE.Color();
  const tint = () => {
    const [a, b] = COLORS[$('tint').value];
    ink.set(a);
    paper.set(b);
  };
  $('tint').addEventListener('change', tint);
  tint();
  let invert = 0;
  $('invert').addEventListener('click', () => { invert = 1 - invert; });

  startLoop(renderer, { render: () => renderer.render(scene, camera) }, (dt) => {
    const k = 1 - Math.exp(-dt * 7);
    locate(pointer);
    if (u.near.value < 0.02) u.mouse.value.copy(at); // 새로 들어온 자리에서 시작
    u.mouse.value.lerp(at, k);
    u.near.value += ((pointer.inside ? 1 : 0) - u.near.value) * (1 - Math.exp(-dt * 4));
    u.invert.value += (invert - u.invert.value) * k;
    u.ink.value.lerp(ink, k);
    u.paper.value.lerp(paper, k);
    update(dt, u, pointer);
  }, pointer);
  return u;
}
