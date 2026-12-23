// 사선 줄무늬 — 줄이 흐르는 동안 굵기가 자리마다 천천히 달라집니다
import { Fn, uniform, vec2, sin, cos, dot, exp } from 'three/tsl';
import { createPage, stripes } from './ink.js';
import { slider } from './stage.js';

const width = uniform(0.5);
const gap = uniform(1);
const angle = uniform(Math.PI / 4);
const flow = uniform(0);
let turn = Math.PI / 4;

const pattern = (u) => Fn(([p]) => {
  const across = vec2(cos(angle), sin(angle));
  const along = vec2(sin(angle).negate(), cos(angle));
  // 마우스 둘레를 렌즈처럼 부풀림
  const d = p.sub(u.mouse);
  const lens = exp(dot(d, d).mul(-5)).mul(u.near).mul(0.62);
  const q = p.sub(d.mul(lens));
  const s = dot(q, across);
  const t = dot(q, along);
  const swell = sin(t.mul(1.3).add(s.mul(0.9)).sub(u.time.mul(0.45))).mul(sin(s.mul(1.7).add(u.time.mul(0.3))).mul(0.35).add(0.65));
  const duty = width.add(swell.mul(0.3)).clamp(0.04, 0.96);
  return stripes(s.div(gap.mul(0.2)).add(flow), duty);
});

slider('width', (v) => { width.value = v; });
slider('gap', (v) => { gap.value = v; });
await createPage({
  pattern,
  wheel: (dy) => { turn += dy * 0.0012; },
  update(dt, u) {
    u.time.value += dt;
    flow.value = (flow.value - dt * 0.22) % 1;
    angle.value += (turn - angle.value) * (1 - Math.exp(-dt * 5));
  },
});
