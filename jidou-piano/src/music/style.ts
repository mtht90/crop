import type { PedalPoint, Song } from './types.ts';

/**
 * ピアニストの弾き方。ASAP データセット(楽譜と実際の演奏 1,039 本の対応)から学習した小さなモデルで、
 * 楽譜の並びから、テンポのゆれ・強弱・和音の中のわずかなずれ・音のつなぎ・ペダルを決める。
 * 特徴量の計算は tools/perf_features.py と同じにすること。
 */
export interface Prediction { onset: Float32Array; note: Float32Array; groups: Int32Array; order: number[]; tempo: number }

const ONSET = 34;
const NOTE = 12;
interface Mat { r: number; c: number; d: Float32Array }

export class Style {
  private w: Record<string, Mat> = {};

  constructor(file: ArrayBuffer) {
    const v = new DataView(file);
    const hl = v.getUint32(0, true);
    const head: [string, [number, number]][] = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, hl)));
    let at = 4 + hl;
    for (const [name, [r, c]] of head) {
      const d = new Float32Array(r * c);
      for (let i = 0; i < r; i++) {
        const s = v.getFloat32(at + i * 4, true);
        for (let k = 0; k < c; k++) d[i * c + k] = v.getInt8(at + r * 4 + i * c + k) * s;
      }
      at += r * 4 + r * c;
      this.w[name] = { r, c, d };
    }
  }

  private linear(x: Float32Array, n: number, name: string): Float32Array {
    const { r, c, d } = this.w[`${name}.weight`];
    const b = this.w[`${name}.bias`].d;
    const y = new Float32Array(n * r);
    for (let i = 0; i < n; i++) for (let j = 0; j < r; j++) {
      let s = b[j];
      for (let k = 0; k < c; k++) s += d[j * c + k] * x[i * c + k];
      y[i * r + j] = s;
    }
    return y;
  }

  /** 前からと後ろからの両方で文脈を読む GRU。長い曲でも画面が止まらないように、合間で手をはなす */
  private async gru(x: Float32Array, n: number, name: string, pause: () => Promise<void>): Promise<Float32Array> {
    const H = this.w[`${name}.weight_hh_l0`].c;
    const out = new Float32Array(n * H * 2);
    for (const [dir, tail] of ['', '_reverse'].entries()) {
      const wi = this.w[`${name}.weight_ih_l0${tail}`];
      const wh = this.w[`${name}.weight_hh_l0${tail}`].d;
      const bi = this.w[`${name}.bias_ih_l0${tail}`].d;
      const bh = this.w[`${name}.bias_hh_l0${tail}`].d;
      const I = wi.c;
      let h = new Float32Array(H);
      const a = new Float32Array(3 * H);
      const u = new Float32Array(3 * H);
      for (let s = 0; s < n; s++) {
        const t = dir ? n - 1 - s : s;
        for (let j = 0; j < 3 * H; j++) {
          let p = bi[j]; let q = bh[j];
          for (let k = 0; k < I; k++) p += wi.d[j * I + k] * x[t * I + k];
          for (let k = 0; k < H; k++) q += wh[j * H + k] * h[k];
          a[j] = p; u[j] = q;
        }
        const g = new Float32Array(H);
        for (let j = 0; j < H; j++) {
          const r = 1 / (1 + Math.exp(-a[j] - u[j]));
          const z = 1 / (1 + Math.exp(-a[H + j] - u[H + j]));
          g[j] = (1 - z) * Math.tanh(a[2 * H + j] + r * u[2 * H + j]) + z * h[j];
        }
        h = g;
        out.set(h, t * H * 2 + dir * H);
        if (s % 64 === 63) await pause();
      }
    }
    return out;
  }

  async run(X: Float32Array, N: Float32Array, groups: Int32Array, era: number): Promise<{ onset: Float32Array; note: Float32Array }> {
    const m = X.length / ONSET;
    const n = N.length / NOTE;
    let last = performance.now();
    const pause = async () => {
      if (performance.now() - last < 12) return;
      await new Promise((r) => setTimeout(r, 0));
      last = performance.now();
    };
    const x = new Float32Array(m * (ONSET + 3));
    for (let i = 0; i < m; i++) {
      x.set(X.subarray(i * ONSET, (i + 1) * ONSET), i * (ONSET + 3));
      if (era >= 0) x[i * (ONSET + 3) + ONSET + era] = 1;
    }
    let h: Float32Array = this.linear(x, m, 'inp').map(Math.tanh);
    h = await this.gru(h, m, 'g1', pause);
    h = this.linear(h, m, 'mid').map(Math.tanh);
    h = await this.gru(h, m, 'g2', pause);
    const D = h.length / m;
    const f = new Float32Array(n * (D + NOTE));
    for (let i = 0; i < n; i++) {
      f.set(h.subarray(groups[i] * D, (groups[i] + 1) * D), i * (D + NOTE));
      f.set(N.subarray(i * NOTE, (i + 1) * NOTE), i * (D + NOTE) + D);
    }
    return { onset: this.linear(h, m, 'on'), note: this.linear(this.linear(f, n, 'n1').map(Math.tanh), n, 'n2') };
  }
}

const lg = (x: number) => Math.log2(Math.max(x, 1e-3));
const clip = (x: number) => Math.min(2, Math.max(-2, x));

export function features(q: number[], dur: number[], pitch: number[], bar: [number, number][], bp: number) {
  const n = q.length;
  const groups = new Int32Array(n);
  for (let i = 1; i < n; i++) groups[i] = groups[i - 1] + (q[i] - q[i - 1] > 0.004 ? 1 : 0);
  const m = groups[n - 1] + 1;
  const first: number[] = [];
  groups.forEach((g, i) => { if (first[g] === undefined) first[g] = i; });
  const last = first.map((_, g) => (first[g + 1] ?? n) - 1);
  const oq = first.map((i) => q[i]);
  const low = first.map((i) => pitch[i]);
  const top = last.map((i) => pitch[i]);
  const cnt = first.map((f, g) => last[g] - f + 1);
  const nxt = oq.map((v, g) => (g + 1 < m ? oq[g + 1] - v : 1));
  const prv = oq.map((_, g) => (g ? nxt[g - 1] : 1));
  const maxdur = first.map((f, g) => { let d = 0; for (let i = f; i <= last[g]; i++) d = Math.max(d, dur[i]); return d; });
  let reach = -Infinity;
  const rest = oq.map((v, g) => { reach = Math.max(reach, v + maxdur[g]); return Math.max(0, (oq[g + 1] ?? oq[m - 1]) - reach); });

  // 前後の一定の範囲にある音の数と、いちばん上・下の音の平均
  const sums = (a: number[]) => { const s = [0]; for (const v of a) s.push(s[s.length - 1] + v); return s; };
  const [cn, ct, cl] = [sums(cnt), sums(top), sums(low)];
  const around = (w: number) => {
    let a = 0; let b = 0;
    return oq.map((v) => {
      while (oq[a] < v - w - 1e-6) a++;
      while (b < m && oq[b] < v + w + 1e-6) b++;
      return { d: cn[b] - cn[a], t: (ct[b] - ct[a]) / (b - a), l: (cl[b] - cl[a]) / (b - a) };
    });
  };
  const w2 = around(2);
  const w8 = around(8);
  const X = new Float32Array(m * ONSET);
  const TAU = Math.PI * 2;
  for (let g = 0; g < m; g++) {
    const [pos, blen] = bar[first[g]];
    const ph = (per: number) => [Math.cos((TAU * oq[g]) / per), Math.sin((TAU * oq[g]) / per)];
    const bph = (TAU * pos) / Math.max(blen, 0.25);
    const [pg, ng] = [Math.max(0, g - 1), Math.min(m - 1, g + 1)];
    X.set([
      lg(nxt[g]) / 3, lg(prv[g]) / 3, lg(nxt[g] * bp) / 3, lg(prv[g] * bp) / 3, Math.log2(bp),
      ...ph(1), ...ph(0.5), ...ph(2),
      Math.cos(bph), Math.sin(bph), pos < 0.01 ? 1 : 0, blen / 4,
      (top[g] - 64) / 24, (low[g] - 50) / 24, clip((top[g] - top[pg]) / 7), clip((top[ng] - top[g]) / 7),
      clip((low[g] - low[pg]) / 12), clip((low[ng] - low[g]) / 12),
      clip((top[g] - w2[g].t) / 7), clip((top[g] - w8[g].t) / 12), clip((low[g] - w8[g].l) / 12), clip((w8[g].t - w2[g].t) / 7),
      cnt[g] / 4, lg(w2[g].d / (4 * bp)) / 3, lg(w8[g].d / (16 * bp)) / 3,
      lg(dur[last[g]]) / 3, lg(maxdur[g]) / 3, Math.min(rest[g], 2),
      Math.exp(-(oq[g] - oq[0]) / 4), Math.exp(-(oq[m - 1] - oq[g]) / 2), Math.exp(-(oq[m - 1] - oq[g]) / 8),
    ], g * ONSET);
  }
  const N = new Float32Array(n * NOTE);
  for (let i = 0; i < n; i++) {
    const g = groups[i];
    const p = pitch[i];
    N.set([
      (p - 64) / 24, (p - top[g]) / 12, (p - low[g]) / 12, p === top[g] ? 1 : 0, p === low[g] ? 1 : 0, (i - first[g]) / Math.max(cnt[g] - 1, 1),
      lg(dur[i]) / 3, clip(lg(dur[i] / nxt[g]) / 2), cnt[g] / 4,
      clip((p - w8[g].t) / 12), clip((p - w8[g].l) / 12), p > (w8[g].t + w8[g].l) / 2 ? 1 : 0,
    ], i * NOTE);
  }
  return { X, N, groups };
}

/** 楽譜から作られたファイルか(音の始まりが拍の目盛りにぴったりのっているか)。人が弾いた記録なら手を加えない */
export function isScore(song: Song): boolean {
  const on = song.notes.filter((n) => [12, 16, 10, 14].some((k) => Math.abs(n.beat * k - Math.round(n.beat * k)) / k < 0.004)).length;
  return on / song.notes.length > 0.7;
}

/** 1音ずつ強さが打ち込まれているファイルか。楽譜ソフトの書き出しは、p や f の段階しかなく、同じ数字が続く */
export function hasTouch(song: Song): boolean {
  const n = song.notes;
  let same = 0;
  for (let i = 1; i < n.length; i++) if (n[i].raw.vel === n[i - 1].raw.vel) same++;
  return new Set(n.map((x) => x.raw.vel)).size > 20 && same / (n.length - 1) < 0.35;
}

const ERAS: [RegExp, number][] = [
  [/bach|バッハ|h[aä]ndel|ヘンデル|scarlatti|スカルラッティ|couperin|rameau/i, 0],
  [/mozart|モーツァルト|beethoven|ベートー?[ヴベ]ェ?ン|haydn|ハイドン|schubert|シューベルト|clementi|クレメンティ/i, 1],
  [/chopin|ショパン|liszt|リスト|schumann|シューマン|brahms|ブラームス|debussy|ドビュッシー|ravel|ラヴェル|satie|サティ|rachmanino|ラフマニノフ|tchaikovsky|チャイコフスキー/i, 2],
];

/** 曲全体の弾き方を考える */
export async function interpret(style: Style, song: Song): Promise<Prediction> {
  const all = song.notes;
  const order = all.map((_, i) => i).sort((a, b) => Math.round((all[a].beat - all[b].beat) * 1000) || all[a].pitch - all[b].pitch);
  const q = order.map((i) => all[i].beat);
  const dur = order.map((i) => Math.max(0.05, all[i].beatEnd - all[i].beat));
  const pitch = order.map((i) => all[i].pitch);
  let k = 0;
  const bar = q.map((v): [number, number] => {
    while (k + 1 < song.bars.length && song.bars[k + 1].beat <= v + 0.002) k++;
    const b = song.bars[k];
    const pos = (v - b.beat + 0.002) % b.len - 0.002;
    return [pos < 0 ? Math.max(0, pos) : pos, b.len];
  });
  // 基準の速さ: 四分音符 1 つの秒数の、真ん中の値
  const speeds: { s: number; w: number }[] = [];
  for (let i = 1; i < order.length; i++) {
    const dq = q[i] - q[i - 1];
    const dt = all[order[i]].raw.t - all[order[i - 1]].raw.t;
    if (dq > 0.02 && dt > 0.005) speeds.push({ s: dt / dq, w: dq });
  }
  speeds.sort((a, b) => a.s - b.s);
  let half = speeds.reduce((s, x) => s + x.w, 0) / 2;
  const tempo = speeds.find((x) => (half -= x.w) <= 0)?.s ?? 0.5;
  const f = features(q, dur, pitch, bar, Math.min(3, Math.max(0.15, tempo)));
  const era = ERAS.find(([re]) => re.test(`${song.composer} ${song.title}`))?.[1] ?? -1;
  const { onset, note } = await style.run(f.X, f.N, f.groups, era);
  return { onset, note, groups: f.groups, order, tempo };
}

// 学習したモデルは平均的な弾き方を答えるので、実際の演奏より起伏が小さい。実演との比で補う倍率(tools/perf_export.py で測った)
const GAIN = { slowTempo: 1.6, fastTempo: 1.5, slowVel: 1.5, fastVel: 1.7, spread: 3, touch: 1.35 };

/** 同じ曲ならいつも同じになる乱数(平均 0・ばらつき 1) */
const noise = (k: number) => {
  const r = (x: number) => { const s = Math.sin(x * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  return (r(k) + r(k + 0.37) + r(k + 0.71) - 1.5) * 2;
};
const smoothed = (a: number[], w: number[], half: number) => a.map((_, i) => {
  let s = 0; let t = 0;
  for (let k = Math.max(0, i - half); k <= Math.min(a.length - 1, i + half); k++) { s += a[k] * w[k]; t += w[k]; }
  return s / Math.max(t, 1e-6);
});

export function reset(song: Song) {
  for (const n of song.notes) { n.t = n.raw.t; n.end = n.raw.end; n.soundEnd = n.raw.soundEnd; n.vel = n.raw.vel; }
  song.pedal = song.rawPedal;
  song.duration = song.notes.reduce((m, n) => Math.max(m, n.end), 0);
}

/** 考えた弾き方を曲にのせる。amount は 0 で楽譜どおり、1 で実際のピアニストと同じくらいの起伏 */
export function perform(song: Song, p: Prediction, opt: { amount: number; pedal: boolean }) {
  reset(song);
  const A = opt.amount;
  const N = p.order.map((i) => song.notes[i]);
  const g = p.groups;
  const m = g[g.length - 1] + 1;
  const at: number[] = new Array(m).fill(Infinity);
  const beat: number[] = new Array(m).fill(0);
  N.forEach((n, i) => { at[g[i]] = Math.min(at[g[i]], n.raw.t); beat[g[i]] = n.beat; });
  for (let i = 1; i < m; i++) at[i] = Math.max(at[i], at[i - 1]);
  const gap = at.map((t, i) => (i + 1 < m ? at[i + 1] - t : 0));

  // ---- テンポのゆれ
  const y = Array.from({ length: m }, (_, i) => p.onset[i * 3]);
  const wide = smoothed(y, gap.map((x) => x + 1e-4), 4);
  // 楽譜の側にすでに細かいテンポの変化が書かれているときは控えめにする
  const local = gap.map((x, i) => (i + 1 < m && beat[i + 1] > beat[i] && x > 0 ? Math.log(x / (beat[i + 1] - beat[i]) / p.tempo) : 0));
  const changes = local.filter((v, i) => i > 0 && Math.abs(v - local[i - 1]) > 0.01).length / m;
  const T = A * (changes > 0.15 ? 0.4 : 1);
  const sorted = [...wide].sort((a, b) => a - b);
  const mid = sorted[m >> 1];
  const time: number[] = [at[0]];
  for (let i = 0; i + 1 < m; i++) {
    let v = GAIN.slowTempo * (wide[i] - mid) + GAIN.fastTempo * (y[i] - wide[i]) + 0.035 * noise(i * 3.1);
    // 細かい音の粒をそろえる(速い音ほど、1つだけ遅れると不自然)
    v = Math.min(0.75, Math.max(-0.4, v)) * Math.min(1, 0.35 + gap[i] / 0.25);
    time.push(time[i] + gap[i] * Math.exp(v * T));
  }
  let hint = 0;
  const warp = (t: number) => {
    if (at[hint] > t) hint = 0;
    while (hint + 1 < m && at[hint + 1] <= t) hint++;
    const r = hint + 1 < m && gap[hint] > 0 ? (time[hint + 1] - time[hint]) / gap[hint] : hint ? 1.1 : 1;
    return time[hint] + (t - at[hint]) * r;
  };

  // ---- 強さ
  const sum = new Array(m).fill(0); const num = new Array(m).fill(0); const rawSum = new Array(m).fill(0);
  N.forEach((n, i) => { sum[g[i]] += p.note[i * 3]; num[g[i]]++; rawSum[g[i]] += n.raw.vel; });
  const mean = sum.map((s, i) => s / num[i]);
  const ones = mean.map(() => 1);
  const phrase = smoothed(mean, ones, 4);
  const total = phrase.reduce((s, v) => s + v, 0) / m;
  const keep = hasTouch(song);
  // 楽譜の p や f は、曲の中での大きな起伏として生かす
  const written = smoothed(rawSum.map((s, i) => s / num[i]), ones, 8);
  const usual = written.reduce((s, v) => s + v, 0) / m;

  const touch = new Map<number, (typeof N)[number]>();
  N.forEach((n, i) => {
    const k = g[i];
    const [v, d, a] = [p.note[i * 3], p.note[i * 3 + 1], p.note[i * 3 + 2]];
    if (!keep && A > 0) {
      const swing = GAIN.slowVel * (phrase[k] - total) + GAIN.fastVel * (v - phrase[k]) + 0.022 * noise(i * 1.7 + 9);
      n.vel = Math.round(Math.min(122, Math.max(16, 127 * (total + swing * A) + 0.75 * (written[k] - usual))));
    }
    const chord = num[k] > 1 ? 1 : 0.4;
    n.t = Math.max(0, time[k] + (n.raw.t - at[k]) + Math.max(-0.05, Math.min(0.06, 0.03 * GAIN.spread * d + 0.0065 * noise(i * 2.3 + 4))) * A * chord);
    const len = warp(n.raw.end) - time[k];
    n.end = n.t + Math.max(0.05, len * Math.exp(Math.min(0.35, Math.max(-1.4, a * GAIN.touch)) * Math.min(1, A)));
    // 同じ鍵盤をもう一度弾くには、いったん上げなければならない
    const prev = touch.get(n.pitch);
    if (prev && prev.end > n.t - 0.05) prev.end = Math.max(prev.t + 0.03, n.t - 0.05);
    touch.set(n.pitch, n);
  });

  // ---- ペダル
  if (song.hasPedal) song.pedal = song.rawPedal.map((x) => ({ t: warp(x.t), v: x.v }));
  else song.pedal = opt.pedal ? footwork(N, g, p.onset, time) : [];
  song.notes.sort((a, b) => a.t - b.t);
  // 並べかえたので、次に使うときのために順番を付け直す
  const where = new Map(song.notes.map((n, i) => [n, i]));
  N.forEach((n, i) => { p.order[i] = where.get(n)!; });
  ring(song);
  song.duration = song.notes.reduce((s, n) => Math.max(s, n.end), 0);
}

/** 右足。和音が変わるところで、弾いた直後に踏みかえる */
function footwork(N: Song['notes'], g: Int32Array, onset: Float32Array, time: number[]): PedalPoint[] {
  const out: PedalPoint[] = [];
  let down = false;
  let held: number[] = [];
  let from = 0;
  let since = -9;
  time.forEach((t, k) => {
    let to = from;
    while (to < g.length && g[to] === k) to++;
    const now = N.slice(from, to).map((n) => n.pitch);
    from = to;
    // 細かく踏んだり離したりしないように、いまの状態を少しひいきする
    const want = onset[k * 3 + 1] > (down ? -0.35 : 0.2);
    // 低い音どうしがぶつかって濁るときは、必ず踏みかえる
    const muddy = now.some((p) => p < 62 && held.some((h) => h < 62 && [1, 2].includes(Math.abs(p - h))));
    const room = (time[k + 1] ?? t + 2) - t;
    if (down && !want) { out.push({ t: t + 0.02, v: 0 }); down = false; held = []; }
    else if (want && (!down || (onset[k * 3 + 2] > 0 && t - since > 0.4) || muddy)) {
      if (down) out.push({ t: t - 0.015, v: 0.9 }, { t: t + 0.025, v: 0 });
      out.push({ t: t + Math.min(0.09, room * 0.35), v: 0 }, { t: t + Math.min(0.2, room * 0.7), v: 0.95 });
      down = true;
      since = t;
      held = [];
    }
    if (down) held.push(...now);
  });
  if (down) out.push({ t: time[time.length - 1] + 3.5, v: 0 });
  return out.sort((a, b) => a.t - b.t);
}

/** ペダルから、それぞれの音が止まる時刻を決める */
export function ring(song: Song) {
  const ups: [number, number][] = []; // 踏んでいるあいだ
  let on = -1;
  for (const p of song.pedal) {
    if (p.v >= 0.5 && on < 0) on = p.t;
    else if (p.v < 0.5 && on >= 0) { ups.push([on, p.t]); on = -1; }
  }
  if (on >= 0) ups.push([on, Infinity]);
  const next = new Map<number, number>();
  for (let i = song.notes.length - 1; i >= 0; i--) {
    const n = song.notes[i];
    let lo = 0; let hi = ups.length;
    while (lo < hi) { const c = (lo + hi) >> 1; if (ups[c][1] <= n.end) lo = c + 1; else hi = c; }
    const s = ups[lo];
    const until = s && s[0] <= n.end ? Math.min(s[1], n.end + 20) : n.end;
    n.soundEnd = Math.max(n.end, Math.min(until, next.get(n.pitch) ?? Infinity));
    next.set(n.pitch, n.t);
  }
}
