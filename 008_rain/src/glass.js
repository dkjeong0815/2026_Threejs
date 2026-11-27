// 유리창 합성 — 도시 불빛 · 김 서림 · 빗방울 굴절을 한 화면으로 합칩니다.
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, uv, vec2, vec3, float, texture, mix, smoothstep, max, dot, normalize, pow, length,
  mx_noise_float, clamp,
} from 'three/tsl';

export function createGlass(bokeh, drops) {
  const uScreenAspect = uniform(1);
  const uTime = uniform(0);
  const uRefract = uniform(0.38); // 방울 렌즈가 끌어오는 거리 (화면 높이 비율)

  const material = new THREE.MeshBasicNodeMaterial();
  material.colorNode = Fn(() => {
    const st = uv();
    // 배경을 화면에 꽉 차게(cover) 맞춤
    const fit = vec2(
      clamp(uScreenAspect.div(bokeh.aspect), 0, 1),
      clamp(float(bokeh.aspect).div(uScreenAspect), 0, 1),
    );
    const bgUV = (p) => p.sub(0.5).mul(fit).add(0.5);

    // 도시 불빛이 아주 천천히 숨 쉬듯 깜빡임
    const flicker = mx_noise_float(vec3(st.mul(3), uTime.mul(0.15))).mul(0.08).add(1);
    const sharp = texture(bokeh.sharp, bgUV(st)).rgb.mul(flicker);
    const blurred = texture(bokeh.blur, bgUV(st)).rgb;

    // 김 서림: 뿌옇게 + 살짝 밝아짐(빛이 번짐)
    const fog = texture(drops.fogTexture, st).a;
    const fogCol = blurred.mul(0.78).add(vec3(0.028, 0.032, 0.04)).add(blurred.mul(blurred).mul(0.6));
    const glassCol = mix(sharp, fogCol, smoothstep(0.0, 1.0, fog));

    // 빗방울: 법선 방향 반대쪽 풍경을 끌어와 거꾸로 · 작게 비춤
    const d = texture(drops.dropTexture, st);
    const n = vec2(d.r.mul(2).sub(1), d.g.mul(2).sub(1).negate()); // 캔버스 y(아래) → 화면 y(위)
    const thick = d.b;
    const lens = n.mul(uRefract).mul(thick.mul(0.6).add(0.4)).mul(vec2(float(1).div(uScreenAspect), 1));
    const dropUV = st.sub(lens);
    const through = texture(bokeh.sharp, bgUV(dropUV)).rgb.mul(1.6).mul(flicker).add(vec3(0.012, 0.014, 0.02));
    // 가장자리 어둡게(빛이 굽어 나감) + 위쪽 작은 반사광
    const rim = smoothstep(0.0, 0.55, thick);
    const spec = pow(max(dot(normalize(vec3(n, 0.6)), normalize(vec3(-0.35, 0.6, 0.7))), 0), 24).mul(0.22);
    const dropCol = through.mul(mix(float(0.55), float(1), rim)).add(spec);

    const col = mix(glassCol, dropCol, clamp(d.a, 0, 1));
    const vignette = smoothstep(1.15, 0.35, length(st.sub(0.5).mul(vec2(1.25, 1))));
    return col.mul(mix(float(0.55), float(1), vignette));
  })();

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  return { mesh, uScreenAspect, uTime, uRefract };
}
