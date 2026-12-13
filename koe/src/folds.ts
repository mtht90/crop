// 声帯の物理モデル: 2 質量モデル(Ishizaka & Flanagan 1972)。
// 左右対称のひだを、下側(質量 m1)と上側(質量 m2)の 2 つのおもりとばねで表し、
// 肺からの圧力が作る力・組織の弾性・左右がぶつかる力から、ひだの動きを 1 サンプルずつ解く。
// 声帯は「決まった形で開け閉めする」のではなく、空気の流れで自分から振動する(流体と構造の連成)。
//
// 圧力の求め方は Steinecke & Herzel (1995) の簡略化: 一番せまいところで流れがはがれ、
// それより下ではベルヌーイの式、上では声道側の圧力になる。
// 声の高さは張り(Q 因子: 質量を 1/Q、ばねを Q 倍)で決まる。脳が自分の声を聞いて張りを直すように、
// 実際の周期を測って Q をゆっくり合わせる(喉頭の高さ制御のフィードバック)。

export interface FoldParams {
  /** ひだの長さ cm(男 1.4、女 1.0、子ども 0.8 くらい) */
  lg: number;
}

// Ishizaka & Flanagan (1972) の標準値(cgs)
const M1 = 0.125, M2 = 0.025; // g
const K1 = 80000, K2 = 8000, KC = 25000; // dyn/cm
const D1 = 0.25, D2 = 0.05; // ひだの厚み cm
const ETA_K = 100, ETA_H = 500; // ばねの非線形(cm^-2)
const Z1 = 0.1, Z2 = 0.6; // 開いているときの減衰比
const ZC = 1.0; // ぶつかっている間に増える減衰比
const H = 3; // ぶつかったときのばねの硬さ(倍)
/**
 * 閉じ方のなめらかさ(cm^2)。本物の声帯は長さ方向に一度に閉じず、前から後ろへ「ファスナー」のように閉じていく
 * (縦方向の位相差。Titze 1989、Story & Titze 1995)。長さ方向に、休んでいるときのすき間が ±ZIP ずつ散らばっていると
 * みなすと、流れの通る面積は 0 に向かって 2 次曲線でなめらかに減る。これが声門の閉じる速さを決め(声門流の戻り相)、
 * 高い倍音の強さ(声の明るさ・硬さ)を決める
 */
export let FOLD_ZIP = 0.004;
export const setFoldZip = (v: number) => { FOLD_ZIP = v; };

export class VocalFolds {
  x1 = 0; v1 = 0;
  x2 = 0; v2 = 0;
  lg = 1.4;
  /** 張り(1 で約 125 Hz 前後) */
  q = 1;
  /** 下側・上側のすき間の面積 cm^2(片側の変位の 2 倍 × 長さ + 休んでいるときのすき間) */
  a1 = 0; a2 = 0;
  /** 声門のうしろの、閉じきらないすき間(息もれ) */
  leak = 0;
  // 周期の測定(高さの調整用)
  private wasOpen = false;
  private sinceClose = 0;
  period = 0;

  constructor(p: FoldParams) { this.lg = p.lg; }

  /** 流れが通るすき間(一番せまいところ) */
  area() {
    const a = Math.min(this.a1, this.a2), w = FOLD_ZIP;
    const open = a >= w ? a : a <= -w ? 0 : ((a + w) * (a + w)) / (4 * w);
    return open + this.leak;
  }

  /**
   * 1 サンプル進める。
   * a0: 休んでいるときのすき間(声帯を開く筋肉で決まる)、ps: 肺の圧力、pSup: 声門のすぐ上の圧力、
   * dp: 声門をはさんだ圧力差(流れから)、dt: 時間、noise: 乱流による小さな力のゆらぎ
   */
  step(a0: number, ps: number, pSup: number, dt: number, noise: number) {
    const q = this.q, lg = this.lg;
    const m1 = M1 / q, m2 = M2 / q, k1 = K1 * q, k2 = K2 * q, kc = KC * q;
    const a01 = a0, a02 = a0;
    const a1 = a01 + 2 * lg * this.x1;
    const a2 = a02 + 2 * lg * this.x2;
    this.a1 = a1; this.a2 = a2;

    // ひだの表面にかかる圧力
    let p1: number, p2: number;
    if (a1 <= 0) { p1 = ps; p2 = pSup; } // 下側が閉じている
    else if (a2 <= 0) { p1 = ps; p2 = ps; } // 上側だけ閉じている
    else {
      const amin = Math.min(a1, a2);
      const drop = ps - pSup; // ベルヌーイで失われる分
      p1 = ps - drop * (amin / a1) ** 2;
      // 上側: 一番せまいところで流れがはがれるので、上側が一番せまくても広くても、そこは声道側の圧力
      p2 = pSup;
    }
    const f1 = p1 * lg * D1 + noise;
    const f2 = p2 * lg * D2 + noise * 0.3;

    // ばね(非線形)と衝突
    let s1 = k1 * this.x1 * (1 + ETA_K * this.x1 * this.x1);
    let s2 = k2 * this.x2 * (1 + ETA_K * this.x2 * this.x2);
    let z1 = Z1, z2 = Z2;
    const c1 = this.x1 + a01 / (2 * lg), c2 = this.x2 + a02 / (2 * lg);
    if (c1 < 0) { s1 += H * k1 * c1 * (1 + ETA_H * c1 * c1); z1 += ZC; }
    if (c2 < 0) { s2 += H * k2 * c2 * (1 + ETA_H * c2 * c2); z2 += ZC; }
    const r1 = 2 * z1 * Math.sqrt(m1 * k1), r2 = 2 * z2 * Math.sqrt(m2 * k2);
    const acc1 = (f1 - r1 * this.v1 - s1 - kc * (this.x1 - this.x2)) / m1;
    const acc2 = (f2 - r2 * this.v2 - s2 - kc * (this.x2 - this.x1)) / m2;
    // 半陰的オイラー(速度を先に更新)
    this.v1 += acc1 * dt; this.v2 += acc2 * dt;
    this.x1 += this.v1 * dt; this.x2 += this.v2 * dt;
    // 開きすぎないように(筋肉と軟骨の限界)
    if (this.x1 > 0.3) { this.x1 = 0.3; this.v1 = 0; }
    if (this.x2 > 0.3) { this.x2 = 0.3; this.v2 = 0; }

    // 閉じた瞬間から次に閉じた瞬間までを 1 周期として測る
    const open = this.area() - this.leak > 0.002;
    this.sinceClose += dt;
    if (this.wasOpen && !open) {
      if (this.sinceClose > 1 / 1200 && this.sinceClose < 1 / 40) this.period = this.sinceClose;
      this.sinceClose = 0;
    }
    if (this.sinceClose > 0.05) this.period = 0; // 震えていない
    this.wasOpen = open;
  }
}
