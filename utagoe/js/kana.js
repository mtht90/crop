// ひらがな → 音素(DiffSinger の日本語でよく使われる記号に合わせる)
// 1つの「音符」に入る文字のまとまり(モーラ)ごとに分ける。
// っ(cl)は前の音符の終わりにくっつける。ー は前の母音を伸ばして次の音符にする。

const V = { a: 'a', i: 'i', u: 'u', e: 'e', o: 'o' };

// 清音・濁音・半濁音の行
const ROWS = {
  '': 'あいうえお',
  k: 'かきくけこ', g: 'がぎぐげご',
  s: 'さしすせそ', z: 'ざじずぜぞ',
  t: 'たちつてと', d: 'だぢづでど',
  n: 'なにぬねの', h: 'はひふへほ',
  b: 'ばびぶべぼ', p: 'ぱぴぷぺぽ',
  m: 'まみむめも', r: 'らりるれろ',
};
const VOWELS = ['a', 'i', 'u', 'e', 'o'];

const TABLE = new Map();
for (const [c, chars] of Object.entries(ROWS)) {
  [...chars].forEach((ch, i) => {
    TABLE.set(ch, c ? [c, VOWELS[i]] : [VOWELS[i]]);
  });
}
// 例外
const SPECIAL = {
  し: ['sh', 'i'], ち: ['ch', 'i'], つ: ['ts', 'u'], ふ: ['f', 'u'],
  じ: ['j', 'i'], ぢ: ['j', 'i'], づ: ['z', 'u'],
  や: ['y', 'a'], ゆ: ['y', 'u'], よ: ['y', 'o'],
  わ: ['w', 'a'], を: ['o'], ん: ['N'],
  ぁ: ['a'], ぃ: ['i'], ぅ: ['u'], ぇ: ['e'], ぉ: ['o'],
};
for (const [k, v] of Object.entries(SPECIAL)) TABLE.set(k, v);

// 2文字のまとまり(拗音・外来音)
const YOON_BASE = { き: 'ky', ぎ: 'gy', に: 'ny', ひ: 'hy', び: 'by', ぴ: 'py', み: 'my', り: 'ry' };
const SMALL_Y = { ゃ: 'a', ゅ: 'u', ょ: 'o' };
const DIGRAPHS = new Map();
for (const [b, c] of Object.entries(YOON_BASE)) {
  for (const [s, v] of Object.entries(SMALL_Y)) DIGRAPHS.set(b + s, [c, v]);
  DIGRAPHS.set(b + 'ぇ', [c, 'e']);
}
for (const [s, v] of Object.entries(SMALL_Y)) {
  DIGRAPHS.set('し' + s, ['sh', v]);
  DIGRAPHS.set('じ' + s, ['j', v]);
  DIGRAPHS.set('ち' + s, ['ch', v]);
}
Object.entries({
  しぇ: ['sh', 'e'], じぇ: ['j', 'e'], ちぇ: ['ch', 'e'],
  てぃ: ['t', 'i'], でぃ: ['d', 'i'], とぅ: ['t', 'u'], どぅ: ['d', 'u'],
  ふぁ: ['f', 'a'], ふぃ: ['f', 'i'], ふぇ: ['f', 'e'], ふぉ: ['f', 'o'],
  うぃ: ['w', 'i'], うぇ: ['w', 'e'], うぉ: ['w', 'o'],
  つぁ: ['ts', 'a'],
}).forEach(([k, v]) => DIGRAPHS.set(k, v));

const VOWEL_SET = new Set(VOWELS.concat(['N']));

/** カタカナをひらがなに */
export function toHiragana(s) {
  return s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

/**
 * かな文字列を音符の単位に分ける。
 * 返り値: [{ kana: 'きゃ', ph: ['ky','a'] }, ...]
 * ー は { kana:'ー', ph:[前の母音], cont:true }
 */
export function splitMora(text) {
  const s = toHiragana(text).replace(/[\s、。!?！？・「」]/g, '');
  const out = [];
  let i = 0;
  while (i < s.length) {
    const two = s.slice(i, i + 2);
    const ch = s[i];
    if (DIGRAPHS.has(two)) {
      out.push({ kana: two, ph: [...DIGRAPHS.get(two)] });
      i += 2;
    } else if (ch === 'っ') {
      if (out.length === 0) throw new Error(`先頭に「っ」は置けません: ${text}`);
      const prev = out[out.length - 1];
      prev.kana += 'っ';
      prev.ph.push('cl');
      i += 1;
    } else if (ch === 'ー') {
      if (out.length === 0) throw new Error(`先頭に「ー」は置けません: ${text}`);
      const prev = out[out.length - 1];
      const vowel = [...prev.ph].reverse().find((p) => VOWEL_SET.has(p)) || 'a';
      out.push({ kana: 'ー', ph: [vowel], cont: true });
      i += 1;
    } else if (TABLE.has(ch)) {
      out.push({ kana: ch, ph: [...TABLE.get(ch)] });
      i += 1;
    } else {
      throw new Error(`読めない文字「${ch}」: ${text}`);
    }
  }
  return out;
}

export const ALL_PHONEMES = (() => {
  const set = new Set(['cl']);
  for (const v of TABLE.values()) v.forEach((p) => set.add(p));
  for (const v of DIGRAPHS.values()) v.forEach((p) => set.add(p));
  return [...set].sort();
})();
