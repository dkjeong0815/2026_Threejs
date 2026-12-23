// 붓질을 띠 모양 그물로 바꿈. 각 붓질은 몇 번째 종소리에 그려질지(layer)를 함께 지님
import * as THREE from 'three/webgpu';

export const mulberry = (a) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

export function createBrush(random) {
  const pos = [];
  const a = []; // 길이, 옆, 0..1, 종류
  const b = []; // 먹, 물, 마른 정도, layer
  const c = []; // 씨앗
  const index = [];
  const push = (x, y, A, B, s) => { pos.push(x, y, 0); a.push(...A); b.push(...B); c.push(s); return pos.length / 3 - 1; };

  function spline(pts, step) {
    if (pts.length < 3) pts = [pts[0], [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2], pts[1]];
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [p0, p1, p2, p3] = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[Math.min(pts.length - 1, i + 2)]];
      const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
      for (let j = 0; j < n; j++) {
        const t = j / n;
        out.push([0, 1].map((k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t ** 3)));
      }
    }
    out.push(pts.at(-1));
    return out;
  }

  return {
    random,
    /** 획. press(0..1)는 자리마다의 굵기 비율 */
    stroke(layer, pts, width, ink, { wet = 0.5, dry = 0.35, press = (t) => Math.sin(Math.PI * Math.min(1, t * 0.94 + 0.06)) ** 0.55, step = 0.07 } = {}) {
      const line = spline(pts, Math.min(step, Math.max(0.02, width * 1.5)));
      const seed = random() * 97;
      let d = 0;
      const total = line.reduce((s, p, i) => s + (i ? Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) : 0), 0) || 1;
      let last = null;
      line.forEach((p, i) => {
        const q = line[Math.max(0, i - 1)];
        const r = line[Math.min(line.length - 1, i + 1)];
        const l = Math.hypot(r[0] - q[0], r[1] - q[1]) || 1;
        const [nx, ny] = [-(r[1] - q[1]) / l, (r[0] - q[0]) / l];
        if (i) d += Math.hypot(p[0] - q[0], p[1] - q[1]);
        const t = d / total;
        const h = Math.max(0.004, (width / 2) * press(t));
        const k = push(p[0] + nx * h, p[1] + ny * h, [d, 1, t, 0], [ink, wet, dry, layer], seed);
        push(p[0] - nx * h, p[1] - ny * h, [d, -1, t, 0], [ink, wet, dry, layer], seed);
        if (last !== null) index.push(last, last + 1, k, last + 1, k + 1, k);
        last = k;
      });
    },
    dab(layer, x, y, w, h, ink, o = {}) { // 붓끝으로 한 번 찍음
      const t = o.turn ?? 0;
      const [dx, dy] = [Math.cos(t) * w * 0.5, Math.sin(t) * w * 0.5];
      this.stroke(layer, [[x - dx, y - dy], [x, y + (o.arch ?? 0)], [x + dx, y + dy]], h, ink, { wet: 0.6, dry: 0.1, press: (k) => Math.sin(Math.PI * k) ** 0.5, ...o });
    },
    geometry() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('along', new THREE.Float32BufferAttribute(a, 4));
      g.setAttribute('ink', new THREE.Float32BufferAttribute(b, 4));
      g.setAttribute('seed', new THREE.Float32BufferAttribute(c, 1));
      g.setIndex(index);
      return g;
    },
  };
}
