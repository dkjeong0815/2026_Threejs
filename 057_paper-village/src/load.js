// Blender에서 만든 모형과, 빛의 갈래마다 따로 구운 그림을 불러옴 (만드는 법은 blender/ 폴더)
import * as THREE from 'three/webgpu';

const BASE = `${import.meta.env.BASE_URL}assets/`;
export const LIGHTS = ['sky', 'sun', 'moon', 'church', 'tree', 'house1', 'house2', 'house3', 'house4', 'house5', 'house6', 'house7'];

/** 점 하나가 16비트 값 8개: 자리 3 · 조각 번호 · 빛 좌표 2 · 종이 결 좌표 2(half) */
export async function loadModel() {
  const [info, data] = await Promise.all([
    fetch(`${BASE}3d/paper-village/village.json`).then((r) => r.json()),
    // .bin이면 다운로드 관리 프로그램(IDM)이 가로채 빈 파일이 오므로 확장자를 .mesh로 씀
    fetch(`${BASE}3d/paper-village/village.mesh`).then((r) => r.arrayBuffer()),
  ]);
  const n = info.vertices;
  const raw = new Uint16Array(data, 0, n * 8);
  const [x0, y0, z0] = info.min;
  const size = info.max.map((v, i) => v - info.min[i]);
  const position = new Float32Array(n * 3);
  const light = new Float32Array(n * 2);
  const grain = new Float32Array(n * 2);
  const piece = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const j = i * 8;
    const x = x0 + (raw[j] / 65535) * size[0];
    let y = y0 + (raw[j + 1] / 65535) * size[1];
    const z = z0 + (raw[j + 2] / 65535) * size[2];
    if (y < y0 + 0.01) y = -70; // 세로 화면에서도 바닥 끝이 보이지 않게 앞으로 늘임
    position.set([x, z, -y], i * 3); // Blender는 z가 위쪽
    piece[i] = raw[j + 3];
    light.set([raw[j + 4] / 65535, 1 - raw[j + 5] / 65535], i * 2);
    grain.set([THREE.DataUtils.fromHalfFloat(raw[j + 6]), THREE.DataUtils.fromHalfFloat(raw[j + 7])], i * 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(light, 2));
  g.setAttribute('grain', new THREE.BufferAttribute(grain, 2));
  g.setAttribute('piece', new THREE.BufferAttribute(piece, 1));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(data, n * 16, info.indices), 1));
  const flip = ([x, y, z]) => [x, z, -y];
  const boxes = Object.entries(info.boxes).map(([name, [c, h]]) => {
    const center = new THREE.Vector3(...flip(c));
    const half = new THREE.Vector3(h[0], h[2], h[1]);
    return { name, box: new THREE.Box3(center.clone().sub(half), center.clone().add(half)) };
  });
  return { geometry: g, boxes, tips: info.tips.map(flip) };
}

export async function loadLights(renderer) {
  const scales = await fetch(`${BASE}texture/paper-village/scales.json`).then((r) => r.json());
  const small = Math.max(innerWidth, innerHeight) * Math.min(devicePixelRatio, 2) < 1100 || matchMedia('(pointer: coarse)').matches;
  const maps = await Promise.all(LIGHTS.map(async (name) => {
    const blob = await fetch(`${BASE}texture/paper-village/${name}.webp`).then((r) => r.blob());
    const options = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' };
    if (small) Object.assign(options, { resizeWidth: 2048, resizeHeight: 2048, resizeQuality: 'high' }); // 휴대폰은 절반 크기로
    const map = new THREE.Texture(await createImageBitmap(blob, options));
    map.format = THREE.RedFormat;
    map.colorSpace = THREE.NoColorSpace;
    map.flipY = false;
    map.anisotropy = 4;
    map.needsUpdate = true;
    return map;
  }));
  return { maps, scales: LIGHTS.map((n) => scales[n]) };
}

/** 종이 결: 짧은 섬유를 겹쳐 그린, 이어 붙일 수 있는 무늬 */
export function paperTexture(random, size = 1024) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d');
  x.fillStyle = '#808080';
  x.fillRect(0, 0, size, size);
  x.lineCap = 'round';
  for (let i = 0; i < 15000; i++) {
    const px = random() * size;
    const py = random() * size;
    const a = random() * Math.PI * 2;
    const l = 6 + random() * 26;
    const bend = (random() - 0.5) * 16;
    const v = random() < 0.5 ? 255 : 0;
    x.strokeStyle = `rgba(${v},${v},${v},${0.03 + random() * 0.09})`;
    x.lineWidth = 0.7 + random() * 1.8;
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      const sx = px + ox;
      const sy = py + oy;
      if (sx < -60 || sy < -60 || sx > size + 60 || sy > size + 60) continue;
      x.beginPath();
      x.moveTo(sx, sy);
      x.quadraticCurveTo(sx + Math.cos(a) * l * 0.5 - Math.sin(a) * bend, sy + Math.sin(a) * l * 0.5 + Math.cos(a) * bend, sx + Math.cos(a) * l, sy + Math.sin(a) * l);
      x.stroke();
    }
  }
  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.NoColorSpace;
  map.anisotropy = 8;
  return map;
}
