// 흘러오는 선 지형 — 가로선 140줄을 한 번에 그리고, 높이와 흐름은 모두 정점 셰이더(TSL)에서 계산합니다.
//
// 각 줄은 깊이 방향 위치 z0 를 가지며, z = (z0 + 흐른 거리) mod 깊이 로 카메라 쪽으로 다가오다가
// 가장 가까이 오면 맨 뒤(안개 속)로 돌아갑니다. 높이는 "지형에 고정된 좌표"(z - 흐른 거리)로 구해서
// 줄이 움직여도 지형이 통째로 다가오는 것처럼 보입니다.
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, float, vec3, positionLocal, mod, abs, smoothstep, mix, varying, length,
  mx_fractal_noise_float, cameraPosition, max,
} from 'three/tsl';

export const DEPTH = 160; // 지형 깊이(앞 → 뒤)
const NEAR = 6; // 가장 가까운 줄의 z
const ROWS = 140;
const HALF_WIDTH = 140;
const SEGMENTS = 360;

export function createTerrain() {
  // ---- 지오메트리: 줄마다 짧은 선분 SEGMENTS개 ------------------------------
  const positions = new Float32Array(ROWS * SEGMENTS * 2 * 3);
  let k = 0;
  for (let r = 0; r < ROWS; r++) {
    const z0 = (r / ROWS) * DEPTH;
    for (let s = 0; s < SEGMENTS; s++) {
      const x0 = -HALF_WIDTH + (s / SEGMENTS) * HALF_WIDTH * 2;
      const x1 = -HALF_WIDTH + ((s + 1) / SEGMENTS) * HALF_WIDTH * 2;
      positions.set([x0, 0, z0, x1, 0, z0], k);
      k += 6;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  // ---- 조절 값 -------------------------------------------------------------
  const uOffset = uniform(0); // 흐른 거리
  const uHeight = uniform(1); // 지형 높이 배율
  const uLine = uniform(new THREE.Color('#c8ccd6')); // 선 색
  const uFog = uniform(new THREE.Color('#9aa3b5')); // 안개 = 지평선 색
  const uLineAlpha = uniform(0.75);

  const material = new THREE.LineBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
  });

  const vDist = varying(float(0), 'vHorizonDist');
  const vHeight = varying(float(0), 'vHorizonHeight');

  material.positionNode = Fn(() => {
    const x = positionLocal.x;
    const z = mod(positionLocal.z.add(uOffset), DEPTH).sub(DEPTH).add(NEAR);
    const zt = z.sub(uOffset); // 지형에 고정된 좌표

    // 가운데는 낮고 완만하게, 양옆으로 갈수록 높은 언덕
    const side = smoothstep(4, 60, abs(x)).mul(0.75).add(0.25);
    const n = mx_fractal_noise_float(vec3(x.mul(0.028), zt.mul(0.028), 0.0), 4, 2.0, 0.5);
    const swell = mx_fractal_noise_float(vec3(x.mul(0.006), zt.mul(0.006), 3.0), 2, 2.0, 0.5);
    const h = n.mul(7).add(swell.mul(9)).mul(side).mul(uHeight);
    const y = max(h, float(-1.5)); // 너무 깊은 골은 살짝 메워 수면처럼 평평하게

    const p = vec3(x, y, z);
    vDist.assign(length(p.sub(cameraPosition)));
    vHeight.assign(y);
    return p;
  })();

  // 멀수록 지평선 색에 녹아 사라지고, 너무 가까운 줄은 옅게
  const fog = smoothstep(18, DEPTH * 0.92, vDist);
  const nearFade = smoothstep(3, 14, vDist);
  const lift = smoothstep(-1, 10, vHeight).mul(0.25); // 높은 곳은 조금 더 밝게
  material.colorNode = mix(uLine.mul(lift.add(0.85)), uFog, fog);
  material.opacityNode = uLineAlpha.mul(float(1).sub(fog.mul(0.85))).mul(nearFade);

  const lines = new THREE.LineSegments(geometry, material);
  lines.frustumCulled = false;

  return { lines, uOffset, uHeight, uLine, uFog, uLineAlpha };
}
