// ティロヴェン本土の 2000 年。phon.js の変化を時代に割りふり、途中で止めた形を作る。
import { trace, spell } from './phon.js';
import { compose, TIDE, EVID, VOICE, NUMBER } from './morph.js';

export const MAIN_RULES = {
  cluster: { ja: '子音の出会い', era: 'old', about: '隣りあった子音が歩み寄る(np > mb、kt > tt、lr > ll)' },
  umlaut: { ja: 'i の前ぶれ', era: 'old', about: '次の音節が i なら、a が先回りして e になる' },
  voicing: { ja: '母音のあいだでにごる', era: 'old', about: '母音にはさまれた p t k が v d g に' },
  weakening: { ja: 'w と h が弱る', era: 'mid', about: 'w は v に。母音のあいだの h は消える' },
  palatal: { ja: '舌が前へ', era: 'mid', about: 'k は i e の前で ch、s は i の前で sh に' },
  syncope: { ja: 'まん中がつぶれる', era: 'now', about: '三音節以上で、二音節目の弱い母音が落ちる' },
  sinking: { ja: '子音が沈む', era: 'now', about: '語末の p t k が消え、m は n に。語尾がつくと浮かび上がる' },
  spelling: { ja: 'つづりの整理', era: 'now', about: '残った yi を i と書く' },
};
export const ERAS = ['proto', 'old', 'mid', 'now'];
const upto = era => ERAS.indexOf(era);

/** 祖語形を、その時代の段階で止めた今風つづり */
export function eraForm(proto, era) {
  let f = proto.replace(/-/g, '');
  for (const { step, form } of trace(proto)) if (step === 'proto' || upto(MAIN_RULES[step].era) <= upto(era)) f = form; else break;
  return spell(f.replace(/[PTK]/g, c => c.toLowerCase()));
}

// 機能語の古い形。worn = 規則どおりなら今の形にならない語(よく使うのですり減った、など)
export const OLD_FUNC = Object.fromEntries(`I rik|you kot|he_she nek|it luk|it_dry tit|we_all rithot|we_us rinek|you_all konek|they nerek|they_wet lurek|they_dry tirek|self siho*|who wem*|what wasi*|not el|q wo|that kek*|and o|or wai|but sihan*|if muk|because yol|when ran|until hesi*|so tan|in nik|on pak|under kut*|to rut|from osi*|with em*|without elem*|for wi|about uma|like sihen*|over tor*|between imo|near hen|by tat|where wani*|when_q wara|why wayol|how wasihen*|how_many wathut|this i|that_there a|very ruma|more pok|most pokpok*|only usi*|also eya|still mena|already tasi*|again ulo|never eluran*|always oran|yes ee|no elo|oh aa`
  .split('|').map(s => { const [id, f] = s.split(' '); return [id, { proto: f.replace('*', ''), worn: f.endsWith('*') }]; }));

/** 記法の文を、その時代の形で。{text, tokens:[{surface, now, gloss}]} */
export function composeEra(lex, dsl, era) {
  const { tokens, text } = compose(lex, dsl);
  if (era === 'now') return { text, tokens: tokens.map(t => ({ ...t, now: t.surface })) };
  const out = tokens.map(t => {
    if (t.punct) return t;
    let s = t.surface;
    if (!t.article) {
      const e = lex.get(t.id);
      if (e.fixed) {
        const o = OLD_FUNC[t.id];
        if (o) s = t.cas && t.cas !== 's' ? t.surface : era === 'mid' && o.worn ? e.fixed : o.worn ? o.proto : eraForm(o.proto, era);
      } else {
        let p = lex.stem(t.id);
        for (const g of [VOICE, TIDE, EVID, NUMBER]) for (const f of t.feats) if (g[f]) p += '-' + g[f];
        s = eraForm(p, era);
        if (e.pos === 'name') s = s[0].toUpperCase() + s.slice(1);
      }
    }
    return { ...t, surface: s, now: t.surface };
  });
  let str = '', cap = era !== 'proto';
  for (const t of out) {
    if (t.punct) { str += t.punct; if (/[.?!]/.test(t.punct)) cap = era !== 'proto'; continue; }
    str += (str ? ' ' : '') + (cap ? t.surface[0].toUpperCase() + t.surface.slice(1) : t.surface); cap = false;
  }
  return { text: (era === 'proto' ? '*' : '') + str, tokens: out };
}
