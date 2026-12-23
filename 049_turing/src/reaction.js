// 반응·확산 (Gray-Scott) — 물질 V가 U를 먹고 늘어나며 퍼집니다. 퍼지는 빠르기가 달라 저절로 무늬가 생깁니다
import * as THREE from 'three/webgpu';
import { Fn, uniform, float, int, uvec2, vec2, vec4, instancedArray, instanceIndex, textureStore, length, smoothstep, clamp, mix } from 'three/tsl';

const ROWS = 480;

export function createReaction(aspect) {
  const H = ROWS;
  const W = Math.round(ROWS * aspect);
  const N = W * H;
  const A = instancedArray(N, 'vec2');
  const B = instancedArray(N, 'vec2');
  const map = new THREE.StorageTexture(W, H);
  map.type = THREE.HalfFloatType;
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = false;
  const u = {
    feed: uniform(0.0545), kill: uniform(0.062),
    from: uniform(new THREE.Vector2()), to: uniform(new THREE.Vector2()), radius: uniform(5),
  };
  const cell = () => {
    const i = int(instanceIndex);
    return { i, x: i.mod(W), y: i.div(W) };
  };
  const react = (src, dst) => Fn(() => {
    const { i, x, y } = cell();
    const at = (dx, dy) => src.element(y.add(dy).add(H).mod(H).mul(W).add(x.add(dx).add(W).mod(W)));
    const c = src.element(i).toVar();
    const lap = at(1, 0).add(at(-1, 0)).add(at(0, 1)).add(at(0, -1)).mul(0.2)
      .add(at(1, 1).add(at(-1, 1)).add(at(1, -1)).add(at(-1, -1)).mul(0.05)).sub(c);
    const eat = c.x.mul(c.y).mul(c.y);
    dst.element(i).assign(clamp(vec2(
      c.x.add(lap.x).sub(eat).add(u.feed.mul(c.x.oneMinus())),
      c.y.add(lap.y.mul(0.5)).add(eat).sub(u.kill.add(u.feed).mul(c.y)),
    ), 0, 1));
  })().compute(N);
  const passes = [react(A, B), react(B, A)];
  const clear = Fn(() => { A.element(instanceIndex).assign(vec2(1, 0)); })().compute(N);
  const seed = Fn(() => {
    const { i, x, y } = cell();
    const p = vec2(float(x), float(y)).sub(u.from);
    const s = u.to.sub(u.from);
    const k = p.dot(s).div(s.dot(s).max(1e-4)).clamp(0, 1);
    const w = smoothstep(u.radius, u.radius.mul(0.6), length(p.sub(s.mul(k))));
    const c = A.element(i);
    A.element(i).assign(mix(c, vec2(0.5, 0.35), w));
  })().compute(N);
  const bake = Fn(() => {
    const { i, x, y } = cell();
    textureStore(map, uvec2(x, y), vec4(A.element(i), 0, 1)).toWriteOnly();
  })().compute(N);
  return {
    W, H, map, u, aspect: W / H,
    clear: (renderer) => renderer.compute(clear),
    seed(renderer, x0, y0, x1 = x0, y1 = y0, radius = 5) {
      u.from.value.set(x0, y0);
      u.to.value.set(x1, y1);
      u.radius.value = radius;
      renderer.compute(seed);
    },
    run(renderer, n) { for (let k = 0; k < n; k++) for (const p of passes) renderer.compute(p); },
    bake: (renderer) => renderer.compute(bake),
    dispose() {
      map.dispose();
      for (const k of [...passes, clear, seed, bake]) k.dispose();
    },
  };
}
