/**
 * Endless expedition: floor after floor without going home. Strength rises by half a stage per floor, a boss waits on
 * every fifth one and the scenery changes every ten. HP carries over, so it always ends in defeat (or in going home);
 * what she brings back depends only on the floors cleared.
 * It runs by the clock while the stages go on (also with the page closed): her strength on leaving decides how deep she
 * gets. One can look in at any time; then the floor is really fought, and the clock takes over again afterwards.
 */
import type { Meta, Trip } from '../core/save';
import { bossTier, difficulty, goldScale, likeStage, mobScale, recPower, stage, type StageDef } from './meta';
import { BOSS_KIT, ENEMIES } from './data';
import { HALLS } from '../world/dungeon';
import { dropArm, type GotArm } from './arms';
import { modsOf, rollItem, type Drop } from './items';

export const EXP_OPEN = 5; // stage that opens it (1-5)
export interface FloorDef extends StageDef { floor: number; /** which of the five halls */ hall: number; bossFloor: boolean }
/** Strength of a floor on the stage scale, as a stage index. */
const depth = (f: number) => (f - 1) / 2;
/** Its gold is that of the stage with monsters just as strong. */
const worth = (f: number) => likeStage(depth(f));

export function floorDef(f: number): FloorDef {
  const k = depth(f), area = Math.floor((f - 1) / 10), i = (f - 1) % 10, c = Math.min(99, area % 5 + 5 * Math.floor(area / 10)), late = area % 10 >= 5;
  const like = stage(c * 10 + (late ? 7 : 3)), big = i === 9, boss = stage(c * 10 + (big ? (late ? 10 : 5) : late ? 9 : 3)).boss;
  const hpMul = 1.6 * difficulty(k), dmgMul = 0.84 * difficulty(k, 0.2), ch = Math.floor(k / 10), tier = bossTier(ch);
  return {
    ...like, ...mobScale(like.types, ch, Math.floor(k % 10), hpMul, dmgMul), n: Math.floor(k) + 1, floor: f, hall: area % HALLS.length, theme: { ...like.theme, name: HALLS[area % HALLS.length].name }, bossFloor: i === 4 || big, boss, tier, chapterBoss: false, midBoss: false, hpMul, dmgMul,
    quota: Math.min(22, 12 + Math.floor(f / 10)), cap: Math.min(44, 26 + Math.floor(k * 0.5)), rate: 5, wave: Math.min(12, 7 + Math.floor(k * 0.1)),
    spd: Math.min(1.35, 1 + k * 0.008), haste: Math.min(1.55, 1 + k * 0.015), power: recPower(hpMul, dmgMul, k), elite: Math.min(0.05, 0.012 + k * 0.001),
    bossHp: (big ? 520 : 340) * hpMul / ENEMIES[boss].hp, bossScale: (big ? 1.05 : 0.9) * (1 + Math.min(0.3, ch * 0.02 + tier * 0.04)),
  };
}
/** Every model of the ten floors around f. */
export function areaCast(f: number) {
  const a = Math.floor((f - 1) / 10) * 10 + 1, b = [floorDef(a + 4).boss, floorDef(a + 9).boss];
  return [...new Set([...floorDef(a).types, ...b, ...b.flatMap((x) => BOSS_KIT[x]?.call ?? [])])];
}
/** She walks the easy part on her own: the first floor is a good way below her stage and her record, always the start of an area. */
export const startFloor = (m: Meta, pw: number) => Math.floor(Math.max(0, Math.min(Math.max((m.cleared - 12) * 2, m.expBest - 30), reach(pw) - 10)) / 10) * 10 + 1;
/** The deepest floor she clears with this strength: where fought expeditions ended in tests (1.6 to 2.2 times the recommendation). */
export function reach(pw: number) { let lo = 0, hi = 1; while (floorDef(hi).power <= pw * 1.8 && hi < 4000) { lo = hi; hi *= 2; } while (hi - lo > 1) { const c = (lo + hi) >> 1; if (floorDef(c).power <= pw * 1.8) lo = c; else hi = c; } return lo; }
/** Time one floor takes by the clock, in ms. */
export const floorTime = (f: number) => (f % 5 ? 30 : 60) * 1000;
export function depart(m: Meta, pw: number, now = Date.now()): Trip { const from = startFloor(m, pw); return m.exp = { from, at: from - 1, t0: now, t: now, end: Math.max(from, reach(pw)), char: m.party, hp: 1 }; }
export const tripDone = (e: Trip) => e.at >= e.end;
/** Let the clock run; true when a floor was cleared. */
export function advance(e: Trip, now = Date.now()) {
  const was = e.at; if (now < e.t) e.t = now; // the device clock was set back
  while (!tripDone(e) && now - e.t >= floorTime(e.at + 1)) e.t += floorTime(++e.at);
  return e.at > was;
}
/** How long she has been away; stands still once she is back. */
export const tripTime = (e: Trip, now = Date.now()) => Math.max(0, (tripDone(e) ? e.t : now) - e.t0);
/** HP left when somebody looks in: it wears off on the way down. */
export const tripHp = (e: Trip) => Math.max(0.25, Math.min(e.hp, 1 - 0.6 * Math.max(0, e.at + 1 - e.from) / Math.max(1, e.end + 1 - e.from)));

/** `lv`: free levels for both attack and HP. */
export interface Haul { char: string; from: number; at: number; gold: number; stones: number; lv: number; record: number; items: Drop[]; arms: GotArm[] }
/** What floors `from`..`at` are worth; `best` is the record before this trip. */
export function haul(m: Meta, from: number, at: number, best: number): Haul {
  const r: Haul = { char: m.exp?.char ?? m.party, from, at, gold: 0, stones: 0, lv: 0, record: Math.max(0, at - Math.max(best, from - 1)), items: [], arms: [] };
  for (let f = from; f <= at; f++) { r.gold += 120 * goldScale(worth(f)); r.stones += 3 + Math.min(5, Math.floor(f / 40)); if (f % 5 === 0) r.stones += f % 10 ? 10 : 20; if (f % 10 === 0) r.lv += 4; }
  r.gold = Math.round(r.gold * (1 + modsOf(m).gold)); r.stones += r.record * 5; return r;
}
/** Bank the trip noted in the save. */
export function settle(m: Meta): Haul | null {
  const e = m.exp; if (!e) return null; const r = haul(m, e.from, e.at, m.expBest); m.exp = null;
  if (e.at < e.from) return r;
  for (let f = e.from; f <= e.at; f++) if (f % 10 === 0) { // each big boss may leave a piece of equipment, like a chapter boss
    const n = Math.max(20, Math.ceil(depth(f) / 10) * 10), arm = dropArm(m, n, goldScale(worth(f))); if (arm) r.arms.push(arm);
    const it = rollItem(m, n, false, goldScale(worth(f))); if (!it) continue;
    r.items.push(it); if (it.dup) m.gold += it.gold; else m.bag.push(it.id);
  }
  m.gold += r.gold; m.stones += r.stones; m.up.atk += r.lv; m.up.hp += r.lv; m.expBest = Math.max(m.expBest, e.at); return r;
}
