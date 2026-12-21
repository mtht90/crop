import * as THREE from 'three';
import { enemies } from './enemies';
import { G, hitEnemy } from './state';
import { STYLES, type Style } from './meta';
import { fb, glint, flat, R, stopFx } from '../fx/fx';
import { sfx } from '../core/audio';
import { slashHit, sparks, streak } from './weapons';

/**
 * Normal attacks, fired automatically at the current target. Four styles with equal damage per
 * second on paper: the sword sweeps a cone up close, magic homes in with a small splash, arrows
 * pierce at long range, knives fly in quick pairs.
 */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _p = V();
interface Shot { x: number; y: number; z: number; vx: number; vz: number; tgt: number; life: number; pierce: number; hit: Set<number>; kind: Style; core: any; halo: any }
const shots: Shot[] = [];
const pending: { t: number; fn: () => void }[] = [];
let color = 0xffffff;
/** Damage scaling: hitEnemy multiplies by might (= ATK / 20), so 20 × mul ends up as ATK × mul. */
const dmg = (k = 1) => 20 * STYLES[style].mul * k;
let style: Style = 'magic';
const track = (i: number, base: number, o: any) => { const hp0 = enemies.hp[i]; hitEnemy(i, base, G.player.pos.x, G.player.pos.z, o); G.basicDmg += Math.max(0, hp0 - Math.max(0, enemies.hp[i])); };

export function setBasic(s: Style, col: string) { style = s; color = new THREE.Color(col).getHex(); }
export function resetBasic() { for (const s of shots) { stopFx(s.core); stopFx(s.halo); } shots.length = 0; pending.length = 0; }

/** Swing / cast at enemy `tgt`. */
export function basicAttack(tgt: number) {
  const P = G.player.pos; const S = STYLES[style];
  G.player.attack(S.anim, style === 'throw' ? 1.9 : 1.25);
  const ax = enemies.x[tgt] - P.x, az = enemies.z[tgt] - P.z; const a = Math.atan2(az, ax);
  const hand = () => V(P.x + Math.sin(G.player.yaw) * 0.3, 1.1, P.z + Math.cos(G.player.yaw) * 0.3);
  if (style === 'sword') {
    pending.push({ t: 0.16, fn: () => {
      const c = G.player.pos; const r = S.range + 0.35;
      fb('slashC', _p.set(c.x + Math.cos(a) * 0.9, 0.8, c.z + Math.sin(a) * 0.9), 2.6, { add: true, ground: true, color: 0xffa040, fps: 32, frames: 6, rot: -a + Math.PI * 0.5, bright: 1.0, opacity: 0.85 });
      fb('slashC', _p.set(c.x + Math.cos(a) * 1.0, 1.0, c.z + Math.sin(a) * 1.0), 1.7, { add: true, color: 0xffe4b8, fps: 40, start: 24, frames: 30, rot: R(-0.4, 0.4) + 0.6, bright: 1.1 });
      sfx(['blade1', 'blade2', 'blade3'], { vol: 0.35, gap: 0.06, rate: R(1.0, 1.2) });
      let n = 0;
      enemies.query(c.x, c.z, r, (j) => {
        const dx = enemies.x[j] - c.x, dz = enemies.z[j] - c.z; let d = Math.atan2(dz, dx) - a; d = Math.atan2(Math.sin(d), Math.cos(d));
        if (Math.abs(d) > 1.15) return;
        track(j, dmg(), { kb: 5, fx: 0xffe2b0, stop: n === 0 ? 0.025 : 0 });
        if (n++ < 6) { const y = enemies.scale[j] * 0.55; slashHit(enemies.x[j], y, enemies.z[j], 0xffb860, 1.3, a + 1.2); sparks(enemies.x[j], y, enemies.z[j], 0xffe2a8, 3, 4); }
      });
    } });
  } else if (style === 'magic') {
    pending.push({ t: 0.18, fn: () => {
      const h = hand(); const sp = 10;
      shots.push({ x: h.x, y: h.y, z: h.z, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, tgt, life: 1.6, pierce: 1, hit: new Set(), kind: 'magic',
        core: glint('magic_05', h, 0.5, 0xffffff, 99, { grow: 0, fadeIn: 0.01, spin: 6, bright: 1.4 }), halo: glint('circle_05', h, 1.0, color, 99, { grow: 0, fadeIn: 0.01, opacity: 0.6 }) });
      glint('magic_05', h, 0.9, color, 0.14, { grow: 0.6 }); sfx(['spell1', 'spell2'], { vol: 0.22, rate: 1.4, gap: 0.06 });
    } });
  } else if (style === 'bow') {
    pending.push({ t: 0.2, fn: () => {
      const h = hand(); const sp = 19;
      shots.push({ x: h.x, y: 0.95, z: h.z, vx: Math.cos(a) * sp, vz: Math.sin(a) * sp, tgt: -1, life: 0.6, pierce: 2, hit: new Set(), kind: 'bow',
        core: glint('trace_02', _p.set(h.x, 0.95, h.z), 0.36, 0xffffff, 99, { velAxis: true, vel: V(Math.cos(a), 0, Math.sin(a)), aspect: 4.5, grow: 0, fadeIn: 0.01, bright: 1.5 }), halo: null });
      sfx(['knife1', 'knife2'], { vol: 0.25, rate: 0.85, gap: 0.05 });
    } });
  } else {
    for (let k = 0; k < 2; k++) pending.push({ t: 0.1 + k * 0.07, fn: () => {
      const h = hand(); const sp = 15; const b = a + (k - 0.5) * 0.16;
      shots.push({ x: h.x, y: 1.0, z: h.z, vx: Math.cos(b) * sp, vz: Math.sin(b) * sp, tgt: -1, life: 0.42, pierce: 1, hit: new Set(), kind: 'throw',
        core: glint('trace_03', _p.set(h.x, 1, h.z), 0.3, 0xf0f6ff, 99, { velAxis: true, vel: V(Math.cos(b), 0, Math.sin(b)), aspect: 3.2, grow: 0, fadeIn: 0.01, bright: 1.4 }), halo: null });
      sfx(['knife1', 'knife2'], { vol: 0.2, rate: 1.4, gap: 0.04 });
    } });
  }
}

export function updateBasic(dt: number) {
  for (let i = pending.length - 1; i >= 0; i--) { pending[i].t -= dt; if (pending[i].t <= 0) { const f = pending[i].fn; pending.splice(i, 1); f(); } }
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i]; s.life -= dt;
    if (s.kind === 'magic') {
      if (s.tgt < 0 || !enemies.alive[s.tgt] || enemies.dying[s.tgt] > 0) s.tgt = enemies.nearest(s.x, s.z, 6);
      if (s.tgt >= 0) { const dx = enemies.x[s.tgt] - s.x, dz = enemies.z[s.tgt] - s.z, L = Math.hypot(dx, dz) || 1; s.vx += (dx / L * 11 - s.vx) * Math.min(1, dt * 9); s.vz += (dz / L * 11 - s.vz) * Math.min(1, dt * 9); s.y += (enemies.scale[s.tgt] * 0.5 + 0.1 - s.y) * Math.min(1, dt * 5); }
      streak(s.x - s.vx * 0.02, s.y, s.z - s.vz * 0.02, s.vx, 0, s.vz, 0.22, color, 0.12, 4);
      if (Math.random() < 0.5) glint('star_07', _p.set(s.x + R(-0.1, 0.1), s.y + R(-0.1, 0.1), s.z + R(-0.1, 0.1)), R(0.08, 0.15), color, R(0.25, 0.4), { grow: -0.5 });
    } else if (Math.random() < 0.7) streak(s.x - s.vx * 0.02, s.y, s.z - s.vz * 0.02, s.vx, 0, s.vz, s.kind === 'bow' ? 0.16 : 0.12, s.kind === 'bow' ? color : 0xdfe8ff, 0.1, 5, 0.8);
    s.x += s.vx * dt; s.z += s.vz * dt;
    for (const g of [s.core, s.halo]) if (g) { g.x = s.x; g.y = s.y; g.z = s.z; }
    let end = s.life <= 0;
    enemies.query(s.x, s.z, s.kind === 'magic' ? 0.25 : 0.2, (j) => {
      if (s.hit.has(j)) return; s.hit.add(j);
      if (s.kind === 'magic') {
        let n = 0;
        enemies.query(s.x, s.z, 0.9, (k) => { track(k, dmg(n === 0 ? 1 : 0.5), { kb: 2.5, fx: color }); n++; });
        fb('impact08', _p.set(s.x, s.y, s.z), 1.1, { add: true, color, opacity: 0.6, fps: 60, frames: 40 });
        flat(_p.set(s.x, 0.06, s.z), 'circle_05', 1.6, color, 0.3, { grow: 0.6, alpha: 0.5 });
        sparks(s.x, s.y, s.z, 0xffffff, 4, 4);
      } else {
        track(j, dmg(), { kb: s.kind === 'bow' ? 3 : 2, fx: 0xfff0d8 });
        slashHit(s.x, s.y - 0.1, s.z, s.kind === 'bow' ? color : 0xbfd8ff, 0.9, Math.atan2(s.vz, s.vx)); sparks(s.x, s.y, s.z, 0xfff0d0, 2, 3);
      }
      if (--s.pierce <= 0) { end = true; return true; }
    });
    if (end) { stopFx(s.core); stopFx(s.halo); shots.splice(i, 1); }
  }
}
