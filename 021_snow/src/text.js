// 문장을 캔버스에 써서, 눈이 닿을 격자(solid)와 화면에 보일 선명한 글자를 함께 만듭니다.
import * as THREE from 'three/webgpu';

const FONT_URL = `${import.meta.env.BASE_URL}assets/font/NotoSerifKR-SemiBold.woff2`;
const FAMILY = "'SnowSerif', 'Noto Serif KR', 'Batang', serif";
const SCALE = 4; // 화면용 글자는 격자보다 이만큼 촘촘하게

export async function loadFont() {
  try {
    document.fonts.add(await new FontFace('SnowSerif', `url(${FONT_URL}) format('woff2')`).load());
  } catch (err) {
    console.warn('폰트를 불러오지 못해 시스템 명조체를 씁니다', err);
  }
}

export function writeText(text, W, H, solid) {
  const canvas = document.createElement('canvas');
  canvas.width = W * SCALE;
  canvas.height = H * SCALE;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const fit = (lines) => {
    g.font = `600 100px ${FAMILY}`;
    const widest = Math.max(...lines.map((l) => g.measureText(l).width));
    return Math.min((canvas.width * 0.78 * 100) / widest, (canvas.height * 0.42) / lines.length);
  };
  // 한 줄과 두 줄 중 글자가 더 커지는 쪽
  const words = text.trim().split(/\s+/);
  let lines = [words.join(' ')];
  for (let i = 1; i < words.length; i++) {
    const two = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
    if (fit(two) > fit(lines) * 1.02) lines = two;
  }
  const size = Math.min(fit(lines), canvas.height * 0.2);
  g.font = `600 ${size}px ${FAMILY}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff';
  lines.forEach((l, i) => g.fillText(l, canvas.width / 2, canvas.height * 0.56 + (i - (lines.length - 1) / 2) * size * 1.5));

  const data = g.getImageData(0, 0, canvas.width, canvas.height).data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const px = x * SCALE + SCALE / 2;
      const py = (H - 1 - y) * SCALE + SCALE / 2; // 캔버스는 위가 0, 격자는 바닥이 0
      solid[y * W + x] = data[(py * canvas.width + px) * 4 + 3] > 110 ? 1 : 0;
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.minFilter = THREE.LinearFilter;
  map.generateMipmaps = false;
  return map;
}
