// 語の並び(形態素解析の結果)から、アクセント句とアクセント核を決める。
// Open JTalk(名古屋工業大学 HTS ワーキンググループ、修正 BSD ライセンス)の
// njd_set_accent_phrase(どこでアクセント句を切るか)と njd_set_accent_type(語がつながったときの核の位置)の規則を移したもの。
//
// - 付属語(助詞・助動詞)は前の語にくっつき、規則(F1〜F5)で句の核の位置を変える。例: 「です」は名詞のあと F2@1
//   (平板の名詞なら「です」の 1 拍目に核ができる: がっこうで＼す)
// - 名詞がつながると複合語になり、後ろの語の規則(C1〜C5)で核が決まる(にほん + ご → にほんご)
// - 副詞・接続詞・連体詞・記号は句を切る、など 18 の規則
// 結果は「'(核)と /(句の切れ目)を書きこんだカタカナ」にして、kana.ts の parse にわたす。

import type { Token } from './morph';
import { splitMora } from './morph';

interface Node extends Token { chain: number }

function prevPosRule(rule: string, prevPos: string): { rule: string; add: number } {
  // "名詞%F2@1/動詞%F1/形容詞%F2@0" のような書き方。品詞が合うもの、なければ品詞の指定のないものを使う
  for (const part of rule.split('/')) {
    const m = part.match(/^(?:([^%@]+)%)?([^@]+)(?:@(-?\d+))?$/);
    if (!m) continue;
    const [, pos, r, add] = m;
    if (pos === undefined || prevPos.includes(pos)) return { rule: r, add: add ? +add : 0 };
  }
  return { rule: '*', add: 0 };
}

function setAccentPhrase(ns: Node[]) {
  for (let i = 1; i < ns.length; i++) {
    const node = ns[i], prev = ns[i - 1];
    if (node.chain >= 0) continue;
    const P = prev.pos, N = node.pos;
    let f = 1; // Rule 01: ふつうはくっつける
    if (P === '名詞' && N === '名詞') f = 1; // 02
    if (P === '形容詞' && N === '名詞') f = 0; // 03
    if (P === '名詞' && prev.pos1 === '形容動詞語幹' && N === '名詞') f = 0; // 04
    if (P === '動詞' && (N === '形容詞' || N === '名詞')) f = 0; // 05
    if (['副詞', '接続詞', '連体詞'].includes(N) || ['副詞', '接続詞', '連体詞'].includes(P)) f = 0; // 06
    if (P === '名詞' && prev.pos1 === '副詞可能') f = 0; // 07
    if (N === '名詞' && node.pos1 === '副詞可能') f = 0;
    if (N === '助動詞' || N === '助詞') f = 1; // 08
    if ((P === '助動詞' || P === '助詞') && N !== '助動詞' && N !== '助詞') f = 0; // 09
    if (prev.pos1 === '接尾' && N === '名詞') f = 0; // 10
    if (N === '形容詞' && node.pos1 === '非自立') { // 11
      if ((P === '動詞' || P === '形容詞') && prev.cform.startsWith('連用')) f = 1;
      else if (P === '助詞' && prev.pos1 === '接続助詞' && (prev.surface === 'て' || prev.surface === 'で')) f = 1;
    }
    if (N === '動詞' && node.pos1 === '非自立') { // 12
      if (P === '動詞' && prev.cform.startsWith('連用')) f = 1;
      else if (P === '名詞' && prev.pos1 === 'サ変接続') f = 1;
    }
    if (P === '名詞' && (N === '動詞' || N === '形容詞' || node.pos1 === '形容動詞語幹')) f = 0; // 13
    if (N === '記号' || P === '記号') f = 0; // 14
    if (N === '接頭詞') f = 0; // 15
    if (prev.pos3 === '姓' && N === '名詞') f = 0; // 16
    if (P === '名詞' && node.pos3 === '名') f = 0; // 17
    if (node.pos1 === '接尾') f = 1; // 18
    node.chain = f;
  }
}

function setAccentType(ns: Node[]) {
  let top: Node | null = null;
  let size = 0;
  for (let i = 0; i < ns.length; i++) {
    const node = ns[i];
    if (i === 0 || node.chain !== 1) { top = node; size = 0; }
    else if (top) {
      const { rule, add } = prevPosRule(node.rule, ns[i - 1].pos);
      switch (rule) {
        case 'F2': if (top.acc === 0) top.acc = size + add; break;
        case 'F3': if (top.acc !== 0) top.acc = size + add; break;
        case 'F4': top.acc = size + add; break;
        case 'F5': top.acc = 0; break;
        case 'C1': top.acc = size + node.acc; break;
        case 'C2': top.acc = size + 1; break;
        case 'C3': top.acc = size; break;
        case 'C4': top.acc = 0; break;
        case 'P1': top.acc = node.acc === 0 ? 0 : size + node.acc; break;
        case 'P2': top.acc = node.acc === 0 ? size + 1 : size + node.acc; break;
        case 'P6': top.acc = 0; break;
        case 'P14': if (node.acc !== 0) top.acc = size + node.acc; break;
        default: break; // '*' F1 C5: 変えない
      }
    }
    size += node.mora;
  }
}

export interface Phrase {
  /** カタカナの拍 */
  morae: string[];
  /** 核の位置(0 = 平板) */
  acc: number;
  /** 句の最後の語(文末の「ね」「よ」などを見るため) */
  lastSurface: string;
  lastPos: string;
  lastPos1: string;
}

/** 語の並び → アクセント句と、その間の記号 */
export function accentPhrasesFromTokens(tokens: Token[]): (Phrase | { symbol: string })[] {
  const ns: Node[] = tokens.map((t) => ({ ...t, chain: t.separate ? 0 : -1 }));
  setAccentPhrase(ns);
  setAccentType(ns);
  const out: (Phrase | { symbol: string })[] = [];
  let cur: { nodes: Node[] } | null = null;
  const flush = () => {
    if (!cur) return;
    const morae = cur.nodes.flatMap((n) => splitMora(n.pron));
    if (morae.length) {
      const top = cur.nodes[0];
      const last = cur.nodes[cur.nodes.length - 1];
      out.push({ morae, acc: Math.max(0, Math.min(morae.length, top.acc)), lastSurface: last.surface, lastPos: last.pos, lastPos1: last.pos1 });
    }
    cur = null;
  };
  ns.forEach((n, i) => {
    if (n.pos === '記号' || (n.unknown && !splitMora(n.pron).length)) {
      flush();
      out.push({ symbol: n.surface });
      return;
    }
    if (i === 0 || n.chain !== 1 || !cur) { flush(); cur = { nodes: [] }; }
    cur.nodes.push(n);
  });
  flush();
  return out;
}

/** 記号を、kana.ts が区切りとして読む文字に */
function symbolText(s: string): string {
  if (/[、，,]/.test(s)) return '、';
  if (/[。．.]/.test(s)) return '。';
  if (/[？?]/.test(s)) return '？';
  if (/[！!]/.test(s)) return '！';
  if (/[　\s]/.test(s)) return ' ';
  if (/[「」『』（）()【】［］"]/.test(s)) return '';
  return '';
}

/** アクセント句を、' と / を書きこんだカタカナにする(kana.ts の parse で読める形) */
export function toMarkedKana(items: (Phrase | { symbol: string })[]): string {
  // どの句の前にも / を書く(区切りのあいだに句が一つしかなくても、書きこみどおりに読ませるため)
  // 題目の「〜は・〜も」や、接続助詞(〜て・〜ので・〜けど)で終わる句のあとは、読点がなくても文の切れ目なので # にする
  let s = '';
  let prev: Phrase | null = null;
  for (const it of items) {
    if ('symbol' in it) { s += symbolText(it.symbol); prev = null; continue; }
    const brk = prev && (prev.lastPos1 === '接続助詞' || (prev.lastPos1 === '係助詞' && (prev.lastSurface === 'は' || prev.lastSurface === 'も')));
    s += brk ? '#' : '/';
    it.morae.forEach((m, k) => { s += m; if (it.acc === k + 1) s += "'"; });
    prev = it;
  }
  return s;
}
