// 시즌 작품의 공통 도구: 스튜디오 배경, 눈, 글자, 리본, 시간 넘기기
import * as THREE from 'three/webgpu';
import {
  uniform, vec2, vec3, vec4, float, uv, positionWorld, screenUV, mix, smoothstep, sin, fract, length, hash, instanceIndex, step, texture,
} from 'three/tsl';
import { $ } from './stage.js';

export const smooth = (x, a, b) => THREE.MathUtils.smoothstep(x, a, b);
export const lerp = THREE.MathUtils.lerp;

/** 씨앗이 같으면 늘 같은 값이 나오는 난수 */
export function mulberry(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 가운데가 은은히 밝은 단색 배경과, 배경으로 녹아드는 바닥 */
export function createStudio({ sky, glow, center = [0.5, 0.44], spread = 0.75, fov = 30, floor = true, shade = [1.9, 0.8, 1.25], shadeAt = [0.35, -0.15], soil = 0.62 }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 60);
  const u = { time: uniform(0), aspect: uniform(1), sky: uniform(new THREE.Color(sky)), glow: uniform(new THREE.Color(glow)), snow: uniform(0), shade: uniform(0.42), warm: uniform(new THREE.Color(0, 0, 0)) };
  const backdrop = mix(u.glow, u.sky, smoothstep(0.05, spread, length(screenUV.sub(vec2(...center)).mul(vec2(u.aspect.mul(0.6), 1)))));
  scene.backgroundNode = backdrop;
  let ground = null;
  if (floor) {
    ground = new THREE.Mesh(new THREE.CircleGeometry(7, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false }));
    const p = positionWorld.xz;
    const dark = smoothstep(shade[0], 0, length(p.sub(vec2(...shadeAt)).mul(vec2(shade[1], shade[2])))).mul(u.shade);
    const pool = smoothstep(3.2, 0.2, length(p));
    const white = mix(vec3(0.86, 0.885, 0.92), u.glow, 0.45);
    ground.material.colorNode = vec4(mix(u.glow.mul(soil), white, u.snow.mul(0.92)).mul(float(1).sub(dark)).add(u.warm.mul(pool.mul(pool))), smoothstep(4.6, 0.7, length(p)).mul(0.85));
    ground.renderOrder = -1;
    scene.add(ground);
  }
  return { scene, camera, u, ground };
}

/** 화면 비율이 바뀌어도 w × h 크기의 피사체가 다 들어오는 거리 */
export function fitDistance(camera, w, h) {
  const t = Math.tan((camera.fov * Math.PI) / 360);
  return Math.max(h / 2 / t, w / 2 / t / camera.aspect);
}

export function aim(camera, yaw, distance, y, targetY) {
  camera.position.set(Math.sin(yaw) * distance, y, Math.cos(yaw) * distance);
  camera.lookAt(0, targetY, 0);
  camera.updateMatrixWorld();
}

/** 내리는 눈(또는 꽃잎). amount 0..1 */
export function createSnow(u, { count = 1800, box = [9, 4.8, 5], size = 0.022, color = [1, 1, 1], speed = 1, wind = 0.35, opacity = 0.9 } = {}) {
  const amount = uniform(0);
  const h = (n) => hash(instanceIndex.add(n));
  const down = fract(h(5000).sub(u.time.mul(h(1).mul(0.16).add(0.16)).mul(0.34 * speed)));
  const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false });
  m.positionNode = vec3(
    h(10000).sub(0.5).mul(box[0]).add(sin(u.time.mul(0.7).add(h(15000).mul(6.3))).mul(0.12)).add(down.oneMinus().mul(wind)),
    down.mul(box[1]),
    h(20000).sub(0.5).mul(box[2]),
  );
  m.scaleNode = h(25000).mul(size).add(size * 0.55).mul(step(h(30000), amount));
  m.colorNode = vec4(vec3(...color), smoothstep(0.5, 0.15, length(uv().sub(0.5))).mul(smoothstep(0, 0.06, down)).mul(smoothstep(1, 0.9, down)).mul(opacity));
  const mesh = new THREE.Sprite(m);
  mesh.count = count;
  mesh.frustumCulled = false;
  return { mesh, amount };
}

/** 반사용 환경: 어두운 방 안의 조명들 [가로, 세로, [위치], 색, 밝기] */
export function createEnvironment(renderer, room, lights) {
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.SphereGeometry(12, 32, 16), new THREE.MeshBasicMaterial({ color: room, side: THREE.BackSide })));
  for (const [w, h, at, color, power] of lights) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), side: THREE.DoubleSide }));
    m.position.set(...at);
    m.lookAt(0, 0, 0);
    env.add(m);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const map = pmrem.fromScene(env, 0.02).texture;
  pmrem.dispose();
  return map;
}

/** 스크롤 · 슬라이더 · 자동 재생으로 넘기는 시간. 끝까지 가면 잠시 머물다 되감김 */
export function createTimeline({ max, seconds, rest = 9, id = 'time', pointer, start = 0, wheel = 0.0011 }) {
  const t = { value: start, target: start, held: 0 };
  let holding = false;
  const input = $(id);
  input.max = max;
  input.addEventListener('input', () => { t.target = t.value = Number(input.value); pointer.idle = 0; });
  input.addEventListener('pointerdown', () => { holding = true; });
  addEventListener('pointerup', () => { holding = false; });
  t.scroll = (dy) => { t.target = THREE.MathUtils.clamp(t.target + dy * wheel * (max / 4 + 0.25), 0, max); };
  t.set = (v) => { t.target = t.value = v; t.held = 0; pointer.idle = 0; };
  t.step = (dt) => {
    if (pointer.idle > 3 && !holding) {
      if (t.target < max) t.target = Math.min(max, t.target + (dt * max) / seconds);
      else if ((t.held += dt) > rest) { t.target = 0; t.held = 0; }
    } else t.held = 0;
    const d = (t.target - t.value) * (1 - Math.exp(-dt * 3.5));
    const most = (max / 3.2) * dt; // 되감을 때도 눈으로 따라갈 수 있는 빠르기
    t.value += THREE.MathUtils.clamp(d, -most, most);
    if (!holding) input.value = t.value;
    return t.value;
  };
  return t;
}

// ---- 글자 ----
const FONT_URL = `${import.meta.env.BASE_URL}assets/font/NotoSerifKR-SemiBold.woff2`;
export const FAMILY = "'SeasonSerif', 'Noto Serif KR', 'Batang', serif";
export async function loadFont() {
  try {
    document.fonts.add(await new FontFace('SeasonSerif', `url(${FONT_URL}) format('woff2')`).load());
  } catch (err) {
    console.warn('폰트를 불러오지 못해 시스템 명조체를 씁니다', err);
  }
}

/** 글자를 캔버스에 씀. 줄바꿈은 \n */
export function drawText(text, { size = 200, color = '#fff', spacing = 1.35, pad = 0.3 } = {}) {
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const lines = text.split('\n');
  const font = `600 ${size}px ${FAMILY}`;
  g.font = font;
  canvas.width = Math.ceil(Math.max(...lines.map((l) => g.measureText(l).width)) + size * pad * 2);
  canvas.height = Math.ceil(size * (spacing * lines.length + pad));
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  lines.forEach((l, i) => g.fillText(l, canvas.width / 2, canvas.height / 2 + (i - (lines.length - 1) / 2) * size * spacing));
  return canvas;
}

/** 글자 안에 고르게 흩어진 점 count개 [x, y]. 가로 maxW, 세로 maxH 안에 맞춤 */
export function sampleText(text, count, maxW, maxH, random = Math.random) {
  const canvas = drawText(text, { size: 220 });
  const { width: W, height: H } = canvas;
  const data = canvas.getContext('2d').getImageData(0, 0, W, H).data;
  const inside = [];
  for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (data[(y * W + x) * 4 + 3] > 120) inside.push(x, y);
  const k = Math.min(maxW / W, maxH / H);
  const out = new Float32Array(count * 2);
  if (!inside.length) return out;
  const n = inside.length / 2;
  for (let i = 0; i < count; i++) {
    const j = Math.floor(((i + random()) / count) * n) * 2;
    out[i * 2] = (inside[j] + random() * 2 - W / 2) * k;
    out[i * 2 + 1] = (H / 2 - inside[j + 1] - random() * 2) * k;
  }
  return out;
}

/** 글자가 적힌 판. opacity로 서서히 나타냄 */
export function textPlane(text, height, color = '#ffffff', options = {}) {
  const canvas = drawText(text, options);
  const map = new THREE.CanvasTexture(canvas);
  map.anisotropy = 4;
  const opacity = uniform(0);
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  m.colorNode = vec4(uniform(new THREE.Color(color)), texture(map).a.mul(opacity));
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry((height * canvas.width) / canvas.height, height), m);
  return { mesh, opacity };
}

// ---- 리본 ----
/** 점들을 따라가는 폭 있는 띠. widths(k)로 폭, across(k)로 폭 방향을 정함 */
export function ribbonGeometry(points, width, across, segments = 60, target = null) {
  const curve = new THREE.CatmullRomCurve3(points);
  const g = target ?? new THREE.BufferGeometry();
  const pos = target ? g.attributes.position.array : new Float32Array((segments + 1) * 6);
  const p = new THREE.Vector3();
  for (let i = 0; i <= segments; i++) {
    const k = i / segments;
    curve.getPoint(k, p);
    const a = typeof across === 'function' ? across(k) : across;
    const w = (typeof width === 'function' ? width(k) : width) / 2;
    pos.set([p.x - a.x * w, p.y - a.y * w, p.z - a.z * w, p.x + a.x * w, p.y + a.y * w, p.z + a.z * w], i * 6);
  }
  if (!target) {
    const uvs = [];
    const index = [];
    for (let i = 0; i <= segments; i++) uvs.push(i / segments, 0, i / segments, 1);
    for (let i = 0; i < segments; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(index);
  }
  g.attributes.position.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

export const V = (x, y, z) => new THREE.Vector3(x, y, z);
