// 日本語の文 → 読みとアクセントを書きこんだカタカナ(kana.ts の parse にわたす形)。
// 漢字かなまじり文を形態素解析し(morph.ts)、Open JTalk のアクセント規則(njd.ts)でアクセント句と核を決める。
// 文の中に ' ＼ / の書きこみがあれば、書いた人の指定を優先して、解析はしない。

import { JaDict } from './morph';
import { accentPhrasesFromTokens, toMarkedKana } from './njd';

const MARKS = /['’\\＼/／|｜#＃]/;

let dictPromise: Promise<JaDict> | null = null;
/** 辞書を読みこむ(最初の 1 回だけ。数 MB あるので、使うときに読む) */
export function loadJaDict(url: string): Promise<JaDict> {
  if (!dictPromise) dictPromise = JaDict.load(url).catch((e) => { dictPromise = null; throw e; });
  return dictPromise;
}

export interface Reading {
  /** parse にわたす文 */
  text: string;
  /** 辞書で読んだか(false なら、書かれたかなをそのまま読む) */
  analyzed: boolean;
  /** 読めなかった字(辞書にない漢字など) */
  unknown: string[];
}

export function readJapanese(text: string, dict: JaDict | null): Reading {
  if (!dict || MARKS.test(text)) return { text, analyzed: false, unknown: [] };
  const tokens = dict.analyze(text);
  const unknown = tokens.filter((t) => t.unknown && !t.pron && t.pos !== '記号').map((t) => t.surface);
  return { text: toMarkedKana(accentPhrasesFromTokens(tokens)), analyzed: true, unknown };
}
