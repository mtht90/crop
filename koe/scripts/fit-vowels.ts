// 日本語の母音の構え(src/artic.ts の VOWELS)を探す: npx tsx scripts/fit-vowels.ts
// 男性の声道(17.5 cm)の共鳴 F1〜F3 が、日本語の母音の測定値に近くなる構えを、もっともらしい範囲の中から探す。
import { vowelArea, type VowelP, type Vowel } from '../src/artic';
import { formantsOf, sectionsFor } from '../src/tract';

// 日本語の男性の母音(F1, F2, F3 Hz)。いくつかの測定報告のおおよその平均
const TARGET: Record<Vowel, [number, number, number]> = {
  a: [750, 1200, 2600],
  i: [290, 2250, 3000],
  u: [330, 1350, 2400],
  e: [470, 1950, 2600],
  o: [480, 800, 2600],
};
// 構えのもっともらしい範囲(のどの奥のせばめ〜口蓋のせばめ、など)
const RANGE: Record<Vowel, Record<keyof VowelP, [number, number]>> = {
  a: { X: [0.15, 0.5], D: [0.3, 1.5], W: [0.1, 0.3], back: [0.8, 3.5], jaw: [0.7, 1.0], lip: [2.5, 7] },
  i: { X: [0.6, 0.85], D: [0.1, 0.6], W: [0.12, 0.35], back: [4, 11], jaw: [0.0, 0.3], lip: [1.0, 4] },
  u: { X: [0.5, 0.75], D: [0.2, 1.0], W: [0.1, 0.3], back: [2.5, 7], jaw: [0.1, 0.4], lip: [0.5, 2.0] },
  e: { X: [0.6, 0.85], D: [0.4, 1.6], W: [0.12, 0.35], back: [3, 9], jaw: [0.25, 0.6], lip: [1.5, 5] },
  o: { X: [0.25, 0.55], D: [0.2, 1.2], W: [0.1, 0.3], back: [1.0, 4], jaw: [0.4, 0.75], lip: [0.4, 1.6] },
};
const KEYS: (keyof VowelP)[] = ['X', 'D', 'W', 'back', 'jaw', 'lip'];
const n = sectionsFor(17.5);
const cost = (v: Vowel, p: VowelP) => {
  const f = formantsOf(vowelArea(p, n), 3);
  if (f.length < 3) return 1e9;
  const t = TARGET[v];
  return ((f[0] - t[0]) / t[0]) ** 2 * 1.5 + ((f[1] - t[1]) / t[1]) ** 2 * 1.5 + ((f[2] - t[2]) / t[2]) ** 2 * 0.5;
};
let seed = 7;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const out: Record<string, VowelP> = {};
for (const v of Object.keys(TARGET) as Vowel[]) {
  const R = RANGE[v];
  let best: VowelP | null = null;
  let bc = 1e9;
  for (let i = 0; i < 20000; i++) {
    const p = Object.fromEntries(KEYS.map((k) => [k, R[k][0] + (R[k][1] - R[k][0]) * rnd()])) as VowelP;
    const c = cost(v, p);
    if (c < bc) { bc = c; best = p; }
  }
  // まわりを細かく探す
  let step = 0.1;
  for (let it = 0; it < 3000; it++) {
    const k = KEYS[it % KEYS.length];
    for (const s of [-1, 1]) {
      const p = { ...best! };
      p[k] = Math.min(R[k][1], Math.max(R[k][0], p[k] + s * step * (R[k][1] - R[k][0])));
      const c = cost(v, p);
      if (c < bc) { bc = c; best = p; }
    }
    if (it % 200 === 199) step *= 0.6;
  }
  const f = formantsOf(vowelArea(best!, n), 3).map(Math.round);
  out[v] = Object.fromEntries(KEYS.map((k) => [k, +best![k].toFixed(3)])) as VowelP;
  console.log(v, JSON.stringify(out[v]), 'F=', f.join('/'), 'target', TARGET[v].join('/'), 'cost', bc.toFixed(4));
}
