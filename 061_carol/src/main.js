// Carol: '고요한 밤'의 음 하나마다 선 하나가 그어지고, 마지막 음에 밤이 번짐
import * as THREE from 'three/webgpu';
import {
  attribute, uniform, uniformArray, float, vec2, vec3, vec4, mix, smoothstep, length, abs, max, min, sin, cos, exp, fract, mod, fwidth,
  positionLocal, positionWorld, uv, varying, step, instancedBufferAttribute,
} from 'three/tsl';
import { $, createRenderer, createPointer, onResize, slider, startLoop } from './stage.js';
import { melody, chords, lastNote, total } from './song.js';
import { paths, fills, windows, stars, MOON, STAR } from './scene.js';
import { createBox } from './box.js';

const renderer = await createRenderer();
renderer.toneMapping = THREE.NoToneMapping;
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-9, 9, 5, -5, -50, 50);

const rgb = (hex) => { const c = new THREE.Color(hex); return vec3(c.r, c.g, c.b); };
const PAPER = rgb('#f0ebe0');
const INK = rgb('#232838');
const RED = rgb('#c93a26');
const NIGHT = rgb('#141c33');
const IVORY = rgb('#efe9da');
const CREAM = rgb('#f3dfae');
const LAMP = rgb('#ffb347');

const u = {
  head: uniform(0), // 곡의 어디까지 왔는지(초)
  time: uniform(0),
  night: uniform(0), // 밤이 번진 반지름
  squeeze: uniform(1), // 세로 화면에서 별자리를 좁힘
  px: uniform(0.011), // 화면 한 픽셀의 크기
  ring: uniform(new THREE.Vector3(0, 0, -1)), // 클릭 파문
};
const plucks = paths.map(() => new THREE.Vector4());
const pluckNode = uniformArray(plucks, 'vec4');

const world = positionWorld.xy;
const nightAt = (p) => smoothstep(u.px.mul(-1), u.px, u.night.sub(length(p.sub(vec2(MOON.x, MOON.y)))));
const squeezed = (x) => x.sub(STAR.x).mul(u.squeeze).add(STAR.x);

function add(geometry, material, order) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  scene.add(mesh);
  return mesh;
}
const flat = (color, alpha) => {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
  m.colorNode = color;
  m.opacityNode = alpha;
  return m;
};

// ---- 바탕: 종이, 그리고 달에서 번져 나오는 밤 ----
{
  const d = length(world.sub(vec2(MOON.x, MOON.y)));
  const glow = exp(d.mul(-0.32)).mul(0.22);
  const sky = mix(NIGHT, rgb('#3a4a78'), glow);
  add(new THREE.PlaneGeometry(80, 80), flat(mix(PAPER, sky, nightAt(world)), float(1)), -100);
}

// ---- 면: 낮에는 보이지 않다가 밤이 지나간 자리에만 드러남 ----
const shape = (pts) => new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))));
{
  add(new THREE.CircleGeometry(MOON.r, 160).translate(MOON.x, MOON.y, 0), flat(CREAM, nightAt(world)), -1);
  const TONES = { 0: '#1a2340', 1: '#27345a', 2: '#212c4e', 3: '#1b2442', 5: '#151d36' };
  for (const f of fills) add(shape(f.pts), flat(rgb(TONES[f.tone]), nightAt(world)), f.z - 0.01);
  for (const w of windows) {
    const flicker = sin(u.time.mul(1.7).add(w[0][0] * 9)).mul(0.06).add(0.94);
    add(shape(w), flat(LAMP.mul(flicker), nightAt(world)), 5);
  }
}

// ---- 선 ----
{
  const at = { position: [], side: [], along: [], when: [], look: [] };
  const index = [];
  let count = 0;
  const push = (run, id, s) => {
    const [first, last] = [run[0][2], run.at(-1)[2]];
    const pair = ([x, y, d], [nx, ny], joined) => {
      for (const k of [-1, 1]) {
        at.position.push(x, y, 0);
        at.side.push(nx * k, ny * k, k);
        at.along.push(d, d - first, last - d, id);
        at.when.push(s.t + (s.dur * d) / s.length);
        at.look.push(s.w, s.sway ?? 0, s.sky ?? 0, s.night ?? 0);
      }
      if (joined) index.push(count - 2, count - 1, count, count - 1, count + 1, count);
      count += 2;
    };
    const normalOf = (a, b) => {
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    };
    run.forEach((p, i) => {
      const n0 = i ? normalOf(run[i - 1], p) : null;
      const n1 = i < run.length - 1 ? normalOf(p, run[i + 1]) : null;
      if (n0 && n1) {
        const c = n0[0] * n1[0] + n0[1] * n1[1];
        if (c < 0.8) { pair(p, n0, true); pair(p, n1, true); return; } // 꺾인 모서리는 두 번 찍어 굵기를 지킴
        const l = Math.hypot(n0[0] + n1[0], n0[1] + n1[1]);
        pair(p, [(n0[0] + n1[0]) / l, (n0[1] + n1[1]) / l], true);
      } else pair(p, n0 ?? n1, i > 0);
    });
  };
  // 멀리 있는 선부터 그려 앞의 면과 순서를 맞춤
  const build = (list, order) => {
    for (const k in at) at[k] = [];
    index.length = 0;
    count = 0;
    for (const { s, id } of list) for (const run of s.runs) push(run, id, s);
    const g = new THREE.BufferGeometry();
    for (const [k, n] of [['position', 3], ['side', 3], ['along', 4], ['when', 1], ['look', 4]]) g.setAttribute(k, new THREE.Float32BufferAttribute(at[k], n));
    g.setIndex([...index]);
    add(g, ink, order);
  };

  const side = attribute('side', 'vec3');
  const along = attribute('along', 'vec4');
  const look = attribute('look', 'vec4');
  const pluck = pluckNode.element(along.w.toInt()); // 세기, 위상, 튕긴 곳, 퍼진 너비
  const normal = side.xy.mul(side.z); // 양쪽 모서리가 같은 쪽으로 움직이도록
  const far = along.x.sub(pluck.z);
  const pinned = smoothstep(0, 0.5, along.y).mul(smoothstep(0, 0.5, along.z));
  const swing = pluck.x.mul(sin(pluck.y)).mul(exp(far.div(pluck.w).pow2().negate())).mul(cos(far.mul(2.6))).mul(pinned);
  const drift = look.y.mul(along.y).mul(sin(along.y.mul(2.4).sub(u.time.mul(0.9)))).mul(0.07);
  // 붓을 누르는 힘처럼 굵기가 조금씩 달라지고 끝은 가늘어짐
  const press = sin(along.x.mul(0.9).add(along.w.mul(2.1))).mul(0.16).add(sin(along.x.mul(2.7).add(along.w)).mul(0.08)).add(1);
  const taper = smoothstep(0, 0.14, along.y).mul(smoothstep(0, 0.14, along.z)).mul(0.65).add(0.35);
  const half = max(look.x.mul(press).mul(taper).mul(0.0135), u.px.mul(0.55));
  const wide = half.add(u.px); // 가장자리를 부드럽게 지울 여유
  const base = positionLocal.xy;
  const x = mix(base.x, squeezed(base.x), look.z);
  const ink = flat(vec3(1), float(1));
  ink.positionNode = vec3(vec2(x.add(drift), base.y).add(normal.mul(swing)).add(side.xy.mul(wide)), 0);

  const across = varying(side.z.mul(wide), 'vAcross');
  const halfV = varying(half, 'vHalf');
  const age = u.head.sub(varying(attribute('when', 'float'), 'vWhen'));
  const thin = varying(look.x, 'vThin');
  const energy = varying(pluck.x.mul(exp(far.div(pluck.w).pow2().negate())), 'vEnergy');
  const dark = nightAt(world);
  const wet = exp(max(age, 0).mul(-1.5)); // 갓 그은 선은 붉다가 먹빛으로 마름
  const dry = mix(INK, mix(IVORY, NIGHT, varying(look.w, 'vNight')), dark);
  ink.colorNode = mix(dry, mix(RED, rgb('#ffb08a'), dark), max(wet, energy.mul(7).clamp(0, 1)));
  const edge = smoothstep(halfV.add(u.px.mul(0.6)), halfV.sub(u.px.mul(0.6)), abs(across));
  ink.opacityNode = edge.mul(step(0, age)).mul(mix(float(1), smoothstep(0, 0.7, thin).mul(0.5).add(0.5), 0.9));

  const byDepth = new Map();
  paths.forEach((s, id) => { if (!byDepth.has(s.z)) byDepth.set(s.z, []); byDepth.get(s.z).push({ s, id }); });
  for (const [z, list] of byDepth) build(list, z);

  // 음표 별을 잇는 가는 선
  const links = [];
  for (let i = 1; i < stars.length; i++) {
    const [a, b] = [stars[i - 1], stars[i]];
    const l = Math.hypot(b.x - a.x, b.y - a.y);
    const [p, q] = [0.13 / l, 1 - 0.13 / l];
    if (q <= p + 0.1) continue;
    const run = Array.from({ length: 9 }, (_, k) => { const m = p + ((q - p) * k) / 8; return [a.x + (b.x - a.x) * m, a.y + (b.y - a.y) * m, l * m]; });
    links.push({ s: { runs: [run], length: l, w: 0.22, t: a.t, dur: b.t - a.t, sky: 1 }, id: 0 });
  }
  build(links, 8);
}

// ---- 음표 별 ----
{
  const g = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  g.index = quad.index;
  g.setAttribute('position', quad.attributes.position);
  g.setAttribute('uv', quad.attributes.uv);
  g.instanceCount = stars.length;
  g.setAttribute('star', new THREE.InstancedBufferAttribute(new Float32Array(stars.flatMap((s) => [s.x, s.y, s.size, s.t])), 4));
  const star = attribute('star', 'vec4');
  const age = u.head.sub(star.w);
  const pop = smoothstep(0, 0.18, age).mul(exp(max(age, 0).mul(-4)).mul(0.9).add(1));
  const size = star.z.mul(pop).mul(0.62);
  const m = flat(vec3(1), float(1));
  const x = squeezed(star.x);
  m.positionNode = vec3(positionLocal.xy.mul(size).add(vec2(x, star.y)), 0);
  const q = uv().sub(0.5).mul(0.62).mul(varying(star.z, 'vSize'));
  const dark = nightAt(world);
  const dot = smoothstep(u.px, u.px.mul(-1), length(q).sub(varying(star.z, 'vDot').mul(0.042)));
  const twinkle = sin(u.time.mul(1.3).add(varying(star.x, 'vSeed').mul(5))).mul(0.3).add(0.7);
  const cross = exp(abs(q.x).mul(-34)).mul(exp(abs(q.y).mul(-150))).add(exp(abs(q.y).mul(-34)).mul(exp(abs(q.x).mul(-150))));
  const fresh = varying(exp(max(age, 0).mul(-1.5)), 'vFresh');
  m.colorNode = mix(mix(INK, RED, fresh), IVORY, dark);
  m.opacityNode = max(dot, cross.mul(dark).mul(twinkle).mul(1.4)).clamp(0, 1).mul(varying(step(0, age), 'vOn'));
  add(g, m, 9.5);
}

// ---- 눈: 반주 음 하나에 눈송이 몇 점 ----
{
  const EACH = 5;
  const seed = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };
  const list = [];
  const kind = [];
  chords.forEach((c, i) => {
    for (let j = 0; j < EACH; j++) {
      const n = i * EACH + j;
      list.push(seed(n, 1) * 30 - 15, seed(n, 2) * 24, c.t + seed(n, 3) * 0.3, 0.2 + seed(n, 4) * 0.35);
      kind.push(0.016 + seed(n, 5) ** 3 * 0.034, seed(n, 6) * 6.28);
    }
  });
  const g = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  g.index = quad.index;
  g.setAttribute('position', quad.attributes.position);
  g.setAttribute('uv', quad.attributes.uv);
  g.instanceCount = list.length / 4;
  g.setAttribute('flake', new THREE.InstancedBufferAttribute(new Float32Array(list), 4));
  g.setAttribute('kind', new THREE.InstancedBufferAttribute(new Float32Array(kind), 2));
  const flake = attribute('flake', 'vec4');
  const kindNode = attribute('kind', 'vec2');
  const y = mod(flake.y.sub(u.time.mul(flake.w)), 24).sub(12);
  const x = flake.x.add(sin(u.time.mul(0.5).add(kindNode.y)).mul(0.25));
  const on = smoothstep(0, 0.6, u.head.sub(flake.z));
  const m = flat(vec3(1), float(1));
  const r = kindNode.x.mul(on).add(u.px);
  m.positionNode = vec3(positionLocal.xy.mul(r.mul(2)).add(vec2(x, y)), 0);
  const d = length(uv().sub(0.5)).mul(2).mul(varying(r, 'vR'));
  m.colorNode = mix(INK, IVORY, nightAt(world));
  m.opacityNode = smoothstep(varying(r, 'vR2'), varying(r, 'vR3').sub(u.px.mul(1.6)), d).mul(varying(on, 'vSnow')).mul(mix(float(0.42), float(0.85), nightAt(world)));
  add(g, m, 9.8);
}

// ---- 클릭 파문 ----
{
  const d = length(world.sub(u.ring.xy));
  const line = smoothstep(u.px.mul(1.4), 0, abs(d.sub(u.ring.z)).sub(u.px.mul(0.3)));
  const fade = smoothstep(7.5, 0, u.ring.z).mul(step(0, u.ring.z)).mul(0.5);
  add(new THREE.PlaneGeometry(80, 80), flat(mix(RED, IVORY, nightAt(world)), line.mul(fade)), 9.9);
}

// ---- 소리 ----
let box = null;
let sounding = false;
$('sound').addEventListener('click', async () => {
  box ??= createBox();
  sounding = !sounding;
  await (sounding ? box.ctx.resume() : box.ctx.suspend());
  $('sound').textContent = sounding ? '소리 끄기' : '소리 켜기';
  if (sounding && head > lastNote) rewind = true; // 다 그린 뒤라면 처음부터 들려줌
});
const panOf = (x) => THREE.MathUtils.clamp(x / 12, -0.6, 0.6);
const events = [
  ...melody.map((n, i) => ({ t: n.t, midi: n.midi, level: 1, id: i })),
  ...chords.map((n, i) => ({ t: n.t, midi: n.midi, level: 0.3, id: -1, pan: ((i % 6) - 2.5) * 0.12 })),
].sort((a, b) => a.t - b.t);

// ---- 줄 튕기기 ----
const reach = paths.map((s) => Math.min(1, s.length / 7) * 0.8 + 0.2);
const rested = paths.map(() => 0);
const shown = (s, d) => head >= s.t + (s.dur * d) / s.length;
function pluck(id, at, power, loud = 0, pan = 0) {
  plucks[id].set(Math.min(0.2, power * reach[id]), 0, at, 0.5 + Math.min(1, paths[id].length / 12));
  // 어떤 줄을 함께 튕겨도 어울리도록 다섯 음계로 맞춤
  if (loud && sounding) box.note({ 5: 4, 11: 12 }[paths[id].midi % 12] !== undefined ? paths[id].midi + (paths[id].midi % 12 === 5 ? -1 : 1) : paths[id].midi, loud, undefined, pan);
}
const pos = (p) => [camera.left + ((p.x + 1) / 2) * (camera.right - camera.left) + camera.position.x, camera.bottom + ((p.y + 1) / 2) * (camera.top - camera.bottom) + camera.position.y];
/** 마우스가 a에서 b로 움직이며 스친 선을 찾음 */
function brush(a, b) {
  const speed = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (speed < 1e-4 || speed > 6) return;
  const [lx, hx, ly, hy] = [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])];
  let n = 0;
  paths.forEach((s, id) => {
    if (rested[id] > 0 || n > 3) return;
    for (const run of s.runs) {
      for (let i = 1; i < run.length; i++) {
        const [p, q] = [run[i - 1], run[i]];
        if (Math.max(p[0], q[0]) < lx || Math.min(p[0], q[0]) > hx || Math.max(p[1], q[1]) < ly || Math.min(p[1], q[1]) > hy) continue;
        const side = (o, m, r) => (m[0] - o[0]) * (r[1] - o[1]) - (m[1] - o[1]) * (r[0] - o[0]);
        if (side(a, b, p) * side(a, b, q) > 0 || side(p, q, a) * side(p, q, b) > 0 || !shown(s, q[2])) continue;
        pluck(id, q[2], 0.07 + speed * 0.16, 0.32 + Math.min(0.4, speed * 0.4), panOf(q[0]));
        rested[id] = 0.16;
        n++;
        return;
      }
    }
  });
}

// ---- 시간과 조작 ----
let head = 0;
let push = 0; // 태엽을 돌린 힘
let tempo = 1;
let held = 0;
let rewind = false;
let holding = false;
let before = null;
let hit = new Set();
const pointer = createPointer({
  wheel: (dy) => { push = THREE.MathUtils.clamp(push + dy * 0.02, -26, 26); rewind = false; },
  move: (p) => { const now = pos(p); if (before) brush(before, now); before = now; },
  up: (p) => {
    if (p.moved > 0.03) return;
    const [x, y] = pos(p);
    u.ring.value.set(x, y, 0);
    hit = new Set();
  },
});
document.documentElement.addEventListener('pointerleave', () => { before = null; });
const bar = $('time');
bar.max = total;
bar.addEventListener('input', () => { jump(Number(bar.value)); });
bar.addEventListener('pointerdown', () => { holding = true; });
addEventListener('pointerup', () => { holding = false; });
slider('tempo', (v) => { tempo = v; });
$('again').addEventListener('click', () => { rewind = true; });
let next = 0; // 다음에 울릴 음
function jump(v) {
  head = v;
  push = 0;
  held = 0;
  rewind = false;
  next = events.findIndex((e) => e.t >= v);
  if (next < 0) next = events.length;
}

onResize(renderer, (aspect) => {
  const tall = aspect < 1.25;
  const height = tall ? Math.max(10, 9.6 / aspect) : Math.max(10, 0);
  const width = height * aspect;
  const cx = tall ? THREE.MathUtils.clamp(1.7 - (aspect - 0.5), 0.6, 1.8) : 0;
  const cy = tall ? (height - 10) * -0.12 : 0;
  camera.left = cx - width / 2;
  camera.right = cx + width / 2;
  camera.top = cy + height / 2;
  camera.bottom = cy - height / 2;
  camera.updateProjectionMatrix();
  u.squeeze.value = tall ? Math.min(1, (STAR.x - camera.left - 0.4) / 9.9) : 1;
  u.px.value = height / (innerHeight * renderer.getPixelRatio());
});

const NIGHT_SECONDS = 6.5;
startLoop(renderer, { render: () => renderer.render(scene, camera) }, (dt) => {
  u.time.value += dt;
  const old = head;
  if (rewind) {
    head = Math.max(0, head - dt * Math.max(9, head / 1.1));
    if (head <= 0) { rewind = false; jump(0); }
  } else if (!holding) {
    const auto = pointer.idle > 0.6 || Math.abs(push) < 1 ? tempo : 0;
    push *= Math.exp(-dt * 4);
    if (Math.abs(push) < 0.05) push = 0;
    head = THREE.MathUtils.clamp(head + dt * (auto + push), 0, total);
    if (head >= total && (held += dt) > 26) rewind = true;
    if (head < total) held = 0;
  }
  if (head < old) {
    while (next > 0 && events[next - 1].t > head) next--;
  } else {
    // 자동 재생 때는 0.09초 앞까지 미리 예약해 박자를 고르게 함
    const ahead = push === 0 && !holding && !rewind ? 0.09 * tempo : 0;
    while (next < events.length && events[next].t <= head + ahead) {
      const e = events[next++];
      if (sounding) box.note(e.midi, e.level, box.ctx.currentTime + Math.max(0, (e.t - head) / tempo), e.pan ?? panOf(stars[e.id].x));
      if (e.id >= 0) pluck(e.id, paths[e.id].length * 0.4, 0.028);
    }
  }
  if (!holding) bar.value = head;
  u.head.value = head;
  const k = THREE.MathUtils.clamp((head - lastNote) / NIGHT_SECONDS, 0, 1);
  u.night.value = k > 0 ? (k * k * (1.6 - 0.6 * k)) * 26 : -1;

  for (let i = 0; i < plucks.length; i++) {
    const p = plucks[i];
    p.x *= Math.exp(-dt * 2.6);
    if (p.x < 1e-4) p.x = 0;
    p.y += dt * (26 + (paths[i].midi - 60) * 0.9);
    p.w += dt * 2.2;
    rested[i] -= dt;
  }
  const ring = u.ring.value;
  if (ring.z >= 0) {
    const from = ring.z;
    ring.z += dt * 5.2;
    paths.forEach((s, id) => {
      if (hit.has(id)) return;
      for (const run of s.runs) {
        for (let i = 0; i < run.length; i += 2) {
          const d = Math.hypot(run[i][0] - ring.x, run[i][1] - ring.y);
          if (d < from - 0.1 || d > ring.z || !shown(s, run[i][2])) continue;
          hit.add(id);
          const f = Math.max(0, 1 - ring.z / 7.5);
          pluck(id, run[i][2], 0.17 * f, 0.3 * f, panOf(run[i][0]));
          return;
        }
      }
    });
    if (ring.z > 7.5) ring.z = -1;
  }
}, pointer);

window.__time = (v) => { jump(v * total); };
window.__sec = (v) => { jump(v); };
window.__carol = { melody, chords, total, lastNote, paths, plucks, createBox, get head() { return head; } };
window.__ready = true;
