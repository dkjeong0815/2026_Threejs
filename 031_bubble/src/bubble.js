// 비눗방울 — 얇은 막의 앞뒤에서 반사한 빛이 서로 간섭해 색이 생깁니다.
// 막은 아래로 갈수록 두꺼워지고, 그 위로 두께의 얼룩이 천천히 흘러 무늬가 됩니다.
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, vec3, vec4, float, sin, cos, exp, pow, abs, max, sqrt, acos, normalize, cross, dot, mix, smoothstep, select, varying, positionLocal,
  positionWorld, cameraPosition, reflect, instanceIndex, hash, uv, length, faceDirection, modelWorldMatrix,
  mx_noise_float, mx_noise_vec3,
} from 'three/tsl';

const DROPS = 700;

export function createBubble() {
  const u = {
    time: uniform(0),
    film: uniform(1),
    wobble: uniform(1),
    pokeAt: uniform(new THREE.Vector3(0, 0, 1)),
    poke: uniform(0), // 남은 출렁임의 세기
    pokeTime: uniform(0),
    popAt: uniform(new THREE.Vector3(0, 0, 1)),
    pop: uniform(-1), // 터진 뒤 지난 시간. -1이면 온전함
  };
  const angle = (a, b) => acos(dot(a, b).clamp(-1, 1));
  const radius = Fn(([d]) => {
    const slow = mx_noise_float(d.mul(1.15).add(vec3(0, u.time.mul(0.32), u.time.mul(0.21)))).mul(0.035).mul(u.wobble);
    const a = angle(d, u.pokeAt);
    const ring = cos(a.mul(6).sub(u.pokeTime.mul(11))).mul(exp(a.mul(-0.9))).mul(u.poke).mul(0.085);
    return float(1).add(slow).sub(ring);
  });

  const group = new THREE.Group();
  const d0 = normalize(positionLocal).toVar();
  const helper = select(abs(d0.y).greaterThan(0.95), vec3(1, 0, 0), vec3(0, 1, 0));
  const t1 = normalize(cross(helper, d0));
  const t2 = cross(d0, t1);
  const at = (d) => d.mul(radius(d));
  const p0 = at(d0).toVar();
  const n0 = normalize(cross(at(normalize(d0.add(t1.mul(0.03)))).sub(p0), at(normalize(d0.add(t2.mul(0.03)))).sub(p0)));
  const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  material.positionNode = p0;
  const dir = varying(d0);
  const nWorld = varying(modelWorldMatrix.mul(vec4(n0, 0)).xyz);

  /** 스튜디오의 부드러운 창: 방향 r에 있는 네모난 조명 */
  const windowAt = (r, center, wide, tall, bars) => {
    const c = new THREE.Vector3(...center).normalize();
    const x = new THREE.Vector3(0, 1, 0).cross(c).normalize();
    const y = c.clone().cross(x);
    const z = max(dot(r, vec3(...c.toArray())), 0.001);
    const a = dot(r, vec3(...x.toArray())).div(z);
    const b = dot(r, vec3(...y.toArray())).div(z);
    const soft = (v, s) => smoothstep(s, s * 0.82, abs(v));
    const cross2 = bars ? smoothstep(0.015, 0.035, abs(a)).mul(smoothstep(0.015, 0.035, abs(b))) : 1;
    return soft(a, wide).mul(soft(b, tall)).mul(cross2).mul(smoothstep(0.05, 0.3, z));
  };

  material.colorNode = Fn(() => {
    const view = normalize(cameraPosition.sub(positionWorld)).toVar();
    const n = normalize(nWorld).mul(faceDirection).toVar(); // 뒷면은 안쪽에서 본 오목거울
    const c = abs(dot(n, view)).min(1).toVar();
    const q = normalize(dir).toVar();

    // 막 두께(nm): 중력 + 소용돌이치며 흐르는 얼룩
    const flow = mx_noise_vec3(q.mul(1.2).add(vec3(0, u.time.mul(-0.05), u.time.mul(0.07))));
    const s = q.add(flow.mul(0.75));
    const swirl = mx_noise_float(s.mul(vec3(1.4, 3.6, 1.4)).add(vec3(0, u.time.mul(0.06), 0)));
    const thick = q.y.mul(-190).add(swirl.mul(190)).add(430).mul(u.film).max(12);
    const inner = sqrt(float(1).sub(float(1).sub(c.mul(c)).div(1.33 * 1.33))); // 막 안에서 꺾인 각도
    const phase = thick.mul(inner).mul(2 * Math.PI * 1.33);
    const wave = sin(vec3(phase.div(640), phase.div(545), phase.div(455)));
    const film = wave.mul(wave).toVar();
    const grey = dot(film, vec3(0.33));
    const tint = mix(vec3(grey), film, 0.42).toVar();

    const fresnel = pow(float(1).sub(c), 3.2).mul(1.15).add(0.055);
    const r = reflect(view.negate(), n).toVar();
    const room = windowAt(r, [-0.75, 0.75, 0.75], 0.52, 0.62, true).mul(1.9)
      .add(windowAt(r, [0.95, 0.1, 0.35], 0.16, 1.1, false).mul(0.8))
      .add(windowAt(r, [0.2, -0.9, 0.5], 0.9, 0.3, false).mul(0.12))
      .add(smoothstep(-0.3, 1, r.y).mul(0.1));
    const col = tint.mul(fresnel.mul(0.62)).add(tint.mul(room).mul(fresnel.mul(1.1).add(0.2))).toVar();

    // 터짐: 건드린 곳에서 구멍이 번지고, 구멍 가장자리는 말려서 밝음
    const hole = u.pop.mul(15);
    const a = angle(q, u.popAt);
    const alive = select(u.pop.lessThan(0), float(1), smoothstep(hole, hole.add(0.03), a));
    const edge = select(u.pop.lessThan(0), float(0), exp(abs(a.sub(hole).sub(0.03)).mul(-26)).mul(0.8));
    return col.add(vec3(0.8, 0.88, 1).mul(edge)).mul(alive);
  })();
  const film = new THREE.Mesh(new THREE.SphereGeometry(1, 200, 120), material);
  group.add(film);

  // ---- 터질 때 흩어지는 물방울 ----
  const id = instanceIndex;
  const y = hash(id).mul(2).sub(1);
  const az = hash(id.add(1777)).mul(Math.PI * 2);
  const flat = sqrt(float(1).sub(y.mul(y)));
  const out = vec3(cos(az).mul(flat), y, sin(az).mul(flat));
  const born = angle(out, u.popAt).div(15);
  const t = max(u.pop.sub(born), 0);
  const speed = hash(id.add(3331)).pow(2).mul(1.8).add(0.25);
  const travel = float(1).sub(exp(t.mul(-2.6))).div(2.6); // 공기에 막혀 금방 느려짐
  const slide = out.sub(u.popAt.mul(dot(out, u.popAt)));
  const mist = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  mist.positionNode = out.add(out.mul(speed).add(slide.mul(speed)).mul(travel)).add(vec3(0, t.mul(t).mul(-0.32), 0));
  mist.scaleNode = hash(id.add(5557)).pow(3).mul(0.02).add(0.006);
  mist.colorNode = Fn(() => {
    const dot2 = smoothstep(0.5, 0.05, length(uv().sub(0.5)));
    const shown = select(u.pop.lessThan(born), float(0), exp(t.mul(-1.5)));
    return vec4(vec3(0.82, 0.9, 1).mul(dot2).mul(shown).mul(hash(id.add(91)).mul(0.8).add(0.3)), 1);
  })();
  const drops = new THREE.Sprite(mist);
  drops.count = DROPS;
  drops.frustumCulled = false;
  group.add(drops);
  return { group, film, drops, u };
}
