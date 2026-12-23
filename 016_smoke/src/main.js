import * as THREE from 'three/webgpu';
import { Fn, uv, vec2, vec3, float, texture, mix, smoothstep, exp, length, abs, uniform, mx_noise_float } from 'three/tsl';
import { createRenderer, createPost, createPointer, fullscreen, onResize, slider, startLoop } from './stage.js';
import { createSmoke } from './fluid.js';

const TIP = { x: 0.5, y: 0.17 }; // 향 끝의 자리(화면 비율)

const renderer = await createRenderer({ webgpuOnly: true });
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
const smokeMap = texture(new THREE.DataTexture(new Uint8Array(4), 1, 1));
const uAspect = uniform(1);
const uTime = uniform(0);

scene.add(fullscreen(Fn(() => {
  const st = uv();
  const p = vec2(st.x.sub(TIP.x).mul(uAspect), st.y.sub(TIP.y)); // 향 끝이 원점, 세로 길이가 1
  const px = vec2(float(1).div(uAspect), 1).mul(1 / 832);
  const at = (x, y) => smokeMap.sample(st.add(px.mul(vec2(x, y)))).r;
  const d = at(0, 0).toVar();
  // 농도의 기울기로 얇은 막의 앞뒤를 나눠 비단처럼 접힌 결을 살림
  const g = vec2(at(1.5, 0).sub(at(-1.5, 0)), at(0, 1.5).sub(at(0, -1.5)));
  const side = g.x.mul(-0.8).add(g.y.mul(0.45)).mul(5).clamp(-0.5, 0.9);
  const fade = smoothstep(1.02, 0.7, st.y);
  const body = float(1).sub(exp(d.mul(-2.4))).mul(fade);
  const back = exp(length(p.sub(vec2(0.0, 0.36)).mul(vec2(0.8, 0.72))).mul(-3.1)); // 뒤에서 은은히 비추는 빛
  const smoke = mix(vec3(0.55, 0.6, 0.68), vec3(0.98, 0.97, 0.95), smoothstep(0.05, 0.8, d))
    .mul(body).mul(side.add(0.75)).mul(back.mul(0.8).add(0.6));
  const col = vec3(0.0035, 0.004, 0.005).add(vec3(0.02, 0.023, 0.028).mul(back)).toVar();
  col.addAssign(smoke);

  // 향: 가는 막대와 재가 된 끝, 숨 쉬듯 밝아지는 불씨
  const lean = p.x.sub(p.y.mul(0.045));
  const stick = smoothstep(0.0031, 0.0021, abs(lean)).mul(smoothstep(0.0, -0.002, p.y));
  const round = float(1).sub(lean.div(0.0031).pow(2)).clamp(0, 1);
  const ash = smoothstep(-0.034, -0.012, p.y);
  const stickCol = mix(vec3(0.05, 0.04, 0.034), vec3(0.2, 0.2, 0.2).mul(mx_noise_float(p.mul(900)).mul(0.4).add(0.9)), ash).mul(round.mul(0.8).add(0.2));
  col.assign(mix(col, stickCol, stick));
  const breath = mx_noise_float(vec2(uTime.mul(0.9), 2)).mul(0.5).add(1);
  const e = length(p.add(vec2(0, 0.005)).mul(vec2(1.25, 0.8)));
  col.addAssign(vec3(1, 0.3, 0.07).mul(exp(e.mul(e).mul(-110000)).mul(5)).mul(breath));
  col.addAssign(vec3(1, 0.36, 0.12).mul(exp(e.mul(-46)).mul(0.13)).mul(breath));
  return col;
})()));
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.22, radius: 0.6, threshold: 0.85, edge: 0.5, grain: 0.07 });

let smoke;
let amount = 1;
let wind = 0;
function build(aspect) {
  smoke?.dispose();
  smoke = createSmoke(THREE.MathUtils.clamp(aspect, 0.4, 2.6), TIP);
  smoke.u.amount.value = amount;
  smoke.u.wind.value = wind;
  smokeMap.value = smoke.map;
  uAspect.value = smoke.aspect;
}
let timer;
onResize(renderer, (aspect) => {
  if (!smoke) build(aspect);
  clearTimeout(timer);
  if (Math.abs(smoke.aspect - aspect) > 0.01) timer = setTimeout(() => build(aspect), 200);
});
slider('amount', (v) => { amount = v; smoke.u.amount.value = v; });
slider('wind', (v) => { wind = v; smoke.u.wind.value = v; });

const at = (p) => [(p.x + 1) / 2 * smoke.W, (p.y + 1) / 2 * smoke.H];
const pointer = createPointer({
  // 누르지 않고 지나가면 살며시, 끌면 확실하게 가름
  move: (p, { dx, dy }) => {
    const k = p.down ? 26 : 9;
    const f = new THREE.Vector2(dx * smoke.W * 0.5 * k, dy * smoke.H * 0.5 * k).clampLength(0, p.down ? 170 : 60);
    smoke.stir(...at(p), f.x, f.y, p.down ? 10 : 7);
  },
  up: (p) => { if (p.moved < 0.02) smoke.puff(...at(p)); },
});

startLoop(renderer, pipeline, (dt) => {
  uTime.value += dt;
  smoke.step(renderer, Math.min(dt, 1 / 40));
}, pointer);

/** 디버그: 가장 빠른 공기와 가장 짙은 연기 */
window.__stats = async () => {
  const read = async (b) => new Float32Array(await renderer.getArrayBufferAsync(b.value));
  const top = (a) => a.reduce((m, v) => (Number.isFinite(v) ? Math.max(m, Math.abs(v)) : Infinity), 0);
  return { speed: +top(await read(smoke.buffers.velA)).toFixed(1), smoke: +top(await read(smoke.buffers.dyeA)).toFixed(2) };
};
