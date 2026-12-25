import * as THREE from 'three';
import { enemies } from './enemies';
import { G } from './state';
import { fb, fbPop, glint, decal, debris, shake, R } from '../fx/fx';
import { sfx } from '../core/audio';
import { hazard, shoot, dropHazards, type Src } from './boss';

/**
 * What the small ones can do besides swinging at her: a few at a time step out of the crowd, show red markings on the
 * ground (the same as the bosses') and strike. How many and how often grows with the stage (`setMobs`).
 */
type Tech = 'arrow' | 'fan' | 'rush' | 'toss' | 'burst' | 'pounce' | 'smash';
const TECH: Record<string, Tech> = {
  SkeletonBow: 'arrow', Backstabber: 'arrow', Triton: 'arrow', Scorpion: 'arrow',
  SkelMage: 'fan', GobShaman: 'fan', GreenDemon: 'fan', Demon: 'fan', PotPlant: 'fan', CrabWater: 'fan',
  Boar: 'rush', ArmorBoar: 'rush', Wolf: 'rush', WolfRider: 'rush', Cerberus: 'rush', ZombieSquirrel: 'rush', Beetle: 'rush', Bat: 'rush', EarBat: 'rush', Stalker: 'rush', Rat: 'rush',
  GobBandit: 'toss', GobCook: 'toss', Outlaw: 'toss', MushMerchant: 'toss', CrabFire: 'toss',
  Mushroom: 'burst', SpikeShroom: 'burst', Cactus: 'burst',
  Slime: 'pounce', CrabEarth: 'pounce', SkelSoldier: 'pounce', SkelWarrior: 'pounce',
  Orc: 'smash', SkelCaptain: 'smash',
};
/** wind-up, nearest and farthest distance it is used from */
const T: Record<Tech, { wt: number; min: number; max: number }> = {
  arrow: { wt: 0.8, min: 3, max: 9 }, fan: { wt: 0.9, min: 2.5, max: 8 }, rush: { wt: 0.75, min: 2.2, max: 6 }, toss: { wt: 0.7, min: 2.5, max: 8 },
  burst: { wt: 0.85, min: 0, max: 2.2 }, pounce: { wt: 0.85, min: 2, max: 5.5 }, smash: { wt: 0.8, min: 0, max: 2.8 },
};
interface M { i: number; tech: Tech; t: number; wt: number; act: boolean; dx: number; dz: number; sx: number; sz: number; tx: number; tz: number; src: Src }
const list: M[] = []; let next = 2, most = 0, every = 9, hurt: (d: number, x: number, z: number) => void = () => {};
const _p = new THREE.Vector3(); const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const TINT: Partial<Record<Tech, number>> = { burst: 0x8fe04a, fan: 0xb06cff, toss: 0xff8a2a };

export function initMobs(dmg: typeof hurt) { hurt = dmg; enemies.ctrlMob = step; }
/** `n`: stage number. None in the first two stages, then one at a time, later up to four. */
export function setMobs(n: number) { for (const m of list) enemies.busy[m.i] = 0; list.length = 0; most = n < 3 ? 0 : n < 11 ? 1 : n < 31 ? 2 : n < 81 ? 3 : 4; every = Math.max(1.1, 3 - n * 0.03); next = 2; }

function end(k: number, cancel = false) { const m = list[k]; if (cancel) dropHazards(m.i); enemies.busy[m.i] = 0; enemies.y[m.i] = 0; enemies.atk[m.i] = 0; enemies.atkCd[m.i] = 0.8; list.splice(k, 1); }
/** Picks who goes next. */
export function updateMobs(dt: number) {
  for (let k = list.length - 1; k >= 0; k--) { const i = list[k].i; if (!enemies.alive[i] || enemies.dying[i] > 0 || enemies.stun[i] > 0) end(k, !list[k].act); }
  if ((next -= dt) > 0) return; next = every * R(0.7, 1.3); if (list.length >= most) return;
  const p = G.player.pos; let best = -1, n = 0;
  for (let i = 0; i < enemies.n; i++) {
    if (!enemies.alive[i] || enemies.dying[i] > 0 || enemies.boss[i] || enemies.busy[i] || enemies.atk[i] > 0 || enemies.stun[i] > 0 || enemies.frost[i] > 0.8) continue;
    const t = TECH[enemies.def(i).name]; if (!t) continue; const d = Math.hypot(enemies.x[i] - p.x, enemies.z[i] - p.z);
    if (d >= T[t].min && d <= T[t].max && Math.random() < 1 / ++n) best = i;
  }
  if (best >= 0) start(best);
}
function start(i: number) {
  const tech = TECH[enemies.def(i).name], p = G.player.pos, x = enemies.x[i], z = enemies.z[i], L = Math.hypot(p.x - x, p.z - z) || 1, dx = (p.x - x) / L, dz = (p.z - z) / L, wait = T[tech].wt, D = enemies.dmg[i] * 1.8, r = enemies.rad[i];
  const src: Src = { i, color: TINT[tech] ?? 0xff5a6e }; const m: M = { i, tech, t: 0, wt: wait, act: false, dx, dz, sx: x, sz: z, tx: x, tz: z, src }; list.push(m);
  enemies.busy[i] = 1; enemies.agg[i] = 1; enemies.act[i] = enemies.has(i, 'atk2', 'attack'); enemies.atk[i] = 0.001; enemies.hurt[i] = 0;
  if (tech === 'arrow') hazard(src, { shape: 'line', x, z, r: 9, dx, dz, w: 0.22, wait, dmg: 0 });
  if (tech === 'fan') hazard(src, { shape: 'cone', x, z, r: 3, dx, dz, w: 0.45, wait, dmg: 0 });
  if (tech === 'rush') hazard(src, { shape: 'line', x, z, r: 6.5, dx, dz, w: r + 0.25, wait, dmg: 0 });
  if (tech === 'burst') hazard(src, { shape: 'circle', x, z, r: r + 1.7, wait, dmg: D, hit: () => {
    fbPop('v_ring', _p.set(x, 0.3, z), (r + 1.7) * 2, src.color, { ground: true, fps: 60 }); for (let k = 0; k < 8; k++) { const a = k / 8 * 6.28; glint('dirt_0' + (1 + k % 3), _p.set(x, 0.5, z), R(0.8, 1.3), src.color, 0.55, { normal: true, vel: v3(Math.cos(a) * 3.4, R(1, 2), Math.sin(a) * 3.4), opacity: 0.6 }); } sfx('magic2', { vol: 0.25, gap: 0.1 }); } });
  if (tech === 'pounce') { m.tx = x + dx * L; m.tz = z + dz * L; hazard(src, { shape: 'circle', x: m.tx, z: m.tz, r: r + 0.9, wait, dmg: D, hit: () => thud(m.tx, m.tz, r + 0.9) }); }
  if (tech === 'smash') { const R2 = r + 2.1; hazard(src, { shape: 'cone', x, z, r: R2, dx, dz, w: 0.7, wait, dmg: D * 1.15, hit: () => { fbPop('v_arc', _p.set(x + dx * R2 * 0.45, 0.6, z + dz * R2 * 0.45), R2 * 1.5, 0xff5a6e, { ground: true, rot: -Math.atan2(dx, dz) + Math.PI, fps: 70 }); thud(x + dx * R2 * 0.6, z + dz * R2 * 0.6, 1.1); } }); }
  glint('f_flarefour', _p.set(x, enemies.scale[i] + 0.25, z), 0.9, 0xff4060, 0.35, { grow: 0.5 });
}
function thud(x: number, z: number, r: number) {
  decal(_p.set(x, 0, z), r * 2.4, { ring: true, color: 0xffb0a0, add: true, life: 0.35, alpha: 1.1 }); for (let k = 0; k < 5; k++) { const a = R(0, 6.28); glint('dirt_0' + (1 + k % 3), _p.set(x, 0.2, z), R(0.6, 1), 0xd8c8c0, 0.4, { normal: true, vel: v3(Math.cos(a) * 3, R(1, 3), Math.sin(a) * 3), g: 10, opacity: 0.6 }); }
  shake(0.12); sfx(['rock1', 'rock2'], { vol: 0.25, gap: 0.1 });
}
/** Moves one that is busy with its technique (called for it by enemies.update). */
function step(i: number, dt: number) {
  const k = list.findIndex((m) => m.i === i); if (k < 0) { enemies.busy[i] = 0; return false; } const m = list[k]; m.t += dt;
  const clip = enemies.clipOf(i, enemies.act[i]), hit = Math.min(0.8, Math.max(0.3, clip?.hit ?? 0.5)); let dy = Math.atan2(m.dx, m.dz) - enemies.yaw[i]; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); enemies.yaw[i] += dy * Math.min(1, dt * 12);
  const u = Math.min(1, m.t / m.wt);
  if (!m.act) {
    enemies.atk[i] = Math.max(0.001, hit * (u < 0.8 ? u : 0.8 + 0.2 * ((u - 0.8) / 0.2))); if (u > 0.8) enemies.flash[i] = Math.max(enemies.flash[i], 0.15);
    if (m.tech === 'pounce') { const j = Math.max(0, (u - 0.45) / 0.55); enemies.x[i] = m.sx + (m.tx - m.sx) * j * 0.92; enemies.z[i] = m.sz + (m.tz - m.sz) * j * 0.92; enemies.y[i] = Math.sin(j * Math.PI) * 1.5; }
    if (m.t < m.wt) return true;
    m.act = true; m.t = 0; release(m); return true;
  }
  if (m.tech === 'rush' && m.t < 0.5) {
    enemies.x[i] += m.dx * 12 * dt; enemies.z[i] += m.dz * 12 * dt; enemies.phase[i] += 8 * dt; enemies.atk[i] = 0; const p = G.player.pos;
    if (Math.random() < 0.5) glint('dirt_01', _p.set(enemies.x[i], 0.25, enemies.z[i]), 0.8, 0xe0d0c8, 0.35, { normal: true, opacity: 0.5 });
    if (Math.hypot(p.x - enemies.x[i], p.z - enemies.z[i]) < enemies.rad[i] + 0.4) hurt(enemies.dmg[i] * 1.8, enemies.x[i], enemies.z[i]);
    return true;
  }
  enemies.y[i] = 0; enemies.atk[i] = Math.min(1, Math.max(enemies.atk[i], hit) + dt * 1.6); if (enemies.atk[i] >= 1) end(k); return true;
}
function release(m: M) {
  const { i, dx, dz, src } = m, x = enemies.x[i], z = enemies.z[i], a = Math.atan2(dx, dz), D = enemies.dmg[i] * 1.6;
  if (m.tech === 'arrow') { shoot(src, a, 10, x + dx * 0.4, z + dz * 0.4, { dmg: D, r: 0.24, size: 0.17, life: 1.4 }); sfx(['whoosh1', 'whoosh2'], { vol: 0.25, rate: 1.5, gap: 0.08 }); }
  if (m.tech === 'fan') { for (let k = -1; k <= 1; k++) shoot(src, a + k * 0.32, 4.4, x, z, { dmg: D * 0.8, life: 2.4 }); sfx('magic2', { vol: 0.22, gap: 0.12, rate: 1.2 }); }
  if (m.tech === 'rush') sfx('whoosh1', { vol: 0.25, gap: 0.08, rate: 0.9 });
  if (m.tech === 'toss') { // a bomb in an arc: the spot is marked while it flies
    const p = G.player.pos, tx = p.x + R(-0.5, 0.5), tz = p.z + R(-0.5, 0.5), T0 = 0.95; debris('rock', v3(x, 1.1, z), v3((tx - x) / T0, 7.6, (tz - z) / T0), 0.3, T0 * 1.6, { g: 17.5, bounce: 0, spin: 9, onEnd: () => {} });
    hazard({ i: -1, color: src.color }, { shape: 'circle', x: tx, z: tz, r: 1.4, wait: T0, dmg: D * 1.1, hit: () => { fb('Explosion02HD', v3(tx, 0.7, tz), 2.3, { color: 0xff8a2a, fps: 45 }); decal(_p.set(tx, 0, tz), 2.6, { color: 0x4a3040, grow: 0.05, life: 1.6, hold: 0.8, alpha: 0.45 }); shake(0.18); sfx('boom', { vol: 0.25, gap: 0.08 }); } });
  }
}
