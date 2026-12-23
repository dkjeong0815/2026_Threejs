// 성에 — 창에 손을 대면 얼음이 녹아 창밖이 보이고, 언 가장자리에서부터 다시 깃털 모양으로 얼어붙습니다
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, uniformArray, vec2, vec3, vec4, float, uv, texture, textureBicubicLevel, instancedBufferAttribute, positionGeometry, mix, smoothstep, sin, cos, dot, length, normalize, max, exp, mx_noise_float, hash, saturation,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { film } from 'three/addons/tsl/display/FilmNode.js';
import { $, createRenderer, createPointer, onResize, slider, startLoop } from './stage.js';
import { mulberry } from './random.js';
import { growFrost } from './fern.js';
import { createOutside } from './outside.js';

let random = mulberry(58);
const renderer = await createRenderer({ antialias: false });
renderer.toneMapping = THREE.AgXToneMapping;
const target = (w, h, options = {}) => new THREE.RenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, ...options });

// ---- 창밖 ----
const outside = createOutside(random);
const view = target(1024, 576, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });

// ---- 성에 그림: 높이와 '얼어붙는 차례'를 한 번 그려 둠 ----
const ice = target(16, 16);
const iceScene = new THREE.Scene();
const iceCamera = new THREE.OrthographicCamera(-1, 1, 0.5, -0.5, 0, 10);
iceCamera.position.z = 5;
function drawIce(aspect) {
  for (const m of [...iceScene.children]) {
    iceScene.remove(m);
    m.material.dispose();
    m.geometry.dispose();
  }
  const list = growFrost(aspect, random);
  const n = list.length / 8;
  const a = new Float32Array(n * 4);
  const b = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    a.set(list.subarray(i * 8, i * 8 + 4), i * 4);
    b.set(list.subarray(i * 8 + 4, i * 8 + 8), i * 4);
  }
  const pa = instancedBufferAttribute(new THREE.InstancedBufferAttribute(a, 4), 'vec4');
  const pb = instancedBufferAttribute(new THREE.InstancedBufferAttribute(b, 4), 'vec4');
  // 가는 능선과, 그 사이를 메우는 얇은 얼음 막
  for (const [wide, tall, soft] of [[5.2, 0.3, true], [1, 1, false]]) {
    const m = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending });
    m.blendEquation = THREE.MaxEquation;
    m.blendSrc = m.blendDst = THREE.OneFactor;
    m.toneMapped = false;
    const g = positionGeometry.xy;
    const local = vec2(g.x.mul(pa.z.add(pb.x.mul(wide * 0.8))), g.y.mul(pb.x).mul(wide * 2));
    const c = cos(pa.w);
    const s = sin(pa.w);
    m.positionNode = vec3(pa.x.add(local.x.mul(c)).sub(local.y.mul(s)), pa.y.add(local.x.mul(s)).add(local.y.mul(c)), 0);
    const across = uv().y.sub(0.5).abs().mul(2);
    const along = uv().x.sub(0.5).abs().mul(2);
    const shape = soft ? smoothstep(1, 0, across).mul(smoothstep(1, 0.4, along)) : across.oneMinus();
    m.colorNode = vec4(pb.y.mul(tall).mul(shape), pb.z.oneMinus().add(1).mul(0.5).mul(smoothstep(0, soft ? 0.25 : 0.1, shape)), 0, 1);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
    mesh.count = n;
    mesh.frustumCulled = false;
    mesh.renderOrder = soft ? 0 : 1;
    iceScene.add(mesh);
  }
  iceCamera.left = -aspect / 2;
  iceCamera.right = aspect / 2;
  iceCamera.updateProjectionMatrix();
  const h = Math.min(1600, Math.round(innerHeight * Math.min(devicePixelRatio, 2) * 1.15));
  ice.setSize(Math.round(h * aspect), h);
  renderer.setRenderTarget(ice);
  renderer.setClearColor(0x000000, 0);
  renderer.clear();
  renderer.render(iceScene, iceCamera);
  renderer.setRenderTarget(null);
}

// 서리의 잔무늬: rg 자잘한 기울기 · b 알갱이 · a 얼룩
const grain = target(16, 16);
const grainAspect = uniform(1.78);
const grainMaterial = new THREE.NodeMaterial();
grainMaterial.fragmentNode = Fn(() => {
  const p = uv().sub(0.5).mul(vec2(grainAspect, 1));
  return vec4(mx_noise_float(p.mul(150)), mx_noise_float(p.mul(150).add(9)), mx_noise_float(p.mul(210)).mul(0.6).add(mx_noise_float(p.mul(430)).mul(0.4)), mx_noise_float(p.mul(9)));
})();
grainMaterial.blending = THREE.NoBlending;
const grainQuad = new THREE.QuadMesh(grainMaterial);
function drawGrain(aspect) {
  grain.setSize(ice.width, ice.height);
  grainAspect.value = aspect;
  renderer.setRenderTarget(grain);
  grainQuad.render(renderer);
  renderer.setRenderTarget(null);
}

// ---- 유리의 상태: r 언 정도 · g 입김 · b 물기 ----
const DROPS = 22;
const u = {
  time: uniform(0), dt: uniform(0.016), aspect: uniform(1.78), cold: uniform(1), reset: uniform(1), texel: uniform(new THREE.Vector2()),
  from: uniform(new THREE.Vector2()), to: uniform(new THREE.Vector2()), press: uniform(0), size: uniform(0.05),
  breath: uniform(new THREE.Vector4(0, 0, 0.2, 0)),
  drops: uniformArray(Array.from({ length: DROPS }, () => new THREE.Vector4()), 'vec4'), // x, y, 반지름, 늘어짐
};
let glass = [target(1024, 576), target(1024, 576)];
const before = texture(glass[0].texture);
const flat = (v) => v.sub(0.5).mul(vec2(u.aspect, 1));
const melt = new THREE.NodeMaterial();
melt.fragmentNode = Fn(() => {
  const q = uv();
  const p = flat(q);
  const s = before.sample(q).toVar();
  const e = u.texel;
  const near = before.sample(q.add(vec2(e.x.mul(3), 0))).add(before.sample(q.sub(vec2(e.x.mul(3), 0)))).add(before.sample(q.add(vec2(0, e.y.mul(3))))).add(before.sample(q.sub(vec2(0, e.y.mul(3))))).mul(0.25);
  // 찬 이웃 곁에서부터 다시 얼어붙음
  const chill = smoothstep(0.02, 0.6, near.r).mul(0.95).add(0.05).add(s.g.mul(0.5));
  const c = s.r.add(u.dt.mul(u.cold).mul(chill).mul(0.062)).min(1.06).toVar();
  c.assign(mix(c, near.r, u.dt.mul(1.3).min(0.2)));
  const mist = s.g.mul(exp(u.dt.mul(-0.16))).toVar();
  mist.assign(mix(mist, near.g, u.dt.mul(1.6).min(0.3)));
  const wet = s.b.mul(exp(u.dt.mul(-0.2))).toVar();
  // 손끝이 지나간 길
  const ab = u.to.sub(u.from);
  const h = dot(p.sub(u.from), ab).div(dot(ab, ab).add(1e-6)).clamp(0, 1);
  const wobble = mx_noise_float(p.mul(24)).mul(0.11).add(mx_noise_float(p.mul(70)).mul(0.05)).add(1);
  const d = length(p.sub(u.from).sub(ab.mul(h))).div(u.size).mul(wobble);
  const touch = smoothstep(1, 0.72, d).mul(u.press);
  c.assign(c.mul(touch.oneMinus()));
  mist.assign(mist.mul(touch.oneMinus()));
  wet.assign(max(wet.mul(touch.mul(0.65).oneMinus()), smoothstep(1.3, 1.02, d).mul(smoothstep(0.72, 0.98, d)).mul(u.press))); // 밀려난 물은 가장자리에 고임
  // 흘러내리는 물방울도 길을 냄
  for (let i = 0; i < DROPS; i++) {
    const w = u.drops.element(i);
    const hit = smoothstep(1, 0.6, length(p.sub(w.xy)).div(w.z.mul(0.85).add(1e-5))).mul(smoothstep(0.001, 0.002, w.z));
    c.assign(c.mul(hit.oneMinus()));
    mist.assign(mist.mul(hit.oneMinus()));
    wet.assign(max(wet, hit.mul(0.45)));
  }
  // 입김: 얇은 얼음은 녹고 뿌옇게 서림
  const b = length(p.sub(u.breath.xy).mul(vec2(1, 1.12))).div(u.breath.z);
  const puff = exp(b.mul(b).mul(-2.6)).mul(u.breath.w).mul(u.dt);
  mist.addAssign(puff.mul(1.9));
  c.subAssign(puff.mul(1.15));
  // 처음에는 가장자리만 얼어 있음
  const rim = max(p.x.abs().div(u.aspect.mul(0.5)), p.y.abs().mul(2));
  const first = smoothstep(0.25, 1.05, rim.add(mx_noise_float(p.mul(3.2)).mul(0.2))).mul(0.55).add(0.2);
  return mix(vec4(c.clamp(0, 1.06), mist.clamp(0, 1), wet.clamp(0, 1), 1), vec4(first, 0, 0, 1), u.reset);
})();
const quad = new THREE.QuadMesh(melt);

// ---- 유리창 ----
const state = texture(glass[0].texture);
const paneNode = Fn(() => {
  const q = uv();
  const p = flat(q);
  const s = state.sample(q);
  const field = texture(ice.texture, q);
  const e = vec2(float(0.00085).div(u.aspect), 0.00085);
  // 얼어붙는 차례가 지난 자리에만 얼음이 있음
  const stage = (f) => smoothstep(0, 0.055, f.g.mul(2).sub(1).sub(s.r.mul(1.62).oneMinus().add(0.02))).mul(smoothstep(0.02, 0.16, s.r));
  const on = stage(field);
  const at = (o) => { const f = texture(ice.texture, q.add(o)); return f.r.mul(stage(f)); };
  const h = field.r.mul(on);
  const slope = vec2(at(vec2(e.x, 0)).sub(at(vec2(e.x.negate(), 0))), at(vec2(0, e.y)).sub(at(vec2(0, e.y.negate())))).toVar();
  // 결정 사이의 자잘한 서리
  const fine = texture(grain.texture, q);
  const grit = fine.b;
  const haze = smoothstep(0.35, 1.0, s.r.add(fine.a.mul(0.13))).mul(grit.mul(0.35).add(0.65)).mul(0.5);
  slope.addAssign(fine.rg.mul(haze.mul(0.2)));
  // 물기와 물방울은 볼록 렌즈처럼 빛을 꺾음
  const lens = vec2(0).toVar();
  const shine = float(0).toVar();
  for (let i = 0; i < DROPS; i++) {
    const w = u.drops.element(i);
    const o = p.sub(w.xy).mul(vec2(1, mix(float(1), float(0.62), w.w.mul(smoothstep(-0.002, 0.006, p.y.sub(w.y))))));
    const r = length(o).div(w.z.add(1e-5));
    const inside = smoothstep(1, 0.9, r).mul(smoothstep(0.001, 0.0018, w.z));
    lens.assign(mix(lens, o.negate().div(w.z.add(1e-5)).mul(r.mul(r).mul(0.7).add(0.3)).mul(0.17), inside));
    shine.assign(max(shine, inside.mul(smoothstep(0.32, 0.12, length(o.div(w.z.add(1e-5)).sub(vec2(-0.36, 0.42)))))));
    shine.assign(max(shine, inside.mul(smoothstep(0.55, 1, r)).mul(smoothstep(0, -1, o.y.div(w.z.add(1e-5)))).mul(0.24)));
  }
  const film_ = texture(grain.texture, q.mul(vec2(0.2, 0.09)).add(0.3)).rg.mul(s.b).mul(0.012);
  const bend = slope.mul(-0.052).add(lens).add(film_);
  const cover = h.mul(1.05).add(on.mul(0.3)).add(haze).min(1).toVar();
  const mist = s.g.mul(grit.mul(0.1).add(0.92)).mul(cover.mul(0.6).oneMinus());

  const clear = texture(view.texture, q.add(bend.div(vec2(u.aspect, 1)))).level(0).rgb;
  const wide = (l, k) => textureBicubicLevel(texture(view.texture, q.add(slope.mul(k).div(vec2(u.aspect, 1))).clamp(0.002, 0.998)), l).rgb;
  const soft = wide(3.2, -0.1);
  const broad = wide(5.2, -0.3);
  const air = wide(6.6, 0);
  const n = normalize(vec3(slope.mul(-3.4), 1));
  const glow = air.add(broad).mul(0.5);
  // 얼음: 뒤에서 온 빛을 흩고, 능선은 창 안쪽의 푸른 빛을 되비춤
  const room = vec3(0.13, 0.185, 0.27);
  const ridge = dot(n, normalize(vec3(-0.5, 0.75, 0.45))).max(0);
  const back = dot(n.xy, vec2(0.25, -0.9)).mul(0.5).add(0.5);
  const body = mix(soft, broad, 0.62).mul(back.mul(0.95).add(0.55)).mul(h.mul(0.95).add(0.55)).add(glow.mul(0.5));
  const lit = body.add(room.mul(ridge.pow(2.2).mul(1.5).add(0.16)).mul(h.mul(0.9).add(0.28)));
  const spark = smoothstep(0.985, 1, hash(p.mul(620).floor().dot(vec2(1, 811)).add(9000)).mul(ridge.mul(0.35).add(0.74))).mul(h);
  const col = mix(clear, lit, cover.pow(0.8).mul(0.94)).toVar();
  col.assign(mix(col, mix(soft, broad, 0.55).mul(0.86).add(room.mul(0.2)), mist.mul(0.92)));
  col.addAssign(broad.mul(2.4).add(room).mul(spark).mul(1.6));
  col.addAssign(soft.mul(1.4).add(room.mul(1.3)).mul(shine));
  col.mulAssign(s.b.mul(0.1).oneMinus());
  const vignette = smoothstep(1.25, 0.35, length(q.sub(vec2(0.5, 0.48)).mul(vec2(1.25, 1.1))));
  return vec4(saturation(col.max(0), 1.4).max(0).mul(1.5).pow(vec3(1.5)).mul(1.2).mul(mix(float(0.38), float(1), vignette)), 1);
});
const pipeline = new THREE.RenderPipeline(renderer);
const paneTarget = target(16, 16);
const paneMaterial = new THREE.NodeMaterial();
paneMaterial.fragmentNode = paneNode();
const paneQuad = new THREE.QuadMesh(paneMaterial);
const image = texture(paneTarget.texture);
pipeline.outputNode = film(image.add(bloom(image, 0.2, 0.55, 1.1)), float(0.032));

// ---- 물방울: 고였다가 무거워지면 주르륵 흘러내림 ----
const drops = Array.from({ length: DROPS }, () => ({ r: 0, x: 0, y: 0, v: 0, wait: 0, wander: 0 }));
let turn = 0;
function drip(x, y, r) {
  const d = drops[turn++ % DROPS];
  Object.assign(d, { x, y, r, v: 0, wait: 0.3 + random() * 2.2, wander: random() * 9 });
}

// ---- 조작 ----
let aspect = 1.78;
let finger = 1;
const spot = (p) => [p.x * aspect * 0.5, p.y * 0.5];
let run = 0;
let breathing = 0;
const strokes = []; // 화면 한 장 사이에 지나간 길
const pointer = createPointer({
  down: (p) => { last = spot(p); },
  move: (p) => {
    if (!p.down || p.moved < 0.012) return;
    const now = spot(p);
    strokes.push([last, now]);
    run += Math.hypot(now[0] - last[0], now[1] - last[1]);
    if (run > 0.16) { run = 0; drip(now[0] + (random() - 0.5) * 0.05 * finger, now[1] - 0.045 * finger, 0.0065 + random() * 0.0075); }
    last = now;
  },
  up: (p) => { if (p.moved < 0.012) breathe(...spot(p)); },
});
let last = [0, 0];
function breathe(x, y) {
  u.breath.value.set(x, y, 0.21, 0);
  breathing = 1.5;
}
slider('cold', (v) => { u.cold.value = v; });
slider('finger', (v) => { finger = v; u.size.value = 0.047 * v; });
$('again').addEventListener('click', () => { drawIce(aspect); u.reset.value = 1; });

let shown = 0;
let timer = 0;
onResize(renderer, (a) => {
  aspect = a;
  u.aspect.value = a;
  outside.resize(a);
  const pr = Math.min(devicePixelRatio, 2);
  paneTarget.setSize(Math.round(innerWidth * pr), Math.round(innerHeight * pr));
  const h = 640;
  const w = Math.round(h * a);
  view.setSize(Math.round(900 * a), 900);
  glass.forEach((g) => g.setSize(w, h));
  u.texel.value.set(1 / w, 1 / h);
  u.reset.value = 1;
  clearTimeout(timer);
  const redraw = () => { shown = a; drawIce(a); drawGrain(a); u.reset.value = 1; };
  if (!shown) redraw();
  else if (Math.abs(a - shown) > 0.02) timer = setTimeout(redraw, 250);
});

function simulate() {
  before.value = glass[0].texture;
  renderer.setRenderTarget(glass[1]);
  quad.render(renderer);
  renderer.setRenderTarget(null);
  glass.reverse();
  u.reset.value = 0;
}
// 아무도 만지지 않으면 보이지 않는 손이 이따금 창을 닦음
let idleStroke = null;
let idleWait = 6;
const ghost = (dt) => {
  if (pointer.idle < 9) { idleStroke = null; idleWait = 1.5; return; }
  if (!idleStroke) {
    if ((idleWait -= dt) > 0) return;
    const y = -0.02 + (random() - 0.5) * 0.2;
    idleStroke = { t: 0, y, s: random() < 0.5 ? -1 : 1, w: Math.min(0.42, aspect * 0.36) };
  }
  const g = idleStroke;
  const at = (t) => [g.s * g.w * Math.cos(t * 2.1) * (1 - t * 0.05), g.y + 0.16 * Math.sin(t * 4.6) - t * 0.035 + 0.06];
  strokes.push([at(g.t), at(g.t + dt)]);
  g.t += dt;
  if (random() < dt * 1.7) { const [x, y] = at(g.t); drip(x, y - 0.045, 0.0065 + random() * 0.0075); }
  if (g.t > 2.9) { idleStroke = null; idleWait = 15 + random() * 5; }
};
const shift = outside.u.shift.value;
startLoop(renderer, pipeline, (dt) => {
  u.time.value += dt;
  outside.u.time.value += dt;
  ghost(dt);
  // 유리와 창밖 풍경의 거리감
  const k = 1 - Math.exp(-dt * 2);
  shift.x += ((pointer.inside ? -pointer.x * 0.022 : 0) - shift.x) * k;
  shift.y += ((pointer.inside ? -pointer.y * 0.012 : 0) - shift.y) * k;
  for (let i = 0; i < DROPS; i++) {
    const d = drops[i];
    if (d.r > 0) {
      if ((d.wait -= dt) < 0) {
        // 멈칫거리며 내려감
        const want = (0.05 + d.r * 16) * (0.35 + 0.65 * Math.max(0, Math.sin(d.wander + d.y * 34)));
        d.v += (want - d.v) * (1 - Math.exp(-dt * 5));
        d.y -= d.v * dt;
        d.x += Math.sin(d.y * 60 + d.wander) * d.v * dt * 0.22;
        d.r -= d.v * dt * 0.0062;
      }
      if (d.y < -0.54 || d.r < 0.0022) d.r = 0;
    }
    u.drops.array[i].set(d.x, d.y, d.r, Math.min(1, d.v * 9));
  }
  breathing = Math.max(0, breathing - dt);
  u.breath.value.w = Math.min(1, breathing * 2) * (breathing > 0 ? 1 : 0);
  u.breath.value.z += dt * 0.03;
  const list = strokes.length ? strokes.splice(0, 6) : [null];
  strokes.length = 0;
  list.forEach((s, i) => {
    u.dt.value = i ? 0 : dt;
    u.press.value = s ? 1 : 0;
    if (s) { u.from.value.set(...s[0]); u.to.value.set(...s[1]); }
    simulate();
  });
  state.value = glass[0].texture;
  renderer.setRenderTarget(view);
  renderer.render(outside.scene, outside.camera);
  renderer.setRenderTarget(paneTarget);
  paneQuad.render(renderer);
  renderer.setRenderTarget(null);
}, pointer);
window.__wipe = (points) => { for (let i = 1; i < points.length; i++) { u.press.value = 1; u.dt.value = 0; u.from.value.set(...points[i - 1]); u.to.value.set(...points[i]); simulate(); } };
window.__breathe = breathe;
window.__drip = drip;
