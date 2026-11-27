import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    // WebGPU + top-level await → 최신 브라우저 대상
    target: 'esnext',
  },
});
