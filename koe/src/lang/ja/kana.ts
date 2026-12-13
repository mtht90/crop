// 日本語の文(ひらがな・カタカナ)を拍(モーラ)に分ける。
// 音を作るのは articulate.ts(舌・唇・声帯の動き → 声道の物理計算)。

export type Vowel = 'a' | 'i' | 'u' | 'e' | 'o';

// ---------- 文字 → 拍 ----------
export type Cons =
  | '' | 'k' | 'g' | 's' | 'z' | 'sh' | 'j' | 't' | 'd' | 'ts' | 'ch' | 'n' | 'h' | 'hy' | 'f' | 'b' | 'p' | 'm' | 'y' | 'r' | 'w'
  | 'ky' | 'gy' | 'ny' | 'by' | 'py' | 'my' | 'ry';

export interface Mora {
  kana: string;
  kind: 'cv' | 'N' | 'Q' | 'long' | 'pause';
  c: Cons;
  v: Vowel;
  pause?: number; // 区切りの長さ(拍の何倍)
  end?: 'stop' | 'question' | 'exclaim'; // 文の終わり
  devoiced?: boolean; // 「です」の「す」のような、声帯を震わせない母音
  nucleus?: boolean; // アクセントの核(この拍のあとで高さが下がる)。文の中で ' や ＼ をつけたところ
  apStart?: boolean; // ここからアクセント句(ひとまとまりの高さの山)が始まる。文の中で / をつけたところ
  minorPhrase?: boolean; // 読点はないが、文の切れ目(「〜は」「〜て」のあと)で高さを少し立て直す。文の中で # をつけたところ
}

const VOWELS: Vowel[] = ['a', 'i', 'u', 'e', 'o'];
const TABLE = new Map<string, [Cons, Vowel]>();
function row(chars: string, c: Cons, over: Partial<Record<Vowel, Cons>> = {}) {
  [...chars].forEach((ch, i) => {
    if (ch !== '_') TABLE.set(ch, [over[VOWELS[i]] ?? c, VOWELS[i]]);
  });
}
row('あいうえお', '');
row('かきくけこ', 'k');
row('がぎぐげご', 'g');
row('さしすせそ', 's', { i: 'sh' });
row('ざじずぜぞ', 'z', { i: 'j' });
row('たちつてと', 't', { i: 'ch', u: 'ts' });
row('だぢづでど', 'd', { i: 'j', u: 'z' });
row('なにぬねの', 'n');
row('はひふへほ', 'h', { i: 'hy', u: 'f' });
row('ばびぶべぼ', 'b');
row('ぱぴぷぺぽ', 'p');
row('まみむめも', 'm');
row('や_ゆ_よ', 'y');
row('らりるれろ', 'r');
row('わゐ_ゑを', 'w', { i: '', e: '', o: '' });
TABLE.set('ゔ', ['b', 'u']);
const SMALL_Y: Record<string, Vowel> = { 'ゃ': 'a', 'ゅ': 'u', 'ょ': 'o' };
const SMALL_V: Record<string, Vowel> = { 'ぁ': 'a', 'ぃ': 'i', 'ぅ': 'u', 'ぇ': 'e', 'ぉ': 'o' };
const PALATAL: Partial<Record<Cons, Cons>> = { k: 'ky', g: 'gy', n: 'ny', h: 'hy', hy: 'hy', b: 'by', p: 'py', m: 'my', r: 'ry', s: 'sh', z: 'j', t: 'ch', d: 'j', sh: 'sh', j: 'j', ch: 'ch' };
const PAUSES: Record<string, [number, Mora['end']?]> = {
  '、': [1.6], '，': [1.6], ',': [1.6], ' ': [0.9], '　': [0.9], '・': [0.9],
  '。': [3, 'stop'], '．': [3, 'stop'], '.': [3, 'stop'], '！': [3, 'exclaim'], '!': [3, 'exclaim'], '\n': [3, 'stop'],
  '？': [3, 'question'], '?': [3, 'question'],
};

/** カタカナをひらがなに */
const toHira = (s: string) => s.replace(/[ァ-ヴ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/[〜～]/g, 'ー');

export function parse(text: string): { morae: Mora[]; skipped: string[] } {
  const s = [...toHira(text.normalize('NFKC').replace(/[ァ-ヴ]/g, (c) => c))];
  const morae: Mora[] = [];
  const skipped: string[] = [];
  let boundary = false;
  let minor = false;
  /** 拍を足す(/ のすぐあとなら、そこからアクセント句を始める) */
  const push = (m: Mora) => {
    if (boundary) { m.apStart = true; boundary = false; }
    if (minor) { m.minorPhrase = true; minor = false; }
    morae.push(m);
  };
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    const next = s[i + 1];
    if (ch in PAUSES) {
      const [len, end] = PAUSES[ch];
      const last = morae[morae.length - 1];
      if (last?.kind === 'pause') {
        last.pause = Math.max(last.pause!, len);
        last.end = last.end ?? end;
      } else if (morae.length) morae.push({ kana: ch, kind: 'pause', c: '', v: 'a', pause: len, end });
      continue;
    }
    // アクセントの書きこみ: 拍のうしろの ' ＼ は「ここで下がる」、/ は「ここで句を切る」
    if (ch === "'" || ch === '’' || ch === '\\' || ch === '＼') {
      const last = morae[morae.length - 1];
      if (last && last.kind !== 'pause') last.nucleus = true;
      continue;
    }
    if (ch === '/' || ch === '|' || ch === '｜' || ch === '／') { boundary = true; continue; }
    if (ch === '#' || ch === '＃') { boundary = true; minor = true; continue; }
    if (ch === 'ん') { push({ kana: ch, kind: 'N', c: 'n', v: 'u' }); continue; }
    if (ch === 'っ') { push({ kana: ch, kind: 'Q', c: '', v: 'u' }); continue; }
    if (ch === 'ー') {
      const prev = [...morae].reverse().find((m) => m.kind === 'cv' || m.kind === 'long');
      if (prev) push({ kana: ch, kind: 'long', c: '', v: prev.v });
      continue;
    }
    const base = TABLE.get(ch) ?? (ch in SMALL_V ? (['', SMALL_V[ch]] as [Cons, Vowel]) : ch in SMALL_Y ? (['y', SMALL_Y[ch]] as [Cons, Vowel]) : null);
    if (!base) { if (ch.trim()) skipped.push(ch); continue; }
    let [c, v] = base;
    let kana = ch;
    if (next && next in SMALL_Y && v === 'i') {
      c = c === '' ? 'y' : (PALATAL[c] ?? c);
      v = SMALL_Y[next];
      kana += next;
      i++;
    } else if (next && next in SMALL_V) {
      if (c === '' && v === 'u') c = 'w'; // うぃ うぇ うぉ
      else if (c === '' && v === 'i') c = 'y'; // いぇ
      else if (c === 'h' && v === 'u') c = 'f';
      v = SMALL_V[next];
      kana += next;
      i++;
    }
    push({ kana, kind: 'cv', c, v });
  }
  // 「こんにちは」の「は」のように、区切りの直前の助詞「は」は「わ」と読む
  for (let i = 1; i < morae.length; i++) {
    const m = morae[i];
    const nx = morae[i + 1];
    if (m.kana === 'は' && (!nx || nx.kind === 'pause')) m.c = 'w';
  }
  // 母音の無声化(「です」「したい」の「す」「し」): 声帯を震わせない
  const VL = new Set<Cons>(['k', 's', 'sh', 't', 'ch', 'ts', 'h', 'hy', 'f', 'p', 'ky', 'py']);
  for (let i = 0; i < morae.length; i++) {
    const m = morae[i];
    if (m.kind !== 'cv' || (m.v !== 'i' && m.v !== 'u') || !VL.has(m.c)) continue;
    const nx = morae[i + 1];
    if (nx && nx.kind === 'cv' && VL.has(nx.c) && i > 0) m.devoiced = true;
    else if ((!nx || nx.kind === 'pause') && m.v === 'u' && (m.c === 's' || m.c === 'ts')) m.devoiced = true;
  }
  while (morae.length && morae[morae.length - 1].kind === 'pause') {
    const p = morae.pop()!;
    const last = morae[morae.length - 1];
    if (last && p.end) last.end = p.end;
  }
  return { morae, skipped };
}

// ---------- 拍 → 時間の流れ(キーフレーム) ----------
