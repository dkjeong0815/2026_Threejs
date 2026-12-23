// 양 떼의 움직임: 서로 부딪히지 않게 띄우고, 함께 걷고, 손길을 피하며, 부르면 정해진 자리로 모임
export const MAX = 640;
const CELL = 0.55;
const GRID = 64;

/** 언덕의 높이 */
export const height = (x, z) => 0.42 * Math.sin(x * 0.34 + 0.5) * Math.cos(z * 0.31) + 0.2 * Math.sin(x * 0.7 - z * 0.52) - 0.012 * (x * x + z * z) * 0.35;

export class Flock {
  constructor(random) {
    this.random = random;
    this.x = new Float32Array(MAX);
    this.z = new Float32Array(MAX);
    this.vx = new Float32Array(MAX);
    this.vz = new Float32Array(MAX);
    this.yaw = new Float32Array(MAX);
    this.gait = new Float32Array(MAX);
    this.speed = new Float32Array(MAX);
    this.seed = Float32Array.from({ length: MAX }, random);
    this.gx = new Float32Array(MAX);
    this.gz = new Float32Array(MAX);
    this.formed = 0;
    this.head = new Int32Array(GRID * GRID);
    this.next = new Int32Array(MAX);
    for (let i = 0; i < MAX; i++) {
      const a = random() * Math.PI * 2;
      const r = Math.sqrt(random()) * 3.6;
      this.x[i] = Math.cos(a) * r * 1.5 - 1;
      this.z[i] = Math.sin(a) * r;
      this.yaw[i] = random() * 6.28;
    }
  }

  /** 자리마다 가까운 양이 가도록, 가로로 나눈 묶음 안에서 앞뒤 순서를 맞춤 */
  assign(points) {
    const columns = 32;
    const per = MAX / columns;
    const sheep = Array.from({ length: MAX }, (_, i) => i).sort((a, b) => this.x[a] - this.x[b]);
    const spots = Array.from({ length: MAX }, (_, i) => i).sort((a, b) => points[a * 2] - points[b * 2]);
    for (let c = 0; c < columns; c++) {
      const s = sheep.slice(c * per, (c + 1) * per).sort((a, b) => this.z[a] - this.z[b]);
      const p = spots.slice(c * per, (c + 1) * per).sort((a, b) => points[a * 2 + 1] - points[b * 2 + 1]);
      s.forEach((i, n) => { this.gx[i] = points[p[n] * 2]; this.gz[i] = points[p[n] * 2 + 1]; });
    }
  }

  step(dt, { time, pace, form, dog }) {
    const { x, z, vx, vz, yaw, gait, speed, seed, head, next, gx, gz } = this;
    const at = (v) => Math.max(0, Math.min(GRID - 1, Math.floor(v / CELL + GRID / 2)));
    head.fill(-1);
    for (let i = 0; i < MAX; i++) {
      const c = at(z[i]) * GRID + at(x[i]);
      next[i] = head[c];
      head[c] = i;
    }
    // 떼가 따라가는 길잡이: 언덕 위를 크게 도는 8자
    const lx = Math.sin(time * 0.075) * 5.2;
    const lz = Math.sin(time * 0.15) * 2.6;
    let formed = 0;
    for (let i = 0; i < MAX; i++) {
      let ax = 0;
      let az = 0;
      let mx = 0;
      let mz = 0;
      let n = 0;
      const cx = at(x[i]);
      const cz = at(z[i]);
      const space = form ? 0.17 : 0.4;
      for (let gzz = Math.max(0, cz - 1); gzz <= Math.min(GRID - 1, cz + 1); gzz++) {
        for (let gxx = Math.max(0, cx - 1); gxx <= Math.min(GRID - 1, cx + 1); gxx++) {
          for (let j = head[gzz * GRID + gxx]; j >= 0; j = next[j]) {
            if (j === i) continue;
            const dx = x[i] - x[j];
            const dz = z[i] - z[j];
            const d = Math.hypot(dx, dz) + 1e-4;
            if (d < space) {
              const f = ((space - d) / space) * (form ? 5 : 9);
              ax += (dx / d) * f;
              az += (dz / d) * f;
            }
            mx += vx[j];
            mz += vz[j];
            n++;
          }
        }
      }
      let most;
      if (form) {
        const dx = gx[i] - x[i];
        const dz = gz[i] - z[i];
        const d = Math.hypot(dx, dz) + 1e-4;
        most = Math.min(2.8 * pace, d * 1.9);
        ax += ((dx / d) * most - vx[i]) * 5;
        az += ((dz / d) * most - vz[i]) * 5;
        most += 0.12;
        if (d < 0.16) formed++;
      } else {
        const dx = lx - x[i];
        const dz = lz - z[i];
        const d = Math.hypot(dx, dz) + 1e-4;
        const graze = Math.sin(time * 0.21 + seed[i] * 40) > 0.35 ? 0.25 : 1; // 이따금 멈춰 풀을 뜯음
        const pull = Math.min(1.4, d * 0.35);
        ax += (dx / d) * pull + (n ? mx / n - vx[i] : 0) * 0.9 + Math.sin(time * 0.6 + seed[i] * 50) * 0.35;
        az += (dz / d) * pull + (n ? mz / n - vz[i] : 0) * 0.9 + Math.cos(time * 0.5 + seed[i] * 70) * 0.35;
        most = (0.55 + seed[i] * 0.3) * pace * graze;
      }
      if (dog) {
        const dx = x[i] - dog.x;
        const dz = z[i] - dog.z;
        const d = Math.hypot(dx, dz) + 1e-4;
        const reach = form ? 0.9 : 2;
        if (d < reach) {
          const f = (1 - d / reach) * 16;
          ax += (dx / d) * f;
          az += (dz / d) * f;
          most = Math.max(most, 2.4);
        }
      }
      vx[i] += ax * dt;
      vz[i] += az * dt;
      const v = Math.hypot(vx[i], vz[i]);
      if (v > most) {
        const k = 1 - Math.exp(-dt * 7);
        vx[i] += ((vx[i] / v) * most - vx[i]) * k;
        vz[i] += ((vz[i] / v) * most - vz[i]) * k;
      }
      x[i] += vx[i] * dt;
      z[i] += vz[i] * dt;
      speed[i] += (Math.min(v, most) - speed[i]) * (1 - Math.exp(-dt * 6));
      // 몸은 가는 쪽으로 천천히 돌아감. 다 모이면 모두 같은 쪽을 봄
      if (v > 0.1 || form) {
        const want = v > 0.16 ? Math.atan2(-vz[i], vx[i]) : (seed[i] - 0.5) * 0.7;
        const turn = Math.atan2(Math.sin(want - yaw[i]), Math.cos(want - yaw[i]));
        yaw[i] += turn * (1 - Math.exp(-dt * 4.5));
      }
      gait[i] += speed[i] * dt * 15;
    }
    this.formed = formed / MAX;
  }
}
