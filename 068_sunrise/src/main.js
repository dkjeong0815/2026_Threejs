// 첫 해 — 겹겹의 능선 너머로 붉은 해가 떠오르고, 그 앞에 양 두 마리가 서 있습니다. 한 장의 판화처럼 화면 전체를 셰이더로 그림
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, uv, vec2, vec3, vec4, float, texture, mix, smoothstep, sin, exp, length, abs, step, max, mx_noise_float, hash, floor, fract,
} from 'three/tsl';
import { createRenderer, createPost, createPointer, fullscreen, onResize, slider, startLoop } from './stage.js';
import { createTimeline, loadFont, drawText, smooth } from './kit.js';

const renderer = await createRenderer({ antialias: false });
await loadFont();
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 10);
const u = { time: uniform(0), aspect: uniform(1), s: uniform(0), mist: uniform(0.8), look: uniform(new THREE.Vector2()), zoom: uniform(1) };

/** 옆모습 실루엣. 발이 캔버스 바닥(y = 1)에 닿음 */
function drawSheep(horn) {
  const N = 1024;
  const canvas = Object.assign(document.createElement('canvas'), { width: N, height: N });
  const g = canvas.getContext('2d');
  g.scale(N, N);
  const blob = (x, y, rx, ry = rx, a = 0) => { g.beginPath(); g.ellipse(x, y, rx, ry, a, 0, Math.PI * 2); g.fill(); };
  // 몸: 몽글몽글한 테두리
  blob(0.42, 0.56, 0.25, 0.17);
  for (let i = 0; i < 17; i++) {
    const a = (i / 17) * Math.PI * 2;
    blob(0.42 + Math.cos(a) * 0.245, 0.56 + Math.sin(a) * 0.165, 0.062 + (i % 3) * 0.006);
  }
  blob(0.135, 0.53, 0.04, 0.052, 0.4); // 꼬리
  for (const [x, w] of [[0.27, 0.034], [0.335, 0.03], [0.53, 0.03], [0.59, 0.034]]) {
    g.beginPath();
    g.moveTo(x - w, 0.66);
    g.lineTo(x + w, 0.66);
    g.lineTo(x + w * 0.62, 0.965);
    g.lineTo(x + w * 0.85, 1);
    g.lineTo(x - w * 0.8, 1);
    g.lineTo(x - w * 0.6, 0.965);
    g.fill();
  }
  // 목과 머리: 해를 올려다봄
  g.beginPath();
  g.moveTo(0.56, 0.4);
  g.quadraticCurveTo(0.65, 0.36, 0.67, 0.26);
  g.lineTo(0.79, 0.33);
  g.quadraticCurveTo(0.76, 0.5, 0.66, 0.62);
  g.fill();
  blob(0.735, 0.285, 0.078, 0.07, -0.2);
  blob(0.815, 0.295, 0.075, 0.043, 0.06);
  for (const [x, y, r] of [[0.68, 0.235, 0.042], [0.725, 0.215, 0.042], [0.655, 0.29, 0.042]]) blob(x, y, r);
  blob(0.665, 0.335, 0.06, 0.021, 0.75); // 귀
  if (horn) {
    g.globalCompositeOperation = 'destination-out'; // 뿔 둘레에 틈을 내 겹친 모양을 드러냄
    g.lineWidth = 0.045;
    const curl = () => {
      g.beginPath();
      for (let i = 0; i <= 60; i++) { const k = i / 60; const a = -1.35 - k * 5.3; const r = 0.078 * (1 - k * 0.66); g.lineTo(0.665 + Math.cos(a) * r, 0.262 + Math.sin(a) * r); }
      g.stroke();
    };
    g.lineCap = 'round';
    curl();
    g.globalCompositeOperation = 'source-over';
    g.lineWidth = 0.03;
    curl();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.NoColorSpace;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.anisotropy = 8;
  return map;
}
const ram = texture(drawSheep(true));
const lamb = texture(drawSheep(false));
const title = drawText('2027', { size: 260, pad: 0.4 });
const titleMap = texture(new THREE.CanvasTexture(title));
const TITLE = title.width / title.height;

/** 맨 앞 언덕의 높이. 양이 이 위에 섬 */
const HILL = (x) => -0.245 - x * x * 0.1 + Math.sin(x * 3.1 + 0.6) * 0.012;
const hill = (x) => float(-0.245).sub(x.mul(x).mul(0.1)).add(sin(x.mul(3.1).add(0.6)).mul(0.012));

scene.add(fullscreen(Fn(() => {
  const s = u.s;
  const p = uv().sub(0.5).mul(vec2(u.aspect, 1)).mul(u.zoom).toVar();
  const day = smoothstep(0.15, 0.95, s);
  const dawn = smoothstep(0, 0.5, s);
  // 하늘: 먹빛 → 붉은 새벽 → 아이보리
  const h = p.y.add(0.12);
  const night = mix(vec3(0.1, 0.045, 0.055), vec3(0.012, 0.014, 0.026), smoothstep(0, 0.42, h));
  const red = mix(vec3(0.72, 0.2, 0.11), vec3(0.13, 0.05, 0.075), smoothstep(-0.05, 0.5, h));
  const ivory = mix(vec3(0.9, 0.56, 0.42), vec3(0.83, 0.77, 0.68), smoothstep(0, 0.42, h));
  const sky = mix(mix(night, red, dawn), ivory, day).toVar();
  const sun = vec2(0, mix(float(-0.42), float(0.135), s));
  const d = length(p.add(u.look.mul(0.012)).sub(sun)).toVar();
  sky.addAssign(vec3(1, 0.3, 0.12).mul(exp(d.mul(-4.4))).mul(dawn).mul(day.mul(-0.65).add(0.8)));
  const cell = floor(p.mul(70));
  const star = step(0.992, hash(cell.x.add(cell.y.mul(317)).add(20000))).mul(smoothstep(0.4, 0, length(fract(p.mul(70)).sub(0.5))));
  const air = sky.toVar(); // 산에 섞이는 하늘빛에는 별과 해가 비치지 않게 함
  sky.addAssign(vec3(0.8, 0.8, 0.9).mul(star).mul(smoothstep(0.35, 0.05, s)).mul(smoothstep(0, 0.2, h)));
  // 해: 가장자리가 또렷한 붉은 원, 아래쪽은 안개에 잠김
  const disc = smoothstep(0.2015, 0.1985, d);
  const sunColor = mix(vec3(0.86, 0.075, 0.045), vec3(0.95, 0.2, 0.09), smoothstep(-0.2, 0.2, p.y.sub(sun.y)));
  sky.assign(mix(sky, sunColor.mul(mix(float(1.15), float(1), day)), disc));
  // 글자는 해 뒤가 아니라 하늘 위쪽에 옅게
  const q = p.sub(vec2(0, 0.405)).div(vec2(0.13 * TITLE, 0.13)).add(0.5);
  const inside = step(abs(q.x.sub(0.5)), 0.5).mul(step(abs(q.y.sub(0.5)), 0.5));
  sky.assign(mix(sky, vec3(0.42, 0.06, 0.05), titleMap.sample(q.clamp(0, 1)).a.mul(inside).mul(smoothstep(0.86, 1, s)).mul(0.9)));

  // 능선: 멀수록 하늘빛에 가깝고, 골마다 안개
  const col = sky.toVar();
  const layers = [[0.02, 1.7, 0.16, 0.2, 5], [-0.06, 2.3, 0.13, 0.42, 17], [-0.135, 3.1, 0.1, 0.66, 31]];
  for (const [base, freq, amp, depth, id] of layers) {
    const x = p.x.add(u.look.x.mul(depth * 0.05)).add(id);
    const y = float(base).add(mx_noise_float(vec2(x.mul(freq), id)).mul(amp)).add(mx_noise_float(vec2(x.mul(freq * 3.3), id + 3)).mul(amp * 0.27)).add(u.look.y.mul(depth * 0.012));
    const edge = smoothstep(0.0025, -0.0005, p.y.sub(y));
    const tint = mix(mix(vec3(0.025, 0.018, 0.026), vec3(0.2, 0.05, 0.045), dawn), vec3(0.42, 0.13, 0.1), day);
    const rock = mix(air.mul(0.82), tint, depth * 0.9);
    const drift = mx_noise_float(vec2(p.x.mul(1.8).sub(u.time.mul(0.018 + depth * 0.02)), id * 2 + 1)).mul(0.05);
    const fog = smoothstep(-0.01, -0.17, p.y.sub(y).add(drift)).mul(u.mist);
    const haze = mix(mix(vec3(0.05, 0.035, 0.045), vec3(0.55, 0.19, 0.13), dawn), vec3(0.88, 0.68, 0.56), day);
    col.assign(mix(col, mix(rock, haze, fog.mul(0.78).clamp(0, 1)), edge));
  }
  // 맨 앞 언덕과 양
  const f = p.add(vec2(u.look.x.mul(0.05), 0)).toVar();
  const ground = smoothstep(0.002, -0.001, f.y.sub(hill(f.x)));
  const inkColor = mix(vec3(0.008, 0.006, 0.009), vec3(0.1, 0.022, 0.024), day);
  const breath = sin(u.time.mul(1.6)).mul(0.006).add(1);
  const beast = (map, x, size, flip, phase) => {
    const foot = HILL(x) - 0.004;
    const c = f.sub(vec2(x, foot)).div(size);
    const st = vec2(c.x.mul(flip).add(0.45), c.y.div(phase));
    const inBox = step(abs(st.x.sub(0.5)), 0.5).mul(step(abs(st.y.sub(0.5)), 0.5));
    return map.sample(st.clamp(0, 1)).a.mul(inBox);
  };
  const figures = max(beast(ram, -0.05, 0.36, 1, breath), beast(lamb, 0.215, 0.17, -1, sin(u.time.mul(2.1)).mul(0.008).add(1)));
  col.assign(mix(col, inkColor, max(ground, figures)));
  // 언덕의 풀 끝에 닿는 빛
  const rim = exp(abs(f.y.sub(hill(f.x))).mul(-190)).mul(exp(abs(f.x).mul(-3.4))).mul(figures.oneMinus());
  col.addAssign(vec3(1, 0.3, 0.14).mul(rim).mul(smoothstep(0.25, 0.6, s)).mul(0.32));
  return vec4(col, 1);
})()));
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.12, radius: 0.8, threshold: 0.8, edge: 0.78, grain: 0.05 });
onResize(renderer, (aspect) => {
  u.aspect.value = aspect;
  u.zoom.value = Math.max(1, 0.82 / aspect); // 세로 화면에서도 해와 양이 다 보이도록
});
let time;
const pointer = createPointer({ wheel: (dy) => time.scroll(dy) });
time = createTimeline({ max: 1, seconds: 26, rest: 14, pointer, wheel: 0.0009 });
slider('mist', (v) => { u.mist.value = v; });
startLoop(renderer, pipeline, (dt) => {
  u.time.value += dt;
  u.s.value = smooth(time.step(dt), -0.05, 1.05);
  const k = 1 - Math.exp(-dt * 2);
  u.look.value.x += ((pointer.inside ? pointer.x : Math.sin(u.time.value * 0.1) * 0.5) - u.look.value.x) * k;
  u.look.value.y += ((pointer.inside ? pointer.y : 0) - u.look.value.y) * k;
}, pointer);
window.__time = time.set;
