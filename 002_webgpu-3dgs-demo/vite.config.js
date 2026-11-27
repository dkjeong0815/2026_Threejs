import { defineConfig } from 'vite';
import { sharedAssets } from '../_tools/vite-shared-assets.mjs';

export default defineConfig({
  // 개발: ../_assets 전체를 /assets/ 로 제공 / 빌드: 이 데모가 쓰는 에셋만 dist에 복사
  // 경로를 동적으로 만드는 에셋은 include에 적습니다. 예: include: ['splat/', 'hdri/sky.hdr']
  plugins: [sharedAssets({ include: [] })],
  build: {
    // WebGPU + top-level await → 최신 브라우저 대상
    target: 'esnext',
  },
});
