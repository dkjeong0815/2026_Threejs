import { defineConfig } from 'vite';
import { sharedAssets } from '../_tools/vite-shared-assets.mjs';

export default defineConfig({
  // 개발: ../_assets 전체를 /assets/ 로 제공 / 빌드: 이 데모가 쓰는 에셋만 dist에 복사 (Monolith는 에셋 없음)
  plugins: [sharedAssets()],
  build: { target: 'esnext' }, // top-level await + WebGPU
});
