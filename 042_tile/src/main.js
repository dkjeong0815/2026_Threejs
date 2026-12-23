// 타일 — 칸마다 겹친 사각형이 안쪽으로 흐릅니다. 가운데서 멀수록 늦게 움직여 물결처럼 보입니다
import * as THREE from 'three/webgpu';
import { Fn, uniform, uniformArray, vec2, float, sin, cos, exp, dot, floor, fract, length, abs, max, smoothstep } from 'three/tsl';
import { createPage, below } from './ink.js';
import { slider } from './stage.js';

const PULSES = 4;
const count = uniform(4);
const rings = uniform(4);
const pulses = Array.from({ length: PULSES }, () => new THREE.Vector3(0, 0, 99)); // x, y, 지난 시간
const pulseNodes = uniformArray(pulses, 'vec3');

const pattern = (u) => Fn(([p]) => {
  const g = float(2).div(count);
  const shift = fract(count.mul(0.5)).mul(g); // 칸 수가 홀수여도 가운데 칸이 화면 중심에
  const id = floor(p.add(shift).div(g));
  const c = id.add(0.5).mul(g).sub(shift).toVar();
  const q = p.sub(c).div(g.mul(0.5)).toVar(); // 칸 안에서 -1..1
  const d = c.sub(u.mouse);
  const turn = exp(dot(d, d).mul(-3.5)).mul(u.near).mul(Math.PI / 4).toVar();
  for (let i = 0; i < PULSES; i++) {
    // 파동이 닿으면 반의반 바퀴 돌아 제 모습으로
    const w = pulseNodes.element(i);
    turn.addAssign(smoothstep(0, 0.9, w.z.mul(1.5).sub(length(c.sub(w.xy)))).mul(Math.PI / 2));
  }
  const s = sin(turn);
  const k = cos(turn);
  const r = max(abs(q.x.mul(k).sub(q.y.mul(s))), abs(q.x.mul(s).add(q.y.mul(k))));
  const late = length(c);
  const phase = r.mul(rings).add(u.time.mul(0.32)).sub(late.mul(0.55));
  const duty = sin(u.time.mul(0.8).sub(late.mul(2.4))).mul(0.26).add(0.42);
  const soft = u.pixel.mul(rings).div(g);
  const ink = below(abs(fract(phase).sub(0.5)), duty.mul(0.5), soft);
  const frame = max(abs(q.x), abs(q.y));
  return ink.mul(below(frame, 0.93, u.pixel.div(g)));
});

slider('count', (v) => { count.value = v; });
slider('rings', (v) => { rings.value = v; });
let next = 0;
await createPage({
  pattern,
  click(at) {
    pulses[next].set(at.x, at.y, 0);
    next = (next + 1) % PULSES;
  },
  update(dt, u) {
    u.time.value += dt;
    for (const w of pulses) w.z += dt;
  },
});
