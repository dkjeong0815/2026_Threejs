// 하프톤 — 격자마다 점 하나. 지나가는 명암 물결만큼 점이 커져 화면을 채웠다 비웁니다
import { Fn, uniform, vec2, float, sin, dot, exp, floor, length, abs, max, min, mix } from 'three/tsl';
import { createPage, below } from './ink.js';
import { slider } from './stage.js';

const size = uniform(1);
const gap = uniform(1);
const square = uniform(0); // 0: 원, 1: 사각형
let shape = 0;

const pattern = (u) => Fn(([p]) => {
  const g = gap.mul(0.115);
  const base = floor(p.div(g).sub(0.5));
  const nearest = float(9).toVar();
  // 큰 점은 옆 칸까지 넘치므로 가까운 네 칸을 모두 확인
  for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const c = base.add(vec2(i + 0.5, j + 0.5)).mul(g).toVar();
    const wave = sin(c.x.mul(1.15).sub(u.time.mul(0.55)).add(sin(c.y.mul(1.1).add(u.time.mul(0.2))).mul(0.3))).mul(0.5).add(0.5);
    const m = c.sub(u.mouse);
    const v = wave.mul(1.12).sub(0.06).add(exp(dot(m, m).mul(-9)).mul(u.near).mul(0.55)).clamp(0, 1.1);
    const q = p.sub(c);
    const round = length(q).sub(v.mul(g).mul(size).mul(0.72));
    const box = max(abs(q.x), abs(q.y)).sub(v.mul(g).mul(size).mul(0.52));
    nearest.assign(min(nearest, mix(round, box, square)));
  }
  return below(nearest, 0, u.pixel.mul(0.5));
});

slider('size', (v) => { size.value = v; });
slider('gap', (v) => { gap.value = v; });
await createPage({
  pattern,
  click: () => { shape = 1 - shape; },
  update(dt, u) {
    u.time.value += dt;
    square.value += (shape - square.value) * (1 - Math.exp(-dt * 4));
  },
});
