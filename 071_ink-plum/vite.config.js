import { defineConfig } from 'vite';
import { sharedAssets } from '../_tools/vite-shared-assets.mjs';

export default defineConfig({
  // 개발: ../_assets 전체를 /assets/ 로 제공 / 빌드: 이 데모가 쓰는 에셋만 dist에 복사
  plugins: [sharedAssets({ include: ['image/yang-gihun-plum/ink.webp', 'image/yang-gihun-plum/order.png', 'image/yang-gihun-plum/seal.png'] })],
  build: { target: 'esnext' }, // top-level await + WebGPU
});
