// 오로라 — 시선을 따라 높이가 다른 얇은 층을 차례로 지나며 빛을 더합니다.
// 층마다 같은 무늬를 읽으므로, 바닥의 가는 곡선이 위로 늘어난 커튼처럼 보입니다.
import {
  Fn, Loop, uniform, uv, vec2, vec3, float, dot, normalize, smoothstep, exp, mix, pow, max, abs, hash, floor, fract, length,
  screenCoordinate, mx_noise_float, mx_fractal_noise_float,
} from 'three/tsl';
import * as THREE from 'three/webgpu';

const LAYERS = 44;
const PITCH = 0.62; // 지평선이 화면 아래쪽에 오도록 올려다보는 정도

export function createSky() {
  const u = {
    aspect: uniform(1),
    time: uniform(0),
    gain: uniform(1),
    low: uniform(new THREE.Color()), // 커튼 아래쪽 색
    high: uniform(new THREE.Color()), // 위쪽 끝 색
    mouse: uniform(new THREE.Vector2(0, 4)), // 층 위의 좌표
    push: uniform(0),
  };

  /** 층 위의 점 q에서 커튼의 밝기 */
  const curtain = Fn(([q0]) => {
    const t = u.time;
    const away = q0.sub(u.mouse);
    const q = q0.add(away.mul(u.push.mul(0.9).div(dot(away, away).add(0.35)))).toVar();
    q.addAssign(vec2(
      mx_noise_float(vec3(q.mul(0.42), t.mul(0.035))),
      mx_noise_float(vec3(q.mul(0.42).add(9), t.mul(0.03))),
    ).mul(1.25));
    // 노이즈가 0을 지나는 곳 = 구불구불한 가는 선
    const line = mx_noise_float(vec3(q.x.mul(0.34), q.y.mul(0.62), t.mul(0.03)));
    const sheet = exp(abs(line).mul(-15));
    const strands = mx_noise_float(vec3(q.mul(vec2(7, 3.2)), t.mul(0.35))).mul(0.5).add(0.5);
    const patch = smoothstep(-0.35, 0.45, mx_noise_float(vec3(q.mul(0.22), t.mul(0.05).add(4))));
    return sheet.mul(strands.mul(0.95).add(0.18)).mul(patch);
  });

  const color = Fn(() => {
    const p = uv().sub(0.5).mul(2).mul(vec2(u.aspect, 1)).toVar();
    const rd = normalize(vec3(p.x, p.y.add(PITCH), 1.5)).toVar();
    const up = max(rd.y, 0.02).toVar();
    const horizon = p.y.add(PITCH);

    // 하늘과 별
    const col = mix(vec3(0.008, 0.012, 0.02), vec3(0.001, 0.002, 0.006), smoothstep(0.0, 1.3, horizon)).toVar();
    const s = p.mul(34);
    const c = floor(s);
    const id = c.x.add(c.y.mul(211)).add(9000);
    const at = vec2(hash(id), hash(id.add(53))).mul(0.8).add(0.1);
    const twinkle = mx_noise_float(vec3(hash(id).mul(90), u.time.mul(1.5), 0)).mul(0.4).add(0.8);
    col.addAssign(vec3(0.8, 0.9, 1).mul(pow(hash(id.add(97)), 14)).mul(smoothstep(0.08, 0.0, length(fract(s).sub(at)))).mul(twinkle).mul(1.1));

    // 층을 지나며 누적. 시작점을 픽셀마다 흔들어 층 경계가 보이지 않게
    const jitter = hash(screenCoordinate.x.add(screenCoordinate.y.mul(1931)));
    const sum = vec3(0).toVar();
    Loop(LAYERS, ({ i }) => {
      const k = float(i).add(jitter).div(LAYERS); // 0 = 커튼 바닥, 1 = 꼭대기
      const height = k.mul(1.15).add(1);
      const q = rd.xz.mul(height.div(up)).mul(0.9);
      const envelope = smoothstep(0.0, 0.07, k).mul(exp(k.mul(-3.6)));
      const far = exp(length(q).mul(-0.13));
      sum.addAssign(mix(u.low, u.high, smoothstep(0.05, 0.75, k)).mul(curtain(q)).mul(envelope).mul(far));
    });
    const fade = smoothstep(0.02, 0.22, horizon);
    const glow = exp(max(horizon, 0).mul(-3.2)).mul(0.035); // 지평선 가까이 고인 빛
    col.addAssign(sum.mul(fade).mul(9.5 / LAYERS).mul(1.6).mul(u.gain)).addAssign(u.low.mul(glow).mul(u.gain));

    // 산 능선 실루엣
    const ridge = mx_fractal_noise_float(vec2(p.x.mul(1.1), 2.7), 5).mul(0.13).add(0.09);
    return mix(vec3(0.0008, 0.0012, 0.002), col, smoothstep(0.0, 0.006, horizon.sub(ridge)));
  })();

  return {
    color,
    u,
    /** 화면 좌표(-1..1) → 커튼 가운데 높이의 층 위 좌표 */
    aim(x, y) {
      const up = Math.max(y + PITCH, 0.08);
      u.mouse.value.set(x * u.aspect.value, 1.5).multiplyScalar((1.3 / up) * 0.9);
    },
  };
}
