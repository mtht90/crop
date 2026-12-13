// 調音モデル: 舌・あご・唇・軟口蓋・声帯の「構え」から、声道の断面積の並びを作る。
//
// 母音の構え(VowelP)
//   X    舌がいちばん盛り上がる場所(のど 0 〜 唇 1 の割合)
//   D    そこでの舌と天井(口蓋・咽頭の壁)のすき間の断面積 cm^2
//   W    舌の盛り上がりの長さ(声道の長さに対する割合)
//   back 舌より奥(のど側)の空間の広さ cm^2(舌の根元が前に出ると広がる)
//   jaw  あごの開き 0..1(舌より前の口の空間の広さが変わる)
//   lip  唇の開きの断面積 cm^2(すぼめると小さくなる)
// 子音は、母音の構えの上に「ある場所をせばめる/閉じる」動き(Gesture)を重ねて作る(Öhman・Story の考え方)。

import { DX } from './tract';

export type Vowel = 'a' | 'i' | 'u' | 'e' | 'o';
export type VowelP = { X: number; D: number; W: number; back: number; jaw: number; lip: number };

/**
 * 日本語の母音の構え。値は scripts/fit-vowels.ts で、男性の声道(約 17.5 cm)の共鳴が
 * 日本語の母音の測定値(F1〜F3)に合うように探したもの。
 */
export const VOWELS: Record<Vowel, VowelP> = {
  a: { X: 0.383, D: 0.945, W: 0.219, back: 0.8, jaw: 1, lip: 7 }, // 727/1196/2509 Hz(目標 750/1200/2600)
  i: { X: 0.662, D: 0.261, W: 0.35, back: 4, jaw: 0.209, lip: 4 }, // 285/2153/2738(290/2250/3000)
  u: { X: 0.609, D: 0.374, W: 0.143, back: 4.414, jaw: 0.334, lip: 1.063 }, // 330/1350/2400(330/1350/2400)
  e: { X: 0.679, D: 1.034, W: 0.243, back: 3, jaw: 0.6, lip: 5 }, // 452/1824/2469(470/1950/2600)
  o: { X: 0.398, D: 0.255, W: 0.287, back: 1.727, jaw: 0.657, lip: 0.54 }, // 480/800/2600(480/800/2600)
};
/** 力を抜いたときの構え(ほぼ一様な管) */
export const NEUTRAL: VowelP = { X: 0.55, D: 2.6, W: 0.17, back: 3.0, jaw: 0.3, lip: 2.4 };

/** 母音の構えから断面積の並び(のど→唇、管 n 本)を作る */
export function vowelArea(p: VowelP, n: number, out: Float64Array = new Float64Array(n)): Float64Array {
  const L = n * DX;
  const xc = p.X * L;
  const W = p.W * L; // 舌の盛り上がりの長さ
  const front = 1.2 + 6.5 * p.jaw; // 舌より前の空間の広さ
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * DX;
    // 舌の前後で空間の広さが変わる(なめらかにつなぐ)
    const s = 1 / (1 + Math.exp(-(x - xc) / (0.06 * L)));
    const amax = p.back * (1 - s) + front * s;
    let a = amax - (amax - p.D) * Math.exp(-(((x - xc) / W) ** 2));
    // 喉頭の出口(声帯のすぐ上の細い管、約 2 cm)
    if (x < 2.4) {
      const k = Math.min(1, Math.max(0, (x - 1.6) / 0.8));
      a = 1.4 * (1 - k) + a * k;
    }
    // 唇(最後の約 1 cm)
    const fromLip = L - x;
    if (fromLip < 1.6) {
      const k = Math.min(1, Math.max(0, (1.6 - fromLip) / 0.8));
      a = a * (1 - k) + p.lip * k;
    }
    out[i] = Math.max(0.05, a);
  }
  return out;
}

/** 二つの構えの間 */
export function mixVowel(a: VowelP, b: VowelP, t: number): VowelP {
  return {
    X: a.X + (b.X - a.X) * t,
    D: a.D + (b.D - a.D) * t,
    W: a.W + (b.W - a.W) * t,
    back: a.back + (b.back - a.back) * t,
    jaw: a.jaw + (b.jaw - a.jaw) * t,
    lip: a.lip + (b.lip - a.lip) * t,
  };
}

/** 子音のせばめ: 唇からの距離 at(cm)の場所を、断面積 area まで、幅 width(cm)でせばめる。w は 0..1 の効き具合 */
export interface Gesture { at: number; area: number; width: number; w: number }

export function applyGesture(A: Float64Array, g: Gesture) {
  if (g.w <= 0.001) return;
  const n = A.length;
  const L = n * DX;
  const xc = L - g.at;
  const ic = Math.min(n - 1, Math.max(0, Math.floor(xc / DX)));
  const a0 = A[ic];
  if (g.area >= a0) return;
  const depth = (1 - g.area / a0) * g.w; // その場所で何割せばめるか
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * DX;
    const e = Math.exp(-(((x - xc) / g.width) ** 2));
    // 中心から幅の内側はしっかり、外側はなだらかに
    const m = Math.min(1, e * 1.25);
    A[i] = Math.max(0, A[i] * (1 - depth * m));
  }
}

/** 断面積(cm^2)から、舌と天井のすき間の距離(cm)へ(Sundberg ほかの換算 A = 1.6 d^1.5 の逆) */
export const areaToGap = (a: number) => Math.pow(Math.max(a, 0) / 1.6, 1 / 1.5);
