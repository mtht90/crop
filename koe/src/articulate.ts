// 拍の並び → 舌・あご・唇・軟口蓋・声帯の動き(時間の流れ)→ 声道の物理計算(tract.ts)→ 声。
//
// 調音の時間の流れは 2 層でできている(Öhman 1966、Story 2005 の考え方):
//   1. 母音から母音へ、舌の本体・あご・唇がなめらかに移っていく「土台」(VowelP)
//   2. その上に重なる、子音の「せばめ」(Gesture: どこを・どこまで・どれだけの幅で)
// さらに、軟口蓋(鼻への入り口)の開き、声帯の開き(息)と振動、肺の圧力、声の高さを並べる。
// 破裂・摩擦・鼻音・息の音は、どれも声道の中の空気の流れから計算で出てくる。

import { Tract, FS, DX } from './tract';
import { VOWELS, NEUTRAL, vowelArea, applyGesture, type VowelP, type Gesture } from './artic';
import type { Mora, Cons, Vowel } from './lang/ja/kana';
import { japaneseProsody, type MoraTiming } from './lang/ja/intonation';
import { fujisaki, singingF0, type Note } from './prosody';
import { vowelDuration, specialMoraDuration, hashJitter, type DurationContext } from './lang/ja/duration';

// ---------- 声の種類 ----------
export type VoiceKind = 'male' | 'female' | 'child';
// length: 声道の長さ cm、lg: 声帯の長さ cm、leak: 閉じきらないすき間 cm^2(女性・子どもは息がまじりやすい)
export const VOICE_KINDS: Record<VoiceKind, { label: string; length: number; pitch: number; lg: number; leak: number }> = {
  male: { label: '男声', length: 17.5, pitch: 50, lg: 1.4, leak: 0.003 },
  female: { label: '女声', length: 14.5, pitch: 60, lg: 1.0, leak: 0.006 },
  child: { label: '子ども', length: 12, pitch: 66, lg: 0.8, leak: 0.012 },
};

// ---------- 子音の作り方 ----------
type Manner = 'stop' | 'fric' | 'affr' | 'nasal' | 'flap' | 'glide' | 'h' | 'none';
type Place = 'lab' | 'alv' | 'post' | 'pal' | 'vel' | 'uvu' | 'glot';
interface ConsSpec { place: Place; manner: Manner; voiced: boolean; y?: boolean; frArea?: number }

const C: Record<Cons, ConsSpec> = {
  '': { place: 'glot', manner: 'none', voiced: true },
  k: { place: 'vel', manner: 'stop', voiced: false },
  g: { place: 'vel', manner: 'stop', voiced: true },
  ky: { place: 'pal', manner: 'stop', voiced: false, y: true },
  gy: { place: 'pal', manner: 'stop', voiced: true, y: true },
  s: { place: 'alv', manner: 'fric', voiced: false, frArea: 0.07 },
  z: { place: 'alv', manner: 'affr', voiced: true, frArea: 0.09 },
  sh: { place: 'post', manner: 'fric', voiced: false, frArea: 0.12, y: true },
  j: { place: 'post', manner: 'affr', voiced: true, frArea: 0.13, y: true },
  t: { place: 'alv', manner: 'stop', voiced: false },
  d: { place: 'alv', manner: 'stop', voiced: true },
  ts: { place: 'alv', manner: 'affr', voiced: false, frArea: 0.07 },
  ch: { place: 'post', manner: 'affr', voiced: false, frArea: 0.12, y: true },
  n: { place: 'alv', manner: 'nasal', voiced: true },
  ny: { place: 'pal', manner: 'nasal', voiced: true, y: true },
  m: { place: 'lab', manner: 'nasal', voiced: true },
  my: { place: 'lab', manner: 'nasal', voiced: true, y: true },
  h: { place: 'glot', manner: 'h', voiced: false },
  hy: { place: 'pal', manner: 'fric', voiced: false, frArea: 0.16, y: true },
  f: { place: 'lab', manner: 'fric', voiced: false, frArea: 0.14 },
  b: { place: 'lab', manner: 'stop', voiced: true },
  by: { place: 'lab', manner: 'stop', voiced: true, y: true },
  p: { place: 'lab', manner: 'stop', voiced: false },
  py: { place: 'lab', manner: 'stop', voiced: false, y: true },
  r: { place: 'alv', manner: 'flap', voiced: true },
  ry: { place: 'alv', manner: 'flap', voiced: true, y: true },
  y: { place: 'pal', manner: 'glide', voiced: true },
  w: { place: 'lab', manner: 'glide', voiced: true },
};

/** せばめる場所: 唇の出口からの距離(cm、男性の声道 17.5 cm のとき)と、せばめの幅 */
function placeOf(place: Place, v: Vowel): { at: number; width: number } {
  const front = v === 'i' || v === 'e';
  switch (place) {
    case 'lab': return { at: 0, width: 0.7 };
    case 'alv': return { at: 1.9, width: 0.75 }; // 歯ぐき(上の前歯のすぐうしろ)
    case 'post': return { at: 2.7, width: 1.3 }; // 歯ぐきのうしろ〜硬口蓋の前
    case 'pal': return { at: 3.9, width: 1.5 }; // 硬口蓋
    case 'vel': return { at: front ? 5.0 : 6.3, width: 1.2 }; // 軟口蓋(前の母音では前に寄る)
    case 'uvu': return { at: 7.6, width: 1.5 }; // 口蓋垂(「ん」で終わるとき)
    default: return { at: 0, width: 1 };
  }
}

// ---------- 時間の流れ ----------
class Track {
  t: number[] = [];
  v: number[] = [];
  constructor(init: number) { this.add(0, init); }
  add(t: number, v: number) {
    // 後から前の時刻を足したときは、そこから先を捨てる(新しい動きが優先)
    while (this.t.length && this.t[this.t.length - 1] > t) { this.t.pop(); this.v.pop(); }
    this.t.push(t); this.v.push(v);
  }
  last() { return this.v[this.v.length - 1]; }
  /** 時刻 t まで今の値を保つ(その先の動きの起点を作る) */
  hold(t: number) { this.add(t, this.valueAt(t)); }
  private valueAt(x: number) { return this.at(x); }
  at(x: number): number {
    const { t, v } = this;
    if (x <= t[0]) return v[0];
    if (x >= t[t.length - 1]) return v[v.length - 1];
    let lo = 0, hi = t.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (t[mid] <= x) lo = mid; else hi = mid; }
    const span = t[hi] - t[lo];
    if (span <= 0) return v[hi];
    // なめらかな動き(はじめと終わりがゆっくり)
    const u = (x - t[lo]) / span;
    const s = u * u * (3 - 2 * u);
    return v[lo] + (v[hi] - v[lo]) * s;
  }
}

const VKEYS = ['X', 'D', 'W', 'back', 'jaw', 'lip'] as const;

export interface ArtFrame {
  /** 声道の断面積(のど→唇) */
  A: Float32Array;
  velum: number;
  /** 声門のすき間(このフレームの最大と平均) */
  agMax: number;
  agMean: number;
  agMin: number;
  /** 乱流(摩擦・破裂の音)が出ている管の番号。出ていなければ -1 */
  noiseAt: number;
  jaw: number;
  lip: number;
  f0: number;
}

export interface Utterance {
  sampleRate: number;
  samples: Float32Array;
  duration: number;
  morae: Mora[];
  /** 各拍の始まりと終わり(秒) */
  times: [number, number][];
  /** 計算中に記録した声道の様子(約 86 回/秒) */
  frames: ArtFrame[];
  frameRate: number;
  frameAt(t: number): ArtFrame;
  sections: number;
  /** 各拍の時刻(母音の始まりを含む) */
  timing: MoraTiming[];
  /** 声の高さの目標(Hz、F0_STEP 秒ごと) */
  f0Plan: Float32Array;
  f0Step: number;
}

export interface SpeakOptions {
  voice: VoiceKind;
  pitch: number; // 基準の高さ(MIDI ノート番号)
  speed: number; // 1 = ふつう
  sing?: { melody: [number, number][]; beat: number };
  /** 拍の時刻と声の高さだけを決めて、音の計算はしない(調整・検証用) */
  planOnly?: boolean;
  /** 手で直した長さと高さ(辞書と規則で決めたものの上にかける) */
  edit?: ProsodyEdit;
}

/**
 * 抑揚と長さの手直し。添字は拍(morae)の番号。位置は「拍の番号 + 拍の中の割合」で持つので、長さを変えても線がずれない
 */
export interface ProsodyEdit {
  /** 拍の長さの倍率(1 = そのまま) */
  len?: number[];
  /** 拍の高さのずらし(半音) */
  semi?: number[];
  /** 手で描いた高さの線: 線ごとに [位置, 半音(基準の高さ pitch からの差)] の列。描いたところは自動の高さを置きかえる */
  draw?: [number, number][][];
}

/** 拍の位置(番号 + 割合)を時刻へ */
export function posToTime(tm: MoraTiming[], pos: number): number {
  if (!tm.length) return 0;
  const i = Math.max(0, Math.min(tm.length - 1, Math.floor(pos)));
  const f = Math.max(0, Math.min(1, pos - i));
  return tm[i].start + f * (tm[i].end - tm[i].start);
}
/** 時刻を拍の位置へ */
export function timeToPos(tm: MoraTiming[], t: number): number {
  if (!tm.length) return 0;
  let i = 0;
  while (i < tm.length - 1 && t >= tm[i].end) i++;
  const d = tm[i].end - tm[i].start;
  return i + Math.max(0, Math.min(1, d > 0 ? (t - tm[i].start) / d : 0));
}

/** 手直しを、自動で決めた声の高さ(Hz の列)にかける */
function applyPitchEdit(f0: Float32Array, step: number, tm: MoraTiming[], morae: Mora[], base: number, e: ProsodyEdit) {
  const N = f0.length;
  if (e.semi?.some((v) => v)) {
    // 拍ごとのずらしを階段にして、境目を 30 ms ほどでなめらかにつなぐ
    const off = new Float32Array(N);
    for (let i = 0; i < tm.length; i++) {
      let v = e.semi[i] ?? 0;
      if (morae[i].kind === 'pause') {
        // 区切りの中は、前後の拍の値をそのまま続ける(線が跳ねないように)
        v = e.semi[i - 1] ?? e.semi[i + 1] ?? 0;
      }
      const a = Math.max(0, Math.round(tm[i].start / step)), b = Math.min(N, Math.round(tm[i].end / step));
      for (let k = a; k < b; k++) off[k] = v;
      if (i === tm.length - 1) for (let k = b; k < N; k++) off[k] = v;
    }
    const W = Math.max(1, Math.round(0.015 / step));
    let cur = off;
    for (let pass = 0; pass < 2; pass++) {
      const cs = new Float64Array(N + 1);
      for (let k = 0; k < N; k++) cs[k + 1] = cs[k] + cur[k];
      const nx = new Float32Array(N);
      for (let k = 0; k < N; k++) {
        const lo = Math.max(0, k - W), hi = Math.min(N, k + W + 1);
        nx[k] = (cs[hi] - cs[lo]) / (hi - lo);
      }
      cur = nx;
    }
    for (let k = 0; k < N; k++) f0[k] *= Math.pow(2, cur[k] / 12);
  }
  for (const line of e.draw ?? []) {
    if (line.length < 2) continue;
    const pts = line.map(([p, v]) => [posToTime(tm, p), v] as const).sort((x, y) => x[0] - y[0]);
    const t0 = pts[0][0], t1 = pts[pts.length - 1][0];
    const R = 0.012; // 線の端は 12 ms でなじませる
    let j = 0;
    for (let k = Math.max(0, Math.floor((t0 - R) / step)); k < N && k * step <= t1 + R; k++) {
      const t = k * step;
      const tc = Math.min(t1, Math.max(t0, t));
      while (j < pts.length - 2 && pts[j + 1][0] < tc) j++;
      const [ta, va] = pts[j], [tb, vb] = pts[j + 1];
      const v = tb > ta ? va + ((vb - va) * (tc - ta)) / (tb - ta) : vb;
      const w = t < t0 ? 1 - (t0 - t) / R : t > t1 ? 1 - (t - t1) / R : 1;
      const lf = Math.log(f0[k]), lt = Math.log(base) + (v / 12) * Math.LN2;
      f0[k] = Math.exp(lf + (lt - lf) * Math.max(0, Math.min(1, w)));
    }
  }
}

/**
 * 無声の音で声帯をどれだけ開くか(休んでいるときのすき間 cm^2。振動を止めると、さらに 0.08 cm^2 開く)と、
 * 有気音の長さ(秒、「か」行)。人の録音と比べて決める
 */
export const GLOTTAL_GESTURES = { stop: 0.12, release: 0.3, fric: 0.12, devoiced: 0.1, vot: 0.03, rest: 0.08 };

export function speak(morae: Mora[], opt: SpeakOptions): Utterance {
  const vk = VOICE_KINDS[opt.voice];
  const scale = vk.length / 17.5; // 場所(cm)を声道の長さに合わせる
  const sing = opt.sing;

  // ---- トラック ----
  const V: Record<(typeof VKEYS)[number], Track> = Object.fromEntries(VKEYS.map((k) => [k, new Track(NEUTRAL[k])])) as never;
  const gAt = new Track(0), gArea = new Track(1), gWidth = new Track(1), gW = new Track(0);
  const velum = new Track(0);
  const abduct = new Track(0.12), vib = new Track(0), ps = new Track(0);

  const setV = (t: number, p: VowelP) => { for (const k of VKEYS) V[k].add(t, p[k]); };
  const holdV = (t: number) => { for (const k of VKEYS) V[k].hold(t); };
  /** 子音のせばめを始める(場所と強さを決め、w を 0 → 1 に) */
  const gestOn = (t0: number, t1: number, at: number, area: number, width: number) => {
    const on = gW.at(t0) > 0.05;
    if (!on) {
      gAt.add(t0, at * scale); gArea.add(t0, area); gWidth.add(t0, width * scale);
    } else {
      // すでにせばめている(「ん」から続くとき)なら、そのまま場所を移す
      gAt.hold(t0); gArea.hold(t0); gWidth.hold(t0);
      gAt.add(t1, at * scale); gArea.add(t1, area); gWidth.add(t1, width * scale);
    }
    gW.hold(t0);
    gW.add(t1, 1);
  };
  const gestTo = (t0: number, t1: number, area: number) => { gArea.hold(t0); gArea.add(t1, area); };
  const gestOff = (t0: number, t1: number) => { gW.hold(t0); gW.add(t1, 0); };
  const glot = (t0: number, t1: number, ab: number, vb: number) => {
    abduct.hold(t0); vib.hold(t0); abduct.add(t1, ab); vib.add(t1, vb);
  };
  // 声を出すときの声帯のすき間(広すぎると息っぽく、低い声で振動が始まらない: 発声閾値圧が上がる)。
  // 話し声は人の録音(H1-H2)に合わせて寄せる。歌は長くのばすので、周期が乱れにくいよう少し開ける
  const VOICED = sing ? 0.006 : 0.001;
  const G = GLOTTAL_GESTURES;
  const PS = sing ? 9500 : 8000;

  const M = 0.135 / opt.speed; // 1 拍の長さ
  const sc = (x: number) => x / Math.max(0.8, opt.speed);
  let t = 0.12;
  const times: [number, number][] = [];
  const tm: MoraTiming[] = [];
  const notes: Note[] = [];
  let prevV: VowelP = NEUTRAL;
  setV(t - 0.05, NEUTRAL);
  // 息を吸ってから声を出す
  abduct.add(0.02, 0.3);
  ps.add(0.02, 0);
  let noteIdx = 0;
  // 歌では、子音を拍の前に出して、母音の始まりを拍に合わせる(歌い手がそうするように)
  const consLead = (m?: Mora) => {
    if (!m || m.kind !== 'cv') return 0;
    const c = C[m.c];
    const d = { stop: c.voiced ? 0.05 : 0.09, affr: 0.1, fric: 0.09, h: 0.065, nasal: 0.06, flap: 0.02, glide: 0.035, none: 0 }[c.manner];
    return sc(d);
  };
  let breathing = true; // 句のはじめ(肺の圧力を上げる)
  // 拍ごとに、句の中の位置・句末かどうか・ばらつき(時間長モデルの入力)
  const seed = morae.reduce((h, m) => (Math.imul(h, 31) + (m.kana?.charCodeAt(0) ?? 7)) >>> 0, 17);
  const durCtx: DurationContext[] = [];
  for (let a = 0; a < morae.length;) {
    if (morae[a].kind === 'pause') { durCtx[a] = { pos: 0, count: 1, final: false, speed: opt.speed, jitter: 0.5 }; a++; continue; }
    let b = a;
    while (b + 1 < morae.length && morae[b + 1].kind !== 'pause') b++;
    for (let k = a; k <= b; k++) {
      const fin = k === b ? (morae[k].end === 'question' || morae[b + 1]?.end === 'question' ? 'question' : 'statement') : false;
      durCtx[k] = { pos: k - a, count: b - a + 1, final: fin, speed: opt.speed, jitter: hashJitter(seed, k) };
    }
    a = b + 1;
  }

  for (let i = 0; i < morae.length; i++) {
    const m = morae[i];
    const nx = morae[i + 1];
    let len = M;
    let midi = opt.pitch;
    if (sing && m.kind !== 'pause') {
      const [note, beats] = sing.melody[noteIdx % sing.melody.length];
      noteIdx++;
      const nextLead = nx && nx.kind !== 'pause' ? consLead(nx) : 0;
      len = Math.max(0.08, beats * sing.beat + consLead(m) - nextLead);
      midi = note;
    }
    // 話し声の拍の長さは時間長モデルで決める(lang/ja/duration.ts)
    const dctx = durCtx[i];
    if (!sing && (m.kind === 'long' || m.kind === 'N' || m.kind === 'Q')) len = specialMoraDuration(m.kind, dctx);
    const lenK = Math.max(0.2, Math.min(5, opt.edit?.len?.[i] ?? 1)); // 手で直した長さの倍率
    if (m.kind !== 'cv') len *= lenK;
    const start = t;

    if (m.kind === 'pause') {
      // 区切り: 声を止めて息を吸う(長い区切りでは肺の圧力も抜く)
      // 声を止めるときは、肺の圧力を先に抜き、声帯はゆっくり開く(圧力を残したまま開くと「ハッ」という息の音が出る)。
      // 短い区切りでは、声帯を閉じて止める
      const d = M * (m.pause ?? 1) * lenK;
      if (d > 0.15) {
        ps.hold(t); ps.add(t + 0.05, 0); breathing = true;
        glot(t + 0.02, t + 0.1, G.rest, 0);
      } else glot(t, t + 0.03, 0, 0);
      setV(t + Math.min(d, 0.25), mixP(prevV, NEUTRAL, 0.4));
      gestOff(t, t + 0.03);
      velum.hold(t); velum.add(t + 0.05, 0);
      t += d;
      times.push([start, t]);
      tm.push({ start, end: t, vowelOn: start });
      continue;
    }

    if (breathing) {
      // 声のはじめ: 肺の圧力を上げ、声帯を閉じる(少し前から)
      // 先に声帯を寄せてから、圧力を上げる(寄せる前に圧力を上げると、声の前に息の音が出る)
      glot(t - 0.12, t - 0.07, 0.03, 0);
      ps.hold(t - 0.07); ps.add(t - 0.005, PS);
      breathing = false;
    }

    const noteAt = notes.length;
    if (sing) notes.push({ t: start, midi });
    if (m.kind === 'long') {
      glot(t, t + 0.02, VOICED, 1);
      holdV(t); setV(t + 0.05, VOWELS[m.v]);
      t += len;
      times.push([start, t]);
      tm.push({ start, end: t, vowelOn: start });
      continue;
    }

    if (m.kind === 'Q') {
      // 小さい「っ」: 次の子音の構えで 1 拍止める
      const nc = nx?.kind === 'cv' ? nx : null;
      const cs = nc ? C[nc.c] : null;
      const nv = nc ? nc.v : 'a';
      if (cs && (cs.manner === 'fric' || (cs.manner === 'h'))) {
        // 摩擦の音を長くのばす
        if (cs.manner === 'h') glot(t, t + 0.02, 0.32, 0);
        else {
          const pl = placeOf(cs.place, nv);
          gestOn(t, t + 0.03, pl.at, cs.frArea!, pl.width);
          glot(t, t + 0.03, G.fric, 0);
        }
      } else if (cs && cs.place !== 'glot') {
        const pl = placeOf(cs.place, nv);
        gestOn(t, t + 0.025, pl.at, 0, pl.width);
        glot(t, t + 0.03, 0.06, 0); // 声帯を閉じぎみにして止める
      } else {
        glot(t, t + 0.02, 0, 0); // 声門で止める
      }
      t += len;
      times.push([start, t]);
      tm.push({ start, end: t, vowelOn: start });
      continue;
    }

    if (m.kind === 'N') {
      // 「ん」: 次の音と同じ場所で口を閉じ、鼻に抜く。次が母音・半母音・摩擦なら、口蓋垂でゆるく
      const nc = nx?.kind === 'cv' ? C[nx.c] : null;
      const nv = nx?.kind === 'cv' ? nx.v : 'u';
      const closes = nc && (nc.manner === 'stop' || nc.manner === 'nasal' || nc.manner === 'affr' || nc.manner === 'flap');
      const place: Place = closes ? (nc!.place === 'post' ? 'alv' : nc!.place) : 'uvu';
      const pl = placeOf(place, nv);
      glot(t, t + 0.02, VOICED, 1);
      holdV(t);
      setV(t + len * 0.8, mixP(prevV, NEUTRAL, 0.35));
      gestOn(t - 0.01, t + 0.035, pl.at, closes ? 0 : 0.35, pl.width);
      velum.hold(t - 0.03); velum.add(t + 0.02, 1.1);
      t += len;
      times.push([start, t]);
      tm.push({ start, end: t, vowelOn: start });
      // 次の拍で閉じなければここで開く
      if (!closes) { gestOff(t - 0.02, t + 0.03); }
      velum.hold(t - 0.01);
      if (!(nc && nc.manner === 'nasal')) velum.add(t + 0.04, 0);
      continue;
    }

    // ---- 子音 + 母音 ----
    const cs = C[m.c];
    const tgt = VOWELS[m.v];
    let tc = t; // 子音を出しおわる(母音が始まる)時刻

    // 舌の本体: 子音の間に、前の母音から次の母音へ移りはじめる
    holdV(t);
    const yStart = cs.y || m.c === 'y';
    if (yStart) setV(t + 0.03, mixP(prevV, VOWELS.i, 0.85));
    if (m.c === 'w') setV(t + 0.03, mixP(VOWELS.u, prevV, 0.2));

    if (cs.manner === 'stop' || cs.manner === 'affr') {
      const pl = placeOf(cs.place, m.v);
      const clo = sc(cs.manner === 'affr' ? 0.04 : cs.voiced ? 0.05 : 0.065);
      gestOn(t - 0.012, t + 0.012, pl.at, 0, pl.width);
      // 閉じている間に声帯を開き、開放の前から閉じはじめる(日本語の無声破裂音は弱い有気音: 開放の時点で半分ほど)
      if (!cs.voiced) { glot(t, t + clo * 0.55, G.stop, 0); if (cs.manner === 'stop') glot(t + clo * 0.6, t + clo, G.stop * G.release, 0); }
      else glot(t, t + 0.01, VOICED, 1);
      velum.hold(t); velum.add(t + 0.02, 0);
      tc = t + clo;
      if (cs.manner === 'affr') {
        // 閉じたあと、ゆっくり開いて摩擦にうつる
        gestTo(tc, tc + 0.012, cs.frArea!);
        const d = sc(cs.voiced ? 0.035 : 0.06);
        if (!cs.voiced) glot(tc, tc + d * 0.5, G.fric, 0);
        tc += d;
        gestOff(tc, tc + 0.025);
      } else {
        gestOff(tc, tc + (cs.place === 'lab' ? 0.012 : 0.016));
      }
      if (!cs.voiced) {
        // 開いてから声が出るまでの息(有気音)
        const vot = G.vot * (m.c.startsWith('k') ? 1 : m.c.startsWith('t') || m.c === 'ch' || m.c === 'ts' ? 0.7 : 0.5);
        if (cs.manner === 'affr') glot(tc, tc + 0.03, VOICED, 1);
        else { abduct.hold(tc); vib.hold(tc); abduct.add(tc + vot, VOICED); vib.add(tc + vot * 0.6, 0); vib.add(tc + vot, 1); }
        tc += cs.manner === 'affr' ? 0.01 : vot * 0.6;
      } else {
        glot(tc, tc + 0.01, VOICED, 1);
      }
    } else if (cs.manner === 'fric') {
      const pl = placeOf(cs.place, m.v);
      const d = sc(m.c === 's' ? 0.095 : m.c === 'sh' ? 0.1 : m.c === 'f' ? 0.075 : 0.08);
      gestOn(t - 0.015, t + 0.02, pl.at, cs.frArea!, pl.width);
      glot(t - 0.01, t + 0.025, G.fric, 0);
      velum.hold(t); velum.add(t + 0.02, 0);
      tc = t + d;
      gestOff(tc - 0.01, tc + 0.025);
      glot(tc - 0.015, tc + 0.02, VOICED, 1);
    } else if (cs.manner === 'h') {
      // 母音にはさまれた「は」行は、声帯を少しだけ開く(息まじりの声になることも多い)
      const d = sc(0.065);
      // (声門の面積は 0.1〜0.2 cm^2 ほど、流れは 0.5 L/s ほど。開きすぎると、肺の息が一気に抜けてしまう)
      const mid = i > 0 && morae[i - 1].kind !== 'pause';
      glot(t - 0.01, t + 0.025, mid ? 0.1 : 0.14, mid ? 0.15 : 0);
      velum.hold(t); velum.add(t + 0.02, 0);
      tc = t + d;
      glot(tc - 0.01, tc + 0.025, VOICED, 1);
    } else if (cs.manner === 'nasal') {
      const pl = placeOf(cs.place, m.v);
      const d = sc(0.06);
      gestOn(t - 0.012, t + 0.015, pl.at, 0, pl.width);
      glot(t, t + 0.01, VOICED, 1);
      velum.hold(t - 0.03); velum.add(t + 0.01, 1.1);
      tc = t + d;
      gestOff(tc, tc + 0.02);
      velum.hold(tc - 0.01); velum.add(tc + 0.05, 0);
    } else if (cs.manner === 'flap') {
      // 舌先で歯ぐきを一瞬はじく
      const pl = placeOf('alv', m.v);
      gestOn(t - 0.005, t + 0.012, pl.at, 0.04, 0.5);
      glot(t, t + 0.01, VOICED, 1);
      velum.hold(t); velum.add(t + 0.02, 0);
      tc = t + sc(0.02);
      gestOff(tc, tc + 0.012);
    } else if (cs.manner === 'glide') {
      if (m.c === 'y') {
        const pl = placeOf('pal', 'i');
        gestOn(t - 0.01, t + 0.03, pl.at, 0.28, pl.width);
      } else {
        gestOn(t - 0.01, t + 0.03, 0, 0.35, 0.7);
      }
      glot(t, t + 0.01, VOICED, 1);
      velum.hold(t); velum.add(t + 0.02, 0);
      tc = t + sc(0.035);
      gestOff(tc - 0.01, tc + 0.05);
    } else {
      // 母音だけ
      glot(t - 0.005, t + 0.015, VOICED, 1);
      velum.hold(t); velum.add(t + 0.03, 0);
    }

    // 母音: 子音のあとに目標の構えへ
    let vLen = sing ? Math.max(len * 0.55, len - (tc - t)) : vowelDuration(m, tc - t, dctx);
    // 長さの手直しは拍全体(子音 + 母音)にかけ、のび縮みは母音で受ける
    if (lenK !== 1) vLen = Math.max(0.03, lenK * (tc - t + vLen) - (tc - t));
    const vEnd = tc + vLen;
    const trans = yStart || m.c === 'w' ? 0.075 : 0.05;
    setV(Math.max(tc + 0.02, Math.min(vEnd - 0.01, tc + trans)), tgt);
    if (m.devoiced) {
      // 無声化: 母音の構えはするが、声帯は開いたまま(息の音だけ)
      abduct.hold(tc); vib.hold(tc); abduct.add(tc + 0.01, G.devoiced); vib.add(tc + 0.005, 0);
      abduct.add(vEnd, G.devoiced);
    }
    // 次が鼻音・「ん」なら、母音の終わりから軟口蓋を少し開きはじめる
    const nn = morae[i + 1];
    if (nn && (nn.kind === 'N' || (nn.kind === 'cv' && C[nn.c].manner === 'nasal'))) {
      velum.hold(vEnd - Math.min(0.05, vLen * 0.4)); velum.add(vEnd, 0.3);
    }
    t = vEnd;
    prevV = tgt;
    times.push([start, t]);
    tm.push({ start, end: t, vowelOn: tc });
    if (sing) notes[noteAt].t = tc;
  }

  // 声を終える: 声帯を開き、肺の圧力を抜く
  ps.hold(t); ps.add(t + 0.06, 0);
  glot(t + 0.02, t + 0.1, G.rest, 0);
  gestOff(t, t + 0.05);
  velum.hold(t); velum.add(t + 0.05, 0);
  setV(t + 0.3, mixP(prevV, NEUTRAL, 0.5));
  const duration = t + 0.3;

  // ---- 声の高さ ----
  const F0_STEP = 0.005;
  const f0Arr = sing
    ? singingF0(duration, notes, F0_STEP)
    : (() => {
      const pr = japaneseProsody(morae, tm, 440 * Math.pow(2, (opt.pitch - 69) / 12));
      return fujisaki(duration, { fb: pr.fb, alpha: pr.alpha, beta: pr.beta, gamma: pr.gamma }, pr.phrases, pr.accents, pr.micro, F0_STEP);
    })();
  if (opt.edit) applyPitchEdit(f0Arr, F0_STEP, tm, morae, 440 * Math.pow(2, (opt.pitch - 69) / 12), opt.edit);
  // 肺の圧力は、句の中でだんだん下がる(息を使っていく)。句のはじめは少し強い
  const ipRanges: [number, number][] = [];
  for (let k = 0; k < morae.length; k++) {
    if (morae[k].kind === 'pause') continue;
    let e = k;
    while (e + 1 < morae.length && morae[e + 1].kind !== 'pause') e++;
    ipRanges.push([tm[k].start, tm[e].end]);
    k = e;
  }
  const psEnv = (x: number) => {
    for (const [a, b] of ipRanges) if (x >= a - 0.1 && x <= b + 0.1) return 1.08 - 0.22 * Math.min(1, Math.max(0, (x - a) / Math.max(0.3, b - a)));
    return 1;
  };
  const f0At = (x: number) => {
    const fi = Math.max(0, x / F0_STEP);
    const i0 = Math.min(f0Arr.length - 2, Math.floor(fi));
    const fr = Math.min(1, fi - i0);
    return f0Arr[i0] * (1 - fr) + f0Arr[i0 + 1] * fr;
  };

  if (opt.planOnly) {
    return {
      sampleRate: FS / 2, samples: new Float32Array(0), duration, morae, times, frames: [], frameRate: 1,
      frameAt: () => { throw new Error('planOnly'); }, sections: 0, timing: tm, f0Plan: f0Arr, f0Step: F0_STEP,
    };
  }
  const basePitch = 440 * Math.pow(2, (opt.pitch - 69) / 12);
  // ---- 物理計算 ----
  const tract = new Tract(vk.length);
  tract.folds.lg = vk.lg;
  tract.leakArea = vk.leak;
  const n = tract.n;
  const sr = FS / 2;
  const total = Math.ceil(duration * sr);
  const samples = new Float32Array(total);
  const frames: ArtFrame[] = [];
  const REC = 16; // 何ブロックごとに記録するか
  const frameRate = sr / (32 * REC);
  let block = 0;
  let agMax = 0, agMin = 1, agSum = 0, agN = 0, noiseAt = -1;
  const p: VowelP = { ...NEUTRAL };
  const gest: Gesture = { at: 0, area: 1, width: 1, w: 0 };
  // 声道を最初の構えにしておく
  vowelArea(NEUTRAL, n, tract.target);
  tract.A.set(tract.target);
  let pos = 0;
  const control = () => {
    const tt = pos / sr;
    for (const k of VKEYS) p[k] = V[k].at(tt);
    vowelArea(p, n, tract.target);
    gest.at = gAt.at(tt); gest.area = gArea.at(tt); gest.width = gWidth.at(tt); gest.w = Math.min(1, Math.max(0, gW.at(tt)));
    applyGesture(tract.target, gest);
    tract.velum = Math.max(0, velum.at(tt));
    tract.glottis = {
      f0: f0At(tt),
      abduct: Math.max(0, abduct.at(tt)),
      vib: Math.min(1, Math.max(0, vib.at(tt))),
      // 話し声では、高さが上がるところ(アクセントの山)で肺の圧力も少し上がる(声の高さと強さは一緒に動く: Strik & Boves 1992)
      ps: Math.max(0, ps.at(tt)) * (sing ? 1 : psEnv(tt) * Math.sqrt(Math.min(1.6, Math.max(0.6, f0At(tt) / basePitch)))),
    };
    if (block % REC === 0) {
      frames.push({
        A: Float32Array.from(tract.A),
        velum: tract.velum,
        agMax: agN ? agMax : 0,
        agMean: agN ? agSum / agN : 0,
        agMin: agN ? agMin : 0,
        noiseAt,
        jaw: p.jaw,
        lip: tract.A[n - 1],
        f0: tract.glottis.f0,
      });
      agMax = 0; agMin = 1; agSum = 0; agN = 0; noiseAt = -1;
    }
    block++;
  };
  // ブロックごとに声門の開きを集計しながら計算する
  for (pos = 0; pos < total; pos += 32) {
    const cnt = Math.min(32, total - pos);
    control();
    tract.render(samples, pos, cnt);
    agMax = Math.max(agMax, tract.out.ag);
    agMin = Math.min(agMin, tract.out.ag);
    if (tract.out.turb) noiseAt = tract.out.constriction;
    agSum += tract.out.ag; agN++;
  }

  // とても低い音(呼吸の圧力の変化)を取りのぞき、音の大きさをそろえる。
  // 一瞬の大きな音(破裂)に合わせると全体が小さくなるので、大きい方から 0.3% のところを基準にして、はみ出しはやわらかくおさえる
  let hp = 0, prev = 0;
  for (let i = 0; i < total; i++) {
    const x = samples[i];
    hp = 0.997 * (hp + x - prev);
    prev = x;
    samples[i] = hp;
  }
  const abs = Float32Array.from(samples, Math.abs).sort();
  const ref = abs[Math.floor(abs.length * 0.997)] || 1;
  const gain = 0.6 / ref;
  for (let i = 0; i < total; i++) samples[i] = Math.tanh(samples[i] * gain * 1.1) / 1.1;

  const frameAt = (x: number) => frames[Math.min(frames.length - 1, Math.max(0, Math.round(x * frameRate)))];
  return { sampleRate: sr, samples, duration, morae, times, frames, frameRate, frameAt, sections: n, timing: tm, f0Plan: f0Arr, f0Step: F0_STEP };
}

function mixP(a: VowelP, b: VowelP, k: number): VowelP {
  return {
    X: a.X + (b.X - a.X) * k, D: a.D + (b.D - a.D) * k, W: a.W + (b.W - a.W) * k,
    back: a.back + (b.back - a.back) * k, jaw: a.jaw + (b.jaw - a.jaw) * k, lip: a.lip + (b.lip - a.lip) * k,
  };
}

export { DX };
