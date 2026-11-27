// 캔버스 2D에 Google 폰트로 텍스트를 그린 뒤, 채워진 픽셀을 무작위로 골라 파티클 위치를 만듭니다.

/**
 * @param {string} text
 * @param {string} family  Google Fonts 폰트 이름
 * @param {number} count   파티클 개수
 * @param {number} worldWidth  월드 공간에서 텍스트의 가로 길이
 * @returns {Promise<{ positions: Float32Array, fontLoaded: boolean }>}
 *   positions: vec4 × count  (x, y, z, yNorm[0=위 … 1=아래])
 */
export async function sampleText(text, family, count, worldWidth = 8) {
  const size = 320;
  const fontSpec = `${size}px "${family}"`;

  let fontLoaded = false;
  try {
    const faces = await document.fonts.load(fontSpec, text);
    fontLoaded = faces.length > 0;
  } catch {
    fontLoaded = false;
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const font = `${fontSpec}, sans-serif`;
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + 80;
  const h = Math.ceil(size * 1.5);
  canvas.width = w;
  canvas.height = h;

  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  ctx.fillText(text, w / 2, h / 2);

  const data = ctx.getImageData(0, 0, w, h).data;
  const filled = [];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 128) {
        filled.push(x, y);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (filled.length === 0) throw new Error('텍스트 픽셀을 찾지 못했습니다');

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const scale = worldWidth / (maxX - minX);
  const pixels = filled.length / 2;

  const positions = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const k = Math.floor(Math.random() * pixels) * 2;
    const px = filled[k] + Math.random();
    const py = filled[k + 1] + Math.random();
    positions[i * 4 + 0] = (px - cx) * scale;
    positions[i * 4 + 1] = -(py - cy) * scale;
    positions[i * 4 + 2] = (Math.random() - 0.5) * 0.12;
    positions[i * 4 + 3] = (py - minY) / (maxY - minY);
  }

  return { positions, fontLoaded };
}

/** 폭발 목표 위치: 텍스트 중심에서 바깥쪽으로 퍼지는 3D 방향 + 무작위 거리. w = 파티클별 지연(0..1) */
export function makeExplosionTargets(homes, count) {
  const targets = new Float32Array(count * 4);
  const gauss = () => {
    const u = 1 - Math.random();
    const v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };

  for (let i = 0; i < count; i++) {
    const hx = homes[i * 4];
    const hy = homes[i * 4 + 1];
    const hz = homes[i * 4 + 2];
    let dx = hx * 0.35 + gauss();
    let dy = hy * 0.35 + gauss();
    let dz = gauss() * 1.2;
    const len = Math.hypot(dx, dy, dz) || 1;
    const dist = 2.5 + Math.random() * 5.5;
    targets[i * 4 + 0] = hx + (dx / len) * dist;
    targets[i * 4 + 1] = hy + (dy / len) * dist;
    targets[i * 4 + 2] = hz + (dz / len) * dist;
    targets[i * 4 + 3] = Math.random();
  }
  return targets;
}
