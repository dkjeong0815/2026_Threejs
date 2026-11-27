// 검은 수면 — 파동 텍스처의 기울기로 법선을 만들고, 반사 방향의 밤하늘(달)을 프레넬로 비춥니다.
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, vec2, vec3, float, texture, normalize, reflect, dot, max, pow, mix, smoothstep, length,
  positionWorld, cameraPosition, mx_noise_vec3, clamp, min,
} from 'three/tsl';
import { skyColor } from './sky.js';

/**
 * @param {THREE.StorageTexture} waveTexture r = 높이, g = ∂h/∂x, b = ∂h/∂z (격자 단위)
 * @param {number} span 시뮬레이션이 덮는 수면의 한 변 길이(월드 단위)
 */
export function createWater(waveTexture, span) {
  const uTime = uniform(0);
  const uSlope = uniform(3.2); // 파동 기울기 → 법선 기울기 배율
  const uChop = uniform(1); // 늘 있는 잔물결 세기

  const deep = vec3(0.002, 0.003, 0.006);

  const material = new THREE.MeshBasicNodeMaterial();
  material.colorNode = Fn(() => {
    const p = positionWorld;
    const simUV = p.xz.div(span).add(0.5);
    const inside = smoothstep(0.0, 0.03, min(min(simUV.x, simUV.y), min(float(1).sub(simUV.x), float(1).sub(simUV.y))));
    const w = texture(waveTexture, clamp(simUV, 0.0, 1.0));

    const dist = length(p.xz.sub(cameraPosition.xz));
    const near = float(1).div(dist.mul(0.04).add(1)); // 멀수록 잔물결을 줄여 반짝임(앨리어싱)을 막음

    // 잔물결: 서로 다른 크기·방향으로 흐르는 노이즈 두 겹 → 달빛 길이 잘게 부서짐
    const n1 = mx_noise_vec3(vec3(p.x.mul(0.55), p.z.mul(1.1), uTime.mul(0.22))).xz;
    const n2 = mx_noise_vec3(vec3(p.x.mul(2.1).add(uTime.mul(0.3)), p.z.mul(3.4), uTime.mul(0.5))).xz;
    const chop = n1.mul(0.05).add(n2.mul(0.018)).mul(uChop).mul(near.mul(0.7).add(0.3));

    const slope = vec2(w.g, w.b).mul(uSlope).mul(inside).add(chop);
    const N = normalize(vec3(slope.x.negate(), 1, slope.y.negate()));

    const V = normalize(p.sub(cameraPosition));
    const R = reflect(V, N);
    const fresnel = float(0.02).add(pow(float(1).sub(max(dot(N, V.negate()), 0)), 5).mul(0.98));

    const col = mix(deep, skyColor(R), fresnel).toVar();
    // 수평선 쪽은 하늘 색으로 녹아들게
    const haze = skyColor(normalize(vec3(V.x, 0.0, V.z)));
    col.assign(mix(col, haze, smoothstep(40.0, 320.0, dist)));
    return col;
  })();

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.frustumCulled = false;

  return { mesh, uTime, uSlope, uChop };
}
