// 옅게 반사되는 바닥 — 기둥과 빛줄기가 흐릿하게 비치고, 멀어질수록 어둠에 녹아 사라집니다.
import * as THREE from 'three/webgpu';
import {
  uniform, reflector, positionWorld, length, smoothstep, mix, color, float, vec2, mx_noise_float, vec3, lights,
} from 'three/tsl';

export function createFloor() {
  const uReflect = uniform(0.22); // 반사 세기

  const reflection = reflector({ resolutionScale: 0.5 });
  reflection.target.rotateX(-Math.PI / 2);
  // 바닥 미세 요철로 반사를 살짝 흐트러뜨려 거울이 아닌 광택 바닥처럼
  const wobble = mx_noise_float(vec3(positionWorld.x.mul(2.5), positionWorld.z.mul(2.5), 0)).mul(0.006);
  reflection.uvNode = reflection.uvNode.add(vec2(wobble, wobble));

  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.38, metalness: 0.0 });
  const dist = length(positionWorld.xz);
  const fade = smoothstep(4, 22, dist); // 0 = 기둥 근처, 1 = 먼 곳
  const base = color('#0b0b0d');
  material.colorNode = mix(base.add(reflection.rgb.mul(uReflect)), color('#000000'), fade);
  material.roughnessNode = mix(float(0.38), float(1), fade);

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;

  return {
    mesh,
    reflectionTarget: reflection.target,
    uReflect,
    /** 바닥에 닿는 빛을 고름 — 그림자를 못 만드는 면 조명은 빼서 기둥 뒤 빛이 바닥을 뚫고 비치지 않게 */
    useLights(list) {
      material.lightsNode = lights(list);
    },
  };
}
