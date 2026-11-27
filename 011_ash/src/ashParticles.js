// 재 · 불티 입자 — 불씨 선(연소 경계)에서 태어나 위로 떠오르며 식어 갑니다. 모두 GPU 컴퓨트.
//
// 죽은 입자는 매 프레임 일정 확률로 종이 위 아무 점을 골라, 그곳이 불씨 선 위면 다시 태어납니다.
// 그래서 불씨 선이 길수록(많이 타고 있을수록) 재가 많이 날립니다.
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, float, vec2, vec3, vec4, instancedArray, instanceIndex, hash, If, abs, exp, mix, pow,
  smoothstep, length, uv, select, varying, mx_noise_vec3, clamp,
} from 'three/tsl';

// curl noise: 발산 없는 소용돌이 흐름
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

export function createAsh(burn, aspect, count = 40000) {
  const pos = instancedArray(count, 'vec4'); // xyz, 남은 수명
  const vel = instancedArray(count, 'vec4'); // xyz, 처음 수명

  const uDt = uniform(0);
  const uTime = uniform(0);
  const uSeed = uniform(0);
  const uSpawn = uniform(0.06); // 죽은 입자가 이번 프레임에 태어나려 시도할 확률
  const uWind = uniform(new THREE.Vector2(0.04, 0));
  const uAlive = uniform(0); // 종이가 보이는 동안만 1

  const fi = float(instanceIndex);
  const seedA = hash(instanceIndex);
  const seedB = hash(instanceIndex.add(count));
  const seedC = hash(instanceIndex.add(count * 2));
  const isEmber = seedA.lessThan(0.3); // 30%는 빛나는 불티, 나머지는 회색 재 조각

  const update = Fn(() => {
    const p = pos.element(instanceIndex);
    const v = vel.element(instanceIndex);

    If(p.w.greaterThan(0), () => {
      const age = float(1).sub(p.w.div(v.w)); // 0 → 1
      const flow = curlNoise(p.xyz.mul(2.2).add(vec3(0, uTime.mul(-0.15), seedB))).mul(vec3(1, 1, 0.3));
      // 뜨거울 때 빠르게 떠오르고, 식으면 공기에 실려 흩날림
      const lift = mix(float(0.55), float(0.08), smoothstep(0.0, 0.6, age));
      const acc = vec3(uWind.x, lift, 0).add(flow.mul(0.45));
      const nv = v.xyz.add(acc.mul(uDt)).mul(exp(uDt.mul(-1.4)));
      v.assign(vec4(nv, v.w));
      p.assign(vec4(p.xyz.add(nv.mul(uDt)), p.w.sub(uDt)));
    }).Else(() => {
      If(uAlive.greaterThan(0.5).and(hash(fi.add(uSeed)).lessThan(uSpawn)), () => {
        const st = vec2(hash(fi.mul(3).add(uSeed).add(1)), hash(fi.mul(7).add(uSeed).add(2)));
        const f = burn.field(st);
        If(abs(f).lessThan(0.01), () => {
          const life = select(isEmber, seedC.mul(2.0).add(1.2), seedC.mul(4.0).add(2.5));
          const world = vec3(st.x.sub(0.5).mul(aspect), st.y.sub(0.5), 0.01);
          const kick = vec3(seedB.sub(0.5).mul(0.12), seedC.mul(0.12).add(0.04), seedA.sub(0.5).mul(0.08));
          p.assign(vec4(world, life));
          v.assign(vec4(kick, life));
        });
      });
    });
  })().compute(count);

  // ---- 그리기 -------------------------------------------------------------
  const material = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
  const P = pos.element(instanceIndex);
  const V = vel.element(instanceIndex);
  material.positionNode = P.xyz;
  const life = varying(clamp(P.w.div(V.w), 0, 1)); // 1 → 0
  const ember = varying(select(isEmber, float(1), float(0)));

  const size = select(isEmber, seedB.mul(0.004).add(0.003), seedB.mul(0.009).add(0.004));
  material.scaleNode = select(P.w.greaterThan(0), size.mul(smoothstep(0.0, 0.15, P.w.div(V.w)).mul(0.6).add(0.4)), float(0));

  material.colorNode = Fn(() => {
    const hot = vec3(3.6, 1.1, 0.18).mul(pow(life, 1.5));
    const greyAsh = vec3(0.32, 0.3, 0.29).mul(seedC.mul(0.6).add(0.5));
    const ashCol = mix(greyAsh, vec3(2.4, 0.7, 0.12), smoothstep(0.82, 1.0, life)); // 처음 잠깐만 달아 있음
    return mix(ashCol, hot, ember);
  })();
  const disc = smoothstep(0.5, 0.15, length(uv().sub(0.5)));
  material.opacityNode = disc.mul(smoothstep(0.0, 0.25, life)).mul(0.9);

  const sprite = new THREE.Sprite(material);
  sprite.count = count;
  sprite.frustumCulled = false;

  return {
    sprite,
    update,
    uDt, uTime, uSeed, uSpawn, uAlive, uWind,
    buffer: pos,
  };
}
