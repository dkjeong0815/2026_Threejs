# 대한민국 텍스트 파티클 (three.js r187 WebGPU + TSL)

Google 폰트로 그린 "대한민국"을 10,000개의 파티클로 바꿔서 애니메이션을 반복합니다.
텍스트 유지 1초 → 3초 동안 폭발 → 3초 동안 원래 모양으로 복귀 → 처음부터 반복.
폭발과 복귀 모두 S 커브(easeInOutCubic)로 움직입니다.

```bash
cd 001_text-particles
npm install
npm run dev
```

- `src/textSampler.js`: 캔버스에 텍스트를 그리고 채워진 픽셀 중 10,000개를 무작위로 고릅니다. 폭발할 때 날아갈 위치도 여기서 만듭니다.
- `src/particles.js`: TSL `SpriteNodeMaterial`. 텍스트 위치와 폭발 위치 사이를 S 커브로 보간하는 계산을 GPU에서 합니다.
  - 파티클마다 출발 시간을 조금씩 다르게 하고(stagger), 이동 경로를 살짝 휘게(arc) 했습니다.
- `src/main.js`: 타임라인(`HOLD`, `EXPLODE`, `RETURN`), 폰트 선택(Black Han Sans / Do Hyeon / Jua / Gugi), 일시정지·처음부터 버튼.
