// 먹 — 종이를 격자로 나눠 칸마다 "젖은 먹"과 "마른 먹"을 기억합니다.
// 붓은 털 가닥마다 먹을 머금은 정도가 달라, 빠르게 긋거나 먹이 줄면 가닥 사이로 흰 종이가 드러납니다.
// 젖은 먹은 종이 섬유의 결을 따라 번지다가 마르면서 굳습니다.
import * as THREE from 'three/webgpu';
import {
  Fn, If, uniform, float, int, uvec2, vec2, vec3, vec4, instancedArray, instanceIndex, textureStore, exp, max, length, mix, smoothstep, dot,
  mx_noise_float,
} from 'three/tsl';

const ROWS = 800;
const BOX = 224; // 붓질 한 토막을 계산하는 네모의 한 변(칸)

export function createInk(aspect) {
  const H = ROWS;
  const W = Math.round(ROWS * aspect);
  const N = W * H;
  const ink = instancedArray(N, 'vec4'); // x: 젖은 먹, y: 마른 먹, z: 물기
  const temp = instancedArray(N, 'vec4');
  const map = new THREE.StorageTexture(W, H);
  map.type = THREE.HalfFloatType;
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = false;
  const u = {
    corner: uniform(new THREE.Vector2(), 'ivec2'),
    a: uniform(new THREE.Vector4()), // 시작점 x, y, 반지름, 먹이 남은 정도
    b: uniform(new THREE.Vector4()), // 끝점
    along: uniform(0), // 획을 따라 지나온 길이
    seed: uniform(0),
    side: uniform(new THREE.Vector2(1, 0)), // 붓털이 늘어선 방향
    ink: uniform(1),
    dt: uniform(0),
    fade: uniform(0),
  };
  const cell = () => {
    const i = int(instanceIndex);
    return { i, x: i.mod(W), y: i.div(W) };
  };

  const stroke = Fn(() => {
    const k = int(instanceIndex);
    const x = k.mod(BOX).add(u.corner.x).toVar();
    const y = k.div(BOX).add(u.corner.y).toVar();
    If(x.greaterThanEqual(0).and(x.lessThan(W)).and(y.greaterThanEqual(0)).and(y.lessThan(H)), () => {
      const p = vec2(float(x), float(y));
      const s = u.b.xy.sub(u.a.xy);
      const t = p.sub(u.a.xy).dot(s).div(max(dot(s, s), 1e-3)).clamp(0, 1).toVar();
      const mid = mix(u.a, u.b, t).toVar();
      const d = p.sub(mid.xy).toVar();
      const r = max(mid.z, 0.5);
      const rough = mx_noise_float(vec3(p.mul(0.16), u.seed)).mul(0.07).add(mx_noise_float(p.mul(0.5)).mul(0.04));
      const off = length(d).div(r).add(rough).toVar();
      const lateral = dot(d, u.side).div(r).toVar(); // -1..1: 어느 털 가닥인지
      const far = u.along.add(length(s).mul(t));
      // 가닥마다 머금은 먹 + 길이를 따라 조금씩 달라짐 + 종이의 오톨도톨함
      const hair = mx_noise_float(vec3(lateral.mul(13), far.mul(0.0035), u.seed)).mul(0.6)
        .add(mx_noise_float(vec3(lateral.mul(31), far.mul(0.009), u.seed.add(9))).mul(0.4)).mul(0.5).add(0.5);
      const tooth = mx_noise_float(p.mul(0.42)).mul(0.5).add(0.5);
      const load = mid.w.toVar();
      const need = float(1).sub(load).mul(1.15);
      const cover = smoothstep(need.sub(0.12), need.add(0.1), hair.mul(0.72).add(tooth.mul(0.28)).add(load.mul(0.12))).toVar();
      const shape = smoothstep(1.02, 0.93, off);
      const amount = shape.mul(cover).mul(mix(float(0.62), float(1), load)).mul(u.ink).toVar();
      const c = ink.element(y.mul(W).add(x));
      c.x.assign(max(c.x, amount.sub(c.y.mul(0.5)).max(0)));
      c.z.assign(max(c.z, amount.mul(load.mul(0.75).add(0.25))));
    });
  })().compute(BOX * BOX);

  const spread = Fn(() => {
    const { i, x, y } = cell();
    const at = (ox, oy) => ink.element(y.add(oy).clamp(0, H - 1).mul(W).add(x.add(ox).clamp(0, W - 1)));
    const c = at(0, 0).toVar();
    const p = vec2(float(x), float(y));
    // 섬유: 가늘고 긴 결을 따라 더 잘 스며듦
    const fiber = mx_noise_float(vec2(p.x.mul(0.05).add(p.y.mul(0.02)), p.y.mul(0.33))).mul(0.5).add(0.5);
    const fiber2 = mx_noise_float(vec2(p.x.mul(0.31).add(40), p.y.mul(0.045).sub(p.x.mul(0.03)))).mul(0.5).add(0.5);
    const open = max(fiber, fiber2).pow(3).mul(0.92).add(0.03);
    const sum = vec3(0).toVar();
    for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const n = at(ox, oy);
      const wet = max(n.z, c.z); // 물기가 있는 쪽에서만 흐름
      const k = smoothstep(0.12, 0.7, wet).mul(open).mul(0.2);
      sum.addAssign(vec3(n.x.sub(c.x).mul(k), 0, n.z.sub(c.z).mul(k)));
    }
    const wet = c.x.add(sum.x).toVar();
    const water = c.z.add(sum.z).mul(exp(u.dt.mul(-0.55))).toVar();
    const dry = wet.mul(float(1).sub(exp(u.dt.mul(float(1.6).sub(water.mul(1.4)).max(0.1))).reciprocal())).toVar(); // 물기가 적을수록 빨리 굳음
    const keep = float(1).sub(u.fade);
    temp.element(i).assign(vec4(wet.sub(dry).mul(keep), c.y.add(dry).min(1.3).mul(keep), water.mul(keep), 0));
  })().compute(N);
  const copy = Fn(() => {
    const { i, x, y } = cell();
    const c = temp.element(i);
    ink.element(i).assign(c);
    textureStore(map, uvec2(x, y), vec4(c.xyz, 1)).toWriteOnly();
  })().compute(N);
  const clear = Fn(() => { ink.element(instanceIndex).assign(vec4(0)); })().compute(N);

  return {
    W, H, map, u, aspect: W / H,
    /** 붓질 한 토막: 점은 { x, y, r, load } (칸 단위) */
    stroke(renderer, a, b, along, seed, side) {
      u.a.value.set(a.x, a.y, a.r, a.load);
      u.b.value.set(b.x, b.y, b.r, b.load);
      u.corner.value.set(Math.round((a.x + b.x) / 2 - BOX / 2), Math.round((a.y + b.y) / 2 - BOX / 2));
      u.along.value = along;
      u.seed.value = seed;
      u.side.value.copy(side);
      renderer.compute(stroke);
    },
    step(renderer, dt, fade = 0) {
      u.dt.value = dt;
      u.fade.value = fade;
      renderer.compute(spread);
      renderer.compute(copy);
    },
    clear: (renderer) => renderer.compute(clear),
    dispose() {
      map.dispose();
      for (const k of [stroke, spread, copy, clear]) k.dispose();
    },
  };
}
