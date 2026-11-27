// 먼지 입자장 — 위치·속도를 GPU 컴퓨트로 매 프레임 계산합니다.
//
// 각 입자는 문장 속 "제자리(home)"를 갖고, 두 개의 바람 전선(front)이 왼쪽 → 오른쪽으로 지나갑니다.
//   uScatter: 지나간 자리의 입자를 풀어 curl noise 흐름을 타고 흩어지게 함
//   uGather : 지나간 자리의 입자를 다시 붙잡아 제자리로 돌아오게 함
// 마우스 근처 입자는 언제든 바깥으로 밀려났다가 스프링으로 천천히 돌아옵니다.
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, float, vec3, instancedArray, instanceIndex, hash, clamp, smoothstep,
  length, normalize, mix, exp, uv, pow, varying, mx_noise_vec3,
} from 'three/tsl';

// curl noise: 벡터 노이즈 퍼텐셜의 회전(curl) → 발산이 없어 연기처럼 소용돌이치는 흐름
const curlNoise = Fn(([p]) => {
  const e = float(0.1);
  const dx = vec3(e, 0, 0);
  const dy = vec3(0, e, 0);
  const dz = vec3(0, 0, e);
  const px0 = mx_noise_vec3(p.sub(dx));
  const px1 = mx_noise_vec3(p.add(dx));
  const py0 = mx_noise_vec3(p.sub(dy));
  const py1 = mx_noise_vec3(p.add(dy));
  const pz0 = mx_noise_vec3(p.sub(dz));
  const pz1 = mx_noise_vec3(p.add(dz));
  const x = py1.z.sub(py0.z).sub(pz1.y.sub(pz0.y));
  const y = pz1.x.sub(pz0.x).sub(px1.z.sub(px0.z));
  const z = px1.y.sub(px0.y).sub(py1.x.sub(py0.x));
  return vec3(x, y, z).div(e.mul(2));
});

/**
 * @param {Float32Array} homeArray vec4 × count (x, y, z, xNorm)
 * @param {number} count
 */
export function createDustField(homeArray, count) {
  const homes = instancedArray(homeArray, 'vec4');
  const positions = instancedArray(count, 'vec3');
  const velocities = instancedArray(count, 'vec3');

  const uTime = uniform(0);
  const uDt = uniform(0);
  const uScatter = uniform(0); // 0 → 1.3: 흩어지는 바람 전선
  const uGather = uniform(0); // 0 → 1.3: 모이는 바람 전선
  const uMouse = uniform(new THREE.Vector3(999, 999, 0));
  const uMouseForce = uniform(0); // 마우스가 움직일 때만 1 근처
  const uMouseRadius = uniform(1.1);
  const uSize = uniform(0.022);

  // 입자별 고정 난수
  const seedA = hash(instanceIndex);
  const seedB = hash(instanceIndex.add(count));
  const seedC = hash(instanceIndex.add(count * 2));

  // 시작: 문장 주변의 옅은 안개에서 출발해 제자리로 모여듭니다.
  const init = Fn(() => {
    const h = homes.element(instanceIndex);
    const spread = vec3(seedA.sub(0.5).mul(14), seedB.sub(0.5).mul(8), seedC.sub(0.5).mul(4));
    positions.element(instanceIndex).assign(h.xyz.add(spread));
    velocities.element(instanceIndex).assign(vec3(0));
  })().compute(count);

  // 전선이 지나간 정도(0..1). 왼쪽부터, 입자마다 조금씩 엇갈리게.
  const passed = (front, h) => clamp(front.sub(h.w.mul(0.75)).sub(seedA.mul(0.25)).div(0.22), 0, 1);

  const update = Fn(() => {
    const h = homes.element(instanceIndex);
    const p = positions.element(instanceIndex);
    const v = velocities.element(instanceIndex);

    const free = passed(uScatter, h).mul(float(1).sub(passed(uGather, h))); // 1 = 자유롭게 흩날림
    // 깊이(z) 흐름은 약하게: 카메라 쪽으로 다가온 입자는 화면에서 커다랗게 번져 GPU를 크게 잡아먹습니다.
    const flow = curlNoise(p.mul(0.32).add(vec3(0, 0, uTime.mul(0.06)).add(seedB.mul(0.4)))).mul(vec3(1, 1, 0.25));

    const acc = vec3(0).toVar();
    // 흐름장: 흩어질 때는 크게, 문장 상태에서도 아주 약하게 숨 쉬듯
    acc.addAssign(flow.mul(free.mul(2.4).add(0.05)));
    // 바람: 오른쪽 위로 천천히 흘러감 (입자마다 세기가 다름)
    acc.addAssign(vec3(1.0, 0.28, 0.0).mul(free.mul(seedC.mul(0.9).add(0.35))));
    // 제자리 스프링: 멀수록 힘이 포화되어 급하게 끌려오지 않고 미끄러지듯 돌아옴
    const toHome = h.xyz.sub(p);
    const spring = toHome.mul(9.0).div(length(toHome).mul(0.45).add(1.0));
    acc.addAssign(spring.mul(float(1).sub(free)));

    // 마우스: 화면 평면 기준 반경 안의 입자를 바깥으로 밀어냄 + 흐름을 섞어 흩날리게
    const away = p.sub(uMouse);
    const d = length(away.xy);
    const m = smoothstep(uMouseRadius, uMouseRadius.mul(0.15), d).mul(uMouseForce);
    const push = normalize(vec3(away.xy, seedA.sub(0.5)).add(flow.mul(0.6)).add(vec3(0.0001, 0, 0)));
    acc.addAssign(push.mul(m.mul(26.0)));

    // 감쇠: 문장 상태는 단단하게, 흩날릴 때는 공기 저항만
    const damping = mix(float(6.0), float(0.9), free);
    v.assign(v.add(acc.mul(uDt)).mul(exp(damping.negate().mul(uDt))));
    const next = p.add(v.mul(uDt));
    // 문장 평면 앞뒤 ±3 안에만 머물게 (카메라는 z ≈ 18)
    p.assign(vec3(next.x, next.y, clamp(next.z, -3.0, 3.0)));
  })().compute(count);

  // ---- 그리기 -------------------------------------------------------------
  const material = new THREE.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const pos = positions.element(instanceIndex);
  material.positionNode = pos;
  material.scaleNode = uSize.mul(seedB.mul(0.9).add(0.55));

  // 제자리에서 멀어질수록 옅어지며 사라짐
  const home = homes.element(instanceIndex);
  const drift = varying(length(pos.sub(home.xyz)));
  const shade = varying(seedC.mul(0.55).add(0.45));
  material.colorNode = vec3(shade);

  const disc = float(1).sub(smoothstep(0.0, 0.5, length(uv().sub(0.5))));
  const fade = mix(float(1.0), float(0.08), smoothstep(0.3, 6.0, drift));
  material.opacityNode = pow(disc, 1.6).mul(fade).mul(0.6);

  const sprite = new THREE.Sprite(material);
  sprite.count = count;
  sprite.frustumCulled = false;

  return {
    sprite,
    init,
    update,
    uTime, uDt, uScatter, uGather, uMouse, uMouseForce, uSize,
    dispose() {
      material.dispose();
      sprite.geometry?.dispose();
    },
  };
}
