// 하늘: 위(짙음) → 지평선(밝음) 그라디언트, 지평선 아래는 땅 색, 흐릿한 해(또는 달)
// + 후처리(블룸 · 필름 그레인)
import * as THREE from 'three/webgpu';
import {
  Fn, uniform, screenUV, mix, smoothstep, length, vec2, float, pow, pass, clamp, max,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { film } from 'three/addons/tsl/display/FilmNode.js';

export function createSky(scene) {
  const u = {
    top: uniform(new THREE.Color('#1a2238')),
    horizon: uniform(new THREE.Color('#9aa3b5')),
    ground: uniform(new THREE.Color('#141a28')),
    sun: uniform(new THREE.Color('#ffffff')),
    sunPos: uniform(new THREE.Vector2(0.62, 0.5)), // 화면 좌표 (x: 0..1, y: 0=위)
    sunSize: uniform(0.05),
    sunGlow: uniform(0.4),
    horizonY: uniform(0.5), // 화면에서 지평선 높이 (0=위)
    aspect: uniform(1),
  };

  scene.backgroundNode = Fn(() => {
    const y = screenUV.y;
    // 위 → 지평선: 지평선 근처에서 빠르게 밝아짐
    const skyT = pow(clamp(y.div(u.horizonY), 0, 1), 2.2);
    const sky = mix(u.top, u.horizon, skyT);
    // 지평선 아래: 지평선 색에서 땅 색으로
    const groundT = smoothstep(u.horizonY, u.horizonY.add(0.35), y);
    const base = mix(sky, mix(u.horizon, u.ground, groundT), smoothstep(u.horizonY.sub(0.002), u.horizonY.add(0.002), y));

    // 흐릿한 해: 작은 원반 + 넓은 번짐
    const d = length(screenUV.sub(u.sunPos).mul(vec2(u.aspect, 1)));
    const disc = smoothstep(u.sunSize, u.sunSize.mul(0.55), d);
    const halo = pow(max(float(1).sub(d.div(u.sunSize.mul(4.5))), 0), 2.5).mul(u.sunGlow).mul(0.5);
    // 해가 지평선 아래로 내려가면 가려짐
    const visible = smoothstep(u.horizonY.add(0.01), u.horizonY.sub(0.01), u.sunPos.y.add(u.sunSize.mul(0.5)));
    // 원반은 1보다 밝게(HDR) 두어 블룸은 해에만 걸리게 함
    const sunLight = u.sun.mul(disc.mul(1.6).add(halo)).mul(mix(float(0.25), float(1), visible));
    return base.add(sunLight.mul(float(1).sub(smoothstep(u.horizonY, u.horizonY.add(0.01), y))));
  })();

  return u;
}

export function createPipeline(renderer, scene, camera) {
  const scenePass = pass(scene, camera);
  const color = scenePass.getTextureNode('output');
  const glow = bloom(color, 0.5, 0.55, 1.0); // 임계값 1: 밝은 하늘이 아니라 해(HDR)만 번짐
  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputNode = film(color.add(glow), uniform(0.08));
  return pipeline;
}
