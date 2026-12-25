// 語のかたち。活用はすべて「祖語の語幹 + 祖語の語尾」を作ってから音の変化にかける。
import { derive, kana, ipa } from './phon.js';

export const CLASSES = { breath: '息', wet: '濡', dry: '乾' };
export const ARTICLES = { // 標(しるべ)
  breath: { s: 'na', o: 'nar', g: 'nas' }, wet: { s: 'lo', o: 'lor', g: 'los' }, dry: { s: 'te', o: 'ter', g: 'tes' },
};
export const NUMBER = { DU: 'mo', PL: 'i' };
export const TIDE = { FLOW: 'an', EBB: 'ut' };                 // 満ち / 引き(無標 = 憩い)
export const EVID = { HEAR: 'sa', TRACE: 'li', DREAM: 'mu' };   // 聞いた / 跡から / 夢・思い(無標 = 見た)
export const VOICE = { CAUS: 'is', MID: 'om' };                 // させる / おのずと・自分を・される
export const AFFIXES = { // 語を作る語尾。cls はできた語の類
  '-ak': { proto: 'ak', pos: 'n', cls: 'dry', ja: 'すること・した結果' },
  '-ne': { proto: 'ne', pos: 'n', cls: 'breath', ja: 'する人・いる人' },
  '-tu': { proto: 'tu', pos: 'n', cls: 'wet', ja: '道具・手だて' },
  '-mil': { proto: 'mil', pos: 'n', cls: 'dry', ja: '場所' },
  '-el': { proto: 'el', pos: 'n', cls: null, ja: '小さい・いとしい' },
  '-ha': { proto: 'ha', pos: 'n', cls: 'dry', ja: '〜さ・〜であること' },
  '-os': { proto: 'os', pos: 'adj', cls: null, ja: '〜のような・〜の多い' },
  '-is': { proto: 'is', pos: 'v', cls: null, ja: 'させる' },
  '-om': { proto: 'om', pos: 'v', cls: null, ja: 'おのずと〜になる・自分を〜する' },
  'he-': { proto: 'he', prefix: true, pos: null, cls: null, ja: 'ほどく・逆' },
};
export const FEATURES = { ...NUMBER, ...TIDE, ...EVID, ...VOICE };

export class Lexicon {
  constructor(entries) {
    this.map = new Map(); this.list = [];
    for (const e of entries) { if (this.map.has(e.id)) throw new Error('id の重複: ' + e.id); this.map.set(e.id, e); this.list.push(e); }
    this._stem = new Map();
  }
  get(id) { const e = this.map.get(id); if (!e) throw new Error('辞書にない語: ' + id); return e; }
  /** 祖語の語幹(from があれば組み立てる) */
  stem(id, seen = []) {
    if (this._stem.has(id)) return this._stem.get(id);
    if (seen.includes(id)) throw new Error('語源が循環: ' + [...seen, id].join(' < '));
    const e = this.get(id); let r;
    if (e.proto) r = e.proto;
    else if (e.from) r = e.from.map(p => AFFIXES[p] ? AFFIXES[p].proto : this.stem(p, [...seen, id])).join('-');
    else if (e.fixed) r = null;
    else throw new Error('proto / from / fixed のどれもない: ' + id);
    this._stem.set(id, r); return r;
  }
  /** 語 + 特徴 → 今の形 */
  form(id, feats = []) {
    const e = this.get(id);
    if (e.fixed) {
      if (feats.length && !(e.pos === 'pron')) throw new Error(`${id} は変化しない語です: ${feats}`);
      return e.fixed;
    }
    checkFeats(e, feats);
    let p = this.stem(id);
    for (const g of [VOICE, TIDE, EVID, NUMBER]) for (const f of feats) if (g[f]) p += '-' + g[f];
    return derive(p);
  }
}
export function checkFeats(e, feats) {
  const has = g => feats.filter(f => g[f]);
  for (const f of feats) if (!FEATURES[f]) throw new Error(`知らない特徴 .${f}(${e.id})`);
  for (const g of [NUMBER, TIDE, EVID]) if (has(g).length > 1) throw new Error(`${e.id}: 同じ種類の特徴が2つ: ${has(g)}`);
  const nounish = e.pos === 'n' || e.pos === 'name', verbish = e.pos === 'v' || e.pos === 'adj';
  if (has(NUMBER).length && !nounish) throw new Error(`${e.id}(${e.pos}) に数はつきません`);
  if (has({ ...TIDE, ...EVID, ...VOICE }).length && !verbish) throw new Error(`${e.id}(${e.pos}) に潮・確かさはつきません`);
}

/**
 * 組み立て記法 → 文。くわしくは docs/SPEC.md の「組み立て記法」。
 *   see.EBB I:s child.PL:o   →   … mi … 
 * 返り値: { text, tokens:[{surface, id, feats, cas, cls, art, kana, ipa, gloss}] }
 */
export function compose(lex, dsl) {
  const tokens = []; const parts = dsl.trim().split(/\s+/);
  for (const raw of parts) {
    if (/^[,.?!:;…—“”「」()\/]+$/.test(raw)) { tokens.push({ punct: raw }); continue; }
    const m = raw.match(/^([a-z0-9_~-]+)((?:\.[A-Z]+)*)(?::([sog]))?(?:!(breath|wet|dry))?$/i);
    if (!m) throw new Error('読めない記法: ' + raw);
    const [, id, fs, cas, shift] = m; const feats = fs ? fs.slice(1).split('.') : [];
    const e = lex.get(id);
    if (e.pos === 'pron') {
      if (feats.length) throw new Error(`${id}: 代名詞に特徴はつきません`);
      if (!cas) throw new Error(`${id}: 代名詞には格(:s :o :g)が要ります`);
      const surface = e.fixed + { s: '', o: 'r', g: 's' }[cas];
      tokens.push({ surface, id, feats, cas, gloss: gloss(e, feats, cas), kana: kana(surface), ipa: ipa(surface) }); continue;
    }
    if ((cas || shift) && !(e.pos === 'n' || e.pos === 'name')) throw new Error(`${id}(${e.pos}) に格はつきません`);
    if (shift && !cas) throw new Error(`${raw}: 類の移しには格も要ります`);
    let surface = lex.form(id, feats);
    if (e.pos === 'name') surface = surface[0].toUpperCase() + surface.slice(1);
    const t = { surface, id, feats, gloss: gloss(e, feats), kana: kana(surface), ipa: ipa(surface) };
    if (cas) {
      const cls = shift || e.cls; if (!cls) throw new Error(`${id}: 類がありません`);
      const art = ARTICLES[cls][cas];
      tokens.push({ surface: art, article: true, cls, cas, shifted: !!shift && shift !== e.cls, gloss: `${CLASSES[cls]}・${CASE_JA[cas]}`, kana: kana(art), ipa: ipa(art) });
      t.cas = cas; t.cls = cls;
    }
    tokens.push(t);
  }
  return { tokens, text: join(tokens) };
}
export const CASE_JA = { s: '主', o: '対', g: '属' };
export const FEAT_JA = { DU: '一対', PL: '複数', FLOW: '満ち', EBB: '引き', HEAR: '聞き', TRACE: '跡', DREAM: '夢', CAUS: 'させ', MID: 'おのずと' };
const gloss = (e, feats, cas) => [short(e), ...feats.map(f => FEAT_JA[f]), ...(cas ? [CASE_JA[cas]] : [])].join('・');
export const short = e => e.gloss || (Array.isArray(e.ja) ? e.ja[0] : e.ja);
function join(tokens) {
  let s = '', cap = true, open = false;
  for (const t of tokens) {
    if (t.punct) { const op = /^[“「(]$/.test(t.punct); s += (op || /^[—\/]/.test(t.punct) ? ' ' : '') + t.punct; open = op; if (/[.?!“「]/.test(t.punct)) cap = true; continue; }
    const w = cap ? t.surface[0].toUpperCase() + t.surface.slice(1) : t.surface;
    s += (s && !open ? ' ' : '') + w; cap = false; open = false;
  }
  return s.trim();
}

/** 語の全部の形 [{feats, form}] */
export function paradigm(lex, id) {
  const e = lex.get(id); const out = [];
  if (e.fixed) return e.pos === 'pron' ? [['s', ''], ['o', 'r'], ['g', 's']].map(([c, x]) => ({ feats: [], cas: c, form: e.fixed + x })) : [{ feats: [], form: e.fixed }];
  if (e.pos === 'n' || e.pos === 'name') for (const f of [[], ['DU'], ['PL']]) out.push({ feats: f, form: lex.form(id, f) });
  else if (e.pos === 'v' || e.pos === 'adj') {
    for (const v of [[], ['CAUS'], ['MID']]) for (const t of [[], ['FLOW'], ['EBB']]) for (const x of [[], ['HEAR'], ['TRACE'], ['DREAM']]) { const f = [...v, ...t, ...x]; out.push({ feats: f, form: lex.form(id, f) }); }
  } else out.push({ feats: [], form: lex.form(id) });
  return out;
}

/** 文の読み取り: 今の形 → 考えられる分析 */
export class Parser {
  constructor(lex) {
    this.index = new Map();
    const add = (k, v) => { k = k.toLowerCase(); (this.index.get(k) || this.index.set(k, []).get(k)).push(v); };
    for (const [cls, c] of Object.entries(ARTICLES)) for (const [cas, f] of Object.entries(c)) add(f, { article: true, cls, cas });
    for (const e of lex.list) for (const p of paradigm(lex, e.id)) add(p.form, { id: e.id, feats: p.feats, cas: p.cas });
    this.lex = lex;
  }
  lookup(w) { return this.index.get(w.toLowerCase()) || []; }
  analyze(text) { return (text.match(/[A-Za-z]+|[^A-Za-z\s]+/g) || []).map(w => /[A-Za-z]/.test(w) ? { surface: w, analyses: this.lookup(w) } : { punct: w }); }
}
