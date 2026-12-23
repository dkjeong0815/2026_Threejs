// Grain: 먹색 점으로 찍은 2026이 한 알씩 흘러내려 언덕이 됨. 점은 늘지도 줄지도 않음
import * as THREE from 'three/webgpu';
import { Fn, attribute, uniform, uv, varying, positionLocal, positionGeometry, vec2, vec3, vec4, smoothstep, length, fwidth, sin, atan, mx_noise_float } from 'three/tsl';
import { $, createRenderer, createPointer, onResize, slider, startLoop } from './stage.js';
import { TALL, mulberry, compose } from './stipple.js';

const renderer = await createRenderer({ antialias: false });
renderer.toneMapping = THREE.NoToneMapping;
const u = { size: uniform(1), wide: uniform(17.8) };
const PAPER = new THREE.Color('#f4f0e6');
const INK = new THREE.Color('#1f1c19');
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-8.9, 8.9, TALL / 2, -TALL / 2, -1, 1);
{ // 종이
  const m = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
  m.vertexNode = vec4(positionLocal.xy, 0, 1);
  m.colorNode = Fn(() => {
    const p = uv().mul(vec2(u.wide, TALL));
    const fibre = mx_noise_float(p.mul(vec2(34, 11))).mul(0.012).add(mx_noise_float(p.mul(0.7)).mul(0.012)).add(mx_noise_float(p.mul(90)).mul(0.012)).add(1);
    return vec3(PAPER.r, PAPER.g, PAPER.b).mul(fibre);
  })();
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  scene.add(mesh);
}
const ink = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false });
{
  const a = attribute('a', 'vec4');
  ink.positionNode = vec3(a.xy.add(positionGeometry.xy.mul(a.z).mul(u.size).mul(1.35)), 0);
  const seed = varying(a.w, 'vSeed');
  const q = uv().mul(2).sub(1).mul(1.35);
  const r = length(q).add(sin(atan(q.y, q.x).mul(3).add(seed.mul(40))).mul(0.07)); // 펜촉이 남긴 둥글지만은 않은 점
  const w = fwidth(length(q)).mul(0.6);
  ink.colorNode = vec3(INK.r, INK.g, INK.b);
  ink.opacityNode = smoothstep(w.add(1), w.oneMinus(), r).mul(0.94);
}
let mesh = null;
let d = null; // 점들
let S = null; // 움직임
const [WAIT, FALL, SETTLE, REST, TOSS, GATHER] = [0, 1, 2, 3, 4, 5];
const rnd = mulberry(31);
let speed = 1;
let clock = -2.6; // 흘러내린 시간. 처음 잠깐은 숫자 그대로
let quiet = 0;
let gathering = 0;
let active = 0;
const LENGTH = 46;

function build(wide) {
  d = compose(wide, 2026);
  const n = d.count;
  S = { x: Float32Array.from(d.ax), y: Float32Array.from(d.ay), vx: new Float32Array(n), vy: new Float32Array(n), s: new Uint8Array(n), t: new Float32Array(n) };
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < n; i++) a.array.set([S.x[i], S.y[i], d.ra[i], rnd()], i * 4);
  g.setAttribute('a', a);
  g.instanceCount = n;
  if (mesh) { scene.remove(mesh); mesh.geometry.dispose(); }
  mesh = new THREE.Mesh(g, ink);
  mesh.frustumCulled = false;
  scene.add(mesh);
  clock = -2.6;
  quiet = gathering = 0;
  $('dots').textContent = n.toLocaleString('ko');
  $('caption').classList.remove('on');
}

const pointer = createPointer({
  move: (p, m) => { if (p.down && p.moved > 0.03) brush.push([p.x * camera.right, p.y * TALL / 2, m.dx * camera.right, (m.dy * TALL) / 2]); },
  up: (p) => { if (p.moved < 0.03) restart(); },
});
const brush = [];
function restart() {
  if (clock < 0 && !gathering) { clock = 0; return; } // 아직 숫자라면 바로 흘러내림
  gathering = 1e-6;
  clock = -2.6; // 모이는 동안 다시 흘러내리지 않게
  quiet = 0;
  $('caption').classList.remove('on');
  for (let i = 0; i < d.count; i++) { if (S.s[i] === WAIT) continue; S.s[i] = GATHER; S.t[i] = rnd() * 0.9 + (1 - d.when[i]) * 1.1; }
}
$('again').addEventListener('click', restart);
slider('speed', (v) => { speed = v; });
slider('size', (v) => { u.size.value = v; });

function scatter() {
  const R = 0.62;
  for (const [bx, by, dx, dy] of brush.splice(0)) {
    const l = Math.min(0.6, Math.hypot(dx, dy));
    const [ux, uy] = l ? [dx / Math.hypot(dx, dy), dy / Math.hypot(dx, dy)] : [0, 1];
    for (let i = 0; i < d.count; i++) {
      const [ex, ey] = [S.x[i] - bx, S.y[i] - by];
      const q = ex * ex + ey * ey;
      if (q > R * R || S.s[i] === GATHER || rnd() > 0.8) continue;
      const k = (1 - Math.sqrt(q) / R) * (1.2 + l * 9) * (0.35 + rnd());
      S.vx[i] = ux * k + ex * 2.2 + (rnd() - 0.5) * 0.9;
      S.vy[i] = uy * k + ey * 2.2 + 0.9 + rnd() * 1.3;
      if (S.s[i] === WAIT) S.t[i] = 1; // 먼저 흩어진 점은 돌아가지 않고 그대로 흘러내림
      S.s[i] = TOSS;
    }
  }
}

function update(dt0) {
  if (!d) return;
  if (brush.length) scatter();
  const dt = dt0 * (0.4 + 0.6 * speed);
  if (gathering) gathering += dt0;
  else clock += dt0 * speed;
  const now = clock / LENGTH;
  const { x, y, vx, vy, s, t } = S;
  const { bx, by, ra, rb, ax, ay, when, count } = d;
  const a = mesh.geometry.attributes.a.array;
  const drag = Math.exp(-dt * 0.55);
  active = 0;
  if (quiet > 0 && !gathering) for (let k = 0; k < 2; k++) { // 바람이 능선에서 몇 알씩 옮겨 놓음
    const i = Math.floor(rnd() * count);
    if (s[i] === REST && by[i] < 0.6 && rnd() < 0.4) { s[i] = TOSS; vx[i] = 0.5 + rnd() * 0.9; vy[i] = 0.5 + rnd() * 0.7; }
  }
  for (let i = 0; i < count; i++) {
    const st = s[i];
    if (st === REST) continue;
    if (st === WAIT) {
      if (now < when[i]) continue;
      s[i] = by[i] > ay[i] - 0.3 ? SETTLE : FALL;
      t[i] = 0;
      vx[i] = (rnd() - 0.5) * 0.1;
      vy[i] = 0;
    }
    active++;
    let r = rb[i];
    if (s[i] === FALL || s[i] === TOSS) {
      t[i] += dt;
      vy[i] = (vy[i] - 4.6 * dt) * drag;
      if (s[i] === FALL) vx[i] += ((bx[i] - x[i]) * 1.5 - vx[i]) * Math.min(1, dt * 1.4);
      x[i] += vx[i] * dt;
      y[i] += vy[i] * dt;
      if (vy[i] < 0 && y[i] <= by[i] + 0.02) { s[i] = SETTLE; vy[i] *= -0.12; vx[i] *= 0.5; }
      if (s[i] === FALL) r = ra[i];
    } else if (s[i] === SETTLE) { // 비탈을 미끄러져 제자리로
      const [ex, ey] = [bx[i] - x[i], by[i] - y[i]];
      const k = by[i] > ay[i] - 0.3 && Math.abs(ey) > 0.4 ? 3 : 15;
      const c = 2 * Math.sqrt(k);
      vx[i] += (ex * k - vx[i] * c) * dt;
      vy[i] += (ey * k - vy[i] * c) * dt;
      x[i] += vx[i] * dt;
      y[i] += vy[i] * dt;
      if (ex * ex + ey * ey < 4e-6) { s[i] = REST; x[i] = bx[i]; y[i] = by[i]; vx[i] = vy[i] = 0; }
      r = ra[i] + (rb[i] - ra[i]) * Math.max(0, 1 - Math.abs(ey) - Math.abs(ex));
    } else if (s[i] === GATHER) { // 바람에 들려 다시 숫자로
      t[i] -= dt0;
      if (t[i] > 0) continue;
      const [ex, ey] = [ax[i] - x[i], ay[i] - y[i]];
      vx[i] += (ex * 9 - vx[i] * 5.6 + ey * 1.6 * Math.sin(y[i] * 1.3)) * dt0;
      vy[i] += (ey * 9 - vy[i] * 5.6) * dt0;
      x[i] += vx[i] * dt0;
      y[i] += vy[i] * dt0;
      r = ra[i];
      if (ex * ex + ey * ey < 6e-6 || t[i] < -3.6) { s[i] = WAIT; x[i] = ax[i]; y[i] = ay[i]; vx[i] = vy[i] = 0; }
    }
    a[i * 4] = x[i];
    a[i * 4 + 1] = y[i];
    a[i * 4 + 2] = r;
  }
  if (active) mesh.geometry.attributes.a.needsUpdate = true;
  if (gathering && !active && gathering > 1) { gathering = 0; clock = -2.6; }
  if (!gathering && now > 1.03) {
    quiet += dt0;
    if (quiet > 1.5) $('caption').classList.add('on');
    if (quiet > 32) restart();
  }
}

let built = 0;
let timer = 0;
onResize(renderer, (aspect) => {
  const wide = Math.min(24, Math.max(4.4, TALL * aspect));
  camera.right = (TALL * aspect) / 2;
  camera.left = -camera.right;
  camera.updateProjectionMatrix();
  u.wide.value = TALL * aspect;
  if (!built) build(built = wide);
  else if (Math.abs(wide - built) > 0.25) { clearTimeout(timer); timer = setTimeout(() => build(built = wide), 350); } // 화면 비율이 바뀌면 다시 찍음
});
startLoop(renderer, { render: () => renderer.render(scene, camera) }, update, pointer);

window.__state = () => [clock.toFixed(1), active, d.count, gathering ? 'gather' : quiet ? 'quiet' : 'flow'].join();
window.__restart = restart;
window.__ready = true;
