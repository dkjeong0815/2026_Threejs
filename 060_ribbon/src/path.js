// 리본이 지나가는 길: 화면 밖 → 바닥을 스치며 → 원뿔을 감고 올라 꼭대기까지
import * as THREE from 'three/webgpu';

export const HEIGHT = 4.05;
const TURNS = 6.6;
const RADIUS = 1.5;
const BASE = 0.34;
const STEP = 0.02;

export function createPath() {
  const points = [];
  const widths = []; // 폭이 놓이는 방향
  const spiral = (f, p, w) => {
    const a = -1.15 - f * TURNS * Math.PI * 2;
    const wave = Math.sin(a * 1.7) * 0.6 + Math.sin(a * 2.9 + 1) * 0.4;
    const r = RADIUS * (1 - f) ** 0.92 * (1 + 0.075 * wave) + 0.035;
    p.set(Math.cos(a) * r, BASE + f * (HEIGHT - BASE) + 0.045 * Math.sin(a * 2.3) * (1 - f), -Math.sin(a) * r);
    // 원뿔의 비탈을 따라 눕고, 물결치듯 안팎으로 기울어짐
    const lean = -0.36 + 0.5 * Math.sin(a * 1.35 + 0.6) * (1 - f * 0.5);
    w.set(Math.cos(a) * Math.sin(lean), Math.cos(lean), -Math.sin(a) * Math.sin(lean));
  };
  // 바닥을 지나오는 길
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const wa = new THREE.Vector3();
  const wb = new THREE.Vector3();
  spiral(0, a, wa);
  spiral(0.004, b, wb);
  const dir = b.clone().sub(a).normalize();
  const from = (d, y) => a.clone().addScaledVector(dir, -d).setY(y);
  const lead = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-62, 1.6, -1.5), new THREE.Vector3(-30, 1.4, -0.5), new THREE.Vector3(-14, 1.3, 0.6), new THREE.Vector3(-8.5, 1.05, 1.5), new THREE.Vector3(-5.6, 0.34, 2.35),
    new THREE.Vector3(-3.7, 0.5, 2.0), new THREE.Vector3(-2.2, 0.2, 2.55), from(0.9, 0.24), from(0.3, 0.3), a.clone(),
  ], false, 'centripetal');
  const n1 = 3000;
  const length = lead.getLength();
  for (let i = 0; i < n1; i++) {
    const t = i / n1;
    const p = lead.getPointAt(t);
    const left = (1 - t) * length;
    const k = THREE.MathUtils.smoothstep(left, 0, 2.4);
    const roll = 1.15 + Math.sin(left * 1.25) * 0.75;
    const side = lead.getTangentAt(t).cross(new THREE.Vector3(0, 1, 0)).normalize();
    points.push(p);
    widths.push(wa.clone().lerp(new THREE.Vector3(0, Math.cos(roll), 0).addScaledVector(side, -Math.sin(roll)), k).normalize());
  }
  for (let i = 0; i <= 7000; i++) {
    const p = new THREE.Vector3();
    const w = new THREE.Vector3();
    spiral(i / 7000, p, w);
    points.push(p);
    widths.push(w);
  }
  // 같은 간격으로 다시 나눔
  const far = [0];
  for (let i = 1; i < points.length; i++) far.push(far[i - 1] + points[i].distanceTo(points[i - 1]));
  const total = far.at(-1);
  const count = Math.floor(total / STEP) + 1;
  const data = new Float32Array(count * 6);
  for (let i = 0, k = 0; i < count; i++) {
    const d = i * STEP;
    while (k < far.length - 2 && far[k + 1] < d) k++;
    const t = (d - far[k]) / Math.max(1e-6, far[k + 1] - far[k]);
    a.lerpVectors(points[k], points[k + 1], t);
    wa.lerpVectors(widths[k], widths[k + 1], t).normalize();
    data.set([a.x, a.y, a.z, wa.x, wa.y, wa.z], i * 6);
  }
  const start = far[n1];
  return {
    total,
    winding: total - start, // 감기는 부분의 길이
    at(d, out) {
      const x = Math.min(count - 1.001, Math.max(0, d / STEP));
      const i = Math.floor(x) * 6;
      const t = x - Math.floor(x);
      for (let c = 0; c < 6; c++) out[c] = data[i + c] + (data[i + 6 + c] - data[i + c]) * t;
    },
  };
}
