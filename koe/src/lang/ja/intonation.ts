// 日本語(東京ことば)の高さの流れを、藤崎モデルの指令として組み立てる。
//
// - 句の指令: 区切り(、。?)ごとに 1 つ。文のはじめが大きく、読点のあとは小さい
// - アクセントの指令: アクセント句ごとに 1 つ。1 型以外は 2 拍目から高くなり、核の拍の終わりで下がる。平板型は句の終わりまで高い
// - ダウンステップ(カタセシス): 核のある句のあとでは、次の句の山が低くなる
// - 読点のない文の切れ目(「〜は」「〜て」のあと)でも、小さな句の指令で高さを少し立て直す(藤崎・広瀬 1984 の分析)
// - 疑問文: 最後の拍で上がる。平叙文の終わりは少し下がる(文末の下降)。文末の「ね」「よ」は軽く上がる。「！」は幅を広く
// - 子音による小さなゆれ(マイクロプロソディ): 無声子音のあとの母音は少し高く始まり、有声の阻害音のあとは少し低い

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
}

const VOICELESS = new Set(['k', 's', 'sh', 't', 'ch', 'ts', 'h', 'hy', 'f', 'p', 'ky', 'py']);
const VOICED_OBS = new Set(['g', 'z', 'j', 'd', 'b', 'gy', 'by']);

/** pitchHz: 話す声の高さの目安(句の山のあたり) */
export function japaneseProsody(morae: Mora[], tm: MoraTiming[], pitchHz: number, opt: { aps?: AccentPhrase[] } = {}): JaProsody {
  const aps = opt.aps ?? accentPhrases(morae, parse);
  // 声の下限(基底周波数)は、ふだんの高さより 6 半音ほど下
  const fb = pitchHz * Math.pow(2, -6 / 12);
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
    const excl = endKind === 'exclaim' || lastM.end === 'exclaim' ? 1.3 : 1;
    phrases.push({ t0: ipStart - 0.18, ap: (sentenceStart ? 0.42 : 0.26) * excl });
    sentenceStart = false;

    // この句に入るアクセント句
    let level = 1;
    for (const ap of aps.filter((a) => a.start >= i && a.end <= j)) {
      const n = ap.end - ap.start;
      const first = ap.start;
      // 読点のない文の切れ目: 小さな句の指令と、ダウンステップの一部の立て直し
      if (first > i && morae[first].minorPhrase) {
        phrases.push({ t0: tm[first].start - 0.16, ap: 0.17 * excl });
        level = Math.max(level, 0.82);
      }
      const aa = 0.42 * level * excl;
      if (ap.type === 1) {
        accents.push({ t1: tm[first].start - 0.05, t2: tm[first].end - 0.04, aa });
      } else if (n >= 2) {
        // 1 拍目が「ん」「ー」「っ」を含む重い音節なら、1 拍目の途中から上がる
        const heavy = morae[first + 1].kind !== 'cv';
        const t1 = heavy ? (tm[first].start + tm[first].end) / 2 : tm[first + 1].start - 0.04;
        const last = ap.type === 0 ? ap.end - 1 : first + ap.type - 1;
        const t2 = ap.type === 0 ? tm[last].end + 0.02 : tm[last].end - 0.04;
        accents.push({ t1, t2, aa: ap.type === 0 ? aa * 0.85 : aa });
      }
      // 核のある句のあとは山が低くなる(ダウンステップ)。ただし低くなりすぎない
      if (ap.type > 0) level = Math.max(0.4, level * 0.72);
    }

    // 文の終わり
    const lt = tm[j - 1];
    const fin = lastM.kana;
    if (endKind === 'question' || lastM.end === 'question') {
      accents.push({ t1: lt.vowelOn - 0.02, t2: lt.end + 0.2, aa: 0.75 });
    } else if (j >= morae.length || endKind) {
      if (fin === 'ね') accents.push({ t1: lt.start, t2: lt.end + 0.08, aa: 0.34 }); // 同意を求める軽い上がり
      else if (fin === 'よ') accents.push({ t1: lt.start + 0.02, t2: lt.end + 0.08, aa: 0.2 }); // 知らせる「よ」
      else accents.push({ t1: lt.vowelOn + 0.3 * (lt.end - lt.vowelOn), t2: lt.end + 0.2, aa: -0.08 * excl }); // 文末の下がり
    }
    i = j;
  }

  // 子音による小さなゆれ
  for (let k = 0; k < morae.length; k++) {
    const m = morae[k];
    if (m.kind !== 'cv' || m.devoiced) continue;
    if (VOICELESS.has(m.c)) micro.push({ t: tm[k].vowelOn, amount: 0.045, decay: 0.035 });
    else if (VOICED_OBS.has(m.c)) micro.push({ t: tm[k].start, amount: -0.035, decay: 0.05 });
  }
  return { fb, phrases, accents, micro, aps };
}
