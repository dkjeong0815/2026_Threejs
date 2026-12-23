// 눈 결정이 자라는 계산 (별도 스레드)
// 수증기가 퍼지다가 얼음 가장자리에 붙고, 녹고, 어는 과정을 육각 격자에서 되풀이합니다 (Gravner–Griffeath 모형)
// 여섯 방향과 좌우가 같으므로 1/12 조각만 계산합니다
import { DataUtils } from 'three';
import { RECIPES } from './recipes.js';

const N = 300; // 가운데에서 끝까지의 칸 수
const SIZE = 1024; // 1/4 조각 그림의 크기
const mulberry = (a) => () => {
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// ---- 격자: 칸은 거리 i 순서로 늘어놓아, 자란 만큼만 계산할 수 있게 함 ----
const start = new Int32Array(N + 2);
for (let i = 0; i <= N; i++) start[i + 1] = start[i] + (i >> 1) + 1;
const M = start[N + 1];
const fold = (q, r) => {
  const x = Math.abs(q);
  const y = Math.abs(r);
  const z = Math.abs(q + r);
  const i = Math.max(x, y, z);
  if (i > N) return -1;
  return start[i] + Math.min(x, y, z);
};
const near = new Int32Array(M * 6);
const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
for (let i = 0; i <= N; i++) {
  for (let j = 0; j <= i >> 1; j++) DIRS.forEach(([a, b], k) => { near[(start[i] + j) * 6 + k] = fold(i + a, b - j); });
}

// ---- 날씨: 자라는 동안 온도와 습도가 바뀌면 판 → 가지 → 잎으로 모습이 달라짐 ----
// 골라 둔 날씨를 조금씩 흔들고, 때로는 끝자락을 다른 날씨와 바꿔 매번 새 모양을 만듦
function weather(random) {
  const pick = () => RECIPES[Math.floor(random() * RECIPES.length)];
  const [rho, ...stages] = pick();
  const other = pick();
  const shake = (v, k) => v * (1 + (random() - 0.5) * k);
  const plan = stages.map((stage, i) => {
    const [, beta, alpha, theta, kappa, mu] = i === 4 && random() < 0.5 ? other[5] : stage;
    return [stage[0] * (i ? shake(1, 0.08) : 1), { beta: shake(beta, 0.05), alpha: shake(alpha, 0.1), theta: shake(theta, 0.1), kappa: shake(kappa, 0.1), mu: shake(mu, 0.1), gamma: 0.00005 }];
  });
  return { rho: shake(rho, 0.02), at: (r) => { let k = 4; while (r < plan[k][0]) k--; return plan[k][1]; } };
}

function grow(sky, budget) {
  const { rho, at } = sky;
  const ice = new Uint8Array(M);
  const when = new Float32Array(M).fill(1e9); // 언 시각
  const far = []; // 시각마다의 크기
  const water = new Float32Array(M);
  const mass = new Float32Array(M);
  let vapour = new Float32Array(M).fill(rho);
  let next = new Float32Array(M).fill(rho);
  ice[0] = 1;
  mass[0] = 1;
  vapour[0] = 0;
  when[0] = 0;
  let reach = 0;
  let s = 0;
  let checked = false;
  const goal = Math.floor(N * 0.86);
  while (reach < goal && s < budget) {
    s++;
    const p = at(reach / goal);
    const end = start[Math.min(N, Math.floor(reach * 1.32) + 34) + 1];
    for (let k = 0; k < end; k++) {
      if (ice[k]) { next[k] = 0; continue; }
      const self = vapour[k];
      let sum = self;
      for (let m = k * 6; m < k * 6 + 6; m++) { const n = near[m]; sum += n < 0 ? rho : ice[n] ? self : vapour[n]; }
      next[k] = sum / 7;
    }
    [vapour, next] = [next, vapour];
    const frozen = [];
    const edge = start[Math.min(N, reach + 1) + 1];
    for (let k = 0; k < edge; k++) {
      if (ice[k]) continue;
      let n = 0;
      let around = vapour[k];
      for (let m = k * 6; m < k * 6 + 6; m++) { const q = near[m]; if (q >= 0) { n += ice[q]; around += vapour[q]; } }
      if (!n) continue;
      const v = vapour[k];
      around -= v;
      water[k] += (1 - p.kappa) * v;
      mass[k] += p.kappa * v;
      vapour[k] = 0;
      const w = water[k];
      if (n > 3 || (n < 3 ? w >= p.beta : w >= 1 || (around < p.theta && w >= p.alpha))) frozen.push(k);
      else {
        vapour[k] = p.mu * w + p.gamma * mass[k];
        water[k] = w * (1 - p.mu);
        mass[k] *= 1 - p.gamma;
      }
    }
    for (const k of frozen) {
      ice[k] = 1;
      mass[k] += water[k];
      when[k] = s;
      while (k >= start[reach + 1]) reach++;
    }
    far[s] = reach;
    // 육각판으로 꽉 차 버리면 그만둠
    if (frozen.length && reach > N * 0.36 && !checked) {
      checked = true;
      let sum = 0;
      for (let k = 0; k < start[reach + 1]; k++) sum += ice[k];
      if (sum / start[reach + 1] > 0.8) break;
    }
  }
  return { ice, when, mass, far, steps: s, reach, done: reach >= goal };
}

/** 칸 → 매끈한 그림. 높이 · 있음 · 언 시각 · 가장자리까지의 거리 */
function paint(g, random) {
  const { ice, when, mass, far, steps, reach } = g;
  const time = new Float32Array(M);
  for (let k = 0; k < M; k++) if (ice[k]) time[k] = when[k] === 0 ? 0 : 0.9 * (far[when[k]] / reach) + 0.1 * (when[k] / steps);
  // 가장자리까지의 거리
  const depth = new Float32Array(M);
  let ring = [];
  for (let k = 0; k < M; k++) if (!ice[k]) ring.push(k);
  const seen = Uint8Array.from(ice, (v) => 1 - v);
  for (let d = 1; ring.length; d++) {
    const inner = [];
    for (const k of ring) for (let m = k * 6; m < k * 6 + 6; m++) {
      const n = near[m];
      if (n >= 0 && !seen[n]) { seen[n] = 1; depth[n] = d; inner.push(n); }
    }
    ring = inner;
  }
  // 자라다 멈칫한 자리마다 남는 가는 골
  const marks = Array.from({ length: 26 }, () => [random(), 0.0022 + random() * 0.003, (random() < 0.6 ? -1 : 1) * (0.1 + random() * 0.22)]);
  const relief = new Float32Array(M);
  for (let k = 0; k < M; k++) {
    if (!ice[k]) continue;
    let h = (mass[k] / (mass[k] + 1.1)) * 0.9;
    for (const [at, w, a] of marks) { const x = (time[k] - at) / w; if (x * x < 9) h += a * Math.exp(-x * x); }
    relief[k] = h;
  }
  const out = new Uint16Array(SIZE * SIZE * 4);
  const cell = (reach * 1.04) / SIZE;
  const half = DataUtils.toHalfFloat;
  const S3 = Math.sqrt(3) / 2;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const X = (x + 0.5) * cell;
      const Y = (y + 0.5) * cell;
      const r = Y / S3;
      const q = X - r / 2;
      const q0 = Math.round(q);
      const r0 = Math.round(r);
      let W = 0;
      let on = 0;
      let h = 0;
      let t = 0;
      let d = 0;
      for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) {
        const dq = q0 + a - q;
        const dr = r0 + b - r;
        const e = dq * dq + dr * dr + dq * dr;
        if (e > 8) continue;
        const w = Math.exp(-e * 0.6);
        W += w;
        const k = fold(q0 + a, r0 + b);
        if (k < 0 || !ice[k]) continue;
        on += w;
        h += w * relief[k];
        t += w * time[k];
        d += w * depth[k];
      }
      const o = (y * SIZE + x) * 4;
      out[o] = half(h / W);
      out[o + 1] = half(on / W);
      out[o + 2] = half(on > 1e-4 ? t / on : 1);
      out[o + 3] = half(d / W);
    }
  }
  return out;
}

self.onmessage = ({ data: seed }) => {
  for (let k = 0; ; k++) {
    const random = mulberry(seed * 977 + k * 31);
    const g = grow(weather(random), 9500);
    let area = 0;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= i >> 1; j++) area += g.ice[start[i] + j] * (j === 0 || 2 * j === i ? 6 : 12);
    area /= 3 * g.reach * g.reach;
    if ((!g.done || area < 0.3 || area > 0.76) && k < 6) continue; // 너무 앙상하거나 밋밋하면 다시
    const pixels = paint(g, random);
    self.postMessage({ seed, pixels, size: SIZE, area, tries: k + 1, steps: g.steps }, [pixels.buffer]);
    return;
  }
};
