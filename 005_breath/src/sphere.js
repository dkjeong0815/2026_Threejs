// 숨 쉬는 구체 — 모든 변형을 정점 셰이더(TSL)에서 계산합니다.
//
// 반지름 = 기본 1 + 숨(부풀기) + 느린 노이즈 물결 + 마우스 쪽 당김 + 깊은 숨의 잔물결
// 변형된 표면의 법선은 이웃 두 점을 같은 식으로 변형해 다시 구합니다(매끈한 음영).
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, float, vec3, normalize, cross, abs, select, max, pow, dot, sin, exp,
  positionLocal, varying, transformNormalToView, normalView, positionViewDirection,
  mx_noise_float, clamp, mix, uv,
} from 'three/tsl';

export function createBreathingSphere() {
  const uTime = uniform(0);
  const uBreath = uniform(0); // 0 = 날숨 끝, 1 = 들숨 끝
  const uDeep = uniform(0); // 클릭했을 때 깊은 숨의 세기(0..1)
  const uDeepTime = uniform(100); // 깊은 숨이 시작된 뒤 지난 시간(초)
  const uDeepDir = uniform(new THREE.Vector3(0, 0, 1)); // 깊은 숨 잔물결의 중심 방향
  const uRipple = uniform(1); // 일렁임 정도 (패널)
  const uMouseDir = uniform(new THREE.Vector3(0, 0, 1));
  const uMouse = uniform(0); // 마우스 당김 세기(0..1)

  // 단위 방향 d 에서의 반지름
  const radiusAt = Fn(([d]) => {
    const t = uTime;
    const breath = uBreath.mul(0.07).add(uDeep.mul(0.11));
    const slow = mx_noise_float(d.mul(1.4).add(vec3(0, t.mul(0.07), t.mul(0.11))));
    const fine = mx_noise_float(d.mul(3.6).add(vec3(t.mul(0.16), 0, t.mul(-0.12))));
    const wave = slow.mul(uBreath.mul(0.022).add(0.012)).add(fine.mul(0.004)).mul(uRipple);

    const pull = pow(max(dot(d, uMouseDir), 0), 6).mul(uMouse).mul(0.24);

    // 깊은 숨: 클릭한 쪽에서 퍼져 나가는 잔물결 (점점 약해짐)
    const along = float(1).sub(dot(d, uDeepDir)); // 0(중심) … 2(반대편)
    const ripple = sin(along.mul(14).sub(uDeepTime.mul(5)))
      .mul(exp(uDeepTime.mul(-0.9)))
      .mul(exp(along.mul(-1.2)))
      .mul(0.022);

    return float(1).add(breath).add(wave).add(pull).add(ripple);
  });

  const vNormal = varying(vec3(0, 0, 1), 'vBreathNormal');

  // 질감: 하나의 물리 재질에 값들을 유니폼으로 연결해, 셰이더를 다시 만들지 않고 부드럽게 바꿉니다.
  const look = {
    color: uniform(new THREE.Color(LOOKS.porcelain.color)),
    roughness: uniform(LOOKS.porcelain.roughness),
    metalness: uniform(LOOKS.porcelain.metalness),
    transmission: uniform(LOOKS.porcelain.transmission),
    thickness: uniform(LOOKS.porcelain.thickness),
    ior: uniform(LOOKS.porcelain.ior),
    sheen: uniform(new THREE.Color(LOOKS.porcelain.sheen)),
    rim: uniform(LOOKS.porcelain.rim),
    breathGloss: uniform(LOOKS.porcelain.breathGloss), // 들숨에 표면이 매끄러워지는 정도
  };

  const material = new THREE.MeshPhysicalNodeMaterial();
  material.colorNode = look.color;
  material.metalnessNode = look.metalness;
  material.roughnessNode = clamp(look.roughness.sub(uBreath.mul(look.breathGloss)), 0.02, 1);
  material.transmissionNode = look.transmission;
  material.thicknessNode = look.thickness;
  material.iorNode = look.ior.add(uBreath.mul(look.transmission).mul(0.08)); // 유리: 들숨에 굴절이 조금 커짐
  material.sheenNode = look.sheen;
  material.sheenRoughnessNode = float(0.45);

  material.positionNode = Fn(() => {
    const d = normalize(positionLocal);
    const p = d.mul(radiusAt(d));

    // 이웃 두 점으로 법선 다시 구하기 (극 근처에서는 다른 기준축 사용)
    const up = select(abs(d.y).greaterThan(0.99), vec3(1, 0, 0), vec3(0, 1, 0));
    const tangent = normalize(cross(d, up));
    const bitangent = normalize(cross(d, tangent));
    const e = float(0.01);
    const d1 = normalize(d.add(tangent.mul(e)));
    const d2 = normalize(d.add(bitangent.mul(e)));
    const p1 = d1.mul(radiusAt(d1));
    const p2 = d2.mul(radiusAt(d2));
    vNormal.assign(normalize(cross(p1.sub(p), p2.sub(p))));

    return p;
  })();
  material.normalNode = transformNormalToView(vNormal);

  // 가장자리 림 라이트 + 숨에 따라 은은히 오르내리는 빛
  const fresnel = pow(float(1).sub(clamp(dot(normalView, positionViewDirection), 0, 1)), 3);
  material.emissiveNode = vec3(
    fresnel.mul(mix(float(0.22), float(0.55), uBreath)).add(uDeep.mul(fresnel).mul(0.4)).mul(look.rim),
  );

  const geometry = new THREE.SphereGeometry(1, 320, 320);
  const mesh = new THREE.Mesh(geometry, material);

  // ---- 질감 전환 (0.6초 동안 이전 값 → 새 값) ------------------------------
  const from = { ...LOOKS.porcelain };
  let to = LOOKS.porcelain;
  let t = 1;
  const tmpA = new THREE.Color();
  const tmpB = new THREE.Color();
  const lerp = (a, b, k) => a + (b - a) * k;
  const snapshot = () => ({
    color: `#${look.color.value.getHexString()}`,
    sheen: `#${look.sheen.value.getHexString()}`,
    roughness: look.roughness.value,
    metalness: look.metalness.value,
    transmission: look.transmission.value,
    thickness: look.thickness.value,
    ior: look.ior.value,
    rim: look.rim.value,
    breathGloss: look.breathGloss.value,
    envIntensity: material.envMapIntensity,
  });
  material.envMapIntensity = LOOKS.porcelain.envIntensity;

  return {
    mesh,
    uTime, uBreath, uDeep, uDeepTime, uDeepDir, uRipple, uMouseDir, uMouse,

    setLook(name) {
      if (!LOOKS[name]) return;
      Object.assign(from, snapshot());
      to = LOOKS[name];
      t = 0;
    },

    update(dt) {
      if (t >= 1) return;
      t = Math.min(1, t + dt / 0.6);
      const k = t * t * (3 - 2 * t);
      look.color.value.copy(tmpA.set(from.color)).lerp(tmpB.set(to.color), k);
      look.sheen.value.copy(tmpA.set(from.sheen)).lerp(tmpB.set(to.sheen), k);
      for (const key of ['roughness', 'metalness', 'transmission', 'thickness', 'ior', 'rim', 'breathGloss']) {
        look[key].value = lerp(from[key], to[key], k);
      }
      material.envMapIntensity = lerp(from.envIntensity, to.envIntensity, k);
    },
  };
}

/** 질감 프리셋 */
export const LOOKS = {
  porcelain: {
    label: '도자기', color: '#d6d3cd', roughness: 0.42, metalness: 0, transmission: 0, thickness: 0,
    ior: 1.5, sheen: '#000000', rim: 1, breathGloss: 0.04, envIntensity: 0.35,
  },
  glass: {
    label: '유리', color: '#ffffff', roughness: 0.04, metalness: 0, transmission: 1, thickness: 1.4,
    ior: 1.45, sheen: '#000000', rim: 0.55, breathGloss: 0.02, envIntensity: 1.1,
  },
  chrome: {
    label: '크롬', color: '#dcdce0', roughness: 0.05, metalness: 1, transmission: 0, thickness: 0,
    ior: 1.5, sheen: '#000000', rim: 0.12, breathGloss: 0.07, envIntensity: 1.8,
  },
  velvet: {
    label: '벨벳', color: '#121214', roughness: 0.95, metalness: 0, transmission: 0, thickness: 0,
    ior: 1.5, sheen: '#8d8d94', rim: 1.4, breathGloss: 0, envIntensity: 0.25,
  },
};

/** 구체 아래 바닥에 고이는 희미한 빛 (숨에 따라 밝기 변화) */
export function createFloorGlow() {
  const uGlow = uniform(0.5);
  const material = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  material.colorNode = Fn(() => {
    const r = uv().sub(0.5).length().mul(2);
    const falloff = pow(clamp(float(1).sub(r), 0, 1), 2.4);
    return vec3(falloff.mul(uGlow).mul(0.22));
  })();
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -1.45;
  return { mesh, uGlow };
}
