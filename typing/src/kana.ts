// フリック(かな)入力の判定。打ったかなをそのまま比べる。
// 濁点・半濁点・小さい字は「゛゜小」キーで直前の字を切りかえる(か→が、は→ば→ぱ、つ→っ→づ など)。
import { normalizeKana, type KeyResult } from './romaji';

export const MOD = '゛';

const CYCLES = [
  'かが', 'きぎ', 'くぐ', 'けげ', 'こご', 'さざ', 'しじ', 'すず', 'せぜ', 'そぞ',
  'ただ', 'ちぢ', 'つっづ', 'てで', 'とど', 'はばぱ', 'ひびぴ', 'ふぶぷ', 'へべぺ', 'ほぼぽ',
  'あぁ', 'いぃ', 'うぅゔ', 'えぇ', 'おぉ', 'やゃ', 'ゆゅ', 'よょ', 'わゎ',
];
const NEXT = new Map<string, string>();
const BASE = new Map<string, string>();
for (const c of CYCLES) {
  const a = [...c];
  a.forEach((ch, i) => {
    NEXT.set(ch, a[(i + 1) % a.length]);
    BASE.set(ch, a[0]);
  });
}
export const baseOf = (c: string) => BASE.get(c) ?? c;

/** フリックで打てる字(これ以外のスペースや英字などは飛ばす) */
const TYPEABLE = /[ぁ-ゔー、。！？・]/;

export class KanaMatcher {
  private chars: string[];
  private pos = 0;
  private pending: string | null = null;

  constructor(kana: string) {
    this.chars = [...normalizeKana(kana).replace(/!/g, '！').replace(/\?/g, '？').replace(/,/g, '、')];
    this.skip();
  }

  private skip() {
    while (this.pos < this.chars.length && !TYPEABLE.test(this.chars[this.pos])) this.pos++;
  }

  get done() {
    return this.pos >= this.chars.length;
  }
  get typedText() {
    return this.chars.slice(0, this.pos).join('') + (this.pending ?? '');
  }
  get restText() {
    return this.chars.slice(this.pos).join('');
  }
  get kanaProgress() {
    return this.pos;
  }
  /** 次に打つ字と、いま「゛゜小」待ちかどうか */
  get expect(): { ch: string; needMod: boolean } | null {
    if (this.done) return null;
    return { ch: this.chars[this.pos], needMod: this.pending !== null };
  }

  press(k: string): KeyResult {
    if (this.done) return 'done';
    const want = this.chars[this.pos];
    if (k === MOD) {
      if (this.pending === null) return 'miss';
      const n = NEXT.get(this.pending) ?? this.pending;
      if (n === want) return this.advance();
      this.pending = n;
      return 'ok';
    }
    this.pending = null;
    if (k === want) return this.advance();
    // 「が」がほしいときの「か」など、切りかえ前の字なら途中まで正解
    if (baseOf(want) === k && NEXT.has(k)) {
      this.pending = k;
      return 'ok';
    }
    return 'miss';
  }

  private advance(): KeyResult {
    this.pending = null;
    this.pos++;
    this.skip();
    return this.done ? 'done' : 'ok';
  }
}
