// 촛불 — 한 장의 셰이더로 그린 초, 불꽃, 촛농, 벽에 번지는 빛, 꺼진 뒤의 연기
// 좌표: 화면 가운데가 0, 세로가 -1..1
import {
  Fn, uniform, uv, vec2, vec3, float, sin, exp, pow, abs, max, min, sqrt, length, mix, smoothstep, fract, mx_noise_float,
  mx_fractal_noise_float,
} from 'three/tsl';

const R = 0.175; // 초의 반지름
const TOP = -0.2;
const TABLE = -0.84;
const WICK = 0.055;

export function createCandle() {
  const u = {
    aspect: uniform(1),
    time: uniform(0),
    life: uniform(1), // 불꽃 0..1
    bend: uniform(0), // 바람에 눕는 정도
    size: uniform(1),
    smoke: uniform(0), // 꺼진 뒤 연기
    ember: uniform(0),
    flicker: uniform(1),
  };

  const flame = Fn(([p]) => {
    const H = u.life.mul(u.size).mul(0.46).add(1e-4);
    const q = p.sub(vec2(0, TOP + WICK - 0.012));
    const t = q.y.div(H).toVar();
    const rise = max(t, 0);
    // 위로 갈수록 바람과 흔들림을 크게 받음
    const sway = mx_noise_float(vec2(q.y.mul(3.2).sub(u.time.mul(2.1)), u.time.mul(0.6))).mul(0.05).mul(rise.mul(rise));
    const x = q.x.sub(u.bend.mul(pow(rise, 1.5)).mul(0.3)).sub(sway.mul(u.size));
    const w = pow(max(t, 1e-3), 0.46).mul(pow(max(float(1).sub(t), 1e-3), 0.86)).mul(0.132).mul(u.size.mul(0.5).add(0.5)).mul(u.life.mul(0.5).add(0.5));
    const d = abs(x).div(max(w, 1e-4)).toVar();
    const inside = smoothstep(1.0, 0.25, d).mul(smoothstep(0, 0.05, t)).mul(smoothstep(1, 0.9, t)).toVar();
    const core = smoothstep(0.85, 0.0, d).mul(smoothstep(0.12, 0.42, t));
    const hollow = smoothstep(0.5, 0.0, d).mul(smoothstep(0.34, 0.08, t)).mul(0.72); // 심지 둘레의 어두운 속
    const col = mix(vec3(1.0, 0.34, 0.06), vec3(1.0, 0.72, 0.32), core).mul(inside).mul(float(1).sub(hollow)).mul(core.mul(2.1).add(1)).toVar();
    // 밑동의 푸른 불
    const blue = smoothstep(1.35, 0.7, d).mul(smoothstep(0.0, 0.05, t)).mul(smoothstep(0.26, 0.04, t));
    col.addAssign(vec3(0.05, 0.16, 0.75).mul(blue).mul(0.75));
    return col.mul(smoothstep(0, 0.12, u.life)).mul(u.flicker);
  });

  /** 촛농 줄기 하나까지의 거리 (안쪽이 -). x0: 자리, len: 흘러내린 길이 */
  const drip = (p, x0, len, r) => {
    const top = TOP + 0.01;
    const y = p.y.clamp(float(top).sub(len), top);
    const wave = sin(p.y.mul(23).add(x0 * 40)).mul(0.003);
    const fat = r.add(smoothstep(0.07, 0, p.y.sub(float(top).sub(len))).mul(0.006)); // 끝에 맺힌 방울
    return length(p.sub(vec2(float(x0).add(wave), y))).sub(fat);
  };

  const node = Fn(() => {
    const p = uv().mul(2).sub(1).mul(vec2(u.aspect, 1)).toVar();
    const light = u.life.mul(u.flicker).mul(u.size.mul(0.6).add(0.4)).toVar();
    const lamp = vec2(u.bend.mul(0.08), TOP + 0.24);
    const far = length(p.sub(lamp)).toVar();
    const warm = vec3(1, 0.56, 0.25);

    // 벽
    const plaster = mx_fractal_noise_float(p.mul(2.4), 4).mul(0.12).add(1);
    const col = warm.mul(exp(far.mul(-1.9)).mul(0.17).add(exp(far.mul(far).mul(-9)).mul(0.07))).mul(light).mul(plaster).add(vec3(0.0035, 0.004, 0.006)).toVar();

    // 탁자: 촛불을 길게 비춤
    const table = smoothstep(0.004, -0.004, p.y.sub(TABLE));
    const depth = p.y.sub(TABLE).negate();
    const wood = mx_noise_float(vec2(p.x.mul(2.2), p.y.mul(46))).mul(0.25).add(0.85);
    const pool = exp(length(p.sub(vec2(0, TABLE - 0.03)).mul(vec2(1.05, 3.4))).mul(-2.1)).mul(0.26);
    const streak = exp(abs(p.x.sub(u.bend.mul(0.05))).mul(-15)).mul(exp(depth.mul(-4))).mul(0.24);
    const contact = float(1).sub(exp(pow(abs(p.x).div(0.24), 4).negate()).mul(exp(depth.mul(-24))).mul(0.85));
    col.assign(mix(col, warm.mul(pool.mul(wood).add(streak)).mul(light).mul(contact).add(vec3(0.003)), table));

    // 초의 몸통. 앞쪽 바닥 테두리는 둥글게
    const nx = p.x.div(R).clamp(-1, 1).toVar();
    const curve = sqrt(max(float(1).sub(nx.mul(nx)), 0)).toVar();
    const lip = mx_noise_float(vec2(p.x.mul(9), 3)).mul(0.011).add(TOP);
    const front = lip.sub(curve.mul(0.024));
    const foot = float(TABLE).sub(curve.mul(0.03));
    const live1 = fract(u.time.div(26));
    const live2 = fract(u.time.div(34).add(0.45));
    const grow = (t, len) => smoothstep(0, 0.5, t).mul(len);
    const thin = (t) => smoothstep(1, 0.9, t).mul(0.016);
    const wax = min(min(min(drip(p, -0.108, float(0.3), float(0.017)), drip(p, 0.127, float(0.19), float(0.014))),
      min(drip(p, 0.03, float(0.1), float(0.015)), drip(p, -0.05, grow(live1, 0.36), thin(live1)))), drip(p, 0.08, grow(live2, 0.44), thin(live2))).toVar();
    const body = smoothstep(0.003, -0.003, abs(p.x).sub(R)).mul(smoothstep(0.003, -0.003, p.y.sub(front))).mul(smoothstep(-0.003, 0.003, p.y.sub(foot)));
    const run = smoothstep(0.003, -0.003, wax).toVar();
    const mask = max(body, run).toVar();
    // 밀랍을 뚫고 내려오는 빛: 위쪽일수록, 두꺼운 가운데일수록 환함
    const below = max(float(TOP).sub(p.y), 0);
    const through = exp(below.mul(-4.6)).mul(0.95).add(exp(below.mul(-17)).mul(1.0)).mul(curve.mul(0.62).add(0.38));
    const bead = smoothstep(-0.018, 0.0, wax).mul(run); // 촛농의 둥근 옆면
    const tone = mix(vec3(0.9, 0.31, 0.085), vec3(1, 0.68, 0.36), through.clamp(0, 1));
    const waxCol = tone.mul(through).mul(light).mul(float(1).sub(bead.mul(0.42))).mul(0.92).toVar();
    waxCol.addAssign(vec3(0.9, 0.85, 0.78).mul(curve.mul(0.012).add(0.004)));
    waxCol.addAssign(vec3(1, 0.8, 0.55).mul(smoothstep(0.004, 0.0, abs(wax.add(0.009)))).mul(run).mul(smoothstep(0.01, -0.004, p.y.sub(TOP))).mul(0.12).mul(light));
    col.assign(mix(col, waxCol, mask));

    // 녹은 윗면
    const e = length(vec2(p.x.div(R), p.y.sub(lip).div(0.028))).toVar();
    const top = smoothstep(1.01, 0.98, e);
    const melt = smoothstep(0.86, 0.7, e);
    const topCol = mix(vec3(1, 0.6, 0.28).mul(0.95), vec3(1, 0.74, 0.42).mul(1.12), melt).mul(light).mul(e.mul(-0.4).add(1.05)).add(vec3(0.012));
    col.assign(mix(col, topCol, top));

    // 심지
    const wickX = p.x.sub(p.y.sub(TOP).mul(p.y.sub(TOP)).mul(3));
    const wick = smoothstep(0.0062, 0.0042, abs(wickX)).mul(smoothstep(TOP - 0.004, TOP, p.y)).mul(smoothstep(TOP + WICK + 0.004, TOP + WICK, p.y));
    const tip = smoothstep(0.02, 0.055, p.y.sub(TOP));
    col.assign(mix(col, vec3(0.03, 0.016, 0.01).add(vec3(1.6, 0.32, 0.06).mul(tip).mul(max(u.ember, u.life.mul(0.35)))), wick));

    col.addAssign(flame(p));
    col.addAssign(warm.mul(exp(far.mul(-6.5)).mul(0.2)).mul(light));

    // 꺼진 뒤 오르는 가는 연기
    const s = p.sub(vec2(0, TOP + WICK));
    const drift = mx_noise_float(vec2(s.y.mul(2.6).sub(u.time.mul(0.75)), 7)).mul(s.y).mul(0.2).add(mx_noise_float(vec2(s.y.mul(6.5).sub(u.time.mul(1.5)), 19)).mul(s.y).mul(0.06));
    const wide = max(s.y, 0).mul(0.05).add(0.005);
    const sx = s.x.sub(drift).div(wide);
    const wisp = exp(sx.mul(sx).negate()).add(exp(sx.sub(1.6).mul(sx.sub(1.6)).mul(-2)).mul(0.5));
    col.addAssign(vec3(0.62, 0.66, 0.74).mul(wisp).mul(u.smoke).mul(0.2).mul(smoothstep(0, 0.02, s.y)).mul(smoothstep(1.15, 0.2, s.y)));
    return col;
  })();
  return { node, u };
}
