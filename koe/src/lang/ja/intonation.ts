// 日本語(東京ことば)の高さの流れを、藤崎モデルの指令として組み立てる。
//
// - 句の指令: 区切り(、。?)ごとに 1 つ。声が上がってから、ゆっくり下がっていく
// - アクセントの指令: アクセント句ごとに 1 つ。1 型以外は 2 拍目から高くなり、核の拍の終わりで下がる。平板型は句の終わりまで高い
// - ダウンステップ(カタセシス): 核のある句のあとでは、次の句の山が低くなる
// - 平叙文の終わりは、終わりの 2〜3 拍にかけて下がる(文末の下降)
// - 疑問文: 最後の拍で上がる。文末の「ね」「よ」は軽く上がる。「！」は幅を広く
// - 子音による小さなゆれ(マイクロプロソディ): 無声子音のあとの母音は少し高く始まり、有声の阻害音のあとは少し低い
//
// 数値は勘で決めず、人の声で学習した合成音声の高さの流れに合わせて決めた(下の JA_INTONATION、scripts/intonation/)。

import type { Mora } from './kana';
import { parse } from './kana';
import { accentPhrases, type AccentPhrase } from './accent';
import type { PhraseCmd, AccentCmd, MicroCmd } from '../../prosody';

export interface MoraTiming {
  /** 拍の始まりと終わり(秒) */
  start: number;
  end: number;
  /** 母音が始まる時刻(子音のない拍では start) */
  vowelOn: number;
}

export interface JaProsody {
  fb: number;
  phrases: PhraseCmd[];
  accents: AccentCmd[];
  micro: MicroCmd[];
  aps: AccentPhrase[];
  alpha: number;
  beta: number;
  gamma: number;
}

/**
 * 抑揚の数値。人の声で学習した合成音声(Open JTalk の HTS 音声 nitech_jp_atr503_m001。ATR 503 文の男性話者の録音から学習)が
 * 80 文を読んだときの拍ごとの高さに、50 文で合わせ、残りの 30 文で確かめた(scripts/intonation/ を参照)。
 * 対数の単位(1 で約 17 半音)。疑問・「ね」「よ」・「！」はお手本が学習していないので、文献の値のまま。
 */
export const JA_INTONATION = {
  fbSt: 6,
  // 藤崎モデルの応答の速さ(句の指令 α /秒、アクセントの指令 β /秒、上限 γ)
  alpha: 3.57, beta: 21.1, gamma: 1.0,
  // 句の指令: 文のはじめ、読点のあと。句が始まるどれだけ前に出すか(秒)
  apStart: 0.172, apComma: 0.192, t0Lead: 0.24,
  // アクセントの指令: 大きさ、平板型・1 型での倍率、ダウンステップ(核のある句のあとの山の縮み)と下限
  aa: 0.352, heiban: 1.0, aa1: 1.3, downstep: 0.857, dsFloor: 0.4,
  // アクセントの指令の時刻(秒、拍の境目からのずれ)
  t1Type1: -0.021, t2Type1: -0.007, t1Rise: -0.042, t1RiseH: -0.07, t2Nuc: -0.002, t2Heiban: -0.03,
  // 平叙文の終わりの下がり: 終わりの finSpan 秒にかけて
  finAa: -0.158, finSpan: 0.634, finT2: 0.2,
  // 疑問の上がり、「ね」「よ」、「！」の幅
  qAa: 0.55, qT1: -0.02, neAa: 0.3, yoAa: 0.2, excl: 1.3,
  // 子音による小さなゆれ
  microUp: 0.045, microDown: -0.035,
};
export type JaIntonationParams = typeof JA_INTONATION;

const VOICELESS = new Set(['k', 's', 'sh', 't', 'ch', 'ts', 'h', 'hy', 'f', 'p', 'ky', 'py']);
const VOICED_OBS = new Set(['g', 'z', 'j', 'd', 'b', 'gy', 'by']);

/** pitchHz: 話す声の高さの目安(句の山のあたり) */
export function japaneseProsody(
  morae: Mora[], tm: MoraTiming[], pitchHz: number,
  opt: { aps?: AccentPhrase[]; params?: Partial<JaIntonationParams> } = {},
): JaProsody {
  const P = { ...JA_INTONATION, ...opt.params };
  const aps = opt.aps ?? accentPhrases(morae, parse);
  // 声の下限(基底周波数)
  const fb = pitchHz * Math.pow(2, -P.fbSt / 12);
  const phrases: PhraseCmd[] = [];
  const accents: AccentCmd[] = [];
  const micro: MicroCmd[] = [];

  // 区切りの一続き(イントネーション句)ごとに
  let i = 0;
  let sentenceStart = true;
  while (i < morae.length) {
    if (morae[i].kind === 'pause') {
      sentenceStart = morae[i].end !== undefined;
      i++;
      continue;
    }
    let j = i;
    while (j < morae.length && morae[j].kind !== 'pause') j++;
    const ipStart = tm[i].start;
    // 文の終わり方(「！」なら声の幅を広げる)
    const lastM = morae[j - 1];
    const endKind = j < morae.length ? morae[j].end : lastM.end;
    const excl = endKind === 'exclaim' || lastM.end === 'exclaim' ? P.excl : 1;
    phrases.push({ t0: ipStart - P.t0Lead, ap: (sentenceStart ? P.apStart : P.apComma) * excl });
    sentenceStart = false;

    // この句に入るアクセント句
    let level = 1;
    for (const ap of aps.filter((a) => a.start >= i && a.end <= j)) {
      const n = ap.end - ap.start;
      const first = ap.start;
      const aa = P.aa * level * excl;
      if (ap.type === 1) {
        accents.push({ t1: tm[first].start + P.t1Type1, t2: tm[first].end + P.t2Type1, aa: aa * P.aa1 });
      } else if (n >= 2) {
        // 1 拍目が「ん」「ー」「っ」を含む重い音節なら、1 拍目の途中から上がる
        const heavy = morae[first + 1].kind !== 'cv';
        const t1 = heavy ? (tm[first].start + tm[first].end) / 2 : tm[first + 1].start + (ap.type === 0 ? P.t1RiseH : P.t1Rise);
        const last = ap.type === 0 ? ap.end - 1 : first + ap.type - 1;
        const t2 = ap.type === 0 ? tm[last].end + P.t2Heiban : tm[last].end + P.t2Nuc;
        accents.push({ t1, t2, aa: ap.type === 0 ? aa * P.heiban : aa });
      }
      // 核のある句のあとは山が低くなる(ダウンステップ)。ただし低くなりすぎない
      if (ap.type > 0) level = Math.max(P.dsFloor, level * P.downstep);
    }

    // 文の終わり
    const lt = tm[j - 1];
    const fin = lastM.kana;
    if (endKind === 'question' || lastM.end === 'question') {
      accents.push({ t1: lt.vowelOn + P.qT1, t2: lt.end + 0.2, aa: P.qAa });
    } else if (j >= morae.length || endKind) {
      if (fin === 'ね') accents.push({ t1: lt.start, t2: lt.end + 0.08, aa: P.neAa }); // 同意を求める軽い上がり
      else if (fin === 'よ') accents.push({ t1: lt.start + 0.02, t2: lt.end + 0.08, aa: P.yoAa }); // 知らせる「よ」
      else accents.push({ t1: Math.max(ipStart, lt.end - P.finSpan), t2: lt.end + P.finT2, aa: P.finAa * excl }); // 文末の下がり(終わりの 2 拍ほど)
    }
    i = j;
  }

  // 子音による小さなゆれ
  for (let k = 0; k < morae.length; k++) {
    const m = morae[k];
    if (m.kind !== 'cv' || m.devoiced) continue;
    if (VOICELESS.has(m.c)) micro.push({ t: tm[k].vowelOn, amount: P.microUp, decay: 0.035 });
    else if (VOICED_OBS.has(m.c)) micro.push({ t: tm[k].start, amount: P.microDown, decay: 0.05 });
  }
  return { fb, phrases, accents, micro, aps, alpha: P.alpha, beta: P.beta, gamma: P.gamma };
}
