import * as THREE from 'three';
import type { Player } from './player';
import { enemies } from './enemies';
import { meta } from '../core/save';
import { type WeaponId, type PassiveId, PASSIVE_MAX } from './data';
import { sfx } from '../core/audio';
import { dmgNum, fb, glint, R, hitstop, shake } from '../fx/fx';
import { side, splat } from './paint';

export interface Stats { might: number; area: number; cd: number; speed: number; xp: number; regen: number; magnet: number; maxHp: number; luck: number; coin: number; armor: number; move: number; revive: number }
export interface WeaponSlot { id: WeaponId; lv: number; evo: boolean; inst: any; dmgDone: number }

export const G = {
  state: 'title' as 'title' | 'play' | 'levelup' | 'pause' | 'chest' | 'dead' | 'win' | 'intro',
  t: 0, real: 0, hp: 100, level: 1, xp: 0, xpNext: 12, kills: 0, coins: 0, pendingLevels: 0,
  weapons: [] as WeaponSlot[], passives: [] as { id: PassiveId; lv: number }[],
  stats: null as unknown as Stats, player: null as unknown as Player,
  aim: new THREE.Vector3(0, 0, 1), aimPoint: new THREE.Vector3(), aimTarget: -1,
  revives: 0, bossAlive: 0, finalBoss: -1, rerolls: 2, skips: 1, regenAcc: 0, dmgTaken: 0, evolved: 0,
  timeScale: 1,
  paintGauge: 0, paintCov: 0, paintSide: 0, paintMove: 1, paintCd: 1, bursts: 0,
};

export function computeStats(): Stats {
  const r = (k: string) => meta.ranks[k] ?? 0; const p = (id: PassiveId) => G.passives.find((x) => x.id === id)?.lv ?? 0;
  return {
    might: (1 + r('might') * 0.05) * (1 + p('ring') * 0.1),
    area: (1 + r('area') * 0.04) * (1 + p('necklace') * 0.1),
    cd: (1 - r('cd') * 0.03) * (1 - p('tome') * 0.08),
    speed: 1 + p('glove') * 0.1,
    xp: (1 + r('growth') * 0.05) * (1 + p('crown') * 0.1),
    regen: r('regen') * 0.1 + p('chalice') * 0.25,
    magnet: 1.7 * (1 + r('magnet') * 0.12) * (1 + p('pouch') * 0.3),
    maxHp: 100 + r('hp') * 10 + p('heartp') * 20,
    luck: r('luck') * 0.05 + p('key') * 0.1,
    coin: (1 + r('greed') * 0.1) * (1 + p('coin') * 0.2),
    armor: r('armor') + p('shield'),
    move: 1 + r('speed') * 0.04,
    revive: r('revive'),
  };
}
export function refreshStats() {
  const prevMax = G.stats?.maxHp ?? 100; G.stats = computeStats();
  if (G.stats.maxHp > prevMax) G.hp += G.stats.maxHp - prevMax;
  G.hp = Math.min(G.hp, G.stats.maxHp);
  G.player.maxSpeed = 3.2 * G.stats.move;
}
export const passiveLv = (id: PassiveId) => G.passives.find((x) => x.id === id)?.lv ?? 0;
export const passiveMax = (id: PassiveId) => passiveLv(id) >= PASSIVE_MAX;

// ---------------------------------------------------------------- hits
const _p = new THREE.Vector3();
let hitSfxT = 0;
export interface HitOpt { kb?: number; frost?: number; fx?: number | null; stop?: number; shake?: number; slow?: number; noNum?: boolean; sound?: boolean; burn?: number; stun?: number }
/** Damage an enemy with player stats applied (might, crit). Returns true when it died. */
export function hitEnemy(i: number, base: number, fromX: number, fromZ: number, o: HitOpt = {}, slot?: WeaponSlot) {
  if (!enemies.alive[i] || enemies.dying[i] > 0) return false;
  const crit = Math.random() < 0.05 + G.stats.luck * 0.5;
  const x = enemies.x[i], z = enemies.z[i];
  const onPaint = side(x, z) === 1; // standing in our paint makes them squishy
  const dmg = base * G.stats.might * (crit ? 2 : 1) * (onPaint ? 1.25 : 1) * (0.92 + Math.random() * 0.16);
  if (Math.random() < 0.06) splat(x, z, R(0.3, 0.5), 0);
  const died = enemies.damage(i, dmg, x - fromX, z - fromZ, o.kb ?? 4);
  if (slot) slot.dmgDone += dmg;
  if (o.frost) enemies.frost[i] = Math.max(enemies.frost[i], o.frost);
  if (o.slow) enemies.slow[i] = Math.max(enemies.slow[i], o.slow);
  if (o.burn) enemies.burn[i] = Math.max(enemies.burn[i], o.burn);
  if (o.stun) enemies.stun[i] = Math.max(enemies.stun[i], o.stun);
  const h = enemies.scale[i];
  if (!o.noNum) dmgNum(_p.set(x, h * 0.9 + 0.3, z), dmg, crit);
  if (o.fx !== null && Math.random() < (enemies.count > 150 ? 0.35 : 0.8)) fb('impact08', _p.set(x, h * 0.5, z), 0.9 + h * 0.3, { add: true, color: o.fx ?? 0xffe0ee, fps: 70, frames: 40 });
  if (crit) glint('f_flarefour', _p.set(x, h * 0.6, z), 1.0, 0xffe28a, 0.22, { grow: 0.6 });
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
