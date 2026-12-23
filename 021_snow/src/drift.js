// 눈 — 화면을 격자로 나누고 눈송이를 한 칸씩 떨어뜨려 쌓습니다. (CPU 계산이라 WebGL2에서도 동작)
// 아래 칸이 막히면 양옆 아래로 미끄러지고, 그곳도 막히면 그 자리에 쌓입니다.
const ON_TEXT = 8; // 글자 위에 쌓이는 최대 두께(칸)
const ON_GROUND = 24;
export const MAX_FLAKES = 9000;

export class Drift {
  constructor(W, H) {
    this.W = W;
    this.H = H;
    this.solid = new Uint8Array(W * H); // 글자
    this.snow = new Uint8Array(W * H); // 쌓인 눈 (0 또는 255). 행 0이 바닥
    this.flakes = new Float32Array(MAX_FLAKES * 4); // x, y, 크기, 밝기 — 그대로 GPU에 올림
    this.motion = new Float32Array(MAX_FLAKES * 4); // vx, vy, 떨어지는 속도, 흔들림 위상
    this.count = 0;
    this.time = 0;
    this.spawn = 0;
    this.tick = 0;
    this.changed = true;
  }

  /** behind: 글자 뒤로 지나가 바닥에만 닿는 눈 */
  blocked(x, y, behind = false) {
    if (y < 0) return true;
    if (behind && y > ON_GROUND + 2) return false;
    if (x < 0 || x >= this.W || y >= this.H) return false;
    const i = y * this.W + x;
    return this.solid[i] > 0 || this.snow[i] > 0;
  }

  add(x, y, vx = 0, vy = 0, powder = false) {
    if (this.count >= MAX_FLAKES) return;
    const i = this.count++ * 4;
    const near = powder ? 0 : Math.random() ** 5; // 가끔 카메라 가까이의 큰 눈송이
    this.flakes.set([x, y, (powder ? 1.1 : 1.3 + Math.random() * 0.9) + near * 5, near > 0.45 ? 0.35 : 0.55 + Math.random() * 0.45], i);
    this.motion.set([vx, vy, 20 + Math.random() * 16 + near * 40, near > 0.45 ? -1 : Math.random() * 6.28 + (!powder && Math.random() < 0.4 ? 10 : 0)], i); // 위상이 음수면 쌓이지 않는 앞쪽 눈, 10 이상이면 글자 뒤로 내리는 눈
  }

  remove(k) {
    const last = --this.count * 4;
    this.flakes.copyWithin(k * 4, last, last + 4);
    this.motion.copyWithin(k * 4, last, last + 4);
  }

  settle(x, y) {
    if (x < 0 || x >= this.W || y >= this.H) return;
    let depth = 0;
    let below = y - 1;
    while (below >= 0 && this.snow[below * this.W + x]) { depth++; below--; }
    if (depth >= (below < 0 ? ON_GROUND * (0.62 + 0.25 * Math.sin(x * 0.021 + 1) + 0.13 * Math.sin(x * 0.057)) : ON_TEXT)) return; // 더 쌓이지 않고 스며듦
    // 양옆이 받쳐 주지 않으면 대개 흘러내림 → 가장자리가 둥근 눈더미
    if (depth > 0 && !(this.blocked(x - 1, y - 1) && this.blocked(x + 1, y - 1)) && Math.random() < 0.96) return;
    this.snow[y * this.W + x] = 255;
    this.changed = true;
  }

  step(dt, amount, wind) {
    const { W, H, flakes: f, motion: m } = this;
    this.time += dt;
    this.spawn += dt * amount * W * 0.85;
    const margin = Math.abs(wind) * H * 0.9;
    for (; this.spawn >= 1; this.spawn--) this.add(Math.random() * (W + margin * 2) - margin, H + 4 + Math.random() * 6);

    for (let k = this.count - 1; k >= 0; k--) {
      const i = k * 4;
      const free = m[i + 3] < 0;
      const behind = m[i + 3] >= 10;
      const gust = wind * 30 + Math.sin(this.time * 0.6 + f[i + 1] * 0.012) * 5;
      m[i] += (gust + Math.sin(this.time * 1.7 + m[i + 3]) * 6 - m[i]) * Math.min(1, dt * 2.2);
      m[i + 1] += (-m[i + 2] - m[i + 1]) * Math.min(1, dt * 2.5);
      let x = f[i] + m[i] * dt;
      let y = f[i + 1];
      const ny = y + m[i + 1] * dt;
      if (free) {
        f[i] = x;
        f[i + 1] = ny;
        if (ny < -8) this.remove(k);
        continue;
      }
      // 옆으로 벽에 부딪히면 멈추고 아래로만
      if (this.blocked(Math.floor(x), Math.floor(y), behind)) x = f[i];
      let landed = false;
      while (Math.floor(ny) < Math.floor(y)) {
        const cx = Math.floor(x);
        const cy = Math.floor(y);
        if (cy - 1 >= H || !this.blocked(cx, cy - 1, behind)) { y -= 1; continue; }
        const side = Math.random() < 0.5 ? -1 : 1;
        const open = (s) => !this.blocked(cx + s, cy, behind) && !this.blocked(cx + s, cy - 1, behind);
        const slide = Math.random() < 0.82 ? (open(side) ? side : open(-side) ? -side : 0) : 0;
        if (slide) { x += slide; y -= 1; continue; }
        this.settle(cx, cy);
        landed = true;
        break;
      }
      if (landed || y < -4 || x < -margin - 20 || x > W + margin + 20) { this.remove(k); continue; }
      f[i] = x;
      f[i + 1] = m[i + 1] > 0 ? ny : Math.max(ny, Math.floor(y));
    }

    // 받치던 것이 사라진 눈은 다시 떨어짐
    if (++this.tick % 3 === 0) {
      const { snow, solid } = this;
      for (let j = W; j < W * H; j++) {
        if (snow[j] && !snow[j - W] && !solid[j - W]) {
          snow[j] = 0;
          this.changed = true;
          if (Math.random() < 0.6) this.add((j % W) + 0.5, Math.floor(j / W) + 0.5, 0, -10, true);
        }
      }
    }
  }

  /** (x, y) 둘레의 눈을 쓸어 (vx, vy) 쪽으로 날림 */
  sweep(x, y, radius, vx, vy) {
    const { W, H } = this;
    for (let j = Math.max(0, Math.floor(y - radius)); j < Math.min(H, y + radius); j++) {
      for (let i = Math.max(0, Math.floor(x - radius)); i < Math.min(W, x + radius); i++) {
        if (!this.snow[j * W + i] || (i - x) ** 2 + (j - y) ** 2 > radius * radius) continue;
        this.snow[j * W + i] = 0;
        this.changed = true;
        if (Math.random() < 0.45) this.add(i + 0.5, j + 1, vx * (0.4 + Math.random() * 0.7), vy * 0.6 + 18 + Math.random() * 34, true);
      }
    }
  }
}
