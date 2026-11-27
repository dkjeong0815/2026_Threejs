// 흐린 밤 도시 불빛 — 사진 없이 캔버스에 빛망울(보케)을 그려 두 장의 텍스처로 만듭니다.
//   sharp: 유리 너머로 그냥 보이는 풍경 (초점이 나간 빛망울)
//   blur : 김 서린 유리를 통과한 풍경 (훨씬 뿌옇게)
import * as THREE from 'three/webgpu';

export const BG_W = 1600;
export const BG_H = 900;

function rand(a, b) {
  return a + Math.random() * (b - a);
}

/** 빛 하나: 가장자리가 살짝 진한 원 (렌즈 보케 느낌) */
function light(ctx, x, y, r, color, alpha) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${color},${alpha * 0.75})`);
  g.addColorStop(0.78, `rgba(${color},${alpha * 0.9})`);
  g.addColorStop(0.92, `rgba(${color},${alpha})`);
  g.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function makeTexture(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  return t;
}

export function createBokeh() {
  const raw = document.createElement('canvas');
  raw.width = BG_W;
  raw.height = BG_H;
  const ctx = raw.getContext('2d');

  // 하늘: 위는 짙은 남청, 아래(거리)는 가로등에 데워진 갈색
  const sky = ctx.createLinearGradient(0, 0, 0, BG_H);
  sky.addColorStop(0, '#070a12');
  sky.addColorStop(0.45, '#0e1420');
  sky.addColorStop(0.75, '#1c1714');
  sky.addColorStop(1, '#120d0b');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, BG_W, BG_H);

  // 건물 덩어리: 아주 옅게 더 어두운 사각형들
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  for (let x = 0; x < BG_W;) {
    const w = rand(80, 220);
    const h = rand(BG_H * 0.25, BG_H * 0.6);
    ctx.fillRect(x, BG_H * 0.62 - h, w, h + BG_H);
    x += w + rand(0, 40);
  }

  ctx.globalCompositeOperation = 'lighter';
  const warm = ['255,176,92', '255,196,120', '255,140,60', '255,214,160'];
  const cool = ['150,190,255', '120,220,230', '200,220,255'];
  const tail = '255,60,50';
  const green = '120,255,170';

  // 건물 창문: 작고 흐린 따뜻한 빛
  for (let i = 0; i < 140; i++) {
    light(ctx, rand(0, BG_W), rand(BG_H * 0.15, BG_H * 0.6), rand(6, 14), warm[i % warm.length], rand(0.08, 0.25));
  }
  // 거리: 큰 빛망울 (가로등, 차 불빛, 신호등)
  for (let i = 0; i < 90; i++) {
    const y = rand(BG_H * 0.5, BG_H * 0.95);
    const pick = Math.random();
    const color = pick < 0.5 ? warm[i % warm.length] : pick < 0.78 ? cool[i % cool.length] : pick < 0.95 ? tail : green;
    light(ctx, rand(-40, BG_W + 40), y, rand(18, 70), color, rand(0.12, 0.38));
  }
  // 멀리 이어지는 가로등 줄
  for (let i = 0; i < 26; i++) {
    const t = i / 25;
    light(ctx, BG_W * (0.08 + t * 0.84), BG_H * (0.56 - Math.sin(t * Math.PI) * 0.04), 22 - t * 8, warm[1], 0.35);
  }
  ctx.globalCompositeOperation = 'source-over';

  const blurred = (px) => {
    const c = document.createElement('canvas');
    c.width = BG_W;
    c.height = BG_H;
    const g = c.getContext('2d');
    g.filter = `blur(${px}px)`;
    g.drawImage(raw, 0, 0);
    return c;
  };

  return {
    sharp: makeTexture(blurred(5)),
    blur: makeTexture(blurred(34)),
    aspect: BG_W / BG_H,
  };
}
