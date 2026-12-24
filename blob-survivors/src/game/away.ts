/**
 * What happens while the page is closed (or out of sight): the stages go on, one after the other, as long as the hero would win them
 * with the strength she has. At the first one that is too hard she keeps to the last one she can do and only earns gold there.
 * Nothing is upgraded by itself. Counted for twelve hours at most.
 */
import type { Meta } from '../core/save';
import { MAX_STAGE, goldScale, stage } from './meta';
import { dropArm, type GotArm } from './arms';
import { modsOf, rollItem, type Drop } from './items';

/** Shorter absences do not count; longer ones than AWAY_MAX count as that. */
export const AWAY_MIN = 2 * 60e3, AWAY_MAX = 12 * 3600e3;
/** Fought in tests, stages are won from 0.5 (early) to 0.8 (late) of the recommended power on, in about 100 s. */
const WIN = 0.75, STAGE_TIME = 100e3;
/** Share of the gold of a played fight she makes per STAGE_TIME once she is stuck. */
const FARM = 0.25;
export interface Away { ms: number; from: number; to: number; gold: number; stones: number; items: Drop[]; arms: GotArm[] }
/** Gold of one won fight on stage n: the reward and what the monsters drop. */
const purse = (n: number) => stage(n).gold * (n % 5 ? 2.5 : 1.7);

/** Bank the time since `m.seen`; null when it was too short. */
export function comeBack(m: Meta, power: number, now = Date.now()): Away | null {
  const ms = now - m.seen; if (!m.seen || ms < AWAY_MIN) return null;
  const r: Away = { ms, from: m.cleared, to: m.cleared, gold: 0, stones: 0, items: [], arms: [] }, more = 1 + modsOf(m).gold; let t = Math.min(ms, AWAY_MAX);
  while (t >= STAGE_TIME && m.cleared < MAX_STAGE) {
    const n = m.cleared + 1, S = stage(n); if (S.power * WIN > power) break;
    t -= STAGE_TIME; m.cleared = n; m.runs++; m.kills += S.quota; r.gold += purse(n) * more; r.stones += S.stones;
    const it = rollItem(m, n, true, goldScale(n - 1)); if (it) { r.items.push(it); if (it.dup) r.gold += it.gold; else m.bag.push(it.id); }
    const arm = n % 5 ? null : dropArm(m, n, goldScale(n - 1)); if (arm) r.arms.push(arm);
  }
  r.to = m.cleared; r.gold = Math.round(r.gold + purse(Math.max(1, m.cleared)) * more * FARM * t / STAGE_TIME);
  m.gold += r.gold; m.stones += r.stones; return r;
}
