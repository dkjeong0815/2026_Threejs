import { defineConfig } from 'vite';
import { sharedAssets } from '../_tools/vite-shared-assets.mjs';

export default defineConfig({
  // 개발: ../_assets 전체를 /assets/ 로 제공 / 빌드: 이 데모가 쓰는 에셋만 dist에 복사
  // 폰트 라이선스(OFL)는 코드에서 부르지 않으므로 include로 함께 배포합니다.
  plugins: [sharedAssets({ include: ['font/NotoSerifKR-OFL.txt'] })],
  build: { target: 'esnext' }, // top-level await + WebGPU
});
