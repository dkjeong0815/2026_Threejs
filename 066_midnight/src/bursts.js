// 선으로만 된 불꽃 여섯 가지. 나이(초)만 주면 그 순간의 모습을 그림
const TAU = Math.PI * 2;
const clamp = (v) => Math.min(1, Math.max(0, v));
const out = (k) => 1 - (1 - clamp(k)) ** 4;
const inOut = (k) => { k = clamp(k); return k * k * (3 - 2 * k); };
export const LIFE = 5.2;
export const KINDS = ['rays', 'umbel', 'weave', 'rings', 'needles', 'crown'];

/** put(x1, y1, x2, y2, 굵기, 진하기), dot(x, y, r, 진하기) */
export function burst(f, age, put, dot) {
  const { x, y, r, n, rot, kind } = f;
  const open = out(age / 1.3);
  const gone = inOut((age - 2.7) / (LIFE - 2.7)); // 안쪽부터 바깥으로 지워짐
  const at = (a, d) => [x + Math.cos(a) * d * r, y + Math.sin(a) * d * r];
  const ray = (a, from, to, w = 0.9, alpha = 1) => {
    const p = Math.max(from, from + (to - from) * gone) * open;
    const q = to * open;
    if (q - p > 0.004) put(...at(a, p), ...at(a, q), w, alpha);
  };
  const left = 1 - gone;
  if (kind === 'rays') {
    for (let i = 0; i < n; i++) {
      const a = rot + (i / n) * TAU;
      const long = i % 3 === 0 ? 1 : i % 3 === 1 ? 0.8 : 0.9;
      ray(a, 0.14, long, 0.85);
      dot(...at(a, long * open), 0.024 * left + 0.001, left);
    }
  } else if (kind === 'umbel') { // 산형화처럼 끝에서 한 번 더 갈라짐
    const m = Math.round(n / 3);
    for (let i = 0; i < m; i++) {
      const a = rot + (i / m) * TAU;
      ray(a, 0.05, 0.68, 0.9);
      const s = out((age - 0.45) / 1.1) * 0.32;
      const c = at(a, 0.68 * open);
      for (let j = -3; j <= 3; j++) {
        const b = a + j * 0.34;
        const p = s * gone;
        put(c[0] + Math.cos(b) * p * r, c[1] + Math.sin(b) * p * r, c[0] + Math.cos(b) * s * r, c[1] + Math.sin(b) * s * r, 0.7, left > 0.02 ? 1 : 0);
        if (s > 0.02) dot(c[0] + Math.cos(b) * s * r, c[1] + Math.sin(b) * s * r, 0.015 * left + 0.001, left);
      }
    }
  } else if (kind === 'weave') { // 원 위의 점을 곧은 실로 이어 생기는 무늬
    const m = Math.round(n * 0.8);
    const jump = Math.round(m * 0.37);
    const drawn = out(age / 1.7);
    for (let i = 0; i < m; i++) {
      const a = at(rot + (i / m) * TAU + age * 0.05, open);
      const b = at(rot + ((i + jump) / m) * TAU + age * 0.05, open);
      const [k0, k1] = [0.5 * gone, drawn - 0.5 * gone];
      if (k1 > k0) put(a[0] + (b[0] - a[0]) * k0, a[1] + (b[1] - a[1]) * k0, a[0] + (b[0] - a[0]) * k1, a[1] + (b[1] - a[1]) * k1, 0.65, 0.95);
      dot(...a, 0.017 * left + 0.001, left);
    }
  } else if (kind === 'rings') { // 어긋나게 도는 다섯 겹의 짧은 금
    for (let j = 0; j < 5; j++) {
      const m = 12 + j * 9;
      const base = 0.2 + j * 0.18;
      const e = out((age - j * 0.12) / 1.1);
      for (let i = 0; i < m; i++) {
        const a = rot + (i / m) * TAU + (j % 2 ? -1 : 1) * age * 0.11;
        const p = base * e;
        const q = (base + 0.13) * e;
        const s = p + (q - p) * gone;
        if (q - s > 0.003) put(...at(a, s), ...at(a, q), j === 4 ? 1.1 : 0.8, 1);
      }
    }
  } else if (kind === 'needles') { // 길고 짧은 바늘
    for (let i = 0; i < n * 1.7; i++) {
      const h = Math.abs(Math.sin(i * 12.9898 + rot * 7) * 43758.5) % 1;
      const a = rot + (i / (n * 1.7)) * TAU;
      const long = 0.42 + 0.58 * h ** 0.7;
      ray(a, long * 0.45, long, 0.65);
    }
  } else { // 끝마다 작은 동그라미를 단 왕관
    const m = Math.round(n / 2);
    for (let i = 0; i < m; i++) {
      const a = rot + (i / m) * TAU;
      const long = i % 2 ? 0.7 : 0.94;
      ray(a, 0.3, long - 0.05, 0.9);
      const c = at(a, long * open);
      const rr = 0.05 * r * out((age - 0.5) / 0.6) * left;
      if (rr > 0.004) for (let k = 0; k < 14; k++) put(c[0] + Math.cos((k / 14) * TAU) * rr, c[1] + Math.sin((k / 14) * TAU) * rr, c[0] + Math.cos(((k + 1) / 14) * TAU) * rr, c[1] + Math.sin(((k + 1) / 14) * TAU) * rr, 0.8, 1);
    }
  }
}
export { out, inOut, clamp, TAU };
