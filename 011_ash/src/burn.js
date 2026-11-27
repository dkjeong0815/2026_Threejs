// 연소 경계 — 종이 위 불씨 지점들에서 불길이 번져 나간 정도를 하나의 거리장으로 나타냅니다.
//
//   f(q) = min_i( |q − 불씨_i| + 노이즈(q) − 반경_i )        반경_i = (지금 − 붙은 시각_i) × 속도
//   f < 0   : 다 탄 자리 (구멍)
//   f ≈ 0   : 주황 불씨 선
//   f 조금 + : 열에 그을린 갈색 띠
// 종이 좌표 q 는 높이 1, 너비 = 종이 가로세로비 입니다. 셰이더(종이)와 컴퓨트(재 입자)가 같은 함수를 씁니다.
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, uniformArray, float, vec2, vec3, Loop, If, length, min, mx_fractal_noise_float, mx_noise_float,
} from 'three/tsl';

export const MAX_SPARKS = 16;

export function createBurnField(aspect) {
  const sparkData = Array.from({ length: MAX_SPARKS }, () => new THREE.Vector4(0, 0, 0, 0)); // x, y, 붙은 시각, 사용 여부
  const uSparks = uniformArray(sparkData, 'vec4');
  const uTime = uniform(0);
  const uSpeed = uniform(0.055); // 초당 번지는 거리 (종이 높이 기준)
  const uSeed = uniform(Math.random() * 50);
  const uAspect = uniform(aspect);

  /** 종이 uv(0..1) → 연소 거리장 f */
  const field = Fn(([uvIn]) => {
    const q = uvIn.mul(vec2(uAspect, 1));
    // 불길이 고르지 않게: 큰 굴곡 + 잔 톱니
    const n = mx_fractal_noise_float(vec3(q.mul(2.6), uSeed), 4, 2.0, 0.5).mul(0.2)
      .add(mx_noise_float(vec3(q.mul(16), uSeed.add(3))).mul(0.025));
    const f = float(10).toVar();
    Loop(MAX_SPARKS, ({ i }) => {
      const s = uSparks.element(i);
      If(s.w.greaterThan(0.5), () => {
        const r = uTime.sub(s.z).mul(uSpeed).max(0);
        f.assign(min(f, length(q.sub(s.xy)).add(n).sub(r)));
      });
    });
    return f;
  });

  let count = 0;
  const sparks = []; // CPU 사본 (다 탔는지 판정용)

  return {
    field,
    uTime,
    uSpeed,
    uAspect,
    get count() { return count; },
    /** 종이 uv (u, v) 에 불씨 */
    ignite(u, v) {
      if (count >= MAX_SPARKS) return false;
      const s = { x: u * uAspect.value, y: v, t: uTime.value };
      sparkData[count].set(s.x, s.y, s.t, 1);
      sparks.push(s);
      count++;
      return true;
    },
    reset() {
      for (const v of sparkData) v.set(0, 0, 0, 0);
      sparks.length = 0;
      count = 0;
      uSeed.value = Math.random() * 50;
    },
    /**
     * 종이 전체가 탔는지 (노이즈를 빼고 계산하므로 노이즈 폭만큼 여유를 둠)
     */
    allBurnt(margin = 0.3) {
      if (!sparks.length) return false;
      const a = uAspect.value;
      for (let gy = 0; gy <= 12; gy++) {
        for (let gx = 0; gx <= 18; gx++) {
          const qx = (gx / 18) * a;
          const qy = gy / 12;
          let f = 10;
          for (const s of sparks) {
            const r = Math.max(0, (uTime.value - s.t) * uSpeed.value);
            f = Math.min(f, Math.hypot(qx - s.x, qy - s.y) - r);
          }
          if (f > -margin) return false;
        }
      }
      return true;
    },
    /** 아직 타지 않은 자리인지 (대략) */
    isUnburnt(u, v) {
      const qx = u * uAspect.value;
      let f = 10;
      for (const s of sparks) f = Math.min(f, Math.hypot(qx - s.x, v - s.y) - Math.max(0, (uTime.value - s.t) * uSpeed.value));
      return f > 0.02;
    },
  };
}
