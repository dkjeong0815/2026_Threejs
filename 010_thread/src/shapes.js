// 실이 엉켜 만드는 형태 — 매개변수 곡선을 호 길이 기준으로 다시 샘플링합니다.
const TAU = Math.PI * 2;

const CURVES = {
  circle: { name: '원', closed: true, f: (t) => [Math.cos(t * TAU) * 2.4, Math.sin(t * TAU) * 2.4] },
  heart: {
    name: '하트',
    closed: true,
    f: (t) => {
      const a = t * TAU;
      const x = 16 * Math.sin(a) ** 3;
      const y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a);
      return [x * 0.165, y * 0.165 + 0.35];
    },
  },
  infinity: {
    name: '∞',
    closed: true,
    f: (t) => {
      const a = t * TAU;
      const d = 1 + Math.sin(a) ** 2;
      return [(3.4 * Math.cos(a)) / d, (3.4 * Math.sin(a) * Math.cos(a)) / d];
    },
  },
  star: {
    name: '별',
    closed: true,
    f: (t) => {
      // 꼭짓점 10개(바깥 · 안쪽 번갈아)를 직선으로 이은 다섯 꼭지 별
      const k = t * 10;
      const i = Math.floor(k) % 10;
      const u = k - Math.floor(k);
      const v = (j) => {
        const r = j % 2 === 0 ? 2.8 : 1.15;
        const a = Math.PI / 2 + (j * TAU) / 10;
        return [Math.cos(a) * r, Math.sin(a) * r - 0.15];
      };
      const p = v(i);
      const q = v(i + 1);
      return [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u];
    },
  },
  spiral: {
    name: '나선',
    closed: false,
    f: (t) => {
      const turns = 3.6;
      const a = t * turns * TAU;
      const r = 0.18 + t * 2.7;
      return [Math.cos(a) * r, Math.sin(a) * r];
    },
  },
};

export const SHAPE_ORDER = ['circle', 'heart', 'infinity', 'star', 'spiral'];
export const shapeName = (key) => CURVES[key].name;

/** 곡선을 촘촘히 샘플링해 호 길이 표를 만듦 */
function arcTable(curve, samples = 4000) {
  const pts = [];
  const len = [0];
  for (let i = 0; i <= samples; i++) pts.push(curve.f(i / samples));
  for (let i = 1; i <= samples; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, len, total: len[samples] };
}

function pointAtLength(table, s) {
  const { pts, len } = table;
  let lo = 0;
  let hi = len.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (len[mid] < s) lo = mid; else hi = mid;
  }
  const u = (s - len[lo]) / Math.max(1e-9, len[hi] - len[lo]);
  return [pts[lo][0] + (pts[hi][0] - pts[lo][0]) * u, pts[lo][1] + (pts[hi][1] - pts[lo][1]) * u];
}

/**
 * 실의 각 점이 갈 목표 위치 (x, y, z) 배열.
 * 닫힌 형태가 실보다 짧으면 여러 바퀴 감기는데, 바퀴마다 크기 · 깊이를 조금씩 달리해 감긴 실처럼 보이게 합니다.
 */
export function shapeTargets(key, count, threadLength) {
  const curve = CURVES[key];
  const table = arcTable(curve);
  const out = new Float32Array(count * 3);
  const seg = threadLength / (count - 1);
  const loops = curve.closed ? threadLength / table.total : 1;
  for (let i = 0; i < count; i++) {
    const s = i * seg;
    let p;
    let loop = 0;
    if (curve.closed) {
      loop = Math.floor(s / table.total);
      p = pointAtLength(table, s - loop * table.total);
    } else {
      p = pointAtLength(table, (s / threadLength) * table.total);
    }
    const k = loop - (loops - 1) / 2;
    const scale = 1 + k * 0.045;
    out[i * 3] = p[0] * scale;
    out[i * 3 + 1] = p[1] * scale;
    out[i * 3 + 2] = k * 0.08;
  }
  return out;
}
