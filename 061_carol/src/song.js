// 고요한 밤 (프란츠 그루버, 1818). 6/8박자 열두 마디. 길이의 단위는 8분음표, 음은 C장조 기준
const BARS = [
  [['G4', 1.5], ['A4', 0.5], ['G4', 1], ['E4', 3]],
  [['G4', 1.5], ['A4', 0.5], ['G4', 1], ['E4', 3]],
  [['D5', 2], ['D5', 1], ['B4', 3]],
  [['C5', 2], ['C5', 1], ['G4', 3]],
  [['A4', 2], ['A4', 1], ['C5', 1.5], ['B4', 0.5], ['A4', 1]],
  [['G4', 1.5], ['A4', 0.5], ['G4', 1], ['E4', 3]],
  [['A4', 2], ['A4', 1], ['C5', 1.5], ['B4', 0.5], ['A4', 1]],
  [['G4', 1.5], ['A4', 0.5], ['G4', 1], ['E4', 3]],
  [['D5', 2], ['D5', 1], ['F5', 1.5], ['D5', 0.5], ['B4', 1]],
  [['C5', 3], ['E5', 3]],
  [['C5', 1.5], ['G4', 0.5], ['E4', 1], ['G4', 1.5], ['F4', 0.5], ['D4', 1]],
  [['C4', 6]],
];
const C = ['C3', 'G3', 'E4', 'C4', 'G3', 'E3'];
const F = ['F3', 'C4', 'A3', 'F3', 'C4', 'A3'];
const G = ['G3', 'D4', 'F4', 'B3', 'D4', 'F3'];
const HARMONY = [C, C, G, C, F, C, F, C, G, C, ['C3', 'G3', 'E4', 'G3', 'B3', 'F3'], ['C3', 'G3', 'C4', 'E4', 'G4', 'C5']];

const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const midi = (name) => STEP[name[0]] + 12 * (Number(name[1]) + 1);

// 태엽이 풀리듯 끝으로 갈수록 느려짐
const eighth = (bar) => (bar < 9 ? 0.5 : bar === 9 ? 0.53 : bar === 10 ? 0.6 : 0.72);

export const melody = []; // { t, dur, midi }
export const chords = [];
let t = 1.2;
BARS.forEach((bar, b) => {
  const e = eighth(b);
  let at = 0;
  for (const [name, len] of bar) {
    melody.push({ t: t + at * e, dur: len * e, midi: midi(name), beat: b * 6 + at });
    at += len;
  }
  HARMONY[b].forEach((name, i) => chords.push({ t: t + i * e, midi: midi(name) }));
  t += 6 * e;
});
export const lastNote = melody.at(-1).t;
export const total = lastNote + 9; // 마지막 음 뒤에 밤이 번지는 시간
