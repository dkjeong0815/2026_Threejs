// 이미지를 먹 격자 크기의 "먹 농도" 배열로 바꿉니다.
// 이미지 가장자리(배경)의 밝기를 보고 "그림"에 해당하는 쪽을 먹으로 만듭니다.
//   배경이 밝으면 → 어두운 부분이 먹  /  배경이 어두우면 → 밝은 부분이 먹
// 먹의 색(검정 또는 흰 먹)은 종이 색이 정하므로, 어떤 종이에서도 배경이 네모로 남지 않습니다.

/** File 또는 URL → 디코딩된 이미지 */
export async function readImage(source) {
  const url = source instanceof Blob ? URL.createObjectURL(source) : source;
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return img;
  } finally {
    if (source instanceof Blob) URL.revokeObjectURL(url);
  }
}

/**
 * @param {CanvasImageSource & {width:number,height:number}} image
 * @param {number} w 먹 격자 가로 칸 수
 * @param {number} h 먹 격자 세로 칸 수
 * @param {{ fill?: number, strength?: number }} options
 * @returns {Float32Array} w × h, 아래쪽 행부터 (격자 y가 위로 +)
 */
export function imageToInk(image, w, h, { fill = 0.72, strength = 2.4 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  // 화면 가운데에 비율을 유지해 맞춰 넣기 (화면의 약 72%)
  const iw = image.naturalWidth || image.width;
  const ih = image.naturalHeight || image.height;
  const scale = Math.min((w * fill) / iw, (h * fill) / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  const x0 = Math.round((w - dw) / 2);
  const y0 = Math.round((h - dh) / 2);
  ctx.drawImage(image, x0, y0, dw, dh);

  const px = ctx.getImageData(0, 0, w, h).data;
  const lumAt = (x, y) => {
    const k = (y * w + x) * 4;
    return (0.2126 * px[k] + 0.7152 * px[k + 1] + 0.0722 * px[k + 2]) / 255;
  };

  // 그려진 이미지 테두리의 평균 밝기 (투명한 곳은 제외)
  let sum = 0;
  let n = 0;
  const x1 = Math.min(w - 1, Math.round(x0 + dw) - 1);
  const y1 = Math.min(h - 1, Math.round(y0 + dh) - 1);
  for (let x = x0; x <= x1; x += 2) {
    for (const y of [y0, y1]) if (px[(y * w + x) * 4 + 3] > 128) { sum += lumAt(x, y); n++; }
  }
  for (let y = y0; y <= y1; y += 2) {
    for (const x of [x0, x1]) if (px[(y * w + x) * 4 + 3] > 128) { sum += lumAt(x, y); n++; }
  }
  const darkBackground = n > 0 && sum / n < 0.5;
  const out = new Float32Array(w * h);
  for (let row = 0; row < h; row++) {
    const y = h - 1 - row; // 캔버스는 아래로 +, 격자는 위로 +
    for (let x = 0; x < w; x++) {
      const k = (row * w + x) * 4;
      const a = px[k + 3] / 255;
      const lum = lumAt(x, row);
      const tone = darkBackground ? lum : 1 - lum;
      out[y * w + x] = Math.pow(tone, 1.3) * a * strength;
    }
  }
  return out;
}
