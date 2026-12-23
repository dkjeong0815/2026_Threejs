// 범종 소리: 낮은 배음들을 아주 조금씩 어긋나게 겹쳐, 울음이 커졌다 작아지는 맥놀이를 만듭니다. 버튼을 눌렀을 때만 켭니다.
const PARTIALS = [ // 주파수, 어긋남(Hz), 크기, 여운(초)
  [64.4, 0.34, 0.34, 11], [168.6, 0.12, 0.3, 8], [262, 0.5, 0.11, 4.5], [357, 0.8, 0.08, 3], [474, 1.1, 0.05, 1.8], [688, 1.7, 0.03, 0.9],
];

export function createBellSound() {
  const ctx = new AudioContext();
  const out = ctx.createDynamicsCompressor();
  out.connect(ctx.destination);
  return {
    strike(level = 1) {
      const t = ctx.currentTime;
      for (const [f, beat, gain, decay] of PARTIALS) {
        for (const [d, w] of [[-beat / 2, 1], [beat / 2, 0.8]]) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.frequency.value = f + d;
          g.gain.setValueAtTime(0, t);
          g.gain.linearRampToValueAtTime(gain * w * level * 0.6, t + 0.012);
          g.gain.exponentialRampToValueAtTime(1e-4, t + decay);
          osc.connect(g).connect(out);
          osc.start(t);
          osc.stop(t + decay);
        }
      }
      // 나무 당목이 닿는 둔한 소리
      const noise = ctx.createBufferSource();
      noise.buffer = ctx.createBuffer(1, ctx.sampleRate * 0.12, ctx.sampleRate);
      const data = noise.buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (data.length * 0.14));
      const low = ctx.createBiquadFilter();
      low.type = 'lowpass';
      low.frequency.value = 420;
      const g = ctx.createGain();
      g.gain.value = 0.55 * level;
      noise.connect(low).connect(g).connect(out);
      noise.start(t);
    },
    close: () => ctx.close(),
  };
}
