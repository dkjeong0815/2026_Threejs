// 연기 — 2차원 유체(Stable Fluids)를 WebGPU 컴퓨트로 풉니다. (004_ink의 계산 방식을 연기에 맞게 바꿈)
//   공기 격자 W × H : 속도 · 압력 · 회전      연기 격자 W·K × H·K : 농도 (가는 줄기가 선명하도록 더 촘촘)
// 좌표는 오른쪽 · 위가 +, 속도 단위는 "공기 격자 칸 / 초"
// 순서: 회전 강화 → 떠오름 · 바람 · 입김 → 발산 → 압력 → 이류 → 향 끝에서 새 연기 → 텍스처
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, float, int, vec2, vec3, vec4, uvec2, instancedArray, instanceIndex, clamp, floor, fract, mix, exp, max, min, length, abs, dot, select,
  smoothstep, textureStore, mx_noise_vec3, mx_noise_float,
} from 'three/tsl';

const ROWS = 208;
const K = 4;
const PRESSURE_STEPS = 32; // 짝수
const MAX_SPEED = 300;

export function createSmoke(aspect, source) {
  const H = ROWS;
  const W = Math.round(ROWS * aspect);
  const N = W * H;
  const DW = W * K;
  const DH = H * K;
  const DN = DW * DH;
  const velA = instancedArray(N, 'vec2');
  const velB = instancedArray(N, 'vec2');
  const prsA = instancedArray(N, 'float');
  const prsB = instancedArray(N, 'float');
  const divergence = instancedArray(N, 'float');
  const curl = instancedArray(N, 'float');
  const dyeA = instancedArray(DN, 'float');
  const dyeB = instancedArray(DN, 'float');
  const map = new THREE.StorageTexture(DW, DH);
  map.type = THREE.HalfFloatType;
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.generateMipmaps = false;

  const u = {
    dt: uniform(1 / 60),
    time: uniform(Math.random() * 100),
    source: uniform(new THREE.Vector2(source.x * W, source.y * H)), // 향 끝
    amount: uniform(1),
    wind: uniform(0),
    at: uniform(new THREE.Vector2()),
    force: uniform(new THREE.Vector2()),
    radius: uniform(8),
    puff: uniform(0),
  };

  const cell = (w) => {
    const i = int(instanceIndex);
    return { i, x: i.mod(w), y: i.div(w) };
  };
  const fetcher = (buffer, w, h) => (x, y) => buffer.element(clamp(y, int(0), int(h - 1)).mul(w).add(clamp(x, int(0), int(w - 1))));
  const sampler = (buffer, w, h) => (p) => {
    const q = clamp(p, vec2(0), vec2(w - 1, h - 1)).toVar();
    const x = int(floor(q.x)).toVar();
    const y = int(floor(q.y)).toVar();
    const x1 = min(x.add(1), int(w - 1));
    const y1 = min(y.add(1), int(h - 1));
    const t = fract(q);
    return mix(
      mix(buffer.element(y.mul(w).add(x)), buffer.element(y.mul(w).add(x1)), t.x),
      mix(buffer.element(y1.mul(w).add(x)), buffer.element(y1.mul(w).add(x1)), t.x), t.y);
  };
  const vAt = fetcher(velA, W, H);
  const cAt = fetcher(curl, W, H);
  const vSample = sampler(velA, W, H);
  const dSample = sampler(dyeA, DW, DH);

  const curlK = Fn(() => {
    const { i, x, y } = cell(W);
    curl.element(i).assign(vAt(x.add(1), y).y.sub(vAt(x.sub(1), y).y).sub(vAt(x, y.add(1)).x).add(vAt(x, y.sub(1)).x).mul(0.5));
  })().compute(N);

  const forceK = Fn(() => {
    const { i, x, y } = cell(W);
    const p = vec2(float(x), float(y)).toVar();
    const v = velA.element(i);
    // 소용돌이 강화
    const g = vec2(abs(cAt(x, y.add(1))).sub(abs(cAt(x, y.sub(1)))), abs(cAt(x.add(1), y)).sub(abs(cAt(x.sub(1), y)))).mul(0.5);
    const f = g.div(length(g).add(1e-5)).mul(cAt(x, y)).mul(6).mul(vec2(1, -1)).toVar();
    // 따뜻한 연기는 떠오르고, 높이 오를수록 공기가 흔들려 줄기가 풀어짐
    const smoke = min(dSample(p.add(0.5).mul(K).sub(0.5)), 1.5);
    f.y.addAssign(smoke.mul(96));
    const high = smoothstep(0.34, 0.95, p.y.div(H));
    const air = mx_noise_vec3(vec3(p.mul(0.021).sub(vec2(0, u.time.mul(0.35))), u.time.mul(0.16))).xy;
    f.addAssign(air.mul(vec2(78, 24)).mul(high.mul(0.96).add(0.04)));
    f.x.addAssign(mx_noise_float(vec2(u.time.mul(0.35), 5)).mul(7).add(u.wind.mul(30)).mul(high.mul(0.8).add(0.2)));
    // 향 끝에서 곧게 솟는 더운 공기
    const d = p.sub(u.source);
    f.y.addAssign(exp(dot(d, d).div(-14)).mul(520));
    v.addAssign(f.mul(u.dt));
  })().compute(N);

  /** 휘젓기(force) 또는 입김(puff: 바깥으로) */
  const stirK = Fn(() => {
    const { i, x, y } = cell(W);
    const d = vec2(float(x), float(y)).sub(u.at).toVar();
    const g = exp(dot(d, d).negate().div(u.radius.mul(u.radius)));
    const out = d.div(length(d).add(1)).mul(u.puff);
    const rough = mx_noise_float(vec3(d.mul(0.13), u.time)).mul(0.7).add(1);
    velA.element(i).addAssign(u.force.add(out).mul(g).mul(rough));
  })().compute(N);

  const divK = Fn(() => {
    const { i, x, y } = cell(W);
    divergence.element(i).assign(vAt(x.add(1), y).x.sub(vAt(x.sub(1), y).x).add(vAt(x, y.add(1)).y).sub(vAt(x, y.sub(1)).y).mul(0.5));
  })().compute(N);
  const jacobi = (src, dst) => Fn(() => {
    const { i, x, y } = cell(W);
    const at = fetcher(src, W, H);
    const top = select(y.greaterThanEqual(H - 1), float(0), at(x, y.add(1))); // 위는 열려 있어 연기가 빠져나감
    dst.element(i).assign(at(x.sub(1), y).add(at(x.add(1), y)).add(at(x, y.sub(1))).add(top).sub(divergence.element(i)).mul(0.25));
  })().compute(N);
  const jacobiAB = jacobi(prsA, prsB);
  const jacobiBA = jacobi(prsB, prsA);
  const pAt = fetcher(prsA, W, H);
  const gradK = Fn(() => {
    const { i, x, y } = cell(W);
    velA.element(i).subAssign(vec2(pAt(x.add(1), y).sub(pAt(x.sub(1), y)), pAt(x, y.add(1)).sub(pAt(x, y.sub(1)))).mul(0.5));
  })().compute(N);

  const advVelK = Fn(() => {
    const { i, x, y } = cell(W);
    const p = vec2(float(x), float(y));
    const v = vSample(p.sub(velA.element(i).mul(u.dt))).mul(exp(u.dt.mul(-0.4))).toVar();
    velB.element(i).assign(v.mul(min(float(1), float(MAX_SPEED).div(length(v).add(1e-4)))));
  })().compute(N);
  const copyVelK = Fn(() => { velA.element(instanceIndex).assign(velB.element(instanceIndex)); })().compute(N);

  const advDyeK = Fn(() => {
    const { i, x, y } = cell(DW);
    const q = vec2(float(x), float(y)).toVar();
    const p = q.add(0.5).div(K).sub(0.5).toVar();
    const old = dSample(q.sub(vSample(p).mul(u.dt).mul(K)));
    const kept = old.mul(exp(u.dt.mul(-0.1))).sub(u.dt.mul(0.002));
    // 새 연기: 향 끝의 가는 두 줄기
    const d = p.sub(u.source.add(vec2(0, 1.2)));
    const strand = exp(d.x.abs().sub(0.75).pow(2).mul(-3.2)).mul(exp(d.y.mul(d.y).mul(-0.35)));
    const pulse = mx_noise_float(vec2(u.time.mul(1.1), 9)).mul(0.35).add(0.9);
    dyeB.element(i).assign(max(max(kept, strand.mul(1.7).mul(u.amount).mul(pulse)), 0));
  })().compute(DN);
  const copyDyeK = Fn(() => {
    const { i, x, y } = cell(DW);
    const d = dyeB.element(i);
    dyeA.element(i).assign(d);
    textureStore(map, uvec2(x, y), vec4(d, 0, 0, 1)).toWriteOnly();
  })().compute(DN);

  const kernels = [curlK, forceK, stirK, divK, jacobiAB, jacobiBA, gradK, advVelK, copyVelK, advDyeK, copyDyeK];
  let stirs = [];
  return {
    W, H, DW, DH, map, u, buffers: { velA, dyeA }, aspect: W / H,
    stir(x, y, fx, fy, radius) { if (stirs.length < 3) stirs.push({ x, y, fx, fy, radius, puff: 0 }); },
    puff(x, y, strength = 150, radius = 20) { stirs.push({ x, y, fx: 0, fy: 0, radius, puff: strength }); },
    step(renderer, dt) {
      u.dt.value = dt;
      u.time.value += dt;
      renderer.compute(curlK);
      renderer.compute(forceK);
      for (const s of stirs) {
        u.at.value.set(s.x, s.y);
        u.force.value.set(s.fx, s.fy);
        u.radius.value = s.radius;
        u.puff.value = s.puff;
        renderer.compute(stirK);
      }
      stirs = [];
      renderer.compute(divK);
      for (let k = 0; k < PRESSURE_STEPS; k += 2) {
        renderer.compute(jacobiAB);
        renderer.compute(jacobiBA);
      }
      for (const k of [gradK, advVelK, copyVelK, advDyeK, copyDyeK]) renderer.compute(k);
    },
    dispose() {
      map.dispose();
      for (const k of kernels) k.dispose();
    },
  };
}
