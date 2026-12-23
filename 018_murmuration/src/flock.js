// 새 떼 — 모든 새를 3차원 칸에 나눠 담아(GPU 원자 덧셈) 칸마다 평균 방향 · 중심 · 마릿수를 구하고,
// 새는 자기 칸과 이웃 칸의 평균만 읽습니다. 새끼리 하나씩 비교하지 않아 수만 마리도 가볍습니다.
import * as THREE from 'three/webgpu';
import {
  Fn, If, uniform, float, int, ivec3, vec3, vec4, instancedArray, instanceIndex, hash, atomicAdd, atomicStore, atomicLoad, length, normalize, cross,
  dot, max, mix, smoothstep, exp, sin, attribute, varying, mx_noise_vec3, positionView, select, clamp,
} from 'three/tsl';

export const MAX_BIRDS = 40000;
const G = [44, 24, 36]; // 칸 수
const CELL = 0.8;
const CELLS = G[0] * G[1] * G[2];
const FIX = 256; // 원자 덧셈은 정수만 되므로 고정소수점으로

export function createFlock(skyColor) {
  const u = {
    dt: uniform(0),
    time: uniform(0),
    count: uniform(20000),
    cohesion: uniform(1),
    anchor: uniform(new THREE.Vector3()), // 떼가 맴도는 중심
    hawkFrom: uniform(new THREE.Vector3()),
    hawkDir: uniform(new THREE.Vector3(0, 0, -1)),
    hawk: uniform(0),
  };
  const pos = instancedArray(MAX_BIRDS, 'vec4');
  const vel = instancedArray(MAX_BIRDS, 'vec4');
  const bins = instancedArray(CELLS * 7, 'int').toAtomic(); // 마릿수, 속도 합 xyz, 칸 안 위치 합 xyz
  const flow = instancedArray(CELLS, 'vec4'); // 평균 속도, 마릿수
  const center = instancedArray(CELLS, 'vec4'); // 평균 위치

  const half = vec3(G[0] / 2, G[1] / 2, G[2] / 2);
  const toCell = (p) => ivec3(clamp(p.div(CELL).add(half), vec3(0), vec3(G[0] - 1, G[1] - 1, G[2] - 1)));
  const flat = (c) => c.z.mul(G[1]).add(c.y).mul(G[0]).add(c.x);
  const inside = (c) => ivec3(c.x.clamp(0, G[0] - 1), c.y.clamp(0, G[1] - 1), c.z.clamp(0, G[2] - 1));

  const init = Fn(() => {
    const i = instanceIndex;
    const r = vec3(hash(i), hash(i.add(100003)), hash(i.add(200003))).sub(0.5);
    pos.element(i).assign(vec4(r.mul(vec3(10, 4, 6)), hash(i.add(300007))));
    vel.element(i).assign(vec4(normalize(vec3(1, 0.1, 0.3).add(r.mul(0.6))).mul(5), 0));
  })().compute(MAX_BIRDS);

  const clear = Fn(() => { atomicStore(bins.element(instanceIndex), int(0)); })().compute(CELLS * 7);

  const splat = Fn(() => {
    If(float(instanceIndex).lessThan(u.count), () => {
      const p = pos.element(instanceIndex).xyz;
      const v = vel.element(instanceIndex).xyz;
      const c = toCell(p);
      const at = flat(c).mul(7);
      const local = p.div(CELL).add(half).sub(vec3(c));
      atomicAdd(bins.element(at), int(1));
      [v.x, v.y, v.z, local.x, local.y, local.z].forEach((value, k) => atomicAdd(bins.element(at.add(k + 1)), int(value.mul(FIX))));
    });
  })().compute(MAX_BIRDS);

  const resolve = Fn(() => {
    const i = int(instanceIndex);
    const read = (k) => float(atomicLoad(bins.element(i.mul(7).add(k))));
    const n = read(0).toVar();
    const inv = float(1 / FIX).div(max(n, 1));
    const c = vec3(float(i.mod(G[0])), float(i.div(G[0]).mod(G[1])), float(i.div(G[0] * G[1])));
    flow.element(i).assign(vec4(vec3(read(1), read(2), read(3)).mul(inv), n));
    center.element(i).assign(vec4(c.add(vec3(read(4), read(5), read(6)).mul(inv)).sub(half).mul(CELL), n));
  })().compute(CELLS);

  const update = Fn(() => {
    const p = pos.element(instanceIndex).xyz.toVar();
    const v = vel.element(instanceIndex).xyz.toVar();
    const seed = pos.element(instanceIndex).w;
    const c = toCell(p).toVar();

    // 자기 칸과 여섯 이웃의 마릿수로 가중 평균
    const heading = vec3(0).toVar();
    const middle = vec3(0).toVar();
    const total = float(0).toVar();
    const push = vec3(0).toVar(); // 붐비는 쪽의 반대
    for (const [x, y, z] of [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const at = flat(inside(c.add(ivec3(x, y, z))));
      const f = flow.element(at);
      heading.addAssign(f.xyz.mul(f.w));
      middle.addAssign(center.element(at).xyz.mul(f.w));
      total.addAssign(f.w);
      push.subAssign(vec3(x, y, z).mul(f.w));
    }
    const n = max(total, 1);
    const crowd = u.count.mul(0.0042).div(u.cohesion.mul(0.6).add(0.4)); // 편안한 밀도
    const acc = heading.div(n).sub(v).mul(3.2).toVar();
    acc.addAssign(middle.div(n).sub(p).mul(0.8).mul(u.cohesion));
    acc.addAssign(push.div(crowd).mul(2.4).mul(smoothstep(0.2, 1.6, total.div(crowd))));
    // 떼 전체를 붙드는 힘과, 물결치듯 방향을 바꾸게 하는 큰 흐름
    const away = u.anchor.sub(p);
    acc.addAssign(away.mul(vec3(0.46, 1.35, 0.8)).mul(u.cohesion.mul(0.65).add(0.35)));
    acc.addAssign(mx_noise_vec3(p.mul(0.16).add(vec3(0, u.time.mul(0.22), u.time.mul(0.1)))).mul(vec3(5, 3, 4)));
    acc.addAssign(mx_noise_vec3(p.mul(0.9).add(seed.mul(40)).add(u.time.mul(0.5))).mul(1.6));
    // 매: 시선 가까이의 새는 바깥으로 급히 피함
    const d = p.sub(u.hawkFrom);
    const off = d.sub(u.hawkDir.mul(dot(d, u.hawkDir)));
    const near = length(off);
    acc.addAssign(off.div(near.add(0.05)).mul(exp(near.mul(near).mul(-0.28))).mul(46).mul(u.hawk));

    v.addAssign(acc.mul(u.dt));
    const speed = max(length(v), 1e-3);
    const cruise = seed.mul(1.0).add(4.3);
    v.mulAssign(mix(speed, cruise.clamp(speed.mul(0.4), speed.mul(2)), u.dt.mul(2.2).clamp(0, 1)).min(11).div(speed));
    p.addAssign(v.mul(u.dt));
    pos.element(instanceIndex).assign(vec4(p, seed));
    vel.element(instanceIndex).assign(vec4(v, 0));
  })().compute(MAX_BIRDS);

  // ---- 새 한 마리: 삼각형 두 장(양 날개). 날갯짓은 정점에서 ----
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.62, -1, 0, -0.12, 0, 0, -0.55, 0, 0, 0.62, 0, 0, -0.55, 1, 0, -0.12], 3));
  geometry.instanceCount = 20000;
  const material = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  const P = pos.element(instanceIndex);
  const V = vel.element(instanceIndex);
  const corner = attribute('position', 'vec3');
  const fwd = normalize(V.xyz);
  const right = normalize(cross(fwd, vec3(0, 1, 0)).add(vec3(1e-5, 0, 0)));
  const up = cross(right, fwd);
  const beat = sin(u.time.mul(P.w.mul(5).add(13)).add(P.w.mul(60))).mul(0.75).add(0.1);
  const size = P.w.mul(0.022).add(0.062);
  const wing = corner.x.abs();
  material.positionNode = P.xyz.add(right.mul(corner.x).add(up.mul(wing.mul(beat))).add(fwd.mul(corner.z)).mul(size));
  const shade = varying(P.w);
  material.colorNode = Fn(() => {
    const far = smoothstep(15, 42, positionView.z.negate()); // 멀리 있는 새는 하늘에 옅게 섞임
    return mix(vec3(shade.mul(0.02).add(0.012)), skyColor(), far.mul(0.72));
  })();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;

  return {
    mesh, u, buffer: pos,
    init: (renderer) => renderer.computeAsync(init),
    setCount(n) {
      u.count.value = n;
      geometry.instanceCount = n;
    },
    step(renderer, dt) {
      u.dt.value = dt;
      u.time.value += dt;
      const t = u.time.value;
      u.anchor.value.set(Math.sin(t * 0.21) * 4, 0.6 + Math.sin(t * 0.31 + 1) * 1.1, Math.cos(t * 0.17) * 1.8);
      for (const pass of [clear, splat, resolve, update]) renderer.compute(pass);
    },
  };
}
