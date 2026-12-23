// Pasture: 양 떼가 들판을 돌며 풀을 밟아 길을 냄. 모두 불투명한 물감 자국으로만 그림
import * as THREE from 'three/webgpu';
import { Fn, attribute, uniform, texture, uv, varying, positionGeometry, float, vec2, vec3, vec4, mix, smoothstep, step, length, max, abs, sin, cos, dot, mx_noise_float } from 'three/tsl';
import { $, createRenderer, createPointer, fullscreen, onResize, slider, startLoop } from './stage.js';
import { mulberry } from './time.js';
import { createField, SUN, TALL } from './field.js';

const renderer = await createRenderer({ antialias: true });
renderer.toneMapping = THREE.NoToneMapping;
const MAX = 901; // 마지막 한 자리는 양치기 개
const [TW, TH] = [384, 216];
const u = { wide: uniform(17.8), time: uniform(0) };
const fieldMap = texture(new THREE.DataTexture(new Uint8Array(4), 1, 1));
const worn = new Float32Array(TW * TH); // 밟힌 만큼
const wornData = new Uint8Array(TW * TH * 4);
const wornMap = new THREE.DataTexture(wornData, TW, TH);
wornMap.minFilter = wornMap.magFilter = THREE.LinearFilter;

const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-8.9, 8.9, TALL / 2, -TALL / 2, -1, 1);
scene.add(fullscreen(Fn(() => {
  const p = uv().sub(0.5).mul(vec2(u.wide, TALL));
  const c = fieldMap.sample(uv()).rgb.toVar();
  // 밟힌 풀: 붓결을 따라 끊기며 흙빛이 드러남
  const w = texture(wornMap, uv()).r;
  const bristle = mx_noise_float(p.mul(vec2(5, 13))).mul(0.3).add(mx_noise_float(p.mul(21)).mul(0.17)).add(0.5);
  const a = smoothstep(bristle.sub(0.07), bristle.add(0.07), w.mul(1.45));
  const b = smoothstep(bristle.sub(0.07), bristle.add(0.07), w.mul(1.0).sub(0.2));
  const tint = c.dot(vec3(0.3, 0.6, 0.1)).sub(0.33).mul(0.5).add(1);
  c.assign(mix(c, vec3(0.605, 0.62, 0.32).mul(tint), a.mul(0.85)));
  c.assign(mix(c, vec3(0.79, 0.64, 0.375).mul(tint), b.mul(0.92)));
  // 지나가는 구름 그림자
  const q = p.mul(0.19).add(vec2(u.time.mul(0.018), u.time.mul(-0.007)));
  const cloud = smoothstep(0.2, 0.235, mx_noise_float(q).add(mx_noise_float(q.mul(2.3)).mul(0.4)).add(mx_noise_float(p.mul(5)).mul(0.03)));
  c.assign(mix(c, c.mul(vec3(0.62, 0.74, 0.78)), cloud.mul(0.55)));
  const paper = mx_noise_float(p.mul(55)).mul(0.02).add(mx_noise_float(p.mul(vec2(9, 90))).mul(0.012)).add(1);
  return c.mul(paper);
})()));
scene.children[0].renderOrder = -2;

// ---- 양 ----
const quad = (count) => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.instanceCount = count;
  return g;
};
const A = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage); // x, y, 방향, 크기
const B = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage); // 걸음, 종류, 씨앗, 빠르기
const material = (paint, spot) => {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false });
  const [a, b] = [attribute('a', 'vec4'), attribute('b', 'vec4')];
  m.positionNode = spot(a, b);
  const [q, va, vb] = [varying(positionGeometry.xy, `vQ${spot.name}`), varying(a, `vA${spot.name}`), varying(b, `vB${spot.name}`)];
  m.colorNode = Fn(() => paint(q, va, vb))();
  return m;
};
const turn = (p, a) => vec2(p.x.mul(cos(a)).sub(p.y.mul(sin(a))), p.x.mul(sin(a)).add(p.y.mul(cos(a))));
const blob = (p, c, r) => length(p.sub(c).div(r)); // 1보다 작으면 안쪽
function shade(a) { // 해가 낮아 길게 눕는 그림자
  const s = positionGeometry.xy.mul(vec2(1.55, 0.62)).add(vec2(1.05, 0)).mul(a.w);
  const d = vec2(...SUN);
  return vec3(a.xy.add(d.mul(s.x)).add(vec2(d.y.negate(), d.x).mul(s.y)), 0);
}
function body(a) { return vec3(a.xy.add(turn(positionGeometry.xy.mul(1.5), a.z).mul(a.w)), 0); }
const shades = new THREE.Mesh(quad(MAX), material((q, a, b) => {
  const p = q.mul(vec2(1.55, 0.62));
  const wob = mx_noise_float(p.mul(3.3).add(b.z.mul(30))).mul(0.12);
  const across = abs(sin(a.z.sub(Math.atan2(SUN[1], SUN[0])))).mul(0.16).add(0.32); // 옆으로 서면 그림자가 넓음
  const d = length(vec2(p.x.div(1.42), p.y.div(across))).add(wob);
  return vec4(vec3(0.055, 0.155, 0.125).pow(0.95), smoothstep(1.02, 0.94, d).mul(0.62));
}, shade));
shades.renderOrder = 0;
const flock = new THREE.Mesh(quad(MAX), material((q, a, b) => {
  const p = q.mul(1.5);
  const dog = step(1.5, b.y);
  const red = step(0.5, b.y).mul(dog.oneMinus());
  const bump = mx_noise_float(p.mul(5.2).add(b.z.mul(50))).mul(0.13);
  const swing = sin(b.x).mul(b.w.min(1)).mul(0.13);
  const nod = sin(b.x.mul(0.5).add(b.z.mul(9))).mul(0.06);
  // 다리
  const leg = (x, y, s) => blob(p, vec2(float(x).add(swing.mul(s)), y), vec2(0.13, 0.07));
  const legs = leg(0.42, 0.38, 1).min(leg(0.42, -0.38, -1)).min(leg(-0.45, 0.36, -1)).min(leg(-0.45, -0.36, 1));
  const wool = blob(p, vec2(-0.08, 0), mix(vec2(0.78, 0.5), vec2(0.72, 0.25), dog)).add(bump);
  const head = blob(p, vec2(0.83, nod), vec2(0.27, 0.165));
  const ears = blob(p, vec2(0.7, nod.add(0.2)), vec2(0.075, 0.13)).min(blob(p, vec2(0.7, nod.sub(0.2)), vec2(0.075, 0.13)));
  const tail = blob(p, vec2(float(-0.95), sin(b.x.mul(2)).mul(0.1)), vec2(0.28, 0.065));
  const cut = (d) => smoothstep(1.04, 0.95, d);
  const L = turn(vec2(-SUN[0], -SUN[1]), a.z.negate()); // 양의 몸에서 본 해
  const lit = dot(p.add(vec2(0.08, 0)).div(vec2(0.78, 0.5)), L).add(bump.mul(1.7));
  // 세 톤의 불투명한 물감
  const cream = mix(vec3(0.63, 0.6, 0.66), mix(vec3(0.89, 0.82, 0.68), vec3(1.0, 0.965, 0.86), step(0.24, lit)), step(-0.3, lit));
  const coral = mix(vec3(0.5, 0.07, 0.06), mix(vec3(0.8, 0.13, 0.08), vec3(0.95, 0.3, 0.17), step(0.24, lit)), step(-0.3, lit));
  const coat = mix(vec3(0.05, 0.055, 0.06), mix(vec3(0.09, 0.095, 0.1), vec3(0.93, 0.88, 0.78), step(blob(p, vec2(0.42, 0), vec2(0.17, 0.3)), 1)), step(-0.5, lit));
  const dark = vec3(0.115, 0.095, 0.09);
  const c = mix(dark, mix(mix(cream, coral, red), coat, dog), cut(wool)).toVar();
  c.assign(mix(c, mix(dark, vec3(0.3, 0.24, 0.22), step(0.35, dot(p.sub(vec2(0.83, 0)).div(vec2(0.27, 0.165)), L))), max(cut(head), cut(ears))));
  const alpha = max(max(cut(wool), cut(legs)), max(cut(head), cut(ears))).max(cut(tail).mul(dog));
  return vec4(c.pow(2.2).mul(0.96), alpha);
}, body));
flock.renderOrder = 1;
for (const m of [shades, flock]) { m.geometry.setAttribute('a', A); m.geometry.setAttribute('b', B); m.frustumCulled = false; scene.add(m); }

// ---- 떼의 움직임 ----
let field = null;
let count = 380;
let speed = 1;
let size = 0.15;
let lead = 0; // 앞장선 양의 자리(길 위 0..1)
let call = null;
let walked = 0;
const rnd = mulberry(77);
const S = { x: new Float32Array(MAX), y: new Float32Array(MAX), vx: new Float32Array(MAX), vy: new Float32Array(MAX), a: new Float32Array(MAX), step: new Float32Array(MAX), rank: new Float32Array(MAX), side: new Float32Array(MAX), seed: new Float32Array(MAX), size: new Float32Array(MAX), rest: new Float32Array(MAX) };
for (let i = 0; i < MAX; i++) { S.rank[i] = i / 380 + (rnd() - 0.5) * 0.12; S.side[i] = rnd() + rnd() - 1; S.seed[i] = rnd(); S.size[i] = rnd() < 0.14 ? 0.68 : 0.92 + rnd() * 0.18; }
const dog = { x: 0, y: 0, vx: 0, vy: 0, a: 0, step: 0, awake: 0 };
const at = (i) => field.route((((lead - i) % 1) + 1) % 1);
function place() {
  lead = 0.62;
  for (let i = 0; i < MAX - 1; i++) {
    const [x, y] = at(S.rank[i] * 0.4 * Math.sqrt(380 / Math.max(200, count)) );
    S.x[i] = x + S.side[i] * 0.55; S.y[i] = y + (rnd() - 0.5) * 0.7; S.vx[i] = S.vy[i] = 0;
  }
  [dog.x, dog.y] = at(0.52);
  worn.fill(0);
  walked = 0;
  call = null;
}
const pointer = createPointer({ up: (p) => { if (p.moved < 0.03) call = { x: p.x * camera.right, y: p.y * 5, left: 9 }; } });
const cell = 0.46;
const grid = new Map();
function update(dt0) {
  if (!field) return;
  u.time.value += dt0;
  const dt = Math.min(dt0, 1 / 30);
  const go = dt * speed;
  lead += go * (field.tall ? 0.012 : 0.0092) * (call ? 0.15 : 1);
  walked += go;
  if (call && (call.left -= dt) < 0) call = null;
  // 개
  const on = pointer.inside && pointer.idle < 6;
  dog.awake += ((on ? 1 : 0) - dog.awake) * (1 - Math.exp(-dt * 3));
  {
    const [tx, ty] = on ? [pointer.x * camera.right, pointer.y * 5] : (() => { const [x, y] = at(0.5); return [x, y]; })();
    const [dx, dy] = [tx - dog.x, ty - dog.y];
    const d = Math.hypot(dx, dy) || 1;
    const v = Math.min(on ? 5.2 : 0.7, d * 3.2);
    dog.vx += ((dx / d) * v - dog.vx) * (1 - Math.exp(-dt * 6));
    dog.vy += ((dy / d) * v - dog.vy) * (1 - Math.exp(-dt * 6));
    dog.x += dog.vx * dt; dog.y += dog.vy * dt;
    const s = Math.hypot(dog.vx, dog.vy);
    if (s > 0.1) { let k = Math.atan2(dog.vy, dog.vx) - dog.a; k = Math.atan2(Math.sin(k), Math.cos(k)); dog.a += k * (1 - Math.exp(-dt * 9)); }
    dog.step += s * dt * 26;
  }
  grid.clear();
  for (let i = 0; i < count; i++) { const k = Math.floor(S.x[i] / cell) * 512 + Math.floor(S.y[i] / cell); const l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); }
  const span = 0.4 * Math.sqrt(380 / Math.max(200, count));
  const gap = size * 1.85;
  for (let i = 0; i < count; i++) {
    const [x, y] = [S.x[i], S.y[i]];
    let [gx, gy] = [0, 0];
    let pace = 0.42;
    if (call) {
      const [dx, dy] = [call.x - x, call.y - y];
      const d = Math.hypot(dx, dy) || 1;
      const want = 0.35 + Math.sqrt(count) * size * 0.42;
      pace = d > want ? 0.95 : 0.16;
      const swirl = d < want * 1.3 ? 0.8 : 0.1;
      gx = dx / d - (dy / d) * swirl; gy = dy / d + (dx / d) * swirl;
    } else {
      const r = S.rank[i] * span;
      const [tx, ty] = at(r);
      const [qx, qy] = at(r - 0.004);
      const l = Math.hypot(qx - tx, qy - ty) || 1;
      const k = S.rank[i];
      const w = S.side[i] * (field.tall ? 0.6 : 1) * (0.35 + 1.15 * Math.sin(Math.PI * Math.min(1, Math.max(0, k)) ** 0.6) * (0.72 + 0.4 * Math.sin(k * 17 + walked * 0.07)));
      const [dx, dy] = [tx - ((qy - ty) / l) * w - x, ty + ((qx - tx) / l) * w - y];
      const d = Math.hypot(dx, dy) || 1;
      gx = dx / d; gy = dy / d;
      pace = Math.min(1.05, 0.08 + d * 1.15);
    }
    let [fx, fy] = [gx * pace, gy * pace];
    // 서로 비켜서고 나란히 걸음
    let [ax, ay, m] = [0, 0, 0];
    const [ci, cj] = [Math.floor(x / cell), Math.floor(y / cell)];
    for (let p = ci - 1; p <= ci + 1; p++) for (let q = cj - 1; q <= cj + 1; q++) {
      const l = grid.get(p * 512 + q);
      if (l) for (const j of l) {
        if (j === i) continue;
        const [dx, dy] = [x - S.x[j], y - S.y[j]];
        const d2 = dx * dx + dy * dy;
        if (d2 > cell * cell) continue;
        const d = Math.sqrt(d2) || 0.001;
        if (d < gap) { const k = ((gap - d) / gap) * 3.4; fx += (dx / d) * k; fy += (dy / d) * k; }
        ax += S.vx[j]; ay += S.vy[j]; m++;
      }
    }
    if (m) { fx += (ax / m) * 0.35; fy += (ay / m) * 0.35; }
    // 개를 피함
    let scare = 0;
    { const [dx, dy] = [x - dog.x, y - dog.y]; const d = Math.hypot(dx, dy) || 0.01; const R = 0.75 + dog.awake * 0.85; if (d < R) { scare = (1 - d / R) * (0.35 + dog.awake); fx += (dx / d) * scare * 5.5; fy += (dy / d) * scare * 5.5; } }
    // 나무와 연못, 울타리
    for (const [ox, oy, r] of field.solid) { const [dx, dy] = [x - ox, y - oy]; const d = Math.hypot(dx, dy) || 0.01; const e = d - r - size; if (e < 0.28) { const k = (0.28 - e) * 9; fx += (dx / d) * k - (dy / d) * k * 0.3; fy += (dy / d) * k + (dx / d) * k * 0.3; } }
    const inside = field.meadow(x, y);
    if (inside < 0.32) { const h = 0.05; const nx = field.meadow(x + h, y) - field.meadow(x - h, y); const ny = field.meadow(x, y + h) - field.meadow(x, y - h); const l = Math.hypot(nx, ny) || 1; const k = (0.32 - inside) * 9; fx += (nx / l) * k; fy += (ny / l) * k; }
    const f = Math.hypot(fx, fy);
    const top = 0.62 + scare * 2.4 + (call ? 0.4 : 0);
    if (f > top) { fx *= top / f; fy *= top / f; }
    const ease = 1 - Math.exp(-dt * (3.2 + scare * 7));
    S.vx[i] += (fx - S.vx[i]) * ease;
    S.vy[i] += (fy - S.vy[i]) * ease;
    S.x[i] += S.vx[i] * go; S.y[i] += S.vy[i] * go;
    const v = Math.hypot(S.vx[i], S.vy[i]);
    if (v > 0.05) { let k = Math.atan2(S.vy[i], S.vx[i]) - S.a[i]; k = Math.atan2(Math.sin(k), Math.cos(k)); S.a[i] += k * (1 - Math.exp(-go * 5.5)); }
    S.step[i] += (v * go * 3.4) / size;
    const c = Math.floor((S.x[i] / u.wide.value + 0.5) * TW) + Math.floor((S.y[i] / TALL + 0.5) * TH) * TW;
    if (c >= 0 && c < worn.length) { const w = v * go * 0.62; worn[c] = Math.min(1, worn[c] + w); if (c + 1 < worn.length) worn[c + 1] = Math.min(1, worn[c + 1] + w * 0.5); if (c + TW < worn.length) worn[c + TW] = Math.min(1, worn[c + TW] + w * 0.5); }
    A.array.set([S.x[i], S.y[i], S.a[i], size * S.size[i]], i * 4);
    B.array.set([S.step[i], i === 137 ? 1 : 0, S.seed[i], v * 3], i * 4);
  }
  A.array.set([dog.x, dog.y, dog.a, size * 0.92], count * 4);
  B.array.set([dog.step, 2, 0.4, Math.hypot(dog.vx, dog.vy) * 2], count * 4);
  for (const m of [shades, flock]) m.geometry.instanceCount = count + 1;
  A.needsUpdate = B.needsUpdate = true;
  const fade = Math.exp(-go / 75); // 풀은 다시 일어섬
  for (let i = 0; i < worn.length; i++) { worn[i] *= fade; wornData[i * 4] = worn[i] * 255; }
  wornMap.needsUpdate = true;
  $('caption').classList.toggle('on', walked > 24 && walked % 90 < 60);
}

let seed = 11;
let built = 0;
let old = null;
function build(wide) {
  field = createField(wide, seed);
  const t = new THREE.CanvasTexture(field.canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  fieldMap.value = t;
  old?.dispose();
  old = t;
  u.wide.value = wide;
  size = field.tall ? 0.125 : 0.172;
  place();
  for (let i = 0; i < 90; i++) update(1 / 30);
}
$('again').addEventListener('click', () => { seed += 7; build(built); });
slider('flock', (v) => { for (let i = count; i < v; i++) { if (field) { const [x, y] = at(S.rank[i] * 0.4); S.x[i] = x + S.side[i] * 0.4; S.y[i] = y; } } count = v; $('count').textContent = v; });
slider('speed', (v) => { speed = v; });
let timer = 0;
onResize(renderer, (aspect) => {
  camera.right = (TALL * aspect) / 2;
  camera.left = -camera.right;
  camera.updateProjectionMatrix();
  const wide = TALL * aspect;
  if (!built) { if (aspect < 1) { count = 260; $('flock').value = 260; $('count').textContent = 260; } build((built = wide)); } else if (Math.abs(wide - built) > 0.2) { clearTimeout(timer); timer = setTimeout(() => build((built = wide)), 350); } else u.wide.value = wide;
});
startLoop(renderer, { render: () => renderer.render(scene, camera) }, update, pointer);

window.__state = () => { let out = 0; for (let i = 0; i < count; i++) if (field.meadow(S.x[i], S.y[i]) < -0.15) out++; return [count, 'out ' + out, walked.toFixed(0), dog.awake.toFixed(2), call ? 'call' : ''].join(); };
window.__ready = true;
