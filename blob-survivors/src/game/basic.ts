import * as THREE from 'three';
import { enemies } from './enemies';
import { G, hitEnemy } from './state';
import { STYLES, type Style } from './meta';
import { COMBO } from './moves';
import { fbPop, flash, decal, shake, R } from '../fx/fx';
import { sfx } from '../core/audio';
import { slashHit, sparks } from './weapons';

/**
 * Normal attacks, fired automatically at the current target as a combo of full-body motions (moves.ts),
 * each hit timed to its swing. One-handed and big weapons do equal damage per second on paper; big ones hit harder and slower.
 */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _p = V();
const pending: { t: number; fn: () => void }[] = [];
/** Damage scaling: hitEnemy multiplies by might (= ATK / 20), so 20 × mul ends up as ATK × mul. */
const dmg = (k = 1) => 20 * k;
let style: Style = 'sword';
const track = (i: number, base: number, o: any) => { const hp0 = enemies.hp[i]; hitEnemy(i, base, G.player.pos.x, G.player.pos.z, o); G.basicDmg += Math.max(0, hp0 - Math.max(0, enemies.hp[i])); };

export function setBasic(s: Style) { if (s !== style) step = 0; style = s; }
export function resetBasic() { pending.length = 0; step = 0; }

let step = 0, lastAt = -9;
/** Swing / cast at enemy `tgt` with the next motion of the combo. Returns the seconds until the next one may start. */
export function basicAttack(tgt: number) {
  const pl = G.player, P = pl.pos; const S = STYLES[style], combo = COMBO[style];
  if (G.real - lastAt > 1.6) step = 0; lastAt = G.real;
  const k = step % combo.length, sp = combo[k].sp * (1 + G.mods.aspd + (G.buf.aspdT > 0 ? G.buf.aspd : 0)), m = { ...combo[k], sp }; step++; const last = k === combo.length - 1;
  const dx = enemies.x[tgt] - P.x, dz = enemies.z[tgt] - P.z, dist = Math.hypot(dx, dz) || 1; const a = Math.atan2(dz, dx);
  pl.play(m.clip, m.sp, m.next / m.sp * 0.9);
  // step in with the swing; it closes the gap but never runs past the target
  const gap = Math.max(0, Math.min(1.6, dist - 0.8 - enemies.rad[tgt]));
  const push = m.lunge * gap * 5; pl.vel.x += dx / dist * push; pl.vel.z += dz / dist * push;
  const at = (t: number, fn: () => void) => pending.push({ t: t / m.sp, fn });
  /** aim again at the hit, where the target is now */
  const aim = () => (enemies.alive[tgt] && enemies.dying[tgt] === 0 ? Math.atan2(enemies.z[tgt] - P.z, enemies.x[tgt] - P.x) : a);
  const r = S.range + (last ? 0.9 : 0.35), big = style === 'heavy'; at(m.hit[0] - 0.1, () => slashFx(aim(), r, k, last, big)); at(m.hit[0], () => slash(aim(), r, m.mul, last, big));
  return m.next / m.sp;
}
/** The drawn slash starts a touch before the hit, so it opens together with the blade. */
function slashFx(a: number, r: number, k: number, last: boolean, big: boolean) {
  const c = G.player.pos; const fx = last ? (big ? 1.1 : 1.35) : 1;
  // big swept arc on the ground + a bright arc at chest height (vinish.dev slash sheets)
  fbPop('v_heavy', _p.set(c.x, 0.55, c.z), r * (big && last ? 1.7 : 2.05), 0x1f8bff, { ground: true, fps: 70, frames: 40, rot: -a + R(-0.2, 0.2), glow: 0xa8dcff });
  fbPop('v_arc', _p.set(c.x + Math.cos(a) * 0.5, 1.0, c.z + Math.sin(a) * 0.5), r * 1.15 * fx, 0x3fa4ff, { fps: 70, frames: 36, rot: k === 1 ? Math.PI - 0.5 : k === 2 ? 1.6 : 0.5 });
  flash(_p.set(c.x + Math.cos(a), 1.2, c.z + Math.sin(a)), 0x8fd0ff, 5 * fx, 0.12, 5);
  sfx(['blade1', 'blade2', 'blade3'], { vol: last ? 0.5 : 0.35, gap: 0.06, rate: (last ? 0.85 : R(1.0, 1.2)) * (big ? 0.78 : 1) });
}
function slash(a: number, r: number, mul: number, last: boolean, big: boolean) {
  const c = G.player.pos; const fx = (last ? 1.35 : 1) * (big ? 1.15 : 1);
  if (last) { decal(_p.set(c.x + Math.cos(a) * 0.8, 0, c.z + Math.sin(a) * 0.8), r * 2, { ring: true, color: 0x6fc0ff, add: true, life: 0.4, alpha: 1.2 }); shake(big ? 0.26 : 0.18); }
  let n = 0;
  enemies.query(c.x, c.z, r, (j) => {
    const dx = enemies.x[j] - c.x, dz = enemies.z[j] - c.z; let d = Math.atan2(dz, dx) - a; d = Math.atan2(Math.sin(d), Math.cos(d));
    if (!last && Math.abs(d) > 1.25) return;
    track(j, dmg(mul), { kb: (last ? 9 : 5) * (big ? 1.25 : 1), fx: 0xb8e0ff, stop: n === 0 ? (last ? 0.06 : 0.03) * (big ? 1.4 : 1) : 0 });
    if (n++ < 6) { const y = enemies.scale[j] * 0.55; slashHit(enemies.x[j], y, enemies.z[j], 0x6fbcff, 1.3 * fx, a + 1.2); sparks(enemies.x[j], y, enemies.z[j], 0xd8f0ff, 4, 5); }
    if (n === 1) fbPop('v_ring', _p.set(enemies.x[j], enemies.scale[j] * 0.55, enemies.z[j]), 1.7 * fx, 0x2f8fff, { fps: 70, frames: 40, glow: 0xa8dcff });
  });
}
export function updateBasic(dt: number) {
  for (let i = pending.length - 1; i >= 0; i--) { pending[i].t -= dt; if (pending[i].t <= 0) { const f = pending[i].fn; pending.splice(i, 1); f(); } }
}
