// ひらがな・カタカナの文を、声の波形に変える(フォルマント合成)。
//
// しくみ(人の声の出し方をまねている):
//   声帯の振動(ブーという音)や息の音 → 声道の共鳴(フォルマント)を通す → 口から出る
//   子音は「口を閉じる(無音)」「破裂の音」「サーという摩擦の音」「鼻に抜ける音」などを、時間の流れの中で組み合わせて作る。
// 文を1拍(モーラ)ずつに分け、拍ごとに声の高さ・共鳴・音の大きさの変化(キーフレーム)を並べてから、
// 1サンプルずつ計算して波形にする。口の形(あご・舌・唇)の変化も同じ時間の流れで返し、3Dの頭を動かす。

export type Vowel = 'a' | 'i' | 'u' | 'e' | 'o';
export type Shape = { jaw: number; front: number; high: number; round: number };

export const SHAPES: Record<Vowel, Shape> = {
  a: { jaw: 0.9, front: 0, high: -0.9, round: 0.1 },
  i: { jaw: 0.15, front: 0.9, high: 0.9, round: 0 },
  u: { jaw: 0.2, front: -0.6, high: 0.8, round: 0.45 },
  e: { jaw: 0.45, front: 0.6, high: 0.2, round: 0 },
  o: { jaw: 0.55, front: -0.9, high: -0.2, round: 0.9 },
};
export const REST: Shape = { jaw: 0.05, front: 0, high: 0, round: 0 };

// 母音の共鳴の高さ(Hz)と幅
const VF: Record<Vowel, number[]> = {
  a: [800, 1250, 2700, 3600],
  i: [300, 2300, 3000, 3700],
  u: [340, 1350, 2400, 3400],
  e: [480, 1950, 2650, 3600],
  o: [500, 850, 2700, 3500],
};
const VB = [90, 110, 170, 250];

// ---------- 文字 → 拍 ----------
type Cons =
  | '' | 'k' | 'g' | 's' | 'z' | 'sh' | 'j' | 't' | 'd' | 'ts' | 'ch' | 'n' | 'h' | 'hy' | 'f' | 'b' | 'p' | 'm' | 'y' | 'r' | 'w'
  | 'ky' | 'gy' | 'ny' | 'by' | 'py' | 'my' | 'ry';

export interface Mora {
  kana: string;
  kind: 'cv' | 'N' | 'Q' | 'long' | 'pause';
  c: Cons;
  v: Vowel;
  pause?: number; // 区切りの長さ(拍の何倍)
  end?: 'stop' | 'question'; // 文の終わり
  devoiced?: boolean; // 「です」の「す」のような、声帯を震わせない母音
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
  '。': [3, 'stop'], '．': [3, 'stop'], '.': [3, 'stop'], '！': [3, 'stop'], '!': [3, 'stop'], '\n': [3, 'stop'],
  '？': [3, 'question'], '?': [3, 'question'],
};

/** カタカナをひらがなに */
const toHira = (s: string) => s.replace(/[ァ-ヴ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60)).replace(/[〜～]/g, 'ー');

export function parse(text: string): { morae: Mora[]; skipped: string[] } {
  const s = [...toHira(text.normalize('NFKC').replace(/[ァ-ヴ]/g, (c) => c))];
  const morae: Mora[] = [];
  const skipped: string[] = [];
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
    if (ch === 'ん') { morae.push({ kana: ch, kind: 'N', c: 'n', v: 'u' }); continue; }
    if (ch === 'っ') { morae.push({ kana: ch, kind: 'Q', c: '', v: 'u' }); continue; }
    if (ch === 'ー') {
      const prev = [...morae].reverse().find((m) => m.kind === 'cv' || m.kind === 'long');
      if (prev) morae.push({ kana: ch, kind: 'long', c: '', v: prev.v });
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
    morae.push({ kana, kind: 'cv', c, v });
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
const PARAMS = ['f1', 'f2', 'f3', 'f4', 'b1', 'b2', 'b3', 'b4', 'av', 'ah', 'af', 'ff', 'fbw', 'fhp', 'an', 'fnz', 'jaw', 'front', 'high', 'round'] as const;
type PName = (typeof PARAMS)[number];
type P = Record<PName, number>;

class Track {
  t: number[] = [];
  v: number[] = [];
  add(t: number, v: number) { this.t.push(t); this.v.push(v); }
  sort() {
    const idx = this.t.map((_, i) => i).sort((a, b) => this.t[a] - this.t[b] || a - b);
    this.t = idx.map((i) => this.t[i]);
    this.v = idx.map((i) => this.v[i]);
  }
  at(x: number): number {
    const { t, v } = this;
    if (!t.length) return 0;
    if (x <= t[0]) return v[0];
    if (x >= t[t.length - 1]) return v[v.length - 1];
    let lo = 0, hi = t.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (t[mid] <= x) lo = mid; else hi = mid; }
    const span = t[hi] - t[lo];
    return span <= 0 ? v[hi] : v[lo] + (v[hi] - v[lo]) * ((x - t[lo]) / span);
  }
}

type Place = 'lab' | 'alv' | 'pal' | 'vel' | 'glot';
type Manner = 'stop' | 'fric' | 'affr' | 'nasal' | 'flap' | 'glide' | 'h' | 'none';
const CONS: Record<Cons, { place: Place; manner: Manner; voiced: boolean; yglide?: boolean }> = {
  '': { place: 'glot', manner: 'none', voiced: true },
  k: { place: 'vel', manner: 'stop', voiced: false },
  g: { place: 'vel', manner: 'stop', voiced: true },
  ky: { place: 'pal', manner: 'stop', voiced: false, yglide: true },
  gy: { place: 'pal', manner: 'stop', voiced: true, yglide: true },
  s: { place: 'alv', manner: 'fric', voiced: false },
  z: { place: 'alv', manner: 'affr', voiced: true },
  sh: { place: 'pal', manner: 'fric', voiced: false },
  j: { place: 'pal', manner: 'affr', voiced: true },
  t: { place: 'alv', manner: 'stop', voiced: false },
  d: { place: 'alv', manner: 'stop', voiced: true },
  ts: { place: 'alv', manner: 'affr', voiced: false },
  ch: { place: 'pal', manner: 'affr', voiced: false },
  n: { place: 'alv', manner: 'nasal', voiced: true },
  ny: { place: 'pal', manner: 'nasal', voiced: true, yglide: true },
  m: { place: 'lab', manner: 'nasal', voiced: true },
  my: { place: 'lab', manner: 'nasal', voiced: true, yglide: true },
  h: { place: 'glot', manner: 'h', voiced: false },
  hy: { place: 'pal', manner: 'fric', voiced: false, yglide: true },
  f: { place: 'lab', manner: 'fric', voiced: false },
  b: { place: 'lab', manner: 'stop', voiced: true },
  by: { place: 'lab', manner: 'stop', voiced: true, yglide: true },
  p: { place: 'lab', manner: 'stop', voiced: false },
  py: { place: 'lab', manner: 'stop', voiced: false, yglide: true },
  r: { place: 'alv', manner: 'flap', voiced: true },
  ry: { place: 'alv', manner: 'flap', voiced: true, yglide: true },
  y: { place: 'pal', manner: 'glide', voiced: true },
  w: { place: 'lab', manner: 'glide', voiced: true },
};

/** 子音を作る口の形(3D用) */
const PLACE_SHAPE: Record<Place, Shape | null> = {
  lab: { jaw: 0.06, front: 0, high: 0, round: 0.45 },
  alv: { jaw: 0.14, front: 0.6, high: 0.9, round: 0 },
  pal: { jaw: 0.12, front: 0.8, high: 1, round: 0.1 },
  vel: { jaw: 0.2, front: -0.7, high: 1, round: 0 },
  glot: null,
};

function vowelP(v: Vowel): P {
  const f = VF[v];
  const sh = SHAPES[v];
  return {
    f1: f[0], f2: f[1], f3: f[2], f4: f[3], b1: VB[0], b2: VB[1], b3: VB[2], b4: VB[3],
    av: 1, ah: 0.02, af: 0, ff: 3000, fbw: 2000, fhp: 0, an: 0, fnz: 1000,
    ...sh,
  };
}

export interface Utterance {
  sampleRate: number;
  samples: Float32Array;
  duration: number;
  morae: Mora[];
  /** 各拍の始まりと終わり(秒) */
  times: [number, number][];
  shapeAt(t: number): Shape;
  voicingAt(t: number): number;
}

export interface SynthOptions {
  pitch: number; // 基準の高さ(MIDIノート番号)
  speed: number; // 1 = ふつう
  sing?: { melody: [number, number][]; beat: number }; // 歌うときのメロディー(ノート番号, 拍数)と1拍の秒数
}

export function synth(morae: Mora[], opt: SynthOptions): Utterance {
  const tr = Object.fromEntries(PARAMS.map((p) => [p, new Track()])) as Record<PName, Track>;
  const f0 = new Track();
  const vib = new Track();
  const snap = (t: number, p: P) => { for (const k of PARAMS) tr[k].add(t, p[k]); };

  const M = 0.14 / opt.speed; // 1拍の長さ
  const sing = opt.sing;
  let t = 0.08;
  let prevP: P = { ...vowelP('a'), av: 0, ah: 0, ...REST };
  snap(0, prevP);
  const times: [number, number][] = [];

  // 話すときの抑揚: 句のはじめは低く、2拍目から高くなり、だんだん下がる(東京ふうの平板な読み)
  let phraseIdx = 0;
  let noteIdx = 0;

  const nextVowelOf = (i: number): Vowel => {
    for (let j = i + 1; j < morae.length; j++) if (morae[j].kind === 'cv' || morae[j].kind === 'long') return morae[j].v;
    return 'a';
  };

  for (let i = 0; i < morae.length; i++) {
    const m = morae[i];
    const nx = morae[i + 1];
    // この拍の長さと高さ
    let len = M;
    let semi = 0;
    if (sing && m.kind !== 'pause') {
      const [note, beats] = sing.melody[noteIdx % sing.melody.length];
      noteIdx++;
      len = beats * sing.beat;
      semi = note - 60;
    } else if (m.kind !== 'pause') {
      semi = phraseIdx === 0 ? 0 : Math.max(0.6, 3.2 - phraseIdx * 0.22);
      const lastInPhrase = !nx || nx.kind === 'pause';
      if (lastInPhrase && (m.end === 'stop' || !nx) && phraseIdx > 0) semi = -0.8;
      if (m.end === 'question') semi = 5;
      phraseIdx++;
    }
    const start = t;
    const hz = 440 * Math.pow(2, (opt.pitch + semi - 69) / 12);

    if (m.kind === 'pause') {
      const d = M * (m.pause ?? 1);
      const p = { ...prevP, av: 0, ah: 0, af: 0, an: 0, ...REST };
      snap(t + 0.03, p);
      snap(t + d, p);
      t += d;
      times.push([start, t]);
      phraseIdx = 0;
      continue;
    }

    f0.add(start + 0.01, hz);
    vib.add(start, 0);
    if (sing) {
      vib.add(start + Math.min(0.25, len * 0.5), 0);
      vib.add(start + len, len > 0.35 ? 1 : 0.3);
    }

    if (m.kind === 'long') {
      const p = vowelP(m.v);
      snap(t + len * 0.9, p);
      t += len;
      prevP = p;
      f0.add(t - 0.01, hz);
      times.push([start, t]);
      continue;
    }

    if (m.kind === 'Q') {
      // 小さい「っ」: 次の子音の構えで1拍止める(サ行・ハ行なら摩擦の音をのばす)
      const nc = nx?.kind === 'cv' ? CONS[nx.c] : null;
      const nv = nextVowelOf(i);
      const base = { ...vowelP(nv), av: 0, ah: 0, an: 0 };
      if (nc && nc.manner === 'fric') {
        const fr = fricP(nx!.c, base);
        snap(t + 0.012, fr);
        snap(t + len, fr);
      } else {
        const p = { ...prevP, av: 0, ah: 0, af: 0, an: 0, ...(nc ? PLACE_SHAPE[nc.place] ?? {} : {}) };
        snap(t + 0.012, p);
        snap(t + len, p);
      }
      t += len;
      times.push([start, t]);
      continue;
    }

    if (m.kind === 'N') {
      // 「ん」: 次の音に合わせて、唇・舌先・舌の奥・のどの奥のどこかで鼻に抜く
      const nc = nx?.kind === 'cv' ? CONS[nx.c] : null;
      const place: Place | 'uvu' = nc && nc.manner !== 'none' && nc.manner !== 'h' && nc.manner !== 'glide' ? nc.place : 'uvu';
      const p = nasalP(place === 'glot' ? 'uvu' : place, prevP);
      snap(t + 0.025, p);
      snap(t + len - 0.01, p);
      t += len;
      prevP = p;
      f0.add(t - 0.01, hz);
      times.push([start, t]);
      continue;
    }

    // ---- 子音 + 母音 ----
    const cs = CONS[m.c];
    const V = vowelP(m.v);
    const base: P = { ...V, av: 0, ah: 0, af: 0, an: 0 };
    const shapeC = PLACE_SHAPE[cs.place];
    const withShape = (p: P): P => (shapeC ? { ...p, ...shapeC } : p);
    let consDur = 0;
    let tc = t;
    const sc = (x: number) => x / Math.max(0.8, opt.speed);

    if (cs.manner === 'stop' || cs.manner === 'affr') {
      const clo = sc(cs.manner === 'affr' ? 0.035 : cs.voiced ? 0.045 : 0.055);
      const closure: P = withShape({ ...prevP, av: cs.voiced ? 0.22 : 0, ah: 0, af: 0, an: 0, f1: 200, b1: 80 });
      snap(tc + 0.01, closure);
      snap(tc + clo, closure);
      tc += clo;
      // 破裂の音
      const burst = withShape({ ...onsetP(cs, base, m.v), av: cs.voiced ? 0.4 : 0, ...burstP(cs.place, m.v) });
      snap(tc + 0.002, burst);
      snap(tc + 0.009, burst);
      tc += 0.009;
      if (cs.manner === 'affr') {
        const fr = withShape({ ...fricP(m.c === 'ts' || m.c === 'z' ? 's' : 'sh', onsetP(cs, base, m.v)), av: cs.voiced ? 0.45 : 0 });
        const d = sc(cs.voiced ? 0.04 : 0.06);
        snap(tc + 0.006, fr);
        snap(tc + d, fr);
        tc += d;
      } else if (!cs.voiced) {
        // 息だけが出る時間(有気音)
        const vot = m.c.startsWith('k') ? 0.035 : m.c.startsWith('t') ? 0.022 : 0.016;
        const asp = { ...onsetP(cs, base, m.v), av: 0, ah: 0.4, af: 0.05 };
        snap(tc + 0.004, asp);
        snap(tc + vot, { ...asp, ah: 0.25 });
        tc += vot;
      }
    } else if (cs.manner === 'fric') {
      const d = sc(m.c === 's' ? 0.09 : m.c === 'sh' ? 0.1 : m.c === 'f' ? 0.07 : 0.075);
      const fr = withShape(fricP(m.c, base));
      snap(tc + 0.012, fr);
      snap(tc + d, fr);
      tc += d;
    } else if (cs.manner === 'h') {
      const d = sc(0.06);
      const hp = { ...base, ah: 0.5 };
      snap(tc + 0.012, hp);
      snap(tc + d, hp);
      tc += d;
    } else if (cs.manner === 'nasal') {
      const d = sc(0.055);
      const np = nasalP(cs.place, V);
      snap(tc + 0.012, np);
      snap(tc + d, np);
      tc += d;
    } else if (cs.manner === 'flap') {
      const d = sc(0.024);
      const fp: P = withShape({ ...prevP, av: 0.4, ah: 0, af: 0, an: 0, f1: 300, b1: 120, f2: 1650, f3: 2300 });
      snap(tc + 0.01, fp);
      snap(tc + d, fp);
      tc += d;
    } else if (cs.manner === 'glide') {
      const gp: P = m.c === 'y'
        ? { ...V, f1: 280, f2: 2250, f3: 3000, ...PLACE_SHAPE.pal! }
        : { ...V, f1: 320, f2: 750, f3: 2400, ...PLACE_SHAPE.lab! };
      snap(tc + 0.015, gp);
      tc += 0.02;
    }
    consDur = tc - t;

    // 母音
    const vLen = Math.max(len * (sing ? 0.55 : 0.4), len - consDur);
    const vEnd = tc + vLen;
    const onset = onsetP(cs, V, m.v);
    const trans = cs.manner === 'glide' || cs.yglide ? 0.07 : 0.045;
    if (m.devoiced) {
      // 無声化: 母音の形だけして、声帯は震わせない
      const dv = { ...V, av: 0, ah: cs.manner === 'fric' || cs.manner === 'affr' ? 0.08 : 0.3, af: cs.manner === 'fric' || cs.manner === 'affr' ? 0.25 : 0 };
      if (dv.af) Object.assign(dv, { ff: fricP(m.c === 'ts' ? 's' : m.c, base).ff, fbw: fricP(m.c === 'ts' ? 's' : m.c, base).fbw, fhp: fricP(m.c === 'ts' ? 's' : m.c, base).fhp });
      snap(tc + 0.01, dv);
      snap(vEnd - 0.005, dv);
    } else {
      if (cs.manner !== 'none' && cs.manner !== 'h') snap(tc + 0.006, { ...onset, av: cs.manner === 'glide' ? 1 : 0.7 });
      else snap(tc + 0.006, { ...V, av: cs.manner === 'h' ? 0.6 : 0.85 });
      snap(tc + Math.min(trans, vLen * 0.6), V);
      snap(vEnd - Math.min(0.012, vLen * 0.2), V);
    }
    t = vEnd;
    prevP = V;
    f0.add(t - 0.01, hz * (sing ? 1 : m.end === 'question' ? 1.12 : 0.99));
    times.push([start, t]);
  }

  // 最後に息を止める
  const fin = { ...prevP, av: 0, ah: 0, af: 0, an: 0, ...REST };
  snap(t + 0.06, fin);
  snap(t + 0.25, fin);
  const duration = t + 0.25;
  for (const k of PARAMS) tr[k].sort();
  f0.sort();
  vib.sort();
  if (!f0.t.length) f0.add(0, 220);

  const sampleRate = 24000;
  const samples = render(tr, f0, vib, duration, sampleRate);
  return {
    sampleRate,
    samples,
    duration,
    morae,
    times,
    shapeAt: (x) => ({ jaw: tr.jaw.at(x), front: tr.front.at(x), high: tr.high.at(x), round: tr.round.at(x) }),
    voicingAt: (x) => tr.av.at(x),
  };
}

/** 子音から母音へうつる瞬間の共鳴(調音の場所によって決まる「出発点」に寄せる) */
function onsetP(cs: (typeof CONS)[Cons], V: P, v: Vowel): P {
  const front = v === 'i' || v === 'e';
  const locus = cs.yglide || cs.place === 'pal' ? 2250 : cs.place === 'lab' ? 850 : cs.place === 'alv' ? 1750 : cs.place === 'vel' ? (front ? 2300 : 1350) : V.f2;
  const yg = cs.yglide || cs.manner === 'glide';
  const k = yg ? 0.85 : 0.5;
  const f1 = cs.manner === 'fric' || cs.manner === 'h' || cs.place === 'glot' ? V.f1 * 0.85 : yg ? 290 : 320;
  return { ...V, f1, f2: locus + (V.f2 - locus) * (1 - k), f3: cs.place === 'vel' ? Math.min(V.f3, V.f2 * 1.25 + 200) : V.f3 };
}

function burstP(place: Place, v: Vowel): Partial<P> {
  const front = v === 'i' || v === 'e';
  if (place === 'lab') return { af: 0.25, ff: 1100, fbw: 1800, fhp: 0 };
  if (place === 'alv') return { af: 0.5, ff: 4200, fbw: 2200, fhp: 0.4 };
  if (place === 'pal') return { af: 0.5, ff: 3200, fbw: 1300, fhp: 0.2 };
  return { af: 0.55, ff: front ? 2700 : 1700, fbw: 700, fhp: 0 };
}

function fricP(c: Cons, base: P): P {
  switch (c) {
    case 's': return { ...base, av: 0, af: 0.55, ff: 5600, fbw: 2600, fhp: 1, ah: 0 };
    case 'z': return { ...base, av: 0.45, af: 0.35, ff: 5400, fbw: 2600, fhp: 1, ah: 0 };
    case 'sh': return { ...base, av: 0, af: 0.6, ff: 3100, fbw: 1700, fhp: 0.3, ah: 0 };
    case 'j': return { ...base, av: 0.45, af: 0.4, ff: 3000, fbw: 1700, fhp: 0.3, ah: 0 };
    case 'hy': return { ...base, av: 0, af: 0.42, ff: 3900, fbw: 1600, fhp: 0.3, ah: 0.12, f1: 300, f2: 2250 };
    case 'f': return { ...base, av: 0, af: 0.22, ff: 1500, fbw: 3200, fhp: 0, ah: 0.12 };
    default: return { ...base, av: 0, af: 0.5, ff: 4000, fbw: 2500, fhp: 0.5, ah: 0 };
  }
}

function nasalP(place: Place | 'uvu', from: P): P {
  const t: Record<string, [number, number, number]> = {
    lab: [1100, 2300, 1000],
    alv: [1600, 2500, 1500],
    pal: [2100, 2800, 2200],
    vel: [2000, 2600, 2700],
    uvu: [1150, 2500, 1350],
    glot: [1150, 2500, 1350],
  };
  const [f2, f3, fnz] = t[place];
  const shape = place === 'uvu' || place === 'glot' ? { jaw: 0.15, front: -0.4, high: 0.5, round: 0 } : PLACE_SHAPE[place as Place] ?? {};
  return { ...from, av: 0.55, ah: 0, af: 0, an: 1, fnz, f1: 260, b1: 100, f2, b2: 260, f3, b3: 300, ...shape };
}

// ---------- 波形を計算する ----------
class Res {
  a = 1; b = 0; c = 0; y1 = 0; y2 = 0;
  set(f: number, bw: number, sr: number) {
    f = Math.min(f, sr * 0.45);
    const r = Math.exp((-Math.PI * bw) / sr);
    this.c = -r * r;
    this.b = 2 * r * Math.cos((2 * Math.PI * f) / sr);
    this.a = 1 - this.b - this.c;
  }
  step(x: number) {
    const y = this.a * x + this.b * this.y1 + this.c * this.y2;
    this.y2 = this.y1;
    this.y1 = y;
    return y;
  }
}
class AntiRes {
  a = 1; b = 0; c = 0; x1 = 0; x2 = 0;
  set(f: number, bw: number, sr: number) {
    f = Math.min(f, sr * 0.45);
    const r = Math.exp((-Math.PI * bw) / sr);
    const c = -r * r;
    const b = 2 * r * Math.cos((2 * Math.PI * f) / sr);
    const a = 1 - b - c;
    this.a = 1 / a; this.b = -b / a; this.c = -c / a;
  }
  step(x: number) {
    const y = this.a * x + this.b * this.x1 + this.c * this.x2;
    this.x2 = this.x1;
    this.x1 = x;
    return y;
  }
}
/** 山の高さが1の帯域通過フィルター(摩擦の音用) */
class BandPass {
  b0 = 0; b2 = 0; a1 = 0; a2 = 0; x1 = 0; x2 = 0; y1 = 0; y2 = 0;
  set(f: number, bw: number, sr: number) {
    f = Math.min(f, sr * 0.45);
    const w = (2 * Math.PI * f) / sr;
    const q = Math.max(0.3, f / bw);
    const al = Math.sin(w) / (2 * q);
    const a0 = 1 + al;
    this.b0 = al / a0; this.b2 = -al / a0;
    this.a1 = (-2 * Math.cos(w)) / a0; this.a2 = (1 - al) / a0;
  }
  step(x: number) {
    const y = this.b0 * x + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y;
    return y;
  }
}

function render(tr: Record<PName, Track>, f0: Track, vib: Track, duration: number, sr: number): Float32Array {
  const n = Math.ceil(duration * sr);
  const out = new Float32Array(n);
  const R = [new Res(), new Res(), new Res(), new Res(), new Res()];
  const np = new Res();
  const nz = new AntiRes();
  const fr = new BandPass();
  let ph = 0;
  let jit = 1;
  let shim = 1;
  let tilt = 0;
  let aspLp = 0;
  let nPrev = 0;
  let dc = 0;
  let dcPrev = 0;
  const BLOCK = 32;
  let av = 0, ah = 0, af = 0, fhp = 0, an = 0, hz = 200, vb = 0;
  R[4].set(4300, 300, sr);
  np.set(270, 100, sr);
  // 毎回同じ声になるように、決まった乱数を使う
  let seed = 12345;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 * 2 - 1; };

  for (let i = 0; i < n; i++) {
    if (i % BLOCK === 0) {
      const t = i / sr;
      av = tr.av.at(t); ah = tr.ah.at(t); af = tr.af.at(t); fhp = tr.fhp.at(t); an = tr.an.at(t);
      vb = vib.at(t);
      hz = f0.at(t) * Math.pow(2, (vb * 0.45 * Math.sin(2 * Math.PI * 5.6 * t)) / 12);
      R[0].set(tr.f1.at(t), tr.b1.at(t), sr);
      R[1].set(tr.f2.at(t), tr.b2.at(t), sr);
      R[2].set(tr.f3.at(t), tr.b3.at(t), sr);
      R[3].set(tr.f4.at(t), tr.b4.at(t), sr);
      // 鼻への分かれ道: an=1 で鼻の共鳴とくぼみができる
      nz.set(270 + (tr.fnz.at(t) - 270) * an, 100 + 120 * an, sr);
      fr.set(tr.ff.at(t), tr.fbw.at(t), sr);
    }
    // 声帯の振動(開いて閉じる1回ごとに少しだけゆらぐ)
    ph += (hz * jit) / sr;
    if (ph >= 1) {
      ph -= 1;
      jit = 1 + rnd() * 0.006;
      shim = 1 + rnd() * 0.04;
    }
    const OQ = 0.6;
    let g = 0;
    if (ph < OQ) {
      const x = ph / OQ;
      g = (2 * x - 3 * x * x) * shim;
    }
    tilt += 0.55 * (g - tilt);
    const noise = rnd();
    aspLp += 0.5 * (noise - aspLp);
    // 声に少し混ざる息(声帯が開いているときだけ)
    const breath = aspLp * (ph < OQ ? 0.06 : 0.015);
    let x = tilt * av + aspLp * ah + breath * av;
    x = nz.step(np.step(x));
    for (const r of R) x = r.step(x);
    // 摩擦の音は声道を通さず口の近くで足す
    const n2 = rnd();
    const hp = n2 - nPrev;
    nPrev = n2;
    const fsrc = n2 * (1 - fhp) + hp * fhp * 0.8;
    const voicedMod = av > 0.2 ? 0.6 + 0.4 * (ph < OQ ? 1 : 0) : 1;
    const fric = fr.step(fsrc) * af * voicedMod;
    let y = x + fric * 1.6;
    // 直流を取りのぞく
    const yy = y - dcPrev + 0.995 * dc;
    dcPrev = y;
    dc = yy;
    y = yy;
    out[i] = y;
  }
  // 音の大きさをそろえる
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(out[i]));
  const gain = peak > 0 ? 0.85 / peak : 1;
  const fadeIn = Math.min(n, Math.floor(sr * 0.01));
  for (let i = 0; i < n; i++) out[i] *= gain * (i < fadeIn ? i / fadeIn : 1);
  return out;
}
