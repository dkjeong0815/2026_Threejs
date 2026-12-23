// 점묘: 밝고 어두운 그림을 만들고, 어두운 만큼 점을 찍음. 숫자의 점과 언덕의 점은 하나씩 짝을 이룸
export const TALL = 10;

export function mulberry(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

function noise2(rnd) {
  const v = Float32Array.from({ length: 4096 }, rnd);
  const at = (i, j) => v[((j & 63) << 6) | (i & 63)];
  return (x, y = 0) => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [f, g] = [x - i, y - j];
    const [s, t] = [f * f * (3 - 2 * f), g * g * (3 - 2 * g)];
    return lerp(lerp(at(i, j), at(i + 1, j), s), lerp(at(i, j + 1), at(i + 1, j + 1), s), t);
  };
}

/** 어두움 0..1을 점으로. 남은 오차를 이웃에 넘겨 점들이 고르게 떨어져 앉음 */
function dither(tone, w, h, cell, rnd) {
  const err = Float32Array.from(tone);
  const out = [];
  for (let j = 0; j < h; j++) {
    const dir = j % 2 ? -1 : 1;
    for (let n = 0; n < w; n++) {
      const i = dir > 0 ? n : w - 1 - n;
      const k = j * w + i;
      const v = err[k];
      const on = v > 0.5 + (rnd() - 0.5) * 0.5 ? 1 : 0;
      if (on) out.push((i + 0.5 + (rnd() - 0.5) * 0.85 - w / 2) * cell, (h / 2 - j - 0.5 + (rnd() - 0.5) * 0.85) * cell, tone[k]);
      const e = v - on;
      const push = (di, dj, q) => { const x = i + di * dir; if (x >= 0 && x < w && j + dj < h) err[k + di * dir + dj * w] += e * q; };
      push(1, 0, 7 / 16); push(-1, 1, 3 / 16); push(0, 1, 5 / 16); push(1, 1, 1 / 16);
    }
  }
  return out;
}

function layer(w, h, cell) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d', { willReadFrequently: true });
  c.setTransform(1 / cell, 0, 0, -1 / cell, w / 2, h / 2);
  return c;
}

/** 모래로 빚은 듯 둥근 2026 */
function numerals(wide, cell, rnd) {
  const [w, h] = [Math.round(wide / cell), Math.round(TALL / cell)];
  const c = layer(w, h, cell);
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  const tall = wide < 9;
  const rows = tall ? ['20', '26'] : ['2026'];
  const font = (s) => `700 ${s}px 'Times New Roman', 'Nimbus Roman', serif`;
  c.font = font(100);
  const size = Math.min((100 * w * 0.86) / c.measureText(rows[0]).width, (h * (tall ? 0.42 : 0.78)) / 0.68);
  c.font = font(size);
  c.fillStyle = '#fff';
  rows.forEach((t, i) => c.fillText(t, w / 2, h * (tall ? 0.42 : 0.5) + size * 0.34 + (tall ? (i - 0.5) * size * 0.76 : -h * 0.02)));
  const mask = c.getImageData(0, 0, w, h).data;
  const solid = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) solid[i] = mask[i * 4 + 3] / 255;
  // 여러 폭으로 흐려 볼록한 높이를 얻음
  const blur = (src, r) => {
    let a = src;
    for (let pass = 0; pass < 2; pass++) for (const [sx, sy, n, m] of [[1, w, w, h], [w, 1, h, w]]) {
      const b = new Float32Array(w * h);
      for (let j = 0; j < m; j++) {
        let sum = 0;
        for (let i = -r; i <= r; i++) if (i >= 0 && i < n) sum += a[j * sy + i * sx];
        for (let i = 0; i < n; i++) {
          b[j * sy + i * sx] = sum / (2 * r + 1);
          if (i + r + 1 < n) sum += a[j * sy + (i + r + 1) * sx];
          if (i - r >= 0) sum -= a[j * sy + (i - r) * sx];
        }
      }
      a = b;
    }
    return a;
  };
  const unit = 1 / cell;
  const [b1, b2, cast] = [blur(solid, Math.round(0.07 * unit)), blur(solid, Math.round(0.2 * unit)), blur(solid, Math.round(0.16 * unit))];
  const height = (k) => b1[k] * 0.45 + b2[k];
  const n = noise2(rnd);
  const tone = new Float32Array(w * h);
  const shift = Math.round(0.26 * unit);
  for (let j = 2; j < h - 2; j++) for (let i = 2; i < w - 2; i++) {
    const k = j * w + i;
    const dx = (height(k + 2) - height(k - 2)) * unit * 0.25;
    const dy = (height(k + 2 * w) - height(k - 2 * w)) * unit * 0.25;
    // 왼쪽 위에서 오는 빛
    const body = Math.min(1, Math.max(0.1, 0.56 - (dx * 0.19 + dy * 0.22) + (n(i * cell * 1.7, j * cell * 1.7) - 0.5) * 0.16));
    const ks = (j - Math.round(shift * 0.7)) * w + i - shift;
    const shade = ks > 0 ? cast[ks] * 0.24 : 0;
    tone[k] = lerp(shade, body, solid[k]);
  }
  return dither(tone, w, h, cell, rnd);
}

/** 달빛 아래 겹겹의 언덕, 나무 한 그루와 한 사람 */
function hills(wide, cell, rnd) {
  const [w, h] = [Math.round(wide / cell), Math.round(TALL / cell)];
  const n = noise2(rnd);
  const tone = new Float32Array(w * h);
  const tall = wide < 9;
  // 부드럽게 오르다 능선에서 꺾여 내리는 모래 언덕
  const dune = (x, f, p, sharp) => { const t = (((x * f + p) % 1) + 1) % 1; const c = 0.66; const up = t < c ? smooth(0, 1, t / c) : 1 - smooth(0, 1, (t - c) / (1 - c)); return lerp(up, t < c ? (t / c) ** 1.6 : ((1 - t) / (1 - c)) ** 1.35, sharp); };
  const ridges = [
    { base: -0.2, amp: 0.6, f: 0.075, p: 0.12, pale: 0.42 },
    { base: -1.05, amp: 0.95, f: 0.062, p: 0.72, pale: 0.62 },
    { base: -2.15, amp: 1.55, f: 0.05, p: 0.43, pale: 0.85 },
    { base: -3.75, amp: 1.35, f: 0.055, p: 0.02, pale: 1 },
    { base: -5.05, amp: 1.25, f: 0.047, p: 0.6, pale: 1.08 },
  ];
  const top = (k, x) => { const r = ridges[k]; return r.base + r.amp * dune(x + (n(x * 0.35 + k * 9, 3) - 0.5) * 1.3, r.f, r.p, 0.75) + (n(x * 0.9, k * 7 + 1) - 0.5) * 0.12; };
  const tops = ridges.map((_, k) => Float32Array.from({ length: w }, (_, i) => top(k, (i + 0.5 - w / 2) * cell)));
  const moon = { x: tall ? -0.95 : -wide * 0.235, y: tall ? 2.6 : 2.65, r: tall ? 0.62 : 0.86 };
  // 나무와 사람은 따로 그려 얹음
  const tx = tall ? 0.75 : wide * 0.2;
  const home = 2;
  const ty = top(home, tx) - 0.03;
  const c = layer(w, h, cell);
  const gray = (v) => `rgb(${v * 255},${v * 255},${v * 255})`;
  const limb = (x, y, a, l, t, d) => {
    const [ex, ey] = [x + Math.cos(a) * l, y + Math.sin(a) * l];
    c.strokeStyle = gray(0.95);
    c.lineCap = 'round';
    c.lineWidth = t;
    c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a + 0.2) * l * 0.5, y + Math.sin(a + 0.2) * l * 0.5, ex, ey); c.stroke();
    if (d < 5) for (const s of [-1, 1]) limb(ex, ey, a + s * (0.28 + rnd() * 0.32), l * (0.7 + rnd() * 0.14), t * 0.64, d + 1);
  };
  const S = tall ? 0.8 : 1;
  c.fillStyle = gray(0.95);
  c.beginPath(); c.moveTo(tx - 0.24 * S, ty - 0.05); c.quadraticCurveTo(tx - 0.07 * S, ty + 0.12, tx - 0.075 * S, ty + 0.75 * S); c.lineTo(tx + 0.075 * S, ty + 0.75 * S); c.quadraticCurveTo(tx + 0.09 * S, ty + 0.12, tx + 0.28 * S, ty - 0.07); c.fill();
  limb(tx, ty + 0.62 * S, 1.62, 0.52 * S, 0.14 * S, 0);
  const leaves = [];
  for (let i = 0; i < 620; i++) { // 잔잎 뭉치. 가지 사이로 하늘이 조금씩 비침
    const a = rnd() * 6.28;
    const r = rnd() ** 0.42;
    const edge = 1 + 0.16 * Math.sin(a * 5 + 1) + 0.12 * Math.sin(a * 9 + 4) + 0.1 * Math.sin(a * 2);
    const [lx, ly] = [Math.cos(a) * r * 1.2 * edge, Math.sin(a) * r * 0.86 * edge];
    if (n(lx * 3.1 + 20, ly * 3.6 + 9) < 0.17 || (ly < -0.42 && Math.abs(lx) < 0.3)) continue;
    leaves.push([tx + lx * S, ty + (1.78 + ly) * S, (0.045 + rnd() * 0.085) * S]);
  }
  leaves.sort((p, q) => p[1] - p[0] * 0.5 - q[1] + q[0] * 0.5);
  for (const [x, y, r] of leaves) { // 덩어리마다 왼쪽 위가 밝음
    const g = c.createRadialGradient(x - r * 0.45, y + r * 0.5, r * 0.05, x, y, r);
    const deep = 0.42 + 0.5 * smooth(-1, 1, (x - tx) / (1.2 * S) - (y - ty - 1.72 * S) / (0.8 * S));
    g.addColorStop(0, gray(deep * 0.4)); g.addColorStop(0.55, gray(deep * 0.85)); g.addColorStop(1, gray(Math.min(1, deep * 1.2)));
    c.fillStyle = g;
    c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
  }
  // 나무 곁에 서서 달을 보는 사람
  const px = tx - 1.5 * S;
  const py = top(home, px) - 0.02;
  c.fillStyle = c.strokeStyle = gray(1);
  const P = (dx, dy) => [px + dx * S * 1.25, py + dy * S * 1.25];
  c.lineWidth = 0.06 * S;
  for (const k of [-1, 1]) { c.beginPath(); c.moveTo(...P(k * 0.035, 0)); c.lineTo(...P(k * 0.03, 0.26)); c.stroke(); }
  c.beginPath(); c.moveTo(...P(-0.105, 0.16)); c.quadraticCurveTo(...P(-0.09, 0.47), ...P(-0.035, 0.5)); c.lineTo(...P(0.035, 0.5)); c.quadraticCurveTo(...P(0.09, 0.47), ...P(0.115, 0.16)); c.fill();
  c.beginPath(); c.arc(...P(-0.012, 0.565), 0.066 * S, 0, 7); c.fill();
  const drawn = c.getImageData(0, 0, w, h).data;

  for (let j = 0; j < h; j++) {
    const y = (h / 2 - j - 0.5) * cell;
    for (let i = 0; i < w; i++) {
      const x = (i + 0.5 - w / 2) * cell;
      const at = j * w + i;
      let v;
      let k = -1;
      for (let q = ridges.length - 1; q >= 0; q--) if (y < tops[q][i]) { k = q; break; }
      if (k < 0) { // 하늘: 달 둘레가 가장 짙고 멀어지며 비워짐
        const d = Math.hypot(x - moon.x, y - moon.y);
        const ring = 0.2 * Math.exp(-Math.max(0, d - moon.r) / 1.05) + 0.05 * Math.exp(-Math.max(0, d - moon.r) / 3.4);
        const low = 0.13 * Math.exp(-(y - tops[0][i]) / 0.55);
        v = d < moon.r ? 0.035 * smooth(0.45, 0.7, n(x * 2.4 + 5, y * 2.4)) : ring + low * (0.6 + n(x * 0.6, 40) * 0.8);
      } else {
        const r = ridges[k];
        const d = tops[k][i] - y;
        const next = k + 1 < ridges.length ? tops[k + 1][i] : -5.4;
        const gap = Math.max(0.35, tops[k][i] - next);
        const spine = x - 0.95 * d - 0.42 * Math.sin(d * 2.1 + k) + 0.42 * Math.sin(k); // 능선이 S자로 굽으며 앞으로 내려옴
        const slope = (top(k, spine + 0.09) - top(k, spine - 0.09)) / 0.18;
        const lee = 1 - smooth(-0.3, -0.02, slope); // 달을 등진 비탈
        const valley = smooth(0.05, 1, d / gap) ** 1.5 * 0.52;
        const wave = n(x * 0.9 + d * 2.1, d * 2.6 + k * 11);
        const ripple = Math.sin((d * 1.0 + 0.1 * Math.sin(x * 1.7 + k) + 0.05 * n(x * 3, d * 3)) * 34 / (0.65 + k * 0.17)) * 0.075 * smooth(0.08, 0.5, d);
        v = r.pale * (0.05 + valley + lee * (0.66 * Math.exp(-d / (0.75 + k * 0.12)) + 0.06) + (wave - 0.5) * 0.16 * smooth(0.05, 0.6, d) + ripple);
        v *= smooth(0, 0.05, d) * 0.92 + 0.08; // 능선은 한 줄 비워 둠
        if (k === home) { // 나무 그늘이 비탈을 따라 눕는다
          const [sx, sy] = [x - tx - 0.95 * S - d * 0.9, d - 0.42 * S];
          const e = (sx / (1.15 * S)) ** 2 + (sy / (0.2 * S)) ** 2 + (n(x * 5, y * 9) - 0.5) * 0.9;
          v = Math.max(v, 0.78 * smooth(1.15, 0.75, e));
        }
      }
      const a = drawn[at * 4 + 3] / 255;
      if (a) v = lerp(v, drawn[at * 4] / 255, a);
      tone[at] = Math.min(0.97, Math.max(0, v));
    }
  }
  return dither(tone, w, h, cell, rnd);
}

/** 두 그림의 점을 짝지음. 같은 세로줄에서 먼저 흘러내린 점이 아래부터 쌓임 */
export function compose(wide, seed) {
  const rnd = mulberry(seed);
  const from = numerals(wide, 0.0158, rnd);
  const to = hills(wide, 0.0198, rnd);
  const count = to.length / 3;
  const have = from.length / 3;
  const n = noise2(rnd);
  const a = Array.from({ length: count }, (_, i) => (i < have ? i : Math.floor(rnd() * have)));
  if (have > count) { for (let i = 0; i < count; i++) { const j = i + Math.floor(rnd() * (have - i)); if (j < count) [a[i], a[j]] = [a[j], a[i]]; else a[i] = j; } }
  const leave = new Float32Array(have); // 이르게 떠나는 순서: 아래에서 위로, 물줄기처럼 고르지 않게
  for (let i = 0; i < have; i++) {
    const [x, y] = [from[i * 3], from[i * 3 + 1]];
    leave[i] = y * 0.3 + n(x * 2.1, y * 0.35) * 1.15 + n(x * 7, y * 0.8 + 20) * 0.5 + rnd() * 0.16;
  }
  const lie = new Float32Array(count);
  for (let i = 0; i < count; i++) lie[i] = to[i * 3 + 1] + (rnd() - 0.5) * 0.8;
  const b = Array.from({ length: count }, (_, i) => i);
  const blur = Float32Array.from({ length: Math.max(have, count) }, () => (rnd() + rnd() - 1) * 0.8); // 세로줄의 경계가 드러나지 않게
  a.sort((p, q) => from[p * 3] + blur[p] - from[q * 3] - blur[q]);
  b.sort((p, q) => to[p * 3] + blur[p] - to[q * 3] - blur[q]);
  const columns = Math.max(12, Math.round(wide * 5));
  const dots = { count, ax: new Float32Array(count), ay: new Float32Array(count), bx: new Float32Array(count), by: new Float32Array(count), ra: new Float32Array(count), rb: new Float32Array(count), when: new Float32Array(count) };
  let o = 0;
  const key = new Float32Array(count);
  for (let k = 0; k < columns; k++) {
    const [s, e] = [Math.floor((k * count) / columns), Math.floor(((k + 1) * count) / columns)];
    const p = a.slice(s, e).sort((x, y) => leave[x] - leave[y]);
    const q = b.slice(s, e).sort((x, y) => lie[x] - lie[y]);
    for (let i = 0; i < p.length; i++, o++) {
      const extra = from.length / 3 < count ? 0.012 : 0;
      dots.ax[o] = from[p[i] * 3] + (rnd() - 0.5) * extra;
      dots.ay[o] = from[p[i] * 3 + 1] + (rnd() - 0.5) * extra;
      dots.bx[o] = to[q[i] * 3];
      dots.by[o] = to[q[i] * 3 + 1];
      dots.ra[o] = 0.0082 + from[p[i] * 3 + 2] * 0.0028 + rnd() * 0.002;
      dots.rb[o] = 0.0083 + to[q[i] * 3 + 2] * 0.0042 + rnd() * 0.0028;
      key[o] = leave[p[i]];
    }
  }
  // 처음엔 몇 알, 한창일 때 쏟아지고, 끝에 다시 몇 알
  const order = Array.from({ length: count }, (_, i) => i).sort((p, q) => key[p] - key[q]);
  order.forEach((i, r) => { dots.when[i] = 0.5 + Math.asin((2 * (r + 0.5)) / count - 1) / Math.PI; });
  return dots;
}
