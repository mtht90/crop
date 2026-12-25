import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { trace, derive, kana, ipa, validProto } from '../engine/phon.js';
import { Lexicon, paradigm } from '../engine/morph.js';
import { traceIsle, traceRiver, isle, river, cognates, falseFriends, mergers, ISLE_RULES, RIVER_RULES } from '../engine/dialects.js';
import { ERAS, MAIN_RULES, OLD_FUNC, eraForm, composeEra } from '../engine/history.js';
const read = f => readFileSync(new URL('../data/lexicon/' + f, import.meta.url), 'utf8').trim().split('\n').map(l => JSON.parse(l));
const lex = new Lexicon([...read('00_core.jsonl'), ...read('01_basic.jsonl')]); // 基礎の2ファイルだけで成り立つこと
const eq = (f, o) => { for (const [k, v] of Object.entries(o)) assert.equal(f(k), v, k); };
const has = (p, s) => trace(p).some(x => x.step === s);

test('子音の出会い', () => { eq(derive, { 'tan-pa': 'tamba', 'tan-ta': 'tanda', 'tan-ka': 'tanga', 'sum-tu': 'sundu', 'pat-ko': 'pakko', 'tak-sa': 'tassa', 'tal-ra': 'talla', 'tan-ra': 'tandra', 'mat-ha': 'mata', 'kop-we': 'koppe' }); assert(!has('tal-an', 'cluster')); });
test('i の前ぶれ', () => { eq(derive, { 'yak-i': 'yegi', 'tal-li': 'telli', 'tal-mu': 'talmu', 'ta-i': 'tai', sikat: 'shiga' }); });
test('にごる / にごらない', () => { eq(derive, { sapa: 'sava', mata: 'mada', oka: 'oga', papa: 'pava', 'talka': 'talka', 'mak-ha': 'maka' }); });
test('w と h', () => { eq(derive, { wen: 'ven', nawa: 'nava', mahal: 'maal', hanat: 'hana' }); });
test('舌が前へ', () => { eq(derive, { kim: 'chin', kera: 'chera', kalu: 'kalu', sinal: 'shinal', sela: 'sela', 'tak-ki': 'tecchi', 'tas-si': 'tesshi', aki: 'egi' }); });
test('まん中がつぶれる', () => { eq(derive, { 'takul-ak': 'tagla', tilowen: 'tiloven', 'osuma': 'osma', 'kalun-ta': 'kalunda', mukila: 'mugla' }); assert(!has('tipa', 'syncope')); });
test('沈む / 浮かぶ', () => { eq(derive, { yak: 'ya', kalap: 'kala', nosat: 'nosa', tokim: 'togin', yakos: 'yagos', melus: 'melus' }); });
test('活用', () => {
  eq(k => lex.form(...k.split(/ (.*)/).slice(0, 2).map((x, i) => i ? x.split('.') : x)), { 'go FLOW': 'talan', 'go EBB': 'talu', 'go EBB.HEAR': 'talussa', 'go EBB.TRACE': 'talutli', 'go EBB.DREAM': 'talummu', 'go TRACE': 'telli', 'water PL': 'yegi', 'child PL': 'chinuvi' });
  assert.equal(paradigm(lex, 'go').length, 36); assert.equal(paradigm(lex, 'water').length, 3);
});
test('かなと IPA', () => { eq(kana, { tiloven: 'ティロヴェン', talussa: 'タルッサ', shinal: 'シナル', maal: 'マール', chinuvi: 'チヌヴィ' }); eq(ipa, { ya: 'ˈja', shira: 'ˈʃiɾa', chinol: 'ˈtʃinol', tanga: 'ˈtaŋɡa', maal: 'ˈmaːl' }); });
test('祖語形の決まり', () => { for (const p of ['yak', 'tilo-wen', 'hela-tu']) assert(validProto(p)); for (const p of ['ba', 'str', 'wul', 'yil', 'tah']) assert(!validProto(p), p); });

test('島のことば', () => { eq(isle, { yak: 'yak', sanal: 'hanal', sinal: 'sinal', tilo: 'silo', tipul: 'sipul', nehal: 'neyal', wen: 'win', mahal: 'maal', hanat: 'anat', tilu: 'siil', ser: 'hel', 'tan-pa': 'tampa' }); });
test('川上のことば', () => { eq(river, { yak: 'yá', temak: 'chemá', kalap: 'halá', pirak: 'firá', wen: 'geng', utal: 'ur', omal: 'ong', rekat: 'ré', 'tan-pa': 'tabe', kinup: 'chinú' }); });
test('対応は規則的: 語末の破裂音は 沈む / 残る / 高い声', () => {
  for (const e of lex.list.filter(e => e.proto && /[ptk]$/.test(e.proto))) { const c = cognates(e.proto); assert.equal(c.isle.at(-1), e.proto.at(-1), e.id); assert.match(c.river, /[áéíóú]$/, e.id); assert.doesNotMatch(c.main, /[ptk]$/, e.id); }
});
test('順序が大事: s > h のあとで ti > si', () => { assert.equal(isle('tina')[0], 's'); const n = ISLE_RULES.map(r => r[0]); assert(n.indexOf('hloss') < n.indexOf('debuccal') && n.indexOf('debuccal') < n.indexOf('assib')); });
test('どの段も前と違う形', () => { for (const e of lex.list.filter(e => e.proto)) for (const t of [trace, traceIsle, traceRiver]) t(e.proto).reduce((a, b) => (assert.notEqual(a.form, b.form), b)); assert(ISLE_RULES.length >= 8 && RIVER_RULES.length <= 12); });
test('川上で意味がぶつかる', () => { const m = mergers(lex, 'river'); assert(m.find(x => x.form === 'ong')?.words.some(e => e.id === 'love')); assert(Array.isArray(falseFriends(lex, 'river'))); });

test('時代: 祖語は祖語形、今は今の形', () => { for (const e of lex.list.filter(e => e.proto)) { assert.equal(eraForm(e.proto, 'proto'), e.proto); assert.equal(eraForm(e.proto, 'now'), derive(e.proto)); } assert.deepEqual(ERAS.map(e => eraForm('wenat', e)), ['wenat', 'wenat', 'venat', 'vena']); for (const s of ['cluster', 'umlaut', 'voicing', 'weakening', 'palatal', 'syncope', 'sinking', 'spelling']) assert(MAIN_RULES[s]); });
test('機能語の古い形は、すり減った印のないものなら規則どおり', () => { for (const [id, o] of Object.entries(OLD_FUNC)) if (!o.worn) assert.equal(derive(o.proto), lex.get(id).fixed, id); for (const e of lex.list.filter(e => e.fixed)) assert(OLD_FUNC[e.id], e.id); });
test('古文書は全部の時代で組める', () => { const d = JSON.parse(readFileSync(new URL('../data/history.json', import.meta.url))); for (const p of d.passages) for (const l of p.lines) { assert(l.ja); for (const e of ERAS) assert(composeEra(lex, l.t, e).text); } for (const id of [...d.picks, ...d.correspondence.flatMap(c => c.ids)]) lex.get(id); });
