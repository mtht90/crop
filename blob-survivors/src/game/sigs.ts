import * as THREE from 'three';
import { scene } from '../core/render';
import { assets, dropToons, loadNature, loadProp, needFx } from '../core/assets';
import { imageUrl } from '../core/files';
import { sfx } from '../core/audio';
import { fb, fbPop, glint, flat, decal, debris, flash, juice, shake, stopFx, beam, dmgNum, ball, R } from '../fx/fx';
import { enemies } from './enemies';
import { G, hitArea, hitEnemy, type HitOpt, type SigState, type WeaponSlot } from './state';
import { SIG, SIG_MUL, sigTier } from './sigdata';
import { aimA, every, later, nearestT, pull, slashHit, sparks, streak, ray } from './weapons';

/**
 * The signature skill of each hero (texts and numbers for the UI: sigdata.ts). Each is one function that starts everything
 * and leaves the rest to timers. Damage per enemy and cast is about 200 (R 170, SSR 260), times ATK and the tier.
 * Models come from assets/sig (Sketchfab, CC BY, see README); without them only the picture is poorer.
 */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const P = () => G.player.pos;
const TAU = Math.PI * 2;
let st: SigState, T = 0; // the cast under way and its tier
const slot = (): WeaponSlot => st.slot;
const area = (x: number, z: number, r: number, d: number, o: HitOpt = {}) => hitArea(x, z, r, d, o, slot());
const hit = (j: number, d: number, x: number, z: number, o: HitOpt = {}) => hitEnemy(j, d, x, z, o, slot());
const live = (j: number) => j >= 0 && enemies.alive[j] > 0 && enemies.dying[j] === 0;
const at = (j: number, y = 0.55) => V(enemies.x[j], enemies.scale[j] * y, enemies.z[j]);

// ------------------------------------------------------------ models, a few of each at hand
const src: Record<string, THREE.Object3D> = {}, idle: Record<string, THREE.Object3D[]> = {}, used = new Set<THREE.Object3D>();
function take(name: string): THREE.Object3D | null {
  const from = src[name] ?? (name === 'Coin' || name === 'Star' ? assets.models[name] : /Tree|Bush/.test(name) ? assets.nature[name] : null); if (!from) return null;
  let o = idle[name]?.pop(); if (!o) { o = new THREE.Group(); const c = from.clone(true); if (from === assets.models[name] || from === assets.nature[name]) { const b = new THREE.Box3().setFromObject(c), s = b.getSize(V()), m = Math.max(s.x, s.y, s.z); c.position.sub(/Tree|Bush/.test(name) ? V((b.min.x + b.max.x) / 2, b.min.y, (b.min.z + b.max.z) / 2) : b.getCenter(V())); const g = new THREE.Group(); g.add(c); g.scale.setScalar(1 / m); o.add(g); } else o.add(c); o.userData.n = name; o.traverse((x) => { x.frustumCulled = false; }); }
  o.rotation.set(0, 0, 0); o.scale.setScalar(0.001); o.visible = true; scene.add(o); used.add(o); return o;
}
function put(o: THREE.Object3D | null) { if (!o || !used.delete(o)) return; scene.remove(o); (idle[o.userData.n] ??= []).push(o); }
/** Everything a hero's signature needs, ahead of the first use. */
export function sigNeeds(id: string, prio = 0): Promise<unknown> {
  const d = SIG[id]; if (!d) return Promise.resolve();
  new Image().src = `assets/chars/${id}_s.webp`; document.fonts.load('400 40px "Reggae One"', d.name).catch(() => {}); // the band
  if (id === 'mint' || id === 'meri') loadNature('meadow', prio + 1).catch(() => {});
  if (id === 'nene') shade('nene', 0x7a4cff).end();
  return Promise.all([needFx(d.fx, prio), ...(d.props ?? []).map(async (n) => { const g = await loadProp(n, prio); if (n.startsWith('jaw')) g.traverse((o: any) => { if (o.isMesh) o.material = new THREE.MeshToonMaterial({ color: 0xd6efff, emissive: 0x2a6ab0, emissiveIntensity: 0.18 }); }); if (n === 'moon') g.traverse((o: any) => { if (o.isMesh) o.material = new THREE.MeshToonMaterial({ color: 0xfff0b8, emissive: 0xffd76a, emissiveIntensity: 0.55 }); }); src[n] = g; })]);
}
/** Keep only the models this hero's signature uses. */
export function onlySig(id: string) {
  const keep = SIG[id]?.props ?? []; for (const n of Object.keys(src)) if (!keep.includes(n)) { for (const o of [...used]) if (o.userData.n === n) put(o); delete src[n]; delete idle[n]; }
  dropToons('sig/', keep);
}
export function resetSigs() { for (const o of [...used]) put(o); }

// ------------------------------------------------------------ building blocks
/** The burst most of them end with. */
function burst(x: number, z: number, r: number, color: number, glow = 0xffffff, big = false) {
  const p = V(x, 0.9, z); fbPop('v_energy', p, Math.min(4.2, r * 1.25), color, { fps: 48, glow }); fbPop('v_ring', p, r * 1.9, color, { fps: 50, glow });
  decal(p, r * 2.2, { ring: true, color, add: true, life: 0.55, alpha: 1.7 }); if (big) decal(p, r * 1.4, { ring: true, color: 0xffffff, add: true, life: 0.35, alpha: 1.2 });
  flash(V(x, 1.6, z), color, big ? 16 : 8, 0.35, 10); sparks(x, 0.9, z, glow, big ? 16 : 8, big ? 9 : 6, big ? 1.5 : 1);
}
/** A wave running over the ground. */
const wave = (x: number, z: number, r: number, color: number, life = 0.5, alpha = 1.4) => decal(V(x, 0, z), r * 2, { ring: true, color, life, alpha: Math.min(1, alpha * 0.62) });
const stars = (x: number, y: number, z: number, color: number, n: number, v = 3) => { for (let k = 0; k < n; k++) { const a = R(0, TAU), s = R(0.3, 1) * v; glint(['f_sparkle', 'star_07', 'f_star'][k % 3], V(x, y, z), R(0.2, 0.55), k % 3 ? color : 0xffffff, R(0.4, 0.9), { vel: V(Math.cos(a) * s, R(0.5, 1) * v, Math.sin(a) * s), g: 5, grow: -0.4, spin: R(-4, 4) }); } };
/** The best place for a circle of radius r within reach: on the boss, or where most stand. */
function crowd(reach: number, r: number): [number, number] {
  let bs = 0, x = P().x + G.aim.x * 3, z = P().z + G.aim.z * 3;
  enemies.query(P().x, P().z, reach, (j) => { let n = enemies.boss[j] ? 7 : 1; enemies.query(enemies.x[j], enemies.z[j], r, () => { n++; }); if (n > bs) { bs = n; x = enemies.x[j]; z = enemies.z[j]; } }); return [x, z];
}
/** Enemies within r, the nearest first. */
function around(r: number, n = 99, x = P().x, z = P().z) { const l: number[] = []; enemies.query(x, z, r, (j) => { l.push(j); }); const d = (j: number) => (enemies.x[j] - x) ** 2 + (enemies.z[j] - z) ** 2; return [...new Set(l)].sort((a, b) => d(a) - d(b)).slice(0, n); }
/** Everything in a lane from (x, z) along angle a, each once per `seen`. */
function lane(x: number, z: number, a: number, len: number, w: number, f: (j: number) => void, seen = new Set<number>()) {
  const dx = Math.cos(a), dz = Math.sin(a); for (let s = 0; s <= len; s += w * 0.8) enemies.query(x + dx * s, z + dz * s, w, (j) => { if (!seen.has(j)) { seen.add(j); f(j); } });
}
/** f(k, t) every frame for `d` seconds with k going 0 to 1; `end` once. */
function run(d: number, f: (k: number, t: number, dt: number) => void, end?: () => void) { let t = 0; every((dt) => { t = Math.min(d, t + dt); f(t / d, t, dt); if (t < d) return false; end?.(); return true; }); }
/** f(k) n times, `gap` seconds apart. */
const beats = (n: number, gap: number, f: (k: number) => void, wait = 0) => { for (let k = 0; k < n; k++) later(() => f(k), wait + k * gap); };
const heal = (share: number, color = 0x5fe08a) => { const v = Math.round(G.stats.maxHp * share), got = Math.min(v, G.stats.maxHp - G.hp); G.hp += Math.max(0, got); if (got > 0) dmgNum(V(P().x, 1.9, P().z), got, false, color); };
const freeze = (j: number, t: number) => { enemies.stun[j] = Math.max(enemies.stun[j], enemies.boss[j] ? t * 0.35 : t); };
const outB = (k: number) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;
/** One big drawn slash through a point. */
function cut(x: number, z: number, size: number, color: number, a: number, glow = 0xffffff) {
  fbPop('v_heavy', V(x, 1.0, z), size, color, { fps: 66, frames: 40, rot: a, glow }); fbPop('v_arc', V(x, 0.9, z), size * 0.8, color, { fps: 64, frames: 36, rot: a + 0.6, glow });
}
const swish = (rate = 1, vol = 0.45) => sfx(['blade1', 'blade2', 'blade3'], { vol, gap: 0.04, rate });

// ------------------------------------------------------------ the 26
const DO: Record<string, () => void> = {
  // ---------------------------------------------------------- SSR
  aoi() {
    G.player.plant = 1.15; const o = () => V(P().x + G.aim.x * 0.8, 1.05, P().z + G.aim.z * 0.8); sfx('magic3', { vol: 0.6, rate: 0.8 });
    run(0.75, (k) => { const p = o(), a = R(0, TAU), r = 2.2 * (1 - k) + 0.4; streak(p.x + Math.cos(a) * r, p.y + R(-0.8, 0.8), p.z + Math.sin(a) * r, -Math.cos(a), 0, -Math.sin(a), 0.16, 0x9fe4ff, 0.16, 6); glint('f_nova', p, 0.5 + k * 1.6, 0x4fc8ff, 0.07, { grow: 0 }); flat(V(P().x, 0.05, P().z), 'magic_04', 4.2 * k, 0x4fc8ff, 0.09, { rz: k * 4, alpha: 0.8 }); });
    later(() => {
      const b = boss(), a = b >= 0 && Math.hypot(enemies.x[b] - P().x, enemies.z[b] - P().z) < 15 ? Math.atan2(enemies.z[b] - P().z, enemies.x[b] - P().x) : aimA(), dx = Math.cos(a), dz = Math.sin(a), x = P().x, z = P().z, len = 17, w = 1.25 + 0.25 * T; G.player.yaw = Math.atan2(dx, dz);
      sfx('boom', { vol: 0.5, rate: 1.5 }); sfx('magic1', { vol: 0.7, rate: 1.3 }); shake(0.6); juice.white = Math.max(juice.white, 0.35); G.player.vel.x -= dx * 5; G.player.vel.z -= dz * 5;
      const vel = V(dx * 46, 0, dz * 46); fb('v_arrow', V(x + dx, 1.05, z + dz), 6.5, { add: true, color: 0x5fd0ff, fps: 60, vel, bright: 1.5, velAxis: true });
      for (let k = 0; k < 6; k++) later(() => { const q = V(x + dx * (1.5 + k * 2.8), 1.05, z + dz * (1.5 + k * 2.8)); fbPop('v_ring', q, 2.6 + k * 0.25, 0x4fb8ff, { fps: 60 }); wave(q.x, q.z, 1.6, 0x8fdcff, 0.4); }, k * 0.045);
      run(0.55, (k) => { const L = Math.min(len, 3 + k * 46), f = 1 - k; ray(V(x + dx * 0.7, 1.05, z + dz * 0.7), V(dx, 0, dz), L, w * f + 0.08, 0x3fb4ff); const s = R(0, L); streak(x + dx * s - dz * R(-1, 1), R(0.4, 1.6), z + dz * s + dx * R(-1, 1), dx, 0, dz, 0.14, 0xe0f8ff, 0.2, 8); });
      let n = 0; lane(x, z, a, len, w, (j) => { hit(j, enemies.boss[j] ? 430 : 260, x, z, { kb: 8, fx: 0xbfeaff, stop: n++ ? 0 : 0.1 }); if (n < 8) burst(enemies.x[j], enemies.z[j], 1.1, 0x4fc8ff, 0xe0f8ff); });
    }, 0.78);
  },
  lumina() {
    G.buf.atk = 0.3 + 0.05 * T; G.buf.atkT = 6; sfx('evolve', { vol: 0.45, rate: 1.2 }); const n = 24 + 5 * T;
    run(6, (_k, t) => { const c = P(); flat(V(c.x, 0.05, c.z), 'magic_04', 5.8, 0xff5cb8, 0.05, { rz: t * 0.9, normal: true, alpha: 0.8, grow: 0 }); flat(V(c.x, 0.06, c.z), 'magic_03', 3.4, 0xffb02a, 0.05, { rz: -t * 1.4, normal: true, alpha: 0.7, grow: 0 }); if (Math.random() < 0.3) { const a = R(0, TAU); glint('f_sparkle', V(c.x + Math.cos(a) * 1.4, 0.2, c.z + Math.sin(a) * 1.4), R(0.2, 0.4), 0xffd0ec, 0.8, { vel: V(0, 2, 0), grow: -0.3 }); } });
    beats(n, 5.6 / n, (k) => {
      const l = around(9), j = l.length ? l[(Math.random() * l.length) | 0] : -1, x = j >= 0 ? enemies.x[j] : P().x + R(-5, 5), z = j >= 0 ? enemies.z[j] : P().z + R(-5, 5), c = [0xff8ad0, 0xffd45a, 0x8fdcff][k % 3], o = take('Star'), sx = R(-2, 2);
      run(0.42, (q) => { const y = 7 * (1 - q) + 0.4, px = x + sx * (1 - q); if (o) { o.position.set(px, y, z - 1.5 * (1 - q)); o.scale.setScalar(1.25); o.rotation.set(0, q * 9, q * 4); } streak(px, y + 0.5, z - 1.5 * (1 - q), sx, 7, 1.5, 0.45, c, 0.2, 6); }, () => {
        put(o); fbPop('v_magic', V(x, 0.7, z), 2.4, c, { fps: 60, frames: 40 }); wave(x, z, 1.5, c, 0.35, 1); stars(x, 0.6, z, c, 6, 3); area(x, z, 1.5, 30, { kb: 3, fx: 0xffe0f4, sound: k % 2 === 0 }); sfx(['tink1', 'tink2'], { vol: 0.3, rate: R(0.9, 1.5), gap: 0.04 });
      });
    }, 0.35);
  },
  nox() {
    const l = around(8.5 + T * 0.7), D = 1.5; for (const j of l) enemies.stun[j] = Math.max(enemies.stun[j], D + 0.25); G.player.ghost = Math.max(G.player.ghost, D + 0.2); G.player.plant = 0.4;
    sfx('gong', { vol: 0.5, rate: 0.6 }); juice.dim = Math.max(juice.dim, D); juice.sat = 0.25; run(D, () => {}, () => { juice.sat = 1; }); wave(P().x, P().z, 9, 0x7a4cff, 0.9, 1.6);
    beats(9 + T * 2, 0.11, (k) => {
      const g = l.filter(live), j = g.length ? g[(k * 7) % g.length] : -1, x = j >= 0 ? enemies.x[j] : P().x + R(-4, 4), z = j >= 0 ? enemies.z[j] : P().z + R(-4, 4), a = R(0, Math.PI), q = 5.5, e = V(Math.cos(a) * q, R(-0.6, 0.6), Math.sin(a) * q);
      beam(V(x, 1, z).sub(e), V(x, 1, z).add(e), ['spark_07'], 0.24, 0xffffff, D - k * 0.11, { bright: 1.7 }); beam(V(x, 1, z).sub(e), V(x, 1, z).add(e), ['spark_07'], 1.1, 0x8a4cff, D - k * 0.11, { opacity: 0.8 });
      if (j >= 0) { G.player.yaw = Math.atan2(x - P().x, z - P().z); if (!enemies.boss[j] || k % 3 === 0) G.player.dash(x - P().x + Math.cos(a), z - P().z + Math.sin(a), Math.min(5, Math.hypot(x - P().x, z - P().z) + 0.8), 0.08); } G.player.play(['sw1', 'sw2', 'sw3'][k % 3], 2.8, 0, true); swish(1.2 + k * 0.05, 0.4);
    }, 0.22);
    later(() => { sfx('glass2', { vol: 0.6, rate: 0.8 }); sfx('boom', { vol: 0.5, rate: 0.8 }); shake(0.65); juice.white = Math.max(juice.white, 0.4); for (const j of l) if (live(j)) { const p = at(j); hit(j, 270, P().x, P().z, { kb: 6, fx: 0xd0b0ff }); cut(p.x, p.z, 3, 0x8a4cff, R(0, 6), 0xe8d8ff); } burst(P().x, P().z, 5, 0x7a3cff, 0xe0c8ff, true); }, D);
  },
  // ---------------------------------------------------------- SR
  mint() {
    const r = 4.4 + 0.4 * T, [cx, cz] = crowd(7, 3), n = 7; sfx('rock1', { vol: 0.5, rate: 0.8 }); sfx('magic4', { vol: 0.5 }); decal(V(cx, 0, cz), r * 2, { color: 0x3f8a3a, grow: 0.3, life: 3.2, hold: 2.4, alpha: 0.4 });
    for (let k = 0; k < n; k++) { const a = k / n * TAU + R(-0.2, 0.2), rr = k ? r * R(0.45, 0.85) : 0.2, x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr, tree = k % 2 && assets.nature.CommonTree_1, o = take(tree ? ['CommonTree_1', 'CommonTree_3', 'CommonTree_2'][k >> 1] : 'vine'), s = tree ? R(1.9, 2.5) : R(3, 3.8);
      later(() => { debris('rock', V(x, 0.1, z), V(R(-1, 1), 4, R(-1, 1)), 0.15, 0.8, { g: 14, spin: 8 }); wave(x, z, 1.2, 0xa8ff80, 0.4); run(3, (q, t) => { if (!o) return; const g = outB(Math.min(1, t * 4)) * Math.min(1, (3 - t) * 4); o.position.set(x, tree ? 0 : s * 0.17 * g - 0.2, z); o.scale.set(s * 0.8, s * Math.max(0.01, g), s * 0.8); o.rotation.set(tree ? 0 : Math.PI, a, Math.sin(q * 20 + k) * 0.04); }, () => put(o)); }, k * 0.05); }
    enemies.query(cx, cz, r, (j) => freeze(j, 2.6)); area(cx, cz, r, 60, { kb: 0, fx: 0xd0ffb0, stop: 0.05 });
    beats(5, 0.5, (k) => { area(cx, cz, r, 28, { kb: 0, fx: 0xc8ff9a, sound: k % 2 === 0 }); fbPop('v_ring', V(cx, 0.5, cz), r * 1.6, 0x8fe06a, { ground: true, fps: 50 }); heal(0.05 + 0.01 * T); for (let i = 0; i < 6; i++) { const a = R(0, TAU), q = R(0, r); glint('f_sparkle', V(cx + Math.cos(a) * q, 0.2, cz + Math.sin(a) * q), R(0.2, 0.4), 0xe8ffb0, 1, { vel: V(0, R(1, 2), 0), grow: -0.3 }); } flat(V(P().x, 0.06, P().z), 'magic_04', 2.4, 0x7fe06a, 0.5, { spin: 1.4, alpha: 0.6, follow: G.player.root }); }, 0.4);
  },
  nene() {
    const n = 2 + (T >= 2 ? 1 : 0), D = 3.8; sfx('whoosh2', { vol: 0.5, rate: 0.7 });
    for (let c = 0; c < n; c++) {
      const s = shade('nene', 0x7a4cff); let x = P().x, z = P().z, tx = x, tz = z, cd = c * 0.12, face = 1; for (let i = 0; i < 5; i++) glint('smoke_04', V(x, R(0.3, 1.4), z), 1.2, 0x6a3cc8, 0.5, { normal: true, vel: V(R(-1.5, 1.5), 0.5, R(-1.5, 1.5)) });
      run(D, (_k, t, dt) => {
        cd -= dt; x += (tx - x) * Math.min(1, dt * 16); z += (tz - z) * Math.min(1, dt * 16); s.set(x, z, face, Math.min(1, t * 5, (D - t) * 4)); if (Math.random() < 0.5) glint('smoke_04', V(x, R(0.2, 1.1), z), 0.6, 0x7a4cff, 0.25, { opacity: 0.4 });
        if (cd > 0) return; cd = 0.27; const l = around(6.5), j = l.length ? l[(Math.random() * Math.min(8, l.length)) | 0] : -1; if (j < 0) return;
        const a = R(0, TAU); face = enemies.x[j] > x ? 1 : -1; tx = enemies.x[j] + Math.cos(a) * 0.7; tz = enemies.z[j] + Math.sin(a) * 0.7; streak((x + tx) / 2, 0.8, (z + tz) / 2, tx - x, 0, tz - z, 0.5, 0x9a6cff, 0.2, Math.max(1, Math.hypot(tx - x, tz - z) * 2));
        later(() => { area(tx, tz, 1.7, 21, { kb: 1.5, fx: 0xd8c0ff }); fbPop('v_arc', V(tx, 0.9, tz), 2.8, 0x8a5cff, { fps: 66, frames: 36, rot: R(0, 6), glow: 0xe8d8ff }); swish(1.4, 0.3); }, 0.09);
      }, () => { s.end(); for (let i = 0; i < 4; i++) glint('smoke_04', V(x, R(0.3, 1.4), z), 1, 0x6a3cc8, 0.4, { normal: true }); });
    }
  },
  sora() {
    const r = 3.1 + 0.3 * T, D = 2.8; G.player.ghost = Math.max(G.player.ghost, D); beats(5, 0.55, () => G.player.play('sw4', 2.3, 0, true));
    run(D, (_k, t, dt) => { const c = P(); G.player.yaw += dt * 17; pull(c.x, c.z, r * 1.7, 5, dt); for (let h = 0; h < 5; h++) flat(V(c.x, 0.15 + h * 0.42, c.z), h % 2 ? 'twirl_01' : 'twirl_03', r * (1.0 + h * 0.18), h % 2 ? 0xffffff : 0x6fc4ff, 0.06, { rz: -t * (13 - h) + h, alpha: 0.55, grow: 0 }); const a = R(0, TAU); streak(c.x + Math.cos(a) * r, R(0.3, 1.8), c.z + Math.sin(a) * r, -Math.sin(a), 0, Math.cos(a), 0.2, 0xd8f0ff, 0.2, 7); });
    beats(14, 0.19, (k) => { const c = P(); area(c.x, c.z, r, 14, { kb: -0.6, fx: 0xc0e4ff, sound: k % 2 === 0 }); fbPop('v_heavy', V(c.x, 0.7, c.z), r * 2.1, 0x3f9cff, { ground: true, fps: 80, frames: 40, rot: -k * 1.7, glow: 0xd0ecff }); swish(0.9 + (k % 3) * 0.1, 0.35); });
    later(() => { const c = P(); burst(c.x, c.z, r * 1.25, 0x4fa8ff, 0xd8f0ff, true); area(c.x, c.z, r * 1.4, 75, { kb: 13, fx: 0xc0e4ff, stop: 0.07 }); shake(0.5); sfx('boom', { vol: 0.45, rate: 1.1 }); }, D);
  },
  gabu() {
    beats(T >= 2 ? 2 : 1, 0.85, () => {
      const [x, z] = crowd(7, 2.6), r = 2.9 + 0.25 * T, up = take('jawU'), lo = take('jawL'), yaw = x >= P().x ? 1.25 : -1.25, s = 4.4; sfx('roar1', { vol: 0.5, rate: 1.4 }); decal(V(x, 0, z), r * 2, { color: 0x1a4a8a, grow: 0.2, life: 0.7, hold: 0.4, alpha: 0.45 });
      enemies.query(x, z, r, (j) => freeze(j, 0.6)); const bx = x - Math.sin(yaw) * s * 0.5, bz = z - Math.cos(yaw) * s * 0.5;
      run(1.0, (_k, t) => { const open = t < 0.42 ? outB(Math.min(1, t / 0.3)) * 0.95 : t < 0.52 ? 0.95 * (1 - (t - 0.42) / 0.1) : 0, g = Math.min(1, t * 6) * Math.min(1, (1 - t) * 5); for (const [o, k] of [[up, -1], [lo, 1]] as const) if (o) { o.position.set(bx, 0.95, bz); o.rotation.set(0, yaw, 0, 'YXZ'); o.rotateX(k * open * (k < 0 ? 0.75 : 0.45)); o.scale.setScalar(Math.max(0.01, s * g)); } if (t < 0.42) glint('f_aura', V(x, 1.4, z), 4.4, 0x4fb8ff, 0.06, { opacity: 0.35, grow: 0 }); }, () => { put(up); put(lo); });
      later(() => { cut(x, z, r, 0x4fb8ff, 0.6, 0xe0f6ff); fbPop('v_ring', V(x, 0.9, z), r * 1.9, 0x4fb8ff, { fps: 50, glow: 0xe0f6ff }); wave(x, z, r, 0x4fb8ff, 0.5, 1.7); sparks(x, 0.9, z, 0xe0f6ff, 16, 9, 1.5); shake(0.75); sfx('stomp', { vol: 0.7, rate: 1.2 }); sfx('hit2', { vol: 0.5 });
        for (const j of around(r, 99, x, z)) { const weakened = !enemies.boss[j] && enemies.hp[j] < enemies.maxHp[j] * (0.35 + 0.05 * T); hit(j, weakened ? 9999 : 205, x, z, { kb: 2, fx: 0xc0ecff, stop: 0.08 }); } }, 0.5);
    }, 0.1);
  },
  mofi() {
    const a = aimA(), dx = Math.cos(a), dz = Math.sin(a), x = P().x, z = P().z, o = take('glove'), len = 9, r = 1.9 + 0.2 * T, seen = new Set<number>(); G.player.plant = 0.7; sfx('spring', { vol: 0.5, rate: 0.7 });
    glint('f_nova', V(x + dx, 1.2, z + dz), 2.6, 0xff8a7a, 0.3, { grow: 0.5 });
    later(() => { sfx('whoosh1', { vol: 0.7, rate: 0.6 });
      run(0.85, (k, t) => { const q = 1 - (1 - Math.min(1, k * 1.25)) ** 2.4, s = q * len, px = x + dx * (0.6 + s), pz = z + dz * (0.6 + s), g = Math.min(1, t * 9) * Math.min(1, (1 - k) * 6); if (o) { o.position.set(px, 1.35, pz); o.rotation.set(Math.PI / 2, 0, -Math.atan2(dx, dz), 'YXZ'); o.rotation.set(0, 0, 0); o.lookAt(px + dx, 1.35, pz + dz); o.rotateX(Math.PI / 2); o.scale.setScalar(3.5 * g + 0.01); }
        for (let i = 0; i < 2; i++) { const w = R(-1.3, 1.3); streak(px - dx * 1.2 - dz * w, R(0.4, 2.3), pz - dz * 1.2 + dx * w, dx, 0, dz, 0.22, 0xffd0b0, 0.2, 9, 0.8); }
        enemies.query(px, pz, r, (j) => { if (seen.has(j)) { if (!enemies.boss[j]) { enemies.x[j] += dx * 0.12; enemies.z[j] += dz * 0.12; } return; } seen.add(j); freeze(j, 1.4); hit(j, 195, px - dx, pz - dz, { kb: 15, fx: 0xffd0c0, stop: seen.size === 1 ? 0.09 : 0 }); if (seen.size < 7) { fb('impact07', at(j), 2.6, { color: 0xffb04a, fps: 58 }); glint('f_star', at(j, 1.1), 0.9, 0xffe28a, 0.5, { grow: 0.5, spin: 4 }); } if (seen.size === 1) { shake(0.6); sfx('hit3', { vol: 0.7, rate: 0.7 }); sfx('boom', { vol: 0.35, rate: 1.3 }); } });
      }, () => { put(o); burst(x + dx * len, z + dz * len, 2.4, 0xff6a4a, 0xffe0b0, true); }); }, 0.16);
  },
  buzz() {
    const n = 3 + T, D = 4.3, bees: { o: THREE.Object3D | null; ph: number }[] = Array.from({ length: n }, (_, i) => ({ o: take('bee'), ph: i / n * TAU })); sfx('bubble2', { vol: 0.4, rate: 0.6 });
    run(D, (_k, t) => bees.forEach((b, i) => { const a = b.ph + t * 1.5, c = P(), x = c.x + Math.cos(a) * 1.5, y = 1.5 + Math.sin(t * 5 + i) * 0.18, z = c.z + Math.sin(a) * 1.5; if (!b.o) return; b.o.position.set(x, y, z); b.o.scale.setScalar(0.62 * Math.min(1, t * 5, (D - t) * 5) + 0.001); const j = nearestT(x, z, 9); if (j >= 0) b.o.rotation.y = Math.atan2(enemies.x[j] - x, enemies.z[j] - z); b.o.rotation.z = Math.sin(t * 40 + i) * 0.08; }), () => bees.forEach((b) => put(b.o)));
    beats(Math.round(24 + 6 * T), 3.9 / (24 + 6 * T), (k) => {
      const b = bees[k % n], c = P(), s = b.o?.position.clone() ?? V(c.x, 1.4, c.z), l = around(9, 14), j = l.length ? l[(Math.random() * l.length) | 0] : -1; if (j < 0) return; const e = at(j), d = e.clone().sub(s), L = d.length() || 1, Tm = Math.min(0.3, L / 26);
      sfx('knife1', { vol: 0.16, rate: 1.7, gap: 0.05 }); run(Tm, (q) => { const p = s.clone().addScaledVector(d, q); streak(p.x, p.y, p.z, d.x, d.y, d.z, 0.24, 0xffc52f, 0.12, 5); streak(p.x, p.y, p.z, d.x, d.y, d.z, 0.1, 0xffffff, 0.1, 7); }, () => {
        area(e.x, e.z, 0.9, 27, { kb: 1.5, slow: 2.6, fx: 0xffe9a0, sound: k % 3 === 0 }); fbPop('v_ring', e, 1.7, 0xffb01f, { fps: 66, frames: 40 }); decal(e, R(0.9, 1.4), { color: 0xe89a10, grow: 0.15, life: 2.2, hold: 1.4, alpha: 0.55 }); for (let i = 0; i < 3; i++) debris('drop', e, V(R(-2, 2), R(2, 4), R(-2, 2)), R(0.6, 1.2), 0.6, { g: 12, color: 0xffb820 }); });
    }, 0.25);
  },
  yura() {
    const r = 7 + 0.5 * T, D = 3.6 + 0.4 * T, o = take('moon'), c = P().clone(); sfx('bell', { vol: 0.5, rate: 0.6 }); sfx('magic5', { vol: 0.5, rate: 0.6 });
    run(D, (_k, t) => { const g = outB(Math.min(1, t * 2.4)) * Math.min(1, (D - t) * 4); if (o) { o.position.set(c.x, 3.1 + Math.sin(t * 1.6) * 0.15, c.z - 1.6); o.scale.setScalar(2.3 * Math.max(0.01, g)); o.rotation.set(0, -0.5 + Math.sin(t) * 0.25, 0.15 * Math.sin(t * 1.3)); } glint('circle_05', V(c.x, 3.1, c.z - 1.6), 4.2 * g, 0xc8a8ff, 0.06, { opacity: 0.35, grow: 0 }); flat(V(c.x, 0.05, c.z), 'twirl_02', r * 1.9 * g, 0x7a5cff, 0.06, { rz: t * 0.8, normal: true, alpha: 0.5, grow: 0 }); if (Math.random() < 0.4) { const a = R(0, TAU), q = R(0, r); glint('f_sparkle', V(c.x + Math.cos(a) * q, R(0.3, 2.4), c.z + Math.sin(a) * q), R(0.15, 0.4), 0xf0e0ff, 0.9, { vel: V(0, 0.5, 0) }); } }, () => put(o));
    beats(3, 0.28, (k) => { wave(c.x, c.z, r * (0.5 + k * 0.25), 0xb79aff, 0.7, 1.4); fbPop('v_ring', V(c.x, 0.4, c.z), r * (1 + k * 0.4), 0x9a7cff, { ground: true, fps: 45 }); }, 0.1);
    later(() => { for (const j of around(r, 99, c.x, c.z)) { freeze(j, D); enemies.weak[j] = D + 0.6; hit(j, 40, c.x, c.z, { kb: 0, fx: 0xd8c8ff }); beats(3, 0.9, () => { if (live(j) && enemies.stun[j] > 0) glint('f_pearl', at(j, 1.25), 0.4, 0xc8b0ff, 0.9, { vel: V(0.3, 0.7, 0), grow: 0.4 }); }, R(0, 0.5)); } }, 0.4);
  },
  piko() {
    G.buf.aspd = 0.4 + 0.1 * T; G.buf.aspdT = 6; const D = 4.6, r = 4.8 + 0.4 * T, a0 = Math.atan2(G.aim.x, G.aim.z), c = P().clone(), sp = [-1, 1].map((s) => { const o = take('speaker'), x = c.x + Math.cos(a0) * s * 1.5, z = c.z - Math.sin(a0) * s * 1.5; return { o, x, z, s }; }); sfx('stomp', { vol: 0.5, rate: 1.2 });
    run(D, (_k, t) => { for (const q of sp) { if (!q.o) continue; const b = Math.max(0, 1 - ((t - 0.25) % 0.42) * 6); q.o.position.set(q.x, 0.75 + 5 * Math.max(0, 0.22 - t) + b * 0.12, q.z); q.o.scale.set(1.7 + b * 0.25, (1.7 - b * 0.2) * Math.min(1, (D - t) * 6) + 0.01, 1.7 + b * 0.25); q.o.rotation.y = a0; } }, () => sp.forEach((q) => { stars(q.x, 0.8, q.z, 0xff9ad0, 6); put(q.o); }));
    beats(10, 0.42, (k) => { const col = [0xff5ab0, 0x5fd8ff, 0xffd45a][k % 3]; for (const q of sp) { fbPop('v_ring', V(q.x, 0.8, q.z), 2.4, col, { fps: 60, frames: 40 }); } wave(c.x, c.z, r, col, 0.45, 1.7); wave(c.x, c.z, r * 0.6, 0xffffff, 0.3, 0.9); area(c.x, c.z, r, 23, { kb: 3.5, fx: 0xffd0ec, sound: k % 2 === 0 }); shake(0.14); sfx(k % 2 ? 'hit1' : 'stomp', { vol: 0.35, rate: k % 2 ? 1.6 : 1.4 }); stars(c.x + R(-r, r) * 0.6, 1, c.z + R(-r, r) * 0.6, col, 3, 2); }, 0.3);
  },
  tica() {
    G.buf.gold = Math.max(G.buf.gold, 0.6 + 0.2 * T); G.buf.goldT = Math.max(G.buf.goldT, 8); const n = 12 + 3 * T; sfx('magic1', { vol: 0.5, rate: 1.2 });
    beats(n, 2.4 / n, (k) => {
      const l = around(9), j = l.length ? l[(Math.random() * l.length) | 0] : -1, x = j >= 0 ? enemies.x[j] : P().x + R(-5, 5), z = j >= 0 ? enemies.z[j] : P().z + R(-5, 5), o = take('fish'), s = R(1.1, 1.7), sx = R(1.5, 3.5);
      run(0.5, (q) => { const px = x - sx * (1 - q), y = 8 * (1 - q) + 0.4, pz = z - 2 * (1 - q); if (o) { o.position.set(px, y, pz); o.scale.setScalar(s); o.lookAt(x, 0, z); o.rotateZ(q * 8); } streak(px - 0.3, y + 0.6, pz - 0.2, -sx, 8, -2, 0.7, k % 2 ? 0x6fdcff : 0xffd45a, 0.24, 6); }, () => {
        fbPop('v_magic', V(x, 0.7, z), 2.6, 0x4fc8ff, { fps: 60, frames: 40 }); wave(x, z, 1.7, 0x8fe4ff, 0.4); stars(x, 0.6, z, 0xffe08a, 5); for (let i = 0; i < 6; i++) debris('water', V(x, 0.3, z), V(R(-3, 3), R(3, 6), R(-3, 3)), R(0.8, 1.6), 0.7, { g: 14 }); area(x, z, 1.7, 50, { kb: 4, fx: 0xc8f2ff, sound: k % 2 === 0 }); sfx(['splash1', 'splash2', 'splash3'], { vol: 0.3, gap: 0.05, jitter: 0.2 });
        const vx = R(-1.5, 1.5), vz = R(-1.5, 1.5); run(0.6, (q) => { if (o) { o.position.set(x + vx * q, 0.4 + Math.sin(q * Math.PI) * 1.2, z + vz * q); o.scale.setScalar(s * Math.min(1, (1 - q) * 3) + 0.01); o.rotation.set(0, q * 7, Math.sin(q * 30) * 0.5); } }, () => put(o));
      });
    }, 0.3);
  },
  yomi() {
    const D = 4 + 0.4 * T, l = around(8, 8 + 2 * T); for (let i = 0; i < enemies.n; i++) if (enemies.boss[i] && live(i) && !l.includes(i)) l.push(i); if (!l.length) return; const c = P().clone(), hub = V(c.x, 2.9, c.z);
    sfx('knife2', { vol: 0.6, rate: 0.6 }); sfx('magic3', { vol: 0.5, rate: 0.6 }); const ch = l.map((j) => { enemies.link[j] = D; return { j, o: take('chain') }; });
    run(D, (_k, t) => {
      const eye = outB(Math.min(1, t * 3)) * Math.min(1, (D - t) * 5); hub.set(P().x, 2.9, P().z); glint('circle_05', hub, 1.9 * eye, 0xff2a3a, 0.06, { grow: 0, opacity: 0.8 }); glint('circle_05', hub, 1.15 * eye, 0xfff0f0, 0.06, { grow: 0, normal: true }); glint('circle_05', hub, 0.55 * eye, 0x5a0010, 0.06, { grow: 0, normal: true }); glint('f_ring', hub, 1.7 * eye, 0xff6a6a, 0.06, { grow: 0 });
      for (const q of ch) { if (!live(q.j)) { const nx = around(8, 20).find((j) => enemies.link[j] <= 0); if (nx == null || t > D - 0.5) { if (q.o) { put(q.o); q.o = null; } continue; } q.j = nx; enemies.link[nx] = D - t; } if (!q.o) continue; const e = at(q.j), d = e.clone().sub(hub), L = d.length() * Math.min(1, t * 5); q.o.position.copy(hub).addScaledVector(d.normalize(), L / 2); q.o.quaternion.setFromUnitVectors(V(0, 1, 0), d); q.o.scale.set(3.4, Math.max(0.01, L), 3.4); }
    }, () => ch.forEach((q) => { put(q.o); q.o = null; }));
    beats(7, D / 7.4, (k) => { for (const q of ch) if (live(q.j)) { enemies.slow[q.j] = 1; if (k === 0) freeze(q.j, 0.6); const e = at(q.j); hit(q.j, 14, c.x, c.z, { kb: 0, fx: null, sound: false }); beam(hub.clone(), e, ['spark_06'], 0.5, 0xff3a4a, 0.22, { opacity: 0.8 }); } }, 0.25);
    later(() => { sfx('glass3', { vol: 0.5, rate: 0.7 }); for (const q of ch) { enemies.link[q.j] = 0; if (live(q.j)) { hit(q.j, 95, c.x, c.z, { kb: 5, fx: 0xffb0b0 }); const e = at(q.j); burst(e.x, e.z, 1.3, 0xff3a4a, 0xffd0d0); } } shake(0.4); }, D - 0.06);
  },
  riri() {
    const n = 4 + T, last = new Set<number>(), fire: { x: number; z: number; t: number }[] = []; let left = n, pp = P().clone(), going = true; const D = n * 0.27 + 3.4;
    beats(n, 0.27, () => { left--; let j = nearestT(P().x, P().z, 9, last); if (j < 0) { last.clear(); j = nearestT(P().x, P().z, 9); } const a = j >= 0 ? Math.atan2(enemies.z[j] - P().z, enemies.x[j] - P().x) : aimA(), d = j >= 0 ? Math.min(7, Math.hypot(enemies.x[j] - P().x, enemies.z[j] - P().z) + 2.4) : 4; if (j >= 0) last.add(j); G.player.play(left % 2 ? 'dash' : 'sw2', 2.4, 0, true); G.player.dash(Math.cos(a), Math.sin(a), d, 0.19); G.player.yaw = Math.atan2(Math.cos(a), Math.sin(a)); sfx(['whoosh1', 'whoosh3'], { vol: 0.5, rate: 1.4 }); sfx(['fire1', 'fire2'], { vol: 0.35 }); }, 0.05);
    let tk = 0; const seen = new Map<number, number>();
    run(D, (_k, t, dt) => {
      const p = P(); if (going && t < n * 0.27 + 0.1) { const L = Math.hypot(p.x - pp.x, p.z - pp.z), ux = (p.x - pp.x) / (L || 1), uz = (p.z - pp.z) / (L || 1); if (L > 0.55) { for (let s = 0; s < L; s += 0.6) { const x = pp.x + ux * s, z = pp.z + uz * s; fire.push({ x, z, t: 3 }); streak(x, 0.95, z, ux, 0, uz, 0.6, 0xff7a2a, 0.3, 4); streak(x, 0.95, z, ux, 0, uz, 0.2, 0xfff0c0, 0.24, 8); enemies.query(x, z, 1.15, (j) => { if (t - (seen.get(j) ?? -9) < 0.25) return; seen.set(j, t); hit(j, 34, x - ux, z - uz, { kb: 2, burn: 2.5, fx: 0xffd0a0, stop: 0.015 }); slashHit(enemies.x[j], enemies.scale[j] * 0.55, enemies.z[j], 0xff8a3a, 1.6); }); } pp = p.clone(); } } else going = false;
      tk -= dt; const beat = tk <= 0; if (beat) tk = 0.4; for (const f of fire) { f.t -= dt; if (f.t <= 0) continue; if (Math.random() < dt * 1.7) fb('SmallFlame01', V(f.x + R(-0.3, 0.3), 0.45, f.z + R(-0.3, 0.3)), R(0.8, 1.3), { add: true, color: 0xff9a4a, fps: 40 }); if (beat) enemies.query(f.x, f.z, 0.75, (j) => { if (enemies.gate('ririfire', j, 0.38, G.t)) hit(j, 15, f.x, f.z, { kb: 0, burn: 1.5, fx: null, sound: false }); }); }
    });
    later(() => { const c = P(); burst(c.x, c.z, 2.6, 0xff7a2a, 0xffe0a0, true); area(c.x, c.z, 2.6, 60, { kb: 7, fx: 0xffd0a0 }); }, n * 0.27 + 0.15);
  },
  miya() {
    G.player.plant = 0.95; G.player.ghost = Math.max(G.player.ghost, 1.35); sfx('magic5', { vol: 0.3, rate: 0.6 }); juice.dim = Math.max(juice.dim, 0.9);
    run(0.8, (k) => { const c = P(), a = R(0, TAU); streak(c.x + Math.cos(a) * 1.8 * (1.2 - k), R(0.3, 1.5), c.z + Math.sin(a) * 1.8 * (1.2 - k), -Math.cos(a), 0, -Math.sin(a), 0.12, 0xffe49a, 0.16, 6); flat(V(c.x, 0.05, c.z), 'circle_02', 3.4 * (1.2 - k), 0xffd060, 0.05, { alpha: 0.8 }); });
    later(() => {
      const b = boss(), a = b >= 0 && Math.hypot(enemies.x[b] - P().x, enemies.z[b] - P().z) < 9 ? Math.atan2(enemies.z[b] - P().z, enemies.x[b] - P().x) : aimA(), dx = Math.cos(a), dz = Math.sin(a), x = P().x, z = P().z, len = 9, w = 1.9 + 0.25 * T; G.player.yaw = Math.atan2(dx, dz); G.player.play('sw1', 2.6, 0, true); G.player.dash(dx, dz, len - 1, 0.1); swish(0.7, 0.7); sfx('whoosh3', { vol: 0.6, rate: 1.6 });
      const l: number[] = []; lane(x, z, a, len, w, (j) => { l.push(j); freeze(j, 0.6); }); const p = V(x, 1, z), q = V(x + dx * (len + 2), 1, z + dz * (len + 2)); beam(p, q, ['spark_07'], 0.3, 0xffffff, 0.5, { bright: 1.8 }); beam(p, q, ['spark_07'], 1.8, 0xffb82a, 0.5, { opacity: 0.85 });
      later(() => { shake(0.7); juice.white = Math.max(juice.white, 0.3); sfx('boom', { vol: 0.45, rate: 1.4 }); swish(1.2, 0.6); for (let k = 0; k < 4; k++) cut(x + dx * (1.5 + k * 2.2), z + dz * (1.5 + k * 2.2), 3.3, 0xffa81f, -a + R(-0.3, 0.3), 0xfff4d0); let n = 0; for (const j of l) if (live(j)) hit(j, 125, x, z, { kb: 7, crit: true, fx: 0xfff0c0, stop: n++ ? 0 : 0.12 }); }, 0.3);
    }, 0.8);
  },
  roro() {
    const n = 2 + (T >= 2 ? 1 : 0), D = 7.6, d = Array.from({ length: n }, (_, i) => ({ o: take('drone'), a: i / n * TAU, p: V() })); sfx('toggle', { vol: 0.5, rate: 0.7 }); sfx('levelup', { vol: 0.3, rate: 1.3 });
    run(D, (_k, t) => d.forEach((q, i) => { const c = P(), a = q.a + t * 0.8; q.p.set(c.x + Math.cos(a) * 1.7, 1.75 + Math.sin(t * 3 + i * 2) * 0.15 + Math.max(0, 0.5 - t) * 8, c.z + Math.sin(a) * 1.7); if (q.o) { q.o.position.copy(q.p); q.o.scale.setScalar(1.15 * Math.min(1, (D - t) * 5) + 0.001); const j = nearestT(q.p.x, q.p.z, 11); if (j >= 0) q.o.rotation.y = Math.atan2(enemies.x[j] - q.p.x, enemies.z[j] - q.p.z); } glint('circle_05', V(q.p.x, q.p.y - 0.55, q.p.z), 0.5, 0x4fffc0, 0.05, { opacity: 0.5, grow: 0 }); }), () => d.forEach((q) => { stars(q.p.x, q.p.y, q.p.z, 0x8fffd0, 5); put(q.o); }));
    beats(22 * n, 6.9 / (22 * n), (k) => { const q = d[k % n], l = around(10, 10), j = l.length ? (boss() >= 0 && k % 3 === 0 ? boss() : l[(Math.random() * l.length) | 0]) : -1; if (j < 0) return; const e = at(j); beam(q.p.clone(), e, ['spark_07'], 0.12, 0xffffff, 0.12, { bright: 1.8 }); beam(q.p.clone(), e, ['spark_07'], 0.6, 0x2fe0a0, 0.14, { opacity: 0.8 }); glint('f_flarefour', q.p.clone(), 0.6, 0x9fffe0, 0.1); fbPop('v_zap', e, 1.4, 0x3fe0a0, { fps: 66 }); area(e.x, e.z, 0.9, 19, { kb: 1.2, fx: 0xc0ffe4, sound: k % 3 === 0 }); sfx('spell1', { vol: 0.14, rate: 1.9, gap: 0.08 }); }, 0.6);
    beats(7, 1, () => { heal(0.03 + 0.008 * T); flat(V(P().x, 0.06, P().z), 'magic_04', 2, 0x4fe0a0, 0.6, { spin: 1.5, alpha: 0.55, follow: G.player.root }); }, 0.7);
  },
  seres() {
    const D = 4 + 0.4 * T; G.buf.guardT = D; sfx('glass1', { vol: 0.5, rate: 0.7 }); sfx('magic4', { vol: 0.5, rate: 0.8 }); wave(P().x, P().z, 3, 0xe8e0ff, 0.5);
    run(D, (_k, t) => { const c = P(), g = Math.min(1, t * 6) * (t > D - 0.4 ? 1 + (t - D + 0.4) * 1.4 : 1); glint('circle_05', V(c.x, 0.95, c.z), 3.1 * g, 0xcfc4ff, 0.06, { grow: 0, opacity: 0.22 }); glint('f_ring', V(c.x, 0.95, c.z), 2.7 * g, 0xa898f0, 0.06, { grow: 0, normal: true, opacity: 0.9 });
      for (let k = 0; k < 6; k++) { const a = t * 2.4 + k / 6 * TAU, x = c.x + Math.cos(a) * 1.45, z = c.z + Math.sin(a) * 1.45; streak(x, 0.95, z, 0, 1, 0, 0.34, 0xffffff, 0.06, 4.2); streak(x, 0.95, z, 0, 1, 0, 0.7, 0xb8a4ff, 0.06, 2.6, 0.6); } flat(V(c.x, 0.05, c.z), 'magic_03', 4 * g, 0x9a86f0, 0.06, { rz: t, normal: true, alpha: 0.7, grow: 0 }); });
    beats(Math.floor(D / 0.4), 0.4, (k) => area(P().x, P().z, 1.9, 10, { kb: 6, fx: 0xf0ecff, sound: k % 2 === 0 }), 0.3);
    later(() => { const c = P(); burst(c.x, c.z, 5.5, 0xb8a4ff, 0xffffff, true); wave(c.x, c.z, 6, 0xffffff, 0.6, 2); for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; cut(c.x + Math.cos(a) * 3, c.z + Math.sin(a) * 3, 2.6, 0xc8b8ff, -a); } area(c.x, c.z, 5.6, 150, { kb: 12, fx: 0xf0ecff, stop: 0.08 }); shake(0.6); sfx('gong', { vol: 0.35, rate: 1.4 }); sfx('boom', { vol: 0.45 }); }, D);
  },
  // ---------------------------------------------------------- R
  haruto() {
    const k = 1 - G.hp / G.stats.maxHp, big = 1 + 1.3 * k; G.player.plant = 0.75; G.player.ghost = Math.max(G.player.ghost, 0.6); sfx('fire2', { vol: 0.4, rate: 0.8 }); run(0.4, () => { const c = P(); glint('f_aura', V(c.x, 1, c.z), 2.4 * big, 0xff6a2a, 0.08, { opacity: 0.6, grow: 0 }); streak(c.x + R(-0.6, 0.6), R(0.2, 1), c.z + R(-0.6, 0.6), 0, 1, 0, 0.2, 0xffb04a, 0.25, 6); });
    later(() => { const a = aimA(), x = P().x + Math.cos(a) * 1.6, z = P().z + Math.sin(a) * 1.6, r = (2.9 + 0.2 * T) * (1 + 0.25 * k); cut(x, z, r * 2, 0xff6a1f, -a, 0xffe8b0); fbPop('v_heavy', V(x, 0.4, z), r * 2.1, 0xff8a2a, { ground: true, fps: 58, frames: 40, rot: -a, glow: 0xffe0a0 }); burst(x, z, r, 0xff6a2a, 0xffe0a0, true); area(x, z, r, 130 * big, { kb: 11, fx: 0xffd0a0, stop: 0.1 }); shake(0.65); swish(0.7, 0.6); sfx('boom', { vol: 0.5 }); for (let i = 0; i < 10; i++) debris('rock', V(x, 0.1, z), V(R(-4, 4), R(3, 7), R(-4, 4)), R(0.1, 0.22), 0.9, { g: 16, spin: 10 }); }, 0.36);
  },
  nagi() {
    let j = boss(); if (j < 0) for (const i of around(12)) if (j < 0 || enemies.maxHp[i] > enemies.maxHp[j]) j = i; if (j < 0) return; const n = 3 + (T >= 2 ? 1 : 0); G.player.plant = 0.4;
    run(0.4 + n * 0.24, (_k, t) => { if (live(j)) { const e = at(j); glint('f_ring', e, 1.6 - 0.5 * Math.min(1, t * 3), 0xff5a3a, 0.06, { grow: 0 }); glint('f_flarefour', e, 0.8, 0xffb04a, 0.06, { grow: 0, rot: t * 2 }); } });
    beats(n, 0.24, () => {
      const x = P().x, z = P().z, a = live(j) ? Math.atan2(enemies.z[j] - z, enemies.x[j] - x) : aimA(), dx = Math.cos(a), dz = Math.sin(a), len = live(j) ? Math.hypot(enemies.x[j] - x, enemies.z[j] - z) + 3 : 10; G.player.yaw = Math.atan2(dx, dz); G.player.play('blast', 3.4, 0.2, true); G.player.vel.x -= dx * 1.5; G.player.vel.z -= dz * 1.5;
      fb('v_arrow', V(x + dx, 1.05, z + dz), 3.2, { add: true, color: 0xff9a3a, fps: 60, vel: V(dx * 40, 0, dz * 40), velAxis: true, bright: 1.4 }); beam(V(x + dx * 0.6, 1.05, z + dz * 0.6), V(x + dx * len, 1.0, z + dz * len), ['spark_07'], 0.16, 0xfff4d8, 0.2, { bright: 1.7 }); beam(V(x + dx * 0.6, 1.05, z + dz * 0.6), V(x + dx * len, 1.0, z + dz * len), ['spark_07'], 0.9, 0xff8a2a, 0.24, { opacity: 0.8 });
      sfx('knife2', { vol: 0.5, rate: 1.2 }); sfx('whoosh2', { vol: 0.4, rate: 1.7 }); shake(0.25); lane(x, z, a, len, 0.7, (i) => { hit(i, i === j ? 105 : 70, x, z, { kb: 4, fx: 0xffe0b0, stop: i === j ? 0.05 : 0 }); if (i === j) burst(enemies.x[i], enemies.z[i], 1.5, 0xff8a2a, 0xffe8c0); });
    }, 0.4);
  },
  yukino() {
    const r = 4.6 + 0.4 * T, D = 2.8; sfx('magic4', { vol: 0.5, rate: 1.3 }); decal(P(), r * 2, { color: 0xbfe8ff, grow: 0.3, life: D + 0.8, hold: D - 0.4, alpha: 0.5 });
    const c = P().clone(); run(D, (_k, t) => { flat(V(c.x, 0.4, c.z), 'twirl_02', r * 2, 0xd8f4ff, 0.06, { rz: -t * 2.4, alpha: 0.35, grow: 0 }); for (let i = 0; i < 3; i++) { const a = R(0, TAU), q = R(0.6, r); glint(i ? 'f_pearl' : 'star_06', V(c.x + Math.cos(a) * q, R(0.2, 2.6), c.z + Math.sin(a) * q), R(0.1, 0.26), 0xf0fbff, 0.6, { vel: V(-Math.sin(a) * 4, -0.6, Math.cos(a) * 4), grow: -0.2 }); } });
    beats(6, 0.45, (k) => { area(c.x, c.z, r, 24, { kb: 0.4, frost: 1.6, fx: 0xd8f4ff, sound: k % 2 === 0 }); fbPop('v_ring', V(c.x, 0.4, c.z), r * 1.8, 0x7fd0ff, { ground: true, fps: 52 }); for (let i = 0; i < 6; i++) { const a = R(0, TAU), q = R(0.8, r); debris('iceShard', V(c.x + Math.cos(a) * q, 0.1, c.z + Math.sin(a) * q), V(0, R(2, 4), 0), R(0.25, 0.5), 0.7, { g: 9, spin: 4 }); } sfx(['glass1', 'glass3'], { vol: 0.16, rate: 1.5 }); }, 0.15);
    later(() => { burst(c.x, c.z, r, 0x7fd0ff, 0xffffff, true); area(c.x, c.z, r, 40, { kb: 4, frost: 2.4, fx: 0xe8faff, stop: 0.05 }); for (let i = 0; i < 24; i++) { const a = R(0, TAU), q = R(0.5, r * 0.9); debris('iceShard', V(c.x + Math.cos(a) * q, 0.3, c.z + Math.sin(a) * q), V(Math.cos(a) * 3, R(3, 7), Math.sin(a) * 3), R(0.2, 0.55), 0.9, { g: 14, spin: 9 }); } sfx('glass2', { vol: 0.5 }); shake(0.35); }, D);
  },
  kuroha() {
    const n = 6 + T, last = new Set<number>(); G.player.ghost = Math.max(G.player.ghost, n * 0.17 + 0.3);
    beats(n, 0.17, (k) => {
      let j = nearestT(P().x, P().z, 10, last); if (j < 0) { last.clear(); j = nearestT(P().x, P().z, 10); } if (j < 0) return; last.add(j); const x = P().x, z = P().z, a = Math.atan2(enemies.z[j] - z, enemies.x[j] - x), q = enemies.rad[j] + 0.75, tx = enemies.x[j] + Math.cos(a) * q, tz = enemies.z[j] + Math.sin(a) * q;
      for (let i = 0; i < 4; i++) glint('smoke_04', V(x, R(0.3, 1.4), z), 0.9, 0x24345e, 0.35, { normal: true, vel: V(R(-1, 1), 0.6, R(-1, 1)), opacity: 0.7 }); streak((x + tx) / 2, 0.95, (z + tz) / 2, tx - x, 0, tz - z, 0.22, 0x9fb4ff, 0.18, Math.max(2, Math.hypot(tx - x, tz - z) * 4));
      P().x = tx; P().z = tz; G.player.yaw = Math.atan2(-Math.cos(a), -Math.sin(a)); G.player.play(['sw1', 'sw2', 'sw3'][k % 3], 2.6, 0.12, true); area(enemies.x[j], enemies.z[j], 1.9, 46, { kb: 1, fx: 0xc0d0ff, stop: 0.02 }); cut(enemies.x[j], enemies.z[j], 2.9, 0x4f6cff, R(0, 6), 0xd8e4ff); swish(1.3 + k * 0.05, 0.45);
    }, 0.05);
  },
  leaf() {
    beats(1 + (T >= 2 ? 1 : 0), 0.4, () => {
      const [x, z] = crowd(8, 3), s = V(P().x, 1.4, P().z), r = 3.2 + 0.3 * T, D = 5.6, b = ball(s, 0.28, 0xa86af0); sfx('whoosh2', { vol: 0.4 });
      run(0.5, (k) => { b.x = s.x + (x - s.x) * k; b.z = s.z + (z - s.z) * k; b.y = 1.4 - 1.1 * k + Math.sin(k * Math.PI) * 2.4; glint('f_pearl', V(b.x, b.y, b.z), 0.3, 0xc89aff, 0.25, { grow: -0.4 }); }, () => {
        stopFx(b); sfx('glass2', { vol: 0.45 }); sfx('bubble1', { vol: 0.5, rate: 0.7 }); burst(x, z, 2, 0x9a5af0, 0xf0e0ff); area(x, z, r, 25, { kb: 2, fx: 0xe0c0ff }); decal(V(x, 0, z), r * 2.1, { color: 0x6a3cb8, grow: 0.3, life: D, hold: D - 0.8, alpha: 0.5 });
        run(D - 0.3, (k, t) => { const g = Math.min(1, t * 3) * Math.min(1, (1 - k) * 6); for (let i = 0; i < 2; i++) if (Math.random() < 0.6) { const a = R(0, TAU), q = Math.sqrt(Math.random()) * r * 0.85; glint(Math.random() < 0.5 ? 'smoke_04' : 'smoke_07', V(x + Math.cos(a) * q, R(0.3, 1.1), z + Math.sin(a) * q), R(1.4, 2.4) * g, [0xa86af0, 0x7f48d0, 0xc89aff][(Math.random() * 3) | 0], R(0.7, 1.2), { normal: true, opacity: 0.8, vel: V(R(-0.3, 0.3), 0.35, R(-0.3, 0.3)), grow: 0.3, spin: R(-0.6, 0.6) }); } if (Math.random() < 0.12) { const a = R(0, TAU), q = R(0, r * 0.8); glint('f_ring', V(x + Math.cos(a) * q, 0.3, z + Math.sin(a) * q), R(0.2, 0.4), 0xf0d8ff, 0.7, { vel: V(0, 1.2, 0) }); } });
        beats(13, 0.4, (k) => area(x, z, r, 13, { kb: 0, slow: 0.7, fx: null, sound: k % 3 === 0 }), 0.2);
      });
    }, 0.2);
  },
  ren() {
    const w0 = [1.4, 2.1, 3.1], dm = [38, 52, 88];
    beats(3, 0.4, (k) => {
      G.player.play(['sw1', 'sw2', 'sw4'][k], [1.7, 1.7, 1.9][k], 0.3, true); later(() => {
        const a = aimA(), dx = Math.cos(a), dz = Math.sin(a), v = 14, w = w0[k] * (1 + 0.08 * T), seen = new Set<number>(); let x = P().x + dx * 0.5, z = P().z + dz * 0.5; const vel = V(dx * v, 0, dz * v), f = [fb('v_arc', V(x, 0.8, z), w * 2.7, { ground: true, color: 0x3fb0ff, fps: 22, start: 8, frames: 30, rot: -a - Math.PI / 2, vel }), fb('v_heavy', V(x, 0.7, z), w * 2.5, { ground: true, color: 0x8fdcff, fps: 24, start: 8, frames: 36, rot: -a, vel })];
        swish(1.1 - k * 0.15, 0.4 + k * 0.12); shake(0.12 + k * 0.14);
        run(0.75, (_q, _t, dt) => { x += dx * v * dt; z += dz * v * dt; for (let i = -2; i <= 2; i++) streak(x - dz * i * w * 0.4 - dx * Math.abs(i) * 0.25, 0.8, z + dx * i * w * 0.4 - dz * Math.abs(i) * 0.25, dx, 0, dz, 0.24, 0xd0f0ff, 0.14, 5, 0.8); for (const q of [-0.66, 0, 0.66]) enemies.query(x - dz * q * w, z + dx * q * w, w * 0.45, (j) => { if (seen.has(j)) return; seen.add(j); hit(j, dm[k], x - dx, z - dz, { kb: 3 + k * 3, fx: 0xd0ecff, stop: seen.size === 1 ? 0.03 + k * 0.02 : 0 }); if (seen.size < 8) slashHit(enemies.x[j], enemies.scale[j] * 0.55, enemies.z[j], 0x6fc8ff, 1.5 + k * 0.3); }); }, () => f.forEach((p) => stopFx(p)));
      }, 0.2);
    });
  },
  meri() {
    const n = 6 + T, tree = ['CommonTree_1', 'CommonTree_2', 'CommonTree_3', 'CommonTree_5'].filter((k) => assets.nature[k]); sfx('pop1', { vol: 0.5, rate: 0.8 });
    beats(n, 0.17, (k) => {
      const l = around(8, 16), j = l.length ? l[(Math.random() * l.length) | 0] : -1, x = j >= 0 ? enemies.x[j] : P().x + R(-4, 4), z = j >= 0 ? enemies.z[j] : P().z + R(-4, 4), nm = tree[k % Math.max(1, tree.length)], o = nm ? take(nm) : null, s = R(2.3, 3.0), yaw = R(0, TAU);
      flat(V(x, 0.05, z), 'magic_04', 2.6, 0xc8f05a, 0.3, { spin: 5, alpha: 0.8 }); later(() => {
        for (let i = 0; i < 5; i++) debris('rock', V(x, 0.1, z), V(R(-2.5, 2.5), R(3, 6), R(-2.5, 2.5)), R(0.08, 0.18), 0.8, { g: 15, spin: 9 }); for (let i = 0; i < 6; i++) glint('f_pollen', V(x, R(0.5, 1.8), z), R(0.25, 0.5), i % 2 ? 0xa8e04a : 0xf8ffb0, 0.9, { vel: V(R(-2, 2), R(0.5, 2.5), R(-2, 2)), g: 2, spin: R(-5, 5) }); fbPop('v_ring', V(x, 0.3, z), 3, 0x9fd83a, { ground: true, fps: 55 }); wave(x, z, 1.9, 0xc8f05a, 0.4); area(x, z, 1.9, 66, { kb: 7, stun: 0.7, fx: 0xe4ffb0, stop: 0.03 }); shake(0.22); sfx(['rock1', 'rock2'], { vol: 0.35, rate: 1.2 });
        run(1.5, (_q, t) => { if (!o) return; const g = outB(Math.min(1, t * 5)) * Math.min(1, (1.5 - t) * 4); o.position.set(x, 0, z); o.rotation.set(0, yaw, 0); o.scale.set(s * (0.6 + 0.4 * g), Math.max(0.01, s * g), s * (0.6 + 0.4 * g)); }, () => put(o));
      }, 0.22);
    }, 0.15);
  },
  jin() {
    G.buf.gold = Math.max(G.buf.gold, 1); G.buf.goldT = Math.max(G.buf.goldT, 8); const n = 14 + 3 * T; sfx('coin1', { vol: 0.6 });
    beats(n, 0.045, (k) => {
      const l = around(9, 14), j = l.length ? l[k % l.length] : -1, o = take('Coin'), s = V(P().x, 1.2, P().z), hits = new Set<number>(); let to = j, a = V(), b = V(), t = 0, left = 3; const next = (from: V3) => { a = from.clone(); b = live(to) ? at(to) : V(from.x + R(-4, 4), 0.6, from.z + R(-4, 4)); t = 0; }; next(s);
      every((dt) => {
        const d = Math.max(0.1, a.distanceTo(b)); t += dt * 17 / d; const q = Math.min(1, t), p = a.clone().lerp(b, q); p.y += Math.sin(q * Math.PI) * 0.4; if (o) { o.position.copy(p); o.scale.setScalar(0.5); o.rotation.set(G.t * 14 + k, G.t * 9, 0); } if (Math.random() < 0.6) streak(p.x, p.y, p.z, b.x - a.x, b.y - a.y, b.z - a.z, 0.16, 0xffd45a, 0.14, 5); if (q < 1) return false;
        if (live(to)) { hits.add(to); hit(to, 27, a.x, a.z, { kb: 2, fx: 0xfff0a0, sound: k % 3 === 0 }); fbPop('v_ring', p, 1.3, 0xffb82a, { fps: 70, frames: 40 }); sfx(['coin2', 'coinbit'], { vol: 0.18, gap: 0.05, jitter: 0.2 }); }
        const nx = nearestT(p.x, p.z, 5, hits); if (--left <= 0 || nx < 0) { stars(p.x, p.y, p.z, 0xffe07a, 3, 2); put(o); return true; } to = nx; next(p); return false;
      });
    }, 0.16);
  },
  pote() {
    const [x, z] = crowd(8, 3), r = 3.7 + 0.3 * T, s = V(P().x, 1.6, P().z), o = take('potato'); sfx('whoosh1', { vol: 0.5, rate: 0.7 }); decal(V(x, 0, z), r * 2, { ring: true, color: 0xffb04a, add: true, life: 0.8, alpha: 0.9 });
    run(0.72, (k) => { const px = s.x + (x - s.x) * k, pz = s.z + (z - s.z) * k, y = 1.6 - 0.9 * k + Math.sin(k * Math.PI) * 4.2; if (o) { o.position.set(px, y, pz); o.scale.setScalar(0.6 + 1.7 * k); o.rotation.set(k * 7, k * 5, 0.4); } glint('smoke_04', V(px, y, pz), 0.8, 0xfff0d8, 0.4, { normal: true, opacity: 0.5 }); }, () => {
      put(o); fb('Explosion02HD', V(x, 1.2, z), r * 1.7, { fps: 34, color: 0xffa040 }); fb('FireBall01', V(x, 0.8, z), r * 1.2, { add: true, fps: 60 }); burst(x, z, r, 0xff8a2a, 0xfff0b0, true); area(x, z, r, 165, { kb: 11, burn: 3, fx: 0xffe0a0, stop: 0.1 }); shake(0.75); sfx('boom', { vol: 0.7, rate: 0.9 }); sfx(['fire1', 'fire3'], { vol: 0.4 });
      for (let i = 0; i < 7; i++) { const c = take('potato'), a = i / 7 * TAU + R(-0.3, 0.3), v = R(2, 4), h = R(1.4, 2.6); run(0.8, (k) => { if (c) { c.position.set(x + Math.cos(a) * v * k, 0.3 + Math.sin(k * Math.PI) * h, z + Math.sin(a) * v * k); c.scale.setScalar(0.5 * Math.min(1, (1 - k) * 4) + 0.01); c.rotation.set(k * 12, k * 9, i); } }, () => { put(c); area(x + Math.cos(a) * v, z + Math.sin(a) * v, 1, 16, { kb: 2, fx: null, sound: false }); }); }
      for (let i = 0; i < 12; i++) glint('smoke_07', V(x + R(-r, r) * 0.6, R(0.3, 1.4), z + R(-r, r) * 0.6), R(1.2, 2.2), 0xfff4e0, R(0.8, 1.4), { normal: true, opacity: 0.5, vel: V(R(-0.6, 0.6), 1.4, R(-0.6, 0.6)), grow: 0.5 });
    });
  },
};
type V3 = THREE.Vector3;
function boss() { for (let i = 0; i < enemies.n; i++) if (enemies.boss[i] && live(i)) return i; return -1; }

// ------------------------------------------------------------ silhouettes of a hero, drawn from her picture
const shadeMat = new Map<string, THREE.MeshBasicMaterial>(); const quad = new THREE.PlaneGeometry(1, 1);
function shade(id: string, color: number) {
  let m = shadeMat.get(id); if (!m) { m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, color }); const t = m.map = new THREE.Texture(); t.colorSpace = THREE.SRGBColorSpace; imageUrl(`assets/chars/${id}_f.webp`, 0).then((u) => new THREE.ImageLoader().loadAsync(u)).then((i) => { t.image = i; t.needsUpdate = true; }).catch(() => {}); m.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', 'vec4 tx = texture2D( map, vMapUv ); float lum = dot( tx.rgb, vec3( .3, .6, .1 ) ); diffuseColor.rgb = mix( diffuseColor.rgb * .35, diffuseColor.rgb * 1.25, lum ); diffuseColor.a *= tx.a;'); }; shadeMat.set(id, m); }
  const o = new THREE.Mesh(quad, m); o.renderOrder = 4; o.userData.n = 'shade'; const g = new THREE.Group(); g.add(o); g.userData.n = 'shade'; scene.add(g); used.add(g);
  return { set(x: number, z: number, face: number, a: number) { const im = m!.map!.image as { width: number; height: number } | undefined, h = 1.75, w = im?.width ? h * im.width / im.height : 0.8; g.position.set(x, h / 2, z); g.scale.set(w * face, h, 1); m!.opacity = 0.85 * a; }, end() { used.delete(g); scene.remove(g); } };
}

/** The state of the hero's own skill for a fight. */
export function makeSig(id: string, star: number, was: SigState | null, cd: number): SigState {
  const d = SIG[id], tier = sigTier(star), mul = SIG_MUL[tier]; if (was && was.id === id) { was.tier = tier; was.slot.mul = mul; return was; }
  return { id, slot: { id: 'star', lv: 1, evo: false, inst: null, dmgDone: 0, active: 0, burst: 1, mul }, cd: cd < 0 ? d.cd * G.stats.cd : cd, cdMax: d.cd, dur: d.dur, casts: 0, tier };
}
export function doSig(s: SigState) { st = s; T = s.tier; DO[s.id]?.(); }
export function tickBuf(dt: number) { const b = G.buf; b.atkT = Math.max(0, b.atkT - dt); b.aspdT = Math.max(0, b.aspdT - dt); b.goldT = Math.max(0, b.goldT - dt); b.guardT = Math.max(0, b.guardT - dt); if (!b.goldT) b.gold = 0; }
