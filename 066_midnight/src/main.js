// Midnight: 지난 365일이 365개의 선으로 시계를 이루다가, 0시에 첫 불꽃이 되어 날아감
import * as THREE from 'three/webgpu';
import { $, createRenderer, createPointer, onResize, slider, startLoop } from './stage.js';
import { createLines, createCover, writeText, view, COLORS } from './lines.js';
import { outline, fine, lamps, wheel, peaks, behind, behindFine, lengths, pointAt, lengthTo, GROUND } from './city.js';
import { burst, LIFE, KINDS, out, inOut, clamp, TAU } from './bursts.js';

const renderer = await createRenderer();
renderer.toneMapping = THREE.NoToneMapping;
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-9, 9, 5, -5, -10, 10);

// ---- 겹: 하늘 → 뒤편 건물 → 도시 → 강 ----
const sky = createLines(scene, 1, 26000);
const coverBack = createCover(scene, 2, behind);
const back = createLines(scene, 3, 3000);
const coverFront = createCover(scene, 4, [[...outline, [outline.at(-1)[0], GROUND - 0.01], [outline[0][0], GROUND - 0.01]]]);
const front = createLines(scene, 5, 7000);
const live = createLines(scene, 6, 2500);
const coverRiver = createCover(scene, 7, [[[-30, GROUND], [30, GROUND], [30, -30], [-30, -30]]]);
const river = createLines(scene, 8, 26000);
const LAYERS = [sky, coverBack, back, coverFront, front, live, coverRiver, river];

for (const [a, b, c, d] of behind) for (const [p, q] of [[a, b], [b, c], [c, d]]) back.line(...p, ...q, 0.8, 0.42);
for (const l of behindFine) back.line(...l, 0.5, 0.2);
back.flush();

const seeded = (i, k = 0) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v); };

// ---- 시간 ----
const nextYear = (d) => new Date(d.getFullYear() + 1, 0, 1).getTime();
let preview = null; // 미리 보기에서 자정까지 남은 초
let party = null; // 자정이 지난 뒤 흐른 초
let target = nextYear(new Date());
let year = new Date(target).getFullYear();
let born = 0; // 시계가 나타나는 정도를 재는 시간
let opened = 0; // 페이지를 연 뒤 흐른 시간
let clock = 0;
let amount = 1;
const PARTY = 36;
let shells = [];
let summit = peaks.wide;
let summitLength = lengthTo(summit);
const aspectOf = { half: 9, top: 5, tall: false };
const DIAL = { x: 0, y: 1.72, r: 2.42 };

function shell(x, y, t0, o = {}) {
  const i = shells.length + Math.floor(t0 * 17);
  const size = o.r ?? 0.95 + seeded(i, 3) ** 1.5 * 1.3;
  shells.push({ x, y, t0, r: size, n: Math.round(26 + size * 20), rot: seeded(i, 4) * TAU, kind: o.kind ?? KINDS[Math.floor(seeded(i, 5) * KINDS.length)], red: o.red ?? (seeded(i, 6) < 0.27 ? 1 : 0), quick: o.quick ?? false });
}
function plan() {
  shells = [];
  const wide = Math.min(8.2, aspectOf.half - 0.6);
  const high = aspectOf.top - 1.35;
  // 붉은 점이 꼭대기에서 솟아 첫 꽃이 됨
  shell(summit[0], Math.min(high, summit[1] + 1.5), 1.15, { r: 1.7, kind: 'umbel', red: 1 });
  let t = 2.4;
  let last = [];
  for (let i = 0; t < PARTY - LIFE - 3; i++) {
    let best = null;
    for (let j = 0; j < 16; j++) { // 방금 터진 자리에서 먼 곳을 고름
      const p = [(seeded(i * 9 + j, 1) * 2 - 1) * wide, 0.35 + seeded(i * 9 + j, 2) * (high - 0.35)];
      const d = Math.min(9, ...last.map((q) => Math.hypot(p[0] - q[0], (p[1] - q[1]) * 1.3)));
      if (!best || d > best.d) best = { p, d };
    }
    last = [...last, best.p].slice(-5);
    shell(...best.p, t, { r: i % 6 === 3 ? 2.4 : undefined, kind: KINDS[i % KINDS.length] });
    const finale = t > PARTY - LIFE - 9;
    t += ((finale ? 0.2 : 0.4) + seeded(i, 7) * (finale ? 0.18 : 0.6)) / amount;
  }
}
function midnight() { party = 0; preview = null; plan(); }

// ---- 그리기 ----
function drawDial(now, left) {
  const { x, y, r } = DIAL;
  const start = new Date(year - 1, 0, 1).getTime();
  const days = Math.round((target - start) / 864e5);
  const passed = preview !== null || party !== null ? days : Math.floor((now - start) / 864e5);
  const fly = party ?? 0;
  const show = party === null ? out(born / 2.2) : 1;
  let month = new Date(year - 1, 0, 1).getMonth();
  const firsts = new Set(Array.from({ length: 12 }, (_, m) => Math.round((new Date(year - 1, m, 1) - start) / 864e5)));
  for (let i = 0; i < days; i++) {
    const k = i / days;
    if (party === null && k > show) break;
    const a = Math.PI / 2 - k * TAU;
    const long = firsts.has(i) ? 0.3 : 0.17;
    let p = r;
    let q = r + long;
    let alpha = i <= passed ? 1 : 0.22;
    let red = i === passed ? 1 : 0; // 오늘
    if (party !== null) { // 365일이 저마다 다른 거리로 날아감
      const h = seeded(i, 8);
      const e = out((fly - h * 0.12) / 2.1);
      q = r + long + e * (0.7 + h * 3.6);
      p = r + e * (0.7 + h * 3.6) * inOut((fly - 0.5) / 2.6);
      alpha = 1 - inOut((fly - 2.2) / 1.6);
      red = i % 9 === 4 ? 1 : 0;
      if (alpha <= 0) continue;
      sky.dot(x + Math.cos(a) * q, y + Math.sin(a) * q, 0.011, alpha, red);
    }
    sky.line(x + Math.cos(a) * p, y + Math.sin(a) * p, x + Math.cos(a) * q, y + Math.sin(a) * q, firsts.has(i) ? 1.3 : 0.75, alpha, red);
  }
  if (party !== null) {
    for (let j = 0; j < 4; j++) { // 울림처럼 퍼지는 원
      const k = clamp((fly - j * 0.22) / 2.6);
      if (k > 0 && k < 1) sky.arc(x, y, r * 0.2 + out(k) * (r * 1.1 + j * 0.7), 0, TAU, 0.8, (1 - k) ** 1.4);
    }
    return;
  }
  // 초 눈금과 바늘
  const s = 1 - out((1 - clamp((born - 0.7) / 1.4)));
  const sec = 60 - (left % 60);
  for (let i = 0; i < 60; i++) {
    if (i / 60 > s) break;
    const a = Math.PI / 2 - (i / 60) * TAU;
    const long = i % 5 ? 0.07 : 0.16;
    sky.line(x + Math.cos(a) * (r - 0.14 - long), y + Math.sin(a) * (r - 0.14 - long), x + Math.cos(a) * (r - 0.14), y + Math.sin(a) * (r - 0.14), i % 5 ? 0.7 : 1.2, 0.9);
  }
  sky.arc(x, y, r - 0.07, Math.PI / 2, Math.PI / 2 - TAU * s, 0.8, 0.9);
  if (s <= 0.02) return;
  const day = 86400 - (left % 86400); // 하루 가운데 지난 초
  const hand = (turn, from, to, w, red) => { const a = Math.PI / 2 - turn * TAU; sky.line(x + Math.cos(a) * from, y + Math.sin(a) * from, x + Math.cos(a) * to * s, y + Math.sin(a) * to * s, w, 1, red); };
  const last = left < 10.5;
  const tick = Math.floor(sec) + out((sec % 1) * 4) - 1; // 초침은 또박또박
  hand(day / 43200, last ? 1.25 : 0.1, last ? 1.45 : 1.25, 2.4, 0);
  hand((day % 3600) / 3600, last ? 1.25 : 0.1, 1.86, 1.4, 0);
  hand((tick + 1) / 60, last ? 1.25 : -0.36, 2.2, 0.9, 1);
  if (!last) { sky.arc(x, y, 0.1, 0, TAU, 1.1, s); sky.dot(x, y, 0.03, s, 1); }
  else { // 마지막 열을 세는 큰 숫자. 겹줄로 그림
    const n = Math.min(10, Math.max(1, Math.ceil(left)));
    const size = n > 9 ? 1.1 : 1.5;
    const k = clamp((n - left) * 5);
    for (let j = 0; j < 4; j++) writeText(sky, String(n), x + j * 0.055 * k - 0.08, y - size * 0.48 + j * 0.045 * k, size, j ? 0.7 : 1.8, j ? 0.55 : 1, j ? 1 : 0);
    sky.arc(x, y, 1.16, Math.PI / 2, Math.PI / 2 - TAU * clamp(1 - (n - left)), 0.8, 1, 1);
  }
}

let mirrored = [];
function drawShells(t) {
  mirrored = [];
  for (const f of shells) {
    const rise = f.quick ? 0 : 0.85;
    if (t < f.t0 - rise || t > f.t0 + LIFE) continue;
    if (t < f.t0) { // 도시에서 곧게 솟는 선
      const k = 1 - (1 - (t - f.t0 + rise) / rise) ** 2.2;
      const y0 = f === shells[0] ? summit[1] : GROUND;
      const y = y0 + (f.y - y0) * k;
      sky.line(f.x, Math.max(y0, y - (0.9 * (1 - k) + 0.05)), f.x, y, 1, 1, f.red);
      sky.dot(f.x, y, 0.026, 1, f.red);
      continue;
    }
    let i = 0;
    burst(f, t - f.t0, (a, b, c, d, w, alpha) => {
      sky.line(a, b, c, d, w, alpha, f.red);
      if (i++ % 3 === 0) mirrored.push([c, d, f.red, alpha * Math.min(1, Math.hypot(c - a, d - b) * 6)]);
    }, (a, b, r, alpha) => sky.dot(a, b, r, alpha, f.red));
  }
}

const cityTotal = lengths.at(-1);
function drawCity() {
  front.clear();
  const from = lengths[Math.max(0, outline.findIndex((p) => p[0] > -aspectOf.half) - 1)];
  const to = lengths[Math.max(1, outline.findIndex((p) => p[0] > aspectOf.half) + 1)] ?? cityTotal;
  const pen = opened > 4.6 ? cityTotal : from + (to - from) * inOut(opened / 4.4);
  for (let i = 1; i < outline.length && lengths[i - 1] < pen; i++) front.line(...outline[i - 1], ...(lengths[i] <= pen ? outline[i] : pointAt(pen)), 1.7, 1, 0, 1);
  const edge = pointAt(pen)[0];
  const settle = 0.8;
  for (const [a, b, c, d, w, alpha] of fine) {
    const k = opened > 6 ? 1 : clamp((edge - Math.max(a, c)) / settle);
    if (k > 0) front.line(a, b, a + (c - a) * k, b + (d - b) * k, w, alpha);
  }
  front.flush();
  return pen;
}

function drawLive(day, left) {
  live.clear();
  const k = clamp((opened - 3.2) / 1.5);
  // 대관람차
  if (k > 0) {
    const { x, y, r } = wheel;
    live.arc(x, y, r, Math.PI / 2, Math.PI / 2 + TAU * k, 1.6);
    live.arc(x, y, r * 0.9, Math.PI / 2, Math.PI / 2 - TAU * k, 0.6);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU + clock * 0.05;
      live.line(x + Math.cos(a) * 0.08, y + Math.sin(a) * 0.08, x + Math.cos(a) * r * k, y + Math.sin(a) * r * k, 0.6, 0.85);
      live.dot(x + Math.cos(a) * (r + 0.055), y + Math.sin(a) * (r + 0.055), 0.03 * k, 1, i % 8 === 3 ? 1 : 0);
    }
    live.arc(x, y, 0.08, 0, TAU, 1, k);
  }
  // 켜졌다 꺼지는 붉은 창
  lamps.forEach(([x, y, l], i) => {
    const on = seeded(i, Math.floor(clock * 0.12 + seeded(i, 9))) < (party !== null ? 0.95 : 0.4);
    if (on && opened > 4) live.line(x, y, x, y + l, 1.9, 1, 1);
  });
  // 하루를 따라 도시를 걷는 붉은 점. 자정에 꼭대기에 닿음
  const start = lengths[Math.max(0, outline.findIndex((p) => p[0] > -aspectOf.half + 0.4) - 1)];
  let d = start + (summitLength - start) * day;
  if (preview !== null) d = summitLength - (4.6 * Math.max(0, left)) / 10;
  if (party === null && opened > 4.2) {
    const [x, y] = pointAt(d);
    const beat = 1 - (clock % 1);
    live.dot(x, y, 0.062, 1, 1);
    live.arc(x, y, 0.062 + 0.2 * (1 - beat), 0, TAU, 0.9, beat ** 2, 1);
  }
  live.flush();
}

function drawRiver(text) {
  river.clear();
  const depth = GROUND - camera.bottom;
  const show = clamp(opened / 3);
  river.line(-30, GROUND, 30, GROUND, 1.7, show);
  // 잔물결: 멀수록 촘촘한 가로줄
  const rows = 26;
  for (let j = 1; j <= rows; j++) {
    const v = (j / rows) ** 1.7;
    const y = GROUND - 0.05 - v * (depth - 0.05);
    const long = 0.2 + v * 1.5;
    const gap = long * (1.7 + v * 3);
    const drift = clock * (0.02 + v * 0.07) * (j % 2 ? 1 : -1);
    const count = Math.ceil((aspectOf.half * 2) / gap) + 2;
    const base = Math.floor((-aspectOf.half - drift) / gap);
    for (let i = base; i < base + count + 1; i++) {
      const h = seeded(i + j * 57, 11);
      if (h < 0.3) continue;
      const x = i * gap + drift + h * gap * 0.6;
      const l = long * (0.35 + seeded(i + j * 57, 12) * 0.9);
      if (text && y < TEXT_Y() + 0.75 && y > TEXT_Y() - 0.3 && Math.abs(x + l / 2) < 2.3 + l / 2) continue; // 숫자 둘레는 비움
      river.line(x, y, x + l * show, y, 0.6 + v * 0.5, 0.3 + v * 0.3);
    }
  }
  // 불꽃은 가로 토막으로 비침
  for (const [x, y, red, alpha] of mirrored) {
    const d = (y - GROUND) * 0.34;
    if (d < 0.03 || d > depth) continue;
    const yy = GROUND - Math.round(d / 0.055) * 0.055 - 0.02;
    const l = 0.05 + d * 0.09;
    if (text && yy < TEXT_Y() + 0.62 && yy > TEXT_Y() - 0.2 && Math.abs(x) < 1 + l) continue;
    const shake = Math.sin(yy * 40 + clock * 2.2) * 0.05 * d;
    river.line(x - l + shake, yy, x + l + shake, yy, 0.8, alpha * 0.75, red);
  }
  if (text) writeText(river, text, 0, TEXT_Y(), aspectOf.tall ? 0.5 : 0.42, 1.5, clamp(opened - 1), 0);
  river.flush();
}
const TEXT_Y = () => (aspectOf.tall ? GROUND - 1.9 : GROUND - 1.75);

const two = (v) => String(v).padStart(2, '0');
function draw() {
  const now = Date.now();
  const left = preview ?? Math.max(0, (target - now) / 1000);
  sky.clear();
  if (party === null || party < 4) drawDial(now, left);
  if (party !== null) drawShells(party); else mirrored = [];
  sky.flush();
  if (opened < 6.5) drawCity();
  drawLive(1 - (left % 86400) / 86400, left);
  const s = Math.ceil(left);
  const days = Math.floor(s / 86400);
  const text = party !== null ? String(year) : `${days ? `D-${days} ` : ''}${two(Math.floor(s / 3600) % 24)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
  drawRiver(text);
}

// ---- 조작 ----
const startPreview = () => {
  if (party !== null || preview !== null) return;
  preview = 10;
  target = nextYear(new Date());
};
const pointer = createPointer({
  up: (p) => {
    if (p.moved > 0.05) return;
    if (party === null) { startPreview(); return; }
    const x = camera.left + ((p.x + 1) / 2) * (camera.right - camera.left);
    const y = camera.bottom + ((p.y + 1) / 2) * (camera.top - camera.bottom);
    if (y > GROUND + 0.3) shell(x, y, party, { quick: true });
  },
});
$('preview').addEventListener('click', () => { if (party !== null) { party = null; born = 0; } preview = null; startPreview(); });
slider('amount', (v) => { amount = v; });

let mode = 'white';
$('paper').addEventListener('click', () => {
  mode = mode === 'white' ? 'black' : 'white';
  $('paper').textContent = `바탕: ${mode === 'white' ? '흰' : '검은'} 종이`;
  paint();
});
function paint() {
  view.paper.value.set(COLORS[mode][0]);
  view.ink.value.set(COLORS[mode][1]);
  scene.background = new THREE.Color(COLORS[mode][0]);
}
paint();

function toSVG() {
  const [w, h] = [camera.right - camera.left, camera.top - camera.bottom];
  const k = 90; // 1 단위 = 90픽셀
  const f = (x, y) => `${((x - camera.left) * k).toFixed(1)} ${((camera.top - y) * k).toFixed(1)}`;
  const body = LAYERS.map((l) => l.svg(f)).join('\n').replaceAll('INK', COLORS[mode][1]).replaceAll('PAPER', COLORS[mode][0]);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${(w * k).toFixed(0)}" height="${(h * k).toFixed(0)}" viewBox="0 0 ${(w * k).toFixed(0)} ${(h * k).toFixed(0)}" fill="none">\n<rect width="100%" height="100%" fill="${COLORS[mode][0]}"/>\n${body}\n</svg>\n`;
}
$('save').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([toSVG()], { type: 'image/svg+xml' }));
  a.download = 'midnight.svg';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
});

const summitNeeds = peaks.wide[0] + 1.2;
onResize(renderer, (aspect) => {
  const tall = aspect < 1.2;
  const height = Math.max(10, (tall ? 8.7 : 10) / aspect);
  const cy = tall ? (height - 10) * -0.1 : 0;
  camera.left = (-height * aspect) / 2;
  camera.right = -camera.left;
  camera.top = cy + height / 2;
  camera.bottom = cy - height / 2;
  camera.updateProjectionMatrix();
  Object.assign(aspectOf, { half: camera.right, top: camera.top, tall });
  summit = camera.right < summitNeeds ? peaks.tall : peaks.wide;
  summitLength = lengthTo(summit);
  view.px.value = height / (innerHeight * renderer.getPixelRatio());
  view.unit.value = 0.0111 * (tall ? 1.35 : 1);
});

startLoop(renderer, { render: () => renderer.render(scene, camera) }, (dt) => {
  clock += dt;
  opened += dt;
  if (party !== null) {
    party += dt;
    if (party > PARTY) { // 새 시계를 다시 그림
      party = null;
      born = 0;
      target = nextYear(new Date());
      year = new Date(target).getFullYear();
    }
  } else {
    born += dt;
    if (preview !== null) { if ((preview -= dt) <= 0) midnight(); }
    else if (Date.now() >= target) midnight();
  }
  draw();
}, pointer);

window.__left = (s) => { opened = Math.max(opened, 10); drawCity(); born = 9; party = null; preview = s; };
window.__party = (s) => { opened = Math.max(opened, 10); drawCity(); midnight(); party = s; };
window.__open = () => { opened = 10; born = 9; drawCity(); };
window.__svg = toSVG;
window.__counts = () => LAYERS.filter((l) => l.count !== undefined).map((l) => l.count);
window.__ready = true;
