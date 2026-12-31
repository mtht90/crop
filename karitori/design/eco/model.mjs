// 稼ぎの計算。src/data.ts の本物の値段と強化をそのまま読む
import { build } from 'esbuild';
import { fileURLToPath } from 'url';
export async function load() { const r = await build({ entryPoints: [fileURLToPath(new URL('../../src/data.ts', import.meta.url))], bundle: true, format: 'esm', write: false, define: { 'import.meta.env.DEV': 'false' } });  globalThis.document ??= { documentElement: {} }; globalThis.localStorage ??= { getItem: () => 'ja', setItem() {} }; globalThis.location ??= { search: '?lang=ja' }; try { globalThis.navigator ??= { language: 'ja' }; } catch {} return import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].contents).toString('base64')); }
const CHARGE = 11;
/** その日の稼ぎ。s: 能力 / x: { night: 夜つゆ前の畑の状態 } / e: 腕前 */
export function day(D, s, e = 1, d = 9, hands = []) {
  const { CROPS, NIGHT, WAGES, GOLD } = D, T = s.day + s.over, W = s.n * 0.45, N = s.n * s.n, belts = s.belts, lines = belts < 3 ? 0 : Math.min(8, 1 + Math.floor((belts - 3) / Math.max(3, W * 0.12 + 2)));
  // 運ぶ片道(m)。コンベアは1本で5.4m。投げられる分だけ短い
  const mid = Math.min(W * 0.5, 9), full = 17.4 + mid * 0.75, dist = Math.max(lines ? 1.2 + (W * 0.13) / Math.sqrt(lines) : 1.2, full - belts * 5.4 - Math.max(0, s.thr - 1.5)), sp = s.speed * 1.12;
  const have = [0, 1, 2, 3, 4, 5, 6].filter((c) => !c || s['c' + c]); let best = null;
  for (const c of have) {
    const K = CROPS[c], tug = K.tug, seed = K.price * 0.1, wetG = K.grow * s.grow * s.wetK * (s.dew ? 0.75 : 1), dryG = K.grow * s.grow * s.dryK * (s.dew ? 0.8 : 1), rich = s.bins ? 0.12 : 0;
    // 水。1株あたりの秒。スプリンクラーの分は、手がいらない
    const auto = Math.min(1, (s.sprs * Math.PI * s.sprR ** 2) / 0.2025 / N), tWet = s.hose ? 1 / (18 + (s.hoseW - 0.42) * 45) : 1 / 13 + (1.3 + 26 / sp) / (s.can * 13);
    // 朝の実り。かわいた株が1日と夜で育つ割合
    const over = Math.min(1, (T * 0.6 + NIGHT * (6 / s.dryK) ** 2) / dryG);
    const sowA = s.auto + (s.replant ? 2 : 0), tSow = s.night && sowA < 1 ? 0.04 : 0.2 / (s.sow / 0.3) ** 1.2;
    // 自分の手: 1株抜く秒。引く間のスタミナも見る
    const tHand = (0.34 + Math.max(Math.ceil(tug / s.pull) * s.tugT, (Math.ceil(tug / s.pull) * 1.5) / 22)) / (1 + s.handN * 0.7 + s.chain * 1.2);
    const per = s.fork ? Math.min(400, ((s.forkW * s.forkD) / 0.2025) * 0.62 * (s.twice ? 1.7 : 1)) * Math.min(1, 7 / tug) : 0, tFork = per ? Math.max(s.forkT + 0.3, 3.5 * s.staU / (9 * s.staR / 18)) / per : 9;
    const area = s.vac ? (s.storm ? Math.PI : s.vacA) * s.vacL ** 2 / 0.2025 : 0, tVac = area ? 1 / Math.min(area * 0.4 * (s.vacP / tug), area * 1.6, s.vacN * (s.vacP / tug) * 1.1, 420) : 9;
    const mowR = s.mow ? (s.mowW * s.mowV * 0.62) / 0.2025 * Math.min(1, (s.mowP * 0.55) / tug) : 0, tMow = mowR ? 1 / mowR : 9, out = 1 + s.dbl + rich;
    // 運ぶ: 1個あたりの秒
    let tPull = 9, tc = 9, tool = 0; for (const [k, tp] of [[0, tHand], [1, tFork], [2, tVac], [3, tMow]]) { if (tp >= 9) continue; const [a, b] = haul(k); if (tp / out + a < tPull / out + tc) { tPull = tp; tc = a; tool = k; } }
    function haul(tool) {
    const hop = lines ? Math.min(0.85, (s.hop * 2 * lines) / W) : 0, cart = tool === 3 && s.cart, leg = (2 * dist) / sp, legC = (2 * Math.max(0, dist + mid * 0.4)) / (s.mowV * 1.1 + 0.1);
    let tc = (leg + 0.6 + s.hands * 0.35) / s.hands; if (s.crate) tc = Math.min(tc, (leg * (s.home ? 0.85 : 1) + 3.2) / (s.bag * Math.min(s.crates, 3) ** 0.6) + 0.17 / (1 + s.reach * 0.5)); if (tool === 2) tc = Math.min(tc, (leg + 1.2 / Math.sqrt(s.blow)) / (s.bag * 1.5) + 0.012); if (cart) tc = Math.min(tc, (legC + 3) / s.cart + 0.001); tc *= 1 - hop; if (s.pick && lines) tc *= 0.8; return [tc]; }
    const cap = lines ? lines * s.beltV * 5 * T : 1e15, usable = lines > 0 && s.cage > 0 && s.arms > 0;
    // ルンバ
    let bot = 0; if (s.bots) { const pick = 1 / (tug / s.botP + 0.45 / s.botV + 0.05), docks = Math.min(1, (0.4 + 0.6 * s.docks / s.bots)), duty = s.botT / (s.botT + CHARGE / s.chgV + 8 / s.botV) * docks; bot = s.bots * pick * duty * T * 0.75; if (usable) bot = Math.min(bot, (s.arms * s.cage) / (3.85 / s.armV + 1.2) * T * 0.8 + bot * 0.3); }
    // 農夫
    let folk = 0, pay = 0; const valOne = K.price * s.price * s['p' + c]; for (let i = 0; i < s.farm; i++) { let b = 0, bw = null; for (const w of WAGES) if (w.n * valOne * 1.6 - w.pay > b) { b = w.n * valOne * 1.6 - w.pay; bw = w; } if (bw) { folk += bw.n; pay += bw.pay; } }
    // 水をやる割合を変えて、いちばん稼げるところをさがす
    for (const w of [0, 0.15, 0.3, 0.5, 0.75, 1]) {
      const wet = Math.min(1, auto + (1 - auto) * w), morn = N * (wet + (1 - wet) * over) * (d < 4 ? 0.35 + d * 0.16 : 1) + (d === 1 ? 0 : 0), gap = sowA > 20 ? N / sowA / 6 + 1 : 18, loopW = T / (wetG * 1.15 + gap), loopD = T / (dryG * 1.1 + gap), keepWet = s.hose || s.sprs ? 1 : 0.55, sup = morn + N * 0.9 * (wet * keepWet * Math.max(0, loopW - 0.35) + (1 - wet) * Math.max(0, loopD - 0.35)); const supply = sup * out;
      let left = T * 0.9 * e; const need = N * (1 - auto) * w * (1 + (s.wetT > 60 ? 0.4 : 0.8) * Math.min(3, loopW) * 0.6); left -= need * tWet; if (left < 0) continue;
      const sowBy = sowA * T, b = Math.min(bot + folk, supply * 0.85), loose = usable ? Math.max(0, bot * 0.15) : Math.min(bot, b); let mine = 0; const q = Math.min(loose, left / tc); mine += q; left -= q * tc; const rate = tPull / out + tc + (sowA > 20 ? 0 : (tSow / out) * Math.max(0, 1 - sowBy / Math.max(1, sup))), hand = Math.min(Math.max(0, supply - b), left / rate); mine += hand; let machine = b - loose; if (machine + mine > cap) { machine = Math.min(machine, cap); mine = Math.max(cap - machine, mine * 0.15); }
      const sold = mine + machine, rail = lines ? 0.85 : 0, kinds = Math.min(have.length, 1 + Math.floor(have.length * 0.6)), fresh = tool >= 2 || lines ? 1.12 : 1.04;
      const v = K.price * s.price * s['p' + c] * (1 + s.variety * kinds) * (1 + s.fame * s.field) * (1 + (s.early * 60) / T) * (1 + (s.market * s.over) / T) * (1 + s.combo * 0.6) * (1 + s.beltP * rail) * (fresh + s.fresh * 0.6) * (1 + s.sorts * 0 + (s.sorts ? s.sortP * Math.min(1, s.sorts / Math.max(1, lines)) : 0)) * (1 + (s.crate && tool < 2 && !lines ? s.bulk * 0.6 : 0));
      const gold = sold / out * s.gold * GOLD * s.goldX * K.price * s.price * s['p' + c] * (1 + (s.dawn * 3 * 60) / T), giant = s.giant * s.giantX * (v * 1500 * 0.9), inc = (sold * v + gold + giant) * (1 + s.later) - (sold / out) * seed - pay;
      if (!best || inc > best.inc) best = { c, inc, sold, T, tool, wet, auto: machine / Math.max(1, sold), lim: hand >= supply - b - 1 ? '実' : '手', supply, dist, tc, tPull };
    }
  }
  return best;
}
export const nice = (v) => { if (v < 10) return Math.max(1, Math.round(v)); const p = 10 ** (Math.floor(Math.log10(v)) - 1); return Math.round(v / p) * p; };
