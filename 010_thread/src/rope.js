// 실 한 가닥의 물리 — Verlet 적분 + 거리 제약(늘어나지 않음) + 굽힘 제약(탄력).
// 점 2천여 개를 CPU에서 계산합니다. 제약을 여러 번 반복해 푸는 방식이라 GPU보다 CPU가 안정적입니다.

/** 2차원 흐름장: 사인 합으로 만든 스칼라 퍼텐셜의 회전(curl) → 소용돌이치며 떠다니는 흐름 */
function flow(x, y, t) {
  const psi = (px, py) =>
    Math.sin(px * 0.55 + t * 0.21) * Math.cos(py * 0.47 - t * 0.17)
    + 0.6 * Math.sin(py * 0.9 + px * 0.35 + t * 0.13)
    + 0.35 * Math.cos(px * 1.3 - py * 0.8 - t * 0.29);
  const e = 0.05;
  const dpdx = (psi(x + e, y) - psi(x - e, y)) / (2 * e);
  const dpdy = (psi(x, y + e) - psi(x, y - e)) / (2 * e);
  return [dpdy, -dpdx];
}

export function createRope(count, length) {
  const seg = length / (count - 1);
  const pos = new Float32Array(count * 3);
  const prev = new Float32Array(count * 3);

  // 처음: 화면 가운데를 느슨하게 가로지르는 물결 모양
  for (let i = 0; i < count; i++) {
    const u = i / (count - 1);
    const x = (u - 0.5) * 9;
    const y = Math.sin(u * Math.PI * 3) * 1.2;
    pos[i * 3] = prev[i * 3] = x;
    pos[i * 3 + 1] = prev[i * 3 + 1] = y;
    pos[i * 3 + 2] = prev[i * 3 + 2] = 0;
  }

  const params = {
    wind: 1, // 흐름 세기
    bend: 0.3, // 굽힘 강성 (탄력)
    pull: 0, // 형태로 끄는 힘 (0 = 자유)
    iterations: 14,
  };
  let targets = null;
  let grabbed = -1;
  const grabPos = [0, 0];
  let time = 0;

  function step(dt) {
    time += dt;
    const damp = params.pull > 0.01 ? 0.955 : 0.985;
    const dt2 = dt * dt;
    for (let i = 0; i < count; i++) {
      const k = i * 3;
      const x = pos[k];
      const y = pos[k + 1];
      const z = pos[k + 2];
      let ax = 0;
      let ay = 0;
      let az = 0;
      if (params.wind > 0) {
        const [fx, fy] = flow(x, y, time);
        ax += fx * 1.6 * params.wind;
        ay += fy * 1.6 * params.wind;
        // 화면 밖으로 너무 멀리 가지 않게 가운데로 약하게
        ax -= x * 0.12;
        ay -= y * 0.2;
      }
      az -= z * 2.0;
      if (targets && params.pull > 0) {
        ax += (targets[k] - x) * params.pull;
        ay += (targets[k + 1] - y) * params.pull;
        az += (targets[k + 2] - z) * params.pull;
      }
      const vx = (x - prev[k]) * damp;
      const vy = (y - prev[k + 1]) * damp;
      const vz = (z - prev[k + 2]) * damp;
      prev[k] = x;
      prev[k + 1] = y;
      prev[k + 2] = z;
      pos[k] = x + vx + ax * dt2;
      pos[k + 1] = y + vy + ay * dt2;
      pos[k + 2] = z + vz + az * dt2;
    }

    for (let it = 0; it < params.iterations; it++) {
      // 거리 제약: 이웃 점 사이 길이 = seg
      for (let i = 0; i < count - 1; i++) satisfy(i, i + 1, seg, 1);
      // 굽힘 제약: 한 칸 건너 점 사이를 펴 주려는 약한 힘
      if (params.bend > 0) for (let i = 0; i < count - 2; i += 1) satisfy(i, i + 2, seg * 1.96, params.bend);
      if (grabbed >= 0) {
        const k = grabbed * 3;
        pos[k] = grabPos[0];
        pos[k + 1] = grabPos[1];
        pos[k + 2] = 0;
      }
    }
  }

  function satisfy(a, b, rest, stiffness) {
    const ka = a * 3;
    const kb = b * 3;
    const dx = pos[kb] - pos[ka];
    const dy = pos[kb + 1] - pos[ka + 1];
    const dz = pos[kb + 2] - pos[ka + 2];
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
    if (stiffness < 1 && d > rest) return; // 굽힘은 접힐 때(짧아질 때)만 밀어냄
    const diff = ((d - rest) / d) * 0.5 * stiffness;
    pos[ka] += dx * diff;
    pos[ka + 1] += dy * diff;
    pos[ka + 2] += dz * diff;
    pos[kb] -= dx * diff;
    pos[kb + 1] -= dy * diff;
    pos[kb + 2] -= dz * diff;
  }

  return {
    pos,
    count,
    params,
    setTargets(t) { targets = t; },
    /** (x, y)에서 가장 가까운 점을 잡음 (반경 안에 있을 때만) */
    grab(x, y, radius) {
      let best = -1;
      let bestD = radius * radius;
      for (let i = 0; i < count; i++) {
        const dx = pos[i * 3] - x;
        const dy = pos[i * 3 + 1] - y;
        const d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = i; }
      }
      grabbed = best;
      grabPos[0] = x;
      grabPos[1] = y;
      return best;
    },
    moveGrab(x, y) {
      grabPos[0] = x;
      grabPos[1] = y;
    },
    release() { grabbed = -1; },
    get grabbed() { return grabbed; },
    /** 엉킨 실을 풀 때: 바깥쪽으로 살짝 튕겨 줌 */
    kick(strength) {
      for (let i = 0; i < count; i++) {
        const k = i * 3;
        const r = Math.hypot(pos[k], pos[k + 1]) || 1;
        prev[k] -= (pos[k] / r) * strength * (0.5 + Math.random() * 0.5);
        prev[k + 1] -= (pos[k + 1] / r) * strength * (0.5 + Math.random() * 0.5);
      }
    },
    step,
  };
}
