// 배경(단색 그라디언트)과 후처리(블룸 · 비네트 · 필름 그레인)
import * as THREE from 'three/webgpu';
import {
  pass, screenUV, color, mix, smoothstep, length, vec2, float, uniform,
} from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { film } from 'three/addons/tsl/display/FilmNode.js';

/** 위는 아주 옅은 회색, 아래로 갈수록 거의 검정. 가운데가 살짝 밝은 흑백 그라디언트 */
export function applyBackground(scene) {
  const top = color('#0e0e11');
  const bottom = color('#030304');
  const vertical = mix(top, bottom, smoothstep(0.0, 1.0, screenUV.y));
  const glow = smoothstep(0.75, 0.0, length(screenUV.sub(vec2(0.5, 0.48)).mul(vec2(1.6, 1.0))));
  scene.backgroundNode = vertical.add(glow.mul(0.018));
}

export function createPipeline(renderer, scene, camera) {
  const uGrain = uniform(0.1);

  const scenePass = pass(scene, camera);
  const sceneColor = scenePass.getTextureNode('output');
  const glowPass = bloom(sceneColor, 0.4, 0.45, 0.08); // 세기, 반경, 임계값
  const uBloom = glowPass.strength;

  const lit = sceneColor.add(glowPass);
  const vignette = smoothstep(1.05, 0.35, length(screenUV.sub(0.5).mul(vec2(1.25, 1.0))));
  const graded = lit.mul(mix(float(0.55), float(1.0), vignette));

  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputNode = film(graded, uGrain);

  return { pipeline, uBloom, uGrain };
}
