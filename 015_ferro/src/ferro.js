// 자성유체 — 촘촘한 구의 정점을 밀어 올려 가시를 만듭니다.
// 가시 자리는 피보나치 구(고르게 흩어진 점)이고, 자석을 향한 쪽일수록 높고 뾰족하게 섭니다.
import * as THREE from 'three/webgpu';
import {
  Fn, Loop, uniform, vec3, float, int, normalize, cross, dot, sin, cos, sqrt, exp, max, mix, smoothstep, select, abs, positionLocal, varying,
  transformNormalToView, mx_noise_float,
} from 'three/tsl';

const GOLDEN = Math.PI * (3 - Math.sqrt(5));

export function createFerro() {
  const u = {
    time: uniform(0),
    magnet: uniform(new THREE.Vector3(0, 0, 1)), // 자석 방향
    power: uniform(1),
    burst: uniform(0), // 클릭: 온몸에서 솟구침
    count: uniform(150),
    ringDir: uniform(new THREE.Vector3(0, 0, 1)),
    ring: uniform(10), // 클릭한 곳에서 퍼지는 파문의 각도
  };

  /** 방향 d 에서의 반지름 */
  const radius = Fn(([d]) => {
    const n = u.count;
    const best = float(9).toVar(); // 가장 가까운 가시까지의 거리²
    const second = float(9).toVar();
    const seed = float(0).toVar();
    Loop(int(n), ({ i }) => {
      const k = float(i);
      const y = float(1).sub(k.add(0.5).mul(2).div(n));
      const r = sqrt(float(1).sub(y.mul(y)));
      const a = k.mul(GOLDEN).add(u.time.mul(0.05));
      const q = d.sub(vec3(cos(a).mul(r), y, sin(a).mul(r)));
      const l = dot(q, q);
      const closer = l.lessThan(best);
      second.assign(select(closer, best, second.min(l)));
      seed.assign(select(closer, k, seed));
      best.assign(select(closer, l, best));
    });
    const spacing = sqrt(float(12.57).div(n)); // 가시 사이 평균 간격
    const near = sqrt(best).div(spacing); // 0 = 가시 끝, 약 0.55 = 골짜기
    const facing = dot(d, u.magnet);
    const pull = smoothstep(-0.25, 1.0, facing).pow(1.6).mul(u.power);
    const wave = exp(dot(d, u.ringDir).clamp(-1, 1).acos().sub(u.ring).mul(3.2).pow(2).negate()).mul(0.55);
    const restless = mx_noise_float(vec3(seed.mul(7.13), u.time.mul(0.9), 0)).mul(0.22).add(1);
    const amp = pull.mul(0.36).add(u.burst.mul(0.34)).add(wave.mul(u.burst.mul(0.6).add(0.12))).mul(restless).add(0.012);
    // 뾰족한 끝과 오목한 옆면. 골짜기에서는 기울기가 0이 되어 매끈하게 이어짐
    const cone = exp(near.mul(-3.6)).mul(smoothstep(0.75, 0.0, near));
    const swell = mx_noise_float(d.mul(1.3).add(vec3(0, u.time.mul(0.25), 0))).mul(0.05);
    const stretch = smoothstep(-0.2, 1, facing).mul(u.power).mul(0.12); // 몸통도 자석 쪽으로 늘어남
    const width = mix(float(1), float(1.35), smoothstep(80, 200, n)); // 가시가 많을수록 짧게
    return float(1).add(swell).add(stretch).add(cone.mul(amp).mul(float(1.9).div(width)));
  });

  const d0 = normalize(positionLocal).toVar();
  const helper = select(abs(d0.y).greaterThan(0.95), vec3(1, 0, 0), vec3(0, 1, 0));
  const t1 = normalize(cross(helper, d0));
  const t2 = cross(d0, t1);
  const e = 0.012;
  const at = (d) => d.mul(radius(d));
  const p0 = at(d0).toVar();
  const p1 = at(normalize(d0.add(t1.mul(e))));
  const p2 = at(normalize(d0.add(t2.mul(e))));

  const material = new THREE.MeshPhysicalNodeMaterial({ color: '#050506', metalness: 0.35, roughness: 0.13, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.25 });
  material.positionNode = p0;
  const n = varying(transformNormalToView(normalize(cross(p1.sub(p0), p2.sub(p0)))));
  material.normalNode = normalize(n);
  material.clearcoatNormalNode = normalize(n);

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 420, 260), material);
  mesh.frustumCulled = false;
  return { mesh, u };
}
