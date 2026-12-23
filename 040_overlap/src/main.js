// 겹침 — 원의 테두리를 하나 넘을 때마다 잉크와 종이가 뒤바뀝니다
import * as THREE from 'three/webgpu';
import { Fn, Loop, uniform, uniformArray, float, length, smoothstep } from 'three/tsl';
import { createPage } from './ink.js';
import { slider } from './stage.js';

const MAX = 14;
const PULSES = 4;
const count = uniform(9, 'int');
const rings = uniform(2, 'int');
const discs = Array.from({ length: MAX }, () => new THREE.Vector3());
const discNodes = uniformArray(discs, 'vec3');
const pulses = Array.from({ length: PULSES }, () => new THREE.Vector3(0, 0, 99)); // x, y, 반지름
const pulseNodes = uniformArray(pulses, 'vec3');

const pattern = (u) => Fn(([p]) => {
  const side = float(1).toVar(); // +1 종이, -1 잉크
  const cross = (d, r) => side.mulAssign(smoothstep(u.pixel.mul(-0.5), u.pixel.mul(0.5), d.sub(r)).mul(2).sub(1));
  Loop({ start: 0, end: count, type: 'int' }, ({ i }) => {
    const c = discNodes.element(i);
    const d = length(p.sub(c.xy)).toVar();
    Loop({ start: 0, end: rings, type: 'int', name: 'k' }, ({ k }) => {
      cross(d, c.z.mul(float(1).sub(float(k).div(float(rings)).mul(0.86))));
    });
  });
  // 퍼지는 고리는 안팎 두 테두리라 지나가면 원래대로
  Loop(PULSES, ({ i }) => {
    const c = pulseNodes.element(i);
    const d = length(p.sub(c.xy)).toVar();
    cross(d, c.z);
    cross(d, c.z.sub(0.32).max(0));
  });
  return float(0.5).sub(side.mul(0.5));
});

// 원마다 다른 크기와 느린 궤도. 제자리(hx, hy)는 화면에 고르게 흩어지는 황금비 수열
const orbits = discs.map((_, i) => {
  const r = (n) => { const x = Math.sin((i + 1) * n) * 43758.5453; return x - Math.floor(x); };
  return { size: 0.26 + r(12.9) ** 1.6 * 0.62, hx: ((0.45 + i * 0.618) % 1) * 2 - 1, hy: ((0.3 + i * 0.755) % 1) * 2 - 1, x: r(78.2) * 6.28, y: r(37.7) * 6.28, vx: 0.07 + r(4.1) * 0.1, vy: 0.08 + r(9.3) * 0.1, push: new THREE.Vector2() };
});
slider('count', (v) => { count.value = v; });
slider('rings', (v) => { rings.value = v; });
let next = 0;
const away = new THREE.Vector2();
await createPage({
  pattern,
  click(at) {
    pulses[next].set(at.x, at.y, 0);
    next = (next + 1) % PULSES;
  },
  update(dt, u) {
    u.time.value += dt;
    const t = u.time.value + 10;
    orbits.forEach((o, i) => {
      const x = (o.hx * 0.85 + Math.sin(t * o.vx * 2 + o.x) * 0.25) * u.aspect.value;
      const y = o.hy * 0.7 + Math.sin(t * o.vy * 2 + o.y) * 0.28;
      away.set(x - u.mouse.value.x, y - u.mouse.value.y);
      const d = Math.max(away.length(), 1e-3);
      away.multiplyScalar((u.near.value * 0.4 * Math.exp(-d * d * 2.2)) / d);
      o.push.lerp(away, 1 - Math.exp(-dt * 3));
      discs[i].set(x + o.push.x, y + o.push.y, o.size * (1 + Math.sin(t * 0.4 + i * 2) * 0.08));
    });
    for (const w of pulses) w.z = Math.min(99, w.z + dt * (0.55 + w.z * 0.5));
  },
});
