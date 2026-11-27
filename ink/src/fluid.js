// GPU 유체 시뮬레이션 (Stable Fluids) — 모든 계산을 WebGPU 컴퓨트 셰이더로 수행합니다.
//
// 격자 두 개를 씁니다.
//   물 격자  W × H        : 속도(vec2) · 압력 · 발산 · 회전(curl)
//   먹 격자  W·k × H·k    : 먹 농도(float) — 더 촘촘해서 가는 먹 줄기가 선명합니다.
// 좌표: x는 오른쪽, y는 위쪽이 + 이고, 속도 단위는 "물 격자 칸 / 초" 입니다.
//
// 한 프레임 순서
//   회전 → 소용돌이 강화 → 먹 방울 · 휘젓기 → 발산 → 압력(Jacobi 반복) → 압력 기울기 빼기
//   → 속도 이류(advection) → 먹 이류 + 서서히 사라짐 → 화면용 텍스처에 기록
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, float, int, vec2, vec3, vec4, uvec2, instancedArray, instanceIndex, clamp, floor, fract,
  mix, exp, max, min, length, abs, dot, textureStore, mx_noise_vec3, mx_noise_float,
} from 'three/tsl';

const MAX_SPEED = 320;

/** 버퍼를 연속 좌표 p 에서 이중선형 보간으로 읽는 함수를 만듭니다. (칸 중심 = 정수 좌표) */
function makeSampler(buffer, w, h) {
  return (p) => {
    const q = clamp(p, vec2(0, 0), vec2(w - 1, h - 1));
    const f = floor(q);
    const t = fract(q);
    const x0 = int(f.x);
    const y0 = int(f.y);
    const x1 = min(x0.add(1), int(w - 1));
    const y1 = min(y0.add(1), int(h - 1));
    const a = buffer.element(y0.mul(w).add(x0));
    const b = buffer.element(y0.mul(w).add(x1));
    const c = buffer.element(y1.mul(w).add(x0));
    const d = buffer.element(y1.mul(w).add(x1));
    return mix(mix(a, b, t.x), mix(c, d, t.x), t.y);
  };
}

/** 격자 칸 (x, y) 를 경계 안으로 고정해 읽습니다. */
function makeFetch(buffer, w, h) {
  return (x, y) => buffer.element(clamp(y, int(0), int(h - 1)).mul(w).add(clamp(x, int(0), int(w - 1))));
}

export function createFluid({ width, height, dyeScale = 2, pressureIterations = 24 }) {
  const W = width;
  const H = height;
  const N = W * H;
  const DW = W * dyeScale;
  const DH = H * dyeScale;
  const DN = DW * DH;

  const velA = instancedArray(N, 'vec2');
  const velB = instancedArray(N, 'vec2');
  const prsA = instancedArray(N, 'float');
  const prsB = instancedArray(N, 'float');
  const divergence = instancedArray(N, 'float');
  const curl = instancedArray(N, 'float');
  const dyeA = instancedArray(DN, 'float');
  const dyeB = instancedArray(DN, 'float');

  // 화면에서 읽을 먹 농도 텍스처 (하드웨어 선형 필터링으로 부드럽게)
  const dyeTexture = new THREE.StorageTexture(DW, DH);
  dyeTexture.type = THREE.HalfFloatType;
  dyeTexture.minFilter = THREE.LinearFilter;
  dyeTexture.magFilter = THREE.LinearFilter;

  // ---- 조절 값 -------------------------------------------------------------
  const uDt = uniform(1 / 60);
  const uTime = uniform(0);
  const uCurl = uniform(12); // 소용돌이 강화 세기 (너무 크면 속도가 스스로 불어나 발산)
  const uVelDecay = uniform(0.35); // 물의 점성(초당 감쇠율)
  const uDyeDecay = uniform(0.06); // 먹이 사라지는 속도(초당 감쇠율) — 번짐과 합쳐 약 20초
  const uAmbient = uniform(4); // 늘 흐르는 잔잔한 물살 세기 (정상 속도 ≈ 세기 / 점성 ≈ 11칸/초)
  // 먹 방울
  const uDropPos = uniform(new THREE.Vector2(-1000, -1000)); // 물 격자 좌표
  const uDropRadius = uniform(5);
  const uDropBurst = uniform(0); // 바깥으로 퍼지는 세기(칸/초)
  const uDropInk = uniform(0); // 넣을 먹 양
  const uDropSeed = uniform(0);
  // 휘젓기
  const uStirPos = uniform(new THREE.Vector2(-1000, -1000));
  const uStirForce = uniform(new THREE.Vector2(0, 0));
  const uStirRadius = uniform(7);

  const cellIndex = (w) => {
    const i = int(instanceIndex);
    return { x: i.mod(w), y: i.div(w), i };
  };
  const vFetch = makeFetch(velA, W, H);
  const pFetchA = makeFetch(prsA, W, H);
  const pFetchB = makeFetch(prsB, W, H);
  const cFetch = makeFetch(curl, W, H);
  const vSample = makeSampler(velA, W, H);
  const dSample = makeSampler(dyeA, DW, DH);

  // 1. 회전(curl)
  const curlK = Fn(() => {
    const { x, y, i } = cellIndex(W);
    const c = vFetch(x.add(1), y).y.sub(vFetch(x.sub(1), y).y).sub(vFetch(x, y.add(1)).x.sub(vFetch(x, y.sub(1)).x));
    curl.element(i).assign(c.mul(0.5));
  })().compute(N);

  // 2. 소용돌이 강화(vorticity confinement): 먹이 가는 줄기로 말려 들어가게 함
  const vortK = Fn(() => {
    const { x, y, i } = cellIndex(W);
    const l = abs(cFetch(x.sub(1), y));
    const r = abs(cFetch(x.add(1), y));
    const b = abs(cFetch(x, y.sub(1)));
    const t = abs(cFetch(x, y.add(1)));
    const c = cFetch(x, y);
    const g = vec2(t.sub(b), r.sub(l)).mul(0.5);
    const f = g.div(length(g).add(1e-5)).mul(c).mul(uCurl).mul(vec2(1, -1));
    velA.element(i).addAssign(f.mul(uDt));
  })().compute(N);

  // 2b. 잔잔한 물살: 크고 느리게 변하는 흐름이 먹을 가는 실처럼 늘여 줌
  const ambientK = Fn(() => {
    const { x, y, i } = cellIndex(W);
    const f = mx_noise_vec3(vec3(vec2(x, y).mul(0.018), uTime.mul(0.04))).xy;
    velA.element(i).addAssign(f.mul(uAmbient).mul(uDt));
  })().compute(N);

  // 3a. 먹 방울: 떨어진 자리에서 물이 바깥으로 밀려나며 불규칙하게 퍼짐
  const dropVelK = Fn(() => {
    const { x, y, i } = cellIndex(W);
    const d = vec2(x, y).sub(uDropPos);
    const r2 = uDropRadius.mul(uDropRadius);
    const g = exp(dot(d, d).negate().div(r2.mul(2.2)));
    // 바깥으로 퍼지는 힘은 약하게, 노이즈 흐름을 섞어 불규칙한 소용돌이가 생기게 함
    const dir = d.div(length(d).add(1e-3));
    const swirl = mx_noise_vec3(vec3(d.mul(0.12), uDropSeed)).xy;
    const spread = mx_noise_float(vec3(dir.mul(1.6), uDropSeed.add(7))).mul(0.6).add(0.7);
    velA.element(i).addAssign(dir.mul(spread).mul(0.55).add(swirl.mul(1.3)).mul(uDropBurst).mul(g));
  })().compute(N);

  const dropInkK = Fn(() => {
    const { x, y, i } = cellIndex(DW);
    const p = vec2(x, y).add(0.5).div(dyeScale).sub(0.5);
    const d = p.sub(uDropPos);
    const r2 = uDropRadius.mul(uDropRadius).mul(0.5);
    // 둥근 원 대신 가장자리가 울퉁불퉁한 얼룩
    const edge = mx_noise_float(vec3(d.mul(0.45), uDropSeed.add(3))).mul(0.45).add(1);
    const g = exp(dot(d, d).negate().div(r2.mul(edge)));
    dyeA.element(i).addAssign(uDropInk.mul(g));
  })().compute(DN);

  // 3b. 휘젓기: 드래그 방향으로 물을 밀기 (먹은 넣지 않음)
  const stirK = Fn(() => {
    const { x, y, i } = cellIndex(W);
    const d = vec2(x, y).sub(uStirPos);
    const g = exp(dot(d, d).negate().div(uStirRadius.mul(uStirRadius)));
    velA.element(i).addAssign(uStirForce.mul(g));
  })().compute(N);

  // 4. 발산
  const divK = Fn(() => {
    const { x, y, i } = cellIndex(W);
    const dv = vFetch(x.add(1), y).x.sub(vFetch(x.sub(1), y).x).add(vFetch(x, y.add(1)).y.sub(vFetch(x, y.sub(1)).y));
    divergence.element(i).assign(dv.mul(0.5));
  })().compute(N);

  // 5. 압력: 이전 압력을 조금 남기고 Jacobi 반복 (A→B, B→A 번갈아)
  const prsDecayK = Fn(() => {
    prsA.element(instanceIndex).mulAssign(0.8);
  })().compute(N);

  const jacobi = (src, fetch, dst) => Fn(() => {
    const { x, y, i } = cellIndex(W);
    const sum = fetch(x.sub(1), y).add(fetch(x.add(1), y)).add(fetch(x, y.sub(1))).add(fetch(x, y.add(1)));
    dst.element(i).assign(sum.sub(divergence.element(i)).mul(0.25));
  })().compute(N);
  const jacobiAB = jacobi(prsA, pFetchA, prsB);
  const jacobiBA = jacobi(prsB, pFetchB, prsA);

  // 6. 압력 기울기를 빼서 물이 압축되지 않게
  const gradK = Fn(() => {
    const { x, y, i } = cellIndex(W);
    const g = vec2(pFetchA(x.add(1), y).sub(pFetchA(x.sub(1), y)), pFetchA(x, y.add(1)).sub(pFetchA(x, y.sub(1))));
    velA.element(i).subAssign(g.mul(0.5));
  })().compute(N);

  // 7. 속도 이류 (B에 쓰고 A로 복사)
  const advVelK = Fn(() => {
    const { x, y, i } = cellIndex(W);
    const p = vec2(x, y);
    const back = p.sub(velA.element(i).mul(uDt));
    const v = vSample(back).mul(exp(uVelDecay.negate().mul(uDt)));
    // 안전장치: 속도 상한 (칸/초)
    velB.element(i).assign(v.mul(min(float(1), float(MAX_SPEED).div(length(v).add(1e-4)))));
  })().compute(N);
  const copyVelK = Fn(() => {
    velA.element(instanceIndex).assign(velB.element(instanceIndex));
  })().compute(N);

  // 8. 먹 이류 + 서서히 사라짐 (B에 쓰고 A로 복사하면서 화면 텍스처에 기록)
  const advDyeK = Fn(() => {
    const { x, y, i } = cellIndex(DW);
    const dp = vec2(x, y);
    const gp = dp.add(0.5).div(dyeScale).sub(0.5);
    const back = dp.sub(vSample(gp).mul(uDt).mul(dyeScale));
    const d = dSample(back).mul(exp(uDyeDecay.negate().mul(uDt))).sub(uDt.mul(0.004));
    dyeB.element(i).assign(max(d, 0));
  })().compute(DN);
  const copyDyeK = Fn(() => {
    const { x, y, i } = cellIndex(DW);
    const d = dyeB.element(i);
    dyeA.element(i).assign(d);
    textureStore(dyeTexture, uvec2(x, y), vec4(d, 0, 0, 1)).toWriteOnly();
  })().compute(DN);

  // 이미지를 멈춰 보여주는 동안: 먹을 움직이지 않고 그대로 화면 텍스처에만 기록
  const showDyeK = Fn(() => {
    const { x, y, i } = cellIndex(DW);
    textureStore(dyeTexture, uvec2(x, y), vec4(dyeA.element(i), 0, 0, 1)).toWriteOnly();
  })().compute(DN);

  // 비우기
  const clearVelK = Fn(() => {
    velA.element(instanceIndex).assign(vec2(0));
    prsA.element(instanceIndex).assign(0);
  })().compute(N);
  const clearDyeK = Fn(() => {
    dyeA.element(instanceIndex).assign(0);
  })().compute(DN);

  // ---- JS 쪽 인터페이스 -----------------------------------------------------
  const pendingDrops = [];
  let pendingStir = null;
  let holdTime = 0; // 이미지를 멈춰 보여줄 남은 시간(초)

  return {
    W, H, DW, DH, dyeTexture,
    uCurl, uVelDecay, uDyeDecay, uAmbient,
    debugBuffers: { velA, dyeA },

    /** 물 격자 좌표 (x, y) 에 먹 한 방울 */
    drop(x, y, { radius = 7, ink = 3, burst = 200 } = {}) {
      if (pendingDrops.length < 4) pendingDrops.push({ x, y, radius, ink, burst });
    },
    /** 물 격자 좌표 (x, y) 에서 (fx, fy) 방향으로 휘젓기 */
    stir(x, y, fx, fy, radius = 7) {
      pendingStir = { x, y, fx, fy, radius };
    },

    /**
     * 먹 격자 전체를 주어진 농도(DW × DH, 아래쪽 행부터)로 바꾸고,
     * 물을 잔잔하게 한 뒤 hold초 동안 멈춰 보여줍니다.
     */
    loadInk(renderer, data, hold = 2) {
      renderer.compute(clearVelK);
      dyeA.value.array.set(data);
      dyeA.value.needsUpdate = true;
      pendingDrops.length = 0;
      holdTime = hold;
    },
    /** 멈춤을 풀고 바로 번지기 시작 (클릭 · 드래그 시) */
    release() {
      holdTime = 0;
    },
    get holding() {
      return holdTime > 0;
    },

    step(renderer, dt) {
      if (holdTime > 0) {
        holdTime -= dt;
        renderer.compute(showDyeK);
        return;
      }
      uDt.value = dt;
      uTime.value += dt;
      renderer.compute(curlK);
      renderer.compute(vortK);
      renderer.compute(ambientK);

      // 한 프레임에 한 방울씩 (유니폼을 공유하므로)
      const d = pendingDrops.shift();
      if (d) {
        uDropPos.value.set(d.x, d.y);
        uDropRadius.value = d.radius;
        uDropBurst.value = d.burst;
        uDropInk.value = d.ink;
        uDropSeed.value = Math.random() * 100;
        renderer.compute(dropVelK);
        renderer.compute(dropInkK);
      }
      if (pendingStir) {
        const s = pendingStir;
        uStirPos.value.set(s.x, s.y);
        uStirForce.value.set(s.fx, s.fy);
        uStirRadius.value = s.radius;
        renderer.compute(stirK);
        pendingStir = null;
      }

      renderer.compute(divK);
      renderer.compute(prsDecayK);
      for (let k = 0; k < pressureIterations; k += 2) {
        renderer.compute(jacobiAB);
        renderer.compute(jacobiBA);
      }
      renderer.compute(gradK);
      renderer.compute(advVelK);
      renderer.compute(copyVelK);
      renderer.compute(advDyeK);
      renderer.compute(copyDyeK);
    },

    clear(renderer) {
      renderer.compute(clearVelK);
      renderer.compute(clearDyeK);
    },

    dispose() {
      dyeTexture.dispose();
    },
  };
}
