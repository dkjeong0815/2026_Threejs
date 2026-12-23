// 시계 글자를 이루는 입자. 자리마다 정해진 알갱이가 있고, 숫자가 바뀌면 그 자리의 알갱이만 새 모양으로 옮겨 갑니다
import { sampleText } from './kit.js';

export const PER = 2300;
const DOTS = 480;
const SLOTS = [['0', -2.62], ['0', -1.86], [':', -1.29], ['0', -0.72], ['0', 0.04], [':', 0.61], ['0', 1.18], ['0', 1.94]].map(([c, x]) => [c, x + 0.34]);
export const COUNT = PER * 6 + DOTS * 2;

export class Digits {
  constructor(random) {
    this.random = random;
    this.p = new Float32Array(COUNT * 3);
    this.v = new Float32Array(COUNT * 3);
    this.goal = new Float32Array(COUNT * 3);
    this.out = new Float32Array(COUNT * 4);
    this.seed = Float32Array.from({ length: COUNT }, random);
    this.stiff = 1;
    this.text = '';
    this.shapes = new Map();
    for (let i = 0; i < COUNT; i++) this.p.set([(random() - 0.5) * 9, random() * 5 - 2, (random() - 0.5) * 4], i * 3);
  }

  shape(char, count, w, h) {
    const id = `${char}${count}`;
    if (!this.shapes.has(id)) this.shapes.set(id, sampleText(char, count, w, h, this.random));
    return this.shapes.get(id);
  }

  /** 'HH:MM:SS' */
  time(text) {
    let start = 0;
    for (let s = 0; s < 8; s++) {
      const char = text[s];
      const n = char === ':' ? DOTS : PER;
      if (char !== this.text[s]) {
        const pts = this.shape(char, n, 1.3, 2);
        const lively = this.text.length === 8 ? 1 : 0;
        for (let i = 0; i < n; i++) {
          const j = (start + i) * 3;
          this.goal[j] = pts[i * 2] + SLOTS[s][1];
          this.goal[j + 1] = pts[i * 2 + 1];
          this.goal[j + 2] = (this.seed[start + i] - 0.5) * 0.1;
          // 바뀌는 순간 살짝 흩날림
          this.v[j] += (this.random() - 0.5) * 2.6 * lively;
          this.v[j + 1] += (this.random() - 0.35) * 2.2 * lively;
          this.v[j + 2] += (this.random() - 0.5) * 3 * lively;
        }
      }
      start += n;
    }
    this.text = text;
    this.stiff = 1;
  }

  /** 모든 알갱이로 한 낱말을 씀 */
  word(text, power = 0) {
    const pts = sampleText(text, COUNT, 6, 2.6, this.random);
    for (let i = 0; i < COUNT; i++) {
      const k = Math.floor(this.random() * COUNT);
      const j = i * 3;
      this.goal[j] = pts[k * 2];
      this.goal[j + 1] = pts[k * 2 + 1];
      this.goal[j + 2] = (this.seed[i] - 0.5) * 0.14;
      const a = this.random() * Math.PI * 2;
      const r = power * (0.3 + this.random());
      this.v[j] += Math.cos(a) * r;
      this.v[j + 1] += Math.sin(a) * r;
      this.v[j + 2] += (this.random() - 0.5) * r;
    }
    this.text = text;
    this.stiff = 0.12; // 터진 뒤 천천히 모임
  }

  step(dt, time) {
    const { p, v, goal, out, seed } = this;
    this.stiff = Math.min(1, this.stiff + dt * 0.28);
    const k = 58 * this.stiff;
    const drag = Math.exp(-dt * (2.2 + 9 * this.stiff));
    for (let i = 0; i < COUNT; i++) {
      const s = seed[i];
      let speed = 0;
      for (let c = 0; c < 3; c++) {
        const j = i * 3 + c;
        const wobble = Math.sin(time * (0.7 + s) + s * 60 + c * 2) * 0.01;
        v[j] = (v[j] + (goal[j] + wobble - p[j]) * k * (0.6 + s * 0.8) * dt) * drag;
        p[j] += v[j] * dt;
        speed += Math.abs(v[j]);
        out[i * 4 + c] = p[j];
      }
      out[i * 4 + 3] = Math.min(1, speed * 0.3);
    }
  }
}
