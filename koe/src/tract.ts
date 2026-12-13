// 声道の物理モデル(のど〜唇を細い輪切りの管の連なりとして、空気の圧力の波の伝わり方を計算する)
//
//   肺 → 気管(声門の下の管) → 声帯(2 質量モデル) → 声道(断面積の違う管が 40 本ほど) → 唇から外へ
//                                                       └ 軟口蓋のところで鼻への分かれ道 → 鼻の穴から外へ
//
// - 管と管のつなぎ目では、断面積の差に応じて波の一部がはね返る(Kelly-Lochbaum 型の波動伝搬)
// - 声帯を通る空気の量は、肺の圧力と声道からはね返ってきた波の圧力から毎サンプル解く(Titze の相互作用モデル)
// - 狭いところ(声帯・舌と口蓋のすき間・唇)を速い空気が通ると乱流の雑音が生まれる(レイノルズ数で決める)
// - 唇と鼻の穴からの放射は、低い音ははね返り、高い音ほど外へ抜ける
// - 声門の下にも気管という管があり、声帯の開閉で生まれた波が肺の側にも伝わる(声門下共鳴、Ishizaka ほか 1976)。
//   肺の側は気管支が細かく枝分かれしていて、波はほとんど返ってこない
// - 声帯を通る速い噴流は、すぐ上の仮声帯・喉頭蓋に当たって乱流の雑音(息の成分)を作る。声帯のうしろの閉じきらない
//   すき間(後部声門間隙)からはいつも息がもれ、女性・子どもの声の息っぽさになる(Klatt & Klatt 1990)
// - 声の高さを決める筋肉の張りや肺の圧力は、神経の信号のゆらぎで細かく揺れる(Titze 1991)。
//   これが周期ごとのわずかな乱れ(ジッター・シマー)になる
// 単位は cgs(cm, g, s)。管 1 本の長さは、音が 1 サンプルで進む距離(DX)。

import { VocalFolds } from './folds';

export const C = 35000; // 音速 cm/s
export const RHO = 0.00114; // 空気の密度 g/cm^3
export const NU = 0.15; // 空気の動粘度 cm^2/s
export const FS = 88200; // 内部の計算の速さ(出力の 2 倍)
export const DX = C / FS;
/** 張り Q = 1 のときの声の高さ(scripts で測った値) */
export let F0_AT_Q1 = 168;
export const setF0AtQ1 = (v: number) => { F0_AT_Q1 = v; };
const OPEN_RATE = 30; // cm^2/s
/** 声門の乱流の雑音の強さ(流速^3 × √面積 にかける係数) */
export let GLOTTAL_NOISE = 2e-9;
export const setGlottalNoise = (v: number) => { GLOTTAL_NOISE = v; };
export let FORCE_NOISE = 0.06;
export const setForceNoise = (v: number) => { FORCE_NOISE = v; };
export let PS_NOISE = 1.2;
export const setPsNoise = (v: number) => { PS_NOISE = v; };
export let CONSTR_NOISE = 0.15;
export const setConstrNoise = (v: number) => { CONSTR_NOISE = v; };
const R_AW = 1.5; // 気道の抵抗 dyn·s/cm^5
const GN_AT = 3; // 声門から管 3 本ぶん上(約 1.2 cm)

/** 声道の長さ(cm)から管の数を決める */
export const sectionsFor = (lengthCm: number) => Math.max(20, Math.round(lengthCm / DX));

// 鼻の中の断面積(軟口蓋のすき間の先から鼻の穴まで、cm^2)。最初の 1 本は軟口蓋のすき間で、毎回差しかえる
const NASAL_PROFILE = [0, 0.8, 1.2, 1.6, 2.0, 2.4, 2.8, 3.0, 3.2, 3.2, 3.2, 3.1, 3.0, 2.9, 2.8, 2.6, 2.4, 2.2, 2.0, 1.8, 1.6, 1.4, 1.2, 1.1, 1.0, 0.9, 0.8, 0.8];

export interface GlottisState {
  /** 基本周波数 Hz */
  f0: number;
  /** 声帯の開き(すき間の面積 cm^2)。0.0 = ぴったり閉じる、0.3 = 息だけ出る、0.5 以上 = 深く息を吸うとき */
  abduct: number;
  /** 声帯の振動の強さ 0..1 */
  vib: number;
  /** 肺の圧力 dyn/cm^2(8000 ≒ 8 cmH2O のふつうの声) */
  ps: number;
}

export class Tract {
  readonly n: number;
  readonly velumAt: number;
  /** 目標の断面積(ブロックごとに外から書きかえる) */
  readonly target: Float64Array;
  /** いまの断面積(目標へサンプルごとに近づける) */
  readonly A: Float64Array;
  velum = 0; // 軟口蓋のすき間 cm^2
  glottis: GlottisState = { f0: 120, abduct: 0.04, vib: 0, ps: 0 };
  /** 計算した結果(3D の表示用) */
  readonly out = { ag: 0, ug: 0, noise: 0, glotNoise: 0, constriction: 0, turb: false };

  private f: Float64Array;
  private b: Float64Array;
  private fo: Float64Array;
  private bo: Float64Array;
  private loss: Float64Array;
  private readonly nn = NASAL_PROFILE.length;
  private An = new Float64Array(NASAL_PROFILE);
  private fn: Float64Array;
  private bn: Float64Array;
  private fno: Float64Array;
  private bno: Float64Array;
  private velumCur = 0;
  private nasalLive = 0;

  /** 声帯 */
  readonly folds: VocalFolds;
  /** 閉じきらないすき間(息もれ)cm^2 */
  leakArea = 0.004;
  private flut = 0;
  private trem = 0;
  /** 神経・筋肉のゆらぎ(張りと肺の圧力)。15 Hz・8 Hz くらいまでの速さのゆれ */
  private tensNz = 0;
  private fNz = 0;
  private psNz = 0;
  private psNz2 = 0;
  private psNz3 = 0;
  /** 気管(声門の下の管)。断面が一様なので、行きと帰りの遅れ線で表す */
  private readonly subN: number;
  private readonly subA: number;
  private readonly subUp: Float64Array;
  private readonly subDown: Float64Array;
  private subPos = 0;
  private subLp = 0;
  private uSlow = 0;
  private qCorr = 1;
  private lastPeriod = 0;
  private psCur = 0;
  private psup = 0; // 声門の上の圧力(ゆっくりした成分)
  private lipLp = 0;
  private noseLp = 0;
  private uLipPrev = 0;
  private uNosePrev = 0;
  private seed = 22222;
  /** 声門の乱流(息の音)と、せばめの乱流(摩擦の音)。それぞれ音の色を整えるフィルターを持つ */
  private gNz = new Noise(0.94, 0.45);
  private lkNz = new Noise(0.94, 0.45);
  private cNz = new Noise(0.985, 0.2);
  private readonly dBuf = new Float64Array(DECIM.length);
  private dPos = 0;
  private srcAt = -1;
  private srcGain = 0;

  constructor(lengthCm: number) {
    this.n = sectionsFor(lengthCm);
    this.folds = new VocalFolds({ lg: 1.4 * Math.sqrt(lengthCm / 17.5) });
    // 気管: 男性で長さ 12 cm・断面積 2.5 cm^2 ほど(体の大きさに合わせて縮める)
    const sz = lengthCm / 17.5;
    this.subN = Math.max(12, Math.round((12 * sz) / DX));
    this.subA = 2.5 * sz * sz;
    this.subUp = new Float64Array(this.subN);
    this.subDown = new Float64Array(this.subN);
    this.velumAt = Math.round(this.n * 0.56);
    const n = this.n;
    this.target = new Float64Array(n).fill(3);
    this.A = new Float64Array(n).fill(3);
    this.f = new Float64Array(n);
    this.b = new Float64Array(n);
    this.fo = new Float64Array(n);
    this.bo = new Float64Array(n);
    this.loss = new Float64Array(n).fill(0.999);
    const nn = this.nn;
    this.fn = new Float64Array(nn);
    this.bn = new Float64Array(nn);
    this.fno = new Float64Array(nn);
    this.bno = new Float64Array(nn);
  }

  private rnd() {
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 4294967296 * 2 - 1;
  }

  /** ブロックの初めに呼ぶ: 乱流の出る場所と強さ、壁での損失を決める */
  private plan() {
    const { n, A, f, b } = this;
    // 壁での損失: 細い管ほど大きい
    for (let i = 0; i < n; i++) this.loss[i] = Math.max(0.5, 1 - (0.0006 + 0.0012 / Math.sqrt(Math.max(A[i], 0.0004))));
    // いちばん狭いところ(声帯のすぐ上から唇まで)
    let k = -1;
    let amin = 1e9;
    for (let i = 2; i < n; i++) if (A[i] < amin) { amin = A[i]; k = i; }
    this.out.constriction = k;
    // 口が閉じている(ほぼ閉じている)とき、そのうしろの空間の低い音の揺れは、やわらかい壁(頬・のど)が動いて吸いとる。
    // これがないと、閉じた瞬間の流れのせき止め(ウォーターハンマー)の揺れがいつまでも残り、開いた瞬間に大きく鳴る
    if (amin < 0.1) {
      const extra = 0.9965 + 0.0035 * (amin / 0.1);
      for (let i = 0; i < k; i++) this.loss[i] *= extra;
    }
    this.out.turb = false;
    if (k < 0 || amin > 1.2 || amin <= 0.0005) { this.srcAt = -1; this.srcGain = 0; return; }
    // その場所を流れる空気の量(ゆっくりした成分)からレイノルズ数を出す
    const u = Math.abs((A[k] / (RHO * C)) * (f[k] - b[k]));
    const re = (u * 2) / (Math.sqrt(Math.PI * A[k]) * NU);
    const RC = 1800;
    const ex = Math.max(0, re * re - RC * RC);
    // 雑音は狭いところのすぐ下流で生まれる(舌先の子音は前歯に当たる)
    this.srcAt = Math.min(n - 1, k + 1);
    this.srcGain = 1.6e-5 * ex * CONSTR_NOISE;
    this.out.turb = ex > 4e6;
    // 唇に近いせばめほど、前の空間が短く、高い音の雑音になる(「す」は明るく、「しゅ」は少し低く、「ひ」はさらに低く)。
    // 唇に近いせばめでは、うしろの空間はほとんど響かないので、低い音も削る
    const fromLip = (n - 1 - k) * DX;
    const lp = fromLip < 2.3 ? 0.42 : fromLip < 3.4 ? 0.3 : 0.2;
    const hp = fromLip < 2.3 ? 0.88 : fromLip < 3.4 ? 0.93 : 0.985;
    this.cNz.set(hp, lp);
    // 前歯に息が当たる場所(歯ぐき〜硬口蓋の前)の乱流は強い。唇(「ふ」)や奥のせばめは、ぶつかる物がなく弱い
    if (k >= n - 2) { this.cNz.set(0.985, 0.25); this.srcGain *= 0.12; }
    else if (fromLip > 3.4) this.srcGain *= 0.5;
  }

  /** 内部の 1 サンプルを進めて、口と鼻から出る音(圧力)を返す */
  private step(): number {
    const { n, A, target, f, b, fo, bo, loss } = this;
    const g = this.glottis;

    // 断面積を目標へなめらかに
    // 舌や唇は、閉じたところから一瞬では開けない(開く速さは、すき間が小さいほど遅い。Stevens の測定では 50〜100 cm^2/s ほど)
    for (let i = 0; i < n; i++) {
      let d = (target[i] - A[i]) * 0.004;
      const vmax = (OPEN_RATE + 120 * A[i]) / FS;
      if (d > vmax) d = vmax;
      A[i] += d;
    }
    this.velumCur += (this.velum - this.velumCur) * 0.004;
    this.psCur += (g.ps - this.psCur) * 0.0015;

    // ---- 声帯(2 質量モデル)----
    const fo0 = this.folds;
    // 声の高さ: 張り Q を、目標の高さと実際に測った周期から合わせる。ごく小さなゆれ(flutter・tremor)も足す
    this.flut += (this.rnd() * 0.0008 - this.flut * 0.0004); // ゆっくりしたゆらぎ(1/f に近い、6 Hz まで)
    this.trem += 2 * Math.PI * 5.2 / FS;
    // 神経・筋肉のゆらぎ: 白色雑音を 15 Hz(声帯の張り)・25 Hz(呼吸の筋肉と声門の下の圧力)までで丸めたもの。
    // 標準偏差はおよそ 0.4%・2%(丸めたあとの標準偏差は 0.013・0.017)
    this.tensNz += (this.rnd() - this.tensNz) * 0.00107;
    this.psNz += (this.rnd() - this.psNz) * 0.0018;
    // 肺の圧力は声門の流れにそのまま効くので、ゆらぎに高い音が残ると、声に「サー」という平らな雑音がのる。
    // 筋肉のゆらぎに数百 Hz の成分はないので、さらに 2 段(100 Hz)なめらかにする
    this.psNz2 += (this.psNz - this.psNz2) * 0.0071;
    this.psNz3 += (this.psNz2 - this.psNz3) * 0.0071;
    const want = g.f0 * (1 + this.flut * 0.6 + this.tensNz * 0.3 + 0.0025 * Math.sin(this.trem));
    if (fo0.period > 0 && fo0.period !== this.lastPeriod) {
      this.lastPeriod = fo0.period;
      const meas = 1 / fo0.period;
      this.qCorr *= Math.pow(want / meas, 0.25);
      this.qCorr = Math.min(1.6, Math.max(0.6, this.qCorr));
    }
    fo0.q = (want / F0_AT_Q1) * this.qCorr;
    // 休んでいるときのすき間: 声帯を開く筋肉(abduct)。振動させないとき(vib 0)はさらに開く
    const a0 = g.abduct + (1 - g.vib) * 0.08;
    fo0.leak = this.leakArea;
    const Ae = Math.max(A[0], 0.05);
    const As = this.subA;
    const bin = b[0];
    // 気管の上の端に届いた、肺の側からの波
    const sp = this.subPos;
    const upIn = this.subUp[sp];
    const ag = fo0.area();
    this.out.ag = ag;
    // 声帯を通る空気の量(声門の下と上の両方の管からはね返ってきた波から解く: Titze の式)
    // kt·ρ/2·(U/ag)^2 = (2·upIn − ρc/As·U) − (2·bin + ρc/Ae·U)
    let ug = 0;
    if (ag > 1e-6) {
      const kt = 1.0;
      const ratio = ag * (1 / Ae + 1 / As);
      const dp = 2 * upIn - 2 * bin;
      const q = (2 * kt * Math.abs(dp)) / (RHO * C * C);
      const mag = ((ag * C) / kt) * (-ratio + Math.sqrt(ratio * ratio + q));
      ug = dp >= 0 ? mag : -mag;
    }
    const pSub = 2 * upIn - ((RHO * C) / As) * ug;
    const pSup = 2 * bin + ((RHO * C) / Ae) * ug;
    // 気管: 声門から肺へ下りる波を入れ、肺の端で、肺の圧力と(ほとんど吸いこまれる)はね返りから上る波を作る
    const downOut = this.subDown[sp];
    this.subDown[sp] = (pSub - upIn) * 0.9985;
    // 肺は大きな袋なので、ゆっくりした圧力は肺の圧力のまま保つ(ゆっくりした成分は圧力源としてはね返す)。
    // 速い波は細かく枝分かれした気管支に吸いこまれ、少し(2 割)だけ返る。肺の圧力にも神経のゆらぎがのる
    // 気道の抵抗(約 1.5 cmH2O/(L/s)): 息をたくさん流すと、声門の下の圧力は下がる
    this.uSlow += (ug - this.uSlow) * 0.0014;
    const psLung = this.psCur * (1 + this.psNz3 * PS_NOISE) - R_AW * Math.max(0, this.uSlow);
    this.subLp += (downOut - this.subLp) * 0.0014; // 20 Hz より遅い成分
    this.subUp[sp] = (psLung - this.subLp + 0.2 * (downOut - this.subLp)) * 0.9985;
    this.subPos = sp + 1 === this.subN ? 0 : sp + 1;
    // 噴流の乱れが声帯の表面を押す力のゆらぎ(数百 Hz までの成分)。強さは流れの圧力差に比例
    this.fNz += (this.rnd() - this.fNz) * 0.035;
    fo0.step(a0, pSub, pSup, 1 / FS, this.fNz * FORCE_NOISE * Math.max(0, pSub - pSup) * fo0.lg);
    this.psup += (pSup - this.psup) * 0.0008;
    this.out.ug = ug;
    // 声門の乱流(息の音、「は」行・ささやき)。流れを、振動する部分と、うしろの閉じきらないすき間に分け、
    // それぞれの噴流から雑音の強さを出す。乱流の音源の強さは Stevens (1971) の U^3 / A^2.5(= 流速^3 × √面積)に比例し、
    // レイノルズ数が小さい(層流)うちは出ない
    let gNoise = 0;
    if (ag > 1e-4 && ug > 0) {
      const lk = Math.min(fo0.leak, ag);
      const uLk = ug * (lk / ag), uMain = ug - uLk, aMain = ag - lk;
      const jet = (u: number, a: number) => {
        if (a < 1e-4 || u <= 0) return 0;
        const v = u / a;
        const re = (v * 2 * Math.sqrt(a / Math.PI)) / NU;
        const on = Math.min(1, Math.max(0, (re - 1200) / 1200));
        return v * v * v * Math.sqrt(a) * on;
      };
      gNoise = (this.gNz.next(this.rnd()) * jet(uMain, aMain) + this.lkNz.next(this.rnd()) * jet(uLk, lk)) * GLOTTAL_NOISE;
    }
    this.out.glotNoise = gNoise;

    // ---- つなぎ目での波のはね返り ----
    fo[0] = bin + ((RHO * C) / Ae) * ug;
    const v = this.velumAt;
    for (let i = 0; i < n - 1; i++) {
      const al = A[i], ar = A[i + 1];
      if (i + 1 === v && this.velumCur > 0.001) {
        // 軟口蓋のところ: 口の管・口の管・鼻の管の 3 本がつながる
        const an = this.velumCur;
        const pj = (2 * (al * f[i] + ar * b[i + 1] + an * this.bn[0])) / (al + ar + an);
        bo[i] = pj - f[i];
        fo[i + 1] = pj - b[i + 1];
        this.fno[0] = pj - this.bn[0];
      } else {
        const sum = al + ar;
        const pj = sum > 1e-9 ? (2 * (al * f[i] + ar * b[i + 1])) / sum : f[i] + b[i + 1];
        bo[i] = pj - f[i];
        fo[i + 1] = pj - b[i + 1];
        if (i + 1 === v) this.fno[0] = 0;
      }
    }
    // 声門の噴流が当たるところ(声門の 1 cm ほど上)に、息の雑音の源を置く
    if (gNoise !== 0) { const k = GN_AT; fo[k] += gNoise * 0.5; bo[k - 1] -= gNoise * 0.5; }
    // 乱流の雑音: 狭いところのすぐ下流に圧力の源を置く
    if (this.srcAt > 0 && this.srcGain > 0) {
      const pn = this.cNz.next(this.rnd()) * this.srcGain;
      this.out.noise = pn;
      fo[this.srcAt] += pn * 0.5;
      bo[this.srcAt - 1] -= pn * 0.5;
    } else this.out.noise = 0;

    // ---- 唇からの放射 ----
    const AL = Math.max(A[n - 1], 0.0001);
    const rad = Math.sqrt(AL / Math.PI);
    const gL = Math.exp((-2 * Math.PI * (C / (2 * Math.PI * rad)) * 0.32) / FS);
    this.lipLp = (1 - gL) * f[n - 1] + gL * this.lipLp;
    bo[n - 1] = -0.94 * this.lipLp;
    const uLip = (A[n - 1] / (RHO * C)) * (f[n - 1] - bo[n - 1]);

    // ---- 鼻の管 ----
    const An = this.An;
    An[0] = Math.max(this.velumCur, 0.0001);
    const nn = this.nn;
    const fn = this.fn, bn = this.bn, fno = this.fno, bno = this.bno;
    for (let i = 0; i < nn - 1; i++) {
      const al = An[i], ar = An[i + 1];
      const pj = (2 * (al * fn[i] + ar * bn[i + 1])) / (al + ar);
      bno[i] = pj - fn[i];
      fno[i + 1] = pj - bn[i + 1];
    }
    this.noseLp = 0.6 * fn[nn - 1] + 0.4 * this.noseLp;
    bno[nn - 1] = -0.9 * this.noseLp;
    const uNose = (An[nn - 1] / (RHO * C)) * (fn[nn - 1] - bno[nn - 1]);
    // 軟口蓋が閉じているときは、鼻に入った波は返ってこない
    if (this.velumCur <= 0.001) { fno[0] = 0; }

    // ---- 1 サンプル進める(損失つき) ----
    // ほぼ閉じた管の中には波を残さない(閉じている間に圧力がたまり続け、開いた瞬間に「プチッ」と鳴るのを防ぐ)
    for (let i = 0; i < n; i++) {
      if (A[i] < 0.001) { f[i] = 0; b[i] = 0; continue; }
      f[i] = fo[i] * loss[i]; b[i] = bo[i] * loss[i];
    }
    if (this.velumCur > 0.001 || this.nasalLive > 0) {
      // 軟口蓋が閉じてしばらくしたら鼻の中は静か(ごく小さい数の計算はとても遅いので 0 にする)
      let e = 0;
      for (let i = 0; i < nn; i++) { fn[i] = fno[i] * 0.997; bn[i] = bno[i] * 0.997; e += Math.abs(fn[i]) + Math.abs(bn[i]); }
      this.nasalLive = this.velumCur > 0.001 || e > 1e-6 ? 1 : 0;
      if (!this.nasalLive) { fn.fill(0); bn.fill(0); this.noseLp = 0; }
    }


    // 出てくる音は、空気の量の変化(微分)に比例する
    const out = uLip - this.uLipPrev + (uNose - this.uNosePrev);
    this.uLipPrev = uLip;
    this.uNosePrev = uNose;
    return out;
  }

  /**
   * 出力(44.1kHz)を count サンプル作る。
   * control(t) はブロック(約 0.7 ms)ごとに呼ばれ、target・velum・glottis を書きかえる。
   */
  render(out: Float32Array, offset: number, count: number, control?: () => void) {
    const h = DECIM, L = h.length, buf = this.dBuf;
    for (let i = 0; i < count; i++) {
      if (((offset + i) & 31) === 0) {
        control?.();
        this.plan();
      }
      // 内部の 2 サンプルを、20 kHz より上を落とすフィルターに通してから 1 つにする
      // (2 つの平均だけだと、22〜44 kHz の成分が聞こえる帯域に折り返して、ザラついた高音になる)
      buf[this.dPos] = this.step(); this.dPos = (this.dPos + 1) % L;
      buf[this.dPos] = this.step(); this.dPos = (this.dPos + 1) % L;
      let y = 0;
      for (let k = 0, j = this.dPos; k < L; k++) { y += h[k] * buf[j]; j = j + 1 === L ? 0 : j + 1; }
      out[offset + i] = y;
    }
  }
}

/**
 * 断面積の並びから、共鳴(フォルマント)の高さを計算する(声帯を閉じ、唇を開いた管として)。
 * 管 1 本ずつの伝達行列を掛けあわせ、唇の空気の量 / 声門の空気の量 = 1 / D(ω) の山を探す。
 */
export function formantsOf(A: ArrayLike<number>, count = 4, fmax = 5000): number[] {
  const n = A.length;
  const res: number[] = [];
  const endCorr = 0.8 * Math.sqrt(Math.max(A[n - 1], 0.01) / Math.PI); // 唇の外の空気のぶん長く見える
  const D = (fr: number) => {
    const k = (2 * Math.PI * fr) / C;
    // [[a, jb],[jc, d]] の形を保ったまま掛ける(損失なし)
    let a = 1, bb = 0, cc = 0, d = 1;
    const mul = (len: number, area: number) => {
      const cs = Math.cos(k * len), sn = Math.sin(k * len);
      const z = (RHO * C) / Math.max(area, 0.01);
      // [a jb; jc d] * [cs j z sn; j sn/z cs]
      const na = a * cs - bb * (sn / z);
      const nb = a * z * sn + bb * cs;
      const nc = cc * cs + d * (sn / z);
      const nd = -cc * z * sn + d * cs;
      a = na; bb = nb; cc = nc; d = nd;
    };
    for (let i = 0; i < n; i++) mul(DX, A[i]);
    mul(endCorr, A[n - 1]);
    return d;
  };
  let prev = D(50);
  for (let fr = 60; fr <= fmax && res.length < count; fr += 10) {
    const cur = D(fr);
    if (Math.sign(cur) !== Math.sign(prev)) {
      let lo = fr - 10, hi = fr;
      for (let it = 0; it < 30; it++) {
        const mid = (lo + hi) / 2;
        if (Math.sign(D(mid)) === Math.sign(D(lo))) lo = mid; else hi = mid;
      }
      res.push((lo + hi) / 2);
    }
    prev = cur;
  }
  return res;
}

/** 88.2 kHz → 44.1 kHz の間引きの前に通す低域通過フィルター(窓つき sinc、通過 〜19 kHz、22 kHz より上を落とす) */
const DECIM = (() => {
  const L = 63, fc = 20500 / FS, h = new Float64Array(L);
  let sum = 0;
  for (let k = 0; k < L; k++) {
    const m = k - (L - 1) / 2;
    const sinc = m === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * m) / (Math.PI * m);
    // Blackman 窓
    const w = 0.42 - 0.5 * Math.cos((2 * Math.PI * k) / (L - 1)) + 0.08 * Math.cos((4 * Math.PI * k) / (L - 1));
    h[k] = sinc * w; sum += h[k];
  }
  for (let k = 0; k < L; k++) h[k] /= sum;
  return h;
})();

/** 白色雑音を、低い音を削るフィルター 2 段(hp)と高い音を削るフィルター 3 段(lp)で整える */
class Noise {
  private h = 0;
  private prev = 0;
  private h2 = 0;
  private prev2 = 0;
  private l1 = 0;
  private l2 = 0;
  private l3 = 0;
  constructor(private hp: number, private lp: number) {}
  set(hp: number, lp: number) { this.hp = hp; this.lp = lp; }
  next(w: number) {
    this.h = this.hp * (this.h + w - this.prev);
    this.prev = w;
    this.h2 = this.hp * (this.h2 + this.h - this.prev2);
    this.prev2 = this.h;
    const a = this.lp;
    this.l1 += a * (this.h2 - this.l1);
    this.l2 += a * (this.l1 - this.l2);
    this.l3 += a * (this.l2 - this.l3);
    // 高い音を削った分、全体の強さを保つ
    return this.l3 * (1.2 / Math.sqrt(a));
  }
}
