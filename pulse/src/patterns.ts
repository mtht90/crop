// 壁の並び(パターン)。1行 = 同じ距離に並ぶ壁の組。mask[i] が true のレーンが塞がる

export interface Row {
  mask: boolean[];
  /** 厚みの倍率 */
  thick?: number;
  /** 前の行と同じ距離に置く(重ねる) */
  overlay?: boolean;
  /** 前の行から移動に必要なレーン数を上書き */
  travel?: number;
  /** 追加の間隔(秒) */
  extra?: number;
}

type Gen = (n: number, rnd: () => number) => Row[];

const ri = (rnd: () => number, a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const mod = (a: number, n: number) => ((a % n) + n) % n;

function maskWhere(n: number, f: (i: number) => boolean): boolean[] {
  return Array.from({ length: n }, (_, i) => f(i));
}
/** gaps のレーン以外を塞ぐ */
function ringExcept(n: number, ...gaps: number[]): boolean[] {
  const g = gaps.map((x) => mod(x, n));
  return maskWhere(n, (i) => !g.includes(i));
}

const P: Record<string, Gen> = {
  // 1か所だけ空いた輪
  ring(n, rnd) {
    const c = ri(rnd, 1, 3);
    return Array.from({ length: c }, () => ({ mask: ringExcept(n, ri(rnd, 0, n - 1)) }));
  },
  // 1つおきに塞ぐ。行ごとに入れ替わる
  alternate(n, rnd) {
    const c = ri(rnd, 3, 5);
    const s = ri(rnd, 0, 1);
    return Array.from({ length: c }, (_, k) => ({ mask: maskWhere(n, (i) => (i + k + s) % 2 === 0), thick: 0.9 }));
  },
  // 空きが反対側へ交互に飛ぶ
  zigzag(n, rnd) {
    const c = ri(rnd, 3, 4);
    const s = ri(rnd, 0, n - 1);
    return Array.from({ length: c }, (_, k) => ({ mask: ringExcept(n, s + (k % 2) * Math.floor(n / 2)) }));
  },
  // 2か所空いた輪
  double(n, rnd) {
    const c = ri(rnd, 2, 3);
    return Array.from({ length: c }, () => {
      const a = ri(rnd, 0, n - 1);
      return { mask: ringExcept(n, a, a + ri(rnd, 2, n - 2)) };
    });
  },
  // 空きが1レーンずつ回っていく
  rotate(n, rnd) {
    const c = ri(rnd, 4, 7);
    const s = ri(rnd, 0, n - 1);
    const d = rnd() < 0.5 ? 1 : -1;
    return Array.from({ length: c }, (_, k) => ({ mask: ringExcept(n, s + k * d), thick: 0.8 }));
  },
  // 半分ずつ塞ぐ
  halves(n, rnd) {
    const c = ri(rnd, 3, 4);
    const s = ri(rnd, 0, n - 1);
    const h = Math.floor(n / 2);
    return Array.from({ length: c }, (_, k) => ({
      mask: maskWhere(n, (i) => mod(i - s - (k % 2) * h, n) < h),
    }));
  },
  // 細い段差を細かく刻む(リズムよく1レーンずつ)
  stairs(n, rnd) {
    const c = ri(rnd, 6, 10);
    const s = ri(rnd, 0, n - 1);
    const d = rnd() < 0.5 ? 1 : -1;
    return Array.from({ length: c }, (_, k) => ({ mask: ringExcept(n, s + k * d, s + k * d + d), thick: 0.55 }));
  },
  // 長い柱の左右を行き来させる(柱を回り込む遠回りが必要)
  tunnel(n, rnd) {
    const c = ri(rnd, 3, 4);
    const s = ri(rnd, 0, n - 1);
    const rows: Row[] = [];
    for (let k = 0; k < c; k++) {
      rows.push({ mask: ringExcept(n, s + (k % 2 ? -1 : 1)), travel: k === 0 ? undefined : n - 2 });
    }
    // 柱そのものは別に置く(最初の行と同じ距離から、全行ぶん伸びる)
    rows.unshift({ mask: maskWhere(n, (i) => i === mod(s, n)), thick: -1 });
    return rows;
  },
  // 分かれ道: 空きが2つ。すぐ後ろの壁は片方からしか間に合わない(先を読んで選ぶ)
  fork(n, rnd) {
    const rows: Row[] = [];
    const h = Math.floor(n / 2);
    let pos = ri(rnd, 0, n - 1);
    const c = ri(rnd, 1, 2);
    for (let k = 0; k < c; k++) {
      // 正解の空き a。今いる所か、その反対側
      const a = rnd() < 0.5 ? pos : pos + h;
      const d = ri(rnd, -1, 1);
      // 最初の分かれ道は、どこにいても正解へ間に合うように(反対側まで)間隔をとる
      rows.push({ mask: ringExcept(n, a, a + h), thick: 0.85, travel: k === 0 ? h : a === pos ? 0 : h });
      // 正解の空きから次の空きへの距離(0〜1レーン)だけで間隔を決める
      rows.push({ mask: ringExcept(n, a + d), travel: Math.abs(d) });
      pos = a + d;
    }
    return rows;
  },
  // いくつかの型をつなげた連続技
  chain(n, rnd) {
    return [...P.ring(n, rnd), ...P.alternate(n, rnd), ...P.zigzag(n, rnd)];
  },
  // 3つに1つを塞ぎ、少しずつ回る
  pinwheel(n, rnd) {
    const c = ri(rnd, 6, 9);
    const d = rnd() < 0.5 ? 1 : -1;
    return Array.from({ length: c }, (_, k) => ({ mask: maskWhere(n, (i) => mod(i - k * d, 3) === 0), thick: 0.6 }));
  },
  // 空きが2レーンずつ飛びながら回る
  whirl(n, rnd) {
    const c = ri(rnd, 5, 7);
    const s = ri(rnd, 0, n - 1);
    const d = rnd() < 0.5 ? 2 : -2;
    return Array.from({ length: c }, (_, k) => ({ mask: ringExcept(n, s + k * d), thick: 0.8 }));
  },
};

export function makePattern(name: string, n: number, rnd: () => number): Row[] {
  const rows = (P[name] ?? P.ring)(n, rnd);
  // 鏡写しでバリエーションを増やす
  if (rnd() < 0.5) for (const r of rows) r.mask = [...r.mask].reverse();
  return rows;
}

/** A の空きレーンのどこにいても、B の空きレーンへ行くのに必要な最大レーン数 */
export function travelLanes(a: boolean[], b: boolean[]): number {
  const n = a.length;
  let worst = 0;
  for (let i = 0; i < n; i++) {
    if (a[i]) continue;
    let best = n;
    for (let j = 0; j < n; j++) {
      if (b[j]) continue;
      const d = Math.min(mod(i - j, n), mod(j - i, n));
      if (d < best) best = d;
    }
    if (best > worst) worst = best;
  }
  return worst;
}
