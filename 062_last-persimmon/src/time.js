// 스크롤 · 슬라이더 · 자동 재생이 함께 움직이는 시간
import * as THREE from 'three/webgpu';
import { $ } from './stage.js';

export const smooth = (v, a, b) => {
  const k = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
export const mulberry = (a) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export function createTimeline({ max, seconds, rest = 9, id = 'time', pointer, start = 0, wheel = 0.0011 }) {
  const t = { value: start, target: start, held: 0 };
  let holding = false;
  const input = $(id);
  input.max = max;
  input.addEventListener('input', () => { t.target = t.value = Number(input.value); pointer.idle = 0; });
  input.addEventListener('pointerdown', () => { holding = true; });
  addEventListener('pointerup', () => { holding = false; });
  t.scroll = (dy) => { t.target = THREE.MathUtils.clamp(t.target + dy * wheel * (max / 4 + 0.25), 0, max); };
  t.set = (v) => { t.target = t.value = v; t.held = 0; pointer.idle = 0; };
  t.step = (dt) => {
    if (pointer.idle > 3 && !holding) {
      if (t.target < max) t.target = Math.min(max, t.target + (dt * max) / seconds);
      else if ((t.held += dt) > rest) { t.target = 0; t.held = 0; }
    } else t.held = 0;
    const d = (t.target - t.value) * (1 - Math.exp(-dt * 3.5));
    const most = (max / 3.2) * dt; // 되감을 때도 눈으로 따라갈 수 있는 빠르기
    t.value += THREE.MathUtils.clamp(d, -most, most);
    if (!holding) input.value = t.value;
    return t.value;
  };
  return t;
}
