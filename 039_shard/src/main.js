// 조각 — 가장 가까운 점끼리 묶은 다각형(보로노이). 경계까지의 거리를 줄로 바꿔 안쪽으로 흘립니다
import * as THREE from 'three/webgpu';
import { Fn, Loop, If, uniform, uniformArray, float, vec2, int, dot, abs, fract, length, max, sin } from 'three/tsl';
import { createPage, below } from './ink.js';
import { slider } from './stage.js';

const COLS = 7;
const ROWS = 4;
const BASE = COLS * ROWS;
const EXTRA = 10; // 클릭으로 생기는 조각
const COUNT = BASE + EXTRA;
const OFF = -9; // 무게가 아주 작으면 조각이 사라짐
const lines = uniform(1);
const width = uniform(0.5);
const seeds = Array.from({ length: COUNT }, () => new THREE.Vector3(0, 0, OFF)); // x, y, 무게
const seedNodes = uniformArray(seeds, 'vec3');

const pattern = (u) => Fn(([p]) => {
  const best = float(1e3).toVar();
  const mine = int(0).toVar();
  const at = vec2(0).toVar();
  Loop(COUNT, ({ i }) => {
    const s = seedNodes.element(i);
    const d = p.sub(s.xy);
    const w = dot(d, d).sub(s.z).toVar();
    If(w.lessThan(best), () => {
      best.assign(w);
      mine.assign(i);
      at.assign(s.xy);
    });
  });
  const border = float(9).toVar(); // 가장 가까운 경계까지의 거리
  Loop(COUNT, ({ i }) => {
    If(i.notEqual(mine), () => {
      const s = seedNodes.element(i);
      const d = p.sub(s.xy);
      const gap = dot(d, d).sub(s.z).sub(best).div(max(length(s.xy.sub(at)), 1e-3).mul(2));
      border.assign(border.min(gap));
    });
  });
  const k = lines.mul(13);
  const own = fract(sin(float(mine).mul(12.9898)).mul(43758.5453)); // 조각마다 다른 박자
  const phase = border.mul(k).sub(u.time.mul(own.mul(0.25).add(0.2))).add(own.mul(3));
  const ink = below(abs(fract(phase).sub(0.5)), width.mul(0.5), u.pixel.mul(k).mul(0.5));
  return max(ink, below(border, 0.012, u.pixel.mul(0.5)));
});

const homes = seeds.map((_, i) => {
  const c = i % COLS;
  const r = Math.floor(i / COLS);
  return {
    x: ((c + 0.5 + (r % 2 ? 0.22 : -0.22) + (Math.random() - 0.5) * 0.62) / COLS) * 2 - 1,
    y: ((r + 0.5 + (Math.random() - 0.5) * 0.7) / ROWS) * 2 - 1,
    a: Math.random() * 6.28,
    life: 0,
    push: new THREE.Vector2(),
  };
});
slider('lines', (v) => { lines.value = v; });
slider('width', (v) => { width.value = v; });
let next = 0;
let ratio = 1;
const away = new THREE.Vector2();
await createPage({
  pattern,
  click(at) {
    const i = BASE + next;
    next = (next + 1) % EXTRA;
    const h = homes[i];
    h.x = at.x / (ratio * 1.12);
    h.y = at.y / 1.12;
    h.life = 24;
    h.push.set(0, 0);
    // 이 자리에서 크기 0으로 시작하도록, 가장 가까운 조각과의 거리만큼 무게를 뺌
    let near = 9;
    seeds.forEach((s, j) => { if (j !== i) near = Math.min(near, (s.x - at.x) ** 2 + (s.y - at.y) ** 2 - s.z); });
    seeds[i].z = -near;
  },
  update(dt, u) {
    u.time.value += dt;
    ratio = u.aspect.value;
    const t = u.time.value;
    homes.forEach((h, i) => {
      const x = h.x * ratio * 1.12 + Math.sin(t * 0.23 + h.a) * 0.07;
      const y = h.y * 1.12 + Math.cos(t * 0.19 + h.a * 2) * 0.07;
      const s = seeds[i];
      away.set(x - u.mouse.value.x, y - u.mouse.value.y);
      const d = Math.max(away.length(), 1e-3);
      away.multiplyScalar((u.near.value * 0.34 * Math.exp(-d * d * 3)) / d);
      h.push.lerp(i < BASE ? away : away.multiplyScalar(0.3), 1 - Math.exp(-dt * 4));
      s.x = x + h.push.x;
      s.y = y + h.push.y;
      if (i < BASE) s.z = 0;
      else {
        h.life -= dt;
        if (h.life > 0) s.z += (0.03 - s.z) * (1 - Math.exp(-dt * 2.5));
        else s.z = Math.max(OFF, s.z - dt * 0.08);
      }
    });
  },
});
