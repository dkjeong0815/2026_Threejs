// 블랙홀 — 화면의 점마다 빛을 거꾸로 쏘아, 휘어지는 길을 한 걸음씩 따라갑니다.
// 길이 단위는 사건의 지평선 반지름 = 1. 가속도 -1.5·h²·r/|r|⁵ 은 슈바르츠실트 시공간에서 빛이 휘는 정도와 같습니다.
import * as THREE from 'three/webgpu';
import {
  Fn, If, Loop, Break, uniform, uv, vec2, vec3, float, int, cross, dot, length, normalize, mix, smoothstep, sqrt, pow, exp, max, abs, sin, cos, atan,
  fract, floor, hash, step, mx_noise_float, mx_fractal_noise_float,
} from 'three/tsl';

const INNER = 2.7; // 원반 안쪽 (가장 안쪽의 안정된 궤도 3 부근)
const OUTER = 11;
const FAR = 34;

export function createHole() {
  const u = {
    eye: uniform(new THREE.Vector3(0, 2, 16)),
    right: uniform(new THREE.Vector3(1, 0, 0)),
    up: uniform(new THREE.Vector3(0, 1, 0)),
    front: uniform(new THREE.Vector3(0, 0, -1)),
    aspect: uniform(1),
    zoom: uniform(1.9),
    steps: uniform(170),
    disk: uniform(1),
    time: uniform(0),
  };

  const stars = Fn(([dir]) => {
    const total = vec3(0).toVar();
    for (const [scale, chance, gain] of [[38, 0.9, 1.5], [85, 0.88, 0.6]]) {
      const q = dir.mul(scale);
      const c = floor(q);
      const id = c.x.add(200).add(c.y.add(200).mul(401)).add(c.z.add(200).mul(160801));
      const at = vec3(hash(id), hash(id.add(7919)), hash(id.add(15887))).mul(0.6).add(0.2);
      const d = length(fract(q).sub(at));
      const on = step(chance, hash(id.add(31337)));
      const bright = pow(hash(id.add(4242)), 5).mul(3).add(0.25);
      total.addAssign(mix(vec3(0.75, 0.85, 1), vec3(1, 0.93, 0.84), hash(id.add(99))).mul(exp(d.mul(d).mul(-260))).mul(on).mul(bright).mul(gain));
    }
    const band = exp(abs(dot(dir, normalize(vec3(0.35, 0.85, -0.4)))).mul(-4.5));
    const dust = mx_fractal_noise_float(dir.mul(3.2), 4).mul(0.6).add(0.5).max(0);
    return total.add(vec3(0.03, 0.034, 0.043).mul(band).mul(dust));
  });

  /** 원반의 무늬: 안쪽이 더 빨리 돌아 결이 감김. 끝없이 감기지 않도록 두 겹을 번갈아 새로 시작 */
  const swirl = Fn(([p, r]) => {
    const spin = float(2.4).div(pow(r, 1.5));
    const T = 16;
    const a = atan(p.z, p.x);
    const layer = (shift) => {
      const t = fract(u.time.div(T).add(shift));
      const b = a.add(spin.mul(t.sub(0.5).mul(T)));
      const c = vec3(cos(b).mul(1.7), sin(b).mul(1.7), r.mul(2.3).add(shift * 50));
      const fine = vec3(cos(b).mul(3.5), sin(b).mul(3.5), r.mul(8).add(shift * 90));
      const n = mx_fractal_noise_float(c, 3).mul(0.75).add(mx_noise_float(fine).mul(0.4)).add(0.5);
      return n.mul(float(1).sub(abs(t.mul(2).sub(1))));
    };
    return layer(0).add(layer(0.5)).clamp(0, 1.4);
  });

  const node = Fn(() => {
    const s = uv().mul(2).sub(1).mul(vec2(u.aspect, 1));
    const dir = normalize(u.front.mul(u.zoom).add(u.right.mul(s.x)).add(u.up.mul(s.y)));
    const p = u.eye.toVar();
    const v = dir.toVar();
    const h = cross(p, v);
    const h2 = dot(h, h).toVar();
    const light = vec3(0).toVar();
    const clear = float(1).toVar(); // 아직 가려지지 않은 정도
    const fallen = float(0).toVar();

    Loop(int(u.steps), () => {
      const r2 = dot(p, p).toVar();
      const r = sqrt(r2).toVar();
      If(r.lessThan(1.01), () => {
        fallen.assign(1);
        Break();
      });
      If(r.greaterThan(FAR).and(dot(p, v).greaterThan(0)), () => { Break(); });
      const dt = r.sub(0.85).mul(0.13).clamp(0.02, 1.6).toVar();
      v.addAssign(p.mul(h2.mul(-1.5).div(r2.mul(r2).mul(r))).mul(dt));
      const q = p.add(v.mul(dt)).toVar();

      // 원반(y = 0)을 지나갔는지
      If(p.y.mul(q.y).lessThan(0), () => {
        const hit = mix(p, q, p.y.div(p.y.sub(q.y))).toVar();
        const d = length(hit).toVar();
        If(d.greaterThan(INNER).and(d.lessThan(OUTER)), () => {
          const rim = smoothstep(INNER, INNER + 0.45, d).mul(smoothstep(OUTER, OUTER - 5.5, d)).toVar();
          const n = swirl(hit, d).toVar();
          // 다가오는 쪽은 밝고 멀어지는 쪽은 어두움 (도플러 효과와 중력 적색편이)
          const beta = sqrt(float(0.5).div(d.sub(1)));
          const orbit = vec3(hit.z, 0, hit.x.negate()).div(d);
          const shift = sqrt(float(1).sub(float(1.5).div(d))).div(float(1).add(beta.mul(dot(orbit, normalize(v))))).toVar();
          const heat = pow(float(INNER).div(d), 1.9);
          const glow = heat.mul(pow(shift, 3)).mul(n.mul(n).mul(1.5).add(0.07)).mul(rim).mul(5.2).mul(u.disk);
          const tint = mix(vec3(1, 0.72, 0.47), vec3(1, 0.97, 0.94), smoothstep(0.35, 1.05, shift.mul(heat.add(0.55))));
          light.addAssign(tint.mul(glow).mul(clear));
          clear.mulAssign(float(1).sub(rim.mul(n.mul(0.7).add(0.22)).clamp(0, 0.93)));
        });
      });
      p.assign(q);
      If(clear.lessThan(0.02), () => { Break(); });
    });
    // 걸음이 다 떨어진 빛은 구멍 곁을 맴도는 중이므로 어둡게
    const out = float(1).sub(fallen).mul(smoothstep(4, 9, length(p)));
    return light.add(stars(normalize(v)).mul(clear).mul(out));
  })();

  return { node, u };
}
