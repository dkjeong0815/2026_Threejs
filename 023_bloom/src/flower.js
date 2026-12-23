// 꽃 — 꽃잎 한 장을 수식으로 휘고, 겹마다 다른 각도로 돌려 세웁니다.
// 빛을 더하기만 하는 재질이라 겹칠수록 밝아져 엑스레이 사진처럼 보입니다. (그리는 순서와 무관)
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, attribute, vec2, vec3, float, sin, cos, mix, smoothstep, pow, abs, max, cross, normalize, varying, positionGeometry,
  positionView, transformNormalToView, dot, clamp, mx_noise_float, step,
} from 'three/tsl';

export const MAX_PETALS = 64;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

export function createFlower() {
  const u = {
    open: uniform(0.7),
    time: uniform(0),
    count: uniform(46),
  };
  const group = new THREE.Group();

  // ---- 꽃잎 ----
  const geometry = new THREE.InstancedBufferGeometry();
  const plane = new THREE.PlaneGeometry(2, 1, 22, 34).translate(0, 0.5, 0); // x: -1..1 폭, y: 0..1 길이
  geometry.index = plane.index;
  geometry.setAttribute('position', plane.attributes.position);
  geometry.instanceCount = MAX_PETALS;
  const info = new Float32Array(MAX_PETALS * 4);
  const fall = new Float32Array(MAX_PETALS).fill(-1); // 떨어지기 시작한 뒤 지난 시간. -1이면 붙어 있음
  for (let i = 0; i < MAX_PETALS; i++) info.set([i * GOLDEN, i, Math.random(), Math.random()], i * 4);
  geometry.setAttribute('info', new THREE.InstancedBufferAttribute(info, 4));
  const fallAttr = new THREE.InstancedBufferAttribute(fall, 1).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('fall', fallAttr);

  const a = attribute('info', 'vec4');
  const layer = clamp(a.y.div(u.count), 0, 1); // 0 = 안쪽, 1 = 바깥쪽

  /** 꽃잎 표면의 점 (w: -1..1 폭, v: 0..1 길이) */
  const surface = Fn(([w, v]) => {
    const long = mix(float(0.62), float(1.75), pow(layer, 0.8)).mul(a.z.mul(0.16).add(0.92));
    const breathe = sin(u.time.mul(0.5).add(a.w.mul(6.28))).mul(0.025);
    // 세로축에서 벌어진 각도. 바깥 겹이 먼저, 더 크게 열림
    const o = smoothstep(float(0.55).sub(layer.mul(0.55)), float(1.0).sub(layer.mul(0.25)), u.open);
    const lean = mix(float(0.06), layer.mul(1.0).add(0.18), o).add(breathe);
    const bend = mix(float(-0.42), layer.mul(0.85).add(0.1), o); // 길이를 따라 휘는 정도
    const theta = lean.add(bend.mul(v));
    // ∫sin, ∫cos 를 닫힌 식으로 (bend가 0에 가까울 때를 피함)
    const k = bend.add(step(0, bend).mul(2).sub(1).mul(0.01));
    const rad = cos(lean).sub(cos(lean.add(k.mul(v)))).div(k).mul(long).add(0.045);
    const y = sin(lean.add(k.mul(v))).sub(sin(lean)).div(k).mul(long);
    // 폭: 밑동은 좁고 위에서 둥글게
    const width = pow(max(sin(pow(v, 1.12).mul(3.06).add(0.075)), 0), 0.62).mul(long).mul(0.36);
    const cup = w.mul(w).mul(width).mul(mix(float(0.75), float(0.3), o)); // 가장자리가 안쪽으로 말림
    const ruffle = sin(w.mul(9).add(a.w.mul(20))).mul(smoothstep(0.55, 1.0, v)).mul(0.018).mul(o);
    const x = rad.sub(cos(theta).mul(cup.add(ruffle)));
    const p = vec3(x, y.add(sin(theta).mul(cup.add(ruffle))), w.mul(width));

    // 떨어지는 꽃잎: 떨어져 나가 흔들리며 가라앉음
    const t = max(a.w.mul(0).add(attribute('fall', 'float')), 0);
    const spin = t.mul(0.9).mul(a.z.add(0.4));
    const c = vec3(0.7, 0.5, 0);
    const q = p.sub(c);
    const tilted = vec3(q.x.mul(cos(spin)).sub(q.y.mul(sin(spin))), q.x.mul(sin(spin)).add(q.y.mul(cos(spin))), q.z).add(c);
    const drop = vec3(t.mul(0.22).add(sin(t.mul(1.7)).mul(0.22)), t.mul(t).mul(-0.1).sub(t.mul(0.12)), sin(t.mul(1.3).add(a.w.mul(6))).mul(0.18).mul(smoothstep(0, 1, t)));
    const f = tilted.add(drop);
    return vec3(f.x.mul(cos(a.x)).sub(f.z.mul(sin(a.x))), f.y, f.x.mul(sin(a.x)).add(f.z.mul(cos(a.x))));
  });

  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const w = positionGeometry.x;
  const v = positionGeometry.y;
  const here = surface(w, v);
  material.positionNode = here;
  const e = 0.012;
  const normalV = varying(transformNormalToView(normalize(cross(surface(w.add(e), v).sub(here), surface(w, v.add(e)).sub(here)).add(vec3(0, 1e-6, 0)))));
  const st = varying(vec2(w, v));
  const seed = varying(a.w);
  const thin = varying(mix(float(0.22), float(1), pow(layer, 1.3))); // 안쪽 겹은 많이 겹치므로 더 옅게
  const alive = varying(step(a.y, u.count.sub(0.5)));
  const fade = varying(float(1).sub(smoothstep(3.2, 5.0, attribute('fall', 'float'))));
  material.colorNode = Fn(() => {
    const facing = abs(dot(normalize(normalV), normalize(positionView)));
    const rim = pow(float(1).sub(facing), 2.4);
    // 잎맥: 밑동에서 부챗살처럼 퍼지는 가는 줄
    const spread = st.x.mul(mix(float(1), float(0.72), st.y));
    const vein = pow(abs(sin(spread.mul(17).add(mx_noise_float(vec3(st.mul(vec2(2, 3)), seed.mul(30))).mul(0.8)))), 14);
    const border = smoothstep(0.86, 1.0, abs(st.x)).mul(0.5);
    const tissue = mx_noise_float(vec3(st.mul(vec2(5, 8)), seed.mul(50))).mul(0.25).add(0.85);
    const density = tissue.mul(mix(float(0.075), float(0.03), st.y)).add(vein.mul(0.035)).add(rim.mul(0.2)).add(border.mul(0.05));
    const root = smoothstep(0.0, 0.5, st.y).mul(0.75).add(0.25);
    return vec3(0.86, 0.93, 1.0).mul(density).mul(root).mul(thin).mul(mix(float(0.42), float(1.15), smoothstep(0.0, 0.85, u.open))).mul(alive).mul(fade);
  })();
  const petals = new THREE.Mesh(geometry, material);
  petals.frustumCulled = false;
  group.add(petals);

  // ---- 줄기와 꽃술: 가장자리가 밝은 관 ----
  const tube = (gain) => {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending });
    const n = varying(transformNormalToView(attribute('normal', 'vec3')));
    m.colorNode = vec3(0.86, 0.93, 1.0).mul(pow(float(1).sub(abs(dot(normalize(n), normalize(positionView)))), 1.6).mul(gain).add(gain * 0.14));
    return m;
  };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const stemCurve = new THREE.CatmullRomCurve3([V(0, 0.05, 0), V(0.03, -0.9, 0), V(-0.09, -2.1, 0.05), V(0.02, -3.6, 0), V(0.2, -5.4, 0)]);
  group.add(new THREE.Mesh(new THREE.TubeGeometry(stemCurve, 60, 0.05, 14), tube(0.42)));
  const calyx = new THREE.Mesh(new THREE.SphereGeometry(0.15, 24, 16).scale(1, 1.25, 1).translate(0, -0.06, 0), tube(0.4));
  group.add(calyx);
  const thread = tube(0.5);
  const stamens = new THREE.Group();
  for (let i = 0; i < 26; i++) {
    const az = i * GOLDEN;
    const out = 0.05 + 0.2 * Math.sqrt(i / 26);
    const h = 0.42 + Math.random() * 0.14;
    const curve = new THREE.QuadraticBezierCurve3(V(0, 0, 0), V(Math.cos(az) * out * 0.3, h * 0.6, Math.sin(az) * out * 0.3), V(Math.cos(az) * out, h, Math.sin(az) * out));
    stamens.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.005, 5), thread));
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6).scale(1, 1.7, 1), thread);
    tip.position.copy(curve.v2);
    stamens.add(tip);
  }
  group.add(stamens);

  return {
    group, u,
    /** 바깥 꽃잎부터 한 장 떨굼 */
    drop() {
      for (let i = Math.round(u.count.value) - 1; i >= 0; i--) {
        if (fall[i] < 0) {
          fall[i] = 0;
          return;
        }
      }
    },
    update(dt) {
      u.time.value += dt;
      let dirty = false;
      for (let i = 0; i < MAX_PETALS; i++) {
        if (fall[i] < 0) continue;
        fall[i] += dt;
        dirty = true;
      }
      // 떨어진 꽃잎은 꽃이 다시 오므라들 때 새로 돋음
      if (u.open.value < 0.12) for (let i = 0; i < MAX_PETALS; i++) if (fall[i] > 5) fall[i] = -1;
      if (dirty) fallAttr.needsUpdate = true;
      stamens.scale.setScalar(0.75 + u.open.value * 0.35);
    },
  };
}
