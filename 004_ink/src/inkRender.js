// 수묵 표현: 미색 종이 위에 먹 농도를 검정 ↔ 회색 농담으로 그립니다.
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, uv, vec2, vec3, float, texture, mix, exp, clamp, length, smoothstep,
  mx_noise_float, hash, screenCoordinate,
} from 'three/tsl';

export function createInkScreen(dyeTexture, { flipY = false } = {}) {
  const uInk = uniform(1.0); // 먹 진하기
  const uAspect = uniform(1);
  const uTexel = uniform(new THREE.Vector2(1 / dyeTexture.image.width, 1 / dyeTexture.image.height));

  // 종이 · 먹 색 — 실행 중에 바꿀 수 있는 유니폼
  const paperColor = uniform(new THREE.Color('#f2eee6'));
  const inkColor = uniform(new THREE.Color('#0c0c0d'));

  const material = new THREE.MeshBasicNodeMaterial();
  material.colorNode = Fn(() => {
    const st = flipY ? vec2(uv().x, float(1).sub(uv().y)) : uv();
    const sample = (o) => texture(dyeTexture, st.add(o)).r;

    const d = sample(vec2(0, 0));
    // 테두리 진하게: 농도의 기울기가 큰 곳(번진 가장자리)이 조금 더 짙어짐
    const gx = sample(vec2(uTexel.x.mul(1.5), 0)).sub(sample(vec2(uTexel.x.mul(-1.5), 0)));
    const gy = sample(vec2(0, uTexel.y.mul(1.5))).sub(sample(vec2(0, uTexel.y.mul(-1.5))));
    const edge = clamp(length(vec2(gx, gy)).mul(1.2), 0, 1);

    // 종이 결: 가로로 긴 섬유 + 아주 고운 입자
    const p = st.mul(vec2(uAspect, 1));
    const fiber = mx_noise_float(vec3(p.x.mul(6), p.y.mul(38), 0)).mul(0.5)
      .add(mx_noise_float(vec3(p.mul(140), 1)).mul(0.5));
    const paper = paperColor.mul(fiber.mul(0.025).add(0.99));

    // 먹이 종이에 스민 정도 (먹 입자가 고르지 않게 앉는 느낌)
    const granule = mx_noise_float(vec3(p.mul(320), 2)).mul(0.18).add(1);
    const density = d.mul(uInk).mul(granule);
    const cover = float(1).sub(exp(density.mul(-1.4)));
    const rim = edge.mul(cover).mul(float(1).sub(cover)).mul(1.6);

    const col = mix(paper, inkColor, clamp(cover.add(rim), 0, 0.97));

    // 가장자리 살짝 어둡게 + 필름 같은 고운 그레인
    const vignette = smoothstep(1.15, 0.45, length(uv().sub(0.5).mul(vec2(1.2, 1))));
    const grain = hash(screenCoordinate.x.add(screenCoordinate.y.mul(4099))).sub(0.5).mul(0.025);
    return col.mul(mix(float(0.9), float(1), vignette)).add(grain);
  })();

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;

  return {
    mesh,
    uInk,
    uAspect,
    /** 종이 색과 먹 색을 바꿈 (CSS 색 문자열) */
    setColors(paper, ink) {
      paperColor.value.set(paper);
      inkColor.value.set(ink);
    },
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
