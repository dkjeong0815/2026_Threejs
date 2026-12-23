// 벽의 높낮이 지도 — 밝을수록 튀어나온 곳. 1~12 숫자와 60개의 눈금
import * as THREE from 'three/webgpu';

const FONT_URL = `${import.meta.env.BASE_URL}assets/font/NotoSerifKR-SemiBold.woff2`;
export const SIZE = 2048;

export async function createDial() {
  try {
    document.fonts.add(await new FontFace('DialSerif', `url(${FONT_URL}) format('woff2')`).load());
  } catch (err) {
    console.warn('폰트를 불러오지 못해 시스템 명조체를 씁니다', err);
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, SIZE, SIZE);
  g.translate(SIZE / 2, SIZE / 2);
  g.filter = 'blur(2.5px)'; // 모서리를 살짝 둥글게
  g.fillStyle = '#fff';
  g.font = `600 ${SIZE * 0.088}px 'DialSerif', 'Noto Serif KR', serif`;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  for (let h = 1; h <= 12; h++) {
    const a = (h / 12) * Math.PI * 2;
    const m = g.measureText(h);
    const x = Math.sin(a) * SIZE * 0.36;
    const y = -Math.cos(a) * SIZE * 0.36;
    g.fillText(h, x, y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  }
  g.fillStyle = '#8c8c8c';
  for (let i = 0; i < 60; i++) {
    g.save();
    g.rotate((i / 60) * Math.PI * 2);
    const long = i % 5 === 0;
    g.fillRect(-(long ? 5 : 2.5), -SIZE * 0.462, long ? 10 : 5, long ? SIZE * 0.022 : SIZE * 0.012);
    g.restore();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.generateMipmaps = false;
  map.minFilter = THREE.LinearFilter;
  return map;
}
