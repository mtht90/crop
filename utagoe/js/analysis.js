// 録った音の解析: 音量・音割れ・雑音・音の高さ(YIN)・響き。

export const db = (x) => 20 * Math.log10(Math.max(1e-9, x));

export function levelStats(x, from = 0, to = x.length) {
  let peak = 0, sum = 0, clip = 0;
  for (let i = from; i < to; i++) {
    const v = Math.abs(x[i]);
    if (v > peak) peak = v;
    if (v >= 0.985) clip++;
    sum += x[i] * x[i];
  }
  const n = Math.max(1, to - from);
  return { peak, peakDb: db(peak), rmsDb: db(Math.sqrt(sum / n)), clip };
}

/** 10ms ごとの音量(dB) */
export function rmsFrames(x, sr, hopSec = 0.01, winSec = 0.03) {
  const hop = Math.round(sr * hopSec), win = Math.round(sr * winSec);
  const n = Math.max(0, Math.floor((x.length - win) / hop) + 1);
  const out = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    let s = 0;
    const o = f * hop;
    for (let i = 0; i < win; i++) s += x[o + i] * x[o + i];
    out[f] = db(Math.sqrt(s / win));
  }
  return out;
}

/** 16kHz に落とす(音の高さを調べるため) */
export function to16k(x, sr) {
  const target = 16000;
  if (sr === target) return x;
  const ratio = sr / target;
  const taps = 31, half = 15, fc = 7000 / sr;
  const h = new Float32Array(taps);
  let hs = 0;
  for (let k = 0; k < taps; k++) {
    const m = k - half;
    const sinc = m === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * m) / (Math.PI * m);
    const w = 0.42 - 0.5 * Math.cos((2 * Math.PI * k) / (taps - 1)) + 0.08 * Math.cos((4 * Math.PI * k) / (taps - 1));
    h[k] = sinc * w; hs += h[k];
  }
  for (let k = 0; k < taps; k++) h[k] /= hs;
  const n = Math.floor(x.length / ratio);
  const y = new Float32Array(n);
  for (let j = 0; j < n; j++) {
    const c = Math.round(j * ratio);
    let s = 0;
    for (let k = 0; k < taps; k++) {
      const i = c + k - half;
      if (i >= 0 && i < x.length) s += h[k] * x[i];
    }
    y[j] = s;
  }
  return y;
}

/**
 * YIN で 10ms ごとの基本周波数(Hz、無声は 0)。x は 16kHz。
 */
export function yin(x, opts = {}) {
  const sr = 16000, hop = 160, W = 400;
  const fmin = opts.fmin || 60, fmax = opts.fmax || 1100;
  const tmin = Math.floor(sr / fmax), tmax = Math.ceil(sr / fmin);
  const n = Math.max(0, Math.floor((x.length - W - tmax) / hop) + 1);
  const f0 = new Float32Array(n);
  const conf = new Float32Array(n);
  const d = new Float32Array(tmax + 2);
  for (let f = 0; f < n; f++) {
    const o = f * hop;
    let energy = 0;
    for (let j = 0; j < W; j++) energy += x[o + j] * x[o + j];
    if (energy / W < 1e-7) continue; // ほぼ無音
    for (let t = 1; t <= tmax + 1; t++) {
      let s = 0;
      for (let j = 0; j < W; j++) { const v = x[o + j] - x[o + j + t]; s += v * v; }
      d[t] = s;
    }
    // 累積平均で正規化
    let run = 0;
    d[0] = 1;
    for (let t = 1; t <= tmax + 1; t++) { run += d[t]; d[t] = run > 0 ? (d[t] * t) / run : 1; }
    let tau = -1;
    for (let t = tmin; t <= tmax; t++) {
      if (d[t] < 0.15) {
        while (t + 1 <= tmax && d[t + 1] < d[t]) t++;
        tau = t; break;
      }
    }
    if (tau < 0) continue;
    // 放物線でなめらかに
    const a = d[tau - 1], b = d[tau], c = d[tau + 1];
    const den = a - 2 * b + c;
    const shift = den !== 0 ? (0.5 * (a - c)) / den : 0;
    f0[f] = sr / (tau + Math.max(-1, Math.min(1, shift)));
    conf[f] = 1 - b;
  }
  return { f0, conf, hop: 0.01 };
}

const cents = (hz, midi) => 1200 * Math.log2(hz / (440 * Math.pow(2, (midi - 69) / 12)));
// オクターブ違いは同じとみなす(-600〜600セントに)
const fold = (c) => ((((c + 600) % 1200) + 1200) % 1200) - 600;
const median = (a) => { if (!a.length) return NaN; const s = a.slice().sort((p, q) => p - q); return s[Math.floor(s.length / 2)]; };

/**
 * 歌ったフレーズを、お手本の音符とくらべる。
 * notes: [{ midi, start, dur }](秒。録音の先頭から、予定どおりの時刻)
 * 自分の歌い方の癖(しゃくり・ビブラート)は減点しないように、各音のまんなか付近の中央値だけを見る。
 */
export function comparePitch(f0, notes) {
  const hop = 0.01;
  const frameAt = (t) => Math.round(t / hop);
  // ずれ(反応の遅れ+機械の遅れ)を探す
  let best = { off: 0, score: -1 };
  for (let off = -0.15; off <= 0.6; off += 0.01) {
    let score = 0;
    for (const n of notes) {
      const a = frameAt(n.start + off), b = frameAt(n.start + n.dur + off);
      for (let f = a; f < b && f < f0.length; f++) {
        if (f >= 0 && f0[f] > 0 && Math.abs(fold(cents(f0[f], n.midi))) < 150) score++;
      }
    }
    if (score > best.score) best = { off, score };
  }
  const off = best.off;
  const perNote = notes.map((n) => {
    const a = frameAt(n.start + off + n.dur * 0.3), b = frameAt(n.start + off + n.dur * 0.85);
    const all = frameAt(n.start + off), allEnd = frameAt(n.start + n.dur + off);
    const cs = [];
    let voiced = 0, total = 0;
    for (let f = all; f < allEnd && f < f0.length; f++) {
      if (f < 0) continue;
      total++;
      if (f0[f] > 0) voiced++;
    }
    for (let f = Math.max(0, a); f < Math.max(a + 1, b) && f < f0.length; f++) if (f0[f] > 0) cs.push(cents(f0[f], n.midi));
    return { cents: median(cs), voiced: total ? voiced / total : 0 };
  });
  const sung = perNote.filter((p) => !Number.isNaN(p.cents));
  const inTune = sung.filter((p) => Math.abs(p.cents) <= 70).length;
  const octave = sung.filter((p) => Math.abs(Math.abs(p.cents) - 1200) <= 100).length;
  const missing = perNote.filter((p) => p.voiced < 0.25).length;
  const meanCents = sung.length ? sung.reduce((s, p) => s + p.cents, 0) / sung.length : 0;
  return {
    offset: off,
    perNote,
    inTuneRatio: notes.length ? inTune / notes.length : 0,
    octaveRatio: notes.length ? octave / notes.length : 0,
    missing,
    meanCents,
  };
}

/** 手をたたいた音から、部屋の響きの長さ(RT60のおおよそ、秒)を出す */
export function estimateReverb(x, sr) {
  const env = rmsFrames(x, sr, 0.005, 0.01);
  let pi = 0;
  for (let i = 1; i < env.length; i++) if (env[i] > env[pi]) pi = i;
  const peak = env[pi];
  // 手をたたく前の静けさ
  const before = Array.from(env.slice(0, Math.max(1, pi - 20)));
  const floor = before.length ? median(before) : -90;
  if (peak - floor < 30) return { ok: false, peak, floor };
  // ピークから -5dB → -25dB に落ちるまでの時間 × 3
  let t5 = -1, t25 = -1;
  for (let i = pi; i < env.length; i++) {
    if (t5 < 0 && env[i] <= peak - 5) t5 = i;
    if (t5 >= 0 && env[i] <= peak - 25) { t25 = i; break; }
  }
  if (t5 < 0 || t25 < 0) return { ok: false, peak, floor };
  return { ok: true, rt60: (t25 - t5) * 0.005 * 3, peak, floor };
}

/** ある周波数の強さ(dB) */
export function toneLevel(x, sr, hz) {
  const k = (2 * Math.PI * hz) / sr;
  const coeff = 2 * Math.cos(k);
  let s1 = 0, s2 = 0;
  for (let i = 0; i < x.length; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (x.length - 1));
    const s0 = x[i] * w + coeff * s1 - s2;
    s2 = s1; s1 = s0;
  }
  const p = s1 * s1 + s2 * s2 - coeff * s1 * s2;
  return db(Math.sqrt(Math.max(0, p)) / (x.length / 4));
}

/** 音域チェック: 声が出ていたところの低い端・高い端(MIDI) */
export function rangeFromF0(f0) {
  const ms = [];
  for (let i = 2; i < f0.length - 2; i++) {
    // 前後と近い値だけ使う(ひっくり返り・誤検出をはぶく)
    if (f0[i] > 0 && f0[i - 2] > 0 && f0[i + 2] > 0) {
      const m = 69 + 12 * Math.log2(f0[i] / 440);
      const m1 = 69 + 12 * Math.log2(f0[i - 2] / 440), m2 = 69 + 12 * Math.log2(f0[i + 2] / 440);
      if (Math.abs(m - m1) < 1.5 && Math.abs(m - m2) < 1.5) ms.push(m);
    }
  }
  if (ms.length < 30) return null;
  ms.sort((a, b) => a - b);
  return { lo: ms[Math.floor(ms.length * 0.03)], hi: ms[Math.floor(ms.length * 0.97)], frames: ms.length };
}
