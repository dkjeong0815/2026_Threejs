// 두 은하의 만남 — 별은 서로 당기지 않고 은하 중심들의 중력만 받습니다 (Toomre & Toomre, 1972).
// 이것만으로도 스쳐 지날 때 바깥쪽 별이 길게 끌려 나와 꼬리와 다리가 생깁니다.
import * as THREE from 'three/webgpu';

export const PER = 24000; // 은하 하나의 별
export const SLOTS = 3;
const SOFT = 0.045;
const STEP = 0.016;

export class Galaxies {
  constructor() {
    const n = PER * SLOTS;
    this.position = new Float32Array(n * 3);
    this.velocity = new Float32Array(n * 3);
    this.color = new Float32Array(n * 4); // 색 + 크기
    this.cores = [];
    this.stars = PER;
    this.reset();
  }

  reset() {
    this.age = 0;
    this.owed = 0;
    this.cores = [];
    // 거의 포물선을 그리며 스치도록: 떨어진 거리 6.4, 가장 가까울 때 약 1.3
    const d = 6.4;
    const q = 1.3;
    const tangent = Math.sqrt(4 * q) / d;
    const radial = Math.sqrt(Math.max(0, 4 / d - tangent * tangent)) * 0.98;
    const p = new THREE.Vector3(d / 2, 0, 0);
    const v = new THREE.Vector3(-radial / 2, 0, -tangent / 2);
    this.add(0, p, v, new THREE.Euler(0.25, 0, 0.12), 1, 2.0);
    this.add(1, p.clone().negate(), v.clone().negate(), new THREE.Euler(-0.55, 0, 0.5), 1, 1.7);
    for (let i = PER * 2 * 3; i < this.position.length; i++) this.position[i] = 1e4; // 셋째 자리는 비워 둠
  }

  /** 자리 slot에 은하를 놓음. 원반의 별은 저마다 원 궤도로 돎 */
  add(slot, center, drift, tilt, mass, radius) {
    this.cores[slot] = { p: center.clone(), v: drift.clone(), mass };
    const q = new THREE.Quaternion().setFromEuler(tilt);
    const p = new THREE.Vector3();
    const v = new THREE.Vector3();
    const warm = new THREE.Color(1, 0.8, 0.6);
    const cool = new THREE.Color(0.62, 0.76, 1);
    const c = new THREE.Color();
    for (let i = 0; i < PER; i++) {
      const bulge = Math.random() < 0.16;
      const r = bulge ? 0.04 + Math.abs(gauss()) * 0.17 : 0.18 + (radius - 0.18) * Math.random() ** 0.8;
      // 원반에 옅은 나선팔: 두 갈래 쪽으로 별을 조금 모음
      let a = Math.random() * Math.PI * 2;
      if (!bulge) a -= Math.sin(2 * (a + Math.log(r) * 2.6)) * 0.36;
      p.set(Math.cos(a) * r, gauss() * (bulge ? r * 0.55 : 0.018 + r * 0.008), Math.sin(a) * r);
      const speed = Math.sqrt((mass * r * r) / (r * r + SOFT) ** 1.5);
      v.set(Math.sin(a), 0, -Math.cos(a)).multiplyScalar(speed);
      if (bulge) v.applyAxisAngle(p.clone().normalize(), Math.random() * 6.28);
      else v.addScaledVector(p, gauss() * 0.012);
      p.applyQuaternion(q).add(center);
      v.applyQuaternion(q).add(drift);
      const k = slot * PER + i;
      this.position.set([p.x, p.y, p.z], k * 3);
      this.velocity.set([v.x, v.y, v.z], k * 3);
      const far = THREE.MathUtils.smoothstep(r / radius, 0.05, 0.75);
      c.copy(warm).lerp(cool, far).multiplyScalar((0.35 + Math.random() * 0.65) * (bulge ? 0.55 : 1));
      const giant = Math.random() < 0.012 ? 2.4 : 1;
      this.color.set([c.r * giant, c.g * giant, c.b * giant, giant > 1 ? 1.7 : 0.7 + Math.random() * 0.5], k * 4);
    }
    this.fresh = true;
  }

  update(dt) {
    this.age += dt;
    this.owed = Math.min(this.owed + dt, STEP * 5);
    while (this.owed >= STEP) {
      this.owed -= STEP;
      this.step(STEP);
    }
  }

  step(h) {
    const cores = this.cores;
    for (const a of cores) {
      for (const b of cores) {
        if (a === b) continue;
        const d = b.p.clone().sub(a.p);
        const r2 = d.lengthSq();
        a.v.addScaledVector(d, (b.mass * h) / (r2 + 0.12) ** 1.5);
        // 가까이 스치면 별들과 뒤섞이며 속도를 잃어 끝내 하나로 합쳐짐
        a.v.addScaledVector(b.v.clone().sub(a.v), 0.11 * h * Math.exp(-r2 / 1.6));
      }
    }
    for (const c of cores) c.p.addScaledVector(c.v, h);
    const { position: x, velocity: v } = this;
    const n = cores.length;
    const cx = cores.map((c) => c.p.x);
    const cy = cores.map((c) => c.p.y);
    const cz = cores.map((c) => c.p.z);
    const cm = cores.map((c) => c.mass * h);
    for (let s = 0; s < n; s++) {
      const end = (s * PER + this.stars) * 3;
      for (let i = s * PER * 3; i < end; i += 3) {
        const px = x[i];
        const py = x[i + 1];
        const pz = x[i + 2];
        let ax = 0;
        let ay = 0;
        let az = 0;
        for (let k = 0; k < n; k++) {
          const dx = cx[k] - px;
          const dy = cy[k] - py;
          const dz = cz[k] - pz;
          const r2 = dx * dx + dy * dy + dz * dz + SOFT;
          const f = cm[k] / (r2 * Math.sqrt(r2));
          ax += dx * f;
          ay += dy * f;
          az += dz * f;
        }
        v[i] += ax;
        v[i + 1] += ay;
        v[i + 2] += az;
        x[i] = px + v[i] * h;
        x[i + 1] = py + v[i + 1] * h;
        x[i + 2] = pz + v[i + 2] * h;
      }
    }
  }
}

function gauss() {
  return Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(Math.random() * Math.PI * 2);
}
