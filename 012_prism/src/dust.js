// 공기 중 먼지 — 빛줄기 텍스처를 화면 좌표로 읽어, 빛줄기 안에 있는 먼지만 그 색으로 반짝입니다.
import * as THREE from 'three/webgpu';
import {
  uniform, vec3, instancedArray, instanceIndex, hash, texture, screenUV, uv, length, smoothstep,
  mx_noise_vec3, sin,
} from 'three/tsl';

export function createDust(lightTexture, count = 16000) {
  const base = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    base[i * 3] = (Math.random() - 0.5) * 22;
    base[i * 3 + 1] = (Math.random() - 0.5) * 12;
    base[i * 3 + 2] = (Math.random() - 0.5) * 2.4;
  }
  const bases = instancedArray(base, 'vec3');
  const uTime = uniform(0);
  const uAmount = uniform(1);

  const material = new THREE.SpriteNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const b = bases.element(instanceIndex);
  const seed = hash(instanceIndex);
  // 천천히 떠다님 (노이즈 흐름)
  const drift = mx_noise_vec3(b.mul(0.3).add(vec3(0, 0, uTime.mul(0.04)))).mul(0.6);
  material.positionNode = b.add(drift);
  material.scaleNode = seed.mul(0.026).add(0.012);

  const twinkle = sin(uTime.mul(seed.mul(3).add(1)).add(seed.mul(40))).mul(0.35).add(0.75);
  const lit = texture(lightTexture, screenUV).rgb;
  material.colorNode = lit.mul(2.6).mul(twinkle).add(vec3(0.006));
  const disc = smoothstep(0.5, 0.1, length(uv().sub(0.5)));
  material.opacityNode = disc.mul(uAmount);

  const sprite = new THREE.Sprite(material);
  sprite.count = count;
  sprite.frustumCulled = false;
  return { sprite, uTime, uAmount };
}
