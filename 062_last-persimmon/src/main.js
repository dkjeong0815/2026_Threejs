// Last Persimmon: 감나무 한 그루의 한 해를 수채 물감으로. 색은 겹칠수록 빛을 더 먹는 투명한 물감으로 계산
import * as THREE from 'three/webgpu';
import {
  Fn, attribute, uniform, texture, uv, varying, positionLocal, positionGeometry, positionWorld, float, vec2, vec3, vec4, mix, smoothstep, length, abs, max, min, exp, sin, cos, atan, step, fract, dot, mx_noise_float,
} from 'three/tsl';
import { $, createRenderer, createPointer, onResize, slider, startLoop } from './stage.js';
import { createTimeline, mulberry, smooth } from './time.js';
import { createPaper } from './paper.js';
import { createTree, pigment, LAST } from './tree.js';
import { palette, LINES, NAMES } from './year.js';

const renderer = await createRenderer({ antialias: false });
renderer.toneMapping = THREE.NoToneMapping;
const WIDE = 22;
const TALL = 12.375;
const W = 2240;
const H = 1260;
const SW = 1440; // 물이 번지는 계산은 조금 성기게
const SH = 810;
const target = (w, h, samples = 0) => new THREE.RenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, samples });
const paperMap = createPaper();
const u = {
  time: uniform(0), m: uniform(0), last: uniform(0), bleed: uniform(1), snow: uniform(1), snowfall: uniform(1), bird: uniform(0),
  sky: uniform(new THREE.Vector3()), far: uniform(new THREE.Vector3()), near: uniform(new THREE.Vector3()), ground: uniform(new THREE.Vector3()),
  add: uniform(0), rush: uniform(0), view: uniform(new THREE.Vector4(0, 0, 17.8, 10)),
};
const toUV = (p) => p.div(vec2(WIDE, -TALL)).add(0.5); // 그려 둔 화면은 맨 윗줄이 0
const paperAt = (p) => texture(paperMap, p.mul(0.21));
const noise = (p) => mx_noise_float(p);
const ink = (hex) => vec3(...pigment(hex));

// ---- 물감을 얹는 법: rgb 빛을 먹는 양, a 아래 그림을 가리는 정도 ----
const over = { transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };
const adding = { ...over, blendDst: THREE.OneFactor, blendDstAlpha: THREE.OneFactor };
const material = (blend, fragment, position) => {
  const m = Object.assign(new THREE.MeshBasicNodeMaterial(), blend);
  if (position) m.positionNode = position;
  m.fragmentNode = fragment;
  return m;
};
/** 가장자리에 물감이 몰려 마른 자국. s는 안쪽 0 → 테두리 1 */
const rim = (s, w = 0.1) => exp(s.oneMinus().max(0).div(w).negate());

// ---- 바탕: 하늘, 산, 땅 ----
const back = material(over, Fn(() => {
  const p = uv().sub(0.5).mul(vec2(WIDE, TALL));
  const w1 = noise(p.mul(0.33).add(3));
  const w2 = noise(p.mul(0.33).add(17));
  const q = p.add(vec2(w1, w2).mul(0.7));
  const cloud = noise(q.mul(0.42)).mul(0.6).add(noise(q.mul(1.1).add(5)).mul(0.3)).add(noise(q.mul(3.1)).mul(0.12)).toVar();
  // 둘레는 칠하다 만 듯 들쭉날쭉한 종이
  const edge = max(abs(p.x.add(0.2)).div(8.15), abs(p.y.sub(0.1)).div(4.62)).add(noise(p.mul(0.9)).mul(0.07)).add(noise(p.mul(3.3)).mul(0.025)).toVar();
  const region = smoothstep(1.0, 0.975, edge);
  const lost = smoothstep(1.0, 0.62, edge.add(w2.mul(0.22)));
  // 물이 되밀려 생긴 꽃 모양 자국
  const back_ = noise(p.mul(0.5).add(31)).add(noise(p.mul(2.6)).mul(0.09)).add(noise(p.mul(7)).mul(0.03));
  const bloom = smoothstep(0.26, 0.285, back_).mul(smoothstep(0.5, 0.28, back_));
  const high = smoothstep(-2.6, 4.4, p.y);
  const sky = u.sky.mul(cloud.mul(0.95).add(0.5).max(0.04).mul(high.mul(0.75).add(0.32)).add(bloom.mul(0.13))).mul(lost.mul(0.85).add(0.15)).toVar();
  const c = sky.add(u.sky.mul(rim(edge, 0.012)).mul(0.3)).toVar();
  // 산줄기 둘
  const ridge = (base, k, seed) => float(base).add(noise(vec2(p.x.mul(0.28 * k), seed)).mul(1.15)).add(noise(vec2(p.x.mul(0.9 * k), seed + 4)).mul(0.28)).add(noise(vec2(p.x.mul(4), seed)).mul(0.035));
  for (const [y, k, seed, color, drop] of [[-1.35, 0.8, 2.3, u.far, 2.2], [-2.35, 1.1, 8.1, u.near, 1.6]]) {
    const d = ridge(y, k, seed).sub(p.y);
    const on = smoothstep(0, 0.03, d);
    const tone = exp(d.max(0).div(-drop)).mul(0.62).add(exp(d.max(0).mul(-22)).mul(0.16)).mul(cloud.mul(0.7).add(0.95));
    c.assign(mix(c, color.mul(tone).add(c.mul(0.25)), on.mul(0.92)));
  }
  // 땅: 가로로 쓸어 칠한 넓은 붓질
  const d = float(-3.42).add(noise(vec2(p.x.mul(0.35), 3)).mul(0.22)).add(noise(vec2(p.x.mul(2.2), 9)).mul(0.04)).sub(p.y);
  const sweep = noise(vec2(p.x.mul(0.5).add(p.y), p.y.mul(3.4))).mul(0.5).add(0.72);
  const fade = smoothstep(1.55, 0.15, d);
  const shadow = smoothstep(2.4, 0.2, length(p.sub(vec2(2.1, -3.95)).mul(vec2(0.9, 4.6)))).mul(0.5); // 나무 그늘
  c.assign(mix(c, u.ground.mul(sweep.mul(fade.mul(0.75).add(0.25)).add(exp(d.max(0).mul(-26)).mul(0.2))).add(vec3(0.34, 0.27, 0.17).mul(shadow)), smoothstep(0, 0.03, d)));
  return vec4(c.mul(region), 1);
})());

// ---- 붓질: 가지, 눈, 까치 ----
const woodMaterial = material(over, Fn(() => {
  const a = varying(attribute('along', 'vec4'), 'vA');
  const t = varying(attribute('tint', 'vec4'), 'vT');
  const p = positionWorld.xy;
  const g = paperAt(p);
  const wob = noise(vec2(a.x.mul(5), t.w)).mul(0.22);
  const s = abs(a.y).add(wob);
  const body = smoothstep(1.0, 0.82, s);
  const isSnow = step(0.5, a.w).mul(step(a.w, 1.5));
  const isBird = step(1.5, a.w);
  // 나무껍질: 젖은 물감 속에 다른 색이 섞이고, 한쪽은 빛을 남김
  const mixd = noise(vec3(a.x.mul(1.7), a.y.mul(0.8), t.w));
  const tone = mixd.mul(0.55).add(0.82).add(a.y.mul(-0.22)).add(rim(s, 0.13).mul(0.5));
  const bark = t.rgb.add(vec3(0.05, 0.12, 0.3).mul(mixd.negate().max(0))).add(vec3(-0.12, 0.12, 0.34).mul(noise(vec3(a.x.mul(0.7), 3, t.w)).max(0))).mul(tone);
  const dry = smoothstep(0.0, 0.3, g.r.add(noise(vec2(a.x.mul(3), a.y.mul(4).add(t.w))).mul(0.5)).add(0.36));
  const barkA = body.mul(dry.mul(0.75).add(0.25)).mul(0.93);
  // 눈: 칠하지 않은 흰 종이, 아래에만 푸른 그늘
  const flake = body.mul(smoothstep(0, 0.16, u.snow.sub(fract(t.w.mul(7.3)).mul(0.7))));
  const white = t.rgb.add(vec3(0.3, 0.2, 0.08).mul(smoothstep(0.1, 1, a.y.negate()).mul(0.8)));
  const black = t.rgb.mul(noise(p.mul(5)).mul(0.22).add(0.86).add(rim(s, 0.12).mul(0.12)));
  const alpha = mix(mix(barkA, flake, isSnow), body.mul(u.bird), isBird);
  return vec4(mix(mix(bark, white, isSnow), black, isBird).mul(alpha), alpha);
})());

// ---- 잎 ----
const A = attribute('a', 'vec4');
const B = attribute('b', 'vec4');
const C = attribute('c', 'vec4');
const spin = (v, k) => vec2(v.x.mul(cos(k)).sub(v.y.mul(sin(k))), v.x.mul(sin(k)).add(v.y.mul(cos(k))));
const grown = (m, long) => smoothstep(0, 1, m.sub(B.x).div(long).clamp(0, 1));
const falling = u.m.sub(B.z).div(0.62).clamp(0, 1);
const leafPosition = (scale) => Fn(() => {
  const f = falling;
  const sway = sin(f.mul(8).add(C.z.mul(20))).mul(0.55).mul(f).mul(f.oneMinus()).mul(2);
  const at = vec2(mix(A.x, C.x, f.mul(f.mul(0.4).add(0.6))).add(sway), mix(A.y, C.y, f.pow(1.35)));
  const lie = step(0.999, f).mul(0.45).oneMinus(); // 땅에 누운 잎
  const breeze = sin(u.time.mul(1.1).add(A.x.mul(1.3)).add(C.z.mul(4))).mul(0.045).mul(f.oneMinus());
  const turn = A.w.add(breeze).add(f.mul(C.w.sub(0.5)).mul(11));
  const open = grown(u.m, 1.15).mul(0.9).add(0.1).mul(step(B.x, u.m));
  const q = spin(positionGeometry.xy.mul(A.z).mul(open).mul(scale), turn).mul(vec2(1, lie));
  return vec3(at.add(q), 0);
})();
const autumn = (k, n) => { // 노랑 → 주황 → 다홍 → 자주
  const c = mix(ink('#e9b23a'), ink('#e07a2a'), smoothstep(0.05, 0.35, k)).toVar();
  c.assign(mix(c, ink('#c8402b'), smoothstep(0.45, 0.75, k)));
  c.assign(mix(c, ink('#8d3a34'), smoothstep(0.82, 1, k)));
  return mix(c, ink('#9c8a3a'), smoothstep(0.35, 0.75, n));
};
const leafColor = (seed, turnAt, n) => {
  const c = mix(ink('#c3cf5e'), ink('#86ab48'), smoothstep(4.0, 5.4, u.m.add(seed.x.mul(0.6)))).toVar();
  c.assign(mix(c, mix(ink('#4f8045'), ink('#7c9a3c'), seed.y), smoothstep(5.2, 7.2, u.m.add(seed.x.mul(0.8)))));
  const k = smoothstep(0, 1, u.m.sub(turnAt).div(0.95).add(n.mul(0.35)).clamp(0, 1));
  return mix(c, autumn(seed.x.add(n.mul(0.3)).clamp(0, 1), n), k);
};
const vB = varying(B, 'vLB');
const vC = varying(C, 'vLC');
const vF = varying(falling, 'vLF');
const vG = varying(grown(u.m, 1.15), 'vLG');
const cover = smoothstep(11.05, 11.6, u.m); // 눈이 낙엽을 덮음
const leafMaterial = material(over, Fn(() => {
  const q = uv().mul(2).sub(1);
  const seed = vC.zw;
  const wob = noise(vec3(q.mul(1.7), seed.x.mul(50))).mul(0.12);
  const wide = q.x.mul(q.x).oneMinus().max(0).pow(0.8).mul(q.x.mul(-0.26).add(0.62));
  const s = abs(q.y.add(q.x.mul(q.x).mul(seed.y.sub(0.5)).mul(0.35))).div(wide.add(1e-3)).add(wob).toVar();
  const flower = length(q).mul(cos(atan(q.y, q.x).mul(4)).mul(0.22).add(1.25)).add(wob);
  s.assign(mix(s, flower, vB.w));
  const body = smoothstep(1.0, 0.9, s);
  const n = noise(vec3(q.mul(1.25), seed.y.mul(40)));
  const color = mix(leafColor(seed, vB.y, n), ink('#f0dc92'), vB.w);
  const rib = smoothstep(0.0, 0.075, abs(q.y.add(q.x.mul(q.x).mul(seed.y.sub(0.5)).mul(0.35)))).mul(0.42).add(0.58);
  const vein = sin(q.x.mul(13).sub(abs(q.y).mul(12))).mul(0.06);
  const pool = q.x.mul(0.22).add(n.mul(0.6)).add(0.68).add(step(0, q.y).mul(0.2));
  const tone = pool.mul(fract(seed.x.mul(7.7).add(seed.y.mul(3.1))).pow(1.4).mul(0.95).add(0.5)).mul(mix(rib, float(1), vB.w)).add(vein).add(rim(s, 0.09).mul(0.42)).max(0.08);
  const alpha = body.mul(0.8).mul(cover.oneMinus()).mul(smoothstep(0, 0.15, vG)).mul(step(0.999, vF).mul(0.25).oneMinus()).mul(vB.w.mul(smoothstep(5.9, 6.8, u.m)).oneMinus());
  return vec4(color.mul(tone).mul(alpha), alpha);
})(), leafPosition(1));

// 잎무리 뒤에 번진 얼룩
const massMaterial = material(over, Fn(() => {
  const q = uv().mul(2).sub(1);
  const seed = vC.zw;
  const s = length(q).mul(1.35).add(noise(vec3(q.mul(1.5), seed.x.mul(60))).mul(0.42)).add(noise(vec3(q.mul(5), seed.y.mul(60))).mul(0.12)).toVar();
  const spread = vG;
  s.divAssign(spread.mul(0.75).add(0.25));
  const n = noise(vec3(q.mul(1.8), seed.y.mul(33)));
  const gone = smoothstep(0, 0.7, u.m.sub(vB.z)).oneMinus();
  const alpha = smoothstep(1, 0.86, s).mul(0.5).mul(gone).mul(smoothstep(0, 0.3, spread));
  return vec4(leafColor(seed, vB.y, n).mul(n.mul(0.5).add(0.5).add(rim(s, 0.06).mul(0.2)).max(0.1)).mul(alpha).mul(0.85), alpha.mul(0.55));
})(), Fn(() => vec3(A.xy.add(spin(positionGeometry.xy.mul(A.z).mul(1.25), A.w)), 0))());

// ---- 감 ----
const vR = varying(smoothstep(0, 1, u.m.sub(B.y).div(1.5).clamp(0, 1)), 'vRipe');
const fruitMaterial = material(over, Fn(() => {
  const q = uv().mul(2).sub(1).mul(1.3).toVar();
  const seed = vC.zw;
  const wob = noise(vec3(q.mul(1.3), seed.x.mul(50))).mul(0.05);
  const r = abs(q.x).pow(2.4).add(abs(q.y.mul(1.12)).pow(2.4)).pow(1 / 2.4).add(wob);
  const body = smoothstep(1.0, 0.94, r);
  const n = noise(vec3(q.mul(1.1), seed.y.mul(40)));
  const ripe = vR.add(n.mul(0.25)).clamp(0, 1);
  const c = mix(ink('#93a843'), ink('#eab13c'), smoothstep(0.15, 0.5, ripe)).toVar();
  c.assign(mix(c, mix(ink('#ee8a2c'), ink('#e2571f'), n.mul(0.9).add(0.45).add(q.x.mul(0.25)).sub(q.y.mul(0.25)).clamp(0, 1)), smoothstep(0.5, 0.95, ripe)));
  const shade = q.x.mul(0.2).sub(q.y.mul(0.3)).add(0.82).add(n.mul(0.32)).add(rim(r, 0.08).mul(0.34));
  const light = smoothstep(1, 0.45, length(spin(q.sub(vec2(-0.42, 0.1)), float(0.35)).mul(vec2(5.2, 2.9))).add(noise(q.mul(1.8).add(seed.x.mul(9))).mul(0.3))); // 칠하지 않고 남긴 빛
  const col = c.mul(shade).mul(light.mul(0.88).oneMinus()).toVar();
  // 꼭지: 네 갈래 꽃받침
  const k = q.sub(vec2(0, 0.62)).mul(vec2(1, 2.0));
  const lobe = cos(atan(k.y, k.x).mul(4)).mul(0.2).add(0.46);
  const cup = smoothstep(1, 0.86, length(k).div(lobe).add(wob.mul(2)));
  col.assign(mix(col, mix(ink('#6d7a3c'), ink('#6b5138'), vR).mul(n.mul(0.5).add(0.95)), cup.mul(0.95)));
  // 마지막 감 위에 얹힌 눈
  const cap = q.y.sub(0.47).add(noise(vec2(q.x.mul(2.6), 7)).mul(0.13)).sub(q.x.mul(q.x).mul(0.12));
  const crown = smoothstep(1.05, 1.0, length(q.sub(vec2(0, 0.06)).mul(vec2(1.05, 0.98)))).mul(smoothstep(0, 0.04, cap)).mul(vB.w).mul(smoothstep(0.25, 0.9, u.snow)).mul(step(9, u.m));
  col.assign(mix(col, vec3(0.05, 0.03, 0.01).add(vec3(0.34, 0.22, 0.08).mul(smoothstep(0.2, 0.0, cap))), crown));
  const gone = smoothstep(0, 0.28, u.m.sub(vB.z)).oneMinus();
  const alpha = max(max(body, cup), crown).mul(gone).mul(smoothstep(0, 0.1, vG)).mul(0.97);
  return vec4(col.mul(alpha), alpha);
})(), Fn(() => {
  const size = A.z.mul(1.3).mul(grown(u.m, 3.1).mul(0.72).add(0.28)).mul(step(B.x, u.m));
  const swing = A.w.add(sin(u.time.mul(0.9).add(A.x.mul(2))).mul(0.03));
  return vec3(A.xy.add(vec2(0, A.z.mul(0.9))).add(spin(positionGeometry.xy.mul(size).sub(vec2(0, size.mul(0.7))), swing)), 0);
})());

// ---- 흩날리는 눈: 흰 물감을 튕긴 자국 ----
const flakes = new THREE.InstancedBufferGeometry();
{
  const r = mulberry(9);
  flakes.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  flakes.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  flakes.setIndex([0, 1, 2, 0, 2, 3]);
  const n = 300;
  flakes.setAttribute('a', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, (_, i) => (i % 4 === 2 ? 0.014 + r() ** 3 * 0.055 : r())), 4));
  flakes.instanceCount = n;
}
const flakeMaterial = material(over, Fn(() => {
  const s = length(uv().mul(2).sub(1));
  const on = varying(smoothstep(0, 0.1, u.snowfall.sub(A.w)), 'vOn');
  const alpha = smoothstep(1, 0.6, s).mul(on).mul(0.92);
  return vec4(vec3(0.02, 0.015, 0.01).mul(alpha), alpha);
})(), Fn(() => {
  const y = fract(A.y.sub(u.time.mul(A.z.mul(0.5).add(0.028)))).sub(0.5).mul(10.6);
  const x = A.x.sub(0.5).mul(17).add(sin(u.time.mul(0.5).add(A.w.mul(40))).mul(0.25));
  return vec3(vec2(x, y).add(positionGeometry.xy.mul(A.z)), 0);
})());

// ---- 젖은 물감: 돋고 물드는 동안 잎에서 종이로 스며 나옴 ----
const wetLeaf = material(adding, Fn(() => {
  const q = uv().mul(2).sub(1);
  const soft = smoothstep(1, 0.1, length(q));
  const more = varying(abs(grown(u.m, 1.15).sub(grown(u.last, 1.15))).add(abs(smoothstep(0, 0.95, u.m.sub(B.y)).sub(smoothstep(0, 0.95, u.last.sub(B.y)))).mul(0.8)).mul(step(u.m, B.z)), 'vMore');
  const amount = soft.mul(more.min(0.06));
  return vec4(leafColor(vC.zw, vB.y, float(0)).mul(amount).mul(0.32), amount.mul(1.3));
})(), leafPosition(1.7));

const camera = new THREE.OrthographicCamera(-WIDE / 2, WIDE / 2, TALL / 2, -TALL / 2, -1, 1);
const painting = new THREE.Scene();
const wetScene = new THREE.Scene();
const plane = new THREE.PlaneGeometry(WIDE, TALL);
const uvs = new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2);
let tree = createTree(12);
const meshes = { back: [plane, back], masses: [tree.masses, massMaterial], wood: [tree.wood, woodMaterial], leaves: [tree.leaves, leafMaterial], fruits: [tree.fruits, fruitMaterial], front: [tree.front, leafMaterial], flakes: [flakes, flakeMaterial] };
Object.entries(meshes).forEach(([k, [g, m]], i) => {
  if (!g.attributes.uv && k !== 'wood') g.setAttribute('uv', uvs);
  const mesh = new THREE.Mesh(g, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = i;
  painting.add(mesh);
  meshes[k] = mesh;
});
const wetMesh = new THREE.Mesh(tree.leaves, wetLeaf);
wetMesh.frustumCulled = false;
wetScene.add(wetMesh);

// ---- 떨군 물감 ----
const DROPS = 24;
const drops = new THREE.InstancedBufferGeometry();
drops.setAttribute('position', flakes.attributes.position);
drops.setAttribute('uv', uvs);
drops.setIndex([0, 1, 2, 0, 2, 3]);
const dropA = new THREE.InstancedBufferAttribute(new Float32Array(DROPS * 4), 4).setUsage(THREE.DynamicDrawUsage);
const dropB = new THREE.InstancedBufferAttribute(new Float32Array(DROPS * 4), 4).setUsage(THREE.DynamicDrawUsage);
drops.setAttribute('a', dropA);
drops.setAttribute('b', dropB);
drops.instanceCount = DROPS;
const dropMesh = new THREE.Mesh(drops, material(adding, Fn(() => {
  const q = uv().mul(2).sub(1);
  const c = varying(B, 'vDB');
  const s = length(q).mul(1.25).add(noise(vec3(q.mul(1.6), c.r.mul(20))).mul(0.3));
  const on = smoothstep(1, 0.75, s).mul(c.a);
  return vec4(c.rgb.mul(on), on.mul(0.9));
})(), Fn(() => vec3(A.xy.add(positionGeometry.xy.mul(A.z)), 0))()));
dropMesh.frustumCulled = false;
wetScene.add(dropMesh);

// ---- 스밈: 뜬 물감(rgb)과 물(a), 그리고 마른 자국 ----
const paint = target(W, H);
const source = target(SW, SH);
const wet = [target(SW, SH), target(SW, SH)];
const stain = [target(SW, SH), target(SW, SH)];
const wetMap = texture(wet[0].texture);
const stainMap = texture(stain[0].texture);
const sourceMap = texture(source.texture);
const STEPS = 5;
const settle = (water) => mix(float(0.05), float(0.0022), smoothstep(0.01, 0.2, water));
const soak = new THREE.NodeMaterial();
soak.blending = THREE.NoBlending;
soak.fragmentNode = Fn(() => {
  const q = uv();
  const p = q.sub(0.5).mul(vec2(WIDE, -TALL));
  const s = wetMap.sample(q).toVar();
  const water = s.a.toVar();
  const color = s.rgb.toVar();
  const g = paperAt(p);
  const rough = g.r.mul(0.5).add(g.g.mul(0.5));
  const hold = rough.mul(0.1).add(0.012);
  const speed = g.g.mul(0.12).add(0.13);
  for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const o = wetMap.sample(q.add(vec2(x / SW, y / SH)));
    const flow = o.a.sub(s.a).mul(speed).mul(smoothstep(hold, hold.add(0.05), max(o.a, s.a)));
    water.addAssign(flow);
    color.addAssign(o.rgb.div(o.a.add(0.02)).min(5).mul(max(flow, 0)).add(s.rgb.div(s.a.add(0.02)).min(5).mul(min(flow, 0))));
  }
  const add = sourceMap.sample(q).mul(u.add);
  water.assign(max(water.sub(float(0.00055).div(u.bleed)).mul(0.9988), 0).add(add.a).min(1.6));
  color.assign(max(color.mul(settle(s.a).oneMinus()).mul(u.rush.mul(0.4).oneMinus()), 0).add(add.rgb).min(4));
  return vec4(color, water);
})();
const soakQuad = new THREE.QuadMesh(soak);
const drying = new THREE.NodeMaterial();
drying.blending = THREE.NoBlending;
drying.fragmentNode = Fn(() => {
  const s = wetMap.sample(uv());
  return vec4(stainMap.sample(uv()).rgb.mul(float(0.9988).sub(u.rush)).add(s.rgb.mul(settle(s.a)).mul(STEPS)), 1);
})();
const dryQuad = new THREE.QuadMesh(drying);

// ---- 화면 ----
const scene = new THREE.Scene();
{
  const m = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
  m.vertexNode = vec4(positionLocal.xy, 0, 1);
  m.colorNode = Fn(() => {
    const p = uv().sub(0.5).mul(u.view.zw).add(u.view.xy);
    const g = paperAt(p);
    const shift = vec2(g.g, texture(paperMap, p.mul(0.21).add(0.43)).g).sub(0.5).mul(0.035).add(vec2(g.r, g.a).sub(0.5).mul(0.012)); // 획의 가장자리가 종이 결을 탐
    const layer = texture(paint.texture, toUV(p.add(shift))).rgb;
    const w = wetMap.sample(toUV(p));
    const load = layer.add(w.rgb).add(stainMap.sample(toUV(p)).rgb).toVar();
    // 물감 알갱이는 종이의 골에 가라앉음
    load.mulAssign(g.r.sub(0.62).mul(-0.42).add(1).add(g.b.sub(0.5).mul(0.07)));
    const paper = vec3(0.925, 0.905, 0.855).mul(g.a.sub(0.5).mul(0.2).add(1)).mul(w.a.min(1).mul(0.045).oneMinus());
    return paper.mul(exp(load.max(0).negate()));
  })();
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
  mesh.frustumCulled = false;
  scene.add(mesh);
}

// ---- 조작 ----
let time = null;
const random = mulberry(5);
const live = [];
const SEASON = [['#7f9cc0', '#8f8bb5'], ['#8fb6c9', '#a7a0c4'], ['#c2cf6a', '#e6a6b0'], ['#a9c95a', '#f0a9b4'], ['#6fae5a', '#f0d77a'], ['#4f9a78', '#5aa6c8'], ['#3f8f8a', '#3f86c4'], ['#4a8a4e', '#e8b53c'], ['#d9a733', '#b5662c'], ['#e2702a', '#cf3f2c'], ['#b5523a', '#8a6a7a'], ['#6f86ad', '#e0602a']];
const pointer = createPointer({
  up: (p) => {
    if (p.moved > 0.05) return;
    const v = u.view.value;
    drop(v.x + (p.x * v.z) / 2, v.y + (p.y * v.w) / 2);
  },
  wheel: (dy) => time.scroll(dy),
});
function drop(x, y) {
  const color = pigment(SEASON[Math.min(11, Math.floor(time.value))][random() < 0.6 ? 0 : 1]);
  live.push({ x, y, r: 0.3 + random() * 0.16, color, t: 0, life: 0.5, k: 1 });
  for (let i = 0; i < 6; i++) { // 튄 방울
    const a = random() * 6.28;
    const d = 0.5 + random() ** 1.5 * 1.1;
    live.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, r: 0.025 + random() ** 2 * 0.075, color, t: -0.05 * i, life: 0.12, k: 0.7 });
  }
  while (live.length > DROPS) live.shift();
}
time = createTimeline({ max: 12, seconds: 62, rest: 16, pointer, wheel: 0.0009 });
slider('wet', (v) => { u.bleed.value = v; });
let seed = 12;
$('tree').addEventListener('click', () => {
  tree = createTree(++seed);
  for (const k of ['masses', 'wood', 'leaves', 'fruits', 'front']) {
    meshes[k].geometry.dispose();
    if (k !== 'wood') tree[k].setAttribute('uv', uvs);
    meshes[k].geometry = tree[k];
  }
  wetMesh.geometry = tree.leaves;
});
onResize(renderer, (aspect) => {
  if (aspect >= 1.6) { const h = Math.min(10.7, WIDE / aspect); u.view.value.set(-0.15, 0, h * aspect, h); }
  else { const w = Math.max(10.4, 10.7 * aspect); u.view.value.set(aspect < 1 ? 0.35 : -0.1, aspect < 1 ? -1.2 : 0, w, w / aspect); }
});

let month = -1;
const caption = $('caption');
const tones = [u.sky.value, u.far.value, u.near.value, u.ground.value];
const clearTo = (t) => { renderer.setRenderTarget(t); renderer.setClearColor(0x000000, 0); renderer.clear(); };
for (const t of [...wet, ...stain]) clearTo(t);
renderer.setRenderTarget(null);

startLoop(renderer, { render: () => renderer.render(scene, camera) }, (dt) => {
  u.time.value += dt;
  const m = time.step(dt);
  u.last.value = u.m.value;
  u.m.value = m;
  const pace = Math.abs(m - u.last.value);
  if (pace > 0.3) u.last.value = m; // 훌쩍 건너뛸 때는 번짐을 만들지 않음
  u.rush.value = pace > 0.3 ? 1 : Math.min(0.05, pace * 0.9); // 달이 지나면 앞선 달의 얼룩은 옅어짐
  palette(m, tones);
  u.snow.value = Math.max(1 - smooth(m, 0.9, 2.1), smooth(m, 10.95, 11.7));
  u.snowfall.value = Math.max(0.55 * (1 - smooth(m, 0.7, 1.7)), smooth(m, 10.9, 11.5));
  u.bird.value = smooth(m, 11.35, 11.6);
  const now = Math.min(11, Math.floor(m));
  if (now !== month) {
    month = now;
    caption.style.opacity = 0;
    setTimeout(() => { caption.children[0].textContent = NAMES[month]; caption.children[1].textContent = LINES[month]; caption.style.opacity = 1; }, 380);
  }
  // 떨군 물감은 잠깐 동안 흘러 들어감
  dropA.array.fill(0);
  for (let i = live.length - 1; i >= 0; i--) {
    const d = live[i];
    d.t += dt;
    if (d.t > d.life) { live.splice(i, 1); continue; }
    if (d.t < 0) continue;
    dropA.array.set([d.x, d.y, d.r * (0.6 + 0.4 * Math.min(1, d.t / d.life)), 0], i * 4);
    dropB.array.set([...d.color.map((c) => c * d.k), (dt / d.life) * 1.5], i * 4);
  }
  dropA.needsUpdate = dropB.needsUpdate = true;

  clearTo(paint);
  renderer.render(painting, camera);
  clearTo(source);
  renderer.render(wetScene, camera);
  u.add.value = 1;
  for (let i = 0; i < STEPS; i++) {
    wetMap.value = wet[0].texture;
    renderer.setRenderTarget(wet[1]);
    soakQuad.render(renderer);
    wet.reverse();
    u.add.value = 0;
  }
  wetMap.value = wet[0].texture;
  stainMap.value = stain[0].texture;
  renderer.setRenderTarget(stain[1]);
  dryQuad.render(renderer);
  stain.reverse();
  stainMap.value = stain[0].texture;
  renderer.setRenderTarget(null);
}, pointer);

window.__time = (v) => { time.set(v); return tree.counts; };
window.__drop = drop;
window.__state = () => [time.value.toFixed(2), live.length, seed].join();
window.__ready = true;
