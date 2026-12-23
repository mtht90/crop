/**
 * Endless expedition: floor after floor without going home. Strength rises by half a stage per floor, a boss waits on
 * every fifth one and the scenery changes every ten. HP carries over, so it always ends in defeat (or in going home);
 * what she brings back depends only on the floors cleared.
 */
import type { Meta } from '../core/save';
import { bossTier, difficulty, goldScale, mobScale, recPower, stage, type StageDef } from './meta';
import { BOSS_KIT, ENEMIES } from './data';
import { HALLS } from '../world/dungeon';
import { modsOf, rollItem, type Drop } from './items';

export const EXP_OPEN = 5; // stage that opens it (1-5)
export interface FloorDef extends StageDef { floor: number; /** which of the five halls */ hall: number; bossFloor: boolean }
/** Strength of a floor on the stage scale, as a stage index. */
const depth = (f: number) => (f - 1) / 2;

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
export const startFloor = (m: Meta) => Math.floor(Math.max(0, (m.cleared - 12) * 2, m.expBest - 30) / 10) * 10 + 1;

export interface Haul { from: number; at: number; gold: number; stones: number; lv: number; record: number; items: Drop[] }
/** What floors `from`..`at` are worth; `best` is the record before this trip. */
export function haul(m: Meta, from: number, at: number, best: number): Haul {
  const r: Haul = { from, at, gold: 0, stones: 0, lv: 0, record: Math.max(0, at - Math.max(best, from - 1)), items: [] };
  for (let f = from; f <= at; f++) { r.gold += 120 * goldScale(depth(f)); r.stones += 3 + Math.min(5, Math.floor(f / 40)); if (f % 5 === 0) r.stones += f % 10 ? 10 : 20; if (f % 10 === 0) r.lv++; }
  r.gold = Math.round(r.gold * (1 + modsOf(m).gold)); r.stones += r.record * 5; return r;
}
/** Bank the trip noted in the save (also one that was cut short by closing the page). */
export function settle(m: Meta): Haul | null {
  const e = m.exp; if (!e) return null; m.exp = null; const r = haul(m, e.from, e.at, m.expBest);
  if (e.at < e.from) return r;
  for (let f = e.from; f <= e.at; f++) if (f % 10 === 0) { // each big boss may leave a piece of equipment, like a chapter boss
    const it = rollItem(m, Math.max(20, Math.ceil(depth(f) / 10) * 10), false, goldScale(depth(f))); if (!it) continue;
    r.items.push(it); if (it.dup) m.gold += it.gold; else m.bag.push(it.id);
  }
  m.gold += r.gold; m.stones += r.stones; m.chars[m.party].lv += r.lv; m.expBest = Math.max(m.expBest, e.at); return r;
}
