// TSL 파티클 머티리얼 — 위치 보간은 모두 GPU(버텍스 단계)에서 계산합니다.
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, uv, vec3, float, color, mix, clamp, select, pow, sin, length,
  smoothstep, instancedArray, instanceIndex, hash, varying, PI,
} from 'three/tsl';

// S 커브 (easeInOutCubic): 천천히 출발 → 가속 → 천천히 도착
export const sCurve = Fn(([t]) =>
  select(
    t.lessThan(0.5),
    t.mul(t).mul(t).mul(4.0),
    float(1.0).sub(pow(t.mul(-2.0).add(2.0), 3.0).div(2.0)),
  ),
);

/**
 * @param {Float32Array} homeArray    vec4 × count (텍스트 위치, w = yNorm)
 * @param {Float32Array} targetArray  vec4 × count (폭발 위치, w = 지연)
 */
export function createTextParticles(homeArray, targetArray, count) {
  const homes = instancedArray(homeArray, 'vec4');
  const targets = instancedArray(targetArray, 'vec4');

  const uPhase = uniform(0); // 현재 구간 진행도 0..1
  const uMode = uniform(0); // 0 = 폭발(텍스트 → 흩어짐), 1 = 복귀(흩어짐 → 텍스트)
  const uStagger = uniform(0.3); // 파티클별 출발 시간 차이 비율
  const uSize = uniform(0.05);

  const home = homes.element(instanceIndex);
  const target = targets.element(instanceIndex);

  // 파티클마다 조금씩 늦게 출발하되, 구간 끝(phase=1)에는 전부 도착
  const local = clamp(uPhase.sub(target.w.mul(uStagger)).div(float(1).sub(uStagger)), 0.0, 1.0);
  const e = sCurve(local);
  const amount = select(uMode.lessThan(0.5), e, float(1.0).sub(e)); // 0 = 텍스트, 1 = 폭발

  // 직선 대신 살짝 휘어서 이동(궤적에 곡선을 줌)
  const delta = target.xyz.sub(home.xyz);
  const curl = hash(instanceIndex).sub(0.5).mul(0.7);
  const arc = vec3(delta.y.negate(), delta.x, 0.0).mul(sin(amount.mul(PI)).mul(curl));

  const material = new THREE.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
  });
  material.positionNode = mix(home.xyz, target.xyz, amount).add(arc);
  material.scaleNode = uSize.mul(hash(instanceIndex.add(count)).mul(0.8).add(0.6));

  // 색: 태극 문양처럼 위쪽은 빨강, 아래쪽은 파랑. 폭발 중엔 약간 밝게.
  const vY = varying(home.w);
  const vAmount = varying(amount);
  const base = mix(color('#e0283a'), color('#1d5fd6'), smoothstep(0.35, 0.65, vY));
  material.colorNode = mix(base, color('#ffffff'), vAmount.mul(0.35));

  const disc = float(1.0).sub(smoothstep(0.0, 0.5, length(uv().sub(0.5))));
  material.opacityNode = pow(disc, 1.4);

  const sprite = new THREE.Sprite(material);
  sprite.count = count;
  sprite.frustumCulled = false;

  return {
    sprite,
    uPhase,
    uMode,
    setHomes(array) {
      homes.value.array.set(array);
      homes.value.needsUpdate = true;
    },
    setTargets(array) {
      targets.value.array.set(array);
      targets.value.needsUpdate = true;
    },
  };
}
