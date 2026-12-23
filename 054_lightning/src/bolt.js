// 번개의 길 — 두 점 사이를 거듭 반으로 나눠 옆으로 흔들고, 군데군데 가는 가지를 냅니다
import * as THREE from 'three/webgpu';

const POINTS = 2600;

export class Bolt {
  constructor() {
    this.geometry = new THREE.BufferGeometry();
    this.position = new THREE.BufferAttribute(new Float32Array(POINTS * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.info = new THREE.BufferAttribute(new Float32Array(POINTS * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage); // 옆 -1..1, 닿는 때, 밝기
    this.index = new THREE.BufferAttribute(new Uint32Array(POINTS * 6), 1).setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('position', this.position);
    this.geometry.setAttribute('info', this.info);
    this.geometry.setIndex(this.index);
    this.geometry.setDrawRange(0, 0);
  }

  strike(x0, y0, x1, y1) {
    this.n = 0;
    this.k = 0;
    this.branch(x0, y0, x1, y1, 0.19, 7, 1, 0, 1, 0);
    this.position.needsUpdate = this.info.needsUpdate = this.index.needsUpdate = true;
    this.geometry.setDrawRange(0, this.k);
  }

  branch(x0, y0, x1, y1, shake, levels, power, from, to, depth) {
    let line = [[x0, y0], [x1, y1]];
    let size = Math.hypot(x1 - x0, y1 - y0) * shake;
    for (let l = 0; l < levels; l++) {
      const next = [line[0]];
      for (let i = 1; i < line.length; i++) {
        const [ax, ay] = line[i - 1];
        const [bx, by] = line[i];
        const dx = bx - ax;
        const dy = by - ay;
        const d = Math.hypot(dx, dy) || 1;
        const s = (Math.random() - 0.5) * size;
        next.push([(ax + bx) / 2 - (dy / d) * s, (ay + by) / 2 + (dx / d) * s], line[i]);
      }
      line = next;
      size *= 0.54;
    }
    const n = line.length;
    if (this.n + n > POINTS) return;
    for (let i = 0; i < n; i++) {
      const [ax, ay] = line[Math.max(0, i - 1)];
      const [bx, by] = line[Math.min(n - 1, i + 1)];
      const d = Math.hypot(bx - ax, by - ay) || 1;
      const s = i / (n - 1);
      const level = power * (depth ? 1 - s * 0.85 : 1 - s * 0.15);
      const w = 0.012 + 0.05 * level;
      const v = this.n + i;
      for (const side of [-1, 1]) {
        const j = v * 2 + (side > 0 ? 1 : 0);
        this.position.setXYZ(j, line[i][0] - ((by - ay) / d) * w * side, line[i][1] + ((bx - ax) / d) * w * side, 0);
        this.info.setXYZ(j, side, from + (to - from) * s, level);
      }
      if (i) {
        const a = (v - 1) * 2;
        this.index.array.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], this.k);
        this.k += 6;
      }
    }
    this.n += n;
    if (depth > 2) return;
    // 가지: 내려가는 방향에서 비스듬히 갈라짐
    const count = depth ? 1 + Math.floor(Math.random() * 2) : 6 + Math.floor(Math.random() * 3);
    const heading = Math.atan2(y1 - y0, x1 - x0);
    const length = Math.hypot(x1 - x0, y1 - y0);
    for (let c = 0; c < count; c++) {
      const s = 0.08 + Math.random() * 0.74;
      const [px, py] = line[Math.floor(s * (n - 1))];
      const a = heading + (Math.random() < 0.5 ? -1 : 1) * (0.35 + Math.random() * 0.55);
      const r = length * (0.16 + Math.random() * 0.26) * (1.1 - s * 0.5);
      const start = from + (to - from) * s;
      this.branch(px, py, px + Math.cos(a) * r, py + Math.sin(a) * r, 0.22, 5 - depth, power * (0.3 + Math.random() * 0.22), start, Math.min(1, start + 0.35), depth + 1);
    }
  }
}
