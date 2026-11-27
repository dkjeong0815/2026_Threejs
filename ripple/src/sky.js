// 밤하늘과 달 — 방향(dir)을 받아 색을 돌려주는 함수. 하늘 돔과 수면 반사가 같은 함수를 씁니다.
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, vec3, float, normalize, dot, max, pow, smoothstep, mix, abs, positionWorld, cameraPosition,
} from 'three/tsl';

const MOON_ELEVATION = THREE.MathUtils.degToRad(13);
const MOON_AZIMUTH = THREE.MathUtils.degToRad(-6);

export const moonDir = uniform(
  new THREE.Vector3(
    Math.sin(MOON_AZIMUTH) * Math.cos(MOON_ELEVATION),
    Math.sin(MOON_ELEVATION),
    -Math.cos(MOON_AZIMUTH) * Math.cos(MOON_ELEVATION),
  ),
);
export const uMoonGlow = uniform(1); // 달빛 세기

const zenith = vec3(0.002, 0.003, 0.008);
const horizon = vec3(0.011, 0.015, 0.026);
const moonTint = vec3(1.0, 0.95, 0.86);

/** 밤하늘 색 (HDR — 달 원반은 1보다 밝아 블룸이 걸림) */
export const skyColor = Fn(([dirIn]) => {
  const dir = normalize(vec3(dirIn.x, abs(dirIn.y), dirIn.z)); // 수평선 아래 반사도 하늘로
  const base = mix(horizon, zenith, smoothstep(0.0, 0.45, dir.y));
  const c = max(dot(dir, moonDir), 0);
  const disc = smoothstep(0.99955, 0.99968, c).mul(9);
  const halo = pow(c, float(900)).mul(1.2).add(pow(c, float(60)).mul(0.12)).add(pow(c, float(8)).mul(0.012));
  return base.add(moonTint.mul(disc.add(halo)).mul(uMoonGlow));
});

/** 큰 구(안쪽 면)에 그리는 하늘 */
export function createSkyDome() {
  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false });
  material.colorNode = skyColor(normalize(positionWorld.sub(cameraPosition)));
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 24), material);
  mesh.renderOrder = -1;
  mesh.frustumCulled = false;
  return mesh;
}
