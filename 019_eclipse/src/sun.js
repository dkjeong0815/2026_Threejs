// 일식 — 화면 전체 셰이더 하나로 태양 원반, 코로나, 달, 별을 그립니다.
// 달이 해를 다 가리는 순간에만 코로나와 별이 드러나고, 가장자리로 새는 빛은 HDR 값이라 블룸이 다이아몬드 링을 만듭니다.
import { Fn, uniform, uv, vec2, vec3, float, length, smoothstep, exp, mix, pow, abs, max, hash, floor, fract, mx_noise_float, mx_fractal_noise_float } from 'three/tsl';

export const SUN_R = 0.4;
export const MOON_R = 0.411;

export function createSun() {
  const u = {
    aspect: uniform(1),
    zoom: uniform(1),
    time: uniform(0),
    offset: uniform(1), // 달 중심의 가로 위치 (0 = 완전히 가림)
    total: uniform(0), // 개기식 정도 0..1
    blaze: uniform(2), // 드러난 태양 면의 밝기
    corona: uniform(1),
    diamond: uniform(0), // 마지막 틈으로 새는 빛점의 세기
    side: uniform(1), // 빛점이 생기는 쪽 (-1 왼쪽, 1 오른쪽)
  };

  // 별: 칸마다 하나씩, 무작위 자리와 밝기
  const stars = (p) => {
    const q = p.mul(26);
    const cell = floor(q);
    const id = cell.x.add(cell.y.mul(157)).add(5000);
    const at = vec2(hash(id), hash(id.add(77))).mul(0.8).add(0.1);
    const bright = pow(hash(id.add(311)), 9);
    return smoothstep(0.07, 0.0, length(fract(q).sub(at))).mul(bright);
  };

  const color = Fn(() => {
    const p = uv().sub(0.5).mul(2).mul(vec2(u.aspect, 1)).div(u.zoom).toVar();
    const r = length(p).toVar();
    const dir = p.div(max(r, 1e-4));
    const h = max(r.sub(SUN_R), 0).toVar(); // 태양 표면에서의 높이

    // 코로나: 방향 벡터로 노이즈를 읽어 이음매 없는 방사형 줄기. 적도 쪽이 더 길게 뻗음
    const flow = u.time.mul(0.02);
    const streamer = mx_fractal_noise_float(vec3(dir.mul(1.7), h.mul(0.5).sub(flow)), 3).mul(0.5).add(0.5);
    const rays = mx_noise_float(vec3(dir.mul(13), h.mul(1.2).sub(flow.mul(2)))).mul(0.5).add(0.5);
    const reach = streamer.mul(streamer).mul(0.42).add(abs(dir.x).mul(0.1)).add(0.05);
    const outer = exp(h.div(reach).negate()).mul(rays.mul(0.75).add(0.4)).mul(0.62);
    const inner = exp(h.mul(-26)).mul(1.15);
    const chroma = exp(h.mul(-110)).mul(smoothstep(0.35, 0.75, mx_noise_float(vec3(dir.mul(5), 3)).mul(0.5).add(0.5)));
    const corona = vec3(0.86, 0.92, 1.0).mul(outer.add(inner)).add(vec3(1.6, 0.25, 0.3).mul(chroma)).mul(u.corona);

    const sky = mix(vec3(0.02, 0.028, 0.05), vec3(0.002, 0.003, 0.006), u.total);
    const halo = exp(h.mul(-3.2)).mul(float(1).sub(u.total)).mul(0.16); // 부분식 때 하늘에 번지는 빛
    const behind = sky.add(halo).add(stars(p).mul(u.total)).add(corona.mul(u.total));

    // 태양 면: 가장자리로 갈수록 어두워짐
    const limb = max(float(1).sub(r.mul(r).div(SUN_R * SUN_R)), 0).sqrt().mul(0.45).add(0.55);
    const disc = smoothstep(SUN_R + 0.0015, SUN_R - 0.0015, r);
    const lit = mix(behind, vec3(1.0, 0.95, 0.86).mul(u.blaze).mul(limb), disc);

    // 달: 거의 검은 원. 지구에서 반사된 빛으로 무늬가 아주 희미하게 보임
    const m = p.sub(vec2(u.offset, u.offset.mul(0.16)));
    const moon = smoothstep(MOON_R + 0.0015, MOON_R - 0.0015, length(m));
    const maria = mx_fractal_noise_float(vec3(m.mul(5), 1), 3).mul(0.0025).add(0.0045);
    // 다이아몬드 링: 틈이 가장 넓은 자리에서 번지는 빛점과 가는 십자 빛살
    const g = p.sub(vec2(u.side, u.side.mul(0.16)).mul(SUN_R * 0.99));
    const spark = float(0.0011).div(g.dot(g).add(0.0001)).add(exp(abs(g.y).mul(-260)).mul(exp(abs(g.x).mul(-7))).mul(0.22)).add(exp(abs(g.x).mul(-320)).mul(exp(abs(g.y).mul(-12))).mul(0.22));
    return mix(lit, vec3(maria), moon).add(vec3(1, 0.97, 0.92).mul(spark).mul(u.diamond));
  })();

  return { color, u };
}
