// 열두 달의 물감과 한 줄 글
import { pigment } from './tree.js';

const KEYS = { // 달: 하늘, 먼 산, 앞산, 땅
  0: ['#a9b9ca', '#93a4b8', '#b4c0cd', '#dfe6ee'], 1.5: ['#b9c6d2', '#9dadbb', '#b5bdc4', '#dcdfdf'], 2.6: ['#c8d9e2', '#a3b4b4', '#b3b99b', '#cdbf92'],
  3.6: ['#bfdfe6', '#9fbdae', '#a9bf82', '#b4c46c'], 5: ['#a5d3e2', '#86b2a4', '#8fb36c', '#93b456'], 6.5: ['#86bfda', '#6c9f98', '#6f9d5c', '#769f4b'],
  7.6: ['#78b5d6', '#64978f', '#6a9455', '#80a04b'], 8.7: ['#8cc0da', '#7f9d98', '#96a05c', '#b0a94e'], 9.6: ['#a3cbdc', '#a4919a', '#c18f56', '#cba650'],
  10.5: ['#d3d3cb', '#a89a9e', '#b39270', '#b9986a'], 11.1: ['#aeb7c4', '#8f98a8', '#a4a4a8', '#cfcdc8'], 11.6: ['#7f93ae', '#73859f', '#95a4b8', '#dde5ee'], 12: ['#768ba8', '#6d809b', '#91a1b7', '#dde5ee'],
};
const times = Object.keys(KEYS).map(Number).sort((a, b) => a - b);
const paint = Object.fromEntries(times.map((t) => [t, KEYS[t].map(pigment)]));
export function palette(m, out) {
  let i = 0;
  while (i < times.length - 2 && times[i + 1] < m) i++;
  const [a, b] = [times[i], times[i + 1]];
  const k = Math.min(1, Math.max(0, (m - a) / (b - a)));
  out.forEach((v, n) => v.fromArray(paint[a][n].map((c, j) => c + (paint[b][n][j] - c) * k)));
}
export const LINES = ['빈 가지에 눈이 쌓이고', '바람만 다녀가더니', '흙이 먼저 풀리고', '연둣빛이 번집니다', '감꽃이 피었다 지고', '그늘이 깊어지고', '풋감이 숨어 여물고', '볕을 오래 머금고', '초록이 저물어 가고', '온 나무가 익었습니다', '하나둘 내려놓고', '까치밥 하나를 남깁니다'];
export const NAMES = ['일월', '이월', '삼월', '사월', '오월', '유월', '칠월', '팔월', '구월', '시월', '십일월', '십이월'];
