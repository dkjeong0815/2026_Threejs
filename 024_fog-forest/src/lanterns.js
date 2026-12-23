// 등불 — 클릭한 곳에 떠오르는 작은 빛. 안개에 번지는 넓은 빛무리를 함께 그려 앞의 나무가 실루엣으로 드러납니다.
import * as THREE from 'three/webgpu';
import { Fn, uv, vec3, vec4, uniform, exp, length } from 'three/tsl';

const MAX = 8;
const LIFE = 26; // 켜져 있는 시간(초)

export function createLanterns() {
  const group = new THREE.Group();
  const pool = Array.from({ length: MAX }, () => {
    const power = uniform(0);
    const material = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    material.colorNode = Fn(() => {
      const d = length(uv().sub(0.5)).mul(2);
      const haze = exp(d.mul(d).mul(-7)).mul(0.34).add(exp(d.mul(-9)).mul(0.6));
      const core = exp(d.mul(d).mul(-9000)).mul(9);
      const edge = d.oneMinus().clamp(0, 1);
      return vec4(vec3(1.0, 0.66, 0.34).mul(haze).add(vec3(1.0, 0.85, 0.6).mul(core)).mul(edge).mul(power), 1);
    })();
    const sprite = new THREE.Sprite(material);
    sprite.scale.setScalar(11);
    sprite.visible = false;
    group.add(sprite);
    return { sprite, power, age: 0, y: 0, seed: Math.random() * 10 };
  });

  return {
    group,
    add(position) {
      const l = pool.find((p) => !p.sprite.visible) ?? pool.reduce((a, b) => (a.age > b.age ? a : b));
      l.sprite.position.copy(position);
      l.sprite.visible = true;
      l.y = position.y;
      l.age = 0;
    },
    update(dt, walked) {
      for (const l of pool) {
        if (!l.sprite.visible) continue;
        l.age += dt;
        l.sprite.position.z += walked;
        l.sprite.position.y = l.y + Math.sin(l.age * 0.8 + l.seed) * 0.08 + l.age * 0.012;
        const z = -l.sprite.position.z;
        const flicker = 1 + Math.sin(l.age * 7 + l.seed) * 0.04 + Math.sin(l.age * 17) * 0.03;
        l.power.value = THREE.MathUtils.smoothstep(l.age, 0, 1.4) * (1 - THREE.MathUtils.smoothstep(l.age, LIFE - 5, LIFE)) * THREE.MathUtils.smoothstep(z, -1, 4) * flicker;
        if (l.age > LIFE || z < -1) l.sprite.visible = false;
      }
    },
  };
}
