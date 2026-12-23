// Ink Bell: 종소리가 물결처럼 지나간 자리마다 먹이 스며, 겸재 정선의 인왕제색도가 됨
import * as THREE from 'three/webgpu';
import {
  Fn, attribute, uniform, uniformArray, texture, uv, varying, positionLocal, positionWorld, float, vec2, vec3, vec4, mix, smoothstep, length, abs, max, min, exp, sin, step, mx_noise_float,
} from 'three/tsl';
import { $, createRenderer, createPointer, onResize, slider, startLoop } from './stage.js';
import { createPaper } from './paper.js';
import { createPainting, BELL, HIT, STRIKES } from './painting.js';
import { createBellSound } from './sound.js';

const renderer = await createRenderer({ antialias: false });
renderer.toneMapping = THREE.NoToneMapping;

// ---- 종이: 바탕(장황) 위에 놓인 한지 한 장. 원화와 같은 비율 ----
const WIDE = 22;
const TALL = 12.375;
const W = 1920;
const H = 1080;
const SHEET = vec2(17.2, (17.2 * 2583) / 4449);
const target = (w = W, h = H) => new THREE.RenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false });
const paperMap = createPaper();

// 원화에서 뽑은 먹의 짙기, 스며드는 순서, 붉은 도장
const BASE = `${import.meta.env.BASE_URL}assets/image/inwangjesaekdo/`;
const loader = new THREE.TextureLoader();
const [inkMap, orderMap, sealMap] = await Promise.all(['ink.webp', 'order.png', 'seal.png'].map((f) => loader.loadAsync(BASE + f)));
for (const t of [inkMap, orderMap, sealMap]) t.colorSpace = THREE.NoColorSpace;
inkMap.anisotropy = 8;
Object.assign(orderMap, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });

const u = {
  time: uniform(0),
  bleed: uniform(1),
  clear: uniform(1), // 1이면 새 종이
  fade: uniform(0), // 종이를 갈 때 옅어짐
  add: uniform(0),
  bell: uniform(1), // 그림이 차오를수록 종은 옅어짐
  rings: uniformArray(Array.from({ length: STRIKES + 1 }, () => new THREE.Vector4(-9, -9, -9, 0)), 'vec4'), // 물결의 이전 반지름, 지금 반지름, 마른 자리의 반지름
  waves: uniformArray(Array.from({ length: 6 }, () => new THREE.Vector4(-9, 0, 0, 0)), 'vec4'), // 지나가는 물결: 반지름, 세기
  shake: uniform(0),
  swing: uniform(0), // 당목이 종 쪽으로 나간 거리
  view: uniform(new THREE.Vector4(0, 0, 17.8, 10)), // 가운데 x, y, 너비, 높이
};
const UP = -1; // 그려 둔 화면은 맨 윗줄이 0
const toUV = (p) => p.div(vec2(WIDE, TALL * UP)).add(0.5);
const grainAt = (p) => texture(paperMap, p.mul(0.19));
const HITV = vec2(HIT.x, HIT.y);
const onSheet = (p) => p.div(SHEET).add(0.5);
const inside = (p, soft) => { const q = SHEET.mul(0.5).sub(abs(p)); return smoothstep(0, soft, min(q.x, q.y)); };

// ---- 원화를 서른세 번에 나누는 법 ----
const reachTo = (p) => length(p.sub(HITV)).add(mx_noise_float(p.mul(0.9)).mul(0.5));
/** 옅은 먹과 짙은 먹 */
const inkAt = (p) => {
  const q = onSheet(p);
  const t = texture(inkMap, q).r;
  const w = texture(inkMap, q).level(4.5).r;
  const full = t.mul(t).mul(3.6);
  const wash = min(full, w.mul(w).mul(3.6 * 0.24).mul(mx_noise_float(p.mul(0.8)).mul(0.45).add(mx_noise_float(p.mul(2.7)).mul(0.25)).add(0.95)));
  return vec2(wash, full.sub(wash));
};
const TAPS = [[0, 0], [1, 0.2], [-0.7, 0.75], [-0.4, -0.95], [0.5, -0.6], [0.15, 0.6], [-0.95, -0.1], [0.7, 0.8], [-0.35, 0.3], [0.45, 0.1], [-0.1, -0.45], [0.95, -0.4]];
/** 이웃한 조각들의 순서를 섞어, 조각 사이의 이음매를 부드럽게 함. pick(물결) → 0..1 */
const share = (p, pick) => {
  const g = grainAt(p);
  const f = texture(paperMap, p.mul(0.61));
  const wide = g.r.mul(0.5).add(0.25);
  const at = p.add(vec2(f.b, texture(paperMap, p.mul(0.61).add(0.37)).b).sub(0.5).mul(0.07)).add(vec2(g.g, f.g).sub(0.5).mul(0.35)); // 닥 섬유를 따라 들쭉날쭉하게
  const sum = vec2(0).toVar();
  for (const [x, y] of TAPS) {
    const o = texture(orderMap, onSheet(at.add(vec2(x, y).mul(wide)))).level(0).rg.mul(255 / 7).add(0.5);
    sum.addAssign(vec2(pick(u.rings.element(o.x.toInt())), pick(u.rings.element(o.y.toInt()))));
  }
  return sum.div(TAPS.length);
};
const passing = (d) => (ring) => { const f = (r) => smoothstep(0, 1.1, r.sub(d)); return f(ring.y).sub(f(ring.x)); };
const settled = (d) => (ring) => smoothstep(0, 4.5, ring.z.sub(d));

// ---- 붓: 이번 순간에 종이에 닿는 물(r)과 먹(g) ----
const inkScene = new THREE.Scene();
const inkCamera = new THREE.OrthographicCamera(-WIDE / 2, WIDE / 2, TALL / 2, -TALL / 2, -1, 1);
const adding = { transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor };
function brushMaterial(dry) { // dry: 번지고 마른 뒤 종이에 남는 획
  const m = Object.assign(new THREE.MeshBasicNodeMaterial(), adding);
  const a = varying(attribute('along', 'vec4'), 'vA');
  const b = varying(attribute('ink', 'vec4'), 'vB');
  const seed = varying(attribute('seed', 'float'), 'vSeed');
  const ring = varying(u.rings.element(attribute('ink', 'vec4').w.add(0.5).toInt()), 'vRing');
  m.fragmentNode = Fn(() => {
    const p = positionWorld.xy;
    const d = reachTo(p);
    const now = dry ? settled(d)(ring) : passing(d)(ring);
    const hair = mx_noise_float(vec3(a.x.mul(1.1).add(seed), a.y.mul(5.5), seed)).mul(0.5).add(0.5); // 붓털 자국과 마른 갈라짐
    const body = smoothstep(1.02, mix(float(0.72), float(0.05), smoothstep(0.35, 0.39, b.y)), abs(a.y).add(hair.sub(0.5).mul(0.35)));
    const need = b.z.mul(a.z.mul(0.62).add(0.3));
    const touch = smoothstep(need.sub(0.16), need.add(0.12), hair.mul(0.72).add(grainAt(p).r.mul(0.42)));
    const stroke = body.mul(touch).mul(hair.mul(0.5).add(0.72));
    return vec4(stroke.mul(b.y), stroke.mul(b.x), body, 0).mul(now);
  })();
  return m;
}
const [wetBrush, dryBrush] = [brushMaterial(false), brushMaterial(true)];
let sheet = createPainting(2027);
const inkMesh = new THREE.Mesh(sheet.geometry, wetBrush);
inkMesh.frustumCulled = false;
inkMesh.renderOrder = 1;
{
  const m = Object.assign(new THREE.MeshBasicNodeMaterial(), adding);
  m.fragmentNode = Fn(() => {
    const p = positionWorld.xy;
    const part = share(p, passing(reachTo(p)));
    const ink = inkAt(p).mul(part);
    const amount = ink.x.add(ink.y);
    return vec4(amount.mul(0.32).add(part.x.add(part.y).mul(0.05)).min(0.6).mul(inside(p, 0.2)), amount.mul(0.34), 0, 0);
  })();
  const painting = new THREE.Mesh(new THREE.PlaneGeometry(17.2, (17.2 * 2583) / 4449), m);
  painting.name = 'painting';
  inkScene.add(painting, inkMesh);
}
const source = target();
const bellMap = target();

// ---- 스밈: r 물 · g 물에 뜬 먹 · b 종이에 앉은 먹 ----
const state = [target(), target()];
const before = texture(state[0].texture);
const fresh = texture(source.texture);
const soak = new THREE.NodeMaterial();
soak.blending = THREE.NoBlending;
soak.fragmentNode = Fn(() => {
  const q = uv();
  const e = vec2(1 / W, 1 / H);
  const world = q.sub(0.5).mul(vec2(WIDE, TALL * UP));
  const s = before.sample(q).toVar();
  const grain = grainAt(world).r;
  const water = s.r.toVar();
  const ink = s.g.toVar();
  const hold = grain.oneMinus().mul(0.13).add(0.015); // 이만큼 젖어야 옆으로 번짐
  const speed = grain.mul(0.9).add(0.25).mul(0.2).mul(u.bleed.min(1.15));
  for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const o = before.sample(q.add(e.mul(vec2(x, y))));
    const flow = o.r.sub(s.r).mul(speed).mul(smoothstep(hold, hold.add(0.05), max(o.r, s.r)));
    water.addAssign(flow);
    // 먹은 물을 따라 움직임: 들어올 때는 이웃의 농도, 나갈 때는 제 농도
    ink.addAssign(max(flow, 0).mul(o.g.div(o.r.add(0.02)).min(4)).add(min(flow, 0).mul(s.g.div(s.r.add(0.02)).min(4))));
  }
  const dry = float(0.0004).div(u.bleed.mul(0.7).add(0.3));
  water.assign(max(water.sub(dry).mul(0.9992), 0));
  ink.assign(max(ink, 0));
  // 물이 마르는 곳에 먹이 앉음. 앉은 번짐은 서서히 걷히고 그 자리에 원화의 획이 남음
  const sunk = ink.mul(mix(float(0.09), float(0.0035), smoothstep(0.01, 0.16, water)));
  const add = fresh.sample(q).mul(u.add);
  return vec4(water.add(add.r).min(1.4), ink.sub(sunk).add(add.g), s.b.add(sunk).mul(0.9983), 1).mul(u.clear.oneMinus());
})();
const soakQuad = new THREE.QuadMesh(soak);

// ---- 화면: 종이 위의 먹 ----
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-9, 9, 5, -5, -1, 1);
const now = texture(state[0].texture);
{
  const m = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
  m.vertexNode = vec4(positionLocal.xy, 0, 1);
  m.colorNode = Fn(() => {
    const p = uv().sub(0.5).mul(u.view.zw).add(u.view.xy).toVar();
    // 종이 울리면 종이 파르르 떨림
    const near = smoothstep(1.55, 1.1, length(p.sub(vec2(BELL.x, 2.1)).mul(vec2(1, 0.62))));
    const b = p.add(vec2(sin(u.time.mul(61)).mul(u.shake).mul(near).mul(0.02), 0)).toVar();
    // 당목은 줄 끝에 매달려 흔들리며 종을 침
    const hang = float(4.4).sub(b.y).div(4.4 - HIT.y).clamp(0, 1.1);
    const beside = smoothstep(5.02, 5.06, b.x).mul(smoothstep(7.75, 7.25, b.x)).mul(smoothstep(0.82, 1.02, b.y));
    b.x.assign(mix(b.x, max(b.x.add(u.swing.mul(hang)), 5.06), beside)); // 종의 몸은 끌려오지 않게
    const d = length(p.sub(HITV)).add(mx_noise_float(p.mul(0.9)).mul(0.12));
    const front = float(0).toVar();
    for (let i = 0; i < 6; i++) {
      const w = u.waves.element(i);
      const k = d.sub(w.x);
      front.addAssign(exp(k.mul(k).mul(-26)).add(exp(k.add(0.42).pow2().mul(-60)).mul(0.5)).add(exp(k.add(0.75).pow2().mul(-90)).mul(0.28)).mul(w.y));
    }
    const s = now.sample(toUV(p));
    const g = grainAt(p);
    const fine = texture(paperMap, p.mul(0.61)).b;
    // 원화의 획
    const part = share(p, settled(reachTo(p)));
    const ink = inkAt(p).mul(part);
    // 종. 뒤의 산수를 가리다가 함께 옅어짐
    const bell = texture(bellMap.texture, toUV(b));
    const cover = bell.b.min(1).mul(u.bell);
    const wet = s.b.add(s.g.mul(0.92)).mul(2.95).mul(cover.mul(0.85).oneMinus());
    const tooth = g.g.sub(0.5).mul(0.4).add(g.r.sub(0.5).mul(0.25)).add(1);
    const sheet_ = inside(p.add(vec2(mx_noise_float(p.yx.mul(1.7)), mx_noise_float(p.mul(1.7).add(5))).mul(0.018)), 0.02);
    const density = ink.x.add(ink.y).mul(1.12).mul(cover.mul(0.96).oneMinus()).add(wet).add(bell.g.mul(u.bell).mul(2.95)).mul(tooth).add(front.mul(0.26)).mul(u.fade.oneMinus()).mul(sheet_);
    const texture_ = g.g.sub(0.5).mul(0.16).add(1).add(fine.sub(0.5).mul(0.025)).add(g.r.sub(0.5).mul(0.05));
    const base = vec3(0.905, 0.872, 0.795).mul(texture_).toVar(); // 선형 공간의 미색
    base.mulAssign(s.r.mul(0.09).add(front.mul(0.045)).oneMinus()); // 젖은 종이는 조금 어두움
    // 한지 둘레의 비단 바탕
    const weave = sin(p.x.mul(210)).mul(sin(p.y.mul(210))).mul(0.02).add(1);
    const q = abs(p.sub(vec2(0.03, -0.05))).sub(SHEET.mul(0.5));
    const shadow = exp(length(max(q, 0)).mul(-9)).mul(0.22).oneMinus();
    const silk = vec3(0.70, 0.655, 0.565).mul(weave).mul(g.r.sub(0.5).mul(0.05).add(1)).mul(shadow);
    const c = mix(silk, base.mul(exp(density.mul(vec3(1.0, 0.955, 0.885)).negate()).mul(0.985).add(0.006)), sheet_).toVar();
    // 원화의 붉은 도장
    const o = onSheet(p);
    const z = o.sub(vec2(0.936165, 1 - 0.310879)).div(vec2(0.972129 - 0.936165, 0.310879 - 0.212544));
    const hit = step(0, z.x).mul(step(z.x, 1)).mul(step(0, z.y)).mul(step(z.y, 1));
    const mark = texture(sealMap, z).r.mul(hit).mul(part.y).mul(u.fade.oneMinus());
    c.assign(mix(c, c.mul(vec3(0.86, 0.2, 0.13)), mark.mul(0.8)));
    return c;
  })();
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
  mesh.frustumCulled = false;
  scene.add(mesh);
}

// ---- 종 치기 ----
const rings = u.rings.array;
const waves = u.waves.array;
const running = []; // { layer, t, speed }
let count = 0;
let wait = 1.2;
let gap = 4.5;
let rest = 0;
let turning = null; // 새 종이로 가는 중
let waveNo = 0;
let sound = null;
let sounding = false;
$('sound').addEventListener('click', () => {
  sounding = !sounding;
  if (sounding) sound ??= createBellSound();
  $('sound').textContent = sounding ? '소리 끄기' : '소리 켜기';
});
const BLOW = 0.16; // 당목이 종에 닿기까지
let swing = 99;
const reachOf = (t, speed) => speed * (t + 0.12 * t * t);
function strike() {
  if (turning !== null || swing < BLOW) return;
  swing = 0;
  wait = gap;
}
function ring() {
  if (sounding) sound.strike(1);
  u.shake.value = 1;
  waves[waveNo++ % 6].set(0.05, 1, 0, 0);
  wait = gap;
  if (count >= STRIKES) return;
  count++;
  running.push({ layer: count, t: 0, speed: 3.1 });
  $('count').textContent = count;
}
function newPaper() { if (turning === null) turning = 0; }
function begin(seed) {
  sheet.geometry.dispose();
  sheet = createPainting(seed);
  inkMesh.geometry = sheet.geometry;
  running.length = 0;
  rings.forEach((r) => r.set(-9, -9, -9, 0));
  count = 0;
  rest = 0;
  wait = 3.6;
  u.bell.value = 1;
  $('credit').classList.remove('on');
  u.clear.value = 1;
  $('count').textContent = 0;
  running.push({ layer: 0, t: 0, speed: 1.15 }); // 먼저 종이 그려짐
}
$('fresh').addEventListener('click', newPaper);
slider('bleed', (v) => { u.bleed.value = v; });
slider('gap', (v) => { gap = v; wait = Math.min(wait, v); });
const pointer = createPointer({ up: (p) => { if (p.moved < 0.05) strike(); } });

let tallView = false;
onResize(renderer, (aspect) => {
  // 원화 한 장이 바탕 위에 모두 보이도록. 세로 화면에서는 가까이 보며 천천히 훑음
  tallView = aspect < 1;
  if (tallView) u.view.value.set(3.6, -2.6, 9.2, 9.2 / aspect);
  else { const h = Math.max(10.75, 18.1 / aspect); u.view.value.set(0, 0, h * aspect, h); }
});

let seed = 2027;
begin(seed);
function advance(dt) {
  // 붓이 닿는 동안에만 새 먹을 그림
  let busy = false;
  for (let i = running.length - 1; i >= 0; i--) {
    const r = running[i];
    const from = reachOf(r.t, r.speed);
    r.t += dt;
    const to = reachOf(r.t, r.speed);
    const dry = r.t < 1.1 ? -9 : reachOf(r.t - 1.1, r.speed);
    rings[r.layer].set(from, to, dry, 0);
    busy = true;
    if (dry > 24) { rings[r.layer].set(-9, -9, 99, 0); running.splice(i, 1); }
  }
  u.add.value = busy ? 1 : 0;
  if (busy) {
    renderer.setClearColor(0x000000, 0);
    for (const [to, brush] of [[source, wetBrush], [bellMap, dryBrush]]) {
      inkMesh.material = brush;
      inkScene.children[0].visible = brush === wetBrush;
      renderer.setRenderTarget(to);
      renderer.clear();
      renderer.render(inkScene, inkCamera);
    }
  }
  const steps = Math.max(1, Math.round(6 * Math.min(1, dt * 60)));
  for (let i = 0; i < steps; i++) {
    before.value = state[0].texture;
    renderer.setRenderTarget(state[1]);
    soakQuad.render(renderer);
    state.reverse();
    u.add.value = 0;
    u.clear.value = 0;
  }
  renderer.setRenderTarget(null);
  now.value = state[0].texture;
}

startLoop(renderer, { render: () => renderer.render(scene, camera) }, (dt) => {
  u.time.value += dt;
  u.shake.value *= Math.exp(-dt * 2.4);
  const before_ = swing;
  swing += dt;
  if (before_ < BLOW && swing >= BLOW && turning === null) ring();
  u.swing.value = swing < BLOW ? 0.37 * (swing / BLOW) ** 2 : 0.37 * Math.cos((swing - BLOW) * 2.7) * Math.exp((BLOW - swing) * 0.95);
  for (const w of waves) {
    if (w.y <= 0.001) { w.x = -9; continue; }
    w.x += dt * 3.1 * (1 + 0.24 * (w.x / 3.1));
    w.y *= Math.exp(-dt * 0.62);
    if (w.x > 20) w.y = 0;
  }
  if (turning !== null) {
    turning += dt;
    u.fade.value = Math.min(1, turning / 1.8);
    if (turning > 2) { turning = null; begin(++seed); u.fade.value = 0; }
  } else {
    if ((wait -= dt) <= 0) {
      if (count < STRIKES) strike();
      else wait = gap;
    }
    if (count >= STRIKES) {
      rest += dt;
      if (rest > 6) $('credit').classList.add('on');
      if (rest > 90) newPaper();
    }
  }
  // 스물두 번째부터 종은 조금씩 옅어져, 마지막에는 원화만 남음
  const left = 1 - THREE.MathUtils.smoothstep(count, 21, STRIKES);
  u.bell.value += (left - u.bell.value) * (1 - Math.exp(-dt * 0.7));
  if (tallView) u.view.value.x = 3.6 - (1 - u.bell.value) * (3.6 - 3.9 * Math.cos(rest * 0.12));
  advance(dt);
}, pointer);

// 확인용: 앞의 n번을 빠르게 그림
window.__to = async (n, settle = 60) => {
  for (let i = 0; i < 170 && running.length; i++) { advance(1 / 20); if (i % 20 === 0) await new Promise(requestAnimationFrame); }
  while (count < n) {
    count++;
    running.push({ layer: count, t: 0, speed: 3.1 });
    for (let i = 0; i < 10; i++) advance(1 / 30);
    await new Promise(requestAnimationFrame);
  }
  $('count').textContent = count;
  for (let i = 0; i < 160 && running.length; i++) { advance(1 / 30); if (i % 20 === 0) await new Promise(requestAnimationFrame); }
  for (let i = 0; i < settle; i++) { advance(1 / 60); if (i % 20 === 0) await new Promise(requestAnimationFrame); }
  rest = 6;
  u.bell.value = 1 - THREE.MathUtils.smoothstep(count, 21, STRIKES);
  return [count, inkMesh.geometry.index.count / 3];
};
window.__strike = strike;
window.__fresh = newPaper;
window.__state = () => [count, turning, running.length, seed].join();
window.__ready = true;
