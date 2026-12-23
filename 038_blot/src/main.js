// 얼룩 — 구름 같은 노이즈의 짙은 곳일수록 점이 커져 서로 붙습니다. 마우스가 지난 자리에는 얼룩이 남았다 마릅니다
import * as THREE from 'three/webgpu';
import { Fn, Loop, uniform, uniformArray, vec2, vec3, float, dot, exp, floor, length, min, smoothstep, mx_noise_float } from 'three/tsl';
import { createPage, below } from './ink.js';
import { slider } from './stage.js';

const GRID = 0.052;
const COUNT = 14;
const amount = uniform(0.45);
const stains = Array.from({ length: COUNT }, () => new THREE.Vector4(9, 9, 0, 0.1)); // x, y, 짙기, 크기
const stainNodes = uniformArray(stains, 'vec4');

const pattern = (u) => {
  const density = Fn(([c]) => {
    const n = mx_noise_float(vec3(c.mul(1.25), u.time.mul(0.11))).add(mx_noise_float(vec3(c.mul(3.4).add(7), u.time.mul(0.17))).mul(0.42));
    const wet = float(0).toVar();
    Loop(COUNT, ({ i }) => {
      const s = stainNodes.element(i);
      const d = c.sub(s.xy);
      wet.addAssign(s.z.mul(exp(dot(d, d).negate().div(s.w.mul(s.w)))));
    });
    return smoothstep(-0.32, 0.42, n.add(amount.sub(0.5).mul(1.1)).add(wet.min(1)));
  });
  return Fn(([p]) => {
    const base = floor(p.div(GRID).sub(0.5));
    const nearest = float(9).toVar();
    for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const c = base.add(vec2(i + 0.5, j + 0.5)).mul(GRID).toVar();
      nearest.assign(min(nearest, length(p.sub(c)).sub(density(c).mul(GRID * 0.76))));
    }
    return below(nearest, 0, u.pixel.mul(0.5));
  });
};

let speed = 1;
slider('amount', (v) => { amount.value = v; });
slider('speed', (v) => { speed = v; });
let next = 0;
const last = new THREE.Vector2(9, 9);
await createPage({
  pattern,
  update(dt, u, pointer) {
    u.time.value += dt * speed;
    for (const s of stains) {
      s.z *= Math.exp(-dt * 0.55); // 마름
      s.w += dt * 0.05; // 번짐
    }
    const x = pointer.x * u.aspect.value;
    const y = pointer.y;
    if (pointer.inside && Math.hypot(x - last.x, y - last.y) > 0.13) {
      last.set(x, y);
      stains[next].set(x, y, 0.95, 0.13 + Math.random() * 0.07);
      next = (next + 1) % COUNT;
    }
  },
});
