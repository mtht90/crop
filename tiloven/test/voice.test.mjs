import test from 'node:test'; import assert from 'node:assert/strict';
import { synth, synthDetailed, synthPhrases, phrases, toWav, VOICES, VOWELS } from '../engine/voice.js';
import { formants, centroid, power } from '../tools/voice-lib.mjs';
const S = ['Legidu ri nar chinuvi.', 'Vo legidu ko nar chinu?', 'Talammu toramu, yalla!', 'Velasu ri ter pelon ke temlu na ena ris ru ris.', 'Ho te tilo los ven ti. Soanussa te poro ris; elo — ee…', 'Kavussa sibba chera, eddo oggu ammu anga posshi secchi.'];
const seg = (r, i) => { const g = r.segments[i]; return r.samples.slice(Math.floor(g.t0 * r.sampleRate), Math.floor(g.t1 * r.sampleRate)); };
const rms = a => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length);
const pitch = (a, sr, lo, hi) => { let best = 0, at = 0; for (let l = Math.floor(sr / hi); l < sr / lo; l++) { let s = 0, e = 0, f = 0; for (let i = 0; i + l < a.length; i++) { s += a[i] * a[i + l]; e += a[i] ** 2; f += a[i + l] ** 2; } s /= Math.sqrt(e * f) + 1e-9; if (s > best) { best = s; at = l; } } return sr / at; };

test('母音のフォルマントが目標のそばにある', () => {
  for (const v of ['low', 'high', 'child']) for (const p of 'aeiou') {
    const k = VOICES[v].tract, sr = Math.floor(10000 * k), { samples: s } = synthDetailed(p + p, { voice: v, rate: .5, sampleRate: sr });
    const got = formants(s.slice(s.length * .2 | 0, s.length * .6 | 0), sr, 12), f0 = VOICES[v].f0;
    VOWELS[p].f.slice(0, 2).forEach((t, i) => { const near = got.reduce((a, b) => Math.abs(b - t * k) < Math.abs(a - t * k) ? b : a), tol = Math.max(t * k * .1, f0 * (v === 'low' ? .3 : .5)); // 高い声は倍音が粗く、測定の誤差が大きい
      assert.ok(Math.abs(near - t * k) <= tol, `${v} ${p} F${i + 1}: 目標${Math.round(t * k)} 実測${near}(${got})`); });
  }
});
test('クリップ・直流・NaN・無音がない', () => {
  for (const voice of Object.keys(VOICES)) for (const t of S) for (const sampleRate of [16000, 24000, 48000]) {
    const a = synth(t, { voice, sampleRate }); let peak = 0, dc = 0;
    for (const x of a) { assert.ok(Number.isFinite(x)); peak = Math.max(peak, Math.abs(x)); dc += x; }
    assert.ok(peak < .96 && peak > .15, `${voice} ${sampleRate} ${t} 山${peak}`); assert.ok(Math.abs(dc / a.length) < .003, `直流 ${dc / a.length}`);
    assert.ok(Math.abs(a[0]) < 1e-4 && Math.abs(a.at(-1)) < 1e-4);
  }
});
test('母音が続くところにカチッという段差がない', () => {
  const jump = a => { let m = 0; for (let i = 2; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - 2 * a[i - 1] + a[i - 2])); return m; };
  const steady = Math.max(...'aeiou'.split('').map(v => jump(synth(v + v))));
  assert.ok(jump(synth('iuaoeiauoe')) < steady * 1.6);
});
test('どの音も聞こえる大きさで、母音より大きすぎない', () => {
  for (const voice of Object.keys(VOICES)) for (const c of 'p b t d k g m n s sh ch h v l r y'.split(' ')) {
    const r = synthDetailed(`a${c}a`, { voice }), v = rms(seg(r, 0)), x = rms(seg(r, 1)); assert.ok(x > .004 && x < v * 1.1, `${voice} ${c}: ${x.toFixed(4)} / 母音 ${v.toFixed(3)}`); }
});
test('摩擦音の帯域: s は sh より高く、h は低い', () => {
  for (const voice of Object.keys(VOICES)) { const c = x => centroid(seg(synthDetailed(`a${x}a`, { voice }), 1), 24000), s = c('s'), sh = c('sh'), h = c('h');
    assert.ok(s > 5500 && s < 8500, `s ${s}`); assert.ok(sh > 3000 && sh < 5300, `sh ${sh}`); assert.ok(s > sh + 1000 && h < 2000); }
});
test('破裂音は閉じてから開く。有声は閉じても低い声が残る', () => {
  const part = c => { const x = seg(synthDetailed(`a${c}a`), 1); return { hold: rms(x.slice(x.length * .25 | 0, x.length * .5 | 0)), all: rms(x) }; };
  for (const c of 'ptk') { const p = part(c); assert.ok(p.hold < p.all * .12, c + JSON.stringify(p)); }
  for (const c of 'bdg') assert.ok(part(c).hold > .01, c);
});
test('長い音は長く、強い音節は弱い音節より長く高い', () => {
  const d = (t, i, o) => { const g = synthDetailed(t, o).segments[i]; return g.t1 - g.t0; };
  assert.ok(d('taata', 1) > d('tata', 1) * 1.5); assert.ok(d('atta', 1) > d('ata', 1) * 1.4); assert.ok(d('tatata', 1) > d('tatata', 3) * 1.2);
  const r = synthDetailed('tatata'); assert.ok(pitch(seg(r, 1), 24000, 70, 250) > pitch(seg(r, 3), 24000, 70, 250) * 1.04);
});
test('抑揚: 言い切りは沈み、「,」は上がり、問いは頭が高い', () => {
  const lastV = (t, half) => { const r = synthDetailed(t), g = r.segments.findLast(g => 'aeiou'.includes(g.p)), s = r.samples, n = s.length, a = g.t0 * 24000 | 0, b = g.t1 * 24000 | 0, m = (a + b) >> 1; return pitch(half ? s.slice(b - 1400, b - 200) : s.slice(a + 600, m + 400), 24000, 60, 260); };
  assert.ok(lastV('Talan ri maalaa.', 1) < lastV('Talan ri maalaa.', 0)); assert.ok(lastV('Talan ri maalaa,', 1) > lastV('Talan ri maalaa,', 0) * 1.02);
  const q = synthDetailed('Vo talan ko?'), s = synthDetailed('No talan ko.'); assert.ok(pitch(seg(q, 1), 24000, 90, 215) > pitch(seg(s, 1), 24000, 90, 215) * 1.15);
});
test('語の時刻は順に並び、元の文の位置を指す', () => {
  const t = 'Legidu ri, nar chinuvi! “Ee.”', r = synthDetailed(t); assert.deepEqual(r.words.map(w => t.slice(w.start, w.end)), ['Legidu', 'ri', 'nar', 'chinuvi', 'Ee']);
  let p = -1; r.words.forEach((w, i) => { assert.equal(w.index, i); assert.ok(w.t0 >= p && w.t1 > w.t0 && w.t1 <= r.duration + .01); p = w.t0; });
});
test('速さと高さが効き、同じ入力は同じ波形になる', () => {
  assert.ok(synth(S[0], { rate: 2 }).length < synth(S[0]).length * .75); assert.ok(synth(S[0], { rate: .6 }).length > synth(S[0]).length * 1.3);
  assert.deepEqual(synth(S[0]), synth(S[0])); const f = o => pitch(seg(synthDetailed('aa', o), 0).slice(2000, 5000), 24000, o.pitch ? 130 : 90, o.pitch ? 260 : 175); assert.ok(Math.abs(f({ pitch: 1.5 }) / f({}) - 1.5) < .1);
});
test('空・記号・知らない字でも落ちない', () => { for (const t of ['', '...', '日本語', '“”—', '\n\n', 'x q w', '123']) assert.ok(synth(t) instanceof Float32Array); assert.equal(phrases('Ee.\nElo.').length, 2); });
test('WAV の見出し', () => { const w = toWav(new Float32Array(10)); assert.equal(w.length, 64); assert.equal(String.fromCharCode(...w.slice(0, 4)), 'RIFF'); });
test('実時間より十分速い(5倍以上)。長文でも一句ずつ短い時間で返る', () => {
  const t = S.join(' ').repeat(6); synth(t); let worst = 0, sec = 0, all = performance.now(), a = all;
  for (const p of synthPhrases(t)) { const b = performance.now(); worst = Math.max(worst, b - a); a = b; sec += p.samples.length / 24000; }
  all = performance.now() - all; console.log(`  ${sec.toFixed(0)}秒ぶんを ${all.toFixed(0)}ms、一句の最長 ${worst.toFixed(0)}ms`); assert.ok(sec * 1000 / all > 5);
});
