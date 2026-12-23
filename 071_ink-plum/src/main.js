// Ink Plum: 조선 말 화가 양기훈의 수묵화가 붓이 지나간 순서대로 비단에 스미고, 매화가 피어남
import * as THREE from 'three/webgpu';
import { Fn, attribute, uniform, texture, uv, varying, positionGeometry, float, vec2, vec3, vec4, mix, smoothstep, step, length, max, min, abs, sin, cos, exp, dot, floor, mx_noise_float } from 'three/tsl';
import { $, createRenderer, createPointer, fullscreen, onResize, slider, startLoop } from './stage.js';
import { createTimeline, mulberry, smooth } from './time.js';

const renderer = await createRenderer({ antialias: true });
renderer.toneMapping = THREE.NoToneMapping;
const HIGH = 10;
const WIDE = (HIGH * 3328) / 1256;
/** 원화를 2576 너비로 본 좌표 → 장면 */
const at = (x, y) => [((x * 1.32 - 40) / 3328 - 0.5) * WIDE, (0.5 - (y * 1.32 - 30) / 1256) * HIGH];

const BASE = `${import.meta.env.BASE_URL}assets/image/yang-gihun-plum/`;
const loader = new THREE.TextureLoader();
const [inkMap, orderMap, sealMap] = await Promise.all(['ink.webp', 'order.png', 'seal.png'].map((f) => loader.loadAsync(BASE + f)));
for (const t of [inkMap, orderMap, sealMap]) { t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; }

const u = {
  view: uniform(new THREE.Vector4(0, 0, WIDE, HIGH)),
  grow: uniform(0), // 0..1.1
  time: uniform(0), wind: uniform(0), gust: uniform(0), red: uniform(1), ruffle: uniform(0),
};
const SIZE = vec2(WIDE, HIGH);
const BIRD = vec2(...at(1150, 462));

const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
const silk = (p, warp, weft) => mx_noise_float(p.mul(vec2(warp, 1.1))).mul(0.5).add(mx_noise_float(p.mul(vec2(0.9, weft))).mul(0.6)); // 굵고 가는 올
scene.add(fullscreen(Fn(() => {
  const p = uv().sub(0.5).mul(u.view.zw).add(u.view.xy).toVar();
  const q0 = p.div(SIZE).add(0.5);
  // 바람에 흔들리는 댓잎과 가지 끝, 숨 쉬는 새
  const sway = orderMapAt(q0).g.mul(1.3);
  const wave = sin(u.time.mul(0.9).add(p.x.mul(0.55)).add(p.y.mul(0.3))).mul(0.55).add(sin(u.time.mul(2.3).add(p.x.mul(1.1))).mul(0.2)).mul(u.wind).add(u.gust);
  const s = p.toVar();
  s.x.subAssign(sway.mul(wave).mul(0.16));
  s.y.addAssign(sway.mul(wave).mul(0.05));
  const b = p.sub(BIRD);
  const body = smoothstep(1.25, 0.45, length(b.div(vec2(1.5, 1.3))));
  s.assign(s.sub(b.mul(body).mul(sin(u.time.mul(1.7)).mul(0.011).add(sin(u.time.mul(31)).mul(u.ruffle).mul(0.016)))));
  const q = s.div(SIZE).add(0.5);
  const on = step(0, q.x).mul(step(q.x, 1)).mul(step(0, q.y)).mul(step(q.y, 1));

  // 먹: 순서가 된 자리부터 젖어 들고, 가장자리로 조금 번졌다 마름
  const info = orderMapAt(q);
  const jag = mx_noise_float(s.mul(vec2(7, 9))).mul(0.006).add(mx_noise_float(s.mul(2.1)).mul(0.008));
  const since = u.grow.sub(info.r).add(jag);
  const shown = smoothstep(0, 0.022, since);
  const wet = shown.mul(smoothstep(0.11, 0.02, since));
  const d = texture(inkMap, q).r;
  const far = texture(inkMap, q).level(3.6).r;
  const farther = texture(inkMap, q).level(5).r;
  const ink = d.mul(d).mul(3.6).mul(shown).mul(wet.mul(0.22).add(1.06)).mul(on);
  const halo = far.mul(far).mul(1.5).add(farther.mul(farther).mul(0.9)).mul(wet).mul(mx_noise_float(s.mul(3.3)).mul(0.35).add(0.75)).mul(on);

  // 비단
  const thread = silk(p, 26, 30);
  const fine = sin(p.x.mul(150)).mul(sin(p.y.mul(150))).mul(0.018);
  const base = vec3(0.815, 0.715, 0.535).mul(thread.mul(0.06).add(fine).add(mx_noise_float(p.mul(0.35)).mul(0.035)).add(1)).toVar();
  base.mulAssign(wet.mul(max(d, far)).mul(0.10).oneMinus());

  // 붉은 물이 드는 꽃잎. 가장자리에 물감이 고임
  const petal = info.b.mul(on);
  const turn = mx_noise_float(s.mul(0.8)).mul(0.09).add(0.66);
  const open = smoothstep(0, 0.13, u.grow.sub(turn));
  const mask = smoothstep(open.oneMinus().mul(0.8).add(0.08), open.oneMinus().mul(0.8).add(0.72), petal.add(mx_noise_float(s.mul(5)).mul(0.22)).add(mx_noise_float(s.mul(13)).mul(0.08)));
  const pool = mx_noise_float(s.mul(2.6)).mul(0.55).add(mx_noise_float(s.mul(8)).mul(0.3)).add(0.95).max(0.3).add(thread.mul(0.25)); // 묽고 짙은 자리가 저절로 생김
  const tint = mask.mul(smoothstep(0.03, 0.2, petal)).mul(pool).mul(open).mul(u.red);
  const c = base.mul(exp(tint.mul(vec3(0.13, 1.35, 1.12)).negate())).toVar();
  c.mulAssign(exp(ink.add(halo.mul(0.55)).mul(vec3(1.0, 0.97, 0.92)).negate()).mul(0.985).add(0.007));
  const seal = texture(sealMap, q).r.mul(on).mul(smoothstep(0.985, 1.01, u.grow));
  c.assign(mix(c, vec3(0.62, 0.075, 0.035).mul(thread.mul(0.1).add(1)), seal.mul(0.88)));

  // 두루마리 바탕: 위아래의 옅은 비단과 가는 띠
  const e = abs(p).sub(SIZE.mul(0.5));
  const out = max(e.x, e.y);
  const g = p.mul(1.15);
  const cellv = g.sub(floor(g)).sub(0.5);
  const flower = cos(vec2(cellv.x, cellv.y).length().mul(26).sub(sin(cellv.x.mul(7)).mul(cellv.y).mul(6)));
  const brocade = vec3(0.42, 0.47, 0.42).mul(smoothstep(0.1, 0.5, flower).mul(0.055).add(1)).mul(thread.mul(0.05).add(1));
  const band = vec3(0.70, 0.60, 0.40).mul(thread.mul(0.05).add(1));
  const mount = mix(band, brocade, smoothstep(0.15, 0.165, out)).mul(smoothstep(0, 0.12, out).mul(0.25).add(0.75));
  const soft = fwidthless(out, u.view.w);
  c.assign(mix(c, mount, soft));
  return c;
})()));
function orderMapAt(q) { return texture(orderMap, q); }
function fwidthless(v, high) { return smoothstep(high.div(-1400), high.div(1400), v); }

// ---- 날리는 꽃잎 ----
const MAX = 260;
const quad = new THREE.InstancedBufferGeometry();
quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
quad.setIndex([0, 1, 2, 0, 2, 3]);
const A = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage); // x, y, 각도, 크기
const B = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage); // 뒤집힘, 짙기, 씨앗
quad.setAttribute('a', A);
quad.setAttribute('b', B);
quad.instanceCount = 0;
{
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false });
  const [a, b] = [attribute('a', 'vec4'), attribute('b', 'vec4')];
  const l = positionGeometry.xy.mul(vec2(1, b.x)).mul(a.w);
  m.positionNode = vec3(a.x.add(l.x.mul(cos(a.z))).sub(l.y.mul(sin(a.z))), a.y.add(l.x.mul(sin(a.z))).add(l.y.mul(cos(a.z))), 0);
  const [v, k] = [varying(positionGeometry.xy, 'vP'), varying(b, 'vK')];
  m.colorNode = Fn(() => {
    // 끝이 살짝 파인 꽃잎 한 장
    const r = length(v.mul(vec2(1.05, 1.18)).add(vec2(0, v.x.mul(v.x).mul(-0.25))));
    const notch = smoothstep(0.2, 0, abs(v.x)).mul(smoothstep(0.5, 1, v.y)).mul(0.3);
    const d = r.add(notch).add(mx_noise_float(v.mul(2.4).add(k.z.mul(40))).mul(0.11));
    const edge = smoothstep(0.45, 0.85, d);
    const wash = mix(vec3(0.70, 0.21, 0.15), vec3(0.56, 0.09, 0.075), edge);
    const mono = mix(vec3(0.5, 0.45, 0.36), vec3(0.17, 0.15, 0.13), edge);
    return vec4(mix(mono, wash, u.red), smoothstep(0.92, 0.84, d).mul(edge.mul(0.4).add(0.5)).mul(k.y));
  })();
  const mesh = new THREE.Mesh(quad, m);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  scene.add(mesh);
}
const FLOWERS = [[800, 230], [905, 180], [920, 240], [1030, 130], [1100, 120], [1150, 90], [1390, 690], [1430, 760], [1490, 740], [1520, 700], [1610, 830], [1580, 935], [1625, 925], [1740, 940], [1830, 945]].map((p) => at(...p));
const rnd = mulberry(1897);
const petals = [];
function drop(x, y, push = 0) {
  if (petals.length >= MAX) petals.shift();
  petals.push({ x: x + (rnd() - 0.5) * 0.4, y: y + (rnd() - 0.5) * 0.4, vx: (rnd() - 0.5) * push, vy: rnd() * push * 0.6, a: rnd() * 6.3, w: (rnd() - 0.5) * 2.4, f: rnd() * 6.3, s: 0.125 + rnd() * 0.06, t: 0, seed: rnd() });
}

// ---- 시점: 붓끝을 따라가다가, 다 그려지면 물러나 한 폭을 보여 줌 ----
let aspect = 1.78;
const PATH = [[0, 1050, 200], [0.12, 1010, 260], [0.27, 1130, 420], [0.42, 1450, 600], [0.56, 1650, 420], [0.7, 1950, 460], [0.8, 2060, 420], [0.88, 2000, 420], [0.92, 850, 520], [1, 760, 560]];
function wanted(t, rest) {
  let i = 1;
  while (i < PATH.length - 1 && PATH[i][0] < t) i++;
  const [a, b] = [PATH[i - 1], PATH[i]];
  const k = smooth(t, a[0], b[0]);
  const [x, y] = at(a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
  const pull = smooth(t, 0.955, 1.06);
  const near = aspect < 1 ? 8.4 : 8.9;
  const full = aspect < 1 ? 11.6 : Math.max(HIGH * 1.16, (WIDE * 1.035) / aspect);
  const high = near + (full - near) * pull;
  const wide = high * aspect;
  const room = Math.max(0, (WIDE * 1.03 - wide) / 2);
  const tour = aspect < 1 ? Math.cos(rest * 0.11 + 4.53) * room : 0; // 세로 화면은 천천히 훑어 봄
  const cx = THREE.MathUtils.clamp(x, -room, room) * (1 - pull) + tour * pull;
  const lift = Math.max(0, (HIGH - high) / 2);
  return [cx, THREE.MathUtils.clamp(y, -lift, lift) * (1 - pull), high];
}
const view = [...wanted(0, 0)];

const pointer = createPointer({
  wheel: (dy) => timeline.scroll(dy),
  up: (p) => {
    const [x, y] = [view[0] + (p.x * view[2] * aspect) / 2, view[1] + (p.y * view[2]) / 2];
    for (let i = 0; i < 9; i++) drop(x, y, 2.2);
    if (timeline.value > 0.7) for (const f of FLOWERS) if (rnd() < 0.7) drop(...f, 1.2);
    gust += (rnd() < 0.5 ? -1 : 1) * 1.1;
    if (Math.hypot((x - at(1150, 462)[0]) / 1.5, (y - at(1150, 462)[1]) / 1.3) < 1) u.ruffle.value = 1; // 새를 건드리면 깃을 텀
  },
});
const timeline = createTimeline({ max: 1.08, seconds: 46, rest: 40, pointer, wheel: 0.0006 });
let gust = 0;
let push = 0;
let strength = 0.8;
let red = 1;
let rest = 0;
let wait = 0;
let lastX = 0;
slider('wind', (v) => { strength = v; });
$('tint').addEventListener('click', () => { red = 1 - red; $('tint').textContent = red ? '꽃빛: 홍매' : '꽃빛: 먹'; });
onResize(renderer, (a) => { aspect = a; });

function frame(dt) {
  u.time.value += dt;
  const t = timeline.step(dt);
  u.grow.value = t - 0.02;
  rest = t > 1.05 ? rest + dt : 0;
  const goal = wanted(t, rest);
  const k = 1 - Math.exp(-dt * 1.5);
  for (let i = 0; i < 3; i++) view[i] += (goal[i] - view[i]) * k;
  u.view.value.set(view[0], view[1], view[2] * aspect, view[2]);
  Object.assign(camera, { left: view[0] - (view[2] * aspect) / 2, right: view[0] + (view[2] * aspect) / 2, top: view[1] + view[2] / 2, bottom: view[1] - view[2] / 2 });
  camera.updateProjectionMatrix();
  // 바람
  push += ((pointer.inside ? pointer.x - lastX : 0) * 14 - push) * (1 - Math.exp(-dt * 3));
  lastX = pointer.x;
  gust *= Math.exp(-dt * 0.9);
  u.wind.value = strength * (0.75 + 0.35 * Math.sin(u.time.value * 0.23));
  u.gust.value += (THREE.MathUtils.clamp(push + gust, -2.2, 2.2) * Math.cos(u.time.value * 1.1) ** 2 - u.gust.value) * (1 - Math.exp(-dt * 4));
  u.ruffle.value *= Math.exp(-dt * 2.2);
  u.red.value += (red - u.red.value) * (1 - Math.exp(-dt * 2.5));
  if (t > 0.86 && (wait -= dt) < 0) { drop(...FLOWERS[Math.floor(rnd() * FLOWERS.length)]); wait = (0.5 + rnd() * 1.5) / (0.4 + strength); }
  const air = strength * 0.42 + push + gust * 0.8;
  for (let i = petals.length - 1; i >= 0; i--) {
    const p = petals[i];
    p.t += dt;
    p.vx += (air + Math.sin(p.f + p.t * 1.9) * 0.55 - p.vx) * (1 - Math.exp(-dt * 1.6));
    p.vy += (-0.62 + Math.cos(p.f + p.t * 3.8) * 0.22 - p.vy) * (1 - Math.exp(-dt * 1.8));
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.a += (p.w + p.vx * 0.5) * dt;
    if (p.y < -HIGH / 2 - 3 || p.t > 24) { petals.splice(i, 1); continue; }
  }
  petals.forEach((p, i) => {
    A.array.set([p.x, p.y, p.a, p.s], i * 4);
    B.array.set([0.35 + 0.65 * Math.abs(Math.sin(p.f + p.t * 1.6)), smooth(p.t, 0, 0.4) * (1 - smooth(-p.y, HIGH / 2 - 0.4, HIGH / 2 + 0.1)), p.seed, 0], i * 4);
  });
  quad.instanceCount = petals.length;
  A.needsUpdate = B.needsUpdate = true;
  $('caption').classList.toggle('on', rest > 2.5);
  $('credit').classList.toggle('on', rest > 1);
}
startLoop(renderer, { render: () => renderer.render(scene, camera) }, frame, pointer);

window.__time = (v) => { timeline.set(v); window.__run(5); };
window.__state = () => [timeline.value.toFixed(3), petals.length, view.map((v) => v.toFixed(2)), red].join();
window.__ready = true;
