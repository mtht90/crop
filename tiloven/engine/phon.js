// 音の変化。祖語形(proto)から今の形を作る。ブラウザと Node の両方で動く。
// 内部表記: S=sh, C=ch, 大文字の P T K = 「かたい」破裂音(有声化しない)
const V = 'aeiou';
const isV = c => c !== undefined && V.includes(c);
const isStop = c => 'ptkPTK'.includes(c);
const NASAL_STOP = { p: 'mb', t: 'nd', k: 'ng' };

function pair(a, b) { // 子音 a + b の出会い
  if (a === 'm' || a === 'n') {
    if (NASAL_STOP[b]) return NASAL_STOP[b];
    if (b === 'h') return a;
    if (b === 'm') return 'mm';
    if (b === 'n') return 'nn';
    if (b === 'l') return a === 'n' ? 'll' : 'ml';
    if (b === 'r') return a === 'n' ? 'ndr' : 'mbr';
    if (b === 'w') return 'nv';
    return 'n' + b;
  }
  if (isStop(a)) {
    if (isStop(b)) return b + b;
    if (b === 's') return 'ss';
    if (b === 'm') return 'mm';
    if (b === 'n') return 'nn';
    if (b === 'h') return a.toUpperCase();
    if (b === 'w') return a === 'p' ? 'pp' : a + 'v';
    if (b === 'y') return a === 'p' ? 'py' : 'C';
    return a + b;
  }
  if ((a === 'l' && b === 'r') || (a === 'r' && b === 'l')) return 'll';
  if (b === 'h') return a;
  return a + b;
}

/** 祖語形 → 段階ごとの記録。[{step, form}] */
export function trace(proto) {
  const log = [{ step: 'proto', form: proto.replace(/-/g, '') }];
  let s = proto.replace(/-/g, '');
  const put = (step, n) => { if (n !== s) { s = n; log.push({ step, form: s }); } };

  // 1 子音の出会い
  let out = '';
  for (let i = 0; i < s.length; i++) {
    if (!isV(s[i]) && i + 1 < s.length && !isV(s[i + 1]) && i > 0) { out += pair(s[i], s[i + 1]); i++; }
    else out += s[i];
  }
  put('cluster', out);
  // 2 i の前ぶれ: 次の音節が i なら a > e
  put('umlaut', s.replace(/a(?=[^aeiou]+i)/g, 'e'));
  // 3 母音にはさまれた p t k > v d g
  put('voicing', s.replace(/(?<=[aeiou])[ptk](?=[aeiou])/g, c => ({ p: 'v', t: 'd', k: 'g' }[c])));
  // 4 w > v、母音間の h は消える
  put('weakening', s.replace(/w/g, 'v').replace(/(?<=[aeiou])h(?=[aeiou])/g, ''));
  // 5 舌が前へ: k > ch / _i,e   s > sh / _i
  put('palatal', s.replace(/kk(?=[ie])/g, 'CC').replace(/[kK](?=[ie])/g, 'C').replace(/ss(?=i)/g, 'SS').replace(/s(?=i)/g, 'S'));
  // 6 三音節以上: 二音節目の弱い母音が落ちる
  put('syncope', syncope(s));
  // 7 語末の p t k は沈む、m > n
  put('sinking', s.replace(/[ptkPTK]$/, '').replace(/m$/, 'n'));
  put('spelling', s.replace(/yi/g, 'i').replace(/[PTK]/g, c => c.toLowerCase()));
  return log;
}
function syncope(s) {
  const nuclei = [];
  for (let i = 0; i < s.length; i++) if (isV(s[i]) && !(i > 0 && isV(s[i - 1]))) nuclei.push(i);
  if (nuclei.length < 3) return s;
  const i = nuclei[1];
  if (!'eiu'.includes(s[i])) return s;
  const a = s[i - 1], b = s[i + 1];
  if (!isV(s[i - 2]) || !isV(s[i + 2]) || !'vdgslrnm'.includes(a) || !'lrnm'.includes(b)) return s;
  let c = a + b;
  if ('mn'.includes(a)) c = pair(a, b);
  else if (c === 'lr' || c === 'rl') c = 'll';
  else if (a === 'd' && b === 'n') c = 'nn';
  else if (a === 'v' && b === 'm') c = 'mm';
  return s.slice(0, i - 1) + c + s.slice(i + 2);
}
export const spell = s => s.replace(/CC/g, 'cch').replace(/SS/g, 'ssh').replace(/C/g, 'ch').replace(/S/g, 'sh');
export const derive = proto => { const t = trace(proto); return spell(t[t.length - 1].form); };

const PROTO_RE = /^(?:[ptkmnshlrwy]?[aeiou](?:[ptkmnslr](?![aeiou]))?)+$/;
export const validProto = p => PROTO_RE.test(p.replace(/-/g, '')) && !/wu|yi/.test(p);

// ---- 発音 ----
export function phonemes(word) { // つづり → 音の列
  const o = []; const w = word.toLowerCase();
  for (let i = 0; i < w.length; i++) {
    const r3 = w.slice(i, i + 3), r2 = w.slice(i, i + 2);
    if (r3 === 'cch') { o.push('tʃː'); i += 2; }
    else if (r3 === 'ssh') { o.push('ʃː'); i += 2; }
    else if (r2 === 'ch') { o.push('tʃ'); i++; }
    else if (r2 === 'sh') { o.push('ʃ'); i++; }
    else if (r2 === 'ng') { o.push('ŋ', 'ɡ'); i++; }
    else if (w[i] === w[i + 1] && /[a-z]/.test(w[i])) { o.push(IPA1[w[i]] + 'ː'); i++; }
    else if (IPA1[w[i]]) o.push(IPA1[w[i]]);
  }
  return o;
}
const IPA1 = { a: 'a', e: 'e', i: 'i', o: 'o', u: 'u', p: 'p', b: 'b', t: 't', d: 'd', k: 'k', g: 'ɡ', m: 'm', n: 'n', s: 's', h: 'h', v: 'v', l: 'l', r: 'ɾ', y: 'j' };
export const ipa = w => 'ˈ' + phonemes(w).join('');

const ROW = {
  '': 'アエイオウ', p: 'パペピポプ', b: 'バベビボブ', t: ['タ', 'テ', 'ティ', 'ト', 'トゥ'], d: ['ダ', 'デ', 'ディ', 'ド', 'ドゥ'],
  k: 'カケキコク', g: 'ガゲギゴグ', m: 'マメミモム', n: 'ナネニノヌ', s: ['サ', 'セ', 'スィ', 'ソ', 'ス'], h: ['ハ', 'ヘ', 'ヒ', 'ホ', 'フ'],
  v: ['ヴァ', 'ヴェ', 'ヴィ', 'ヴォ', 'ヴ'], l: 'ラレリロル', r: 'ラレリロル', y: ['ヤ', 'イェ', 'イ', 'ヨ', 'ユ'],
  sh: ['シャ', 'シェ', 'シ', 'ショ', 'シュ'], ch: ['チャ', 'チェ', 'チ', 'チョ', 'チュ'],
};
const CODA = { p: 'プ', b: 'ブ', t: 'ト', d: 'ド', k: 'ク', g: 'グ', m: 'ム', n: 'ン', s: 'ス', sh: 'シュ', ch: 'チ', h: 'フ', v: 'ヴ', l: 'ル', r: 'ル', y: 'イ' };
export function kana(word) {
  const w = word.toLowerCase(); let o = '', i = 0;
  while (i < w.length) {
    if (/[aeiou]/.test(w[i])) { o += w[i] === w[i - 1] ? 'ー' : ROW[''][V.indexOf(w[i])]; i++; continue; }
    if (w.startsWith('cch', i)) { o += 'ッ'; i++; continue; }
    if (w.startsWith('ssh', i)) { o += 'ッ'; i++; continue; }
    const c = /^(ch|sh)/.test(w.slice(i)) ? w.slice(i, i + 2) : w[i];
    if (!ROW[c]) { o += w[i]; i++; continue; }
    const n = w[i + c.length];
    if (n && V.includes(n)) { o += ROW[c][V.indexOf(n)]; i += c.length + 1; }
    else if (n === c && !'mn'.includes(c)) { o += 'lr'.includes(c) ? 'ッ' : 'ッ'; i++; }
    else if (n === c || (c === 'm' && 'bp'.includes(n ?? '-'))) { o += 'ン'; i++; }
    else { o += CODA[c]; i += c.length; }
  }
  return o;
}
