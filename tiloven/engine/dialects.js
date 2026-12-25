// 姉妹語。どちらも祖語形(proto)から直接、自分だけの順序で変わってきた。
//   isle  沖の島々のことば … 語末の子音がそのまま残る。かわりに s が息(h)になり、末尾の弱い母音が落ちた
//   river 川上のことば     … 語末の破裂音が消えて「高い声」になった。母音も子音も大きく動いた
// trace と同じく [{step, form}] を返す。form は内部表記(S=sh, C=ch)。
import { trace, spell } from './phon.js';
const V = 'aeiou', isV = c => c !== undefined && V.includes(c);
const isStop = c => 'ptk'.includes(c);
const NUC = /[aeiou]+/g;
const syl = s => (s.match(NUC) || []).length;

const clusters = (s, f) => { // 語中の子音 + 子音に f をあてる
  let o = '';
  for (let i = 0; i < s.length; i++) {
    if (i > 0 && !isV(s[i]) && i + 1 < s.length && !isV(s[i + 1])) { o += f(s[i], s[i + 1]); i++; } else o += s[i];
  }
  return o;
};
const HOME = { p: 'm', t: 'n', k: 'n' };

export const ISLE_RULES = [
  ['assim', '鼻音が隣に寄る', '鼻音は次の破裂音と同じ場所で言う(np > mp)。にごらない', s => clusters(s, (a, b) =>
    'mn'.includes(a) && isStop(b) ? HOME[b] + b : a === 'n' && 'lr'.includes(b) ? b + b : a + b)],
  ['hglide', 'h がつなぎの音に', '語中の h は、ちがう母音のあいだで e i のそばなら y、o u のそばなら w に。同じ母音なら消えて長くなる', s =>
    s.replace(/([aeiou])h(?=([aeiou]))/g, (_, a, b) => a === b ? a : /[ei]/.test(a + b) ? a + 'y' : a + 'w')],
  ['hloss', 'h が消える', '残りの h(語頭と子音のうしろ)がなくなる', s => s.replace(/h/g, '')],
  ['debuccal', 's が息になる', '語頭の s は h に(i の前だけ s のまま)', s => s.replace(/^s(?=[aeou])/, 'h')],
  ['assib', 'ti が si に', 't は i の前で s に。前の変化はもう終わっているので h にはならない', s => s.replace(/t(?=i)/g, 's')],
  ['apocope', '末尾の弱い母音が落ちる', '二音節以上で語末の短い e i u が落ち、手前の母音が長くなる', s => {
    const m = s.match(/^(.*[^aeiou]|)([aeiou])([ptkmnslr])[eiu]$/);
    return m ? m[1] + m[2] + m[2] + m[3] : s;
  }],
  ['nasalraise', '鼻音の前で口がせまくなる', 'e > i、o > u(語末の m n の前)', s => s.replace(/([aeiou]?)([eo])(?=[mn]$)/, (_, a, v) => a === v ? (v === 'e' ? 'ii' : 'uu') : a + (v === 'e' ? 'i' : 'u'))],
  ['finalm', '語末の m が n に', '本土と同じ結果に、べつべつにたどりついた', s => s.replace(/m$/, 'n')],
  ['liquid', '語末の r が l に', '語の終わりでは r と l を区別しなくなった', s => s.replace(/r$/, 'l')],
];

const HIGH = { a: 'á', e: 'é', i: 'í', o: 'ó', u: 'ú' };
export const RIVER_RULES = [
  ['cluster', '子音の出会い', '破裂音どうしは重なり、鼻音 + 破裂音は鼻音がとけてにごる(mp > b)', s => clusters(s, (a, b) => {
    if ('mn'.includes(a) && isStop(b)) return { p: 'B', t: 'D', k: 'G' }[b];
    if (b === 'h') return isStop(a) ? a + a : a;
    if (isStop(a) && isStop(b)) return b + b;
    if (isStop(a) && b === 's') return 'ss';
    if (isStop(a) && 'mn'.includes(b)) return b + b;
    if ('lrn'.includes(a) && 'lr'.includes(b)) return 'll';
    return a + b;
  })],
  ['umlaut', '三つの母音の前ぶれ', '次の音節が i なら a > e、o > e、u > i(本土では a だけ)', s => s.replace(/[aou](?=[^aeiou]+i)/g, v => v === 'u' ? 'i' : 'e')],
  ['lenition', '母音のあいだでほどける', 'p > v、t > r、k は消える(本土の v d g のもう一歩先)', s => s.replace(/(?<=[aeiou])[ptk](?=[aeiou])/g, c => ({ p: 'v', t: 'r', k: '' })[c])],
  ['hloss', 'h が消える', 'もとからあった h はぜんぶ消える', s => s.replace(/h/g, '')],
  ['palatal', '舌が前へ', 'k と t が e i の前で ch、s が i の前で sh', s => s.replace(/(kk|tt)(?=[ei])/g, 'CC').replace(/[kt](?=[ei])/g, 'C').replace(/ss(?=i)/g, 'SS').replace(/s(?=i)/g, 'S')],
  ['shift', '語頭の子音が息に', '語頭の p > f、k > h。空いた h の席に k が座った', s => s.replace(/^p/, 'f').replace(/^k/, 'h')],
  ['wstrong', 'w が固くなる', '語頭の w > g、ほかは v', s => s.replace(/^w/, 'g').replace(/w/g, 'v')],
  ['lvocal', '音節の終わりの l が u に', 'al は au に。r はそのまま', s => s.replace(/l(?=$|[^aeioul])/g, (m, i, t) => t[i - 1] === 'l' ? m : 'u')],
  ['tone', '沈んだ子音が高い声に', '語末の p t k が消え、最後の母音が高くなる(áéíóú)', s => s.replace(/([aeiou])[ptk]$/, (_, v) => HIGH[v])],
  ['contract', '母音がくっつく', 'aa > a、ai・ae > e、au・ao > o、ou・uo > u、ei・ie > i、eu > o、iu > u。高い声は残る', contract],
  ['weakfinal', '末尾の低い母音が弱る', '二音節以上で語末の低い e i o u が落ち、a は e になる', s => {
    if ((s.match(/[aeiouáéíóú]+/g) || []).length < 2) return s;
    if (/a$/.test(s)) return s.slice(0, -1) + 'e';
    return /[aeiouáéíóú][^aeiouáéíóú][eiou]$/.test(s) ? s.slice(0, -1) : s;
  }],
  ['nasal', '語末の鼻音が奥へ', 'm も n も ng に', s => s.replace(/[mn]$/, 'N')],
];
const CON = { aa: 'a', ai: 'e', ae: 'e', au: 'o', ao: 'o', ou: 'u', uo: 'u', ei: 'i', ie: 'i', eu: 'o', eo: 'o', oe: 'e', oi: 'e', oa: 'a', ea: 'e', ia: 'e', iu: 'u', io: 'o', ua: 'o', ue: 'i', ui: 'i', ee: 'e', ii: 'i', oo: 'o', uu: 'u' };
function contract(s) {
  const low = c => 'aeiou'['áéíóú'.indexOf(c)] ?? c;
  for (let i = 0; i + 1 < s.length;) {
    const a = low(s[i]), b = low(s[i + 1]);
    if (isV(a) && isV(b)) { const hi = a !== s[i] || b !== s[i + 1]; const v = CON[a + b]; s = s.slice(0, i) + (hi ? HIGH[v] : v) + s.slice(i + 2); } else i++;
  }
  return s;
}

const run = (rules, proto) => {
  let s = proto.replace(/-/g, ''); const log = [{ step: 'proto', form: s }];
  for (const [step, , , f] of rules) { const n = f(s); if (n !== s) log.push({ step, form: s = n }); }
  return log;
};
export const traceIsle = proto => run(ISLE_RULES, proto);
export const traceRiver = proto => run(RIVER_RULES, proto);
export const spellSister = s => spell(s).replace(/[BDG]/g, c => c.toLowerCase()).replace(/N/g, 'ng');
const last = t => t[t.length - 1].form;
export const isle = proto => spellSister(last(traceIsle(proto)));
export const river = proto => spellSister(last(traceRiver(proto)));

export const LANGS = {
  main: { ja: '干潟のことば', trace, form: p => spell(last(trace(p)).replace(/[PTK]/g, c => c.toLowerCase())) },
  isle: { ja: '沖の島々のことば', trace: traceIsle, form: isle, rules: ISLE_RULES, selfName: ['word', 'sea'] },
  river: { ja: '川上のことば', trace: traceRiver, form: river, rules: RIVER_RULES, selfName: ['word', 'river'] },
};
/** 祖語形 → {proto, main, isle, river} */
export const cognates = proto => ({ proto: proto.replace(/-/g, ''), main: LANGS.main.form(proto), isle: isle(proto), river: river(proto) });

/** 偽の友だち: ある語の姉妹語形が、本土ではまったく別の語に聞こえる */
export function falseFriends(lex, lang) {
  const own = new Map(); const items = roots(lex);
  for (const e of items) { const f = lex.form(e.id); (own.get(f) || own.set(f, []).get(f)).push(e); }
  const out = [];
  for (const e of items) {
    const f = LANGS[lang].form(lex.stem(e.id));
    for (const o of own.get(f) || []) if (o.id !== e.id && lex.stem(o.id) !== lex.stem(e.id)) out.push({ form: f, there: e, here: o });
  }
  return out;
}
/** その言語の中で同じ音になってしまった語の組 */
export function mergers(lex, lang) {
  const m = new Map();
  for (const e of roots(lex)) { const f = LANGS[lang].form(lex.stem(e.id)); (m.get(f) || m.set(f, []).get(f)).push(e); }
  return [...m].filter(([, es]) => new Set(es.map(e => lex.stem(e.id))).size > 1).map(([form, words]) => ({ form, words }));
}
const roots = lex => lex.list.filter(e => e.proto && e.pos !== 'name');
