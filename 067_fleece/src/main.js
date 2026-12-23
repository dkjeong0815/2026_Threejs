// Fleece: 붉은 색연필의 곱슬선 하나가 감겨 양이 됨. 종이의 오톨도톨한 결에 색이 걸리는 만큼만 칠해짐
import * as THREE from 'three/webgpu';
import { Fn, attribute, uniform, texture, uv, varying, positionLocal, positionGeometry, positionWorld, float, vec2, vec3, vec4, mix, smoothstep, step, abs, exp, sin, cos, floor, fract, mx_noise_float } from 'three/tsl';
import { $, createRenderer, createPointer, onResize, slider, startLoop } from './stage.js';
import { createTimeline, mulberry } from './time.js';
import { createPaper } from './paper.js';
import { createSheep, EAR_ROOT, EYE_AT, WOOL, EYE, EAR } from './sheep.js';

const renderer = await createRenderer({ antialias: true });
renderer.toneMapping = THREE.NoToneMapping;
const paperMap = createPaper();
const u = { time: uniform(0), draw: uniform(0), press: uniform(1), boil: uniform(0), blink: uniform(0), ear: uniform(0), breath: uniform(0), view: uniform(new THREE.Vector4(0, 0, 17.8, 10)) };
const tooth = (p) => texture(paperMap, p.mul(0.145));

// ---- 털을 쓸고 간 자리: 성긴 격자의 밀림 ----
const [GW, GH] = [56, 36];
const AREA = { x: -5, y: -2.6, w: 9.8, h: 6.3 };
const field = { dx: new Float32Array(GW * GH), dy: new Float32Array(GW * GH), vx: new Float32Array(GW * GH), vy: new Float32Array(GW * GH) };
const fieldData = new Uint16Array(GW * GH * 4);
const fieldMap = new THREE.DataTexture(fieldData, GW, GH, THREE.RGBAFormat, THREE.HalfFloatType);
fieldMap.minFilter = fieldMap.magFilter = THREE.LinearFilter;
fieldMap.needsUpdate = true;

const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-8.9, 8.9, 5, -5, -1, 1);
{
  const m = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
  m.vertexNode = vec4(positionLocal.xy, 0, 1);
  m.colorNode = Fn(() => {
    const p = uv().sub(0.5).mul(u.view.zw).add(u.view.xy);
    const g = tooth(p);
    return vec3(0.935, 0.895, 0.82).mul(g.a.sub(0.5).mul(0.075).add(1)).mul(g.g.sub(0.5).mul(0.02).add(1));
  })();
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  scene.add(mesh);
}

const pencil = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
pencil.blending = THREE.MultiplyBlending;
pencil.premultipliedAlpha = true;
{
  const A = attribute('a', 'vec4');
  const B = attribute('b', 'vec4');
  const is = (k) => step(k - 0.5, B.x).mul(step(B.x, k + 0.5));
  pencil.positionNode = Fn(() => {
    const p = positionGeometry.xy.toVar();
    // 털
    const root = attribute('c', 'vec2');
    const at = root.sub(vec2(AREA.x, AREA.y)).div(vec2(AREA.w, AREA.h));
    const push = texture(fieldMap, at).level(0).xy;
    const hold = sin(root.x.mul(19).add(root.y.mul(31))).mul(0.22).add(0.9).mul(B.y).mul(is(WOOL));
    const roll = push.x.mul(-1.5).mul(is(WOOL)); // 밀리는 쪽으로 구름
    const o = p.sub(root);
    p.assign(root.add(vec2(o.x.mul(cos(roll)).sub(o.y.mul(sin(roll))), o.x.mul(sin(roll)).add(o.y.mul(cos(roll))))));
    p.addAssign(push.mul(hold));
    p.addAssign(p.sub(vec2(0.3, 0.3)).mul(u.breath).mul(is(WOOL)));
    // 깜박이는 눈, 쫑긋하는 귀
    p.y.assign(mix(p.y, mix(p.y, float(EYE_AT[1] - 0.05), u.blink), is(EYE)));
    const e = p.sub(vec2(...EAR_ROOT));
    const turn = u.ear.mul(is(EAR));
    p.addAssign(vec2(e.x.mul(cos(turn)).sub(e.y.mul(sin(turn))), e.x.mul(sin(turn)).add(e.y.mul(cos(turn)))).sub(e));
    // 다시 그은 듯 아주 조금씩 흔들리는 선
    const q = p.mul(1.7).add(u.boil.mul(7.3));
    p.addAssign(vec2(mx_noise_float(q), mx_noise_float(q.add(31))).mul(0.014));
    return vec3(p, 0);
  })();
  const a = varying(A, 'vPa');
  const b = varying(B, 'vPb');
  pencil.colorNode = Fn(() => {
    a.z.greaterThan(u.draw).discard();
    const p = positionWorld.xy;
    const g = tooth(p.add(u.boil.mul(0.37)));
    const rough = g.r.mul(0.62).add(g.b.mul(0.2)).add(mx_noise_float(p.mul(26)).mul(0.12)).add(0.12);
    const lead = mx_noise_float(vec2(a.x.mul(1.3), b.w)).mul(0.16).add(1); // 손의 힘
    const load = a.w.mul(u.press).mul(lead);
    const side = abs(a.y);
    const body = smoothstep(1.0, 0.45, side);
    const catchs = smoothstep(float(0.98).sub(load.mul(0.8)), float(1.28).sub(load.mul(0.62)), rough.add(body.mul(0.32)));
    const k = catchs.mul(body).mul(load.mul(0.62).add(0.32)).mul(smoothstep(0.03, 0.12, load)).clamp(0, 0.97);
    const red = mix(vec3(0.76, 0.055, 0.035), vec3(0.3, 0.012, 0.022), b.z);
    return vec4(mix(vec3(1), red, k), 1);
  })();
}
let mesh = new THREE.Mesh(createSheep(2027), pencil);
mesh.frustumCulled = false;
scene.add(mesh);

// ---- 조작 ----
let time = null;
let puff = 0;
const pointer = createPointer({
  move: (p, m) => comb(p.x * camera.right + u.view.value.x, p.y * camera.top + u.view.value.y, m.dx * camera.right, m.dy * camera.top),
  up: (p) => { if (p.moved < 0.03) fluff(p.x * camera.right + u.view.value.x, p.y * camera.top + u.view.value.y); },
  wheel: (dy) => time.scroll(dy),
});
const each = (x, y, r, fn) => {
  const [cx, cy] = [((x - AREA.x) / AREA.w) * GW - 0.5, ((y - AREA.y) / AREA.h) * GH - 0.5];
  const [rx, ry] = [(r / AREA.w) * GW, (r / AREA.h) * GH];
  for (let j = Math.max(0, Math.floor(cy - ry)); j <= Math.min(GH - 1, cy + ry); j++) for (let i = Math.max(0, Math.floor(cx - rx)); i <= Math.min(GW - 1, cx + rx); i++) {
    const d = Math.hypot((i - cx) / rx, (j - cy) / ry);
    if (d < 1) fn(j * GW + i, (1 - d * d) ** 2, (i - cx) / rx, (j - cy) / ry);
  }
};
function comb(x, y, dx, dy) {
  const l = Math.hypot(dx, dy);
  const k = l > 0.5 ? 0.5 / l : 1;
  each(x, y, 1.0, (i, w) => { field.vx[i] += dx * k * w * 5.2; field.vy[i] += dy * k * w * 5.2; });
}
function fluff(x, y) {
  each(x, y, 2.6, (i, w, ex, ey) => { field.vx[i] += ex * w * 5; field.vy[i] += ey * w * 5; });
  puff = 1;
  wink = 0;
  flick = 0;
}
time = createTimeline({ max: 1, seconds: 26, rest: 40, pointer, wheel: 0.00025 });
slider('press', (v) => { u.press.value = v; });
let seed = 2027;
$('again').addEventListener('click', () => { mesh.geometry.dispose(); mesh.geometry = createSheep(++seed); time.set(0); });
onResize(renderer, (aspect) => {
  const h = Math.max(10, 10.6 / aspect);
  camera.top = h / 2;
  camera.bottom = -h / 2;
  camera.right = (h * aspect) / 2;
  camera.left = -camera.right;
  camera.position.set(-0.35, aspect < 1 ? -0.3 : -0.35, 0);
  camera.updateProjectionMatrix();
  u.view.value.set(camera.position.x, camera.position.y, h * aspect, h);
});
const rnd = mulberry(4);
let wink = 3;
let flick = 5;
const half = THREE.DataUtils.toHalfFloat;
function update(dt) {
  u.time.value += dt;
  const t = u.time.value;
  u.draw.value = time.step(dt) * 1.002;
  u.boil.value = Math.floor(t * 5) % 4;
  puff *= Math.exp(-dt * 1.6);
  u.breath.value = 0.006 * Math.sin(t * 1.5) + puff * 0.05;
  wink -= dt;
  if (wink < -0.26) wink = 2.4 + rnd() * 4;
  u.blink.value = wink < 0 ? Math.sin(Math.min(1, -wink / 0.24) * Math.PI) : 0;
  flick -= dt;
  if (flick < -0.7) flick = 4 + rnd() * 6;
  u.ear.value = 0.03 * Math.sin(t * 0.9) + (flick < 0 ? Math.sin((-flick / 0.7) * Math.PI * 4) * 0.22 * (1 + flick / 0.7) : 0);
  // 쓸린 털은 천천히 되돌아옴
  const { dx, dy, vx, vy } = field;
  const c = Math.exp(-dt * 5.5);
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
    const k = j * GW + i;
    const [l, r, d, v] = [i ? k - 1 : k, i < GW - 1 ? k + 1 : k, j ? k - GW : k, j < GH - 1 ? k + GW : k];
    vx[k] = (vx[k] + (-dx[k] * 5.5 + (dx[l] + dx[r] + dx[d] + dx[v] - 4 * dx[k]) * 9) * dt) * c;
    vy[k] = (vy[k] + (-dy[k] * 5.5 + (dy[l] + dy[r] + dy[d] + dy[v] - 4 * dy[k]) * 9) * dt) * c;
  }
  for (let k = 0; k < GW * GH; k++) {
    dx[k] = Math.max(-0.8, Math.min(0.8, dx[k] + vx[k] * dt));
    dy[k] = Math.max(-0.8, Math.min(0.8, dy[k] + vy[k] * dt));
    fieldData[k * 4] = half(dx[k]);
    fieldData[k * 4 + 1] = half(dy[k]);
  }
  fieldMap.needsUpdate = true;
  $('caption').classList.toggle('on', time.value > 0.985);
}
startLoop(renderer, { render: () => renderer.render(scene, camera) }, update, pointer);

window.__time = (v) => { time.set(v); return mesh.geometry.attributes.position.count; };
window.__comb = (x0, y0, x1, y1) => { for (let i = 0; i < 12; i++) { comb(x0 + ((x1 - x0) * i) / 12, y0 + ((y1 - y0) * i) / 12, (x1 - x0) / 12, (y1 - y0) / 12); } };
window.__state = () => [time.value.toFixed(3), Math.max(...field.dx).toFixed(3), puff.toFixed(2)].join();
window.__ready = true;
