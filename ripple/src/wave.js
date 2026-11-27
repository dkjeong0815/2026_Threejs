// 수면 파동 시뮬레이션 — 높이장(height field)에 2차원 파동 방정식을 GPU 컴퓨트로 풉니다.
//
//   새 높이 = (이웃 네 칸 합) / 2 − 이전 높이        (파동 속도² = 0.5 칸/스텝)
//   그 뒤 감쇠를 곱하고, 가장자리 띠에서는 더 세게 감쇠해 파문이 벽에 튕겨 돌아오지 않게 합니다.
//
// 버퍼 두 개(A, B)를 번갈아 씁니다. 한 프레임에 두 스텝(A→B, B→A)을 돌면 늘 A가 "현재"가 됩니다.
// 마지막에 높이와 기울기를 스토리지 텍스처(r = 높이, g = ∂h/∂x, b = ∂h/∂z)에 기록해 수면 셰이더가 읽습니다.
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, float, int, vec2, vec4, uvec2, instancedArray, instanceIndex, clamp, exp, min,
  smoothstep, hash, dot, textureStore,
} from 'three/tsl';

export function createWave(size) {
  const N = size * size;
  const bufA = instancedArray(N, 'float');
  const bufB = instancedArray(N, 'float');

  const texture = new THREE.StorageTexture(size, size);
  texture.type = THREE.HalfFloatType;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;

  const uDamp = uniform(0.994); // 스텝당 남는 비율
  const uDropPos = uniform(new THREE.Vector2(-1000, -1000)); // 격자 좌표
  const uDropRadius = uniform(4);
  const uDropAmp = uniform(0);
  const uNoise = uniform(0); // 마이크: 수면 전체를 잘게 떨게 하는 세기
  const uSeed = uniform(0);

  const cell = () => {
    const i = int(instanceIndex);
    return { x: i.mod(size), y: i.div(size), i };
  };
  const fetch = (buf, x, y) => buf.element(clamp(y, int(0), int(size - 1)).mul(size).add(clamp(x, int(0), int(size - 1))));

  // 가장자리 흡수 띠: 바깥 8% 에서 감쇠를 크게
  const edgeDamp = (x, y) => {
    const u = vec2(float(x), float(y)).div(size - 1);
    const d = min(min(u.x, u.y), min(float(1).sub(u.x), float(1).sub(u.y)));
    return smoothstep(0.0, 0.08, d).mul(0.06).add(0.94);
  };

  const makeStep = (cur, prev) => Fn(() => {
    const { x, y, i } = cell();
    const sum = fetch(cur, x.sub(1), y).add(fetch(cur, x.add(1), y))
      .add(fetch(cur, x, y.sub(1))).add(fetch(cur, x, y.add(1)));
    const jitter = hash(float(instanceIndex).add(uSeed)).sub(0.5).mul(uNoise);
    const next = sum.mul(0.5).sub(prev.element(i)).add(jitter);
    prev.element(i).assign(next.mul(uDamp).mul(edgeDamp(x, y)));
  })().compute(N);

  const stepAB = makeStep(bufA, bufB); // B ← 새 높이 (B가 현재가 됨)
  const stepBA = makeStep(bufB, bufA); // A ← 새 높이

  // 물방울: 가우스 모양으로 수면을 눌러 줌 (현재·이전 모두 눌러 처음에 튀지 않게)
  const dropK = Fn(() => {
    const { x, y, i } = cell();
    const d = vec2(float(x), float(y)).sub(uDropPos);
    const g = exp(dot(d, d).div(uDropRadius.mul(uDropRadius)).negate());
    const amount = g.mul(uDropAmp);
    bufA.element(i).subAssign(amount);
    bufB.element(i).subAssign(amount.mul(0.6));
  })().compute(N);

  const writeK = Fn(() => {
    const { x, y, i } = cell();
    const h = bufA.element(i);
    const gx = fetch(bufA, x.add(1), y).sub(fetch(bufA, x.sub(1), y)).mul(0.5);
    const gz = fetch(bufA, x, y.add(1)).sub(fetch(bufA, x, y.sub(1))).mul(0.5);
    textureStore(texture, uvec2(x, y), vec4(h, gx, gz, 1)).toWriteOnly();
  })().compute(N);

  const clearK = Fn(() => {
    bufA.element(instanceIndex).assign(0);
    bufB.element(instanceIndex).assign(0);
  })().compute(N);

  const drops = [];

  return {
    size,
    texture,
    uDamp,
    buffer: bufA,
    /** 격자 좌표 (x, y)에 물방울. amp는 누르는 깊이(격자 높이 단위) */
    drop(x, y, radius = 4, amp = 1) {
      if (drops.length < 16) drops.push({ x, y, radius, amp });
    },
    setNoise(v) {
      uNoise.value = v;
    },
    step(renderer) {
      const d = drops.shift(); // 한 프레임에 한 방울씩 (유니폼을 공유하므로)
      if (d) {
        uDropPos.value.set(d.x, d.y);
        uDropRadius.value = d.radius;
        uDropAmp.value = d.amp;
        renderer.compute(dropK);
      }
      uSeed.value = Math.random() * 1e6;
      renderer.compute(stepAB);
      uSeed.value = Math.random() * 1e6;
      renderer.compute(stepBA);
      renderer.compute(writeK);
    },
    clear(renderer) {
      drops.length = 0;
      renderer.compute(clearK);
    },
  };
}

