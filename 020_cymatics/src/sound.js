// 소리 — 버튼을 눌렀을 때만 켭니다. 내는 소리(순음)와 듣는 소리(마이크의 가장 센 음 높이)
import { MODES } from './plate.js';

/** 무늬 번호 → 음 높이(Hz). 실제 판처럼 무늬가 촘촘할수록 높음 */
export const pitchOf = (i) => 98 * Math.sqrt(MODES[i][0] ** 2 + MODES[i][1] ** 2) * 0.9;

export function createTone() {
  const ctx = new AudioContext();
  const out = ctx.createGain();
  out.gain.value = 0;
  out.connect(ctx.destination);
  const voices = [[1, 0.8], [2, 0.12], [3, 0.05]].map(([ratio, level]) => {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    g.gain.value = level;
    osc.connect(g).connect(out);
    osc.start();
    return { osc, ratio };
  });
  return {
    set(i, amp = 1) {
      const t = ctx.currentTime;
      for (const v of voices) v.osc.frequency.setTargetAtTime(pitchOf(i) * v.ratio, t, 0.08);
      out.gain.setTargetAtTime(0.11 * amp, t, 0.1);
    },
    close() {
      out.gain.setTargetAtTime(0, ctx.currentTime, 0.06);
      setTimeout(() => ctx.close(), 400);
    },
  };
}

export async function openMic() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  const ctx = new AudioContext();
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 4096;
  analyser.smoothingTimeConstant = 0.6;
  ctx.createMediaStreamSource(stream).connect(analyser);
  const bins = new Uint8Array(analyser.frequencyBinCount);
  const hz = ctx.sampleRate / analyser.fftSize;
  return {
    /** { level: 0..1, mode: 가장 센 음에 맞는 무늬 번호 } */
    read() {
      analyser.getByteFrequencyData(bins);
      let peak = 0;
      let at = 0;
      for (let i = Math.ceil(90 / hz); i < 1400 / hz; i++) if (bins[i] > peak) { peak = bins[i]; at = i; }
      const f = at * hz;
      let mode = 0;
      for (let i = 1; i < MODES.length; i++) if (Math.abs(Math.log(pitchOf(i) / f)) < Math.abs(Math.log(pitchOf(mode) / f))) mode = i;
      return { level: Math.max(0, peak / 255 - 0.35) / 0.65, mode };
    },
    close() {
      stream.getTracks().forEach((t) => t.stop());
      ctx.close();
    },
  };
}
