// 東京ことばのアクセント。
//
// 単語ごとに「何拍目のあとで下がるか」(アクセント型)が決まっている。0 は下がらない(平板型)。
//   はし(箸) 1: ハ＼シ   はし(橋) 2: ハシ＼(が)   はし(端) 0: ハシ(が)
// アクセント句(単語 + 助詞など)の中では、1 拍目と 2 拍目の高さがちがい(1 型以外は 1 拍目が低い)、
// 核のある拍までが高く、そのあとは低い。句の中に核は一つだけ(最初のものが勝つ)。
// 漢字が読めないので、よく使う言葉の小さな辞書と、文の中の書きこみ(' ＼ で核、/ で句の切れ目)で決める。
// 値は NHK 日本語発音アクセント新辞典などの代表的な型。

import type { Mora } from './kana';

/** [読み, アクセント型] 。同じ読みで型がちがう語は、よく使う方を入れてある */
const WORDS: [string, number][] = [
  // あいさつ
  ['こんにちは', 0], ['こんばんは', 0], ['おはよう', 0], ['ありがとう', 2], ['さようなら', 4], ['すみません', 4],
  ['ごめんなさい', 4], ['はい', 1], ['いいえ', 3], ['どうぞ', 1], ['よろしく', 0], ['おねがいします', 6],
  ['いただきます', 5], ['ごちそうさま', 0], ['おやすみ', 0], ['もしもし', 1],
  // 人・代名詞
  ['わたし', 0], ['わたくし', 0], ['あなた', 2], ['ぼく', 1], ['きみ', 0], ['かれ', 1], ['かのじょ', 1], ['みんな', 3],
  ['ひと', 0], ['ともだち', 0], ['かぞく', 1], ['こども', 0], ['おとこ', 3], ['おんな', 3], ['せんせい', 3], ['がくせい', 0],
  ['はは', 1], ['ちち', 2], ['あに', 1], ['あね', 0], ['おかあさん', 2], ['おとうさん', 2],
  // 指示語・疑問語
  ['これ', 0], ['それ', 0], ['あれ', 0], ['どれ', 1], ['ここ', 0], ['そこ', 0], ['あそこ', 0], ['どこ', 1],
  ['なに', 1], ['なん', 1], ['だれ', 1], ['いつ', 1], ['どう', 1], ['なぜ', 1], ['どうして', 1], ['いくら', 1],
  // 時
  ['いま', 1], ['きょう', 1], ['あした', 3], ['きのう', 2], ['あさ', 1], ['ひる', 2], ['よる', 1], ['まいにち', 1],
  ['はる', 1], ['なつ', 2], ['あき', 1], ['ふゆ', 2], ['じかん', 0], ['とき', 2], ['ことし', 0], ['らいねん', 0],
  // 自然
  ['そら', 1], ['うみ', 1], ['やま', 2], ['かわ', 2], ['き', 1], ['はな', 2], ['みず', 0], ['あめ', 1], ['ゆき', 2],
  ['かぜ', 0], ['つき', 2], ['ほし', 0], ['たいよう', 1], ['てんき', 1], ['いぬ', 2], ['ねこ', 1], ['とり', 0],
  ['さかな', 0], ['かえる', 0], ['うま', 2], ['うし', 0], ['むし', 0], ['くも', 1],
  // 暮らし
  ['いえ', 2], ['うち', 0], ['へや', 2], ['まど', 1], ['ほん', 1], ['かみ', 2], ['くるま', 0], ['でんしゃ', 0],
  ['えき', 1], ['みち', 0], ['まち', 2], ['みせ', 2], ['がっこう', 0], ['かいしゃ', 0], ['しごと', 0], ['おかね', 0],
  ['でんわ', 0], ['てがみ', 0], ['しんぶん', 0], ['てれび', 1], ['ぱそこん', 0], ['こんぴゅーた', 3],
  // 食べもの
  ['ごはん', 1], ['ぱん', 1], ['らーめん', 1], ['すし', 2], ['にく', 2], ['やさい', 0], ['くだもの', 2],
  ['りんご', 0], ['みかん', 1], ['おちゃ', 0], ['こーひー', 3], ['みるく', 1], ['おかし', 2],
  // からだ・こころ
  ['からだ', 0], ['あたま', 3], ['かお', 0], ['め', 1], ['みみ', 2], ['はな', 2], ['くち', 0], ['て', 1], ['あし', 2],
  ['こえ', 1], ['こころ', 2], ['いのち', 1], ['ゆめ', 2], ['あい', 1], ['ひかり', 3], ['のど', 1], ['した', 2],
  // ことば・音
  ['にほん', 2], ['にっぽん', 3], ['にほんご', 0], ['えいご', 0], ['ことば', 3], ['うた', 2], ['おと', 2],
  ['おんがく', 1], ['いろ', 2], ['え', 1], ['なまえ', 0], ['からくり', 0], ['しくみ', 0],
  // 動詞(辞書形)
  ['いく', 0], ['くる', 1], ['する', 0], ['みる', 1], ['たべる', 2], ['のむ', 1], ['はなす', 2], ['きく', 0],
  ['よむ', 1], ['かく', 1], ['かう', 0], ['うたう', 0], ['あるく', 2], ['はしる', 2], ['ねる', 0], ['おきる', 2],
  ['わかる', 2], ['おもう', 2], ['つくる', 2], ['あう', 1], ['まつ', 1], ['しる', 0], ['いう', 0], ['なる', 1],
  ['ある', 1], ['いる', 0], ['あそぶ', 0], ['はたらく', 0], ['べんきょう', 0], ['しゃべる', 2],
  // 形容詞・副詞
  ['いい', 1], ['よい', 1], ['わるい', 2], ['おおきい', 3], ['ちいさい', 3], ['あたらしい', 4], ['ふるい', 2],
  ['たかい', 2], ['やすい', 2], ['ながい', 2], ['みじかい', 3], ['あつい', 2], ['さむい', 2], ['あたたかい', 4],
  ['すずしい', 3], ['おいしい', 0], ['たのしい', 3], ['うれしい', 3], ['あかるい', 0], ['くらい', 0], ['はやい', 2],
  ['おそい', 0], ['つよい', 2], ['よわい', 2], ['あかい', 0], ['あおい', 2], ['しろい', 2], ['くろい', 2],
  ['きれい', 1], ['すき', 2], ['きらい', 0], ['げんき', 1], ['しずか', 1], ['たいへん', 0],
  ['とても', 0], ['すこし', 2], ['もっと', 1], ['ちょっと', 1], ['いっしょに', 0], ['まだ', 1], ['ぜんぶ', 1],
  ['ほんとう', 0], ['たぶん', 1], ['きっと', 0], ['ゆっくり', 3],
];

/** 前の語にくっついてアクセント句を作るもの(助詞・助動詞)。型 0 は核を持たない */
const CLITICS: [string, number][] = [
  ['です', 1], ['ます', 1], ['でした', 1], ['ました', 1], ['ません', 3], ['でしょう', 3], ['ましょう', 3],
  ['から', 0], ['まで', 0], ['より', 0], ['けど', 0], ['けれど', 0], ['ので', 0], ['のに', 0], ['って', 0], ['だけ', 0],
  ['は', 0], ['が', 0], ['を', 0], ['に', 0], ['で', 0], ['と', 0], ['も', 0], ['の', 0], ['へ', 0], ['ね', 0], ['よ', 0],
  ['か', 0], ['な', 0], ['や', 0], ['だ', 0],
];

interface Entry { kana: string[]; type: number; clitic: boolean }
let dict: Entry[] | null = null;
type Parser = (text: string) => { morae: Mora[] };

/** 辞書の読みを拍に分けておく(拍の数え方を本文とそろえるため) */
function load(parse: Parser): Entry[] {
  if (dict) return dict;
  dict = [];
  for (const [w, t] of WORDS) dict.push({ kana: parse(w).morae.map((m) => m.kana), type: t, clitic: false });
  for (const [w, t] of CLITICS) dict.push({ kana: parse(w).morae.map((m) => m.kana), type: t, clitic: true });
  dict.sort((a, b) => b.kana.length - a.kana.length);
  return dict;
}

/** アクセント句: morae[start..end) と、句の中で何拍目のあとで下がるか(0 = 下がらない) */
export interface AccentPhrase { start: number; end: number; type: number }

/**
 * 区切り(、。など)で分かれた一続きごとに、語を辞書で探してアクセント句にまとめる。
 * 書きこみ(' ＼ /)があれば、それを優先する。助詞の「は」は「わ」と読むように直す。
 */
export function accentPhrases(morae: Mora[], parse: Parser): AccentPhrase[] {
  const d = load(parse);
  const out: AccentPhrase[] = [];
  let i = 0;
  while (i < morae.length) {
    if (morae[i].kind === 'pause') { i++; continue; }
    let j = i;
    while (j < morae.length && morae[j].kind !== 'pause') j++;
    out.push(...chunk(morae, i, j, d));
    i = j;
  }
  return out;
}

function chunk(morae: Mora[], s: number, e: number, d: Entry[]): AccentPhrase[] {
  // 書きこみ(/ や ')があれば、そのとおりに: / から / までを一つの句にし、' のある拍を核にする
  let marked = false;
  for (let k = s; k < e; k++) if (morae[k].apStart || morae[k].nucleus) marked = true;
  if (marked) {
    const out: AccentPhrase[] = [];
    let st = s;
    for (let k = s + 1; k <= e; k++) {
      if (k === e || morae[k].apStart) {
        let type = 0;
        for (let q = st; q < k; q++) if (morae[q].nucleus) { type = q - st + 1; break; }
        out.push({ start: st, end: k, type });
        st = k;
      }
    }
    // 句の終わりの 1 拍の「は」は助詞
    for (const p of out) { const m = morae[p.end - 1]; if (p.end - p.start > 1 && m.kana === 'は') m.c = 'w'; }
    return out;
  }
  // 1. 語に分ける(長いものから辞書と照らす。見つからない部分はひとかたまりの語にする)
  interface W { start: number; end: number; type: number; clitic: boolean; known: boolean }
  const words: W[] = [];
  let i = s;
  let unk = -1;
  const flushUnknown = (to: number) => {
    if (unk < 0) return;
    words.push({ start: unk, end: to, type: 0, clitic: false, known: false });
    unk = -1;
  };
  while (i < e) {
    let hit: Entry | null = null;
    {
      for (const en of d) {
        const L = en.kana.length;
        if (i + L > e) continue;
        // 助詞は、何かのうしろでなければ使わない(語の頭の「は」「が」などと取りちがえない)
        if (en.clitic && words.length === 0 && unk < 0) continue;
        let ok = true;
        for (let k = 0; k < L; k++) if (morae[i + k].kana !== en.kana[k] || (k > 0 && morae[i + k].apStart)) { ok = false; break; }
        if (!ok) continue;
        // 知らない語の 2 拍目までに出てくる 1 拍の助詞は、語の一部とみなす
        if (en.clitic && L === 1 && unk >= 0 && i - unk < 2) continue;
        hit = en;
        break;
      }
    }
    if (morae[i].apStart && unk >= 0) flushUnknown(i);
    if (hit) {
      flushUnknown(i);
      words.push({ start: i, end: i + hit.kana.length, type: hit.type, clitic: hit.clitic, known: true });
      i += hit.kana.length;
    } else {
      if (unk < 0) unk = i;
      i++;
    }
  }
  flushUnknown(e);

  // 2. 語 + うしろの助詞・助動詞をアクセント句にまとめる
  const phrases: AccentPhrase[] = [];
  let cur: AccentPhrase | null = null;
  for (const w of words) {
    const userBreak = morae[w.start].apStart;
    if (!cur || !w.clitic || userBreak) {
      if (cur) phrases.push(cur);
      cur = { start: w.start, end: w.end, type: w.type };
    } else {
      // 句にまだ核がなければ、助動詞の核(「です」の「で」など)がそのまま生きる
      if (cur.type === 0 && w.type > 0) cur.type = w.start - cur.start + w.type;
      cur.end = w.end;
    }
    // 助詞の「は」は「わ」
    if (w.clitic && w.end - w.start === 1 && morae[w.start].kana === 'は') morae[w.start].c = 'w';
  }
  if (cur) phrases.push(cur);

  // 3. 書きこまれた核があれば、それを使う
  for (const p of phrases) {
    for (let k = p.start; k < p.end; k++) if (morae[k].nucleus) { p.type = k - p.start + 1; break; }
  }
  return phrases;
}
