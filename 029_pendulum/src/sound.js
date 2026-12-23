// 추가 한가운데를 지날 때 내는 맑은 음. 버튼을 눌렀을 때만 켭니다.
const SCALE = [0, 2, 4, 7, 9]; // 오음계라 어떤 음이 겹쳐도 어울림

export function createChimes() {
  const ctx = new AudioContext();
  const out = ctx.createGain();
  out.gain.value = 0.5;
  // 짧은 메아리로 공간감을 줌
  const delay = ctx.createDelay(1);
  delay.delayTime.value = 0.31;
  const back = ctx.createGain();
  back.gain.value = 0.32;
  out.connect(ctx.destination);
  out.connect(delay).connect(back).connect(delay);
  back.connect(ctx.destination);
  return {
    /** i번째 추의 음. pan: -1 왼쪽 .. 1 오른쪽 */
    play(i, level = 1) {
      const f = 196 * 2 ** (Math.floor(i / 5) + SCALE[i % 5] / 12);
      const t = ctx.currentTime;
      for (const [ratio, gain, decay] of [[1, 0.09, 1.3], [2.01, 0.025, 0.6]]) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.frequency.value = f * ratio;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(gain * level, t + 0.006);
        g.gain.exponentialRampToValueAtTime(1e-4, t + decay);
        osc.connect(g).connect(out);
        osc.start(t);
        osc.stop(t + decay);
      }
    },
    close: () => ctx.close(),
  };
}
