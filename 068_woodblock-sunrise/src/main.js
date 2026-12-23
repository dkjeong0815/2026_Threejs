// Sunrise: 색판 열 장을 차례로 겹쳐 찍는 목판화. 한 판을 찍을 때마다 해가 한 뼘씩 떠오름
import * as THREE from 'three/webgpu';
import { Fn, uniform, texture, uv, float, vec2, vec3, mix, smoothstep, step, length, max, abs, sin, exp, clamp } from 'three/tsl';
import { $, createRenderer, createPointer, fullscreen, onResize, slider, startLoop } from './stage.js';
import { createTimeline, mulberry, smooth } from './time.js';
import { carve, grain, NAMES, TALL } from './plates.js';

const N = NAMES.length;
const renderer = await createRenderer({ antialias: false });
renderer.toneMapping = THREE.NoToneMapping;

// ---- 물감 (바탕, 해, 노을, 하늘, 구름, 먼 산, 가운데 산, 앞산, 언덕, 먹, 도장) ----
const PALETTES = [
  { name: '새벽', c: ['#f7dfa6', '#e2452b', '#f3a488', '#4a78a8', '#c9a3b4', '#93aed0', '#7ba0bd', '#5f9a8c', '#2f5f60', '#1d2233', '#c5281c'] },
  { name: '남색', c: ['#e9ecdf', '#dd3f2a', '#c3d3df', '#24508c', '#a9bdd6', '#8fb0d2', '#5f8ec0', '#3a6ba8', '#234a85', '#141d3c', '#c5281c'] },
  { name: '단풍', c: ['#fbe3a0', '#d9331f', '#f5b05e', '#7d5a86', '#dba58c', '#c89a9d', '#b4766c', '#a8603a', '#5b3f3c', '#2a1a1c', '#c5281c'] },
];
const ink = PALETTES[0].c.map((c) => uniform(new THREE.Color(c)));
const goal = PALETTES[0].c.map((c) => new THREE.Color(c));
let palette = 0;
$('color').addEventListener('click', () => {
  palette = (palette + 1) % PALETTES.length;
  PALETTES[palette].c.forEach((c, i) => goal[i].set(c));
  $('color').textContent = `물감: ${PALETTES[palette].name}`;
});

// ---- 그림판 ----
const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
const maps = [0, 1, 2].map(() => texture(blank));
const g0 = grain();
const grainMap = new THREE.DataTexture(g0.data, g0.size, g0.size);
grainMap.wrapS = grainMap.wrapT = THREE.RepeatWrapping;
grainMap.minFilter = THREE.LinearMipmapLinearFilter;
grainMap.magFilter = THREE.LinearFilter;
grainMap.generateMipmaps = true;
grainMap.anisotropy = 4;
grainMap.needsUpdate = true;
// 손으로 문지른 자리
const [HW, HH] = [64, 40];
const hand = new Float32Array(HW * HH);
const handData = new Uint8Array(HW * HH * 4);
const handMap = new THREE.DataTexture(handData, HW, HH);
handMap.minFilter = handMap.magFilter = THREE.LinearFilter;
handMap.needsUpdate = true;

const u = {
  t: uniform(0), shift: uniform(1), wide: uniform(17.6), view: uniform(new THREE.Vector4(0, 0, 20, 12)),
  sun: uniform(new THREE.Vector3(0, 4, 1.4)), pad: uniform(new THREE.Vector3(0, 0, 0)),
};
const rnd = mulberry(12);
const OFF = Array.from({ length: 11 }, () => [(rnd() - 0.5) * 0.045, (rnd() - 0.5) * 0.036]);
OFF[9] = [0, 0];

const picture = Fn(() => {
  const p = uv().sub(0.5).mul(u.view.zw).add(u.view.xy); // 종이 위 자리. 그림은 x ±wide/2, y 0..10
  const fibre = texture(grainMap, p.mul(0.11)).a;
  const fine = texture(grainMap, p.mul(0.37).add(0.3)).g;
  const paper = vec3(0.905, 0.855, 0.745).mul(fibre.sub(0.5).mul(0.075).add(1)).mul(fine.sub(0.5).mul(0.05).add(1)).toVar();
  const q = vec2(p.x.div(u.wide).add(0.5), p.y.div(TALL));
  // 문지름: 위에서 아래로 다섯 줄, 두 번
  const wobble = texture(grainMap, p.mul(0.05)).b;
  const row = clamp(float(1).sub(q.y), 0, 0.999).mul(5);
  const line = row.floor();
  const way = line.mod(2);
  const along = mix(q.x, float(1).sub(q.x), way);
  const order = line.add(along).add(row.fract().sub(0.5).mul(0.35)).add(wobble.sub(0.5).mul(0.8)).div(5);
  const rubbed = texture(handMap, q).r;
  const color = paper.toVar();
  const edge = (v) => { // 그림의 네 가장자리. 판이 조금 울퉁불퉁
    const b = wobble.sub(0.5).mul(0.03);
    return smoothstep(0, 0.012, v.x.mul(u.wide).add(b)).mul(smoothstep(0, 0.012, float(1).sub(v.x).mul(u.wide).add(b))).mul(smoothstep(0, 0.012, v.y.mul(TALL).add(b))).mul(smoothstep(0, 0.012, float(1).sub(v.y).mul(TALL).add(b)));
  };
  for (let i = 0; i < 11; i++) {
    const turn = Math.min(i, N - 1); // 도장은 먹선과 함께
    const o = q.sub(vec2(OFF[i][0], OFF[i][1]).mul(u.shift).div(vec2(u.wide, TALL)));
    const map = maps[i >> 2];
    const ch = 'xyzw'[i % 4];
    const shape = map.sample(o)[ch].toVar();
    const soft = map.sample(o).level(4)[ch];
    const y = o.y.mul(TALL);
    if (i === 1) { // 해: 산에 가려지고 먼저 찍힌 자리에 겹침
      const d = length(vec2(p.x.sub(u.sun.x), p.y.sub(u.sun.y)));
      const chip = wobble.sub(0.5).mul(0.035);
      shape.assign(smoothstep(0.012, -0.012, d.sub(u.sun.z).add(chip)).mul(maps[2].sample(o).w));
    }
    if (i === 2) shape.mulAssign(maps[2].sample(o).w.mul(0.86).add(0.14)); // 노을은 하늘에, 땅에는 옅게만
    if (i === 2) shape.mulAssign(smoothstep(8.2, 4.4, y).mul(0.95).add(exp(length(p.sub(u.sun.xy)).mul(-0.42)).mul(0.5)).mul(smoothstep(0.5, 3.5, y).mul(0.7).add(0.3)).min(1));
    if (i === 3) shape.mulAssign(smoothstep(6.3, 9.9, y.add(wobble.mul(0.5))).pow(1.25));
    const seed = vec2(i * 0.37 + 0.11, i * 0.61 + 0.05);
    const wood = texture(grainMap, vec2(o.x.mul(u.wide).mul(0.085), o.y.mul(TALL).mul(0.1)).add(seed));
    const speck = texture(grainMap, p.mul(0.29).add(seed));
    const press = clamp(u.t.sub(turn), 0, 1);
    // 첫 문지름은 성기고 두 번째에 물감이 다 옮아옴
    const a = smoothstep(order.mul(0.44), order.mul(0.44).add(0.07), press.mul(1.08));
    const b = smoothstep(order.mul(0.44).add(0.47), order.mul(0.44).add(0.54), press.mul(1.08));
    const auto = a.mul(0.5).add(b.mul(0.5));
    const now = step(turn, u.t.add(0.0001)).mul(step(u.t, turn + 0.9999));
    const got = max(auto, rubbed.mul(now)).mul(edge(o));
    const mottled = smoothstep(got.oneMinus().mul(1.15).sub(0.28), got.oneMinus().mul(1.15).add(0.12), speck.g.mul(0.62).add(speck.b.mul(0.38)));
    const rim = shape.sub(soft).max(0).mul(0.34); // 판 가장자리로 밀려난 물감
    const heavy = i === 9 || i === 10 || i === 1;
    const veins = float(1).sub(wood.r.mul(heavy ? 0.14 : 0.36));
    const thin = smoothstep(0.1, 0.42, speck.g.add(speck.b.sub(0.5).mul(0.35))).mul(0.2).add(0.8); // 깨알처럼 비친 종이
    const k = shape.mul(mottled).mul(got.min(1)).mul(veins.mul(thin).add(rim)).clamp(0, 1);
    color.mulAssign(mix(vec3(1), ink[i], k.mul(i === 9 ? 0.96 : 1)));
  }
  // 종이 가장자리의 맞춤표와 물감 띠
  const r = p.sub(vec2(u.wide.mul(0.5), -0.42));
  for (let i = 0; i < N; i++) {
    const c = r.sub(vec2(i * 0.3 - 2.95, 0));
    const box = smoothstep(0.012, -0.012, max(abs(c.x), abs(c.y)).sub(0.115).add(wobble.sub(0.5).mul(0.02)));
    color.mulAssign(mix(vec3(1), ink[i], box.mul(clamp(u.t.sub(i).mul(1.4), 0, 1)).mul(fine.mul(0.5).add(0.62)).min(1)));
  }
  // 바렌: 대껍질로 싼 둥근 문지르개
  const bp = p.sub(u.pad.xy);
  const bd = length(bp);
  const shade = smoothstep(0.98, 0.5, length(bp.sub(vec2(0.1, -0.13)))).mul(0.34);
  color.mulAssign(float(1).sub(shade.mul(u.pad.z)));
  const husk = sin(bp.x.mul(0.94).add(bp.y.mul(0.34)).mul(46).add(fine.mul(2))).mul(0.05).add(0.95).mul(smoothstep(0.62, 0.1, length(bp.sub(vec2(-0.16, 0.2)))).mul(0.16).add(0.86));
  const knot = smoothstep(0.02, -0.02, abs(bp.x.mul(0.34).sub(bp.y.mul(0.94))).sub(0.085)).mul(0.17);
  color.assign(mix(color, vec3(0.66, 0.47, 0.25).mul(husk).mul(knot.oneMinus()).mul(smoothstep(0.62, 0.54, bd).mul(0.35).add(0.65)), smoothstep(0.62, 0.605, bd).mul(u.pad.z)));
  return color;
});
const scene = new THREE.Scene();
scene.add(fullscreen(picture()));
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);

// ---- 조작 ----
let time = null;
let rush = 0; // 클릭으로 이 판까지 찍기
let busy = false;
const at = (p) => [(p.x * u.view.value.z) / 2 + u.view.value.x, (p.y * u.view.value.w) / 2 + u.view.value.y];
const pointer = createPointer({
  move: (p, m) => {
    if (!p.down || p.moved < 0.02) return;
    busy = true;
    rush = 0;
    rub(...at(p), (m.dx * u.view.value.z) / 2, (m.dy * u.view.value.w) / 2);
  },
  up: (p) => {
    if (p.moved >= 0.02) { busy = false; return; }
    if (time.value >= N - 0.01) { hand.fill(0); time.set(0); rush = 0; } else rush = Math.min(N, Math.floor(time.value + 1.02));
  },
  wheel: (dy) => { rush = 0; time.scroll(dy); },
});
function rub(x, y, dx, dy) {
  if (time.value >= N) return;
  if (time.value % 1 > 0.02 && time.value % 1 < 0.98 && hand.every((v) => v < 0.02)) time.set(Math.floor(time.value)); // 찍던 판을 손으로 이어받음
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 0.25));
  for (let q = 0; q < n; q++) {
    const [cx, cy] = [((x - (dx * q) / n) / u.wide.value + 0.5) * HW - 0.5, ((y - (dy * q) / n) / TALL) * HH - 0.5];
    const [rx, ry] = [(0.95 / u.wide.value) * HW, (0.95 / TALL) * HH];
    for (let j = Math.max(0, Math.floor(cy - ry)); j <= Math.min(HH - 1, cy + ry); j++) for (let i = Math.max(0, Math.floor(cx - rx)); i <= Math.min(HW - 1, cx + rx); i++) {
      const d = Math.hypot((i - cx) / rx, (j - cy) / ry);
      if (d < 1) hand[j * HW + i] = Math.min(1, hand[j * HW + i] + (1 - d * d) * 0.55);
    }
  }
  time.set(Math.floor(time.value + 0.02));
  let sum = 0;
  for (const v of hand) sum += Math.min(1, v * 1.4);
  if (sum / hand.length > 0.72) { hand.fill(1); done = 0.35; }
}
let done = 0; // 거의 다 문지르면 나머지는 저절로
time = createTimeline({ max: N, seconds: 34, rest: 40, pointer, wheel: 0.0006 });
$('time').addEventListener('input', () => { rush = 0; hand.fill(0); });
slider('shift', (v) => { u.shift.value = v; });

let ratio = 0;
let textures = [];
function engrave(wide) {
  const { maps: data, w, h, sunX, sunR } = carve(wide);
  textures.forEach((t) => t.dispose());
  textures = data.map((d, i) => {
    const t = new THREE.DataTexture(d, w, h);
    t.flipY = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.needsUpdate = true;
    maps[i].value = t;
    return t;
  });
  u.wide.value = wide;
  u.sun.value.set(sunX, 0, sunR);
}
let timer = 0;
onResize(renderer, (aspect) => {
  const wide = aspect < 1 ? 6.6 : Math.min(19, Math.max(14, 11.5 * aspect * 0.885));
  const frame = () => { // 종이의 여백까지 들어오게
    const [fw, fh] = [u.wide.value + (aspect < 1 ? 0.7 : 1.3), aspect < 1 ? 12 : 11.55];
    const vh = Math.max(fh, fw / aspect);
    u.view.value.set(0, aspect < 1 ? 4.2 : 4.78, vh * aspect, vh);
  };
  if (!ratio) { engrave((ratio = wide)); frame(); } else if (Math.abs(ratio - wide) > 0.3) { clearTimeout(timer); timer = setTimeout(() => { engrave((ratio = wide)); frame(); }, 300); } else frame();
});

const low = 3.4;
let last = '';
function update(dt) {
  let t;
  if (rush) { t = Math.min(rush, time.value + dt * 0.62); time.set(t); if (t >= rush) rush = 0; } else if (busy || done) t = time.value;
  else {
    const was = Math.floor(time.value);
    t = time.step(dt);
    if (Math.floor(t) !== was && hand.some((v) => v > 0)) hand.fill(0);
  }
  if (done > 0 && (done -= dt) <= 0) { done = 0; time.set(Math.floor(time.value + 0.02) + 1); hand.fill(0); t = time.value; }
  if (rush && t % 1 > 0.97) hand.fill(0);
  u.t.value = t;
  for (let i = 0; i < hand.length; i++) handData[i * 4] = hand[i] * 255;
  handMap.needsUpdate = true;
  // 해: 판마다 앞부분에서 한 뼘 오르고 멈춤
  let y = 0;
  for (let i = 1; i < N; i++) y += smooth(t, i, i + 0.75);
  const high = ratio < 9 ? 6.35 : 6.55;
  u.sun.value.y = low + (high - low) * (0.42 * smooth(t, 1, 1.02) + (0.58 * y) / (N - 1));
  // 문지르개
  const f = t % 1;
  const showing = busy ? 1 : t < N && f > 0.004 && f < 0.995 ? 1 : 0;
  const pad = u.pad.value;
  pad.z += (showing - pad.z) * (1 - Math.exp(-dt * 9));
  if (busy) [pad.x, pad.y] = at(pointer);
  else if (showing) {
    const k = ((f * 1.08) % 0.47) / 0.44;
    const s = Math.min(4.999, Math.max(0, k * 5));
    const r = Math.floor(s);
    const a = r % 2 ? 1 - (s - r) : s - r;
    pad.x = (a - 0.5) * u.wide.value + Math.cos(t * 95) * 0.3;
    pad.y = TALL * (1 - (r + 0.5) / 5) + Math.sin(t * 95) * 0.42;
  }
  ink.forEach((c, i) => c.value.lerp(goal[i], 1 - Math.exp(-dt * 3)));
  const i = Math.min(N - 1, Math.floor(t + 0.001));
  const say = t >= N - 0.01 ? '이천이십칠 년, 첫 해' : `${['첫째', '둘째', '셋째', '넷째', '다섯째', '여섯째', '일곱째', '여덟째', '아홉째', '열째'][i]} 판, ${NAMES[i]}`;
  if (say !== last) $('caption').textContent = last = say;
}
startLoop(renderer, { render: () => renderer.render(scene, camera) }, update, pointer);

window.__time = (v) => { hand.fill(0); time.set(v); };
window.__state = () => [time.value.toFixed(2), u.sun.value.y.toFixed(2), $('caption').textContent].join();
window.__ready = true;
