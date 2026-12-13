// 日本語の拍の長さ(時間長モデル)。
//
// 日本語は「拍(モーラ)ごとにだいたい同じ長さ」で話すが、機械のように全部同じではない。
// 実測(Port, Dalby & O'Dell 1987、Campbell & Sagisaka 1991、匂坂・東倉 1984 の規則による時間長制御)では:
// - 母音にはそれぞれ固有の長さがある(「あ」は長く、「い・う」は短い)
// - 子音が長い拍(さ・しゃ・つ など)は、そのぶん母音が縮むが、縮むのは子音の長さの一部だけ(部分的な補償)。
//   だから「さ」の拍は「ら」の拍より長い
// - 句の中ほどは少し速く、句の終わりはのびる(句末伸長)
// - 無声化した母音は短い
// - 同じ文を同じ人が言っても、拍の長さは数 % ずつばらつく(運動のゆらぎ)
// ここでは、子音の長さは調音の側(閉鎖・摩擦の時間)で決まり、このモジュールは母音の長さを返す。

import type { Mora, Vowel } from './kana';

/** 母音の固有の長さ(秒、ふつうの速さ) */
const V_INTRINSIC: Record<Vowel, number> = { a: 0.088, e: 0.082, o: 0.084, i: 0.07, u: 0.066 };
/** 子音の長さの平均(これより長い子音のぶん、母音を縮める) */
const C_MEAN = 0.055;
/** 補償の強さ: 子音が 10 ms 長いと母音は 4 ms 縮む */
const COMP = 0.4;

export interface DurationContext {
  /** 句の中で何拍目か(0 から)と、句の拍の数 */
  pos: number;
  count: number;
  /** 句の最後の拍か。疑問なら 'question' */
  final: false | 'statement' | 'question';
  /** 話す速さ(1 = ふつう) */
  speed: number;
  /** ばらつき用の 0..1 の数(同じ文なら毎回同じになるように、文字から決める) */
  jitter: number;
}

/** 子音のあとの母音の長さ(秒)。consDur は、拍の始まりから母音が始まるまでの時間 */
export function vowelDuration(m: Mora, consDur: number, ctx: DurationContext): number {
  const v = m.kind === 'cv' ? m.v : 'a';
  let d = V_INTRINSIC[v] - COMP * (consDur - C_MEAN);
  // 句の中ほどは速くなる(長い句ほど)
  if (ctx.count >= 4) d *= 1 - 0.1 * Math.sin((Math.PI * (ctx.pos + 0.5)) / ctx.count);
  if (m.devoiced) d *= 0.85;
  if (ctx.final === 'statement') d = d * 1.5 + 0.02;
  else if (ctx.final === 'question') d = d * 1.8 + 0.04;
  // ばらつき(標準偏差 5% ほど)
  d *= 1 + (ctx.jitter - 0.5) * 0.17;
  return Math.max(0.035, d / ctx.speed);
}

/** 「ん」「っ」「ー」の拍の長さ(秒) */
export function specialMoraDuration(kind: 'N' | 'Q' | 'long', ctx: DurationContext): number {
  // 人の声の実測に合わせて、ふつうの拍(約 130 ms)の 3 分の 2 ほど
  let d = kind === 'N' ? 0.085 : kind === 'Q' ? 0.095 : 0.088;
  if (ctx.final === 'statement') d *= 1.3;
  else if (ctx.final === 'question') d *= 1.6;
  d *= 1 + (ctx.jitter - 0.5) * 0.12;
  return d / ctx.speed;
}

/** 文字から決まる 0..1 の数(同じ文なら同じ揺れ方をする) */
export function hashJitter(seed: number, i: number): number {
  let h = (seed ^ Math.imul(i + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
