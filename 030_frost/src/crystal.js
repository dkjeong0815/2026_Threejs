// 서리 — 얼음이 자라는 과정을 푸는 위상장(phase-field) 계산 (Kobayashi, 1993)
//   p: 얼음 0..1,  T: 온도. 얼면서 열을 내놓고, 열이 빠져나가기 쉬운 뾰족한 끝이 먼저 자라 가지가 됩니다.
// 여섯 방향으로 잘 자라게 하면 눈 결정 모양이 됩니다. 씨앗마다 방향이 달라, 얼음이 번질 때 그 방향도 물려줍니다.
import * as THREE from 'three/webgpu';
import {
  Fn, If, uniform, float, int, uvec2, vec2, vec3, vec4, instancedArray, instanceIndex, textureStore, atan, cos, sin, exp, max, length, mix, clamp, select, smoothstep, hash,
  mx_noise_float,
} from 'three/tsl';

const ROWS = 640;
const DX = 0.03;
const DT = 0.0002;
const TAU = 0.0003;
const EPS = 0.01;
const FOLD = 6;

export function createCrystal(aspect) {
  const H = ROWS;
  const W = Math.round(ROWS * aspect);
  const N = W * H;
  // x: 얼음 p, y: 온도 T, z: 결정 방향, w: 언 뒤 지난 시간. 손으로 녹인 자리는 -1에서 0으로 돌아오며 그동안만 식음
  const A = instancedArray(N, 'vec4');
  const B = instancedArray(N, 'vec4');
  const grad = instancedArray(N, 'vec4'); // ε, dε/dθ, ∂p/∂x, ∂p/∂y
  const map = new THREE.StorageTexture(W, H);
  map.type = THREE.HalfFloatType;
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = false;

  const u = {
    seed: uniform(0),
    branch: uniform(0.5),
    at: uniform(new THREE.Vector2()),
    to: uniform(new THREE.Vector2()),
    angle: uniform(0),
    radius: uniform(3),
    melt: uniform(0),
  };
  const cell = () => {
    const i = int(instanceIndex);
    return { i, x: i.mod(W), y: i.div(W) };
  };
  const at = (buffer, x, y) => buffer.element(y.clamp(0, H - 1).mul(W).add(x.clamp(0, W - 1)));

  const makeGrad = (src) => Fn(() => {
    const { i, x, y } = cell();
    const px = at(src, x.add(1), y).x.sub(at(src, x.sub(1), y).x).div(2 * DX).toVar();
    const py = at(src, x, y.add(1)).x.sub(at(src, x, y.sub(1)).x).div(2 * DX).toVar();
    const theta = select(px.abs().add(py.abs()).lessThan(1e-5), float(0), atan(py, px));
    const a = theta.sub(src.element(i).z).mul(FOLD);
    const delta = u.branch.mul(0.025).add(0.02); // 방향을 타는 정도
    grad.element(i).assign(vec4(cos(a).mul(delta).add(1).mul(EPS), sin(a).mul(delta).mul(-EPS * FOLD), px, py));
  })().compute(N);

  const makeGrow = (src, dst) => Fn(() => {
    const { i, x, y } = cell();
    const c = src.element(i).toVar();
    const l = at(src, x.sub(1), y).toVar();
    const r = at(src, x.add(1), y).toVar();
    const b = at(src, x, y.sub(1)).toVar();
    const t = at(src, x, y.add(1)).toVar();
    const lb = at(src, x.sub(1), y.sub(1));
    const rb = at(src, x.add(1), y.sub(1));
    const lt = at(src, x.sub(1), y.add(1));
    const rt = at(src, x.add(1), y.add(1));
    // 9점 라플라시안: 격자 방향으로 치우치지 않게
    const lap = l.xy.add(r.xy).add(b.xy).add(t.xy).mul(4).add(lb.xy).add(rb.xy).add(lt.xy).add(rt.xy).sub(c.xy.mul(20)).div(6 * DX * DX).toVar();
    const g = grad.element(i).toVar();
    const gl = at(grad, x.sub(1), y);
    const gr = at(grad, x.add(1), y);
    const gb = at(grad, x, y.sub(1));
    const gt = at(grad, x, y.add(1));
    const flux = (k) => k.x.mul(k.y);
    const t1 = flux(gt).mul(gt.z).sub(flux(gb).mul(gb.z)).div(2 * DX);
    const t2 = flux(gr).mul(gr.w).sub(flux(gl).mul(gl.w)).div(2 * DX);
    const e2 = (k) => k.x.mul(k.x);
    const slope = vec2(e2(gr).sub(e2(gl)), e2(gt).sub(e2(gb))).div(2 * DX);
    const p = c.x;
    const m = atan(c.y.oneMinus().mul(10)).mul(0.9 / Math.PI);
    // 경계의 작은 떨림이 곁가지의 싹이 됨
    const jitter = hash(float(i).add(u.seed)).sub(0.5).mul(p).mul(p.oneMinus()).mul(u.branch.mul(0.9).add(0.15));
    const dp = t1.negate().add(t2).add(e2(g).mul(lap.x)).add(slope.x.mul(g.z)).add(slope.y.mul(g.w))
      .add(p.mul(p.oneMinus()).mul(p.sub(0.5).add(m))).add(jitter.mul(0.1)).mul(DT / TAU).toVar();
    const next = clamp(p.add(dp), 0, 1).toVar();
    // 얼면서 내놓는 열. 이 열이 남아 가지 사이의 틈은 끝까지 얼지 않음
    const heat = c.y.add(lap.y.mul(DT)).add(next.sub(p).mul(1.75)).sub(c.y.mul(select(c.w.lessThan(0), float(4), float(0))).mul(DT)).toVar();
    // 아직 얼지 않은 자리는 가장 많이 언 이웃의 방향을 물려받음
    const dir = c.z.toVar();
    If(p.lessThan(0.02), () => {
      const best = float(0.0005).toVar();
      for (const n of [l, r, b, t]) {
        dir.assign(select(n.x.greaterThan(best), n.z, dir));
        best.assign(max(best, n.x));
      }
    });
    dst.element(i).assign(vec4(next, clamp(heat, -0.2, 1.4), dir, select(next.greaterThan(0.5), c.w.max(0).add(DT), c.w.add(DT).min(0))));
  })().compute(N);

  const passes = [makeGrad(A), makeGrow(A, B), makeGrad(B), makeGrow(B, A)];

  const clear = Fn(() => { A.element(instanceIndex).assign(vec4(0)); })().compute(N);
  const seed = Fn(() => {
    const { i, x, y } = cell();
    const d = length(vec2(float(x), float(y)).sub(u.at));
    If(d.lessThan(u.radius), () => { A.element(i).assign(vec4(1, 0, u.angle, 0)); });
  })().compute(N);
  /** 손끝의 온기: 지나간 길을 녹이고 잠시 따뜻하게 */
  const wipe = Fn(() => {
    const { i, x, y } = cell();
    const p = vec2(float(x), float(y));
    const s = u.to.sub(u.at);
    const k = p.sub(u.at).dot(s).div(max(s.dot(s), 1e-4)).clamp(0, 1);
    const d = length(p.sub(u.at.add(s.mul(k))));
    const w = smoothstep(u.radius, u.radius.mul(0.72), d.add(mx_noise_float(p.mul(0.09)).mul(5)));
    const c = A.element(i);
    A.element(i).assign(vec4(c.x.mul(w.oneMinus()), mix(c.y, float(0.75), w), c.z, mix(c.w, float(-1), w)));
  })().compute(N);
  const thaw = Fn(() => {
    const c = A.element(instanceIndex);
    const loose = mx_noise_float(vec3(float(int(instanceIndex).mod(W)).mul(0.02), float(int(instanceIndex).div(W)).mul(0.02), 3)).mul(0.4).add(1);
    A.element(instanceIndex).assign(vec4(c.x.sub(u.melt.mul(loose)).max(0), c.y.mul(exp(u.melt.mul(-1.5))), c.z, c.w));
  })().compute(N);
  const bake = Fn(() => {
    const { i, x, y } = cell();
    const c = A.element(i);
    textureStore(map, uvec2(x, y), vec4(c.x, c.y, c.w.mul(12), c.z)).toWriteOnly();
  })().compute(N);

  return {
    W, H, map, u, aspect: W / H, buffer: A,
    clear: (renderer) => renderer.compute(clear),
    plant(renderer, x, y, angle = Math.random() * Math.PI, radius = 3) {
      u.at.value.set(x, y);
      u.angle.value = angle;
      u.radius.value = radius;
      renderer.compute(seed);
    },
    wipe(renderer, x0, y0, x1, y1, radius = 24) {
      u.at.value.set(x0, y0);
      u.to.value.set(x1, y1);
      u.radius.value = radius;
      renderer.compute(wipe);
    },
    thaw(renderer, amount) {
      u.melt.value = amount;
      renderer.compute(thaw);
    },
    /** 두 걸음씩 n번 */
    grow(renderer, n) {
      for (let k = 0; k < n; k++) {
        u.seed.value = Math.random() * 1e5;
        for (const pass of passes) renderer.compute(pass);
      }
    },
    bake: (renderer) => renderer.compute(bake),
    dispose() {
      map.dispose();
      for (const k of [...passes, clear, seed, wipe, thaw, bake]) k.dispose();
    },
  };
}
