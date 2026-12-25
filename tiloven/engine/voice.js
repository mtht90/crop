// ティロヴェンの声。外部依存なしのフォルマント音声合成(Klatt 型)。ブラウザと Node の両方で動く。
// 流れ: 文 → plan(句・語・音の列と長さ) → tracks(2ms ごとの声道の形) → render(波形)
// しくみと限界は docs/VOICE.md。
import { phonemes } from './phon.js';

export const SAMPLE_RATE = 24000;
/** f0: 基本の高さHz / tract: 声道の長さによるフォルマントの倍率 / oq: 声門の開く割合 / tilt: 高域を落とす強さHz / breath: 息 */
export const VOICES = {
  low:   { ja: '低い声', f0: 112, tract: 1.0,  oq: 0.58, tilt: 4500, breath: 0.020, range: 1.0,  gain: 0.52 },
  high:  { ja: '高い声', f0: 198, tract: 1.15, oq: 0.64, tilt: 3600, breath: 0.030, range: 1.1,  gain: 0.50 },
  child: { ja: '子どもの声', f0: 275, tract: 1.32, oq: 0.62, tilt: 4000, breath: 0.032, range: 1.25, gain: 0.44 },
};
/** 母音の目標フォルマント(低い声のとき) */
export const VOWELS = {
  a: { f: [740, 1260, 2520], b: [85, 95, 150], d: 1.1 },
  e: { f: [470, 1840, 2530], b: [65, 95, 150], d: 1.0 },
  i: { f: [290, 2230, 2960], b: [55, 100, 180], d: 0.9 },
  o: { f: [480, 880, 2480],  b: [65, 80, 130], d: 1.0 },
  u: { f: [320, 800, 2320],  b: [60, 80, 130], d: 0.9 },
};
const LEVEL = { a: .82, e: 1, i: 1.12, o: .88, u: 1.05 }; // 母音ごとの大きさの差をならす
// 子音。k: 種類 / d: 長さms / f: フォルマントの「かなめ」/ mix: となりの母音に寄る割合
// fr: 摩擦・破裂の雑音 [中心Hz, 帯域Hz, 強さ, 素通しの強さ]
const L = [320, 950, 2250], A = [320, 1750, 2700], P = [290, 2020, 2700];
const CONS = {
  p: { k: 'stop', d: 72, burst: 9, asp: 20, f: L, mix: .55, fr: [900, 1500, .16, .05] },
  t: { k: 'stop', d: 66, burst: 12, asp: 20, f: A, mix: .4, fr: [4300, 2400, .34, .05] },
  k: { k: 'stop', d: 62, burst: 20, asp: 26, velar: 1, f: A, mix: .85, fr: [0, 500, .30, .02] },
  b: { k: 'vstop', d: 62, burst: 6, f: L, mix: .55, fr: [900, 1500, .08, .02] },
  d: { k: 'vstop', d: 52, burst: 8, f: A, mix: .4, fr: [4000, 2400, .13, .02] },
  'ɡ': { k: 'vstop', d: 52, burst: 12, velar: 1, f: A, mix: .85, fr: [0, 500, .14, .01] },
  m: { k: 'nasal', d: 72, f: [280, 1000, 2200], mix: .35, nz: 620 },
  n: { k: 'nasal', d: 62, f: [280, 1600, 2600], mix: .3, nz: 900 },
  'ŋ': { k: 'nasal', d: 62, velar: 1, f: [280, 1900, 2600], mix: .6, nz: 1300 },
  s: { k: 'fric', d: 108, f: A, mix: .4, fr: [6300, 2300, .30, .015] },
  'ʃ': { k: 'fric', d: 108, f: P, mix: .3, fr: [3300, 1300, .27, .015], fr2: [5200, 2000, .5] },
  'tʃ': { k: 'affr', d: 52, noise: 70, f: P, mix: .3, fr: [3400, 1400, .30, .02], fr2: [5200, 2000, .5] },
  h: { k: 'h', d: 66, f: [500, 1500, 2500], mix: 1 },
  v: { k: 'vfric', d: 62, f: [300, 1050, 2250], mix: .45, fr: [5500, 5000, .032, .02] },
  l: { k: 'liquid', d: 62, f: [350, 1150, 2750], mix: .2, av: .55 },
  'ɾ': { k: 'tap', d: 26, f: [400, 1550, 2350], mix: .4, av: .22 },
  j: { k: 'liquid', d: 58, f: [280, 2180, 2950], mix: .05, av: .7 },
};
// 弱く読む語(標・代名詞・前置詞・つなぎ)
const WEAK = new Set(('na nar nas lo lor los te ter tes ri rir ris ko kor kos ne ner nes lu lur lus ti tir tis '
  + 'ke o vai shan mu yol ran hesh tan ni pa gu ru osh em vi uma shen dor imo hen ta i a el po eya').split(' '));
const BREATH_BEFORE = new Set('ke o vai shan mu yol ran hesh tan ni pa gu ru osh em vi uma shen dor imo hen ta elem'.split(' '));
const ASKING = new Set('vo vem vemr vems vash vashr vashs vani vara vayol vashen vatu'.split(' '));
const PAUSE = { ',': 210, ';': 300, ':': 280, '.': 430, '?': 430, '!': 400, '…': 520, '—': 260, '/': 300, '\n': 560 };
const MAX_WORDS = 11; // これより長い句では、前置詞・つなぎの前で息をつぐ

/** 文を句に分ける。[{words:[{text,start,end}], end:'.'など, asks, pause}] start/end は元の文字位置 */
export function phrases(text) {
  const out = []; let cur = [], sentence = [];
  const flush = (end) => {
    if (cur.length) { const p = { words: cur, end, pause: PAUSE[end] ?? 120, asks: !sentence.length && cur[0].text.toLowerCase() === 'vo', exclaims: false, first: !sentence.length }; out.push(p); sentence.push(p); cur = []; }
    else if (sentence.length && PAUSE[end] > sentence.at(-1).pause) { const p = sentence.at(-1); p.pause = PAUSE[end]; p.end = end; }
    if ('.?!…\n'.includes(end)) { const q = end === '?', x = end === '!'; sentence.forEach(p => { p.asks ||= q; p.exclaims ||= x; }); sentence = []; }
  };
  for (const m of text.matchAll(/[A-Za-z]+|[,.;:?!…—\/\n]/g)) {
    if (/[A-Za-z]/.test(m[0])) {
      const w = m[0].toLowerCase(); if (!phonemes(w).length) continue;
      if (cur.length >= MAX_WORDS - 3 && BREATH_BEFORE.has(w) && cur.length >= 6) flush('~');
      cur.push({ text: m[0], start: m.index, end: m.index + m[0].length });
    } else flush(m[0]);
  }
  if (cur.length) flush('.'); // 句読点なしで終わったら言い切りとみなす
  return out;
}

const isV = p => 'aeiou'.includes(p[0]);
const lerp = (a, b, x) => a + (b - a) * x;

/** 句 → 音の列(長さは秒) */
function segments(ph, rate) {
  const segs = [];
  ph.words.forEach((w, wi) => {
    const text = w.text.toLowerCase(), list = phonemes(text), weak = WEAK.has(text); let nth = 0;
    list.forEach((s, i) => {
      const long = s.endsWith('ː'), p = long ? s.slice(0, -1) : s, g = { p, long, wi, weak, first: i === 0, v: isV(p) };
      if (g.v) { g.stress = nth === 0 && !weak; nth++; g.dur = (g.stress ? 118 : weak ? 72 : 84) * VOWELS[p].d * (long ? 1.75 : 1); }
      else { const c = CONS[p]; g.c = c; g.dur = c.d * (long ? (c.k === 'stop' || c.k === 'vstop' || c.k === 'affr' ? 2.1 : 1.8) : 1); }
      segs.push(g);
    });
  });
  segs.forEach((g, i) => {
    const a = segs[i - 1], b = segs[i + 1];
    if (!g.v && ((a && !a.v) || (b && !b.v)) && !g.long) g.dur *= .85;
    if (g.v && b && b.long && !b.v) g.dur *= .88;                       // つまる音の前は短い
    if (g.v && a?.v && g.first && !g.weak) g.hiatus = true;             // 母音で始まる語の頭を区切る
    if (g.c?.k === 'tap' && !g.long && !a) g.dur *= 1.4;
  });
  const last = segs.findLastIndex(g => g.v);                            // 句の終わりを延ばす
  if (last >= 0) { segs[last].dur *= ph.end === '~' ? 1.15 : 1.4; segs[last].final = true; }
  let t = 0;
  for (const g of segs) {
    const r = g.v ? rate : 1 + (rate - 1) * .7;                         // 速さは主に母音で調節する
    g.closure = g.dur / 1000 / r; g.dur = g.closure;
    if (g.c?.burst) { g.dur += (g.c.burst + (g.c.asp || 0)) / 1000; }
    if (g.c?.noise) g.dur += g.c.noise / 1000 / r;
    g.t0 = t; t += g.dur; g.t1 = t;
  }
  return { segs, dur: t };
}

/** 抑揚。[秒, 半音] の折れ線 */
function melody(ph, segs, dur) {
  const pts = [], asks = ph.asks, top = ph.exclaims ? 1.35 : 1;
  const base = x => (asks ? lerp(3.2, -1.2, x) : lerp(ph.first ? 1.6 : .7, -1.8, x));  // だんだん下がる(引き潮)
  let lead = true; pts.push([0, base(0) + (asks && ph.first ? 1.5 : 0)]);
  for (const g of segs) if (g.v) {
    const mid = (g.t0 + g.t1) / 2, x = mid / dur; let s = base(x);
    const asker = asks && ph.first && ASKING.has(ph.words[g.wi].text.toLowerCase());
    if (asker) s += 6;                                                 // 問いは頭の語が高い
    else if (g.stress) { s += (lead ? 4.2 : 2.7) * top * (asks ? .75 : 1) * (1 - .3 * x); lead = false; }  // 先頭の動詞がいちばん高い
    else if (!g.weak) s -= .3;
    if (g.final) {
      const e = ph.end;
      if (e === ',' || e === '~' || e === '—' || e === ':') { pts.push([lerp(g.t0, g.t1, .25), s - 1.2], [g.t1, s + 2.2]); continue; } // まだ続く
      if (e === '?') { pts.push([lerp(g.t0, g.t1, .2), s], [g.t1, base(1) - .6]); continue; }   // 問いは上げずに、浅く着地
      pts.push([lerp(g.t0, g.t1, .15), s], [g.t1, base(1) - 3.4]); continue;                    // 言い切りは深く沈む
    }
    pts.push([g.t0 + (g.t1 - g.t0) * (g.stress ? .45 : .5), s]);
  }
  pts.push([dur + .01, pts.at(-1)[1]]);
  return pts;
}

const STEP = .002;
const NAMES = ['f0', 'av', 'ah', 'af', 'vb', 'F1', 'F2', 'F3', 'B1', 'B2', 'B3', 'nz', 'np', 'q1', 'w1', 'a1', 'q2', 'w2', 'a2', 'by'];

/** 音の列 → 2ms ごとの声道の形 */
function tracks(ph, segs, dur, voice, pitch) {
  const lead = .012, tail = .05, n = Math.ceil((dur + lead + tail) / STEP) + 2, T = {};
  for (const k of NAMES) T[k] = new Float32Array(n);
  const scale = voice.tract;
  // それぞれの子音の縁のフォルマント
  const vowelNear = (i, d) => { for (let j = i + d; segs[j]; j += d) if (segs[j].v) return VOWELS[segs[j].p].f; return null; };
  const edge = (c, v) => {
    if (!v) return c.f.slice();
    if (c.velar && c.k !== 'nasal') return [320, v[1] < 1000 ? v[1] * 1.12 : v[1] + 170, lerp(v[2], v[1] + 450, .5)];
    return c.f.map((f, j) => j === 0 && c.k !== 'h' ? lerp(f, v[0], c.mix * .35) : lerp(f, v[j], c.mix));
  };
  segs.forEach((g, i) => {
    if (g.v) { g.F = VOWELS[g.p].f; return; }
    const pv = vowelNear(i, -1), nv = vowelNear(i, 1);
    g.Fa = edge(g.c, pv || nv); g.Fb = edge(g.c, nv || pv);
    g.near = nv || pv || VOWELS.a.f;
  });
  const smooth = x => x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
  let si = 0;
  const mel = melody(ph, segs, dur); let mi = 0;
  for (let k = 0; k < n; k++) {
    const t = k * STEP - lead;
    while (si < segs.length - 1 && t >= segs[si].t1) si++;
    const g = segs[si], prev = segs[si - 1], next = segs[si + 1], u = Math.min(g.dur, Math.max(0, t - g.t0)), x = u / g.dur, inside = t >= -.004 && t < dur;
    // 高さ
    while (mi < mel.length - 2 && t > mel[mi + 1][0]) mi++;
    const [t0, s0] = mel[mi], [t1, s1] = mel[mi + 1];
    let st = lerp(s0, s1, smooth((t - t0) / Math.max(1e-6, t1 - t0))) * voice.range;
    st += .13 * Math.sin(t * 2 * Math.PI * 5.1 + 1) * Math.sin(t * 2 * Math.PI * 2.3);  // わずかなゆらぎ
    if (g.c && 'stop vstop fric affr vfric'.includes(g.c.k)) st -= .5;
    T.f0[k] = voice.f0 * pitch * 2 ** (st / 12);
    // 形
    let F, B = [70, 100, 160], av = 0, ah = 0, af = 0, vb = 0, nz = 270, fr = null, fr2 = null;
    if (g.v) {
      const w = Math.min(.055, g.dur * .42); F = g.F.slice(); B = VOWELS[g.p].b;
      if (prev && u < w) { const s = prev.v ? .5 + .5 * smooth(u / w) : smooth(u / w), e = prev.v ? prev.F : prev.Fb; F = F.map((f, j) => lerp(e[j], f, s)); }
      if (next && g.dur - u < w) { const r = g.dur - u, s = next.v ? .5 + .5 * smooth(r / w) : smooth(r / w), e = next.v ? next.F : next.Fa; F = F.map((f, j) => lerp(e[j], f, s)); }
      av = (g.stress ? 1 : g.weak ? .72 : .8) * LEVEL[g.p];
      if (g.hiatus && u < .028) av *= .3;
      if (g.final && !next) { av *= 1 - .75 * smooth((x - .45) / .55); ah = .05 * smooth((x - .5) / .5); }
      ah += voice.breath;
      if (prev?.c?.k === 'nasal' && u < .035) nz = lerp(prev.c.nz * .7, 270, u / .035);
      if (next?.c?.k === 'nasal' && g.dur - u < .045) nz = lerp(next.c.nz * .7, 270, (g.dur - u) / .045);
    } else {
      const c = g.c, s = smooth(x); F = g.Fa.map((f, j) => lerp(f, g.Fb[j], s));
      const rel = u - g.closure;  // 閉鎖が開いてからの時間
      if (c.velar && c.fr) { fr = c.fr.slice(); fr[0] = Math.max(1000, g.Fb[1] * 1.05); } else fr = c.fr;
      fr2 = c.fr2;
      const spoken = next || c.k !== 'stop'; // 語末の破裂は弱く
      switch (c.k) {
        case 'stop': case 'vstop':
          if (rel < 0) { if (c.k === 'vstop') vb = .5 * (g.long ? Math.max(.35, 1 - x) : 1); }
          else if (rel * 1000 < c.burst) { af = spoken ? 1 : .5; if (c.k === 'vstop') av = .35; }
          else { ah = .24 * (1 - (rel * 1000 - c.burst) / c.asp * .6); B = [220, 130, 180]; F[0] = lerp(F[0], g.near[0], .5); }
          break;
        case 'affr': if (rel >= 0) { const y = rel / (g.dur - g.closure); af = Math.min(1, .75 + y) * (y > .8 ? (1 - y) / .2 * .7 + .3 : 1); } break;
        case 'fric': af = Math.min(1, x / .3, (1 - x) / .2 + .2); ah = .03; break;
        case 'vfric': av = .42; af = 1; B = [120, 150, 220]; break;
        case 'h': ah = .30; av = x > .75 ? .25 : 0; B = [240, 140, 200]; F = g.near.slice(); break;
        case 'nasal': av = .36; nz = c.nz; B = [70, 220, 260]; break;
        default: av = c.av * (g.long ? 1.05 : 1); B = c.k === 'tap' ? [120, 160, 220] : [80, 130, 200];
      }
    }
    if (!inside) { av = ah = af = vb = 0; }
    T.av[k] = av; T.ah[k] = ah; T.af[k] = af; T.vb[k] = vb;
    for (let j = 0; j < 3; j++) { T['F' + (j + 1)][k] = F[j] * scale; T['B' + (j + 1)][k] = B[j] * (.6 + .4 * scale); }
    // 声の高さが F1 を越えたら F1 を引き上げる(高い声の i, u)
    T.F1[k] = Math.max(T.F1[k], T.f0[k] * 1.05);
    T.nz[k] = nz * scale; T.np[k] = 270 * scale;
    const fs = .6 + .4 * scale;
    if (fr) { T.q1[k] = fr[0] * (c_velar(g) ? scale : fs); T.w1[k] = fr[1]; T.a1[k] = fr[2]; T.by[k] = fr[3]; }
    if (fr2) { T.q2[k] = fr2[0] * fs; T.w2[k] = fr2[1]; T.a2[k] = fr[2] * fr2[2]; }
    if (!fr) for (const p of ['q1', 'w1', 'a1', 'by']) T[p][k] = k ? T[p][k - 1] : 0;
    if (!fr2) { T.q2[k] = 5000; T.w2[k] = 2000; T.a2[k] = 0; }
  }
  for (const [p, w] of [['av', 6], ['vb', 6], ['ah', 4], ['af', 2], ['F1', 3], ['F2', 4], ['F3', 4], ['B1', 4], ['B2', 4], ['B3', 4], ['nz', 5], ['f0', 6]]) T[p] = box(T[p], w);
  T.n = n; T.lead = lead; return T;
}
const c_velar = g => !!g.c?.velar;
function box(a, w) { // なまらせて、カチッという音を防ぐ
  const o = new Float32Array(a.length); let s = 0; const h = w >> 1, m = 2 * h + 1, at = i => a[i < 0 ? 0 : i >= a.length ? a.length - 1 : i];
  for (let i = -h; i <= h; i++) s += at(i);
  for (let i = 0; i < a.length; i++) { o[i] = s / m; s += at(i + h + 1) - at(i - h); }
  return o;
}

const TAU = 2 * Math.PI;
class Res { // 二次の共鳴器(直流利得 1)
  constructor(sr) { this.sr = sr; this.y1 = this.y2 = 0; }
  set(f, b) { f = Math.min(f, this.sr * .46); const r = Math.exp(-Math.PI * b / this.sr); this.c = -r * r; this.b = 2 * r * Math.cos(TAU * f / this.sr); this.a = 1 - this.b - this.c; }
  run(x) { const y = this.a * x + this.b * this.y1 + this.c * this.y2; this.y2 = this.y1; this.y1 = y; return y; }
}
class Band extends Res { // 帯域通過(頂点の利得およそ 1)
  set(f, b) { super.set(f, b); this.g = (1 + this.c) / 2; this.x1 = this.x1 || 0; this.x2 = this.x2 || 0; }
  run(x) { const y = this.g * (x - this.x2) + this.b * this.y1 + this.c * this.y2; this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y; return y; }
}
class Zero { // 反共鳴(鼻音)
  constructor(sr) { this.sr = sr; this.x1 = this.x2 = 0; }
  set(f, b) { const r = Math.exp(-Math.PI * b / this.sr), c = -r * r, B = 2 * r * Math.cos(TAU * f / this.sr), a = 1 - B - c; this.a = 1 / a; this.b = -B / a; this.c = -c / a; }
  run(x) { const y = this.a * x + this.b * this.x1 + this.c * this.x2; this.x2 = this.x1; this.x1 = x; return y; }
}

function render(T, voice, sr, seed) {
  const N = Math.floor((T.n - 2) * STEP * sr), out = new Float32Array(N);
  const r1 = new Res(sr), r2 = new Res(sr), r3 = new Res(sr), r4 = new Res(sr), r5 = new Res(sr), np = new Res(sr), nz = new Zero(sr), vbr = new Res(sr), q1 = new Band(sr), q2 = new Band(sr);
  r4.set(3450 * voice.tract, 220); r5.set(4400 * voice.tract, 300); vbr.set(190 * voice.tract, 120);
  const has5 = 4400 * voice.tract < sr * .46, has4 = 3450 * voice.tract < sr * .46;
  let rnd = (seed * 2654435761 + 12345) >>> 0; const noise = () => { rnd ^= rnd << 13; rnd >>>= 0; rnd ^= rnd >>> 17; rnd ^= rnd << 5; rnd >>>= 0; return rnd / 2147483648 - 1; };
  const OS = 4, tiltK = 1 - Math.exp(-TAU * voice.tilt / sr), hpR = Math.exp(-TAU * 45 / sr), NB = Math.sqrt(sr / 24000);
  let ph = 0, tl = 0, hx = 0, hy = 0, kPrev = -1, ls = 0, jit = 1, an = 0;
  const fr = 1 / (STEP * sr);
  const at = (a, k, x) => a[k] + (a[k + 1] - a[k]) * x;
  let ctl = 0;
  for (let i = 0; i < N; i++) {
    const pos = i * fr, k = pos | 0, x = pos - k;
    if (ctl-- <= 0) { // 係数は 0.5ms ごとに更新
      ctl = Math.max(1, Math.round(sr * .0005)) - 1;
      r1.set(at(T.F1, k, x), at(T.B1, k, x)); r2.set(at(T.F2, k, x), at(T.B2, k, x)); r3.set(at(T.F3, k, x), at(T.B3, k, x));
      np.set(T.np[k], 100); nz.set(at(T.nz, k, x), 100);
      if (k !== kPrev) { if (T.q1[k]) q1.set(T.q1[k], T.w1[k]); else if (!q1.g) q1.set(4000, 2000); q2.set(T.q2[k] || 5000, T.w2[k] || 2000); kPrev = k; }
    }
    // 声門の波(流れの微分)。4倍で作って平均し、折り返しを減らす
    const dp = at(T.f0, k, x) * jit / sr / OS; let g = 0;
    for (let o = 0; o < OS; o++) { ph += dp; if (ph >= 1) { ph -= 1; jit = 1 + noise() * .006; } if (ph < voice.oq) { const z = ph / voice.oq; g += 2 * z - 3 * z * z; } }
    g /= OS; tl += tiltK * (g - tl);
    const nn = noise() * NB, open = ph < voice.oq ? 1 : .45, av = at(T.av, k, x);
    an = .35 * an + .65 * nn; // 息の雑音は少しやわらかく
    let y = tl * av + an * at(T.ah, k, x) * (av > .05 ? open : 1) * .5;
    y = nz.run(np.run(y)); y = r3.run(r2.run(r1.run(y))); if (has4) y = r4.run(y); if (has5) y = r5.run(y);
    const af = at(T.af, k, x); // 並列側: 摩擦と破裂。声道の微分にあたる高域上げをここで合わせる
    const fz = nn * af * (av > .2 ? open : 1), pz = (q1.run(fz) * T.a1[k] + q2.run(fz) * T.a2[k]) * 2.0 + fz * T.by[k];
    const vb = vbr.run(tl * at(T.vb, k, x)) * .5;
    let s = y + pz + vb;
    const h = s - hx + hpR * hy; hx = s; hy = h; s = h * .55 * voice.gain;  // 直流を除く
    const m = Math.abs(s); out[i] = m < .6 ? s : Math.sign(s) * (.6 + .35 * Math.tanh((m - .6) / .35)); // やわらかい天井
    ls = out[i];
  }
  const fade = Math.min(N >> 1, Math.round(.008 * sr)); // 端を必ず 0 にする
  for (let i = 0; i < fade; i++) { const w = .5 - .5 * Math.cos(Math.PI * i / fade); out[i] *= w; out[N - 1 - i] *= w; }
  return out;
}

const pickVoice = v => typeof v === 'object' && v ? { ...VOICES.low, ...v } : VOICES[v] || VOICES.low;
const clamp = (x, a, b) => Math.min(b, Math.max(a, Number.isFinite(x) ? x : 1));

/** 句をひとつずつ合成する。{samples, words:[{index,text,start,end,t0,t1}], pause} t は句の頭からの秒 */
export function* synthPhrases(text, { rate = 1, pitch = 1, voice = 'low', sampleRate = SAMPLE_RATE } = {}) {
  rate = clamp(rate, .4, 2.5); pitch = clamp(pitch, .5, 2); const v = pickVoice(voice); let index = 0, seed = 1;
  const list = phrases(text);
  for (let i = 0; i < list.length; i++) {
    const ph = list[i], { segs, dur } = segments(ph, rate), T = tracks(ph, segs, dur, v, pitch), samples = render(T, v, sampleRate, seed++);
    const words = ph.words.map((w, wi) => { const s = segs.filter(g => g.wi === wi); return { index: index + wi, ...w, t0: s[0].t0 + T.lead, t1: s.at(-1).t1 + T.lead }; });
    index += ph.words.length;
    yield { samples, words, segments: segs.map(g => ({ p: g.p, long: g.long, t0: g.t0 + T.lead, t1: g.t1 + T.lead })), pause: i < list.length - 1 ? ph.pause / 1000 / rate : 0 };
  }
}
/** 文ぜんぶを合成し、語の時刻も返す */
export function synthDetailed(text, opts = {}) {
  const sr = opts.sampleRate || SAMPLE_RATE, parts = [], words = [], segs = []; let n = 0;
  for (const p of synthPhrases(text, { ...opts, sampleRate: sr })) {
    const off = n / sr; parts.push([n, p.samples]); n += p.samples.length + Math.round(p.pause * sr);
    for (const w of p.words) words.push({ ...w, t0: w.t0 + off, t1: w.t1 + off });
    for (const g of p.segments) segs.push({ ...g, t0: g.t0 + off, t1: g.t1 + off });
  }
  const samples = new Float32Array(n); for (const [o, s] of parts) samples.set(s, o);
  return { samples, sampleRate: sr, words, segments: segs, duration: n / sr };
}
export const synth = (text, opts) => synthDetailed(text, opts).samples;

/** 16bit モノラル WAV */
export function toWav(samples, sampleRate = SAMPLE_RATE) {
  const b = new ArrayBuffer(44 + samples.length * 2), d = new DataView(b), str = (o, s) => { for (let i = 0; i < s.length; i++) d.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); d.setUint32(4, 36 + samples.length * 2, true); str(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
  d.setUint32(24, sampleRate, true); d.setUint32(28, sampleRate * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); str(36, 'data'); d.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) d.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), true);
  return new Uint8Array(b);
}

// ---- ブラウザでの再生 ----
let ctx = null, current = null;
/**
 * 読み上げる。クリックなどの操作の中で呼ぶこと(ブラウザの決まり)。前の読み上げは止まる。
 * opts: rate, pitch, voice, volume, onWord({index,text,start,end}), onEnd({stopped}), context
 * 返り値: { stop(), done: Promise<{stopped}> }
 * 句ごとに合成しては画面に制御を返すので、長い文でも固まらない。
 */
export function speak(text, opts = {}) {
  current?.stop();
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!opts.context && !AC) { const done = Promise.reject(new Error('このブラウザでは音を出せません')); return { stop() {}, done }; }
  const ac = opts.context || (ctx ||= new AC()); 
  const resumed = ac.state === 'running' ? null : ac.resume(); // 必ず操作の中で(同期的に)呼ぶ
  const gain = ac.createGain(); gain.gain.value = opts.volume ?? 1; gain.connect(ac.destination);
  const nodes = new Set(), timers = new Set(); let over = false, finish;
  const done = new Promise(r => { finish = r; });
  const wait = ms => new Promise(r => { const t = setTimeout(() => { timers.delete(t); r(); }, ms); timers.add(t); });
  const end = stopped => { if (over) return; over = true; timers.forEach(clearTimeout); if (current === handle) current = null; const r = { stopped }; finish(r); opts.onEnd?.(r); };
  const handle = { done, stop() {
    if (over) return; const t = ac.currentTime; 
    gain.gain.setValueAtTime(gain.gain.value, t); gain.gain.linearRampToValueAtTime(0, t + .015);
    nodes.forEach(n => { try { n.stop(t + .02); } catch {} }); setTimeout(() => gain.disconnect(), 60); end(true);
  } };
  current = handle;
  const later = (when, f) => { // 時計は音の側に合わせる
    const tick = () => { if (over) return; const d = when - ac.currentTime; if (d <= .008) f(); else { const t = setTimeout(() => { timers.delete(t); tick(); }, Math.min(250, d * 1000)); timers.add(t); } };
    tick();
  };
  (async () => {
    try { await resumed; } catch {}
    if (over) return;
    let at = ac.currentTime + .06, last = null;
    for (const p of synthPhrases(text, opts)) {
      if (over) return;
      if (at < ac.currentTime + .02) at = ac.currentTime + .03;
      const buf = ac.createBuffer(1, p.samples.length, opts.sampleRate || SAMPLE_RATE); buf.getChannelData(0).set(p.samples);
      const src = ac.createBufferSource(); src.buffer = buf; src.connect(gain); nodes.add(src); src.start(at);
      src.addEventListener('ended', () => nodes.delete(src)); last = at + buf.duration;
      if (opts.onWord) for (const w of p.words) later(at + w.t0, () => opts.onWord({ index: w.index, text: w.text, start: w.start, end: w.end, duration: w.t1 - w.t0 }));
      at = last + p.pause;
      do { await wait(0); if (at - ac.currentTime > 6) await wait(300); } while (!over && at - ac.currentTime > 6); // 先を作りすぎない
    }
    if (last === null) end(false); else later(last, () => { gain.disconnect(); end(false); });
  })().catch(e => { console.error(e); end(true); });
  return handle;
}
export const stopSpeaking = () => current?.stop();
