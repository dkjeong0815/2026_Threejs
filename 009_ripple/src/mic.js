// 마이크 소리 크기 — 낮은 음역(약 40 ~ 900 Hz)의 에너지를 0..1로 돌려줍니다.
// 버튼을 눌렀을 때만 권한을 요청합니다.
export async function openMic() {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const ctx = new AudioContext();
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0.5;
  source.connect(analyser);
  const bins = new Uint8Array(analyser.frequencyBinCount);
  const hz = ctx.sampleRate / analyser.fftSize;
  const lo = Math.max(1, Math.round(40 / hz));
  const hi = Math.round(900 / hz);

  let level = 0;
  return {
    /** 부드럽게 따라가는 소리 크기 0..1 */
    read(dt) {
      analyser.getByteFrequencyData(bins);
      let sum = 0;
      for (let i = lo; i <= hi; i++) sum += bins[i];
      const raw = Math.max(0, sum / ((hi - lo + 1) * 255) - 0.08) * 1.8; // 잔잔한 방 소음은 빼고
      const k = raw > level ? 1 - Math.exp(-dt * 30) : 1 - Math.exp(-dt * 4); // 빨리 오르고 천천히 가라앉음
      level += (Math.min(raw, 1) - level) * k;
      return level;
    },
    close() {
      stream.getTracks().forEach((t) => t.stop());
      ctx.close();
    },
  };
}
