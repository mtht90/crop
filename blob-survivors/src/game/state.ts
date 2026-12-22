import * as THREE from 'three';
import type { Player } from './player';
import { enemies } from './enemies';
import { meta } from '../core/save';
import type { WeaponId } from './data';
import { charStats, gearStats } from './meta';
import { sfx } from '../core/audio';
import { dmgNum, fb, fbPop, glint, R, hitstop, shake } from '../fx/fx';

export interface Stats { might: number; area: number; cd: number; speed: number; luck: number; maxHp: number; armor: number; move: number; atk: number; def: number; cdr: number; crit: number }
export interface WeaponSlot { id: WeaponId; lv: number; evo: boolean; inst: any; dmgDone: number; active: number; burst: number }
export interface SkillState { id: WeaponId; slot: WeaponSlot; cd: number; cdMax: number; dur: number; casts: number }

export const G = {
  state: 'title' as 'title' | 'play' | 'pause' | 'dead' | 'win' | 'intro',
  t: 0, real: 0, hp: 100, kills: 0, reposition: 0, gold: 0, stage: 1, quota: 30, bossOut: false, bossDown: false,
  weapons: [] as WeaponSlot[], skills: [] as SkillState[], basicDmg: 0,
  stats: null as unknown as Stats, player: null as unknown as Player,
  aim: new THREE.Vector3(0, 0, 1), aimPoint: new THREE.Vector3(), aimTarget: -1,
  bossAlive: 0, finalBoss: -1, dmgTaken: 0, timeScale: 1, char: 'mint', drops: [] as any[],
};

/** Battle stats of the sortie character: level, duplicates and gear. Skills scale with ATK (might = ATK / 20). */
export function computeStats(): Stats {
  const id = meta.party; const c = meta.chars[id] ?? { lv: 1, star: 0 };
  const s = charStats(id, c.lv, c.star); const eq = meta.equip[id] ?? {};
  for (const uid of Object.values(eq)) { const g = meta.gear.find((x) => x.uid === uid); if (!g) continue; const gs = gearStats(g); s.hp += gs.hp ?? 0; s.atk += gs.atk ?? 0; s.def += gs.def ?? 0; s.cdr += gs.cdr ?? 0; }
  return { might: s.atk / 20, area: 1, cd: 1 - Math.min(0.4, s.cdr), speed: 1, luck: s.crit, maxHp: s.hp, armor: s.def, move: 1, atk: s.atk, def: s.def, cdr: s.cdr, crit: s.crit };
}
export function refreshStats() {
  G.stats = computeStats(); G.hp = Math.min(G.hp, G.stats.maxHp);
  if (G.player) G.player.maxSpeed = 3.3 * G.stats.move;
}

// ---------------------------------------------------------------- hits
const _p = new THREE.Vector3();
let hitSfxT = 0;
export interface HitOpt { kb?: number; frost?: number; fx?: number | null; stop?: number; shake?: number; slow?: number; noNum?: boolean; sound?: boolean; burn?: number; stun?: number }
/** Damage an enemy with player stats applied (might, crit). Returns true when it died. */
export function hitEnemy(i: number, base: number, fromX: number, fromZ: number, o: HitOpt = {}, slot?: WeaponSlot) {
  if (!enemies.alive[i] || enemies.dying[i] > 0) return false;
  const crit = Math.random() < G.stats.crit;
  const x = enemies.x[i], z = enemies.z[i];
  const dmg = base * G.stats.might * (crit ? 2 : 1) * (0.92 + Math.random() * 0.16);
  const died = enemies.damage(i, dmg, x - fromX, z - fromZ, o.kb ?? 4);
  if (slot) slot.dmgDone += dmg;
  if (o.frost) enemies.frost[i] = Math.max(enemies.frost[i], o.frost);
  if (o.slow) enemies.slow[i] = Math.max(enemies.slow[i], o.slow);
  if (o.burn) enemies.burn[i] = Math.max(enemies.burn[i], o.burn);
  if (o.stun) enemies.stun[i] = Math.max(enemies.stun[i], o.stun);
  const h = enemies.scale[i];
  if (!o.noNum) dmgNum(_p.set(x, h * 0.9 + 0.3, z), dmg, crit);
  if (o.fx !== null && Math.random() < (enemies.count > 150 ? 0.35 : 0.8)) fb('impact08', _p.set(x, h * 0.5, z), 0.7 + h * 0.25, { add: true, color: o.fx ?? 0xffd8b0, opacity: 0.55, fps: 70, frames: 40 });
  if (crit) { glint('f_flarefour', _p.set(x, h * 0.6, z), 1.0, 0xffe28a, 0.22, { grow: 0.6 }); if (enemies.count < 180 || Math.random() < 0.4) fbPop('v_crit', _p.set(x, h * 0.6, z), 1.8 + h * 0.4, 0xff8a1a, { glow: 0xfff0c0 }); }
  if (o.stop) hitstop(o.stop); if (o.shake) shake(o.shake);
  if (o.sound !== false && G.real - hitSfxT > 0.05) { hitSfxT = G.real; sfx(['squish1', 'squish2', 'squish3', 'squish4'], { vol: 0.32, gap: 0.05, max: 3, jitter: 0.15 }); }
  return died;
}
/** Damage every enemy in a circle. */
export function hitArea(x: number, z: number, r: number, base: number, o: HitOpt = {}, slot?: WeaponSlot, gateKey?: string, gateCd = 0) {
  let n = 0;
  enemies.query(x, z, r, (i) => { if (gateKey && !enemies.gate(gateKey, i, gateCd, G.t)) return; hitEnemy(i, base, x, z, o, slot); n++; });
  return n;
}
export function epos(i: number, y = 0.5) { return new THREE.Vector3(enemies.x[i], y, enemies.z[i]); }
export function rndAround(x: number, z: number, r0: number, r1: number) { const a = R(0, 6.283), r = R(r0, r1); return new THREE.Vector3(x + Math.cos(a) * r, 0, z + Math.sin(a) * r); }
