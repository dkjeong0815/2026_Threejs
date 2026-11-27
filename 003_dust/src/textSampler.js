// 문장을 캔버스 2D에 그린 뒤, 채워진 픽셀을 무작위로 골라 입자의 "제자리"를 만듭니다.
// (001_text-particles/src/textSampler.js 를 바탕으로 다듬은 버전)

export const FONT_FAMILY = 'Dust Serif';
const FONT_URL = `${import.meta.env.BASE_URL}assets/font/NotoSerifKR-SemiBold.woff2`;

let fontPromise = null;

/** 공용 에셋 폴더의 Noto Serif KR 을 한 번만 불러옵니다. 실패하면 false. */
export function loadFont() {
  fontPromise ??= (async () => {
    try {
      const face = new FontFace(FONT_FAMILY, `url(${FONT_URL}) format('woff2')`);
      await face.load();
      document.fonts.add(face);
      return true;
    } catch (err) {
      console.warn('폰트 로드 실패, 시스템 명조체로 대체합니다.', err);
      return false;
    }
  })();
  return fontPromise;
}

/**
 * @param {string} text
 * @param {number} count       입자 수
 * @param {number} worldWidth  월드 공간에서 문장의 가로 길이
 * @returns {Float32Array} vec4 × count — (x, y, z, xNorm[0=왼쪽 … 1=오른쪽])
 */
export function sampleText(text, count, worldWidth) {
  const size = 360;
  const font = `600 ${size}px "${FONT_FAMILY}", "Noto Serif KR", "Batang", serif`;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.font = font;
  const w = Math.ceil(ctx.measureText(text).width) + 120;
  const h = Math.ceil(size * 1.6);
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
      if (data[(y * w + x) * 4 + 3] > 110) {
        filled.push(x, y);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (filled.length === 0) throw new Error('문장 픽셀을 찾지 못했습니다');

  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const scale = worldWidth / (maxX - minX);
  const pixels = filled.length / 2;

  const homes = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const k = Math.floor(Math.random() * pixels) * 2;
    const px = filled[k] + Math.random();
    const py = filled[k + 1] + Math.random();
    homes[i * 4 + 0] = (px - cx) * scale;
    homes[i * 4 + 1] = -(py - cy) * scale;
    homes[i * 4 + 2] = (Math.random() - 0.5) * 0.08;
    homes[i * 4 + 3] = (px - minX) / (maxX - minX);
  }
  return homes;
}
