// 声の高さ(F0)の時間の流れを作る、言語によらない部分。
//
// 話し声: 藤崎モデル(Fujisaki & Hirose 1984)。
//   ln F0(t) = ln Fb + Σ Ap·Gp(t − T0) + Σ Aa·[Ga(t − T1) − Ga(t − T2)]
//   Gp(t) = α² t e^{−αt}            … 句の指令(インパルス)への応答: 文のはじめに上がって、ゆっくり下がる
//   Ga(t) = min(1 − (1 + βt) e^{−βt}, γ) … アクセントの指令(ステップ)への応答: 高い拍の間だけ持ち上がる
//   声帯を引っぱる甲状軟骨の動き(回転と平行移動)を、2 次の遅れ系として表したもの。
//
// 歌声: 斉藤ほか(2002)の歌声 F0 モデル。音符の高さの階段を 2 次系に通して、
//   音が変わるときの行きすぎ(オーバーシュート)と、ビブラートを足す。細かいゆらぎは tract.ts の声帯の制御に入れてある。

export interface PhraseCmd { t0: number; ap: number }
export interface AccentCmd { t1: number; t2: number; aa: number }
/** 子音による高さの小さなゆれ(無声子音のあとは高く、有声の閉鎖では低く) */
export interface MicroCmd { t: number; amount: number; decay: number }

export interface FujisakiParams { fb: number; alpha?: number; beta?: number; gamma?: number }

const gp = (t: number, a: number) => (t <= 0 ? 0 : a * a * t * Math.exp(-a * t));
const ga = (t: number, b: number, g: number) => (t <= 0 ? 0 : Math.min(1 - (1 + b * t) * Math.exp(-b * t), g));

/** 藤崎モデルで、step 秒ごとの F0(Hz)の並びを作る */
export function fujisaki(duration: number, p: FujisakiParams, phrases: PhraseCmd[], accents: AccentCmd[], micro: MicroCmd[] = [], step = 0.005): Float32Array {
  const alpha = p.alpha ?? 3.0, beta = p.beta ?? 20.0, gamma = p.gamma ?? 0.9;
  const n = Math.ceil(duration / step) + 2;
  const out = new Float32Array(n);
  const lnFb = Math.log(p.fb);
  for (let i = 0; i < n; i++) {
    const t = i * step;
    let x = lnFb;
    for (const c of phrases) x += c.ap * gp(t - c.t0, alpha);
    for (const c of accents) x += c.aa * (ga(t - c.t1, beta, gamma) - ga(t - c.t2, beta, gamma));
    for (const c of micro) if (t >= c.t) x += c.amount * Math.exp(-(t - c.t) / c.decay);
    out[i] = Math.exp(x);
  }
  return out;
}

export interface Note { t: number; midi: number }

/**
 * 歌声の F0: 音符の高さ(半音)の階段を、行きすぎのある 2 次系(固有振動 fn Hz、減衰比 zeta)に通し、
 * 長い音にはビブラート(5.5 Hz、だんだん深く)をかける。
 */
export function singingF0(duration: number, notes: Note[], step = 0.005, fn = 7.5, zeta = 0.5): Float32Array {
  const n = Math.ceil(duration / step) + 2;
  const out = new Float32Array(n);
  if (!notes.length) return out.fill(220);
  const w = 2 * Math.PI * fn;
  let x = notes[0].midi, v = 0;
  let k = 0;
  // 少し細かく刻んで解く
  const sub = 8, dt = step / sub;
  for (let i = 0; i < n; i++) {
    const t = i * step;
    while (k + 1 < notes.length && notes[k + 1].t <= t) k++;
    const target = notes[k].midi;
    for (let s = 0; s < sub; s++) {
      const a = w * w * (target - x) - 2 * zeta * w * v;
      v += a * dt;
      x += v * dt;
    }
    // ビブラート: 音符が始まって 0.25 秒たってから、0.3 秒かけて深くなる
    const since = t - notes[k].t;
    const nextT = k + 1 < notes.length ? notes[k + 1].t : duration;
    const depth = nextT - notes[k].t > 0.4 ? Math.min(1, Math.max(0, (since - 0.25) / 0.3)) * 0.4 : 0;
    const midi = x + depth * Math.sin(2 * Math.PI * 5.5 * since);
    out[i] = 440 * Math.pow(2, (midi - 69) / 12);
  }
  return out;
}
