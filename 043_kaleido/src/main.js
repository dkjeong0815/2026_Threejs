// 만화경 — 화면을 부채꼴로 접어 같은 무늬를 비춥니다. 무늬끼리는 높낮이를 섞어 이어지며 바뀝니다
import * as THREE from 'three/webgpu';
import { Fn, uniform, vec2, float, sin, cos, atan, length, abs, fract, max, min, mix, select, exp } from 'three/tsl';
import { createPage, stripes } from './ink.js';
import { slider } from './stage.js';

const KINDS = 4; // 꽃, 동심원, 각진 문양, 물결 별
const HOLD = 12;
const fold = uniform(4);
const warp = uniform(1);
const from = uniform(0);
const to = uniform(0);
const blend = uniform(1);
const lead = uniform(new THREE.Vector2());

const pattern = (u) => {
  /** 접힌 점 q에서 무늬의 높이. 같은 높이끼리 이어져 선이 됨 */
  const height = Fn(([q, r, kind]) => {
    const c = vec2(0.72, 0.16).add(lead.mul(0.3));
    const flower = r.mul(3.2).sub(cos(atan(q.y, q.x).mul(2)).mul(0.9)).add(length(q.sub(c)).mul(2.6));
    const a = length(q);
    const b = length(q.sub(vec2(0.85, 0).add(lead.mul(0.25))));
    const d = length(q.sub(vec2(0.95, 0.72)));
    const circles = min(min(a, b), d).mul(7.5).add(exp(a.mul(-2)));
    const angular = max(q.x.add(q.y.mul(0.55)), abs(q.x.sub(0.62).sub(lead.x.mul(0.3))).add(q.y.mul(1.5))).mul(4.6);
    const star = r.mul(5).add(sin(q.x.mul(5).add(lead.x.mul(3))).mul(sin(q.y.mul(6).add(lead.y.mul(3)))).mul(1.5));
    return select(kind.lessThan(0.5), flower, select(kind.lessThan(1.5), circles, select(kind.lessThan(2.5), angular, star)));
  });
  return Fn(([p]) => {
    const r = length(p).add(1e-4);
    const wedge = float(Math.PI).div(fold);
    const a = atan(p.y, p.x).div(wedge.mul(2)).add(0.5);
    const folded = abs(fract(a).sub(0.5)).mul(wedge.mul(2)); // 0..부채꼴 반각, 이음매에서도 이어짐
    const q0 = vec2(cos(folded), sin(folded)).mul(r).toVar();
    const wave = vec2(sin(q0.y.mul(4.2).add(u.time.mul(0.31))), sin(q0.x.mul(3.6).sub(u.time.mul(0.23))));
    const q = q0.add(wave.mul(warp).mul(0.1).mul(r.min(1))).toVar();
    const h = mix(height(q, r, from), height(q, r, to), blend);
    const duty = sin(r.mul(2.6).sub(u.time.mul(0.5))).mul(0.17).add(0.5);
    return stripes(h.sub(u.time.mul(0.22)), duty);
  });
};

let kind = 0;
let held = 0;
function show(k) {
  if (blend.value > 0.5) from.value = kind;
  to.value = kind = ((k % KINDS) + KINDS) % KINDS;
  blend.value = 0;
  mixing = 0;
  held = 0;
}
let mixing = 1;
const want = new THREE.Vector2();
slider('fold', (v) => { fold.value = v; });
slider('warp', (v) => { warp.value = v; });
await createPage({
  pattern,
  click: () => show(kind + 1),
  update(dt, u, pointer) {
    u.time.value += dt;
    held += dt;
    if (held > HOLD && (!pointer.inside || pointer.idle > 5)) show(kind + 1);
    mixing = Math.min(1, mixing + dt / 2.2);
    blend.value = mixing * mixing * (3 - 2 * mixing);
    if (pointer.inside) want.set(pointer.x, pointer.y);
    else want.set(Math.sin(u.time.value * 0.27) * 0.6, Math.cos(u.time.value * 0.21) * 0.6);
    lead.value.lerp(want, 1 - Math.exp(-dt * 2.5));
  },
});
window.__kind = show;
