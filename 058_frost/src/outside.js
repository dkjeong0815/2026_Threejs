// 창밖: 눈 덮인 밤의 나무 한 그루. 초점이 먼 유리창에 맞아 있어 불빛이 동그랗게 번짐
import * as THREE from 'three/webgpu';
import { Fn, uniform, vec2, vec3, vec4, float, uv, instancedBufferAttribute, positionGeometry, positionLocal, mix, smoothstep, sin, fract, length, atan, cos, mx_noise_float, mx_fractal_noise_float, max } from 'three/tsl';

export function createOutside(random) {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 0.5, -0.5, 0, 10);
  camera.position.z = 5;
  const u = { time: uniform(0), aspect: uniform(1.78), shift: uniform(new THREE.Vector2()), x: uniform(0), zoom: uniform(1) };
  const quad = (color, extra = {}) => {
    const m = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false, transparent: true, ...extra });
    m.colorNode = color;
    return m;
  };
  let order = 0;
  const add = (mesh, z = 1) => {
    mesh.frustumCulled = false;
    mesh.renderOrder = order++;
    mesh.position.z = z;
    scene.add(mesh);
    return mesh;
  };

  // ---- 하늘 · 먼 숲 · 눈밭 ----
  const back = quad(Fn(() => {
    const p = positionLocal.xy.mul(vec2(1, u.zoom)).sub(u.shift.mul(0.35));
    const y = p.y;
    const col = mix(vec3(0.036, 0.066, 0.14), vec3(0.006, 0.013, 0.038), smoothstep(-0.2, 0.55, y)).toVar();
    col.addAssign(vec3(0.05, 0.045, 0.06).mul(mx_fractal_noise_float(p.mul(vec2(1.6, 3.2)).add(4), 3).mul(0.5).add(0.5)).mul(smoothstep(-0.25, 0.3, y)).mul(0.35));
    // 겹겹의 숲
    for (const [base, amp, freq, soft, r, g, b] of [[-0.1, 0.07, 5, 0.03, 0.021, 0.037, 0.075], [-0.165, 0.1, 8, 0.024, 0.0095, 0.018, 0.041]]) {
      const spire = fract(p.x.mul(freq).add(mx_noise_float(vec2(p.x.mul(freq).floor(), base)).mul(0.3))).sub(0.5).abs().mul(-2).add(1);
      const top = float(base).add(spire.pow(1.3).mul(amp).mul(mx_noise_float(vec2(p.x.mul(freq).floor().mul(1.7), 3)).mul(0.6).add(0.8)));
      col.assign(mix(col, vec3(r, g, b), smoothstep(soft, -soft, y.sub(top))));
    }
    const field = float(-0.2).add(sin(p.x.mul(2.1).add(1)).mul(0.018)).add(p.x.mul(p.x).mul(0.02));
    const snow = mix(vec3(0.05, 0.085, 0.165), vec3(0.014, 0.027, 0.062), smoothstep(field.sub(0), field.sub(0.34), y));
    const warm = length(p.sub(vec2(u.x, -0.285)).mul(vec2(1, 3.1)));
    const pool = warm.mul(-5.2).exp();
    snow.addAssign(vec3(0.95, 0.43, 0.13).mul(pool).mul(0.42));
    col.assign(mix(col, snow, smoothstep(0.014, -0.014, y.sub(field))));
    // 공기에 번지는 나무의 온기
    col.addAssign(vec3(0.6, 0.27, 0.1).mul(length(p.sub(vec2(u.x, 0.0)).mul(vec2(1.35, 1))).mul(-6.5).exp()).mul(0.2));
    return vec4(col, 1);
  })());
  const wall = add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), back), 0);

  // ---- 나무: 눈 얹힌 가지 뭉치를 아래에서 위로 겹침 ----
  const TOP = 0.33;
  const FOOT = -0.27;
  const widthAt = (k) => 0.265 * (1 - k) ** 0.86 + 0.006;
  const boughs = [];
  for (let i = 0; i < 1500; i++) {
    const k = i / 1500;
    const side = (random() * 2 - 1);
    const s = Math.sign(side) * Math.abs(side) ** 0.8;
    const tier = 0.5 + 0.5 * Math.sin(k * 62);
    boughs.push(s * widthAt(k) * (0.84 + tier * 0.2), FOOT + 0.035 + (TOP - FOOT - 0.035) * k - Math.abs(s) * 0.045 * (1 - k * 0.7), s, k);
  }
  const bp = instancedBufferAttribute(new THREE.InstancedBufferAttribute(new Float32Array(boughs), 4), 'vec4');
  const br = instancedBufferAttribute(new THREE.InstancedBufferAttribute(new Float32Array(boughs.length / 4).map(() => random()), 1), 'float');
  const bough = quad(Fn(() => {
    const q = uv().sub(0.5).mul(2);
    const spread = smoothstep(1, 0.15, length(q.mul(vec2(1, 1.25)).add(vec2(0, q.x.mul(q.x).mul(0.5)))));
    const rough = mx_noise_float(q.mul(vec2(3.2, 5)).add(br.mul(90))).mul(0.55).add(0.75);
    const a = smoothstep(0.18, 0.62, spread.mul(rough));
    const lit = smoothstep(-0.25, 0.85, q.y.add(rough.mul(0.3)));
    const green = mix(vec3(0.0035, 0.0085, 0.012), vec3(0.02, 0.043, 0.047), lit);
    const inner = smoothstep(1, 0.1, bp.z.abs()).mul(0.6).add(0.4);
    const warm = vec3(0.34, 0.145, 0.036).mul(inner).mul(lit.mul(0.6).add(0.25)).mul(0.36);
    const cap = smoothstep(0.42, 0.95, q.y.mul(0.8).add(rough.mul(0.55))).mul(smoothstep(0.35, 0.7, fract(br.mul(7.3))));
    return vec4(mix(green.add(warm), vec3(0.17, 0.2, 0.29).add(warm.mul(1.5)), cap.mul(0.8)), a);
  })());
  bough.positionNode = Fn(() => {
    const size = mix(float(0.052), float(0.02), bp.w).mul(br.mul(0.6).add(0.75));
    const tilt = bp.z.mul(-0.55);
    const g = positionGeometry.xy.mul(vec2(2.3, 1.15)).mul(size);
    const r = vec2(g.x.mul(cos(tilt)).sub(g.y.mul(sin(tilt))), g.x.mul(sin(tilt)).add(g.y.mul(cos(tilt))));
    return vec3(r.add(bp.xy).add(vec2(u.x, 0)).add(u.shift), 1);
  })();
  const crown = add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), bough));
  crown.count = boughs.length / 4;

  // ---- 불빛: 조리개 모양으로 번진 동그라미 ----
  const discs = (list, blink = 0.3) => { // [x, y, 반지름, 세기, r, g, b, 난수]
    const n = list.length;
    const a = new Float32Array(n * 4);
    const b = new Float32Array(n * 4);
    list.forEach((v, i) => { a.set(v.slice(0, 4), i * 4); b.set(v.slice(4), i * 4); });
    const pa = instancedBufferAttribute(new THREE.InstancedBufferAttribute(a, 4), 'vec4');
    const pb = instancedBufferAttribute(new THREE.InstancedBufferAttribute(b, 4), 'vec4');
    const m = quad(Fn(() => {
      const q = uv().sub(0.5).mul(2);
      const t = atan(q.y, q.x);
      const seven = cos(fract(t.div(6.2832 / 7)).sub(0.5).mul(6.2832 / 7)).mul(length(q)).div(0.93); // 일곱 날 조리개
      const r = mix(length(q), seven, 0.55);
      const rim = smoothstep(0.55, 0.92, r).mul(0.55).add(0.62);
      const beat = sin(u.time.mul(pb.w.mul(1.7).add(0.5)).add(pb.w.mul(80))).mul(blink).add(1 - blink * 0.3);
      return vec4(pb.xyz.mul(pa.w).mul(beat).mul(rim).mul(smoothstep(1, 0.88, r)), 1);
    })(), { blending: THREE.AdditiveBlending });
    m.positionNode = vec3(positionGeometry.xy.mul(pa.z.mul(2)).add(pa.xy).add(vec2(u.x, 0)).add(u.shift), 1);
    const mesh = add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m));
    mesh.count = n;
  };
  const lights = [];
  const tint = () => {
    const r = random();
    return r < 0.72 ? [1, 0.55 + random() * 0.12, 0.2 + random() * 0.09] : r < 0.88 ? [1, 0.14, 0.07] : r < 0.96 ? [1, 0.8, 0.58] : [0.3, 0.62, 0.45];
  };
  for (let i = 0; i < 200; i++) {
    const k = ((i + random()) / 200) ** 1.18;
    const wind = i * 2.39996;
    const s = Math.sin(wind);
    const front = Math.cos(wind) > -0.35;
    const y = FOOT + 0.05 + (TOP - FOOT - 0.07) * k - Math.abs(s) * 0.03 * (1 - k);
    lights.push([s * widthAt(k) * 0.97, y, 0.0068 + random() * 0.0052, (front ? 2.1 : 0.6) * (0.35 + random() ** 2 * 1.3), ...tint(), random()]);
  }
  discs(lights);
  // 꼭대기 별
  discs([[0, TOP + 0.022, 0.021, 3.4, 1, 0.72, 0.36, 0.1], [0, TOP + 0.022, 0.05, 0.22, 1, 0.6, 0.28, 0.1]], 0.05);
  // 멀리 보이는 집들의 창과 가로등
  const far = [];
  for (let i = 0; i < 26; i++) {
    const s = i % 2 ? 1 : -1;
    const x = s * (0.36 + random() * 0.85);
    far.push([x, -0.17 - random() * 0.035, 0.011 + random() * 0.017, 0.12 + random() * 0.34, 1, 0.5 + random() * 0.16, 0.18 + random() * 0.14, random()]);
  }
  discs(far, 0.05);

  // ---- 내리는 눈 (먼 것은 작고 가까운 것은 크게 번짐) ----
  const FLAKES = 260;
  const seeds = new Float32Array(FLAKES * 4).map(() => random());
  const sd = instancedBufferAttribute(new THREE.InstancedBufferAttribute(seeds, 4), 'vec4');
  const near = sd.z.pow(3);
  const fall = fract(sd.y.sub(u.time.mul(mix(float(0.028), float(0.085), near)))).sub(0.5).mul(1.16);
  const drift = fract(sd.x.add(u.time.mul(0.008)).add(sin(u.time.mul(0.5).add(sd.w.mul(30))).mul(0.006))).sub(0.5).mul(u.aspect.add(0.1));
  const flake = quad(Fn(() => {
    const r = length(uv().sub(0.5)).mul(2);
    const warm = length(vec2(drift.sub(u.x), fall).mul(vec2(1.3, 1))).mul(-4.5).exp();
    const light = vec3(0.14, 0.18, 0.29).add(vec3(0.95, 0.45, 0.17).mul(warm).mul(0.75));
    return vec4(light.mul(mix(float(0.95), float(0.17), max(near, 0).sqrt())).mul(smoothstep(1, 0.72, r)), 1);
  })(), { blending: THREE.AdditiveBlending });
  flake.positionNode = vec3(positionGeometry.xy.mul(mix(float(0.0045), float(0.036), near)).add(vec2(drift, fall)).add(u.shift.mul(near.mul(3).add(1))), 1);
  const snow = add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), flake));
  snow.count = FLAKES;

  const resize = (aspect) => {
    u.aspect.value = aspect;
    const zoom = Math.max(1, 0.68 / aspect); // 좁은 화면에서는 물러나 나무 전체가 보이게
    u.zoom.value = zoom;
    camera.left = (-aspect / 2) * zoom;
    camera.right = (aspect / 2) * zoom;
    camera.top = 0.5 * zoom;
    camera.bottom = -0.5 * zoom;
    snow.scale.set(zoom, zoom, 1);
    camera.updateProjectionMatrix();
    wall.scale.set((aspect + 0.1) * zoom, 1.1 * zoom, 1);
  };
  return { scene, camera, u, resize };
}
