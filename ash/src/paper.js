// 흰 종이 — 캔버스에 문장을 쓰고, 연소 거리장에 따라 그을림 · 불씨 선 · 구멍을 그립니다.
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, uv, vec3, vec4, float, texture, mix, smoothstep, clamp, mx_noise_float, vec2, Discard, If,
} from 'three/tsl';

const FONT_URL = `${import.meta.env.BASE_URL}assets/font/NotoSerifKR-SemiBold.woff2`;
const FONT_FAMILY = 'AshSerif';
let fontReady = null;

export function loadFont() {
  if (!fontReady) {
    fontReady = (async () => {
      try {
        const face = new FontFace(FONT_FAMILY, `url(${FONT_URL}) format('woff2')`);
        await face.load();
        document.fonts.add(face);
      } catch (err) {
        console.warn('폰트를 불러오지 못해 시스템 명조체를 씁니다', err);
      }
    })();
  }
  return fontReady;
}

const CANVAS_W = 2048;

/** 문장을 줄바꿈해 캔버스에 씀 */
function drawText(ctx, text, w, h) {
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  const family = `'${FONT_FAMILY}', 'Noto Serif KR', 'Batang', 'AppleMyungjo', serif`;
  const maxWidth = w * 0.76;
  const words = text.trim().split(/\s+/);

  // 글자 크기를 줄여 가며 4줄 안에 들어가게
  let size = h * 0.16;
  let lines = [];
  for (; size > h * 0.05; size *= 0.92) {
    ctx.font = `600 ${size}px ${family}`;
    lines = [];
    let line = '';
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      if (ctx.measureText(test).width > maxWidth && line) {
        lines.push(line);
        line = word;
      } else line = test;
    }
    if (line) lines.push(line);
    const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
    if (lines.length <= 4 && widest <= maxWidth) break;
  }

  ctx.fillStyle = '#1b1a18';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lh = size * 1.55;
  const top = h / 2 - ((lines.length - 1) * lh) / 2;
  lines.forEach((l, i) => ctx.fillText(l, w / 2, top + i * lh));
}

export function createPaper(burn, aspect) {
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W;
  canvas.height = Math.round(CANVAS_W / aspect);
  const ctx = canvas.getContext('2d');
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const uAppear = uniform(0); // 새 종이가 나타나는 정도 0..1
  const uEmber = uniform(1); // 불씨 선 밝기

  const material = new THREE.MeshBasicNodeMaterial({ transparent: true });
  material.colorNode = Fn(() => {
    const st = uv();
    const f = burn.field(st);

    // 다 탄 자리는 구멍
    If(f.lessThan(-0.012), () => { Discard(); });

    const q = st.mul(vec2(aspect, 1));
    const fiber = mx_noise_float(vec3(q.x.mul(5), q.y.mul(40), 0)).mul(0.5).add(mx_noise_float(vec3(q.mul(120), 1)).mul(0.5));
    const base = texture(map, st).rgb.mul(vec3(0.95, 0.94, 0.91)).mul(fiber.mul(0.03).add(0.99));

    // 그을림: 불씨 선 앞쪽이 노랗게 → 갈색으로 → 거의 검게
    const heat = smoothstep(0.09, 0.0, f);
    const scorch = mix(base, vec3(0.42, 0.25, 0.1), smoothstep(0.0, 0.6, heat))
      .mul(mix(float(1), float(0.12), smoothstep(0.5, 1.0, heat)));

    // 불씨 선: 아주 가는 띠, 깜빡이는 노이즈로 밝기가 흔들림 (HDR → 블룸)
    const flicker = mx_noise_float(vec3(q.mul(40), burn.uTime.mul(3))).mul(0.5).add(0.6);
    const line = smoothstep(0.016, 0.0, f.abs()).mul(flicker);
    const ember = vec3(4.2, 1.35, 0.25).mul(line.mul(line)).mul(uEmber);

    // 경계 바로 안쪽: 검은 재 테두리
    const char = smoothstep(-0.002, -0.012, f);
    const col = mix(scorch, vec3(0.03, 0.025, 0.02), char).add(ember);
    const alpha = clamp(smoothstep(-0.012, -0.004, f), 0, 1).mul(uAppear);
    return vec4(col, alpha); // 거리장을 한 번만 계산하도록 색과 투명도를 함께 돌려줌
  })();

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(aspect, 1), material);

  return {
    mesh,
    uAppear,
    uEmber,
    async write(text) {
      await loadFont();
      drawText(ctx, text, canvas.width, canvas.height);
      map.needsUpdate = true;
    },
  };
}
