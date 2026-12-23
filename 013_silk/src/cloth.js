// 비단 — 격자 점을 GPU에서 위치 기반 동역학(PBD)으로 움직입니다.
//   예측(중력 · 바람) → 이웃과의 거리를 원래 길이로 되돌리기를 여러 번 반복 → 속도 갱신
// 각 점이 자기 몫만 고치도록(Jacobi) 두 버퍼를 번갈아 읽고 씁니다. 이웃 12개: 가로세로, 대각선, 두 칸 건너(접힘 방지)
import * as THREE from 'three/webgpu';
import {
  Fn, If, uniform, float, int, vec2, vec3, vec4, instancedArray, instanceIndex, vertexIndex, length, normalize, cross, dot, max, min, mix, select,
  smoothstep, varying, transformNormalToView, positionView, abs, pow, mx_noise_float, mx_noise_vec3, exp, uv,
} from 'three/tsl';

export const COLS = 132;
export const ROWS = 88;
const WIDTH = 6.4; // 천을 폈을 때 크기
const HEIGHT = 4.2;
const N = COLS * ROWS;
const ITERATIONS = 22; // 짝수
const SUBSTEPS = 2;
const TOP = 1.95;
const GATHER = 0.8; // 윗변을 이 비율로 모아 걸어 주름이 잡히게 함

export function createCloth() {
  const start = new Float32Array(N * 4);
  for (let j = 0; j < ROWS; j++) {
    for (let i = 0; i < COLS; i++) {
      const s = i / (COLS - 1);
      const t = j / (ROWS - 1);
      const fold = Math.sin(s * Math.PI * 13) * 0.13 + Math.sin(s * Math.PI * 5 + 1) * 0.08;
      start.set([(s - 0.5) * WIDTH * GATHER, TOP - t * HEIGHT + Math.sin(s * Math.PI) * -0.12, fold * (1 - t * 0.4), 0], (j * COLS + i) * 4);
    }
  }
  const home = instancedArray(start.slice(), 'vec4');
  const pos = instancedArray(start.slice(), 'vec4'); // 현재 위치 (w: 잡힌 정도)
  const a = instancedArray(start.slice(), 'vec4'); // 풀이용 버퍼 둘
  const b = instancedArray(start.slice(), 'vec4');
  const vel = instancedArray(N, 'vec4');
  const held = instancedArray(N, 'vec4'); // 잡은 순간의 위치

  const u = {
    dt: uniform(1 / 120),
    time: uniform(0),
    wind: uniform(1),
    weight: uniform(1),
    gust: uniform(new THREE.Vector3()), // 마우스가 일으키는 바람
    gustAt: uniform(new THREE.Vector3(0, 0, 0)),
    rayFrom: uniform(new THREE.Vector3()),
    rayDir: uniform(new THREE.Vector3(0, 0, -1)),
    grab: uniform(0),
    grabMove: uniform(new THREE.Vector3()),
  };

  const cell = () => {
    const i = int(instanceIndex);
    return { i, x: i.mod(COLS), y: i.div(COLS) };
  };
  const index = (x, y) => y.clamp(0, ROWS - 1).mul(COLS).add(x.clamp(0, COLS - 1));

  const predict = Fn(() => {
    const { i, x, y } = cell();
    const p = pos.element(i);
    const v = vel.element(i).xyz.toVar();
    // 바람은 천이 바라보는 면을 밀 때만 힘을 받음
    const ex = pos.element(index(x.add(1), y)).xyz.sub(pos.element(index(x.sub(1), y)).xyz);
    const ey = pos.element(index(x, y.add(1))).xyz.sub(pos.element(index(x, y.sub(1))).xyz);
    const n = normalize(cross(ex, ey).add(vec3(0, 0, 1e-6)));
    const t = u.time;
    const q = p.xyz.mul(vec3(0.42, 0.34, 0.4)).sub(vec3(t.mul(0.33), t.mul(-0.08), t.mul(0.12)));
    const flow = mx_noise_vec3(q).mul(vec3(2.6, 1.2, 5.2)).add(vec3(0.9, 0.35, mx_noise_float(vec3(t.mul(0.16), 3, 7)).mul(4.5)));
    const d = p.xyz.sub(u.gustAt);
    const air = flow.mul(u.wind).add(u.gust.mul(exp(dot(d, d).mul(-0.9)))).sub(v);
    const force = n.mul(dot(air, n)).mul(1.9).div(u.weight).add(air.mul(0.12));
    v.addAssign(force.add(vec3(0, -3.4, 0)).mul(u.dt));
    v.mulAssign(exp(u.dt.mul(-0.55)));
    const next = p.xyz.add(v.mul(u.dt)).toVar();
    next.assign(mix(next, held.element(i).xyz.add(u.grabMove), p.w.mul(u.grab)));
    a.element(i).assign(vec4(select(y.equal(0), home.element(i).xyz, next), p.w));
  })().compute(N);

  const dx = WIDTH / (COLS - 1);
  const dy = HEIGHT / (ROWS - 1);
  const links = [
    [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
    [1, 1, 0.55], [-1, 1, 0.55], [1, -1, 0.55], [-1, -1, 0.55],
    [2, 0, 0.16], [-2, 0, 0.16], [0, 2, 0.16], [0, -2, 0.16],
  ];
  const relax = (src, dst) => Fn(() => {
    const { i, x, y } = cell();
    const me = src.element(i).toVar();
    const sum = vec3(0).toVar();
    const count = float(0).toVar();
    for (const [ox, oy, k] of links) {
      const nx = x.add(ox);
      const ny = y.add(oy);
      const inside = nx.greaterThanEqual(0).and(nx.lessThan(COLS)).and(ny.greaterThanEqual(0)).and(ny.lessThan(ROWS));
      const other = src.element(index(nx, ny)).xyz;
      const delta = other.sub(me.xyz);
      const len = max(length(delta), 1e-5);
      const rest = Math.hypot(ox * dx, oy * dy);
      const w = select(inside, float(k), float(0));
      const share = select(ny.equal(0), float(1), float(0.5)); // 걸려 있는 윗변은 움직이지 않으므로 전부 내 몫
      sum.addAssign(delta.mul(len.sub(rest).div(len)).mul(w).mul(share));
      count.addAssign(w);
    }
    const stiff = me.w.mul(u.grab).mul(0.85).oneMinus(); // 잡힌 점은 덜 끌려감
    const moved = me.xyz.add(sum.div(count).mul(1.75).mul(stiff));
    dst.element(i).assign(vec4(select(y.equal(0), me.xyz, moved), me.w));
  })().compute(N);
  const relaxAB = relax(a, b);
  const relaxBA = relax(b, a);

  const finish = Fn(() => {
    const i = int(instanceIndex);
    const p = pos.element(i);
    const next = a.element(i);
    const v = next.xyz.sub(p.xyz).div(u.dt).toVar();
    v.mulAssign(min(float(1), float(14).div(max(length(v), 1e-4)))); // 속도 상한
    vel.element(i).assign(vec4(v, 0));
    p.assign(next);
  })().compute(N);

  // 잡기: 시선에서 가까운 점일수록 세게 잡힘
  const pick = Fn(() => {
    const i = int(instanceIndex);
    const p = pos.element(i);
    const d = p.xyz.sub(u.rayFrom);
    const off = length(d.sub(u.rayDir.mul(dot(d, u.rayDir))));
    p.w.assign(smoothstep(0.55, 0.08, off));
    held.element(i).assign(vec4(p.xyz, 0));
  })().compute(N);

  // ---- 그리기 ----
  const geometry = new THREE.PlaneGeometry(1, 1, COLS - 1, ROWS - 1); // 정점 순서가 격자와 같음
  const vi = int(vertexIndex);
  const gx = vi.mod(COLS);
  const gy = vi.div(COLS);
  const P = (x, y) => pos.element(index(x, y)).xyz;
  const normal = normalize(cross(P(gx, gy.add(1)).sub(P(gx, gy.sub(1))), P(gx.add(1), gy).sub(P(gx.sub(1), gy))));
  const material = new THREE.MeshPhysicalNodeMaterial({ color: '#d9d7d2', roughness: 0.42, metalness: 0, sheen: 1, sheenRoughness: 0.35, sheenColor: new THREE.Color('#ffffff'), side: THREE.DoubleSide });
  material.positionNode = P(gx, gy);
  const nv = varying(transformNormalToView(normal));
  const facing = Fn(() => {
    const n = normalize(nv).toVar();
    If(dot(n, positionView).greaterThan(0), () => { n.assign(n.negate()); });
    return n;
  })();
  material.normalNode = facing;
  // 얇은 천: 빛이 비스듬히 스치는 가장자리에 은은한 윤기, 촘촘한 실결
  material.emissiveNode = vec3(0.9, 0.93, 1).mul(pow(abs(dot(facing, normalize(positionView))).oneMinus(), 3)).mul(0.07);
  material.roughnessNode = mx_noise_float(vec2(uv().x.mul(700), uv().y.mul(26))).mul(0.05).add(0.4);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;

  return {
    mesh, u, buffer: pos,
    pick: (renderer) => renderer.compute(pick),
    step(renderer, dt) {
      u.dt.value = Math.max(dt, 1 / 240) / SUBSTEPS;
      for (let s = 0; s < SUBSTEPS; s++) {
        u.time.value += u.dt.value;
        renderer.compute(predict);
        for (let k = 0; k < ITERATIONS; k += 2) {
          renderer.compute(relaxAB);
          renderer.compute(relaxBA);
        }
        renderer.compute(finish);
      }
    },
  };
}
