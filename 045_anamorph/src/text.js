// 문장을 캔버스에 써서 텍스처로. 글자 크기는 판(가로세로비 ratio)에 꽉 차게 맞춤
import * as THREE from 'three/webgpu';

const FONT_URL = `${import.meta.env.BASE_URL}assets/font/NotoSerifKR-SemiBold.woff2`;
const FAMILY = "'AnamorphSerif', 'Noto Serif KR', 'Batang', serif";

export async function loadFont() {
  try {
    document.fonts.add(await new FontFace('AnamorphSerif', `url(${FONT_URL}) format('woff2')`).load());
  } catch (err) {
    console.warn('폰트를 불러오지 못해 시스템 명조체를 씁니다', err);
  }
}

export function writeText(text, ratio) {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = Math.round(2048 / ratio);
  const g = canvas.getContext('2d');
  const words = text.trim().split(/\s+/);
  const fit = (lines) => {
    g.font = `600 100px ${FAMILY}`;
    const widest = Math.max(...lines.map((l) => g.measureText(l).width));
    return Math.min((canvas.width * 0.94 * 100) / widest, (canvas.height * 0.66) / lines.length);
  };
  let lines = [words.join(' ')];
  for (let i = 1; i < words.length; i++) {
    const two = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
    if (fit(two) > fit(lines) * 1.02) lines = two;
  }
  const size = fit(lines);
  g.font = `600 ${size}px ${FAMILY}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff';
  lines.forEach((l, i) => g.fillText(l, canvas.width / 2, canvas.height / 2 + (i - (lines.length - 1) / 2) * size * 1.28));
  const map = new THREE.CanvasTexture(canvas);
  map.anisotropy = 8;
  return map;
}
