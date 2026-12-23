// 균사 — 점균(Physarum)의 길 찾기. 입자마다 앞쪽 세 곳의 냄새를 맡아 짙은 쪽으로 돌고, 지나온 길에 냄새를 남깁니다
import * as THREE from 'three/webgpu';
import {
  Fn, Loop, uniform, uniformArray, float, int, uint, uvec2, vec2, vec4, instancedArray, instanceIndex, textureStore, atomicAdd, atomicLoad, atomicStore, hash, cos, sin, select, dot, exp, sqrt, mix, clamp,
} from 'three/tsl';

const ROWS = 760;
const AGENTS = 230000;
export const FOODS = 12;

export function createNetwork(aspect) {
  const H = ROWS;
  const W = Math.round(ROWS * aspect);
  const N = W * H;
  const agents = instancedArray(AGENTS, 'vec4'); // x, y, 방향, 깨어나는 때
  const drops = instancedArray(N, 'uint').toAtomic(); // 이번 걸음에 지나간 입자 수
  const A = instancedArray(N, 'float');
  const B = instancedArray(N, 'float');
  const map = new THREE.StorageTexture(W, H);
  map.type = THREE.HalfFloatType;
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = false;
  const foods = Array.from({ length: FOODS }, () => new THREE.Vector4(0, 0, 0, 1)); // x, y, 세기
  const foodNodes = uniformArray(foods, 'vec4');
  const u = {
    time: uniform(0), seed: uniform(0), reach: uniform(13), angle: uniform(0.45), turn: uniform(0.42), start: uniform(new THREE.Vector2(W / 2, H / 2)),
  };
  const index = (p) => int(p.y).clamp(0, H - 1).mul(W).add(int(p.x).clamp(0, W - 1));
  const rnd = (n) => hash(instanceIndex.add(uint(u.seed)).add(n));

  const init = Fn(() => {
    const a = rnd(0).mul(Math.PI * 2);
    const r = sqrt(rnd(300007));
    // 가운데부터 바깥으로 차례차례 싹터, 그물이 번져 나가는 것처럼 보임
    const p = u.start.add(vec2(cos(a), sin(a)).mul(r).mul(vec2(W * 0.46, H * 0.46)));
    agents.element(instanceIndex).assign(vec4(p, rnd(900001).mul(Math.PI * 2), r.mul(9).add(rnd(600011).mul(1.5))));
  })().compute(AGENTS);
  const clear = Fn(() => {
    A.element(instanceIndex).assign(0);
    B.element(instanceIndex).assign(0);
    atomicStore(drops.element(instanceIndex), uint(0));
  })().compute(N);

  const move = (trail) => Fn(() => {
    const me = agents.element(instanceIndex).toVar();
    const smell = (a) => trail.element(index(me.xy.add(vec2(cos(a), sin(a)).mul(u.reach)))).min(2.4); // 아주 짙은 길도 이 이상은 끌지 않아 한곳에 뭉치지 않음
    const f = smell(me.z).toVar();
    const l = smell(me.z.add(u.angle)).toVar();
    const r = smell(me.z.sub(u.angle)).toVar();
    const wander = rnd(1).sub(0.5);
    const steer = select(f.greaterThan(l).and(f.greaterThan(r)), float(0),
      select(f.lessThan(l).and(f.lessThan(r)), select(wander.greaterThan(0), u.turn, u.turn.negate()),
        select(l.greaterThan(r), u.turn, u.turn.negate())));
    const a = me.z.add(steer).add(wander.mul(0.16)).toVar();
    const next = me.xy.add(vec2(cos(a), sin(a)).mul(1.05)).toVar();
    const out = next.x.lessThan(2).or(next.y.lessThan(2)).or(next.x.greaterThan(W - 3)).or(next.y.greaterThan(H - 3));
    const awake = me.w.lessThan(u.time);
    // 드물게 아무 데서나 새로 싹터, 굵은 길 사이의 잔가지가 끊이지 않음
    const sprout = rnd(3).lessThan(0.0005).and(awake);
    const fresh = vec2(rnd(4).mul(W * 0.9).add(W * 0.05), rnd(5).mul(H * 0.9).add(H * 0.05));
    agents.element(instanceIndex).assign(vec4(
      select(sprout, fresh, select(awake, clamp(next, vec2(2), vec2(W - 3, H - 3)), me.xy)),
      select(out, rnd(2).mul(Math.PI * 2), a),
      me.w,
    ));
    atomicAdd(drops.element(index(next)), select(awake, uint(1), uint(0)));
  })().compute(AGENTS);

  const spread = (src, dst) => Fn(() => {
    const i = int(instanceIndex);
    const x = i.mod(W);
    const y = i.div(W);
    const at = (dx, dy) => src.element(y.add(dy).clamp(0, H - 1).mul(W).add(x.add(dx).clamp(0, W - 1)));
    const c = src.element(i);
    const sum = c.add(at(1, 0)).add(at(-1, 0)).add(at(0, 1)).add(at(0, -1)).add(at(1, 1)).add(at(-1, 1)).add(at(1, -1)).add(at(-1, -1)).div(9);
    const fresh = float(atomicLoad(drops.element(i))).min(6).mul(0.075);
    const food = float(0).toVar();
    Loop(FOODS, ({ i: k }) => {
      const s = foodNodes.element(k);
      const d = vec2(float(x), float(y)).sub(s.xy);
      food.addAssign(s.z.mul(exp(dot(d, d).div(-60))));
    });
    dst.element(i).assign(mix(c, sum, 0.55).mul(0.925).add(fresh).add(food.mul(0.5)).min(8));
    atomicStore(drops.element(i), uint(0));
  })().compute(N);
  const passes = [move(A), spread(A, B), move(B), spread(B, A)];
  const bake = Fn(() => {
    const i = int(instanceIndex);
    textureStore(map, uvec2(i.mod(W), i.div(W)), vec4(A.element(i), 0, 0, 1)).toWriteOnly();
  })().compute(N);

  let steps = 0;
  return {
    W, H, map, u, foods, aspect: W / H,
    start(renderer) {
      u.time.value = 0;
      u.seed.value = Math.floor(Math.random() * 1e6);
      renderer.compute(clear);
      renderer.compute(init);
    },
    run(renderer, n) {
      for (let k = 0; k < n; k++) {
        u.time.value += 2 / 60;
        for (let j = 0; j < 4; j += 2) {
          u.seed.value = (++steps * 7919) % 1000003;
          renderer.compute(passes[j]);
          renderer.compute(passes[j + 1]);
        }
      }
    },
    bake: (renderer) => renderer.compute(bake),
    dispose() {
      map.dispose();
      for (const k of [...passes, init, clear, bake]) k.dispose();
    },
  };
}
