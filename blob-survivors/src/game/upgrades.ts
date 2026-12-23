import type { Meta } from '../core/save';

/**
 * Upgrades bought with gold, one row per ability, shared by every hero. Attack and HP compound and have no cap; four of their
 * levels are worth one level of the old hero levels. The others add a little per level up to a maximum, and their price climbs faster.
 */
export type UpId = 'atk' | 'hp' | 'crit' | 'critd' | 'aspd' | 'move' | 'gold';
export type Ups = Record<UpId, number>;
/** `step`: what one level adds (a fraction); `base`, `grow`: price of the first level and how it climbs. */
export interface UpDef { id: UpId; name: string; color: string; step: number; base: number; grow: number; max: number }
export const UP_GROW = Math.pow(1.08, 0.25);
export const UPS: UpDef[] = [
  { id: 'atk', name: '攻撃力', color: '#ff6b7f', step: 0, base: 20, grow: Math.pow(1.1, 0.25), max: Infinity },
  { id: 'hp', name: 'HP', color: '#3fbf85', step: 0, base: 20, grow: Math.pow(1.1, 0.25), max: Infinity },
  { id: 'crit', name: 'クリティカル率', color: '#f39a2e', step: 0.001, base: 60, grow: 1.065, max: 300 },
  { id: 'critd', name: 'クリティカルダメージ', color: '#d9539b', step: 0.005, base: 60, grow: 1.048, max: 400 },
  { id: 'aspd', name: '攻撃スピード', color: '#8a6cf0', step: 0.002, base: 60, grow: 1.08, max: 250 },
  { id: 'move', name: '移動スピード', color: '#3b9fe6', step: 0.001, base: 60, grow: 1.1, max: 200 },
  { id: 'gold', name: 'ゴールド獲得量', color: '#d9a21b', step: 0.005, base: 80, grow: 1.1, max: 200 },
];
export const UP = Object.fromEntries(UPS.map((u) => [u.id, u])) as Record<UpId, UpDef>;
export const noUps = (): Ups => ({ atk: 0, hp: 0, crit: 0, critd: 0, aspd: 0, move: 0, gold: 0 });
export const upCost = (id: UpId, lv: number) => Math.round(UP[id].base * Math.pow(UP[id].grow, lv));
/** What the capped rows add at their level, as a fraction. */
export const upVal = (m: Meta, id: UpId, plus = 0) => Math.min(UP[id].max, (m.up[id] ?? 0) + plus) * UP[id].step;
/** How many of `want` further levels the gold covers, and their price (the price of one when it covers none). */
export function upPlan(m: Meta, id: UpId, want: number) {
  const lv = m.up[id]; let n = 0, cost = 0;
  while (n < want && n < 2000 && lv + n < UP[id].max) { const c = upCost(id, lv + n); if (cost + c > m.gold) break; cost += c; n++; }
  return n ? { n, cost } : { n: 0, cost: upCost(id, lv) };
}
export function buyUp(m: Meta, id: UpId, want: number) { const p = upPlan(m, id, want); if (!p.n) return 0; m.gold -= p.cost; m.up[id] += p.n; return p.n; }
