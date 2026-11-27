// 배경(흑백 그라디언트)과 후처리(블룸 · 비네트 · 필름 그레인) — Dust와 같은 계열
import * as THREE from 'three/webgpu';
import { pass, screenUV, color, mix, smoothstep, length, vec2, float, uniform } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { film } from 'three/addons/tsl/display/FilmNode.js';

export function applyBackground(scene) {
  const top = color('#101013');
  const bottom = color('#040405');
  const vertical = mix(top, bottom, smoothstep(0.0, 1.0, screenUV.y));
  const glow = smoothstep(0.7, 0.0, length(screenUV.sub(vec2(0.5, 0.45)).mul(vec2(1.5, 1.0))));
  scene.backgroundNode = vertical.add(glow.mul(0.02));
}

export function createPipeline(renderer, scene, camera) {
  const scenePass = pass(scene, camera);
  const sceneColor = scenePass.getTextureNode('output');
  const glowPass = bloom(sceneColor, 0.35, 0.55, 0.55); // 세기, 반경, 임계값

  const lit = sceneColor.add(glowPass);
  const vignette = smoothstep(1.05, 0.3, length(screenUV.sub(0.5).mul(vec2(1.25, 1.0))));
  const graded = lit.mul(mix(float(0.5), float(1.0), vignette));

  const uGrain = uniform(0.09);
  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputNode = film(graded, uGrain);
  return { pipeline, uBloom: glowPass.strength };
}
