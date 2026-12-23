// 모래 정원 — 화면을 촘촘한 격자로 나눠 칸마다 모래 높이를 기억합니다.
// 갈퀴가 지나간 자리는 물결 단면으로 덮어쓰고, 바람은 이웃 칸과 높이를 섞어 서서히 지웁니다.
// 좌표: 세로 0..1, 가로 0..화면비 (아래가 0)
import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, uniform, uniformArray, float, int, uvec2, vec2, vec3, vec4, instancedArray, instanceIndex, textureStore, cos, exp, length, max, min, mix,
  select, smoothstep, sqrt, dot, clamp, mx_noise_float,
} from 'three/tsl';

export const MAX_STONES = 9;
const TINE = 0.021; // 갈퀴 살 간격
const DEPTH = 0.0027; // 골 깊이
export const RINGS = 5.5; // 돌 둘레에 두르는 물결 수
export const ringWidth = TINE * RINGS;

export function createGarden(aspect, rows = 720) {
  const H = rows;
  const W = Math.round(rows * aspect);
  const N = W * H;
  const sand = instancedArray(N, 'float');
  const temp = instancedArray(N, 'float');
  const map = new THREE.StorageTexture(W, H); // r: 높이(돌 포함), g: 돌
  map.type = THREE.HalfFloatType;
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = false;

  const stones = Array.from({ length: MAX_STONES }, () => new THREE.Vector4(0, 0, 0, 0)); // x, y, 반지름, 모양
  const u = {
    stones: uniformArray(stones, 'vec4'),
    count: uniform(0, 'int'),
    from: uniform(new THREE.Vector2()),
    to: uniform(new THREE.Vector2()),
    width: uniform(0.08),
    protect: uniform(0), // 1이면 돌 둘레의 물결은 건드리지 않음
    wind: uniform(0.2),
    time: uniform(0),
    ring: uniform(new THREE.Vector4()),
  };

  const at = () => {
    const i = int(instanceIndex);
    return { i, x: i.mod(W), y: i.div(W) };
  };
  const place = (x, y) => vec2(float(x), float(y)).add(0.5).div(H);
  const wave = (d) => cos(d.div(TINE).mul(Math.PI * 2)).mul(DEPTH);

  /** 돌까지의 거리(반지름을 뺀 값). 모양 값에 따라 둘레가 조금 일그러짐 */
  const toStone = (p, s) => {
    const d = p.sub(s.xy);
    const dir = d.div(max(length(d), 1e-4));
    const lump = mx_noise_float(vec3(dir.mul(1.1), s.w)).mul(0.2).add(1);
    return length(d).sub(s.z.mul(lump));
  };
  const nearest = (p) => {
    const best = float(9).toVar();
    Loop(u.count, ({ i }) => { best.assign(min(best, toStone(p, u.stones.element(i)))); });
    return best;
  };

  /** 처음 모습: 곧은 결을 긋고 돌마다 둥근 물결을 두름 */
  const init = Fn(() => {
    const { i, x, y } = at();
    const p = place(x, y).toVar();
    const d = nearest(p).toVar();
    sand.element(i).assign(select(d.lessThan(ringWidth), wave(d), wave(p.y)));
  })().compute(N);

  /** 새로 놓은 돌 하나의 둘레 */
  const ring = Fn(() => {
    const { i, x, y } = at();
    const d = toStone(place(x, y), u.ring).toVar();
    If(d.lessThan(ringWidth), () => { sand.element(i).assign(wave(d)); });
  })().compute(N);

  const stroke = Fn(() => {
    const { i, x, y } = at();
    const p = place(x, y).toVar();
    const seg = u.to.sub(u.from).toVar();
    const len = max(length(seg), 1e-5).toVar();
    const dir = seg.div(len);
    const rel = p.sub(u.from);
    const along = dot(rel, dir).toVar();
    const side = rel.x.mul(dir.y).sub(rel.y.mul(dir.x)).toVar(); // 진행 방향에서 옆으로 벗어난 거리
    If(along.greaterThan(-0.004).and(along.lessThan(len.add(0.002))).and(side.abs().lessThan(u.width.add(0.012))), () => {
      const groove = wave(side);
      const berm = exp(side.abs().sub(u.width).div(0.005).pow(2).negate()).mul(DEPTH * 1.1); // 갈퀴 양 끝에 밀린 모래
      const k = smoothstep(u.width.add(0.012), u.width, side.abs()).toVar();
      If(u.protect.greaterThan(0.5), () => { k.mulAssign(smoothstep(ringWidth, ringWidth + 0.006, nearest(p))); });
      const h = sand.element(i);
      h.assign(mix(h, groove.add(berm), k));
    });
  })().compute(N);

  const blur = Fn(() => {
    const { i, x, y } = at();
    const h = (ox, oy) => sand.element(y.add(oy).clamp(0, H - 1).mul(W).add(x.add(ox).clamp(0, W - 1)));
    const mean = h(1, 0).add(h(-1, 0)).add(h(0, 1)).add(h(0, -1)).mul(0.25);
    const p = place(x, y);
    // 바람은 얼룩덜룩하게 불어, 지워지는 속도가 자리마다 다름
    const patch = mx_noise_float(vec3(p.mul(2.2).sub(vec2(u.time.mul(0.12), 0)), u.time.mul(0.05))).mul(0.9).add(0.5).clamp(0.02, 1);
    temp.element(i).assign(mix(h(0, 0), mean, clamp(u.wind.mul(patch), 0, 0.9)));
  })().compute(N);
  const copy = Fn(() => { sand.element(instanceIndex).assign(temp.element(instanceIndex)); })().compute(N);

  /** 모래 위에 돌을 얹은 높이를 그림으로 */
  const bake = Fn(() => {
    const { i, x, y } = at();
    const p = place(x, y).toVar();
    const top = sand.element(i).toVar();
    const rock = float(0).toVar();
    Loop(u.count, ({ i: k }) => {
      const s = u.stones.element(k);
      const d = toStone(p, s).toVar();
      const t = clamp(d.negate().div(s.z), 0, 1);
      const dome = sqrt(max(t.mul(float(2).sub(t)), 0)).mul(s.z).mul(0.62)
        .add(mx_noise_float(vec3(p.mul(26), s.w)).mul(0.0035)).add(mx_noise_float(vec3(p.mul(90), s.w)).mul(0.0009));
      top.assign(select(d.lessThan(0), max(dome, top), top.sub(exp(max(d, 0).mul(-160)).mul(0.0016)))); // 돌 밑동은 살짝 파임
      rock.assign(max(rock, smoothstep(0.0012, -0.0012, d)));
    });
    textureStore(map, uvec2(x, y), vec4(top, rock, 0, 1)).toWriteOnly();
  })().compute(N);

  let sinceWind = 0;
  return {
    map, u, stones, aspect: W / H, W, H,
    reset: (renderer) => renderer.compute(init),
    addStone(renderer, x, y, r) {
      if (u.count.value >= MAX_STONES) return false;
      const s = stones[u.count.value++].set(x, y, r, Math.random() * 50);
      u.ring.value.copy(s);
      renderer?.compute(ring);
      return true;
    },
    clearStones() { u.count.value = 0; },
    rake(renderer, x0, y0, x1, y1, protect = false) {
      if (Math.hypot(x1 - x0, y1 - y0) < 1e-4) return; // 길이가 없으면 방향도 없어 화면 전체가 덮임
      u.from.value.set(x0, y0);
      u.to.value.set(x1, y1);
      u.protect.value = protect ? 1 : 0;
      renderer.compute(stroke);
    },
    step(renderer, dt, wind) {
      u.time.value += dt;
      sinceWind += dt;
      if (wind > 0 && sinceWind > 0.05) {
        u.wind.value = Math.min(0.9, wind * sinceWind * 0.9);
        sinceWind = 0;
        renderer.compute(blur);
        renderer.compute(copy);
      }
      renderer.compute(bake);
    },
    dispose() {
      map.dispose();
      for (const node of [init, ring, stroke, blur, copy, bake]) node.dispose();
    },
  };
}
