// 금 이음 — 그릇 안에 씨앗 점을 흩어 놓고, 가장 가까운 씨앗에 따라 조각을 나눕니다(보로노이).
// 조각마다 그릇의 일부 삼각형만 갖고, 정확한 깨진 선은 픽셀에서 잘라 냅니다.
// 잘린 틈으로 보이는 벽의 안쪽을 금빛으로 칠하면 깨진 단면처럼 보입니다.
import * as THREE from 'three/webgpu';
import {
  Fn, Loop, If, uniform, uniformArray, vec3, float, int, min, max, mix, smoothstep, select, dot, cross, normalize, sign, abs, dFdx, dFdy, length, positionGeometry,
  positionView, normalView, faceDirection, varying, mx_noise_float, mx_noise_vec3, frontFacing, userData,
} from 'three/tsl';

export const MAX = 20;
const WARP = 0.075; // 깨진 선의 거칠기

function bowlGeometry() {
  const outer = new THREE.CatmullRomCurve3([[0.4, 0.0], [0.47, 0.012], [0.5, 0.09], [0.78, 0.2], [1.04, 0.47], [1.16, 0.82], [1.2, 1.13]].map(([x, y]) => new THREE.Vector3(x, y, 0))).getPoints(44);
  const lip = [[1.196, 1.155], [1.175, 1.17], [1.15, 1.16], [1.135, 1.13]].map(([x, y]) => new THREE.Vector3(x, y, 0));
  const inner = new THREE.CatmullRomCurve3([[1.125, 1.1], [1.085, 0.84], [0.97, 0.54], [0.72, 0.29], [0.4, 0.17], [0.0001, 0.145]].map(([x, y]) => new THREE.Vector3(x, y, 0))).getPoints(44);
  const foot = [[0.0001, 0.07], [0.3, 0.07], [0.35, 0.03]].map(([x, y]) => new THREE.Vector3(x, y, 0));
  const g = new THREE.LatheGeometry([...foot, ...outer, ...lip, ...inner].map((p) => new THREE.Vector2(p.x, p.y)), 160);
  // 손으로 빚은 듯 살짝 일그러뜨림
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const a = Math.atan2(z, x);
    const k = 1 + (Math.sin(a * 2 + 0.6) * 0.012 + Math.sin(a * 3 + 2) * 0.007) * y;
    p.setXYZ(i, x * k, y + Math.sin(a * 2 + 1.4) * 0.016 * y * y, z * k);
  }
  g.computeVertexNormals();
  // 한 바퀴 돌아 만나는 이음매의 법선을 맞춤
  const n = g.attributes.normal;
  const rows = p.count / 161;
  for (let r = 0; r < rows; r++) {
    const a = r;
    const b = 160 * rows + r;
    const v = new THREE.Vector3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
    n.setXYZ(a, v.x, v.y, v.z);
    n.setXYZ(b, v.x, v.y, v.z);
  }
  return g;
}

export function createBowl() {
  const base = bowlGeometry();
  const seeds = Array.from({ length: MAX }, () => new THREE.Vector3());
  const u = { seeds: uniformArray(seeds, 'vec3'), count: uniform(12, 'int'), gold: uniform(1), heal: uniform(1) };
  const group = new THREE.Group();
  const material = createMaterial(u); // 모든 조각이 셰이더 하나를 함께 씀 (따로 만들면 시작이 매우 느림)
  const shards = Array.from({ length: MAX }, (_, i) => {
    const geometry = new THREE.BufferGeometry();
    for (const k of ['position', 'normal']) geometry.setAttribute(k, base.attributes[k]);
    geometry.setIndex([0, 0, 0]);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.userData.shard = i;
    mesh.matrixAutoUpdate = false;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    group.add(mesh);
    return { mesh, center: new THREE.Vector3(), axis: new THREE.Vector3(), out: new THREE.Vector3(), spin: 0, k: 0, v: 0, delay: 0 };
  });

  /** 새로 n조각으로 나눔 */
  function split(n) {
    const p = base.attributes.position;
    const index = base.index.array;
    const pick = () => new THREE.Vector3().fromBufferAttribute(p, Math.floor(Math.random() * p.count));
    for (let i = 0; i < n; i++) {
      // 서로 너무 가깝지 않은 자리를 고름
      let best = null;
      let far = -1;
      for (let t = 0; t < 7; t++) {
        const c = pick();
        if (c.length() < 0.35 && Math.random() < 0.8) continue;
        let d = 9;
        for (let j = 0; j < i; j++) d = Math.min(d, c.distanceTo(seeds[j]));
        if (d > far) [best, far] = [c, d];
      }
      seeds[i].copy(best ?? pick());
    }
    u.count.value = n;
    const lists = Array.from({ length: n }, () => []);
    const gap = new Float32Array(p.count * n);
    const v = new THREE.Vector3();
    for (let k = 0; k < p.count; k++) {
      v.fromBufferAttribute(p, k);
      let near = 9;
      for (let i = 0; i < n; i++) near = Math.min(near, (gap[k * n + i] = v.distanceTo(seeds[i])));
      for (let i = 0; i < n; i++) gap[k * n + i] -= near;
    }
    for (let t = 0; t < index.length; t += 3) {
      for (let i = 0; i < n; i++) {
        if (Math.min(gap[index[t] * n + i], gap[index[t + 1] * n + i], gap[index[t + 2] * n + i]) < WARP * 2 + 0.06) lists[i].push(index[t], index[t + 1], index[t + 2]);
      }
    }
    shards.forEach((s, i) => {
      s.mesh.visible = i < n;
      if (i >= n) return;
      s.mesh.geometry.setIndex(lists[i]);
      s.center.copy(seeds[i]);
      s.out.copy(seeds[i]).sub(new THREE.Vector3(0, 0.45, 0));
      s.out.y = s.out.y * 0.7 + 0.32;
      s.out.normalize().multiplyScalar(0.55 + Math.random() * 0.55);
      s.axis.randomDirection();
      s.spin = (0.5 + Math.random() * 1.3) * Math.sign(Math.random() - 0.5);
    });
  }
  return { group, shards, u, split };
}

function createMaterial(u) {
  const id = int(userData('shard', 'float').add(0.5)); // 지금 그리는 조각의 번호
  const material = new THREE.MeshPhysicalNodeMaterial({ side: THREE.DoubleSide, clearcoat: 0.55, clearcoatRoughness: 0.12 });
  const raw = varying(positionGeometry);
  const at = Fn(() => raw.add(mx_noise_vec3(raw.mul(3.1)).mul(WARP)).add(mx_noise_vec3(raw.mul(11)).mul(WARP * 0.16)))().toVar();
  const mine = u.seeds.element(id);
  // 이웃 조각과의 경계까지 거리 (밖이면 -)
  const edge = Fn(() => {
    const d = float(9).toVar();
    const own = at.sub(mine);
    const own2 = dot(own, own).toVar();
    Loop(MAX, ({ i }) => {
      If(i.lessThan(u.count).and(i.notEqual(id)), () => {
        const s = u.seeds.element(i);
        const o = at.sub(s);
        d.assign(min(d, dot(o, o).sub(own2).div(max(length(s.sub(mine)), 1e-3).mul(2))));
      });
    });
    return d;
  })().toVar();
  material.maskNode = edge.greaterThan(0);

  // 금: 이음선 곳곳에서 배어 나와 이어짐. 굵기도 손으로 그은 듯 들쭉날쭉함
  const flow = mx_noise_float(raw.mul(1.7).add(7)).mul(0.5).add(0.5);
  const grown = smoothstep(flow.mul(0.75), flow.mul(0.75).add(0.25), u.heal);
  const width = mx_noise_float(raw.mul(6)).mul(0.3).add(1).mul(0.0155).mul(u.gold).mul(grown).toVar();
  const goldness = smoothstep(width, width.mul(0.82), edge).mul(smoothstep(0, 0.002, width)).toVar();
  const solid = select(frontFacing, float(1), float(0));
  const speck = smoothstep(0.35, 0.75, mx_noise_float(raw.mul(38))).mul(0.5).add(mx_noise_float(raw.mul(5)).mul(0.5));
  const glaze = mix(vec3(0.009, 0.0095, 0.011), vec3(0.03, 0.031, 0.035), speck.clamp(0, 1));
  material.colorNode = mix(glaze, vec3(1, 0.66, 0.26), goldness).mul(solid);
  material.metalnessNode = goldness;
  material.roughnessNode = mix(speck.mul(0.1).add(0.3), mx_noise_float(raw.mul(24)).mul(0.07).add(0.27), goldness);
  material.clearcoatNode = goldness.oneMinus().mul(0.55).mul(solid);
  material.emissiveNode = vec3(0.42, 0.24, 0.07).mul(solid.oneMinus()).mul(0.5);

  // 도톰하게 올라온 금과 물레 자국
  material.normalNode = Fn(() => {
    const round = float(1).sub(edge.div(max(width, 1e-4)).clamp(0, 1).pow(2)).sqrt();
    const height = round.mul(width).mul(0.75).add(mx_noise_float(raw.mul(vec3(1.2, 15, 1.2))).mul(0.0035).mul(goldness.oneMinus()));
    const n = normalView;
    const px = dFdx(positionView);
    const py = dFdy(positionView);
    const r1 = cross(py, n);
    const r2 = cross(n, px);
    const det = dot(px, r1).mul(faceDirection);
    const grad = r1.mul(dFdx(height)).add(r2.mul(dFdy(height))).mul(sign(det));
    return normalize(n.mul(abs(det)).sub(grad));
  })();
  return material;
}
