// 하루 시간대별 색표 — t (0..1) 하루 위치 → 하늘 · 땅 · 선 · 해 색을 부드럽게 보간합니다.
// t = 0 은 새벽 5시, t = 1 은 다음 날 새벽 5시 (하루 24시간)
import * as THREE from 'three/webgpu';

export const KEYS = [
  // 시각, 이름, 하늘 위, 지평선, 땅, 선, 해 색, 해 높이(지평선 위, 화면 비율), 해 번짐
  { hour: 5, name: '새벽', top: '#141c31', horizon: '#7f8aa3', ground: '#0f1523', line: '#c3c9d8', sun: '#d9deea', sunHeight: -0.02, glow: 0.35 },
  { hour: 8, name: '아침', top: '#55637e', horizon: '#e9cdb8', ground: '#2b3242', line: '#f1ece6', sun: '#fff1e2', sunHeight: 0.12, glow: 0.55 },
  { hour: 13, name: '낮', top: '#9fb3c8', horizon: '#eef1f3', ground: '#6e7a88', line: '#f7f8fa', sun: '#ffffff', sunHeight: 0.32, glow: 0.4 },
  { hour: 18.5, name: '해질녘', top: '#2a2140', horizon: '#e39a6b', ground: '#1e1828', line: '#f6dfcd', sun: '#ffd2a8', sunHeight: 0.03, glow: 0.75 },
  { hour: 22, name: '밤', top: '#020203', horizon: '#121826', ground: '#030305', line: '#8b93a6', sun: '#c9cfdc', sunHeight: 0.22, glow: 0.18 },
  { hour: 29, name: '새벽', top: '#141c31', horizon: '#7f8aa3', ground: '#0f1523', line: '#c3c9d8', sun: '#d9deea', sunHeight: -0.02, glow: 0.35 },
];

const COLOR_KEYS = ['top', 'horizon', 'ground', 'line', 'sun'];
const smooth = (x) => x * x * (3 - 2 * x);

/** 하루 위치 t(0..1) → 시각(시) */
export const hourOf = (t) => 5 + (((t % 1) + 1) % 1) * 24;

/** 하루 위치 t(0..1)의 색 · 해 정보. out 객체를 재사용합니다. */
export function paletteAt(t, out) {
  const h = hourOf(t);
  let i = 0;
  while (i < KEYS.length - 2 && h >= KEYS[i + 1].hour) i++;
  const a = KEYS[i];
  const b = KEYS[i + 1];
  const k = smooth(Math.min(1, Math.max(0, (h - a.hour) / (b.hour - a.hour))));

  for (const key of COLOR_KEYS) {
    out[key] ??= new THREE.Color();
    out[key].set(a[key]).lerp(_tmp.set(b[key]), k);
  }
  out.sunHeight = a.sunHeight + (b.sunHeight - a.sunHeight) * k;
  out.glow = a.glow + (b.glow - a.glow) * k;
  out.name = k < 0.5 ? a.name : b.name;
  out.hour = h % 24;
  out.isMoon = h >= 20 || h < 4.5;
  return out;
}
const _tmp = new THREE.Color();
