import * as THREE from 'three/webgpu';
import { Fn, uniform, uv, vec2, vec3, float, texture, mix, smoothstep, normalize, dot, max, pow, length } from 'three/tsl';
import { $, createRenderer, createPost, createPointer, fullscreen, onResize, slider, startLoop } from './stage.js';
import { createReaction } from './reaction.js';

const STEPS = 9; // 한 프레임에 두 걸음씩
const HOLD = 55; // 이만큼 지나면 다음 무늬로
const KINDS = [[0.0545, 0.062], [0.029, 0.057], [0.034, 0.0636], [0.058, 0.063]]; // 먹이 공급, 사라짐

const renderer = await createRenderer({ webgpuOnly: true, antialias: false });
const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
const field = texture(new THREE.DataTexture(new Uint8Array(4), 1, 1));
const cell = uniform(new THREE.Vector2(1 / 800, 1 / 480));
const uAspect = uniform(1);

/** 도자기처럼 흰 바탕에 검은 유약이 도톰하게 올라온 모습 */
scene.add(fullscreen(Fn(() => {
  const st = uv();
  const soft = (x, y) => {
    const p = st.add(cell.mul(vec2(x, y)));
    const a = (i, j) => field.sample(p.add(cell.mul(vec2(i, j)))).g;
    return a(0.5, 0.5).add(a(-0.5, 0.5)).add(a(0.5, -0.5)).add(a(-0.5, -0.5)).mul(0.25);
  };
  const v = soft(0, 0).toVar();
  const slope = vec2(soft(1.2, 0).sub(soft(-1.2, 0)), soft(0, 1.2).sub(soft(0, -1.2)));
  const n = normalize(vec3(slope.mul(-4.2), 1)).toVar();
  const ink = smoothstep(0.155, 0.215, v);
  const light = normalize(vec3(-0.55, 0.7, 0.6));
  const p = st.sub(0.5).mul(vec2(uAspect, 1));
  const pool = smoothstep(1.25, 0.1, length(p.sub(vec2(-0.25, 0.2)))).mul(0.3).add(0.74);
  const spec = pow(max(dot(n, normalize(light.add(vec3(0, 0, 1)))), 0), 42);
  const shade = max(dot(n, light), 0).mul(0.95).add(0.36);
  // 도톰한 무늬가 흰 바탕에 드리우는 옅은 그늘
  const cast = smoothstep(0.08, 0.3, soft(-3.2, 4)).mul(0.24);
  const white = vec3(0.86, 0.853, 0.835).mul(shade).mul(float(1).sub(cast));
  const black = vec3(0.012, 0.013, 0.016).add(vec3(0.09, 0.095, 0.105).mul(max(n.y.sub(n.x), 0))).add(spec.mul(0.55));
  return mix(white, black, ink).mul(pool);
})()));
const { pipeline } = createPost(renderer, scene, camera, { strength: 0.08, radius: 0.4, threshold: 0.9, edge: 0.8, grain: 0.03 });

let sim;
let kind = 0;
let held = 0;
const at = (p) => [((p.x + 1) / 2) * sim.W, ((p.y + 1) / 2) * sim.H];
function sow() {
  sim.clear(renderer);
  held = 0;
  const { W, H } = sim;
  sim.seed(renderer, W * 0.5, H * 0.52, W * 0.5, H * 0.52, 9);
  for (let k = 0; k < 9; k++) sim.seed(renderer, W * (0.06 + Math.random() * 0.88), H * (0.08 + Math.random() * 0.84), undefined, undefined, 5 + Math.random() * 3);
}
function build(aspect) {
  sim?.dispose();
  sim = createReaction(THREE.MathUtils.clamp(aspect, 0.4, 2.4));
  [sim.u.feed.value, sim.u.kill.value] = KINDS[kind];
  field.value = sim.map;
  cell.value.set(1 / sim.W, 1 / sim.H);
  uAspect.value = aspect;
  sow();
}
let timer;
onResize(renderer, (aspect) => {
  if (!sim) build(aspect);
  clearTimeout(timer);
  if (Math.abs(sim.aspect - aspect) > 0.01) timer = setTimeout(() => build(aspect), 200);
});
$('kind').addEventListener('change', () => { kind = Number($('kind').value); held = 0; });
$('reset').addEventListener('click', sow);
let speed = 1;
slider('speed', (v) => { speed = v; });

let last = null;
const pointer = createPointer({
  down: (p) => { last = at(p); sim.seed(renderer, ...last); },
  move: (p) => {
    if (!p.down || !last) return;
    const now = at(p);
    sim.seed(renderer, ...last, ...now, 4);
    last = now;
  },
  up: () => { last = null; },
});

let owed = 0;
startLoop(renderer, pipeline, (dt) => {
  held += dt;
  if (held > HOLD && pointer.idle > 10) {
    kind = (kind + 1) % KINDS.length;
    $('kind').value = kind;
    held = 0;
  }
  // 조건을 천천히 바꾸면 이미 있는 무늬가 다음 무늬로 풀려 감
  const k = 1 - Math.exp(-dt * 0.9);
  sim.u.feed.value += (KINDS[kind][0] - sim.u.feed.value) * k;
  sim.u.kill.value += (KINDS[kind][1] - sim.u.kill.value) * k;
  owed = Math.min(owed + dt * 60 * STEPS * speed, STEPS * 2.5);
  const n = Math.floor(owed);
  owed -= n;
  sim.run(renderer, n);
  sim.bake(renderer);
}, pointer);
