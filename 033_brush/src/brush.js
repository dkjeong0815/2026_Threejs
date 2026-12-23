// 붓 — 손을 반 박자 늦게 따라오고, 빠르면 가늘고 메마르며 느리면 굵고 촉촉합니다.
import * as THREE from 'three/webgpu';

export class Brush {
  constructor() {
    this.size = 1;
    this.pen = null;
  }

  begin(x, y) {
    this.pen = { x, y, vx: 0, vy: 0, r: 0, load: 1, along: 0, seed: Math.random() * 100, side: new THREE.Vector2(0.7, 0.7), age: 0, lift: 0 };
  }
  end() {
    if (this.pen) this.pen.lift = 1e-3;
  }
  get busy() {
    return this.pen !== null;
  }

  /** 목표점(x, y)을 향해 dt만큼 움직이며 종이에 먹을 남김. unit: 화면 세로의 칸 수 */
  update(ink, renderer, x, y, dt, unit) {
    const p = this.pen;
    if (!p) return;
    const steps = 4;
    const h = dt / steps;
    for (let s = 0; s < steps; s++) {
      p.age += h;
      if (p.lift) p.lift += h;
      const from = { x: p.x, y: p.y, r: p.r, load: p.load };
      const pull = 1 - Math.exp(-h * 17);
      const nx = p.lift ? p.vx * h * Math.exp(-p.lift * 9) : (x - p.x) * pull; // 뗀 뒤에는 관성으로 조금 더 미끄러져 꼬리를 남김
      const ny = p.lift ? p.vy * h * Math.exp(-p.lift * 9) : (y - p.y) * pull;
      p.x += nx;
      p.y += ny;
      const moved = Math.hypot(nx, ny);
      if (!p.lift && h > 0) {
        p.vx += (nx / h - p.vx) * 0.35;
        p.vy += (ny / h - p.vy) * 0.35;
      }
      const speed = Math.hypot(p.vx, p.vy) / unit; // 화면 세로 / 초
      const press = Math.min(1, p.age * 5) * (p.lift ? Math.max(0, 1 - p.lift * 5.5) : 1);
      const wide = unit * 0.052 * this.size * (0.52 + 0.6 * Math.exp(-speed * 0.95)) * press;
      p.r += (Math.min(wide, 78) - p.r) * (1 - Math.exp(-h * 16));
      p.along += moved;
      const drained = Math.max(0.12, 1 - (p.along / unit) * 0.3); // 그을수록 먹이 줄어듦
      const want = Math.min(1, drained * (0.36 + 0.76 * Math.exp(-speed * 0.62)));
      p.load += (want - p.load) * (1 - Math.exp(-h * 7));
      if (moved > 0.01) {
        // 붓털은 나아가는 방향에 옆으로 늘어서되 천천히 돌아감
        const n = new THREE.Vector2(-ny / moved, nx / moved);
        if (n.dot(p.side) < 0) n.negate();
        p.side.lerp(n, 1 - Math.exp(-moved / Math.max(p.r, 4) * 1.6)).normalize();
      }
      if (p.r > 0.6) ink.stroke(renderer, from, p, p.along - moved, p.seed, p.side);
      if (p.lift > 0.2) {
        this.pen = null;
        return;
      }
    }
  }
}
