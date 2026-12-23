// 도미노 줄 — 앞 도미노의 윗모서리가 닿으면 다음 것이 넘어가고, 끝내 서로 기대어 멎습니다
import * as THREE from 'three/webgpu';

export const MAX = 420;
export const SIZE = { w: 0.3, h: 0.62, t: 0.075 };
const GRAVITY = 34;

export class Chain {
  constructor() {
    this.angle = new Float32Array(MAX);
    this.speed = new Float32Array(MAX);
    this.grow = new Float32Array(MAX);
    this.places = [];
    this.falling = false;
    this.standing = -1; // 다시 세우는 중이면 지난 시간
  }

  /** 점들을 지나는 매끄러운 길 위에 pitch 간격으로 세움 */
  lay(points, pitch) {
    const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
    curve.arcLengthDivisions = Math.min(4000, points.length * 24);
    const length = curve.getLength();
    const n = Math.min(MAX, Math.floor(length / pitch) + 1);
    this.pitch = pitch;
    this.places = Array.from({ length: n }, (_, i) => {
      const s = Math.min(1, (i * pitch) / length);
      const p = curve.getPointAt(s);
      const d = curve.getTangentAt(s);
      return { x: p.x, z: p.z, yaw: Math.atan2(d.x, d.z) };
    });
    this.angle.fill(0);
    this.speed.fill(0);
    this.grow.fill(0);
    this.age = 0;
    this.falling = false;
    this.standing = -1;
    this.touch = Math.asin(Math.min(0.95, (pitch - SIZE.t) / SIZE.h)); // 다음 도미노에 닿는 각도
    this.rest = Math.acos(Math.min(0.95, SIZE.t / pitch)); // 다 넘어져 기댄 각도
  }

  push(i, speed = 2.2) {
    if (this.standing >= 0 || this.age < 0.2) return;
    this.speed[i] = Math.max(this.speed[i], speed);
    this.angle[i] = Math.max(this.angle[i], 0.02);
    this.falling = true;
  }

  stand() {
    if (this.standing < 0) this.standing = 0;
    this.falling = false;
  }

  /** @returns 'down' 모두 쓰러져 멎음 | 'up' 모두 다시 섬 */
  update(dt) {
    const n = this.places.length;
    const { angle, speed, grow } = this;
    this.age += dt;
    for (let i = 0; i < n; i++) grow[i] = THREE.MathUtils.clamp((this.age - i * 0.004) / 0.45, 0, 1);
    if (this.standing >= 0) {
      this.standing += dt;
      let left = 0;
      for (let i = 0; i < n; i++) {
        // 마지막 것부터 물결처럼 일어섬
        if (this.standing > (n - 1 - i) * 0.007) angle[i] *= Math.exp(-dt * 6);
        if (angle[i] < 0.002) angle[i] = 0;
        else left++;
        speed[i] = 0;
      }
      if (left) return null;
      this.standing = -1;
      return 'up';
    }
    if (!this.falling) return null;
    let moving = 0;
    const steps = 4;
    const h = dt / steps;
    for (let k = 0; k < steps; k++) {
      moving = 0;
      for (let i = 0; i < n; i++) {
        if (angle[i] <= 0) continue;
        speed[i] = Math.min(speed[i] + Math.sin(angle[i]) * GRAVITY * h, 9);
        let a = angle[i] + speed[i] * h;
        const last = i === n - 1;
        if (!last && a > this.touch) {
          if (angle[i + 1] < 0.02) {
            angle[i + 1] = 0.02;
            speed[i + 1] = Math.max(speed[i + 1], speed[i] * 0.7, 4.6);
          }
          // 앞의 것이 기울어진 만큼만 더 기울 수 있음
          const limit = this.touch + (this.rest - this.touch) * Math.min(1, angle[i + 1] / this.rest);
          if (a > limit) {
            a = Math.max(angle[i], limit);
            speed[i] = Math.min(speed[i], speed[i + 1]);
          }
        }
        const end = last ? Math.PI / 2 : this.rest;
        if (a >= end) {
          a = end;
          speed[i] = 0;
        } else moving++;
        angle[i] = a;
      }
    }
    if (moving) return null;
    this.falling = false;
    return 'down';
  }
}
