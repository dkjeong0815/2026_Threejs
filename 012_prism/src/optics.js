// 빛의 경로 — 삼각 프리즘(2차원 단면)에서 파장마다 스넬 법칙으로 굴절 · 전반사를 계산합니다.
//
// 굴절률은 코시(Cauchy) 식 n(λ) = A + B / λ²  (λ는 마이크로미터). 실제 유리(B ≈ 0.004)보다
// 분산 B를 크게 잡아 무지개가 눈에 띄게 펼쳐지도록 과장했습니다.

export const LAMBDA_MIN = 0.39;
export const LAMBDA_MAX = 0.70;

/** 파장 → RGB (근사, 0..1) */
export function wavelengthRGB(um) {
  const w = um * 1000;
  let r = 0, g = 0, b = 0;
  if (w < 440) { r = -(w - 440) / 50; b = 1; }
  else if (w < 490) { g = (w - 440) / 50; b = 1; }
  else if (w < 510) { g = 1; b = -(w - 510) / 20; }
  else if (w < 580) { r = (w - 510) / 70; g = 1; }
  else if (w < 645) { r = 1; g = -(w - 645) / 65; }
  else { r = 1; }
  // 가시광 양 끝은 어둡게
  const f = w < 420 ? 0.35 + (0.65 * (w - 390)) / 30 : w > 660 ? 0.35 + (0.65 * (700 - w)) / 40 : 1;
  return [r * f, g * f, b * f];
}

/** 무지개 7색 띠 (빨주노초파남보) */
const BANDS = [
  [0.62, [1.0, 0.08, 0.05]],
  [0.59, [1.0, 0.45, 0.0]],
  [0.57, [1.0, 0.92, 0.0]],
  [0.495, [0.1, 1.0, 0.15]],
  [0.45, [0.05, 0.35, 1.0]],
  [0.425, [0.28, 0.1, 0.9]],
  [0.0, [0.55, 0.05, 0.85]],
];
export function bandRGB(um) {
  for (const [from, rgb] of BANDS) if (um >= from) return rgb;
  return BANDS[BANDS.length - 1][1];
}

/**
 * 파장 샘플들과 색. 모든 색을 더하면 흰색(1,1,1)이 되도록 채널별로 맞춥니다.
 * @param {number} count
 * @param {'smooth'|'bands'} mode
 */
export function spectrum(count, mode) {
  const out = [];
  const sum = [0, 0, 0];
  for (let i = 0; i < count; i++) {
    const um = LAMBDA_MIN + ((i + 0.5) / count) * (LAMBDA_MAX - LAMBDA_MIN);
    const rgb = mode === 'bands' ? bandRGB(um) : wavelengthRGB(um);
    out.push({ um, rgb: [...rgb] });
    sum[0] += rgb[0]; sum[1] += rgb[1]; sum[2] += rgb[2];
  }
  for (const s of out) for (let c = 0; c < 3; c++) s.rgb[c] /= sum[c];
  return out;
}

export function refractiveIndex(um, dispersion) {
  return 1.45 + dispersion / (um * um);
}

// ---- 2차원 벡터 도우미 ----------------------------------------------------------
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];

/** 정삼각형 꼭짓점 (반시계 방향), 중심 c, 한 변 L, 회전 θ (0이면 꼭짓점이 위) */
export function triangle(c, L, theta) {
  const R = L / Math.sqrt(3);
  const pts = [];
  for (let k = 0; k < 3; k++) {
    const a = Math.PI / 2 + theta + (k * 2 * Math.PI) / 3;
    pts.push([c[0] + R * Math.cos(a), c[1] + R * Math.sin(a)]);
  }
  return pts;
}

/** 삼각형 변들: 시작점, 끝점, 바깥쪽 법선 */
export function edges(tri) {
  return tri.map((p, i) => {
    const q = tri[(i + 1) % 3];
    const dx = q[0] - p[0];
    const dy = q[1] - p[1];
    const len = Math.hypot(dx, dy);
    return { p, q, n: [dy / len, -dx / len] };
  });
}

/** 광선 p + t·d 이 변 e 와 만나는 t (없으면 Infinity) */
function hitEdge(p, d, e) {
  const ex = e.q[0] - e.p[0];
  const ey = e.q[1] - e.p[1];
  const den = d[0] * ey - d[1] * ex;
  if (Math.abs(den) < 1e-9) return Infinity;
  const wx = e.p[0] - p[0];
  const wy = e.p[1] - p[1];
  const t = (wx * ey - wy * ex) / den;
  const s = (wx * d[1] - wy * d[0]) / den;
  return t > 1e-5 && s >= 0 && s <= 1 ? t : Infinity;
}

/** 굴절 (eta = n1/n2). 전반사면 null */
function refract(d, n, eta) {
  const cosi = -dot(n, d);
  const k = 1 - eta * eta * (1 - cosi * cosi);
  if (k < 0) return null;
  const a = eta * cosi - Math.sqrt(k);
  return [eta * d[0] + a * n[0], eta * d[1] + a * n[1]];
}
function reflect(d, n) {
  const k = 2 * dot(d, n);
  return [d[0] - k * n[0], d[1] - k * n[1]];
}

/**
 * 광선 하나를 따라가며 선분 목록을 돌려줍니다.
 * @returns {{segments: Array<{a:number[], b:number[], inside:boolean, weight:number}>, firstHit: object|null}}
 */
export function trace(origin, dir, edgeList, n, farLength = 40, maxBounces = 6) {
  const segments = [];
  let p = origin;
  let d = dir;
  let inside = false;
  let weight = 1;
  let firstHit = null;
  for (let bounce = 0; bounce < maxBounces; bounce++) {
    let best = Infinity;
    let edge = null;
    for (const e of edgeList) {
      const t = hitEdge(p, d, e);
      if (t < best) { best = t; edge = e; }
    }
    if (!edge) {
      segments.push({ a: p, b: [p[0] + d[0] * farLength, p[1] + d[1] * farLength], inside, weight });
      break;
    }
    const hit = [p[0] + d[0] * best, p[1] + d[1] * best];
    segments.push({ a: p, b: hit, inside, weight });
    const normal = inside ? [-edge.n[0], -edge.n[1]] : edge.n;
    if (!firstHit) firstHit = { point: hit, dir: d, normal };
    const t = refract(d, normal, inside ? n : 1 / n);
    if (t) {
      const len = Math.hypot(t[0], t[1]);
      d = [t[0] / len, t[1] / len];
      inside = !inside;
      weight *= 0.96; // 면을 지날 때 조금 반사되어 잃는 빛
    } else {
      d = reflect(d, normal); // 전반사: 빛을 잃지 않음
    }
    p = hit;
  }
  return { segments, firstHit };
}

export { reflect };
