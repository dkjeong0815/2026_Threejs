// 매화 가지 — 왼쪽 아래에서 뻗어 오르며 마디마다 꺾이고, 잔가지는 곧게 위로 솟습니다
import * as THREE from 'three/webgpu';

const SIDES = 9;
export function growBranch(random) {
  const position = [];
  const normal = [];
  const root = [];
  const birth = [];
  const index = [];
  const buds = []; // { p, n, t } 꽃자리, 꽃이 보는 쪽, 돋는 때
  const side = new THREE.Vector3();
  const back = new THREE.Vector3();
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  function limb(points, r0, r1, time, took, level) {
    const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
    const steps = Math.max(8, Math.round(curve.getLength() * 26));
    const base = position.length / 3;
    const d = V(0, 0, 0);
    const start = points[0];
    for (let s = 0; s <= steps; s++) {
      const k = s / steps;
      const p = curve.getPointAt(k);
      curve.getTangentAt(k, d);
      side.set(0, 0, 1).cross(d).normalize();
      back.crossVectors(side, d).normalize();
      let r = r0 + (r1 - r0) * k;
      r *= 1 + 0.13 * Math.sin(s * 0.9 + time * 40) * Math.sin(s * 0.37) + (level < 2 ? 0.16 * Math.max(0, Math.sin(s * 0.31)) ** 6 : 0); // 옹이
      if (s === steps) r *= 0.3;
      const from = s === 0 ? start : curve.getPointAt(Math.max(0, k - 0.12));
      for (let i = 0; i <= SIDES; i++) {
        const a = (i / SIDES) * Math.PI * 2;
        const rough = r * (1 + 0.09 * Math.sin(a * 3 + s * 0.8));
        const n = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(back, Math.sin(a));
        position.push(p.x + n.x * rough, p.y + n.y * rough, p.z + n.z * rough);
        normal.push(n.x, n.y, n.z);
        root.push(from.x, from.y, from.z);
        birth.push(time + took * k, 0.05);
      }
      if (s < steps) for (let i = 0; i < SIDES; i++) {
        const a = base + s * (SIDES + 1) + i;
        const b = a + SIDES + 1;
        index.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
    return { curve, at: (k) => [curve.getPointAt(k), curve.getTangentAt(k), r0 + (r1 - r0) * k, time + took * k] };
  }
  /** 꺾이며 뻗는 곁가지 */
  function shoot(p, dir, length, r, time, level) {
    const pts = [p.clone()];
    const d = dir.clone().normalize();
    const n = level === 1 ? 4 : 3;
    const q = p.clone();
    for (let i = 0; i < n; i++) {
      q.addScaledVector(d, length / n);
      pts.push(q.clone());
      d.x += (random() - 0.5) * 0.5;
      d.y += (random() - 0.35) * 0.45;
      d.z += (random() - 0.5) * 0.35;
      d.normalize();
    }
    const l = limb(pts, r, r * 0.42, time, 0.16 * length + 0.04, level);
    const count = Math.round(length * (level === 1 ? 4.2 : 6.2));
    for (let i = 0; i < count; i++) {
      const k = 0.2 + ((i + random() * 0.6) / count) * 0.8;
      const [bp, bt, br, time2] = l.at(Math.min(1, k));
      const out = V(random() - 0.5, random() * 0.9 - 0.15, random() * 0.75 + 0.15).normalize();
      out.addScaledVector(bt, -out.dot(bt) * 0.7).normalize();
      buds.push({ p: bp.clone().addScaledVector(out, br + 0.014), n: out, t: time2 });
    }
    if (level < 3) {
      const kids = level === 1 ? 3 + Math.floor(random() * 2) : random() < 0.45 ? 1 : 0;
      for (let i = 0; i < kids; i++) {
        const [cp, ct, cr, time2] = l.at(0.22 + (i / kids) * 0.66);
        const up = (i % 2 ? 1 : -1) * (0.5 + random() * 0.5);
        const cd = V(ct.x * Math.cos(up) - ct.y * Math.sin(up), ct.x * Math.sin(up) + ct.y * Math.cos(up) + 0.35, (random() - 0.5) * 0.7);
        shoot(cp, cd, length * (0.36 + random() * 0.25), Math.max(0.0085, cr * 0.62), time2, level + 1);
      }
    }
  }
  const trunk = limb([V(-5.0, -1.75, -0.2), V(-3.5, -0.75, -0.1), V(-2.75, -0.1, 0), V(-2.2, 0.22, 0.08), V(-1.55, 0.86, 0), V(-0.95, 1.0, -0.06), V(-0.35, 1.42, 0.04), V(0.35, 1.52, 0), V(1.0, 1.86, 0.05), V(1.7, 1.9, 0)], 0.135, 0.02, 0, 0.62, 0);
  for (const [k, x, y, z, length] of [[0.44, -0.25, 1, 0.12, 1.25], [0.53, 1, 0.12, 0.25, 1.35], [0.62, 0.05, 1, -0.2, 1.1], [0.7, 1, -0.22, 0.15, 1.05], [0.77, 0.3, 1, 0.12, 0.85], [0.85, 1, -0.05, 0.1, 0.75], [0.93, 0.45, 1, -0.1, 0.6]]) {
    const [p, , r, time] = trunk.at(k);
    shoot(p, V(x, y, z), length, r * 0.55, time, 1);
  }
  for (let i = 0; i < 9; i++) {
    const [p, , r, time] = trunk.at(0.58 + (i / 9) * 0.42);
    const n = V(random() - 0.5, 0.5 + random() * 0.5, 0.6).normalize();
    buds.push({ p: p.clone().addScaledVector(n, r + 0.014), n, t: time });
  }
  const end = Math.max(...birth.filter((_, i) => i % 2 === 0)) + 0.05;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('root', new THREE.Float32BufferAttribute(root, 3));
  g.setAttribute('birth', new THREE.Float32BufferAttribute(birth.map((v) => v / end), 2));
  g.setIndex(index);
  // 너무 붙은 꽃은 덜어 냄
  const kept = [];
  for (const b of buds) if (!kept.some((q) => q.p.distanceTo(b.p) < 0.105)) kept.push({ ...b, t: b.t / end });
  return { geometry: g, buds: kept };
}
