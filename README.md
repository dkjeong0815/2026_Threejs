# 2026_Threejs

three.js r187(WebGPU + TSL)로 만든 데모 모음입니다.

| 폴더 | 내용 |
| --- | --- |
| [`text-particles/`](text-particles/) | Google 폰트로 그린 "대한민국"을 10,000개 파티클로 만들어 3초 폭발 → 3초 복귀(S 커브)를 반복 |
| [`webgpu-3dgs-demo/`](webgpu-3dgs-demo/) | WebGPU TSL 네온 테두리·GPU 파티클 위에 Spark 2.4 3D Gaussian Splatting을 겹쳐 보여주는 데모 |

## 실행

```bash
cd text-particles      # 또는 webgpu-3dgs-demo
npm install
npm run dev            # http://localhost:5173
```

WebGPU를 지원하는 브라우저(Chrome / Edge 113+ 등)를 권장합니다. 지원하지 않으면 WebGL2로 자동 전환됩니다.
