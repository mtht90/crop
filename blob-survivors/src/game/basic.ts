import * as THREE from 'three';
import { enemies } from './enemies';
import { G, hitEnemy } from './state';
import { STYLES, type Style } from './meta';
import { COMBO } from './moves';
import { ball, fb, fbPop, glint, flat, flash, decal, shake, R, stopFx } from '../fx/fx';
import { sfx } from '../core/audio';
import { slashHit, sparks, streak } from './weapons';

/**
 * Normal attacks, fired automatically at the current target as a combo of full-body motions (moves.ts),
 * each hit timed to its swing. Four styles with equal damage per second on paper: the sword sweeps a
 * cone up close, magic homes in with a small splash, arrows pierce at long range, knives fly in pairs.
 */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _p = V();
interface Shot { x: number; y: number; z: number; vx: number; vz: number; tgt: number; life: number; pierce: number; hit: Set<number>; kind: Style; mul: number; core: any; halo: any }
const shots: Shot[] = [];
const pending: { t: number; fn: () => void }[] = [];
let color = 0xffffff;
/** Damage scaling: hitEnemy multiplies by might (= ATK / 20), so 20 × mul ends up as ATK × mul. */
const dmg = (k = 1) => (style === 'sword' ? 20 : 23) * k;
let style: Style = 'magic';
const track = (i: number, base: number, o: any) => { const hp0 = enemies.hp[i]; hitEnemy(i, base, G.player.pos.x, G.player.pos.z, o); G.basicDmg += Math.max(0, hp0 - Math.max(0, enemies.hp[i])); };

/** `sat`: the character colour pushed to full saturation, for the normal-blended layer (pale tints vanish on the bright field). */
let sat = 0xffffff, deep = 0xffffff;
export function setBasic(s: Style, col: string) { if (s !== style) step = 0; style = s; const c = new THREE.Color(col); color = c.getHex(); const hsl = { h: 0, s: 0, l: 0 }; c.getHSL(hsl); sat = new THREE.Color().setHSL(hsl.h, 1, 0.5).getHex(); deep = new THREE.Color().setHSL(hsl.h, 1, hsl.h > 0.12 && hsl.h < 0.52 ? 0.33 : 0.46).getHex(); }
export function resetBasic() { for (const s of shots) { stopFx(s.core); stopFx(s.halo); } shots.length = 0; pending.length = 0; step = 0; }

let step = 0, lastAt = -9;
/** Swing / cast at enemy `tgt` with the next motion of the combo. Returns the seconds until the next one may start. */
export function basicAttack(tgt: number) {
  const pl = G.player, P = pl.pos; const S = STYLES[style], combo = COMBO[style];
  if (G.real - lastAt > 1.6) step = 0; lastAt = G.real;
  const k = step % combo.length, sp = combo[k].sp * (1 + G.mods.aspd), m = { ...combo[k], sp }; step++; const last = k === combo.length - 1;
  const dx = enemies.x[tgt] - P.x, dz = enemies.z[tgt] - P.z, dist = Math.hypot(dx, dz) || 1; const a = Math.atan2(dz, dx);
  pl.play(m.clip, m.sp, m.next / m.sp * 0.9);
  // step in (or hop back) with the swing; melee closes the gap but never runs past the target
  const gap = style === 'sword' ? Math.max(0, Math.min(1.6, dist - 0.8 - enemies.rad[tgt])) : 0.35;
  const push = m.lunge < 0 ? (dist < 5 ? m.lunge * 2.6 : 0) : m.lunge * gap * 5; pl.vel.x += dx / dist * push; pl.vel.z += dz / dist * push;
  const hand = () => V(P.x + Math.sin(pl.yaw) * 0.45, 1.1, P.z + Math.cos(pl.yaw) * 0.45);
  const at = (t: number, fn: () => void) => pending.push({ t: t / m.sp, fn });
  /** aim again at release time, so shots go where the target is now */
  const aim = () => (enemies.alive[tgt] && enemies.dying[tgt] === 0 ? Math.atan2(enemies.z[tgt] - P.z, enemies.x[tgt] - P.x) : a);
  if (style === 'sword') { const r = S.range + (last ? 0.9 : 0.35); at(m.hit[0] - 0.1, () => slashFx(aim(), r, k, last)); at(m.hit[0], () => slash(aim(), r, m.mul, last)); }
  else if (style === 'magic') m.hit.forEach((t, i) => at(t, () => { const h = hand(); orb(h, aim() + (m.hit.length > 1 ? (i - 1) * 0.55 : 0), tgt, m.mul); if (i === 0) glint('magic_05', h, last ? 1.5 : 0.9, color, 0.18, { grow: 0.6 }); }));
  else if (style === 'bow') at(m.hit[0], () => {
    const b = aim(); for (let i = last ? -1 : 0; i <= (last ? 1 : 0); i++) arrow(hand(), b + i * 0.16, m.mul, last ? 1.5 : 0.95);
    glint('muzzle_02', hand(), 0.8, 0xfff4d0, 0.12, { grow: 0.5 }); sfx(['knife1', 'knife2'], { vol: 0.28, rate: last ? 0.7 : 0.85, gap: 0.05 });
  });
  else if (last) at(m.hit[0], () => { const b = aim(); for (let i = -2; i <= 2; i++) knife(hand(), b + i * 0.2, m.mul); fbPop('v_arc', _p.set(P.x, 1, P.z), 2.6, sat, { fps: 70, frames: 36 }); });
  else m.hit.forEach((t, i) => at(t, () => knife(hand(), aim() + (i - 0.5) * 0.12, m.mul)));
  // ranged heroes reposition after each finished combo instead of standing on one spot
  if (last && style !== 'sword') { G.reposition = 0.75; return m.next / m.sp + 0.5; }
  return m.next / m.sp;
}
/** The drawn slash starts a touch before the hit, so it opens together with the blade. */
function slashFx(a: number, r: number, k: number, last: boolean) {
  const c = G.player.pos; const fx = last ? 1.35 : 1;
  // big swept arc on the ground + a bright arc at chest height (vinish.dev slash sheets)
  fbPop('v_heavy', _p.set(c.x, 0.55, c.z), r * 2.05, 0x1f8bff, { ground: true, fps: 70, frames: 40, rot: -a + R(-0.2, 0.2), glow: 0xa8dcff });
  fbPop('v_arc', _p.set(c.x + Math.cos(a) * 0.5, 1.0, c.z + Math.sin(a) * 0.5), r * 1.15 * fx, 0x3fa4ff, { fps: 70, frames: 36, rot: k === 1 ? Math.PI - 0.5 : k === 2 ? 1.6 : 0.5 });
  flash(_p.set(c.x + Math.cos(a), 1.2, c.z + Math.sin(a)), 0x8fd0ff, 5 * fx, 0.12, 5);
  sfx(['blade1', 'blade2', 'blade3'], { vol: last ? 0.5 : 0.35, gap: 0.06, rate: last ? 0.85 : R(1.0, 1.2) });
}
function slash(a: number, r: number, mul: number, last: boolean) {
  const c = G.player.pos; const fx = last ? 1.35 : 1;
  if (last) { decal(_p.set(c.x + Math.cos(a) * 0.8, 0, c.z + Math.sin(a) * 0.8), r * 2, { ring: true, color: 0x6fc0ff, add: true, life: 0.4, alpha: 1.2 }); shake(0.18); }
  let n = 0;
  enemies.query(c.x, c.z, r, (j) => {
    const dx = enemies.x[j] - c.x, dz = enemies.z[j] - c.z; let d = Math.atan2(dz, dx) - a; d = Math.atan2(Math.sin(d), Math.cos(d));
    if (!last && Math.abs(d) > 1.25) return;
    track(j, dmg(mul), { kb: last ? 9 : 5, fx: 0xb8e0ff, stop: n === 0 ? (last ? 0.06 : 0.03) : 0 });
    if (n++ < 6) { const y = enemies.scale[j] * 0.55; slashHit(enemies.x[j], y, enemies.z[j], 0x6fbcff, 1.3 * fx, a + 1.2); sparks(enemies.x[j], y, enemies.z[j], 0xd8f0ff, 4, 5); }
    if (n === 1) fbPop('v_ring', _p.set(enemies.x[j], enemies.scale[j] * 0.55, enemies.z[j]), 1.7 * fx, 0x2f8fff, { fps: 70, frames: 40, glow: 0xa8dcff });
  });
}
function orb(h: THREE.Vector3, a: number, tgt: number, mul: number) {
  const sp = 10, vel = V(Math.cos(a), 0, Math.sin(a));
  shots.push({ x: h.x, y: h.y, z: h.z, vx: vel.x * sp, vz: vel.z * sp, tgt, life: 1.6, pierce: 1, hit: new Set(), kind: 'magic', mul,
    core: ball(h, 0.21, deep), halo: glint('light_02', h, 0.95, sat, 99, { grow: 0, fadeIn: 0.001, opacity: 0.3 }) });
  sfx(['spell1', 'spell2'], { vol: 0.22, rate: 1.4, gap: 0.06 });
}
function arrow(h: THREE.Vector3, a: number, mul: number, y: number) {
  const sp = 19, vel = V(Math.cos(a), 0, Math.sin(a)); h.y = y;
  shots.push({ x: h.x, y, z: h.z, vx: vel.x * sp, vz: vel.z * sp, tgt: -1, life: 0.6, pierce: 2, hit: new Set(), kind: 'bow', mul,
    core: fb('v_arrow', h, 1.6, { loop: true, life: 99, color: sat, fps: 30, velAxis: true, vel, fade: 0.001 }), halo: fb('v_arrow', h, 1.55, { soft: true, loop: true, life: 99, color: 0xfff4d8, fps: 30, velAxis: true, vel, bright: 1.7, fade: 0.001 }) });
}
function knife(h: THREE.Vector3, a: number, mul: number) {
  const sp = 15, vel = V(Math.cos(a), 0, Math.sin(a)); h.y = 1;
  shots.push({ x: h.x, y: 1.0, z: h.z, vx: vel.x * sp, vz: vel.z * sp, tgt: -1, life: 0.42, pierce: 1, hit: new Set(), kind: 'throw', mul,
    core: glint('trace_03', h, 0.3, 0xf0f6ff, 99, { velAxis: true, vel, aspect: 3.2, grow: 0, fadeIn: 0.01, bright: 1.4 }), halo: null });
  sfx(['knife1', 'knife2'], { vol: 0.2, rate: 1.4, gap: 0.04 });
}

export function updateBasic(dt: number) {
  for (let i = pending.length - 1; i >= 0; i--) { pending[i].t -= dt; if (pending[i].t <= 0) { const f = pending[i].fn; pending.splice(i, 1); f(); } }
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i]; s.life -= dt;
    if (s.kind === 'magic') {
      if (s.tgt < 0 || !enemies.alive[s.tgt] || enemies.dying[s.tgt] > 0) s.tgt = enemies.nearest(s.x, s.z, 6);
      if (s.tgt >= 0) { const dx = enemies.x[s.tgt] - s.x, dz = enemies.z[s.tgt] - s.z, L = Math.hypot(dx, dz) || 1; s.vx += (dx / L * 11 - s.vx) * Math.min(1, dt * 9); s.vz += (dz / L * 11 - s.vz) * Math.min(1, dt * 9); s.y += (enemies.scale[s.tgt] * 0.5 + 0.1 - s.y) * Math.min(1, dt * 5); }
      streak(s.x - s.vx * 0.02, s.y, s.z - s.vz * 0.02, s.vx, 0, s.vz, 0.34, sat, 0.13, 4);
      if (Math.random() < 0.5) glint('star_07', _p.set(s.x + R(-0.1, 0.1), s.y + R(-0.1, 0.1), s.z + R(-0.1, 0.1)), R(0.08, 0.15), color, R(0.25, 0.4), { grow: -0.5 });
    } else if (Math.random() < 0.7) streak(s.x - s.vx * 0.02, s.y, s.z - s.vz * 0.02, s.vx, 0, s.vz, s.kind === 'bow' ? 0.16 : 0.12, s.kind === 'bow' ? color : 0xdfe8ff, 0.1, 5, 0.8);
    s.x += s.vx * dt; s.z += s.vz * dt;
    for (const g of [s.core, s.halo]) if (g) { g.x = s.x; g.y = s.y; g.z = s.z; }
    let end = s.life <= 0;
    enemies.query(s.x, s.z, s.kind === 'magic' ? 0.25 : 0.2, (j) => {
      if (s.hit.has(j)) return; s.hit.add(j);
      if (s.kind === 'magic') {
        let n = 0;
        enemies.query(s.x, s.z, 0.9, (k) => { track(k, dmg(s.mul * (n === 0 ? 1 : 0.5)), { kb: 2.5, fx: color }); n++; });
        fb('impact08', _p.set(s.x, s.y, s.z), 1.1, { add: true, color, opacity: 0.6, fps: 60, frames: 40 });
        fbPop('v_magic', _p.set(s.x, s.y, s.z), 2.0, sat);
        fbPop('v_energy', _p.set(s.x, s.y, s.z), 1.6, sat, { frames: 36, opacity: 0.8 });
        flat(_p.set(s.x, 0.06, s.z), 'circle_05', 1.6, color, 0.3, { grow: 0.6, alpha: 0.5 });
        sparks(s.x, s.y, s.z, 0xffffff, 4, 4);
      } else {
        track(j, dmg(s.mul), { kb: s.kind === 'bow' ? 3 : 2, fx: 0xfff0d8 });
        slashHit(s.x, s.y - 0.1, s.z, s.kind === 'bow' ? color : 0xbfd8ff, 0.9, Math.atan2(s.vz, s.vx)); sparks(s.x, s.y, s.z, 0xfff0d0, 3, 4);
        if (s.kind === 'bow') fbPop('v_ring', _p.set(s.x, s.y, s.z), 1.4, sat, { fps: 70, frames: 36 });
      }
      if (--s.pierce <= 0) { end = true; return true; }
    });
    if (end) { stopFx(s.core); stopFx(s.halo); shots.splice(i, 1); }
  }
}
