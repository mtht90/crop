// かな → ローマ字の判定。いろいろな打ち方(shi / si、chi / ti、っ は子音の重ね打ち、ん は n 1 回 など)を受け付ける。

const SINGLE: Record<string, string[]> = {
  あ: ['a'], い: ['i', 'yi'], う: ['u', 'wu', 'whu'], え: ['e'], お: ['o'],
  か: ['ka', 'ca'], き: ['ki'], く: ['ku', 'cu', 'qu'], け: ['ke'], こ: ['ko', 'co'],
  さ: ['sa'], し: ['shi', 'si', 'ci'], す: ['su'], せ: ['se', 'ce'], そ: ['so'],
  た: ['ta'], ち: ['chi', 'ti'], つ: ['tsu', 'tu'], て: ['te'], と: ['to'],
  な: ['na'], に: ['ni'], ぬ: ['nu'], ね: ['ne'], の: ['no'],
  は: ['ha'], ひ: ['hi'], ふ: ['fu', 'hu'], へ: ['he'], ほ: ['ho'],
  ま: ['ma'], み: ['mi'], む: ['mu'], め: ['me'], も: ['mo'],
  や: ['ya'], ゆ: ['yu'], よ: ['yo'],
  ら: ['ra'], り: ['ri'], る: ['ru'], れ: ['re'], ろ: ['ro'],
  わ: ['wa'], を: ['wo'], ん: ['nn', 'xn', "n'"],
  が: ['ga'], ぎ: ['gi'], ぐ: ['gu'], げ: ['ge'], ご: ['go'],
  ざ: ['za'], じ: ['ji', 'zi'], ず: ['zu'], ぜ: ['ze'], ぞ: ['zo'],
  だ: ['da'], ぢ: ['di'], づ: ['du'], で: ['de'], ど: ['do'],
  ば: ['ba'], び: ['bi'], ぶ: ['bu'], べ: ['be'], ぼ: ['bo'],
  ぱ: ['pa'], ぴ: ['pi'], ぷ: ['pu'], ぺ: ['pe'], ぽ: ['po'],
  ゔ: ['vu'],
  ぁ: ['la', 'xa'], ぃ: ['li', 'xi'], ぅ: ['lu', 'xu'], ぇ: ['le', 'xe'], ぉ: ['lo', 'xo'],
  ゃ: ['lya', 'xya'], ゅ: ['lyu', 'xyu'], ょ: ['lyo', 'xyo'], ゎ: ['lwa', 'xwa'],
  っ: ['ltu', 'xtu', 'ltsu'],
  ー: ['-'], '、': [','], '。': ['.'], '！': ['!'], '？': ['?'], '・': ['/'],
  '「': ['['], '」': [']'], '　': [' '], ' ': [' '],
};

const DOUBLE: Record<string, string[]> = {
  きゃ: ['kya'], きゅ: ['kyu'], きょ: ['kyo'], きぇ: ['kye'],
  しゃ: ['sha', 'sya'], しゅ: ['shu', 'syu'], しょ: ['sho', 'syo'], しぇ: ['she', 'sye'],
  ちゃ: ['cha', 'tya', 'cya'], ちゅ: ['chu', 'tyu', 'cyu'], ちょ: ['cho', 'tyo', 'cyo'], ちぇ: ['che', 'tye', 'cye'],
  にゃ: ['nya'], にゅ: ['nyu'], にょ: ['nyo'],
  ひゃ: ['hya'], ひゅ: ['hyu'], ひょ: ['hyo'],
  みゃ: ['mya'], みゅ: ['myu'], みょ: ['myo'],
  りゃ: ['rya'], りゅ: ['ryu'], りょ: ['ryo'],
  ぎゃ: ['gya'], ぎゅ: ['gyu'], ぎょ: ['gyo'],
  じゃ: ['ja', 'zya', 'jya'], じゅ: ['ju', 'zyu', 'jyu'], じょ: ['jo', 'zyo', 'jyo'], じぇ: ['je', 'zye', 'jye'],
  ぢゃ: ['dya'], ぢゅ: ['dyu'], ぢょ: ['dyo'],
  びゃ: ['bya'], びゅ: ['byu'], びょ: ['byo'],
  ぴゃ: ['pya'], ぴゅ: ['pyu'], ぴょ: ['pyo'],
  ふぁ: ['fa'], ふぃ: ['fi'], ふぇ: ['fe'], ふぉ: ['fo'], ふゅ: ['fyu'],
  てぃ: ['thi'], てゅ: ['thu'], でぃ: ['dhi'], でゅ: ['dhu'],
  とぅ: ['twu'], どぅ: ['dwu'],
  うぃ: ['wi', 'whi'], うぇ: ['we', 'whe'], うぉ: ['who'],
  ゔぁ: ['va'], ゔぃ: ['vi'], ゔぇ: ['ve'], ゔぉ: ['vo'],
  つぁ: ['tsa'], つぃ: ['tsi'], つぇ: ['tse'], つぉ: ['tso'],
};

const VOWELS_Y_N = new Set(['a', 'i', 'u', 'e', 'o', 'y', 'n']);

/** カタカナをひらがなに。英数字は小文字に。 */
export function normalizeKana(s: string): string {
  return s
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .toLowerCase();
}

function charOptions(c: string): string[] {
  if (SINGLE[c]) return SINGLE[c];
  if (/^[a-z0-9.,!?'\-]$/.test(c)) return [c];
  throw new Error(`ローマ字にできない文字: ${c}`);
}

/** かな 1 まとまり(拗音はくっつけて 1 つ)ごとに、受け付けるローマ字の一覧を作る */
export function buildUnits(kana: string): { kana: string; options: string[] }[] {
  const s = normalizeKana(kana);
  const raw: { kana: string; options: string[] }[] = [];
  for (let i = 0; i < s.length; ) {
    const two = s.slice(i, i + 2);
    if (DOUBLE[two]) {
      // 「きゃ」= kya のほか、き + ゃ(ki + lya)と分けても打てる
      const split: string[] = [];
      for (const a of charOptions(two[0])) for (const b of charOptions(two[1])) split.push(a + b);
      raw.push({ kana: two, options: [...DOUBLE[two], ...split] });
      i += 2;
    } else {
      raw.push({ kana: s[i], options: [...charOptions(s[i])] });
      i += 1;
    }
  }
  // っ と ん は、後ろの文字で打ち方が変わる
  const units: { kana: string; options: string[] }[] = [];
  for (let i = 0; i < raw.length; i++) {
    const u = raw[i];
    const next = raw[i + 1];
    if (u.kana === 'っ' && next && next.kana !== 'っ') {
      const opts: string[] = [];
      for (const o of next.options) if (!VOWELS_Y_N.has(o[0]) && /[a-z]/.test(o[0])) opts.push(o[0] + o);
      for (const a of u.options) for (const o of next.options) opts.push(a + o);
      units.push({ kana: u.kana + next.kana, options: dedupe(opts) });
      i++;
      continue;
    }
    if (u.kana === 'ん') {
      const canSingle = next && next.options.every((o) => !VOWELS_Y_N.has(o[0]) && o[0] !== "'");
      units.push({ kana: 'ん', options: canSingle ? ['n', ...u.options] : [...u.options] });
      continue;
    }
    units.push(u);
  }
  return units;
}

function dedupe(a: string[]): string[] {
  return [...new Set(a)];
}

export type KeyResult = 'ok' | 'miss' | 'done';

/** 1 つの言葉を打ちきるまでの判定 */
export class RomajiMatcher {
  readonly units: { kana: string; options: string[] }[];
  private idx = 0;
  private buf = '';
  private typed = '';

  constructor(kana: string) {
    this.units = buildUnits(kana);
  }

  get done(): boolean {
    return this.idx >= this.units.length;
  }

  /** 打ったぶん */
  get typedText(): string {
    return this.typed;
  }

  /** まだ打っていないぶん(いま選ばれている打ち方で表示する) */
  get restText(): string {
    if (this.done) return '';
    const u = this.units[this.idx];
    const cur = u.options.find((o) => o.startsWith(this.buf)) ?? u.options[0];
    let s = cur.slice(this.buf.length);
    for (let i = this.idx + 1; i < this.units.length; i++) s += this.units[i].options[0];
    return s;
  }

  /** 打ったかなの数(進み具合の表示用) */
  get kanaProgress(): number {
    let n = 0;
    for (let i = 0; i < this.idx; i++) n += this.units[i].kana.length;
    return n;
  }

  press(key: string): KeyResult {
    if (this.done) return 'done';
    const r = this.tryUnit(key);
    if (r !== 'miss') return r;
    // 「ん」を n 1 回で済ませた場合など、いまのまとまりが打ち終わっていれば次へ進めてもう一度
    const u = this.units[this.idx];
    if (u.options.includes(this.buf)) {
      this.advance();
      if (this.done) return 'miss';
      return this.tryUnit(key);
    }
    return 'miss';
  }

  private tryUnit(key: string): KeyResult {
    const u = this.units[this.idx];
    const next = this.buf + key;
    const cands = u.options.filter((o) => o.startsWith(next));
    if (cands.length === 0) return 'miss';
    this.buf = next;
    this.typed += key;
    const exact = cands.includes(next);
    const longer = cands.some((o) => o.length > next.length);
    if (exact && !longer) this.advance();
    else if (exact && longer && this.idx === this.units.length - 1 && u.kana !== 'ん') this.advance();
    return this.done ? 'done' : 'ok';
  }

  private advance(): void {
    this.idx++;
    this.buf = '';
  }
}

/** かな 1 字を打つときの最初のキー(キャラの手の動き用) */
export function firstKey(kana: string): string {
  return SINGLE[kana]?.[0]?.[0] ?? 'k';
}
