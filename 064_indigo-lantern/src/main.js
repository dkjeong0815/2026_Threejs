// Indigo Lantern: 남색 물감 하나와 종이로 찍은 밤. 불빛은 색이 아니라 찍지 않고 남긴 종이이고, 멀어질수록 한 단씩 짙어짐
import * as THREE from 'three/webgpu';
import {
  Fn, attribute, uniform, texture, uv, varying, positionLocal, positionGeometry, float, vec2, vec3, vec4, mix, smoothstep, length, abs, max, min, sin, cos, step, fract, floor, fwidth, log, mx_noise_float,
} from 'three/tsl';
import { $, createRenderer, createPointer, onResize, slider, startLoop } from './stage.js';
import { WIDE, TALL, HORIZON, HAND, BOAT, mulberry, backPlate, frontPlate, createWishes } from './plate.js';

const renderer = await createRenderer({ antialias: false });
renderer.toneMapping = THREE.NoToneMapping;
const back = backPlate();
const front = frontPlate();
const wishes = createWishes();
const target = (w, h) => new THREE.RenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false });
const lightTarget = target(1200, 500);
const bodyTarget = target(3840, 1600);
const u = { time: uniform(0), view: uniform(new THREE.Vector4(0, 0, 17.8, 10)), frame: uniform(new THREE.Vector2(1, 1)) };
const noise = (p) => mx_noise_float(p);

// ---- 풍등 ----
const MAX = 320;
const quads = new THREE.InstancedBufferGeometry();
quads.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
quads.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
quads.setIndex([0, 1, 2, 0, 2, 3]);
const placeA = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage); // x, y, 크기, 기울기
const placeB = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage); // 글씨 칸, 밝기, 씨앗, 켜짐
quads.setAttribute('a', placeA);
quads.setAttribute('b', placeB);
const A = attribute('a', 'vec4');
const B = varying(attribute('b', 'vec4'), 'vB');
const flat = (blend, fragment, position) => {
  const m = Object.assign(new THREE.MeshBasicNodeMaterial(), { transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDst: blend, blendDstAlpha: blend });
  m.positionNode = position;
  m.fragmentNode = fragment;
  const mesh = new THREE.Mesh(quads, m);
  mesh.frustumCulled = false;
  const s = new THREE.Scene();
  s.add(mesh);
  return s;
};
const GLOW = 5.2;
const glowScene = flat(THREE.OneFactor, Fn(() => {
  const d = length(uv().mul(2).sub(1)).mul(GLOW);
  const v = float(1).div(d.mul(d).mul(0.55).add(0.25)).sub(1 / (GLOW * GLOW * 0.55 + 0.25)).max(0).mul(B.y).mul(B.w);
  return vec4(v, 0, 0, 1);
})(), Fn(() => vec3(A.xy.add(positionGeometry.xy.mul(A.z).mul(GLOW)), 0))());
const BOX = 1.12;
const bodyScene = flat(THREE.OneMinusSrcAlphaFactor, Fn(() => {
  const q = uv().mul(2).sub(1).mul(BOX);
  const px = fwidth(q.y).max(1e-4);
  const cut = (d) => smoothstep(px.negate().mul(0.7), px.mul(0.7), d);
  const y = q.y;
  // 위가 둥글고 아래로 좁아지는 종이 자루
  const half = y.mul(0.13).add(0.62).mul(smoothstep(1.02, 0.55, y).pow(0.42).mul(0.97).add(0.03));
  const bottom = float(-0.86).sub(sqrtArc(q.x, 0.52).mul(0.09));
  const body = cut(half.sub(abs(q.x))).mul(cut(y.sub(bottom))).mul(cut(float(0.985).sub(y))).toVar();
  // 종이를 이어 붙인 다섯 폭: 폭마다 한 단씩
  const t = q.x.div(half.max(0.05));
  const tone = float(0).toVar();
  tone.addAssign(cut(t.add(0.72)).oneMinus().mul(1.35));
  tone.addAssign(cut(t.sub(0.42)).mul(0.6));
  tone.addAssign(cut(t.sub(0.78)).mul(1.1));
  const seams = min(min(abs(t.add(0.72)), abs(t.add(0.3))), min(abs(t.sub(0.42)), abs(t.sub(0.78)))).mul(half);
  tone.addAssign(cut(float(0.008).sub(seams)).mul(smoothstep(0.02, 0.008, px)).mul(1.5));
  tone.addAssign(cut(y.sub(0.62).add(t.mul(t).mul(0.1))).mul(0.9)); // 그늘진 정수리
  // 아래 테와 불
  const rimY = y.sub(bottom);
  tone.assign(mix(tone, 3.4, cut(float(0.055).sub(rimY))));
  const flame = length(q.sub(vec2(0, -0.62)).mul(vec2(1, 0.62)));
  tone.assign(mix(tone, 0, cut(float(0.17).sub(flame))));
  // 소원
  const slot = B.x;
  const inside = q.sub(vec2(0, 0.08)).div(vec2(0.92, 1.12)).add(0.5);
  const cell = vec2(slot.mod(4), floor(slot.div(4)));
  const at = vec2(cell.x.add(inside.x.clamp(0.01, 0.99)), float(3).sub(cell.y).add(inside.y.clamp(0.01, 0.99))).div(4);
  const word = texture(wishes.map, at).r.mul(step(0, slot)).mul(step(abs(inside.x.sub(0.5)), 0.49)).mul(step(abs(inside.y.sub(0.5)), 0.49));
  tone.assign(mix(tone, 6.6, smoothstep(0.35, 0.65, word)));
  const cover = body.mul(B.w);
  return vec4(tone.mul(cover), 0, 0, cover);
})(), Fn(() => {
  const q = positionGeometry.xy.mul(A.z).mul(BOX);
  return vec3(A.xy.add(vec2(q.x.mul(cos(A.w)).sub(q.y.mul(sin(A.w))), q.x.mul(sin(A.w)).add(q.y.mul(cos(A.w))))), 0);
})());
function sqrtArc(x, w) { return x.div(w).pow2().oneMinus().max(0).sqrt(); }

// ---- 찍어 내기 ----
const plateUV = (p) => p.div(vec2(WIDE, TALL)).add(0.5);
const targetUV = (p) => p.div(vec2(WIDE, -TALL)).add(0.5);
const LEVELS = [0.13, 0.24, 0.45, 0.85, 1.7]; // 불빛이 한 단씩 밝아지는 경계
const stepped = (i, soft) => {
  const w = fwidth(i).mul(0.75).clamp(0.002, soft);
  return LEVELS.reduce((sum, t) => sum.add(smoothstep(float(t).sub(w), float(t).add(w), i)), float(0));
};
const TONES = ['#f5f2e9', '#dbe1e6', '#b3c2d6', '#839bc0', '#5672a5', '#385287', '#233a6b', '#162852', '#0d1a3a'].map((h) => new THREE.Color(h).convertLinearToSRGB()); // 섞을 때는 눈에 보이는 값으로
const press = (tone) => { // 농담 → 색
  let c = vec3(TONES[0].r, TONES[0].g, TONES[0].b);
  for (let i = 1; i < TONES.length; i++) c = mix(c, vec3(TONES[i].r, TONES[i].g, TONES[i].b), tone.sub(i - 1).clamp(0, 1));
  return c.pow(2.2);
};
const scene = new THREE.Scene();
{
  const m = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
  m.vertexNode = vec4(positionLocal.xy, 0, 1);
  m.colorNode = Fn(() => {
    const p = uv().sub(0.5).mul(u.view.zw).add(u.view.xy).toVar();
    const wob = noise(p.mul(1.6)).mul(0.13).add(noise(p.mul(5)).mul(0.05)).add(1); // 손으로 판 듯 고르지 않은 둘레
    const land = texture(back, plateUV(p));
    const glow = texture(lightTarget.texture, targetUV(p)).r.mul(wob).toVar();
    const lit = stepped(glow, 0.08).toVar();
    const body = texture(bodyTarget.texture, targetUV(p));
    const tone = land.r.mul(8).sub(lit.mul(land.g).mul(0.92)).toVar();
    tone.assign(tone.mul(body.a.oneMinus()).add(body.r));

    // 물: 결을 따라 가로로 잘린 그림자
    const d = float(HORIZON).sub(p.y).max(0);
    const v = log(d.add(0.3)).mul(13);
    const n1 = noise(vec2(p.x.mul(0.62).add(u.time.mul(0.05)), v.add(u.time.mul(0.16))));
    const n2 = noise(vec2(p.x.mul(1.5).sub(u.time.mul(0.08)), v.mul(1.7).add(u.time.mul(0.22))));
    const slip = n1.mul(0.5).add(n2.mul(0.22)).mul(d.mul(0.3).add(0.1));
    const q = vec2(p.x.add(slip), float(HORIZON).add(d.mul(1.6)).add(n2.mul(d).mul(0.12)));
    const mirror = texture(back, plateUV(q)).r.mul(8);
    let shine = float(0);
    let paper = float(0);
    for (const k of [-0.5, -0.17, 0.17, 0.5]) { // 불빛은 세로로 길게 늘어짐
      const o = q.add(vec2(0, d.mul(k * 0.42)));
      shine = shine.add(texture(lightTarget.texture, targetUV(o)).r.mul(0.25));
      paper = paper.add(texture(bodyTarget.texture, targetUV(o)).a.mul(0.25));
    }
    const near = texture(lightTarget.texture, targetUV(p.add(vec2(slip.mul(0.8), 0)))).r;
    const water = mix(float(6.9), mirror.add(0.5), 0.62).add(smoothstep(0.1, 0.16, n1).mul(0.35)).toVar();
    water.subAssign(stepped(shine.add(near.mul(0.75)).mul(n1.mul(0.7).add(1)), 0.05).mul(0.85));
    const cutW = fwidth(paper).clamp(0.01, 0.3);
    water.assign(mix(water, 0.5, smoothstep(float(0.3).sub(cutW), float(0.3).add(cutW), paper.mul(n2.mul(1.5).add(1)))));
    water.subAssign(smoothstep(0.34, 0.37, n2.add(n1.mul(0.3))).mul(0.9)); // 잔물결
    tone.assign(mix(tone, mix(water.clamp(0, 7.6), body.r.div(body.a.max(0.001)), body.a), smoothstep(-0.004, 0.004, d.sub(0.004))));

    const f = texture(front, plateUV(p));
    const fr = f.r.mul(8).sub(stepped(glow.mul(1.9), 0.08).mul(f.g).mul(0.82));
    tone.assign(tone.mul(f.b.oneMinus()).add(fr));

    // 판의 결: 물감이 덜 묻은 자리와 아주 옅은 얼룩
    const grain = noise(p.mul(vec2(46, 58)));
    const miss = smoothstep(0.52, 0.72, grain.add(noise(p.mul(1.1)).mul(0.22)));
    tone.assign(tone.add(noise(p.mul(vec2(1.4, 9))).mul(0.13)).sub(miss.mul(tone).mul(0.16)));
    // 찍지 않은 종이 테두리
    const e = min(u.frame.x.sub(abs(p.x.sub(u.view.x))), u.frame.y.sub(abs(p.y.sub(u.view.y)))).add(noise(p.mul(3.2)).mul(0.012)).add(noise(p.mul(17)).mul(0.006));
    tone.mulAssign(smoothstep(-0.006, 0.006, e));
    const fibre = noise(p.mul(vec2(70, 24))).mul(0.012).add(1);
    return press(tone.clamp(0, 8)).mul(fibre);
  })();
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
  mesh.frustumCulled = false;
  scene.add(mesh);
}

// ---- 떠오르는 길 ----
const rnd = mulberry(2027);
const PRESETS = ['건강', '무탈하게', '고마웠어', '잘 지내', '평안', '다시 봄', '웃는 날', '보고 싶다', '괜찮아', '수고했어'];
const list = [];
let count = 110;
let story = 0;
let wind = 0;
const far = (first, crowd) => { // 건너 마을에서 떠오르는 작은 풍등
  const s = 0.045 + rnd() ** 2.4 * 0.17;
  const l = { x: -1.6 + (rnd() + rnd() + rnd() - 1.5) * 4.6, y: HORIZON + 0.25 + rnd() * 0.2, s, s0: s, slot: -1, age: 0, seed: rnd() * 50, v: 0.09 + s * 0.55, stream: rnd() - 0.5, on: 0, near: false, crowd };
  if (crowd) { l.v *= 1.7; l.x = -9 + rnd() * 18; l.age = -rnd() * 11; l.v *= 0.75 + rnd() * 0.6; }
  if (first) { l.y += rnd() * 5.6; l.on = 1; l.age = 30; l.x += (l.y + 1) * 0.35; }
  return l;
};
let slot = 0;
let preset = 0;
let held = null;
const input = $('wish');
const wording = () => input.value.trim() || PRESETS[preset % PRESETS.length];
function prepare() {
  held = { x: HAND.x, y: HAND.y, s: HAND.s, s0: HAND.s, slot, age: 0, seed: rnd() * 50, on: 0, near: true, stream: 0, held: true, v: 0.42 };
  slot = (slot + 1) % 16;
  wishes.write(held.slot, wording());
  list.push(held);
}
let wait = 0;
function release() {
  if (!held || held.on < 0.6) return false;
  Object.assign(held, { held: false, age: 0 });
  held = null;
  if (input.value.trim()) input.value = ''; else preset++;
  wait = 3.4;
  since = 0;
  return true;
}
let since = 0;
input.addEventListener('input', () => { since = 0; if (held) wishes.write(held.slot, wording()); });
let sending = false; // 한글은 마지막 글자가 완성된 뒤에 띄움
input.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  if (e.isComposing) sending = true;
  else release();
});
input.addEventListener('compositionend', () => { if (sending) setTimeout(release); sending = false; });
$('many').addEventListener('click', () => { for (let i = 0; i < 80 && list.length < MAX - 24; i++) list.push(far(false, true)); release(); });
slider('count', (v) => { count = v; });
const pointer = createPointer({ up: (p) => { if (p.moved < 0.05) release(); } });
document.fonts?.load("700 80px 'Nanum Myeongjo'").catch(() => {});
for (let i = 0; i < 26; i++) list.push(far(true));
list.push({ x: BOAT.x + 0.1, y: BOAT.y, s: BOAT.s, s0: BOAT.s, slot: -1, age: 0, seed: 3, on: 1, fixed: true });
prepare();
held.on = 1;

onResize(renderer, (aspect) => {
  const h = Math.min(TALL, WIDE / aspect);
  const w = h * aspect;
  const x = aspect < 1 ? HAND.x - 0.55 : aspect < 1.5 ? 1.2 : 0;
  u.view.value.set(Math.max(-12 + w / 2, Math.min(12 - w / 2, x)), 0, w, h);
  const margin = Math.min(w, h) * 0.026;
  u.frame.value.set(w / 2 - margin, h / 2 - margin);
});

const camera = new THREE.OrthographicCamera(-WIDE / 2, WIDE / 2, TALL / 2, -TALL / 2, -1, 1);
renderer.setClearColor(0x000000, 0);
function update(dt) {
  u.time.value += dt;
  const t = u.time.value;
  story = Math.min(1, story + dt / 75);
  const push = pointer.inside && pointer.idle < 3 ? pointer.x * 0.9 : 0;
  wind += (push - wind) * Math.min(1, dt * 0.8);
  if (!held && (wait -= dt) < 0) prepare();
  since += dt;
  if (held && since > 9 && document.activeElement !== input) release(); // 가만히 두면 하나씩
  const want = count * (0.22 + 0.78 * story);
  if (list.length < want && rnd() < dt * (1.2 + count / 28)) list.push(far());
  for (let i = list.length - 1; i >= 0; i--) {
    const l = list[i];
    l.age += dt;
    if (l.age < 0) continue;
    l.on = Math.min(1, l.on + dt * (l.near ? 0.9 : 0.6));
    if (l.fixed) { l.y = BOAT.y + Math.sin(t * 0.8) * 0.012; continue; }
    if (l.held) { l.y = HAND.y + Math.sin(t * 1.1) * 0.015; l.s = HAND.s * (0.35 + 0.65 * (1 - (1 - l.on) ** 3)); continue; }
    const up = Math.min(1, l.age / 2.5);
    if (l.near) {
      l.s = HAND.s / (1 + l.age * 0.042);
      l.y += dt * l.v * up * (0.45 + 0.55 * (l.s / HAND.s));
      l.x += dt * up * l.s * (-0.17 + wind * 0.9 + Math.sin(t * 0.4 + l.seed) * 0.14);
    } else {
      const lane = -3.4 + (l.y + 1.2) * 0.95 + Math.sin(l.y * 0.75 + 0.6) * 1.5 + l.stream * (3.2 + l.y * 0.7); // 하늘에 난 굽은 길
      l.s = l.s0 * (1 + 0.1 * Math.sin(l.seed));
      l.y += dt * l.v * up;
      l.x += dt * ((l.crowd ? 0 : (lane - l.x) * 0.045) + l.s * (wind * 1.6 + Math.sin(t * 0.3 + l.seed) * 0.35));
    }
    if (l.y > 5.1 + l.s * 1.2 || Math.abs(l.x) > 13) list.splice(i, 1);
  }
  list.sort((a, b) => a.s - b.s);
  let n = 0;
  for (const l of list) {
    if (l.age < 0 || n >= MAX) continue;
    placeA.array.set([l.x, l.y, l.s, Math.sin(t * 0.7 + l.seed) * 0.045 * (l.held ? 0.3 : 1) - wind * 0.1], n * 4);
    placeB.array.set([l.slot, 1 + 0.07 * Math.sin(t * 3.1 + l.seed) + 0.05 * Math.sin(t * 7.3 + l.seed * 2), l.seed, l.on], n * 4);
    n++;
  }
  quads.instanceCount = n;
  placeA.needsUpdate = placeB.needsUpdate = true;
}
startLoop(renderer, {
  render: () => {
    renderer.setRenderTarget(lightTarget);
    renderer.render(glowScene, camera);
    renderer.setRenderTarget(bodyTarget);
    renderer.render(bodyScene, camera);
    renderer.setRenderTarget(null);
    renderer.render(scene, camera);
  },
}, update, pointer);

window.__state = () => [list.length, Boolean(held), slot, story.toFixed(2)].join();
window.__release = release;
window.__ready = true;
