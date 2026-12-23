// 터널 — 사각형 거리의 로그를 깊이로 씁니다. 깊이마다 줄의 수와 굵기가 제각각입니다
import * as THREE from 'three/webgpu';
import { Fn, uniform, float, vec2, sin, cos, log, floor, fract, length, abs, max, min, mix, smoothstep } from 'three/tsl';
import { createPage, below } from './ink.js';
import { slider } from './stage.js';

const lines = uniform(1);
const twist = uniform(0.12);
const depth = uniform(0);
const spin = uniform(0);
const center = uniform(new THREE.Vector2());

const random = (n) => fract(sin(n.mul(127.1).add(3.7)).mul(43758.5453));

const pattern = (u) => Fn(([p]) => {
  // 소실점: 깊은 곳일수록 많이 옮겨 터널이 휘어 보이게
  const q = p.sub(center.mul(float(1).sub(smoothstep(0, 2, length(p))))).toVar();
  const a = spin.add(log(max(length(q), 1e-3)).mul(twist));
  const x = abs(q.x.mul(cos(a)).sub(q.y.mul(sin(a))));
  const y = abs(q.x.mul(sin(a)).add(q.y.mul(cos(a))));
  const r = max(max(x, y), 1e-3).toVar();
  const k = lines.mul(2.6);
  const f = log(r).mul(k).sub(depth).toVar();
  const id = floor(f).toVar();
  const n = floor(random(id).mul(3.99)).add(1); // 한 마디에 1~4줄
  const local = fract(f).mul(n);
  const half = random(id.add(floor(local).mul(17)).add(41)).mul(0.17).add(0.05);
  const soft = u.pixel.mul(k).mul(n).div(r).mul(0.7).toVar();
  const ring = below(abs(fract(local).sub(0.5)), half, soft);
  const corner = below(abs(x.sub(y)), u.pixel.mul(1.1).add(r.mul(0.004)), u.pixel.mul(0.7)); // 모서리 선
  const light = max(mix(ring, half.mul(2), smoothstep(0.3, 0.8, soft)), corner);
  return float(1).sub(light.mul(smoothstep(0.012, 0.09, r))); // 끝은 어둠
});

let speed = 1;
let pace = 1;
const want = new THREE.Vector2();
slider('lines', (v) => { lines.value = v; });
slider('twist', (v) => { twist.value = v; });
await createPage({
  pattern,
  wheel: (dy) => { speed = Math.min(5, Math.max(-5, speed + dy * 0.0025)); },
  update(dt, u, pointer) {
    u.time.value += dt;
    const t = u.time.value;
    pace += (speed - pace) * (1 - Math.exp(-dt * 4));
    depth.value = (depth.value + dt * pace * 0.75) % 4096;
    spin.value += dt * twist.value * 0.35;
    if (pointer.inside) want.set(pointer.x * 0.75, pointer.y * 0.55);
    else want.set(Math.sin(t * 0.31) * 0.28, Math.cos(t * 0.23) * 0.16);
    center.value.lerp(want, 1 - Math.exp(-dt * 2.5));
  },
});
