// 무아레 — 같은 선 무늬 두 겹을 겹칩니다. 선의 위치(위상) 차이가 천천히 변하는 곳에 큰 무늬가 떠오릅니다.
// 선의 가장자리는 "한 픽셀에 선이 얼마나 촘촘한지"로 다듬어, 화면 자체가 만드는 가짜 무늬를 막습니다.
import * as THREE from 'three/webgpu';
import { Fn, uniform, uv, vec2, vec3, float, sin, cos, atan, length, abs, fract, smoothstep, mix, max, select } from 'three/tsl';

export const KINDS = 4; // 동심원, 곧은 선, 부챗살, 물결

export function createPattern() {
  const u = {
    aspect: uniform(1),
    pixel: uniform(2 / 720), // 한 픽셀의 크기 (화면 세로 = 2)
    gap: uniform(1),
    from: uniform(0),
    to: uniform(0),
    blend: uniform(1),
    turn: uniform(0),
    shift: uniform(new THREE.Vector2()),
    scale: uniform(1.03),
  };

  /** 한 겹에서 점 p가 선에 덮인 정도 0..1 */
  const lines = Fn(([p, kind, gap]) => {
    const r = max(length(p), 1e-4);
    const spokes = float(3.4).div(gap).round();
    const slope = cos(p.x.mul(5)).mul(0.35);
    const phase = select(kind.lessThan(0.5), r.div(gap),
      select(kind.lessThan(1.5), p.y.div(gap),
        select(kind.lessThan(2.5), atan(p.y, p.x).div(Math.PI * 2).mul(spokes),
          p.y.add(sin(p.x.mul(5)).mul(0.07)).div(gap))));
    const rate = select(kind.lessThan(1.5), float(1).div(gap),
      select(kind.lessThan(2.5), spokes.div(r.mul(Math.PI * 2)), slope.mul(slope).add(1).sqrt().div(gap)));
    const soft = rate.mul(u.pixel).mul(0.8);
    const edge = abs(fract(phase).sub(0.5));
    const ink = float(1).sub(smoothstep(float(0.25).sub(soft), float(0.25).add(soft), edge));
    return mix(ink, float(0.5), smoothstep(0.35, 0.6, soft)); // 픽셀보다 촘촘해지면 고른 회색
  });
  const layer = Fn(([p]) => mix(lines(p, u.from, u.gap.mul(0.021)), lines(p, u.to, u.gap.mul(0.021)), u.blend));

  const node = Fn(() => {
    const p = uv().mul(2).sub(1).mul(vec2(u.aspect, 1)).toVar();
    const c = cos(u.turn);
    const s = sin(u.turn);
    const q = p.sub(u.shift);
    const turned = vec2(q.x.mul(c).sub(q.y.mul(s)), q.x.mul(s).add(q.y.mul(c))).mul(u.scale);
    const a = layer(p);
    const b = layer(turned);
    const paper = mix(vec3(0.9, 0.895, 0.88), vec3(0.76, 0.765, 0.775), length(p).mul(0.45).clamp(0, 1));
    // 두 겹은 먹의 농도가 조금 달라 겹친 자리가 더 짙음
    return paper.mul(float(1).sub(a.mul(0.86))).mul(mix(vec3(1), vec3(0.13, 0.135, 0.15), b));
  })();
  return { node, u };
}
