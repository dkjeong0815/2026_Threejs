// 빛줄기 — 광선 선분들을 부드러운 띠(리본)로 그립니다. 가산 혼합이라 모든 파장이 겹치면 흰색이 됩니다.
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, attribute, vec3, float, exp, mx_noise_float, positionWorld, clamp,
} from 'three/tsl';

const MAX_QUADS = 512;

export function createBeams() {
  const positions = new Float32Array(MAX_QUADS * 4 * 3);
  const colors = new Float32Array(MAX_QUADS * 4 * 3);
  const aux = new Float32Array(MAX_QUADS * 4 * 2); // 가로(-1..1), 광원에서 떨어진 거리
  const index = new Uint32Array(MAX_QUADS * 6);
  for (let i = 0; i < MAX_QUADS; i++) {
    const v = i * 4;
    index.set([v, v + 1, v + 2, v + 2, v + 1, v + 3], i * 6);
  }
  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
  const colAttr = new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage);
  const auxAttr = new THREE.BufferAttribute(aux, 2).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('beamColor', colAttr);
  geometry.setAttribute('aux', auxAttr);
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.setDrawRange(0, 0);

  const uTime = uniform(0);
  const uGain = uniform(1.6);

  const material = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  material.colorNode = Fn(() => {
    const c = attribute('beamColor', 'vec3');
    const a = attribute('aux', 'vec2');
    const across = a.x;
    const profile = exp(across.mul(across).mul(-2.6)).add(exp(across.mul(across).mul(-22)).mul(0.6));
    // 공기 중 먼지 · 연기: 천천히 흐르는 노이즈로 빛줄기 밝기가 고르지 않게
    const p = positionWorld;
    const haze = mx_noise_float(vec3(p.x.mul(1.3).sub(uTime.mul(0.08)), p.y.mul(1.3), uTime.mul(0.1))).mul(0.4)
      .add(mx_noise_float(vec3(p.xy.mul(4.5), uTime.mul(0.2))).mul(0.15)).add(0.85);
    const fade = exp(a.y.mul(-0.03));
    return c.mul(profile).mul(clamp(haze, 0.3, 1.5)).mul(fade).mul(uGain);
  })();

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;

  let quads = 0;

  return {
    mesh,
    uTime,
    uGain,
    begin() {
      quads = 0;
    },
    /**
     * 선분 a → b 를 띠로 추가. 폭은 시작 w0 → 끝 w1 (파장별 광선이 퍼져도 틈이 생기지 않게 넓어짐)
     * @param {number[]} rgb 색 (밝기 포함)
     * @param {number} startDist 이 선분 시작점이 광원에서 떨어진 거리 (거리 감쇠용)
     */
    add(a, b, w0, rgb, startDist = 0, w1 = w0) {
      if (quads >= MAX_QUADS) return;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const h0 = w0 * 0.5;
      const h1 = w1 * 0.5;
      const v = quads * 4;
      const P = [
        [a[0] + nx * h0, a[1] + ny * h0, -1, startDist],
        [a[0] - nx * h0, a[1] - ny * h0, 1, startDist],
        [b[0] + nx * h1, b[1] + ny * h1, -1, startDist + len],
        [b[0] - nx * h1, b[1] - ny * h1, 1, startDist + len],
      ];
      P.forEach((q, k) => {
        positions.set([q[0], q[1], 0], (v + k) * 3);
        colors.set(rgb, (v + k) * 3);
        aux.set([q[2], q[3]], (v + k) * 2);
      });
      quads++;
    },
    end() {
      geometry.setDrawRange(0, quads * 6);
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      auxAttr.needsUpdate = true;
    },
  };
}
