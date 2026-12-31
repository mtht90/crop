// 品種改良のしくみ。ひもは3組、1本に粒が2つ(上と下)。どの粒が何をするかは、作物ごとにちがう
import { tr } from './lang';

/** 株の持っている粒。12けたの2進数で、下の6つが1本目のひも、上の6つが2本目 */
export type Gene = number;
/** 粒の役目。0 のび / 1 日なた好き / 2 厚い皮 / 3 水ため / 4 休み芽 / 5 まとめ役 */
/** 黒板に書く名前と効き目、チョークの色 */
export const ROLES: [string, string, string][] = [[tr('のび'), tr('早さ+1ずつ　背が高い'), '#c8f06a'], [tr('日なた好き'), tr('早さ+2　長もち−1　葉が黄緑'), '#f0e35a'], [tr('厚い皮'), tr('2本で 長もち+2　早さ−2　色が濃い'), '#ffa184'], [tr('水ため'), tr('長もち+1ずつ'), '#7fe6cc'], [tr('休み芽'), tr('長もち+1　早さ−1　葉が青緑'), '#8cc8ff'], [tr('まとめ役'), tr('2本で「−」が全部消える'), '#ffc879']];
/** となりの粒が、別々に伝わる確率(ひもごと) */
const SPLIT = [0.15, 0.25, 0.35];
/** 早さ 0〜5 で、育つ時間が何倍になるか / 長もち 0〜5 で、とれたてでいる時間が何倍になるか */
export const QUICK = [1, 0.92, 0.84, 0.76, 0.68, 0.6], LAST = [1, 1.4, 1.8, 2.3, 2.9, 3.5];
/** 2本とも持っていないと効かない役目か */
export const both = (role: number) => role === 2 || role === 5;

const bit = (g: Gene, line: number, i: number) => (g >> (line * 6 + i)) & 1;
/** 場所 i の粒の数(0〜2) */
export const count = (g: Gene, i: number) => bit(g, 0, i) + bit(g, 1, i);
/** その粒が効いているか */
export const has = (g: Gene, i: number, role: number) => count(g, i) >= (both(role) ? 2 : 1);
/** 2本のひもが同じか。同じなら、子も親と同じに育つ */
export const pure = (g: Gene) => (g & 63) === g >> 6;
/** 早さと長もち(どちらも 0〜5)。at: 役目 → 粒の場所 */
export function result(g: Gene, at: number[]): [number, number] {
  const n = count(g, at[0]), sun = count(g, at[1]) > 0, skin = count(g, at[2]) === 2, water = count(g, at[3]), nap = count(g, at[4]) > 0, calm = count(g, at[5]) === 2;
  let e = n + (sun ? 2 : 0) + (n === 2 && sun ? 1 : 0), l = water + (skin ? 2 : 0) + (nap ? 1 : 0); if (!calm) { if (skin) e -= 2; if (nap) e--; if (sun) l--; }
  return [Math.max(0, e), Math.max(0, l)];
}
/** 見た目。h: 背の高さ 0〜2 / c: 葉の色 0 ふつう 1 黄緑 2 青緑 / k: 根や実の色が濃い */
export type Look = { h: number; c: number; k: number };
export function look(g: Gene, at: number[]): Look { const sun = count(g, at[1]) > 0, nap = count(g, at[4]) > 0; return { h: count(g, at[0]), c: sun === nap ? 0 : sun ? 1 : 2, k: count(g, at[2]) === 2 ? 1 : 0 }; }
/** 親から子へわたす、ひも1本ずつ */
function half(g: Gene, rnd: () => number) { let o = 0; for (let s = 0; s < 3; s++) { let h = rnd() < 0.5 ? 0 : 1; o |= bit(g, h, s * 2) << (s * 2); if (rnd() < SPLIT[s]) h ^= 1; o |= bit(g, h, s * 2 + 1) << (s * 2 + 1); } return o; }
export const child = (a: Gene, b: Gene, rnd = Math.random): Gene => half(a, rnd) | (half(b, rnd) << 6);
/** 畑で見つかる変わり株。lack: まだあまり持っていない粒の場所(出やすくする) */
export function wild(lack: number[], rnd = Math.random): Gene { let g = 0; for (let n = 0; n < 2; n++) { const i = lack.length && rnd() < 0.7 ? lack[Math.floor(rnd() * lack.length)] : Math.floor(rnd() * 6); g |= rnd() < 0.55 ? 65 << i : 1 << (i + (rnd() < 0.5 ? 0 : 6)); } return g; }
/** 役目の並びを、まぜて決める */
export function shuffle(rnd = Math.random) { const l = [0, 1, 2, 3, 4, 5]; for (let i = 5; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; }

/** 温室にある1株。id: 通し番号 / c: 作物 / seen: 顕微鏡で見た / t: 育ちはじめた時刻(-1 なら、もう育ちきっている) */
export type Plant = { id: number; c: number; g: Gene; seen: boolean; t: number };
/** 自分の品種。name: 早さ5・長もち5の株につけた名前 */
export type Breed = { g: Gene; name: string };
/** 黒板の線。0 なし / 1 答え合わせを待っている / 2 正しい / 3 ちがった / 4 株が足りない */
export type Mark = 0 | 1 | 2 | 3 | 4;
export type Lab = {
  /** 作物ごとの、役目 → 粒の場所 */ at: number[][];
  /** 鉢と、まんなかの花だん */ pots: (Plant | null)[]; bed: Plant[]; /** 花だんの、はじめの株の番号と、まいた数(場所がずれないように) */ first: number; beds: number;
  /** きょうかけ合わせた組(粒と作物) */ pairs: [number, Gene, Gene][];
  /** 調べおわった株の粒(作物ごと)。線の答え合わせに使う */ log: Gene[][];
  /** 黒板の線。粒の場所 → 役目(-1 はなし)と、その印 / きょう引いた線の数 */ guess: number[][]; mark: Mark[][]; drawn: number;
  /** まいている品種と、あすの朝からまく品種 */ breed: (Breed | null)[]; next: (Breed | null)[];
  /** 畑の変わり株 [株の番号, 粒] */ odd: Map<number, Gene>;
  /** つぎの通し番号 */ id: number; /** いままで調べた株の番号 */ done: Set<number>; /** 前の農場から持ってきた苗 */ carry: Plant | null;
};
export const POTS = 12;
export const newLab = (n: number): Lab => ({ at: Array.from({ length: n }, () => shuffle()), pots: Array(POTS).fill(null), bed: [], first: 0, beds: 0, pairs: [], log: Array.from({ length: n }, () => []), guess: Array.from({ length: n }, () => Array(6).fill(-1)), mark: Array.from({ length: n }, () => Array(6).fill(0)), drawn: 0, breed: Array(n).fill(null), next: Array(n).fill(null), odd: new Map(), id: 1, done: new Set(), carry: null });
/** 線1本の答え合わせ。効いている株と、効いていない株が3つずつ要る */
export function check(log: Gene[], i: number, role: number, at: number[]): Mark { let a = 0; for (const g of log) if (has(g, i, role)) a++; return Math.min(a, log.length - a) < 3 ? 4 : at[role] === i ? 2 : 3; }
