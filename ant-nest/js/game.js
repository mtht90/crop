// ゲームの状態と計算(DOM を使わない。node でもそのまま動く)
import { BUILDINGS, UPGRADES, RESEARCH, PERKS, ACHIEVEMENTS, SPECIES, startAnts } from './data.js';
import { placeChamber } from './nest.js';

export const SAVE_KEY = 'antnest-save-v1';
export const MAX_CHAMBERS = 170;
export const STORE_SLOTS = 230; // 貯蔵庫1部屋に積める粒の数(見た目)

const UNITS = [[1e48, '極'], [1e44, '載'], [1e40, '正'], [1e36, '澗'], [1e32, '溝'], [1e28, '穣'],
  [1e24, '𥝱'], [1e20, '垓'], [1e16, '京'], [1e12, '兆'], [1e8, '億'], [1e4, '万']];
export function fmt(n, dec = 0) {
  if (!Number.isFinite(n)) return '∞';
  if (n < 0) return '-' + fmt(-n, dec);
  for (const [v, s] of UNITS) {
    if (n >= v) {
      const x = n / v;
      return (x < 10 ? x.toFixed(2) : x < 100 ? x.toFixed(1) : Math.floor(x).toString()) + s;
    }
  }
  if (n < 10 && dec) return n.toFixed(dec);
  if (n < 100 && dec) return n.toFixed(Math.min(dec, 1));
  return Math.floor(n).toLocaleString('ja-JP');
}
export function fmtTime(sec) {
  sec = Math.max(0, Math.floor(sec));
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  if (d) return `${d}日${h}時間`;
  if (h) return `${h}時間${m}分`;
  if (m) return `${m}分${s}秒`;
  return `${s}秒`;
}

export function newState(seed = Math.floor(Math.random() * 1e9)) {
  const s = {
    v: 1, seed,
    food: 0, totalFood: 0, allTimeFood: 0,
    ants: 5, brood: 0, chambers: [], digProgress: 0,
    buildings: {}, upgrades: [], research: [],
    genes: 0, genesEarned: 0, perks: {}, achievements: [], prestiges: 0,
    species: 0,
    stats: { prey: 0, longestAway: 0, playTime: 0, runTime: 0, built: 0, born: 0 },
    frenzyUntil: 0, frenzyMul: 1, eventTimer: 90, prey: null, clock: 0,
    settings: { autoBuild: true, autoUpg: true },
    lastSave: Date.now(),
  };
  resetRun(s, true);
  return s;
}

function resetRun(s, first) {
  s.food = 0; s.totalFood = 0;
  s.ants = startAnts(s.perks.start ?? 0); s.brood = 0;
  s.buildings = {}; s.upgrades = [];
  const keep = (s.perks.memory ?? 0) > 0 && !first ? s.research.filter((r) => r === 'autobuild' || r === 'autoupg') : [];
  s.research = keep;
  s.seed = (s.seed * 1103515245 + 12345 + s.prestiges) % 2147483647;
  s.chambers = [];
  s.digProgress = 0;
  addChamber(s, 'queen');
  addChamber(s, 'store');
  addChamber(s, 'nursery');
  s.stats.runTime = 0;
  s.frenzyUntil = 0; s.prey = null; s.eventTimer = 90;
  invalidate(s);
}

export function addChamber(s, type) {
  s.chambers.push(placeChamber(s.chambers, type, s.seed));
  s._layoutVersion = (s._layoutVersion ?? 0) + 1;
}

// ---- 計算のキャッシュ(買い物や部屋が変わったら作り直す) ----
function invalidate(s) { s._rates = null; }
const has = (list, id) => list.includes(id);
export const hasUpg = (s, id) => has(s.upgrades, id);
export const hasRes = (s, id) => has(s.research, id);
export const perk = (s, id) => s.perks[id] ?? 0;
export const bcount = (s, id) => s.buildings[id] ?? 0;

export function geneMulOf(s) {
  return 1 + s.genesEarned * (0.01 + 0.005 * perk(s, 'gene'));
}

export function computeRates(s, override) {
  const sp = SPECIES[s.species]?.bonus ?? {};
  const counts = BUILDINGS.map((b) => (override && override[b.id] != null ? override[b.id] : bcount(s, b.id)));
  const bmul = BUILDINGS.map(() => 1);
  const syn = BUILDINGS.map(() => 0);
  let forageMul = 1, layMul = 1, globalMul = 1;
  for (const id of s.upgrades) {
    const u = UPG_BY_ID[id];
    if (!u) continue;
    const e = u.eff;
    if (e.type === 'bmul') bmul[e.b] *= e.mul;
    else if (e.type === 'forage') forageMul *= e.mul;
    else if (e.type === 'lay') layMul *= e.mul;
    else if (e.type === 'global') globalMul *= e.mul;
    else if (e.type === 'syn') syn[e.a] += e.per * counts[e.b];
  }
  const achMul = 1 + 0.01 * s.achievements.length;
  const frenzy = s.clock < s.frenzyUntil ? s.frenzyMul : 1;
  const global = globalMul * achMul * geneMulOf(s) * (1 + (sp.global ?? 0));
  let crew = 0, capB = 0;
  const bprod = BUILDINGS.map((b, i) => {
    crew += b.crew * counts[i];
    capB += (b.cap ?? 0) * counts[i];
    return b.prod * counts[i] * bmul[i] * (1 + syn[i]) * (1 + (sp['b_' + b.id] ?? 0));
  });
  const ants = s.ants;
  const eff = crew <= 0 || ants >= crew ? 1 : Math.sqrt(ants / crew);
  const freeAnts = Math.max(0, ants - crew);
  const forage = freeAnts * 0.05 * forageMul * (1 + (sp.forage ?? 0));
  const bsum = bprod.reduce((a, b) => a + b, 0) * eff;
  const base = (bsum + forage) * global;
  const total = base * frenzy;

  const capMul = (hasRes(s, 'cap1') ? 2 : 1) * (hasRes(s, 'cap2') ? 2 : 1) * (hasRes(s, 'cap3') ? 2 : 1)
    * (hasRes(s, 'cap4') ? 2 : 1) * (hasRes(s, 'cap5') ? 2 : 1) * 1.4 ** perk(s, 'cap') * (1 + (sp.cap ?? 0));
  let chamberCap = 8, nurseries = 0;
  for (const c of s.chambers) {
    chamberCap += c.t === 'living' ? 14 : c.t === 'nursery' ? 6 : c.t === 'queen' ? 10 : c.t === 'palace' ? 40 : 4;
    if (c.t === 'nursery') nurseries++;
  }
  const capacity = chamberCap * capMul + capB * capMul;
  const queens = 1 + (hasRes(s, 'queen2') ? 1 : 0) + (hasRes(s, 'queen3') ? 2 : 0) + (hasRes(s, 'queen4') ? 4 : 0)
    + Math.floor(counts[10] / 5);
  const layRate = 0.03 * queens * layMul * (1 + 0.35 * nurseries) * 1.5 ** perk(s, 'queen') * (1 + (sp.lay ?? 0))
    * (1 + Math.sqrt(ants) / 60);
  const devTime = 16 * (hasRes(s, 'brood1') ? 0.6 : 1) * (hasRes(s, 'brood2') ? 0.6 : 1);
  const eggCost = 1.5 + ants * 0.004;
  const digMul = (hasRes(s, 'dig1') ? 2 : 1) * (hasRes(s, 'dig2') ? 2 : 1) * (hasRes(s, 'dig3') ? 3 : 1)
    * 1.6 ** perk(s, 'dig') * (1 + (sp.dig ?? 0));
  const digRate = (0.5 + ants * 0.008) * digMul;
  const nextDig = 30 * 1.13 ** s.chambers.length;
  return {
    total, base, bprod: bprod.map((p) => p * eff * global * frenzy), forage: forage * global * frenzy,
    crew, eff, freeAnts, global, frenzy, capacity, queens, layRate, devTime, eggCost, digRate, nextDig,
    counts, bmul, syn,
  };
}

export function rates(s) {
  if (!s._rates || s._ratesClock !== Math.floor(s.clock * 4)) {
    s._rates = computeRates(s);
    s._ratesClock = Math.floor(s.clock * 4);
  }
  return s._rates;
}

// ---- 値段 ----
export function buildingCost(s, i, n = bcount(s, BUILDINGS[i].id)) {
  return BUILDINGS[i].cost * 1.15 ** n * (1 - 0.03 * perk(s, 'cheap'));
}
export function perkCost(p, level) { return Math.ceil(p.base * p.growth ** level); }

// 転生で得られる遺伝子
export function genesFor(allTimeFood) { return Math.floor(Math.cbrt(allTimeFood / 1e9)); }
export function pendingGenes(s) { return Math.max(0, genesFor(s.allTimeFood) - s.genesEarned); }
export function foodForNextGene(s) {
  const g = genesFor(s.allTimeFood) + 1;
  return g ** 3 * 1e9 - s.allTimeFood;
}

// ---- 条件 ----
function reqMet(s, req) {
  if (!req) return true;
  if (req.building && bcount(s, req.building) < req.count) return false;
  if (req.building2 && bcount(s, req.building2) < req.count2) return false;
  if (req.ants && s.ants < req.ants) return false;
  if (req.totalFood && s.totalFood < req.totalFood) return false;
  return true;
}
export const UPG_BY_ID = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));
export function availableUpgrades(s) {
  return UPGRADES.filter((u) => !hasUpg(s, u.id) && reqMet(s, u.req)).sort((a, b) => a.cost - b.cost);
}
export function availableResearch(s) {
  return RESEARCH.filter((r) => !hasRes(s, r.id) && reqMet(s, r.req));
}
// 一つ先まで見せる(まだ条件を満たしていない次の研究)
export function nextLockedResearch(s) {
  return RESEARCH.find((r) => !hasRes(s, r.id) && !reqMet(s, r.req));
}
export function buildingVisible(s, i) {
  if (i === 0) return true;
  return bcount(s, BUILDINGS[i - 1].id) > 0 || s.totalFood >= BUILDINGS[i].cost * 0.4 || bcount(s, BUILDINGS[i].id) > 0;
}

// ---- 買う ----
export function buyBuilding(s, i) {
  const c = buildingCost(s, i);
  if (s.food < c) return false;
  s.food -= c;
  s.buildings[BUILDINGS[i].id] = bcount(s, BUILDINGS[i].id) + 1;
  s.stats.built++;
  invalidate(s);
  return true;
}
export function buyUpgrade(s, id) {
  const u = UPG_BY_ID[id];
  if (!u || hasUpg(s, id) || s.food < u.cost || !reqMet(s, u.req)) return false;
  s.food -= u.cost;
  s.upgrades.push(id);
  invalidate(s);
  return true;
}
export function buyResearch(s, id) {
  const r = RESEARCH.find((x) => x.id === id);
  if (!r || hasRes(s, id) || s.food < r.cost || !reqMet(s, r.req)) return false;
  s.food -= r.cost;
  s.research.push(id);
  invalidate(s);
  return true;
}
export function buyPerk(s, id) {
  const p = PERKS.find((x) => x.id === id);
  const l = perk(s, id);
  if (!p || l >= p.max) return false;
  const c = perkCost(p, l);
  if (s.genes < c) return false;
  s.genes -= c;
  s.perks[id] = l + 1;
  invalidate(s);
  return true;
}
export function prestige(s) {
  const g = pendingGenes(s);
  if (g < 1) return false;
  s.genes += g;
  s.genesEarned += g;
  s.prestiges++;
  resetRun(s, false);
  return true;
}
export function speciesUnlocked(s) { return Math.min(SPECIES.length, 1 + s.prestiges); }
export function setSpecies(s, i) {
  if (i < 0 || i >= speciesUnlocked(s)) return false;
  s.species = i;
  invalidate(s);
  return true;
}

// ---- 自動 ----
// 一番「値段あたりの増え方」が大きい施設を買う
export function bestBuilding(s) {
  const r0 = computeRates(s).base;
  let best = -1, bestV = 0;
  BUILDINGS.forEach((b, i) => {
    if (!buildingVisible(s, i)) return;
    const ov = { [b.id]: bcount(s, b.id) + 1 };
    const d = computeRates(s, ov).base - r0;
    const v = d / buildingCost(s, i);
    if (d > 0 && v > bestV) { bestV = v; best = i; }
  });
  return best;
}
function autoBuy(s) {
  let bought = 0;
  if (hasRes(s, 'autoupg') && s.settings.autoUpg) {
    for (const u of availableUpgrades(s)) {
      if (u.cost > s.food) break;
      buyUpgrade(s, u.id); bought++;
    }
  }
  if (hasRes(s, 'autobuild') && s.settings.autoBuild) {
    for (let k = 0; k < 40; k++) {
      const i = bestBuilding(s);
      if (i < 0) break;
      // 次に買えそうな研究のための貯金は邪魔しない程度に
      if (!buyBuilding(s, i)) break;
      bought++;
    }
  }
  return bought;
}

// ---- 部屋の種類を選ぶ ----
export function grainTarget(food) {
  return Math.floor(22 * Math.log10(1 + food) ** 1.45);
}
function chooseType(s) {
  const n = {};
  for (const c of s.chambers) n[c.t] = (n[c.t] ?? 0) + 1;
  const g = (t) => n[t] ?? 0;
  if (g('store') * STORE_SLOTS < grainTarget(s.food) * 1.15) return 'store';
  if (bcount(s, 'palace') > g('palace') * 15 && g('palace') < 4) return 'palace';
  if (bcount(s, 'beetle') > g('beetle') * 15 && g('beetle') < 6) return 'beetle';
  if (bcount(s, 'honey') > g('honey') * 12 && g('honey') < 8) return 'honey';
  if (bcount(s, 'fungus') > g('fungus') * 12 && g('fungus') < 10) return 'fungus';
  if (g('nursery') < 1 + s.chambers.length / 7) return 'nursery';
  return 'living';
}

// ---- 1歩すすめる ----
// opts.offline: 留守中の計算(大物の獲物は出ない)
export function step(s, dt, opts = {}) {
  const ev = opts.events;
  s.clock += dt;
  s.stats.playTime += opts.offline ? 0 : dt;
  s.stats.runTime += dt;
  const r = computeRates(s);
  s._rates = r; s._ratesClock = Math.floor(s.clock * 4);
  const mul = opts.mul ?? 1;
  const gain = r.total * dt * mul;
  s.food += gain; s.totalFood += gain; s.allTimeFood += gain;

  // 女王の産卵と育児
  // 定員いっぱいでも卵は少し産む(育ちきるのは空きができてから)
  const room = Math.max(6, Math.min(r.capacity * 0.05, r.capacity - s.ants + r.capacity * 0.02)) - s.brood;
  if (room > 0) {
    let eggs = Math.min(r.layRate * dt * mul, room, s.food / r.eggCost);
    if (eggs > 0) {
      s.food -= eggs * r.eggCost;
      s.brood += eggs;
    }
  }
  const hatched = Math.min(s.brood * (1 - Math.exp(-dt / r.devTime)), Math.max(0, r.capacity - s.ants));
  s.brood -= hatched;
  s.ants += hatched;
  s.stats.born += hatched;

  // 巣の拡張
  if (s.chambers.length < MAX_CHAMBERS) {
    s.digProgress += r.digRate * dt * mul;
    let guard = 0;
    while (s.digProgress >= computeNextDig(s) && s.chambers.length < MAX_CHAMBERS && guard++ < 20) {
      s.digProgress -= computeNextDig(s);
      const t = chooseType(s);
      addChamber(s, t);
      invalidate(s);
      ev?.push({ type: 'chamber', t });
    }
  } else {
    s.digProgress = 0;
  }

  // 大物の獲物(オンラインのときだけ)
  if (!opts.offline) {
    if (s.prey) {
      s.prey.t += dt;
      if (s.prey.t >= s.prey.dur) {
        const fr = 1 + 0.2 * perk(s, 'frenzy');
        const bonus = Math.max(r.base * 60, 30);
        s.food += bonus; s.totalFood += bonus; s.allTimeFood += bonus;
        s.frenzyUntil = s.clock + 30 * fr;
        s.frenzyMul = 3;
        s.stats.prey++;
        ev?.push({ type: 'prey', bonus, name: s.prey.name });
        s.prey = null;
        invalidate(s);
      }
    } else {
      s.eventTimer -= dt * (1 + 0.2 * perk(s, 'frenzy'));
      if (s.eventTimer <= 0) {
        const kinds = ['バッタ', 'イモムシ', 'セミ', 'カブトムシの幼虫', 'トンボ', 'ミミズ'];
        const side = Math.random() < 0.5 ? -1 : 1;
        s.prey = { t: 0, dur: 16, name: kinds[Math.floor(Math.random() * kinds.length)], side, x: side * (260 + Math.random() * 200) };
        s.eventTimer = 150 + Math.random() * 180;
        ev?.push({ type: 'preyStart', name: s.prey.name });
      }
    }
  }

  // 自動購入
  s._autoT = (s._autoT ?? 0) + dt;
  if (s._autoT >= 0.5) {
    s._autoT = 0;
    if (autoBuy(s) && ev) ev.push({ type: 'auto' });
  }
  // 実績
  s._achT = (s._achT ?? 0) + dt;
  if (s._achT >= 1) {
    s._achT = 0;
    for (const a of ACHIEVEMENTS) {
      if (!s.achievements.includes(a.id) && a.test(s)) {
        s.achievements.push(a.id);
        invalidate(s);
        ev?.push({ type: 'ach', a });
      }
    }
  }
}
function computeNextDig(s) { return 30 * 1.13 ** s.chambers.length; }

// ---- オフライン ----
export function offlineParams(s) {
  const eff = 0.5 + (hasRes(s, 'offline1') ? 0.25 : 0) + (hasRes(s, 'offline2') ? 0.25 : 0) + 0.1 * perk(s, 'offline');
  const capH = 24 + 12 * perk(s, 'offline');
  return { eff: Math.min(eff, 1.5), capSec: capH * 3600 };
}
export function applyOffline(s, seconds) {
  const { eff, capSec } = offlineParams(s);
  const sec = Math.min(seconds, capSec);
  const before = { food: s.totalFood, ants: s.ants, chambers: s.chambers.length, built: s.stats.built };
  const n = Math.min(4000, Math.max(1, Math.ceil(sec / 2)));
  const dt = sec / n;
  const ev = [];
  for (let i = 0; i < n; i++) step(s, dt, { offline: true, mul: eff, events: ev });
  s.stats.longestAway = Math.max(s.stats.longestAway, seconds);
  return {
    seconds, used: sec, eff,
    food: s.totalFood - before.food, ants: s.ants - before.ants,
    chambers: s.chambers.length - before.chambers, built: s.stats.built - before.built,
    achievements: ev.filter((e) => e.type === 'ach').map((e) => e.a),
  };
}

// ---- 保存 ----
export function serialize(s) {
  const o = {};
  for (const k of Object.keys(s)) if (!k.startsWith('_')) o[k] = s[k];
  o.lastSave = Date.now();
  o.prey = null;
  return JSON.stringify(o);
}
export function deserialize(str) {
  const o = JSON.parse(str);
  if (!o || o.v !== 1) throw new Error('セーブデータの形式が違います');
  const s = newState(o.seed);
  Object.assign(s, o);
  s.stats = { ...newState(1).stats, ...(o.stats ?? {}) };
  s.settings = { autoBuild: true, autoUpg: true, ...(o.settings ?? {}) };
  // 時計はセッションごとに 0 から(熱狂の残り時間は持ち越さない)
  s.clock = 0; s.frenzyUntil = 0;
  invalidate(s);
  return s;
}
