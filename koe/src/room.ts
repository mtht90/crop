// 部屋の響き。人の声は、いつも部屋の壁・床・天井ではね返った音と一緒に耳に届く。
// はね返りがまったくない音(無響室の音)は、それだけで人工的に聞こえる。
//
// 箱形の部屋の鏡像法(Allen & Berkley 1979): 壁で折り返した「鏡の中の口」を並べ、それぞれから耳までの距離で
// 遅れと弱まり(1/距離・壁ではね返るたびの反射率)を決めて、部屋のインパルス応答を作る。
// 左右の耳(18 cm 離れている)で別々に計算するので、響きに広がりが出る。
// 何十回もはね返った後ろの部分は、Sabine の式の残響時間で減っていく雑音で表し、高い音ほど早く減らす(壁と空気の吸音)。

export interface RoomSpec {
  /** 部屋の大きさ m */
  size: [number, number, number];
  /** 口の位置と、聞く人の頭の中心 m */
  mouth: [number, number, number];
  ear: [number, number, number];
  /** 壁の反射率(音圧) */
  beta: number;
}

/** ふつうの部屋(4.5 × 3.5 m、天井 2.6 m)で、1 m ほど離れて聞く */
export const LIVING_ROOM: RoomSpec = { size: [4.5, 3.5, 2.6], mouth: [1.6, 1.4, 1.5], ear: [2.55, 1.75, 1.45], beta: 0.75 };

const SOUND = 343;

/**
 * 部屋のはね返りだけのインパルス応答(左右 2 チャンネル)。直接音は入れない(声はそのまま別に鳴らす)。
 * 値は直接音の大きさを 1 としたもの。
 */
export function roomResponse(sr: number, spec: RoomSpec = LIVING_ROOM, seconds = 0.6): [Float32Array, Float32Array] {
  const n = Math.round(sr * seconds);
  const out: [Float32Array, Float32Array] = [new Float32Array(n), new Float32Array(n)];
  const [Lx, Ly, Lz] = spec.size;
  const V = Lx * Ly * Lz, S = 2 * (Lx * Ly + Lx * Lz + Ly * Lz);
  const alpha = 1 - spec.beta * spec.beta;
  const rt60 = (0.161 * V) / (S * alpha); // Sabine
  const ORDER = 7;
  const earEnd = Math.round(sr * 0.075); // 鏡像で計算する範囲(これより後ろは残響の雑音)
  for (let ch = 0; ch < 2; ch++) {
    const ear: [number, number, number] = [spec.ear[0], spec.ear[1] + (ch === 0 ? -0.09 : 0.09), spec.ear[2]];
    const d0 = Math.hypot(ear[0] - spec.mouth[0], ear[1] - spec.mouth[1], ear[2] - spec.mouth[2]);
    const h = out[ch];
    for (let nx = -ORDER; nx <= ORDER; nx++) for (let ny = -ORDER; ny <= ORDER; ny++) for (let nz = -ORDER; nz <= ORDER; nz++) {
      for (let px = 0; px < 2; px++) for (let py = 0; py < 2; py++) for (let pz = 0; pz < 2; pz++) {
        // 鏡の中の口の位置と、はね返りの回数
        const ix = 2 * nx * Lx + (px ? -spec.mouth[0] : spec.mouth[0]);
        const iy = 2 * ny * Ly + (py ? -spec.mouth[1] : spec.mouth[1]);
        const iz = 2 * nz * Lz + (pz ? -spec.mouth[2] : spec.mouth[2]);
        const refl = Math.abs(2 * nx - px) + Math.abs(2 * ny - py) + Math.abs(2 * nz - pz);
        if (refl === 0) continue; // 直接音
        const d = Math.hypot(ix - ear[0], iy - ear[1], iz - ear[2]);
        const t = ((d - d0) / SOUND) * sr; // 直接音からの遅れ
        if (t >= earEnd) continue;
        const g = (Math.pow(spec.beta, refl) * d0) / d;
        // 線形補間で、間の時刻にも配る
        const i0 = Math.floor(t), fr = t - i0;
        if (i0 >= 0 && i0 + 1 < n) { h[i0] += g * (1 - fr); h[i0 + 1] += g * fr; }
      }
    }
    // 後ろの残響: 鏡像の終わりの強さから、残響時間で減る雑音につなぐ
    let tailE = 0;
    const w0 = Math.round(sr * 0.05);
    for (let i = w0; i < earEnd; i++) tailE += h[i] * h[i];
    const tailRms = Math.sqrt(tailE / (earEnd - w0));
    let seed = 1234 + ch * 777;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 * 2 - 1; };
    for (let i = earEnd - Math.round(sr * 0.01); i < n; i++) {
      const tt = (i - earEnd) / sr;
      const fade = Math.min(1, (i - (earEnd - sr * 0.01)) / (sr * 0.01));
      h[i] += rnd() * Math.sqrt(3) * tailRms * fade * Math.pow(10, (-3 * Math.max(0, tt)) / rt60);
    }
    // 高い音ほど早く減る: 時間とともに強くなる低域通過フィルター(一次)
    let y = 0;
    for (let i = 0; i < n; i++) {
      const tt = i / sr;
      const a = Math.max(0.08, 0.85 * Math.exp(-tt / (rt60 * 0.35)));
      y += a * (h[i] - y);
      h[i] = y;
    }
  }
  return out;
}
