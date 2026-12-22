import * as THREE from 'three';
import { enemies } from './enemies';
import { BOSS_KIT, ENEMIES } from './data';
import { G } from './state';
import { fb, fbPop, glint, flat, decal, flash, shake, juice, R, stopFx } from '../fx/fx';
import { sfx } from '../core/audio';

/** Boss brains: telegraphed slams, charges, bullet rings, summons and (final boss) fire breath. */
type Mode = 'chase' | 'windup' | 'charge' | 'recover';
interface B { haste: number; age: number; rage: number; i: number; name: string; mode: Mode; t: number; next: number; atk: string; dx: number; dz: number; tele: any; final: boolean; phase2: boolean }
const bosses: B[] = [];
interface Bullet { x: number; y: number; z: number; vx: number; vz: number; life: number; dmg: number; core: any; r: number }
const bullets: Bullet[] = [];
let damagePlayer: (d: number, fx: number, fz: number) => void = () => {};
let summon: (k: number, x: number, z: number) => void = () => {};
const _p = new THREE.Vector3(); const RAGE_AT = 45;

let onRage = () => {};
export function initBoss(dmg: typeof damagePlayer, sum: typeof summon, rage: () => void) {
  damagePlayer = dmg; summon = sum; onRage = rage;
  enemies.ctrl = (i, dt) => {
    const b = bosses.find((x) => x.i === i); if (!b) return false; return think(b, dt);
  };
}
export function addBoss(i: number, name: string, final: boolean, haste = 1) { bosses.push({ haste, age: 0, rage: 0, i, name, mode: 'chase', t: 0, next: 3, atk: '', dx: 0, dz: 0, tele: null, final, phase2: false }); }
export function removeBoss(i: number) { const k = bosses.findIndex((b) => b.i === i); if (k >= 0) { stopFx(bosses[k].tele); bosses.splice(k, 1); } }
export function resetBoss() { bosses.length = 0; for (const b of bullets) stopFx(b.core); bullets.length = 0; }
export function bossList() { return bosses; }

const _th = { x: 0, z: 0 };
/** The way out of an attack that is about to land on (px, pz), or null when nothing threatens that spot. */
export function threat(px: number, pz: number): { x: number; z: number } | null {
  const out = (x: number, z: number) => { const L = Math.hypot(x, z) || 1; _th.x = x / L; _th.z = z / L; return _th; };
  for (const b of bosses) {
    const i = b.i, vx = px - enemies.x[i], vz = pz - enemies.z[i], L = Math.hypot(vx, vz);
    if (b.atk === 'slam') { if (b.mode === 'windup' && b.t > 0.55 && L < 3.75 * (enemies.scale[i] / 2.6) + 0.2) return out(vx, vz); continue; }
    if (b.atk !== 'charge' && b.atk !== 'breath') continue;
    if (!(b.mode === 'charge' || (b.mode === 'windup' && b.t > 0.65))) continue;
    const f = vx * b.dx + vz * b.dz, s = vx * -b.dz + vz * b.dx; // distance along / across the line of attack
    if (b.atk === 'charge' ? f > 0 && f < 5 && Math.abs(s) < enemies.rad[i] + 0.7 : L < 8 && f > L * 0.82) return s >= 0 ? out(-b.dz, b.dx) : out(b.dz, -b.dx);
  }
  for (const b of bullets) {
    const vx = px - b.x, vz = pz - b.z, sp = Math.hypot(b.vx, b.vz) || 1, f = (vx * b.vx + vz * b.vz) / sp, s = (vx * -b.vz + vz * b.vx) / sp;
    if (f > 0 && f < 1.5 && Math.abs(s) < 0.65) return s >= 0 ? out(-b.vz, b.vx) : out(b.vz, -b.vx);
  }
  return null;
}

function think(b: B, dt: number) {
  const i = b.i; const px = G.player.pos.x, pz = G.player.pos.z;
  const dx = px - enemies.x[i], dz = pz - enemies.z[i]; const d = Math.hypot(dx, dz) || 1;
  // a fight that drags on makes the boss furious: more damage and speed every 10 s after RAGE_AT, so weak attack cannot win by patience
  b.age += dt; const rage = Math.max(0, Math.floor((b.age - RAGE_AT) / 10) + 1);
  if (rage > b.rage) { b.rage = rage; enemies.dmg[i] *= 1.35; enemies.spd[i] *= 1.12; b.haste *= 1.15; enemies.flash[i] = 1; glint('f_nova', _p.set(enemies.x[i], 1.5, enemies.z[i]), 5, 0xff4040, 0.4, { grow: 0.8 }); if (rage === 1) { onRage(); sfx('roar1', { vol: 0.7 }); } }
  b.t += dt; const hpK = enemies.hp[i] / enemies.maxHp[i];
  if (!b.phase2 && hpK < 0.5) { b.phase2 = true; b.next = 0.5; enemies.flash[i] = 1; sfx(['roar1', 'roar2', 'roar3'], { vol: 0.6 }); shake(0.4); glint('f_nova', _p.set(enemies.x[i], 1.5, enemies.z[i]), 6, 0xff6090, 0.4, { grow: 0.8 }); }
  const sp = enemies.spd[i] * (b.phase2 ? 1.2 : 1) * (1 - Math.min(0.6, enemies.frost[i] * 0.5));
  const face = (tx: number, tz: number, k = 6) => { const ty = Math.atan2(tx, tz); let dy = ty - enemies.yaw[i]; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); enemies.yaw[i] += dy * Math.min(1, dt * k); };
  const hit = ENEMIES[b.name].hit ?? 0.5;
  switch (b.mode) {
    case 'chase': {
      if (d > 1.2) { enemies.x[i] += (dx / d) * sp * dt; enemies.z[i] += (dz / d) * sp * dt; enemies.phase[i] += sp * dt; }
      face(dx, dz);
      b.next -= dt;
      if (b.next <= 0) {
        const pool = BOSS_KIT[b.name]?.atk ?? ['slam', 'charge'];
        b.atk = pool[(Math.random() * pool.length) | 0];
        if (b.atk === 'charge' && d < 2.5) b.atk = 'slam';
        b.mode = 'windup'; b.t = 0; b.dx = dx / d; b.dz = dz / d; enemies.squash[i] = 0;
        const s = enemies.scale[i];
        if (b.atk === 'slam') { b.tele = null; decal(_p.set(enemies.x[i], 0, enemies.z[i]), 7.5 * (s / 2.6), { color: 0xff3060, add: true, grow: 0.9, life: 1.0, hold: 0.9, alpha: 0.55 }); }
        if (b.atk === 'charge') { for (let k = 1; k <= 7; k++) decal(_p.set(enemies.x[i] + b.dx * k * 1.3, 0, enemies.z[i] + b.dz * k * 1.3), 1.8, { color: 0xff3060, add: true, grow: 0.3, life: 0.85, hold: 0.7, alpha: 0.5 }); }
        if (b.atk === 'breath') { for (let k = 1; k <= 5; k++) decal(_p.set(enemies.x[i] + b.dx * k * 1.4, 0, enemies.z[i] + b.dz * k * 1.4), 1 + k * 0.6, { color: 0xff7a20, add: true, grow: 0.4, life: 0.9, hold: 0.7, alpha: 0.45 }); }
        sfx(['roar1', 'roar2', 'roar3'], { vol: 0.45, gap: 0.3, rate: b.final ? 0.8 : 1 });
      }
      return true;
    }
    case 'windup': {
      const wt = b.atk === 'ring' || b.atk === 'summon' ? 0.6 : 0.9;
      face(b.atk === 'charge' || b.atk === 'breath' ? b.dx : dx, b.atk === 'charge' || b.atk === 'breath' ? b.dz : dz, 10);
      enemies.flash[i] = Math.max(enemies.flash[i], 0.25 + 0.25 * Math.sin(b.t * 30));
      if (b.atk !== 'charge') enemies.atk[i] = Math.max(0.001, Math.min(1, b.t / wt) * hit); // the blow of the clip lands with the attack
      if (b.atk === 'slam') enemies.y[i] = Math.sin(Math.min(1, b.t / wt) * Math.PI * 0.5) * 1.2;
      if (b.t >= wt) { b.mode = b.atk === 'charge' || b.atk === 'breath' ? 'charge' : 'recover'; b.t = 0; execute(b); }
      return true;
    }
    case 'charge': {
      if (b.atk === 'charge') {
        const cs = sp * 5.5; enemies.x[i] += b.dx * cs * dt; enemies.z[i] += b.dz * cs * dt; enemies.phase[i] += cs * dt;
        if (Math.hypot(px - enemies.x[i], pz - enemies.z[i]) < enemies.rad[i] + 0.4) damagePlayer(enemies.dmg[i] * 1.2, enemies.x[i], enemies.z[i]);
        if (b.t > 1.2) { b.mode = 'recover'; b.t = 0; }
      } else { // breath
        enemies.atk[i] = hit + 0.04 * Math.sin(b.t * 25);
        const ex = enemies.x[i] + b.dx * 1.2, ez = enemies.z[i] + b.dz * 1.2;
        for (let k = 0; k < 2; k++) { const a = Math.atan2(b.dx, b.dz) + R(-0.35, 0.35); const v = R(6, 9); fb('FireBall01', _p.set(ex, 1.6, ez), R(1.2, 1.8), { add: true, color: 0xffa040, fps: 50, frames: 40, start: R(0, 6), vel: new THREE.Vector3(Math.sin(a) * v, -1.2, Math.cos(a) * v), grow: 1.4, opacity: 0.85 }); }
        flash(_p.set(ex, 1.5, ez), 0xff8a30, 6, 0.1, 9);
        // cone damage
        const vx = px - enemies.x[i], vz = pz - enemies.z[i]; const L = Math.hypot(vx, vz); const dot = (vx * b.dx + vz * b.dz) / (L || 1);
        if (L < 8 && dot > 0.85) damagePlayer(enemies.dmg[i] * 0.5, enemies.x[i], enemies.z[i]);
        if (b.t > 1.6) { b.mode = 'recover'; b.t = 0; }
      }
      return true;
    }
    case 'recover': {
      enemies.y[i] = Math.max(0, enemies.y[i] - dt * 8);
      enemies.atk[i] = b.atk === 'charge' || b.t > 0.6 ? 0 : hit + (1 - hit) * (b.t / 0.6);
      if (b.t > 0.6) { b.mode = 'chase'; b.t = 0; b.next = ((b.phase2 ? 2.2 : 3.2) + Math.random() * 1.5) / b.haste; }
      return true;
    }
  }
}

function execute(b: B) {
  const i = b.i; const x = enemies.x[i], z = enemies.z[i]; const s = enemies.scale[i];
  if (b.atk === 'slam') {
    enemies.y[i] = 0; enemies.squash[i] = 1;
    const r = 3.75 * (s / 2.6);
    decal(_p.set(x, 0, z), r * 2.6, { ring: true, color: 0xffd0e0, add: true, life: 0.55, alpha: 1.5 });
    fbPop('v_ring', _p.set(x, 0.15, z), r * 2.2, 0xff6a9a, { ground: true, fps: 55 });
    decal(_p.set(x, 0, z), r * 1.6, { color: 0x4a3040, grow: 0.06, life: 3, hold: 1.6, alpha: 0.5 });
    for (let k = 0; k < 10; k++) glint('dirt_0' + (1 + (k % 3)), _p.set(x + R(-1, 1), 0.3, z + R(-1, 1)), R(0.8, 1.4), 0xd8c0c8, 0.6, { normal: true, vel: new THREE.Vector3(R(-5, 5), R(3, 6), R(-5, 5)), g: 14, opacity: 0.7 });
    shake(0.55); sfx('stomp', { vol: 0.7 }); sfx(['rock1', 'rock2'], { vol: 0.5 });
    if (Math.hypot(G.player.pos.x - x, G.player.pos.z - z) < r) damagePlayer(enemies.dmg[i] * 1.3, x, z);
    if (b.phase2 || b.final) ring(b, 10, 0.4);
  }
  if (b.atk === 'ring') ring(b, b.final ? 22 : b.phase2 ? 18 : 14, 0);
  if (b.atk === 'summon') {
    for (let k = 0; k < (b.final ? 6 : 8); k++) { const a = (k / 8) * Math.PI * 2; summon(k, x + Math.cos(a) * 2.5, z + Math.sin(a) * 2.5); }
    glint('f_nova', _p.set(x, 1.5, z), 5, 0xc080ff, 0.5, { grow: 0.6 }); sfx('magic4', { vol: 0.5 });
  }
  if (b.atk === 'breath') sfx(['fire2', 'fire3'], { vol: 0.6 });
  if (b.atk === 'charge') sfx('whoosh1', { vol: 0.5, rate: 0.7 });
}
function ring(b: B, n: number, off: number) {
  const i = b.i; const x = enemies.x[i], z = enemies.z[i]; const base = Math.random() * 6.28;
  for (let k = 0; k < n; k++) {
    const a = base + (k / n) * Math.PI * 2 + off; const sp = b.final ? 5.2 : 4.4;
    bullets.push({ x, y: 1.0, z, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, life: 4.5, dmg: enemies.dmg[i] * 0.55, r: 0.32, core: glint('f_pearl', _p.set(x, 1, z), 0.7, b.final ? 0xffa040 : 0xc060ff, 99, { grow: 0, fadeIn: 0.01 }) });
  }
  glint('f_ring', _p.set(x, 1, z), 3, 0xd080ff, 0.35, { grow: 1.5 }); sfx('magic2', { vol: 0.35, gap: 0.2 });
}

export function updateBoss(dt: number) {
  for (let k = bosses.length - 1; k >= 0; k--) if (!enemies.alive[bosses[k].i] || enemies.dying[bosses[k].i] > 0) bosses.splice(k, 1);
  const px = G.player.pos.x, pz = G.player.pos.z;
  for (let k = bullets.length - 1; k >= 0; k--) {
    const b = bullets[k]; b.life -= dt; b.x += b.vx * dt; b.z += b.vz * dt; b.core.x = b.x; b.core.y = b.y + Math.sin(b.life * 10) * 0.05; b.core.z = b.z;
    if (Math.random() < 0.4) glint('f_sparkle', _p.set(b.x, b.y, b.z), 0.3, 0xe0a0ff, 0.3, { grow: -0.5 });
    let end = b.life <= 0;
    if (Math.hypot(px - b.x, pz - b.z) < b.r + 0.3) { damagePlayer(b.dmg, b.x, b.z); end = true; glint('f_ring', _p.set(b.x, b.y, b.z), 1, 0xffa0e0, 0.25, { grow: 1 }); }
    if (end) { stopFx(b.core); bullets.splice(k, 1); }
  }
  juice.sat = 1;
}
