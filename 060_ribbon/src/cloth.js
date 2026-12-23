// 비단의 움직임: 점들을 실로 이은 천 (위치 기반 물리)
// 가운데 줄은 길을 따라가고, 가장자리는 바람과 무게에 맡깁니다
import * as THREE from 'three/webgpu';

const ACROSS = 7; // 폭 방향의 점
const FINE = 4; // 그릴 때 폭 방향으로 더 잘게
export const WIDTH = 0.43;

export function createCloth(path, visible = 11) {
  const ds = 0.046;
  const N = Math.ceil((path.winding + visible) / ds);
  const M = N * ACROSS;
  const p = new Float32Array(M * 3);
  const q = new Float32Array(M * 3);
  const goal = new Float32Array(M * 3);
  const normal = new Float32Array(M * 3);
  const grain = new Float32Array(M * 3); // 올이 흐르는 방향
  const gap = WIDTH / (ACROSS - 1);
  const hold = Float32Array.from({ length: ACROSS }, (_, j) => { const e = Math.abs(j / (ACROSS - 1) * 2 - 1); return 0.2 * (1 - e) ** 1.4 + 0.03; });
  const frame = new Float32Array(6);
  const aim = (head) => {
    for (let i = 0; i < N; i++) {
      path.at(head - i * ds, frame);
      for (let j = 0; j < ACROSS; j++) {
        const s = (j - (ACROSS - 1) / 2) * gap;
        const o = (i * ACROSS + j) * 3;
        goal[o] = frame[0] + frame[3] * s;
        goal[o + 1] = frame[1] + frame[4] * s;
        goal[o + 2] = frame[2] + frame[5] * s;
      }
    }
  };
  const reset = (head) => { aim(head); p.set(goal); q.set(goal); };

  // 두 점의 거리를 rest로 되돌림
  const tie = (a, b, rest, k) => {
    a *= 3;
    b *= 3;
    const x = p[b] - p[a];
    const y = p[b + 1] - p[a + 1];
    const z = p[b + 2] - p[a + 2];
    const d = Math.sqrt(x * x + y * y + z * z) + 1e-7;
    const f = ((d - rest) / d) * 0.5 * k;
    p[a] += x * f;
    p[a + 1] += y * f;
    p[a + 2] += z * f;
    p[b] -= x * f;
    p[b + 1] -= y * f;
    p[b + 2] -= z * f;
  };
  const diagonal = Math.hypot(ds, gap);
  const normals = () => {
    for (let i = 0; i < N; i++) {
      const a = Math.max(0, i - 1) * ACROSS;
      const b = Math.min(N - 1, i + 1) * ACROSS;
      for (let j = 0; j < ACROSS; j++) {
        const u0 = (a + j) * 3;
        const u1 = (b + j) * 3;
        const v0 = (i * ACROSS + Math.max(0, j - 1)) * 3;
        const v1 = (i * ACROSS + Math.min(ACROSS - 1, j + 1)) * 3;
        const ax = p[u1] - p[u0];
        const ay = p[u1 + 1] - p[u0 + 1];
        const az = p[u1 + 2] - p[u0 + 2];
        const bx = p[v1] - p[v0];
        const by = p[v1 + 1] - p[v0 + 1];
        const bz = p[v1 + 2] - p[v0 + 2];
        const x = ay * bz - az * by;
        const y = az * bx - ax * bz;
        const z = ax * by - ay * bx;
        const l = 1 / (Math.sqrt(x * x + y * y + z * z) + 1e-9);
        const o = (i * ACROSS + j) * 3;
        normal[o] = x * l;
        normal[o + 1] = y * l;
        normal[o + 2] = z * l;
        const g = 1 / (Math.sqrt(ax * ax + ay * ay + az * az) + 1e-9);
        grain[o] = ax * g;
        grain[o + 1] = ay * g;
        grain[o + 2] = az * g;
      }
    }
  };

  /** gust: { x, y, z(자리), dx, dy, dz(세기), burst } */
  const step = (dt, t, head, wind, gust) => {
    aim(head);
    const h2 = dt * dt;
    const damp = 0.965;
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < ACROSS; j++) {
        const o = (i * ACROSS + j) * 3;
        const x = p[o];
        const y = p[o + 1];
        const z = p[o + 2];
        if (x < -11) { // 화면 밖은 그냥 따라옴
          for (let c = 0; c < 3; c++) p[o + c] = q[o + c] = goal[o + c];
          continue;
        }
        // 일렁이는 바람
        let wx = wind * (1.5 * Math.sin(t * 0.9 + y * 1.3 + z * 0.8) + 0.9 * Math.sin(t * 2.1 + x * 2.2 - y * 2.6));
        let wy = wind * 0.55 * Math.sin(t * 1.3 + x * 1.9 + z * 2.3);
        let wz = wind * (1.2 * Math.sin(t * 1.1 - x * 1.1 + y * 1.7) + 0.7 * Math.sin(t * 2.6 + z * 2.8 + y));
        const gx = x - gust.x;
        const gy = y - gust.y;
        const gz = z - gust.z;
        const near = Math.exp(-(gx * gx + gy * gy + gz * gz * 0.4) * 1.1);
        wx += gust.dx * near + gust.burst * gx * 2;
        wy += gust.dy * near + gust.burst * 1.2;
        wz += gust.dz * near + gust.burst * gz * 2;
        // 천은 맞바람을 받는 만큼 밀림
        const push = (normal[o] * wx + normal[o + 1] * wy + normal[o + 2] * wz) * 3.4;
        const k = hold[j];
        const nx = x + (x - q[o]) * damp + (normal[o] * push + wx * 0.35) * h2;
        const ny = y + (y - q[o + 1]) * damp + (normal[o + 1] * push + wy * 0.35 - 3.2) * h2;
        const nz = z + (z - q[o + 2]) * damp + (normal[o + 2] * push + wz * 0.35) * h2;
        q[o] = x;
        q[o + 1] = y;
        q[o + 2] = z;
        p[o] = nx + (goal[o] - nx) * k;
        p[o + 1] = ny + (goal[o + 1] - ny) * k;
        p[o + 2] = nz + (goal[o + 2] - nz) * k;
      }
    }
    for (let r = 0; r < 3; r++) {
      for (let i = 0; i < N; i++) {
        const a = i * ACROSS;
        for (let j = 0; j < ACROSS; j++) {
          if (j < ACROSS - 1) tie(a + j, a + j + 1, gap, 0.9);
          if (j < ACROSS - 2) tie(a + j, a + j + 2, gap * 2, 0.25);
          if (i < N - 1) {
            tie(a + j, a + j + ACROSS, ds, 0.7);
            if (j < ACROSS - 1) { tie(a + j, a + j + ACROSS + 1, diagonal, 0.3); tie(a + j + 1, a + j + ACROSS, diagonal, 0.3); }
          }
          if (i < N - 4) tie(a + j, a + j + ACROSS * 4, ds * 4, 0.3);
        }
      }
    }
    for (let o = 1; o < M * 3; o += 3) if (p[o] < 0.012) p[o] = 0.012;
    normals();
  };

  // ---- 그릴 면: 폭 방향을 매끈한 곡선으로 채움 ----
  const F = (ACROSS - 1) * FINE + 1;
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(N * F * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const facing = new THREE.BufferAttribute(new Float32Array(N * F * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const flow = new THREE.BufferAttribute(new Float32Array(N * F * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const uv = new Float32Array(N * F * 2);
  const index = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < F; j++) {
    uv.set([i * ds, (j / (F - 1)) * 2 - 1], (i * F + j) * 2);
    if (i < N - 1 && j < F - 1) { const a = i * F + j; index.push(a, a + F, a + 1, a + 1, a + F, a + F + 1); }
  }
  geometry.setAttribute('position', position);
  geometry.setAttribute('normal', facing);
  geometry.setAttribute('flow', flow);
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(index);
  const weights = Array.from({ length: FINE }, (_, k) => {
    const t = k / FINE;
    return [(-t * t * t + 2 * t * t - t) / 2, (3 * t * t * t - 5 * t * t + 2) / 2, (-3 * t * t * t + 4 * t * t + t) / 2, (t * t * t - t * t) / 2];
  });
  const fill = (from, to) => {
    for (let i = 0; i < N; i++) {
      const row = i * ACROSS;
      for (let j = 0; j < F; j++) {
        const c = Math.min(ACROSS - 2, Math.floor(j / FINE));
        const last = j === F - 1;
        const w = weights[last ? 0 : j - c * FINE];
        const o = (i * F + j) * 3;
        const i1 = (row + (last ? c + 1 : c)) * 3;
        const i0 = (row + Math.max(0, c - 1)) * 3;
        const i2 = (row + Math.min(ACROSS - 1, c + 1)) * 3;
        const i3 = (row + Math.min(ACROSS - 1, c + 2)) * 3;
        for (let k = 0; k < 3; k++) to[o + k] = from[i0 + k] * w[0] + from[i1 + k] * w[1] + from[i2 + k] * w[2] + from[i3 + k] * w[3];
      }
    }
  };
  const draw = () => {
    fill(p, position.array);
    fill(normal, facing.array);
    fill(grain, flow.array);
    flow.needsUpdate = true;
    position.needsUpdate = true;
    facing.needsUpdate = true;
  };
  return { geometry, step, reset, draw, normals, length: N * ds, p, N, ACROSS };
}
