// 빛줄기: 가늘고 긴 면 조명(RectAreaLight)이 기둥 둘레를 천천히 돕니다.
// 면 조명은 그림자를 만들지 못하므로, 같은 자리에 약한 스포트라이트를 두어 부드러운 그림자만 만듭니다.
import * as THREE from 'three/webgpu';
import { RectAreaLightTexturesLib } from 'three/addons/lights/RectAreaLightTexturesLib.js';

THREE.RectAreaLightNode.setLTC(RectAreaLightTexturesLib.init());

const STRIP_W = 0.12;
const STRIP_H = 6.5;
const BASE_AREA = 90;

export function createLightStrip(target) {
  const group = new THREE.Group();
  const lightColor = new THREE.Color('#e6eeff'); // 차가운 흰색

  const area = new THREE.RectAreaLight(lightColor, BASE_AREA, STRIP_W, STRIP_H);
  // 그룹은 lookAt으로 +z가 기둥을 향하고, 면 조명은 -z로 빛을 내므로 뒤로 돌려 둠
  area.rotation.y = Math.PI;
  group.add(area);

  // 눈에 보이는 빛 막대 (1보다 밝게 → 블룸). 카메라 쪽을 지날 때는 옅어져 화면을 가리지 않음
  const barMaterial = new THREE.MeshBasicMaterial({
    color: lightColor.clone().multiplyScalar(4),
    transparent: true,
    depthWrite: false,
  });
  const bar = new THREE.Mesh(new THREE.BoxGeometry(STRIP_W, STRIP_H, 0.02), barMaterial);
  group.add(bar);

  const shadow = new THREE.SpotLight(lightColor, 14, 30, Math.PI / 4, 0.9, 1.2);
  shadow.castShadow = true;
  shadow.shadow.mapSize.set(1024, 1024);
  shadow.shadow.radius = 6;
  shadow.shadow.bias = -0.0004;
  shadow.target = target;
  group.add(shadow);

  return {
    group,
    area,
    shadow,
    /** 빛 세기 배율 */
    setIntensity(k) {
      area.intensity = BASE_AREA * k;
      shadow.intensity = 14 * k;
      barMaterial.color.copy(lightColor).multiplyScalar(4 * Math.max(0.35, k));
    },
    /** 기둥 둘레 각도 angle(라디안, 0 = 카메라 쪽)에 놓고 기둥을 바라보게 */
    place(angle, radius, height, lookAt) {
      group.position.set(Math.sin(angle) * radius, height, Math.cos(angle) * radius);
      group.lookAt(lookAt);
      // cos(angle) > 0 이면 카메라 쪽: 그쪽으로 갈수록 막대를 옅게
      const front = THREE.MathUtils.smoothstep(Math.cos(angle), -0.1, 0.55);
      barMaterial.opacity = 1 - front;
      bar.visible = barMaterial.opacity > 0.01;
    },
  };
}
