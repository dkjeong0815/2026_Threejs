// 천둥 — 낮게 거른 잡음을 여러 번 겹쳐 우르릉거리게. 버튼을 눌렀을 때만 켭니다
export function createThunder() {
  const ctx = new AudioContext();
  const noise = ctx.createBuffer(1, ctx.sampleRate * 5, ctx.sampleRate);
  const data = noise.getChannelData(0);
  let b = 0;
  for (let i = 0; i < data.length; i++) {
    b = (b + 0.03 * (Math.random() * 2 - 1)) / 1.02;
    data[i] = b * 3.2;
  }
  const out = ctx.createGain();
  out.gain.value = 0.55;
  const limit = ctx.createDynamicsCompressor();
  out.connect(limit).connect(ctx.destination);
  return {
    /** far: 0 가까이 .. 1 멀리. 멀수록 늦고 둔하게 들림 */
    roll(far) {
      const t = ctx.currentTime + 0.35 + far * 1.6;
      const claps = 4 + Math.floor(Math.random() * 3);
      for (let i = 0; i < claps; i++) {
        const src = ctx.createBufferSource();
        src.buffer = noise;
        src.playbackRate.value = 0.6 + Math.random() * 0.6;
        const low = ctx.createBiquadFilter();
        low.type = 'lowpass';
        low.frequency.value = (i ? 180 : 620 - far * 420) + Math.random() * 90;
        const g = ctx.createGain();
        const at = t + i * (0.22 + Math.random() * 0.35);
        g.gain.setValueAtTime(1e-4, at);
        g.gain.exponentialRampToValueAtTime((i ? 0.55 : 0.8) * (1 - far * 0.4), at + (i ? 0.16 : 0.04));
        g.gain.exponentialRampToValueAtTime(1e-4, at + 1.6 + Math.random() * 1.2);
        src.connect(low).connect(g).connect(out);
        src.start(at, Math.random() * 2);
        src.stop(at + 3);
      }
    },
    close: () => ctx.close(),
  };
}
