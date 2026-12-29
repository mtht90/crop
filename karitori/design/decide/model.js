// ゲーム本体の data.ts の数字だけを使って、1周の流れを計算する。画面とテストの両方から読む
(function (root) {
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), LAST = 's14';
const nice = (v) => { if (v < 10) return Math.max(1, Math.round(v)); const p = 10 ** (Math.floor(Math.log10(v)) - 1); return Math.round(v / p) * p; };
const floor = (v) => { if (v < 10) return Math.max(1, Math.floor(v)); const p = 10 ** (Math.floor(Math.log10(v)) - 1); return Math.floor(v / p) * p; };
function make(D) {
  const { NODES, CROPS, FIELD, BASE, GOLD } = D, BY = new Map(NODES.map((n) => [n.id, n]));
  /** 決める数字。days: 1周の日数 / last: 最後の値段 / save: 最後のためだけに貯める日数 / ramp: 1晩に買える数のふえ方(0 で毎晩同じ) / pin: 大きな物を使いはじめる日(1周のどこか、0〜1) / raw: いまのゲームの値段のまま */
  const DEF = { days: 20, last: 1e9, save: 2, ramp: 1, day0: 60, day1: 120, night: 1, pin: { e1: 0.3, rb1: 0.42, v1: 0.5, ra1: 0.58, rb4: 0.85 }, hand: {}, raw: 0 };
  /** その晩の稼ぎの半分くらいを使う、大きな買い物 */
  const HEAVY = new Set(['n1', 'n2', 'e1', 't1', 'rb1', 'rb2', 'v1', 'ra1', 'rb3', 'rb4', 'c6']);
  const NOW = { ...DEF, raw: 1, day0: 90, day1: 240 };
  function stats(own, o) {
    const s = { ...BASE }, mul = {}; for (const id of own) for (const [k, v] of Object.entries(BY.get(id).fx)) v[0] === 'x' ? (mul[k] = (mul[k] || 1) * +v.slice(1)) : (s[k] += +v.slice(1)); for (const k in mul) s[k] *= mul[k];
    s.day = o.day0 + ((s.day - 90) / 150) * Math.max(0, o.day1 - o.day0); s.n = FIELD[s.field]; return s;
  }
  /** 作物の1個の値段。k が大きいほど、あとの作物が高い */
  const crops = (k) => CROPS.map((c) => nice(c.price ** k));
  /** その日の稼ぎ。e は腕前(1がふつう) */
  function day(s, P, o, d, e) {
    const T = s.day + s.over, W = s.n * 0.45, B = s.belts, lines = B < 3 ? 0 : B < 5 ? 1 : B < 9 ? 2 : B < 14 ? 3 : 4;
    const dist = lines ? 2 + (W * 0.12) / Math.sqrt(lines) : Math.max(1, 15.5 - B * 5.4 + W * 0.12), sp = s.speed * 1.15, crate = s.crate > 0, trip = s.vac ? s.bag * 2 : crate ? s.bag * s.crates : s.hands;
    const have = [0, 1, 2, 3, 4, 5, 6].filter((c) => !c || s['c' + c]), autoSow = s.auto + (s.replant ? 0.4 : 0) * 5, start = d <= 3 || s.night ? 1 : 0.92; let best = null;
    for (const c of have) {
      const K = CROPS[c], out = 1 + s.dbl, grow = K.grow * s.grow * (s.dew ? 0.75 : 1), cycles = T / (grow + (s.botSow || autoSow > 20 ? 4 : autoSow > 2 ? 14 : 28)), sup = s.n * s.n * start * (o.night + cycles);
      // ルンバ
      let bot = 0, botAuto = 0; if (s.bots) { const pick = 2 / (K.tug / s.botP + 0.45 / s.botV + 0.05), leg = (2 * (2 + W * 0.3)) / (s.botV * 2.3), usable = s.cage && s.arms && B > 0; const r = usable ? Math.min((s.bots * s.cage) / (s.cage / (pick * out) + leg + 3.85 / s.armV), (s.arms * s.cage) / (3.85 / s.armV + 1.2)) * 0.75 : s.bots * pick * 0.8; bot = Math.min(r * T, sup * out * 0.75); if (usable) botAuto = lines ? bot : 0; }
      // 自分の手
      const hand = 0.45 + Math.ceil(K.tug / s.pull) * s.tugT, tHand = hand / (1 + s.handN * 0.8 + s.chain * 1.5), per = s.fork ? Math.min(60, ((s.forkW * s.forkD) / 0.2025) * 0.55 * (s.twice ? 1.7 : 1)) * Math.min(1, 7 / K.tug) : 0, tFork = per ? (s.forkT + 0.25) / per : 9, area = s.vac ? (s.storm ? Math.PI : s.vacA) * s.vacL ** 2 / 0.2025 : 0, tVac = area ? 1 / Math.min(area * 0.25 * (s.vacP / K.tug), area * 1.1, 160) : 9;
      const tPull = Math.min(tHand, tFork, tVac), hop = lines ? Math.min(0.85, (s.hop * 2 * lines) / W) : 0, over = s.vac ? 1.2 / Math.sqrt(s.blow) : crate ? 3 : 0.9 + s.hands * 0.25, reach = Math.max(0.25, 1 - s.thr / 14), tCarry = (((2 * dist * reach) / sp + over) / trip + (s.vac ? 0.02 : crate ? 0.16 / s.reach : 0)) * (1 - hop), tSow = autoSow > 2 || s.botSow ? 0 : 0.1 / (s.sow / 0.3);
      let left = T * 0.92 * e, mine = 0; const loose = bot - botAuto; if (loose) { const q = Math.min(loose, left / tCarry); mine += q; left -= q * tCarry; } mine += Math.min(Math.max(0, sup * out - bot), left / (tPull / out + tCarry + tSow / out));
      const cap = lines ? lines * s.beltV * 5 * (T + 8) : 1e12; let auto = Math.min(botAuto, cap), me = Math.min(mine, Math.max(mine * 0.2, cap - auto)); const sold = auto + me, rail = lines ? (s.vac ? 0.9 : 0.85) : 0;
      const kinds = have.length - 1, mult = s.price * s['p' + c] * (1 + s.variety * Math.min(7, kinds + 1) * 0.6) * (1 + s.fame * s.field) * (1 + (s.early * 30) / T) * (1 + (s.market * s.over) / T) * (1 + s.combo * 0.6) * (1 + s.beltP * rail), inc = sold * P[c] * mult * (1 + (crate && !s.vac && !lines ? s.bulk * 0.7 : 0)) * (1 + s.gold * GOLD * s.goldX * (1 + (s.dawn * 3 * 30) / T)) * (1 + s.later);
      if (!best || inc > best.inc) best = { c, inc, sold, auto: auto / Math.max(1, sold), T };
    }
    return best;
  }
  const base = [...NODES].sort((a, b) => a.cost - b.cost || (a.id < b.id ? -1 : 1));
  /** 日数と、大きな物が来る日から、夜ごとに買う物をならべて、その日の稼ぎで値段をつける */
  function price(o, k) {
    const C = {}, night = {}, P = crops(k), own = new Set(), N = Math.max(4, o.days - o.save), rest = NODES.length - 1, due = {}, from = {};
    for (const [id, f] of Object.entries(o.pin)) { from[id] = clamp(Math.round(f * o.days) - 1, 1, N); const up = (q, d) => { if (!(due[q] <= d)) { due[q] = d; for (const m of BY.get(q).need) up(m, Math.max(1, d - 1)); } }; up(id, from[id]); }
    // 夜 d までに買い終わっている数。ramp が大きいほど、はじめは少なく、あとで多い
    const goal = (d) => Math.round(rest * (d / N) ** (1 + 0.7 * o.ramp)); let cash = 0;
    for (let d = 1; d <= N; d++) {
      const s = stats(own, o); cash += day(s, P, o, d, 1).inc; const buys = [], want = Math.max(1, goal(d) - own.size), can = (n) => !own.has(n.id) && n.id !== LAST && !(from[n.id] > d) && n.need.every((q) => own.has(q));
      while (true) { const l = base.filter(can), u = l.find((n) => due[n.id] <= d); const n = u || (buys.length < want && own.size < goal(d) + (d < 3 ? 1 : 0) ? l[0] : null); if (!n) break; own.add(n.id); buys.push(n); }
      const w = buys.map((n) => (HEAVY.has(n.id) ? Math.max(4, buys.length * 1.1) : n.big ? 2.2 : 1) * (0.75 + ((n.x * 7 + n.y * 13 + 400) % 10) / 18)), W = w.reduce((a, b) => a + b, 0), pot = cash * 0.97; buys.forEach((n, i) => { const c = floor((pot * w[i]) / W); C[n.id] = c; night[n.id] = d; cash = Math.max(0, cash - c); });
    }
    for (const n of base) if (!C[n.id] && n.id !== LAST) C[n.id] = nice(cash + 1); const end = stats(own, o); C[LAST] = floor(cash + day(end, P, o, o.days, 1).inc * o.save * 0.97); C.o = Math.min(C.o, 3); return { C, P, night }; // 最初の1個は、稼ぎが少ない日でも買える値段に
  }
  /** 1周ぶん遊ぶ。夜ごとに、案の順番(なければ安い順)で、買えるだけ買う。e は腕前 */
  function run(o, C, P, e = 1, night = {}, max = 120) {
    const own = new Set(), R = [], at = {}; let cash = 0, sec = 0, ok = false; const order = [...NODES].sort((a, b) => (night[a.id] || 0) - (night[b.id] || 0) || C[a.id] - C[b.id]);
    for (let d = 1; d <= max && !ok; d++) {
      const s = stats(own, o), r = day(s, P, o, d, e); cash += r.inc; sec += r.T + 45; const buys = [];
      for (let again = true; again;) { again = false; for (const n of order) { if (own.has(n.id) || C[n.id] > cash || !n.need.every((q) => own.has(q))) continue; cash -= C[n.id]; own.add(n.id); at[n.id] = d + 1; buys.push(n.id); again = true; break; } }
      ok = own.size === NODES.length; R.push({ d, inc: r.inc, sold: r.sold, auto: r.auto, crop: r.c, buys, T: r.T, cash });
    }
    return { ok, R, at, C, P, days: R.length, min: sec / 60 };
  }
  /** 設定から、値段と1周の流れを出す。最後の値段に合うように、作物の値段の伸びをさがす */
  function solve(o) {
    let q, k = 1, miss = ''; if (o.raw) q = { C: Object.fromEntries(NODES.map((n) => [n.id, n.cost])), P: CROPS.map((c) => c.price) };
    else { let lo = 0.15, hi = 4.5; for (let i = 0; i < 14; i++) { k = (lo + hi) / 2; q = price(o, k); q.C[LAST] < o.last ? (lo = k) : (hi = k); } const z = q.C[LAST] / o.last; miss = z < 0.7 ? 'low' : z > 1.4 ? 'high' : ''; if (!miss) q.C[LAST] = nice(o.last); }
    const made = { ...q.C }; Object.assign(q.C, o.hand); return { ...run(o, q.C, q.P, 1, q.night), night: q.night, k, miss, made };
  }
  return { NODES, BY, DEF, NOW, LAST, stats, crops, day, price, run, solve, nice };
}
root.KariModel = { make }; if (typeof module !== 'undefined') module.exports = { make };
})(typeof self !== 'undefined' ? self : globalThis);
