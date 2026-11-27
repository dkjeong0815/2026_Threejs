// 실 그리기 — 점마다 두 정점을 진행 방향의 옆으로 벌려 아주 가는 띠를 만듭니다.
import * as THREE from 'three/webgpu';
import { Fn, uniform, attribute, float, vec3, smoothstep, abs, sin, mix, positionWorld, clamp } from 'three/tsl';

export function createRibbon(count) {
  const positions = new Float32Array(count * 2 * 3);
  const side = new Float32Array(count * 2 * 2); // 가로(-1, 1), 실 위의 위치(0..1)
  const index = new Uint32Array((count - 1) * 6);
  for (let i = 0; i < count; i++) {
    side.set([-1, i / (count - 1), 1, i / (count - 1)], i * 4);
  }
  for (let i = 0; i < count - 1; i++) {
    const v = i * 2;
    index.set([v, v + 1, v + 2, v + 2, v + 1, v + 3], i * 6);
  }
  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('side', new THREE.BufferAttribute(side, 2));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));

  const uTime = uniform(0);
  const uBright = uniform(1);

  const material = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  material.colorNode = Fn(() => {
    const s = attribute('side', 'vec2');
    // 단면: 가운데가 밝고 가장자리는 부드럽게
    const core = smoothstep(1.0, 0.0, abs(s.x));
    // 실을 따라 천천히 흐르는 은은한 광택 + 앞으로 나온 부분이 조금 더 밝게
    const sheen = sin(s.y.mul(140).sub(uTime.mul(1.3))).mul(0.12).add(0.95);
    const depth = clamp(positionWorld.z.mul(0.6).add(1), 0.6, 1.3);
    const col = mix(vec3(0.82, 0.84, 0.88), vec3(1.0, 0.99, 0.96), core);
    return col.mul(core.mul(core)).mul(sheen).mul(depth).mul(uBright).mul(float(1.15));
  })();

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;

  return {
    mesh,
    uTime,
    uBright,
    /** 실 점 좌표(pos)로 띠 정점 갱신. width는 월드 단위 */
    update(pos, width) {
      const h = width * 0.5;
      for (let i = 0; i < count; i++) {
        const a = Math.max(0, i - 1) * 3;
        const b = Math.min(count - 1, i + 1) * 3;
        let tx = pos[b] - pos[a];
        let ty = pos[b + 1] - pos[a + 1];
        const len = Math.hypot(tx, ty) || 1;
        tx /= len;
        ty /= len;
        const k = i * 3;
        const o = i * 6;
        positions[o] = pos[k] - ty * h;
        positions[o + 1] = pos[k + 1] + tx * h;
        positions[o + 2] = pos[k + 2];
        positions[o + 3] = pos[k] + ty * h;
        positions[o + 4] = pos[k + 1] - tx * h;
        positions[o + 5] = pos[k + 2];
      }
      posAttr.needsUpdate = true;
    },
  };
}
