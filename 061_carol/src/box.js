// 오르골 소리: 강철 빗살 하나를 사인파 몇 개로 흉내 내고, 계산해 만든 울림을 더함
export function createBox(ctx = new AudioContext(), most = 40) {
  const master = ctx.createGain();
  master.gain.value = 1.9;
  const limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -8;
  master.connect(limit).connect(ctx.destination);

  // 작은 나무 상자와 방의 울림
  const n = Math.floor(ctx.sampleRate * 2.6);
  const ir = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    let low = 0;
    for (let i = 0; i < n; i++) {
      const k = i / n;
      low += (Math.random() * 2 - 1 - low) * (0.65 - 0.5 * k); // 뒤로 갈수록 둥글게
      d[i] = low * (1 - k) ** 3.2;
    }
  }
  const room = ctx.createConvolver();
  room.buffer = ir;
  const wet = ctx.createGain();
  wet.gain.value = 0.32;
  room.connect(wet).connect(master);

  // [배음, 세기, 울리는 시간]. 6.27배는 한쪽이 고정된 막대의 둘째 울림
  const TINE = [[1, 1, 1], [2, 0.16, 0.6], [3.01, 0.07, 0.4], [6.27, 0.1, 0.12]];
  let voices = 0;
  return {
    ctx,
    note(midi, level = 1, when = ctx.currentTime, pan = 0) {
      if (voices > most) return;
      const f = 440 * 2 ** ((midi - 69 + 10) / 12); // 내림나장조, 오르골 높이로
      const long = 3.4 * Math.min(1.5, (700 / f) ** 0.5);
      const out = ctx.createStereoPanner();
      out.pan.value = pan;
      out.connect(master);
      out.connect(room);
      TINE.forEach(([ratio, gain, len], i) => {
        if (f * ratio > 15000) return;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.frequency.value = f * ratio * (1 + (Math.random() - 0.5) * 0.0012);
        g.gain.setValueAtTime(0, when);
        g.gain.linearRampToValueAtTime(level * gain * 0.2, when + 0.003);
        g.gain.exponentialRampToValueAtTime(0.00002, when + long * len);
        osc.connect(g).connect(out);
        osc.start(when);
        osc.stop(when + long * len);
        if (!i) {
          voices++;
          osc.onended = () => { voices--; out.disconnect(); };
        }
      });
    },
  };
}
