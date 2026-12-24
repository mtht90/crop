import * as THREE from 'three';
import type { Player } from './player';
import { enemies } from './enemies';
import { meta } from '../core/save';
import type { WeaponId } from './data';
import { fullStats } from './meta';
import { modsOf, noMods, type Mods } from './items';
import { sfx } from '../core/audio';
import { beam, dmgNum, fb, fbPop, glint, R, hitstop, shake } from '../fx/fx';

export interface Stats { might: number; area: number; cd: number; speed: number; luck: number; maxHp: number; armor: number; move: number; atk: number; def: number; cdr: number; crit: number }
export interface WeaponSlot { id: WeaponId; lv: number; evo: boolean; inst: any; dmgDone: number; active: number; burst: number; /** damage by its plus */ mul: number }
export interface SkillState { id: WeaponId; slot: WeaponSlot; cd: number; cdMax: number; dur: number; casts: number }

/** The hero's own skill, see sigs.ts. */
export interface SigState { id: string; slot: WeaponSlot; cd: number; cdMax: number; dur: number; casts: number; tier: number }
/** Passing effects of signature skills: strength and seconds left. `guard`: nothing hurts. */
export const noBuf = () => ({ atk: 0, atkT: 0, aspd: 0, aspdT: 0, gold: 0, goldT: 0, guardT: 0 });

export const G = {
  state: 'title' as 'title' | 'play' | 'pause' | 'dead' | 'win' | 'intro',
  t: 0, real: 0, hp: 100, kills: 0, gold: 0, stage: 1, quota: 30, bossOut: false, bossDown: false,
  weapons: [] as WeaponSlot[], skills: [] as SkillState[], sig: null as SigState | null, buf: noBuf(), basicDmg: 0,
  stats: null as unknown as Stats, player: null as unknown as Player,
  aim: new THREE.Vector3(0, 0, 1), aimPoint: new THREE.Vector3(), aimTarget: -1,
  bossAlive: 0, finalBoss: -1, dmgTaken: 0, timeScale: 1, char: 'haruto', mods: noMods() as Mods, dodgeT: 0, dodgeCd: 3, rest: false, // rest: power-saving screen
  barrier: 0, exp: null as { from: number; floor: number } | null, // exp: endless expedition; equipment effects; dodge cooldown left / full; 1 = next hit is absorbed
};

/** Battle stats of the sortie character: level, duplicates and gear. Skills scale with ATK (might = ATK / 20). */
export function computeStats(): Stats {
  const s = fullStats(meta, meta.party);
  return { might: s.atk / 20, area: 1, cd: 1 - Math.min(0.4, s.cdr), speed: 1, luck: s.crit, maxHp: s.hp, armor: s.def, move: 1 + modsOf(meta).move, atk: s.atk, def: s.def, cdr: s.cdr, crit: s.crit };
}
export function refreshStats() {
  G.mods = modsOf(meta); G.stats = computeStats(); G.hp = Math.min(G.hp, G.stats.maxHp);
  if (G.player) G.player.maxSpeed = 3.3 * G.stats.move;
}

// ---------------------------------------------------------------- hits
const _p = new THREE.Vector3();
let hitSfxT = 0;
export interface HitOpt { kb?: number; frost?: number; fx?: number | null; stop?: number; shake?: number; slow?: number; noNum?: boolean; sound?: boolean; burn?: number; stun?: number; /** always a critical hit */ crit?: boolean }
/** Damage an enemy with player stats applied (might, crit). Returns true when it died. */
export function hitEnemy(i: number, base: number, fromX: number, fromZ: number, o: HitOpt = {}, slot?: WeaponSlot) {
  if (!enemies.alive[i] || enemies.dying[i] > 0) return false;
  const m = G.mods, crit = o.crit || Math.random() < G.stats.crit;
  const x = enemies.x[i], z = enemies.z[i];
  const dmg = base * G.stats.might * (crit ? 2 + m.critDmg : 1) * (0.92 + Math.random() * 0.16) * (1 + (slot ? m.skill : m.basic)) * (slot?.mul ?? 1) * (G.buf.atkT > 0 ? 1 + G.buf.atk : 1) * (enemies.weak[i] > 0 ? 2 : 1) * (1 + (enemies.boss[i] ? m.boss : m.mob)) * (m.rage ? 1 + m.rage * (1 - G.hp / G.stats.maxHp) : 1);
  const died = enemies.damage(i, dmg, x - fromX, z - fromZ, o.kb ?? 4);
  if (slot) slot.dmgDone += dmg;
  if (o.frost) enemies.frost[i] = Math.max(enemies.frost[i], o.frost);
  if (o.slow) enemies.slow[i] = Math.max(enemies.slow[i], o.slow);
  if (o.burn) enemies.burn[i] = Math.max(enemies.burn[i], o.burn);
  if (o.stun) enemies.stun[i] = Math.max(enemies.stun[i], o.stun);
  const h = enemies.scale[i];
  if (!proc && !died && (m.stun || m.ice || m.burn)) {
    if (Math.random() < m.stun) { enemies.stun[i] = Math.max(enemies.stun[i], enemies.boss[i] ? 0.15 : 0.9); glint('f_star', _p.set(x, h + 0.2, z), 0.8, 0xffe28a, 0.4, { grow: 0.4 }); }
    if (Math.random() < m.ice) enemies.frost[i] = Math.max(enemies.frost[i], enemies.boss[i] ? 0.5 : 1.6);
    if (Math.random() < m.burn) enemies.burn[i] = Math.max(enemies.burn[i], 2.5);
  }
  if (!proc && enemies.link[i] > 0) quietly(() => { for (let j = 0; j < enemies.n; j++) if (j !== i && enemies.alive[j] && enemies.link[j] > 0 && enemies.dying[j] === 0) { enemies.damage(j, dmg * 0.35, 0, 0, 0); if (Math.random() < 0.5) dmgNum(_p.set(enemies.x[j], enemies.scale[j] * 0.9 + 0.3, enemies.z[j]), dmg * 0.35, false, 0xff7a7a); } });
  if (!proc && m.chain && crit) chain(i, base * 0.7, m.chain, slot);
  if (!proc && died && m.boom && Math.random() < m.boom) boom(x, z, base * 2.2);
  if (!o.noNum) dmgNum(_p.set(x, h * 0.9 + 0.3, z), dmg, crit);
  if (o.fx !== null && Math.random() < (enemies.count > 150 ? 0.35 : 0.8)) fb('impact08', _p.set(x, h * 0.5, z), 0.7 + h * 0.25, { add: true, color: o.fx ?? 0xffd8b0, opacity: 0.55, fps: 70, frames: 40 });
  if (crit) { glint('f_flarefour', _p.set(x, h * 0.6, z), 1.0, 0xffe28a, 0.22, { grow: 0.6 }); if (enemies.count < 180 || Math.random() < 0.4) fbPop('v_crit', _p.set(x, h * 0.6, z), 1.8 + h * 0.4, 0xff8a1a, { glow: 0xfff0c0 }); }
  if (o.stop) hitstop(o.stop); if (o.shake) shake(o.shake);
  if (o.sound !== false && G.real - hitSfxT > 0.05) { hitSfxT = G.real; sfx(['squish1', 'squish2', 'squish3', 'squish4'], { vol: 0.32, gap: 0.05, max: 3, jitter: 0.15 }); }
  return died;
}
// effects of equipment; hits they cause never set off further ones
let proc = false;
const quietly = (f: () => void) => { proc = true; try { f(); } finally { proc = false; } };
function chain(i: number, base: number, n: number, slot?: WeaponSlot) {
  const x = enemies.x[i], z = enemies.z[i], to: number[] = []; enemies.query(x, z, 4.5, (j) => { if (j !== i) to.push(j); return to.length >= n; });
  quietly(() => { for (const j of to) { beam(new THREE.Vector3(x, 0.8, z), new THREE.Vector3(enemies.x[j], enemies.scale[j] * 0.5, enemies.z[j]), ['spark_05'], 0.7, 0x8fd8ff, 0.18); hitEnemy(j, base, x, z, { fx: 0x9fe0ff, kb: 1 }, slot); } });
  if (to.length) sfx('spell1', { vol: 0.2, gap: 0.12, rate: 1.6 });
}
function boom(x: number, z: number, base: number) {
  fb('Explosion02HD', _p.set(x, 0.8, z), 3, { fps: 45, color: 0xff8a30 }); sfx('boom', { vol: 0.3, gap: 0.1, rate: 1.3 });
  quietly(() => { hitArea(x, z, 2.2, base, { fx: null, kb: 6 }); });
}
/** Spiked shield: being hit lashes out at everything close by. */
export function thorns(x: number, z: number) { fbPop('v_ring', _p.set(x, 0.2, z), 5, 0xffc860, { ground: true }); quietly(() => { hitArea(x, z, 2.6, 60, { fx: 0xffc860, kb: 7 }); }); }
/** Damage every enemy in a circle. */
export function hitArea(x: number, z: number, r: number, base: number, o: HitOpt = {}, slot?: WeaponSlot, gateKey?: string, gateCd = 0) {
  let n = 0;
  enemies.query(x, z, r, (i) => { if (gateKey && !enemies.gate(gateKey, i, gateCd, G.t)) return; hitEnemy(i, base, x, z, o, slot); n++; });
  return n;
}
export function epos(i: number, y = 0.5) { return new THREE.Vector3(enemies.x[i], y, enemies.z[i]); }
export function rndAround(x: number, z: number, r0: number, r1: number) { const a = R(0, 6.283), r = R(r0, r1); return new THREE.Vector3(x + Math.cos(a) * r, 0, z + Math.sin(a) * r); }
