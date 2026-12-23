// 해파리 — 갓은 셰이더로 오므렸다 펴고, 촉수는 CPU에서 점과 줄(Verlet)로 물에 끌리게 합니다.
// 빛을 더하기만 하는 재질이라 겹친 막이 비쳐 보입니다.
import * as THREE from 'three/webgpu';
import {
  uniform, attribute, vec3, float, sin, cos, pow, abs, max, mix, smoothstep, normalize, cross, dot, varying, positionGeometry, positionView, transformNormalToView, Fn, exp,
  mx_noise_float, vec2,
} from 'three/tsl';

export const MAX = 9;
const THREADS = 22;
const JOINTS = 26;
const ARMS = 5;
const ARM_JOINTS = 22;

// 갓의 (둘레, 꼭대기→가장자리) 격자를 모두가 함께 씀
const bellGeometry = new THREE.PlaneGeometry(1, 1, 96, 40).translate(0.5, 0.5, 0);

function createBell() {
  const u = { squeeze: uniform(0), glow: uniform(1), time: uniform(0), fade: uniform(1), seed: uniform(Math.random() * 50) };
  const surface = Fn(([a, v]) => {
    const phi = v.mul(1.78);
    const pinch = mix(float(1), mix(float(1.06), float(0.6), u.squeeze), v.mul(v));
    const frill = sin(a.mul(16)).mul(pow(v, 6)).mul(0.035).add(sin(a.mul(3).add(u.time.mul(1.3))).mul(v.mul(v)).mul(0.03));
    const r = sin(phi).mul(pinch).add(frill);
    const y = cos(phi).mul(mix(float(0.74), float(0.95), u.squeeze));
    return vec3(cos(a).mul(r), y, sin(a).mul(r));
  });
  const a = positionGeometry.x.mul(Math.PI * 2);
  const v = positionGeometry.y.mul(0.998).add(0.002);
  const here = surface(a, v);
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  material.positionNode = here;
  const n = varying(transformNormalToView(normalize(cross(surface(a, v.add(0.012)).sub(here), surface(a.add(0.012), v).sub(here)).add(vec3(0, 1e-6, 0)))));
  const st = varying(vec2(a, v));
  material.colorNode = Fn(() => {
    const facing = abs(dot(normalize(n), normalize(positionView))).min(1); // 1을 넘으면 아래 거듭제곱이 깨짐
    const rim = pow(float(1).sub(facing), 2.2);
    const canal = pow(abs(cos(st.x.mul(8))), 60).mul(smoothstep(0.25, 0.5, st.y)).mul(0.1); // 가운데서 가장자리로 뻗은 관
    const lip = smoothstep(0.93, 1, st.y).mul(0.32);
    // 꼭대기 아래 네 잎 무늬
    const leaf = abs(cos(st.x.mul(2))).mul(0.17).add(0.2);
    const clover = exp(abs(st.y.sub(leaf)).mul(-48)).mul(0.5);
    const spots = smoothstep(0.32, 0.6, mx_noise_float(vec3(cos(st.x).mul(st.y).mul(9), sin(st.x).mul(st.y).mul(9), u.seed))).mul(0.05);
    const inner = exp(st.y.mul(-3.2)).mul(0.1);
    const light = rim.mul(0.34).add(canal).add(lip).add(clover).add(spots).add(inner).add(0.018);
    return mix(vec3(0.42, 0.66, 0.95), vec3(0.95, 0.98, 1), light.mul(1.5).clamp(0, 1)).mul(light).mul(u.glow).mul(u.fade);
  })();
  const mesh = new THREE.Mesh(bellGeometry, material);
  mesh.frustumCulled = false;
  return { mesh, u };
}

export function createJellies() {
  const group = new THREE.Group();
  const cords = [];
  const list = Array.from({ length: MAX }, (_, k) => {
    const bell = createBell();
    group.add(bell.mesh);
    const j = {
      ...bell, k,
      size: 0.42 + ((k * 0.37) % 1) * 0.5,
      position: new THREE.Vector3(((k * 0.618 + 0.35) % 1 - 0.5) * 8, ((k * 0.41 + 0.55) % 1 - 0.5) * 4, -((k * 0.73) % 1) * 5 + 0.6),
      velocity: new THREE.Vector3(),
      heading: new THREE.Vector3((Math.random() - 0.5) * 0.8, 1, 0).normalize(),
      want: new THREE.Vector3(0, 1, 0),
      phase: Math.random(),
      rate: 0.26 + Math.random() * 0.1,
      fear: 0,
      squeeze: 0,
    };
    for (let i = 0; i < THREADS + ARMS; i++) {
      const arm = i >= THREADS;
      const joints = arm ? ARM_JOINTS : JOINTS;
      const angle = arm ? ((i - THREADS) / ARMS) * Math.PI * 2 : (i / THREADS) * Math.PI * 2;
      const length = j.size * (arm ? 2.4 : 3.4 + Math.sin(i * 12.9) * 1.1);
      const now = new Float32Array(joints * 3);
      for (let s = 0; s < joints; s++) now.set([j.position.x, j.position.y - (s / joints) * length, j.position.z], s * 3);
      cords.push({ j, arm, joints, angle, step: length / joints, now, old: now.slice(), seed: Math.random() * 100 });
    }
    return j;
  });

  // ---- 촉수(가는 선)와 입다리(너울진 띠)를 각각 한 번에 그림 ----
  const threads = cords.filter((c) => !c.arm);
  const arms = cords.filter((c) => c.arm);
  const buffer = (n, size) => new THREE.BufferAttribute(new Float32Array(n * size), size).setUsage(THREE.DynamicDrawUsage);
  const additive = { transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide };
  const lineGeometry = new THREE.BufferGeometry();
  lineGeometry.setAttribute('position', buffer(threads.length * JOINTS, 3));
  lineGeometry.setAttribute('shine', buffer(threads.length * JOINTS, 1));
  const lineIndex = [];
  threads.forEach((_, t) => { for (let s = 0; s < JOINTS - 1; s++) lineIndex.push(t * JOINTS + s, t * JOINTS + s + 1); });
  lineGeometry.setIndex(lineIndex);
  const lineMaterial = new THREE.LineBasicNodeMaterial(additive);
  lineMaterial.colorNode = vec3(0.62, 0.8, 1).mul(attribute('shine', 'float'));
  const lines = new THREE.LineSegments(lineGeometry, lineMaterial);

  const ribbonGeometry = new THREE.BufferGeometry();
  ribbonGeometry.setAttribute('position', buffer(arms.length * ARM_JOINTS * 2, 3));
  ribbonGeometry.setAttribute('shine', buffer(arms.length * ARM_JOINTS * 2, 1));
  const side = new Float32Array(arms.length * ARM_JOINTS * 4);
  const ribbonIndex = [];
  arms.forEach((_, t) => {
    for (let s = 0; s < ARM_JOINTS; s++) {
      const q = (t * ARM_JOINTS + s) * 2;
      side.set([-1, s / ARM_JOINTS + t * 3, 1, s / ARM_JOINTS + t * 3], q * 2);
      if (s < ARM_JOINTS - 1) ribbonIndex.push(q, q + 1, q + 2, q + 1, q + 3, q + 2);
    }
  });
  ribbonGeometry.setAttribute('side', new THREE.BufferAttribute(side, 2));
  ribbonGeometry.setIndex(ribbonIndex);
  const ribbonMaterial = new THREE.MeshBasicNodeMaterial(additive);
  const cross2 = attribute('side', 'vec2');
  ribbonMaterial.colorNode = vec3(0.72, 0.86, 1).mul(attribute('shine', 'float'))
    .mul(smoothstep(0.55, 1, abs(cross2.x)).mul(0.7).add(0.24).add(max(mx_noise_float(vec2(cross2.x.mul(2), cross2.y.mul(34))), 0).mul(0.6)));
  const ribbons = new THREE.Mesh(ribbonGeometry, ribbonMaterial);
  lines.frustumCulled = ribbons.frustumCulled = false;
  group.add(ribbons, lines);

  const up = new THREE.Vector3(0, 1, 0);
  const root = new THREE.Vector3();
  const away = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  let time = 0;
  let count = 5;

  /** 줄 하나를 한 걸음: 물의 저항 → 뿌리 고정 → 마디 길이 맞추기 */
  function swing(c, dt) {
    const { now, old, joints, j } = c;
    const drag = Math.exp(-dt * 2.6);
    for (let s = 1; s < joints; s++) {
      const i = s * 3;
      const flow = Math.sin(time * 0.7 + now[i + 1] * 1.3 + c.seed) * 0.09;
      for (let a = 0; a < 3; a++) {
        const x = now[i + a];
        const push = a === 1 ? -0.16 : a === 0 ? flow : Math.cos(time * 0.6 + now[i + 1] * 1.1 + c.seed) * 0.07;
        now[i + a] = x + (x - old[i + a]) * drag + push * dt * dt * 6;
        old[i + a] = x;
      }
    }
    const r = c.arm ? 0.16 : 0.97 * (1.06 - 0.46 * j.squeeze);
    root.set(Math.cos(c.angle) * r, c.arm ? 0.35 : -0.17, Math.sin(c.angle) * r).multiplyScalar(j.size).applyQuaternion(j.mesh.quaternion).add(j.position);
    for (let n = 0; n < 3; n++) {
      now[0] = root.x;
      now[1] = root.y;
      now[2] = root.z;
      for (let s = 1; s < joints; s++) {
        const i = s * 3;
        const dx = now[i] - now[i - 3];
        const dy = now[i + 1] - now[i - 2];
        const dz = now[i + 2] - now[i - 1];
        const l = Math.hypot(dx, dy, dz) || 1e-6;
        const k = (l - c.step) / l;
        const w = s === 1 ? 1 : 0.62; // 뿌리 쪽 마디는 덜 끌려옴
        now[i] -= dx * k * w;
        now[i + 1] -= dy * k * w;
        now[i + 2] -= dz * k * w;
        if (s > 1) {
          now[i - 3] += dx * k * (1 - w);
          now[i - 2] += dy * k * (1 - w);
          now[i - 1] += dz * k * (1 - w);
        }
      }
    }
  }

  return {
    group, list,
    setCount(n) { count = n; },
    /** near(position): 마우스 쪽에서 도망칠 방향(길이 0..1)을 away에 적음 */
    update(dt, near, glow) {
      time += dt;
      for (const j of list) {
        const on = j.k < count ? 1 : 0;
        j.u.fade.value += (on - j.u.fade.value) * (1 - Math.exp(-dt * 2));
        near(j.position, away);
        j.fear += (Math.min(1, away.length()) - j.fear) * (1 - Math.exp(-dt * 3));
        // 화면 안을 떠돌되 놀라면 반대쪽으로
        j.want.set(Math.sin(time * 0.13 + j.k * 2.1) * 0.7 - j.position.x * 0.2, 0.62 + Math.sin(time * 0.1 + j.k * 1.3) * 0.6 - j.position.y * 0.42, Math.sin(time * 0.11 + j.k) * 0.4 - (j.position.z + 1.6) * 0.18);
        j.want.addScaledVector(away, 4).normalize();
        j.heading.lerp(j.want, 1 - Math.exp(-dt * (0.45 + j.fear * 2))).normalize();
        const before = j.squeeze;
        j.phase = (j.phase + dt * j.rate * (1 + j.fear * 1.3)) % 1;
        // 빠르게 오므리고 천천히 폄
        j.squeeze = j.phase < 0.28 ? THREE.MathUtils.smoothstep(j.phase, 0, 0.28) : 1 - THREE.MathUtils.smoothstep(j.phase, 0.28, 0.92);
        const thrust = Math.max(0, j.squeeze - before) * (1.05 + j.fear * 0.9);
        j.velocity.addScaledVector(j.heading, thrust * j.size ** 0.5);
        j.velocity.y -= dt * 0.045;
        j.velocity.multiplyScalar(Math.exp(-dt * 0.75));
        j.position.addScaledVector(j.velocity, dt);
        j.mesh.quaternion.slerp(quat.setFromUnitVectors(up, j.heading), 1 - Math.exp(-dt * 2.5));
        j.mesh.position.copy(j.position);
        j.mesh.scale.setScalar(j.size);
        j.mesh.visible = j.u.fade.value > 0.01;
        j.u.squeeze.value = j.squeeze;
        j.u.time.value = time + j.k * 9;
        j.shine = glow * (0.75 + j.fear * 1.7 + j.squeeze * 0.18) * THREE.MathUtils.smoothstep(j.position.z, -9, 0.5);
        j.u.glow.value = j.shine;
      }
      for (const c of cords) swing(c, dt);
      const lp = lineGeometry.attributes.position.array;
      const ls = lineGeometry.attributes.shine.array;
      threads.forEach((c, t) => {
        lp.set(c.now, t * JOINTS * 3);
        for (let s = 0; s < JOINTS; s++) ls[t * JOINTS + s] = c.j.shine * c.j.u.fade.value * 0.3 * (1 - s / (JOINTS - 1)) ** 0.8;
      });
      const rp = ribbonGeometry.attributes.position.array;
      const rs = ribbonGeometry.attributes.shine.array;
      arms.forEach((c, t) => {
        for (let s = 0; s < ARM_JOINTS; s++) {
          const i = s * 3;
          const n = Math.min(s + 1, ARM_JOINTS - 1) * 3;
          const m = Math.max(s - 1, 0) * 3;
          const tx = c.now[n] - c.now[m];
          const ty = c.now[n + 1] - c.now[m + 1];
          const l = Math.hypot(tx, ty) || 1;
          const k = s / (ARM_JOINTS - 1);
          const wide = c.j.size * 0.13 * (1 - k * 0.8) * (0.7 + 0.35 * Math.sin(s * 1.3 - time * 1.8 + c.seed));
          const q = (t * ARM_JOINTS + s) * 2;
          for (const e of [0, 1]) {
            const f = e ? 1 : -1;
            rp.set([c.now[i] - (ty / l) * wide * f, c.now[i + 1] + (tx / l) * wide * f, c.now[i + 2]], (q + e) * 3);
            rs[q + e] = c.j.shine * c.j.u.fade.value * 0.36 * (1 - k) ** 0.9;
          }
        }
      });
      for (const g of [lineGeometry, ribbonGeometry]) g.attributes.position.needsUpdate = g.attributes.shine.needsUpdate = true;
    },
  };
}
