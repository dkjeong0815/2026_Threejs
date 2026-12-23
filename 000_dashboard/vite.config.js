import { defineConfig } from 'vite';
import { sharedAssets } from '../_tools/vite-shared-assets.mjs';
import { demoBuilds } from './scripts/demo-builds.mjs';

export default defineConfig({
  base: './',
  // 썸네일은 코드에서 경로를 조합하고, 폰트 라이선스는 코드에서 부르지 않으므로 include에 적습니다.
  plugins: [sharedAssets({ include: ['image/dashboard/', 'font/NotoSerifKR-OFL.txt'] }), demoBuilds()],
  server: { port: 5170, strictPort: true },
  preview: { port: 5170, strictPort: true },
  build: { target: 'esnext' },
});
