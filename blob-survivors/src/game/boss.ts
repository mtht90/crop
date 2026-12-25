import * as THREE from 'three';
import { enemies } from './enemies';
import { BOSS_KIT } from './data';
import { G } from './state';
import { ball, beam, fb, fbPop, glint, flat, decal, flash, shake, juice, debris, R, stopFx } from '../fx/fx';
import { sfx } from '../core/audio';
import { scene } from '../core/render';

/**
 * Boss brains. An attack is a windup (clip up to the blow, red markings on the ground), the blow, and a recovery.
 * Everything that is going to hurt a spot is a `Hazard`: it draws its own marking, tells the hero AI when and where to
 * get out of the way, and hits once when its time comes. Bullets, the whirlwind, charges and breath are handled on top.
 */
type Mode = 'chase' | 'windup' | 'act' | 'recover';
interface B {
  i: number; name: string; final: boolean; haste: number; age: number; rage: number; phase2: boolean; rank: number; color: number;
  mode: Mode; t: number; next: number; atk: string; prev: string; clip: string; hit: number; wt: number; rest: number; dx: number; dz: number; sx: number; sz: number; tx: number; tz: number; n: number; rep: number; tick: number; seq: Step[]; live: THREE.Mesh | null;
}
interface Step { t: number; fn: () => void }
const bosses: B[] = [];
/** Who an attack comes from (`i` -1: nobody any more, e.g. a bomb in the air). */
export interface Src { i: number; color: number }
/** `home`: turns after her (radians per second). `path`: flies a fixed course instead, drawn as a spinning blade. */
interface Bullet { x: number; y: number; z: number; vx: number; vz: number; life: number; dmg: number; core: any; r: number; home: number; color: number; puff: number; t: number; path?: (t: number) => [number, number] }
const bullets: Bullet[] = [];
let damagePlayer: (d: number, fx: number, fz: number) => void = () => {};
let summon: (k: number, x: number, z: number) => void = () => {};
const _p = new THREE.Vector3(); const RAGE_AT = 45;
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

// ------------------------------------------------------------------ ground markings
type Shape = 'circle' | 'line' | 'cone' | 'donut';
const SHAPES: Record<Shape, number> = { circle: 0, line: 1, cone: 2, donut: 3 };
interface Hazard { shape: Shape; x: number; z: number; r: number; dx: number; dz: number; w: number; t: number; wait: number; dmg: number; mesh: THREE.Mesh | null; hit?: () => void; bi: number; struck?: number; /** seconds the ground stays harmful afterwards */ stay?: number; tick?: number; tint?: number }
const hazards: Hazard[] = []; const BEAM_R = 9.5, BEAM_V = 0.8; const pool: THREE.Mesh[] = [];
const quad = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
function mark(): THREE.Mesh {
  const m = pool.pop() ?? new THREE.Mesh(quad, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    uniforms: { k: { value: 0 }, a: { value: 1 }, sh: { value: 0 }, hot: { value: 0 }, w: { value: 0.5 }, asp: { value: 1 }, col: { value: new THREE.Color() } },
    vertexShader: 'varying vec2 q; void main(){ q = vec2(position.x, position.z) * 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    // q: -1..1; lines run along +z (from -1 to 1), cones open toward +z
    fragmentShader: `varying vec2 q; uniform float k, a, w, asp, hot; uniform int sh; uniform vec3 col;
      void main(){ float d = length(q), e, f; 
        if (sh == 0) { e = 1.0 - d; f = step(d, k); }
        else if (sh == 1) { vec2 p = 1.0 - abs(q); e = min(p.x, p.y * asp); f = step(q.y * 0.5 + 0.5, k); }
        else if (sh == 2) { float an = abs(atan(q.x, q.y)); e = min(1.0 - d, (w - an) * max(d, 0.15)); f = step(d, k); }
        else { e = min(1.0 - d, d - w); f = step(d, w + (1.0 - w) * k); }
        if (e < 0.0) discard;
        float px = fwidth(e) * 1.5, edge = 1.0 - smoothstep(px * 1.0, px * 1.8, e), rim = (1.0 - smoothstep(px * 3.2, px * 4.6, e)) * (1.0 - edge), soft = 1.0 - smoothstep(0.0, 0.22, e);
        // dark outline, white line, then red that fills up; hot whitens it just before the blow
        float al = 0.5 + 0.24 * f + 0.14 * soft; vec3 c = mix(col, vec3(1.0, 0.5, 0.42), hot * 0.8); al = mix(al, 0.92, hot * 0.7);
        c = mix(c, vec3(1.0), rim); al = mix(al, 1.0, rim); c = mix(c, vec3(0.3, 0.0, 0.06), edge); al = mix(al, 0.85, edge); gl_FragColor = vec4(c, al * a); }`,
  }));
  m.renderOrder = 5; scene.add(m); return m;
}
/** The reach of an attack that goes on for a while (whirlwind, breath): a marking that moves with the boss until the attack ends. */
function live(b: B, sh: Shape, r: number, w: number) {
  const m = (b.live ??= mark()), u = (m.material as THREE.ShaderMaterial).uniforms; u.sh.value = SHAPES[sh]; u.w.value = w; u.asp.value = 1; u.k.value = 1; u.hot.value = 0; u.a.value = 0.85; u.col.value.set(0xe8102e);
  m.rotation.y = Math.atan2(b.dx, b.dz); m.position.set(enemies.x[b.i], 0.05, enemies.z[b.i]); m.scale.set(r * 2, 1, r * 2);
}
function unlive(b: B) { if (b.live) { scene.remove(b.live); pool.push(b.live); b.live = null; } }
function drop(h: Hazard) { if (h.mesh) { scene.remove(h.mesh); pool.push(h.mesh); h.mesh = null; } }
/** Something will hit this area in `wait` seconds. Lines: from (x,z) along (dx,dz), length r, half width w. Cones: half angle w. Donuts: safe inside w (share of r). */
export function hazard(b: Src, o: Partial<Hazard> & { shape: Shape; x: number; z: number; r: number; wait: number; dmg: number }): Hazard {
  const h: Hazard = { dx: 0, dz: 1, w: 0.5, t: 0, mesh: mark(), bi: b.i, ...o };
  const m = h.mesh!, u = (m.material as THREE.ShaderMaterial).uniforms; u.sh.value = SHAPES[h.shape]; u.w.value = h.w; u.asp.value = h.shape === 'line' ? h.r / (h.w * 2) : 1; u.k.value = 0; u.hot.value = 0; u.col.value.set(0xe8102e);
  m.rotation.y = Math.atan2(h.dx, h.dz); m.position.set(h.x, 0.035 + hazards.length % 8 * 0.002, h.z);
  if (h.shape === 'line') { m.scale.set(h.w * 2, 1, h.r); m.position.x += h.dx * h.r / 2; m.position.z += h.dz * h.r / 2; } else m.scale.set(h.r * 2, 1, h.r * 2);
  hazards.push(h); return h;
}
/** How deep (px, pz) sits inside: > 0 = will be hit. `m`: safety margin. Also gives the shortest way out. */
function inside(h: Hazard, px: number, pz: number, m = 0): number {
  const vx = px - h.x, vz = pz - h.z, L = Math.hypot(vx, vz);
  if (h.shape === 'circle') { _w.x = vx / (L || 1); _w.z = vz / (L || 1); if (!L) _w.x = 1; return h.r + m - L; }
  if (h.shape === 'donut') { const inn = h.w * h.r; _w.x = -vx / (L || 1); _w.z = -vz / (L || 1); if (h.r - L < L - inn) { _w.x *= -1; _w.z *= -1; } return Math.min(h.r + m - L, L - inn + m); }
  const f = vx * h.dx + vz * h.dz, s = vx * -h.dz + vz * h.dx, g = s >= 0 ? 1 : -1; _w.x = -h.dz * g; _w.z = h.dx * g;
  if (h.shape === 'line') return Math.min(h.w + m - Math.abs(s), f + m, h.r + m - f);
  if (L < 0.6) { _w.x = -h.dx; _w.z = -h.dz; return 0.6; }
  return Math.min(h.r + m - L, (h.w - Math.atan2(Math.abs(s), f)) * L + m);
}
const _w = { x: 0, z: 0 }, RED = new THREE.Color(0xe8102e);
/** The area lights up this long after the blow. */
const STRUCK = 0.2;

let onRage = () => {};
export function initBoss(dmg: typeof damagePlayer, sum: typeof summon, rage: () => void) {
  damagePlayer = dmg; summon = sum; onRage = rage;
  enemies.ctrl = (i, dt) => { const b = bosses.find((x) => x.i === i); if (!b) return false; return think(b, dt); };
}
export function addBoss(i: number, name: string, final: boolean, haste = 1, rank = 0) {
  const b: B = { i, name, final, haste, age: 0, rage: 0, phase2: false, rank, color: BOSS_KIT[name]?.color ?? 0xff5a7a, mode: 'act', t: 0, next: 1.4, atk: 'roar', prev: '', clip: 'attack', hit: 0.5, wt: 0, rest: 0.5, dx: 0, dz: 1, sx: 0, sz: 0, tx: 0, tz: 0, n: 0, rep: 0, tick: 0, seq: [], live: null };
  bosses.push(b); start(b, 'roar', enemies.has(i, 'roar', 'atk3', 'attack')); b.mode = 'act'; // the entrance
}
/** Takes back what enemy `i` had marked. */
export function dropHazards(i: number) { for (let j = hazards.length - 1; j >= 0; j--) if (hazards[j].bi === i && hazards[j].struck == null) { drop(hazards[j]); hazards.splice(j, 1); } }
/** The way out of harmful puddles at (px, pz). */
export function pools(px: number, pz: number, out: (x: number, z: number) => void) { for (const h of hazards) if (h.struck != null && h.stay! > 0 && inside(h, px, pz, 0.35) > 0) out(_w.x, _w.z); }
export function resetBoss() { for (const b of bosses) unlive(b); bosses.length = 0; for (const b of bullets) stopFx(b.core); bullets.length = 0; for (const h of hazards) drop(h); hazards.length = 0; }
export function bossList() { return bosses; }
/** For the test tools: make the boss use one attack right away. */
export function forceAttack(atk: string) { const b = bosses[0]; if (b) start(b, atk); }

const _th = { x: 0, z: 0 };
/** The way out of something about to land on (px, pz) within `soon` seconds, or null when nothing threatens that spot. */
export function threat(px: number, pz: number, soon = 0.34): { x: number; z: number } | null {
  const out = (x: number, z: number) => { const L = Math.hypot(x, z) || 1; _th.x = x / L; _th.z = z / L; return _th; };
  for (const h of hazards) if (h.struck == null && h.wait - h.t < soon && inside(h, px, pz, 0.15) > 0) return out(_w.x, _w.z);
  for (const b of bosses) {
    if (b.mode !== 'act') continue; const i = b.i, vx = px - enemies.x[i], vz = pz - enemies.z[i], L = Math.hypot(vx, vz) || 1;
    if (b.atk === 'charge') { const f = vx * b.dx + vz * b.dz, s = vx * -b.dz + vz * b.dx; if (f > -0.5 && f < 5.5 * soon / 0.34 && Math.abs(s) < enemies.rad[i] + 0.7) return s >= 0 ? out(-b.dz, b.dx) : out(b.dz, -b.dx); }
    if (b.atk === 'spin' && L < enemies.rad[i] + 1.5 + soon) return out(vx, vz);
    if (b.atk === 'beams' && L < BEAM_R) for (let k = 0; k < b.rep; k++) { const an = b.wt + k / b.rep * 6.283, bx = Math.sin(an), bz = Math.cos(an), f = vx * bx + vz * bz, s = vx * bz - vz * bx; if (f > 0 && s * b.n > -0.5 && s * b.n < 0.75 + L * BEAM_V * soon) return out(-bz * b.n, bx * b.n); }
    if (b.atk === 'breath' && L < 8.5 && vx * b.dx + vz * b.dz > L * 0.86) { const s = vx * -b.dz + vz * b.dx; return s >= 0 ? out(-b.dz, b.dx) : out(b.dz, -b.dx); }
  }
  for (const b of bullets) {
    const vx = px - b.x, vz = pz - b.z, sp = Math.hypot(b.vx, b.vz) || 1, f = (vx * b.vx + vz * b.vz) / sp, s = (vx * -b.vz + vz * b.vx) / sp;
    if (f > 0 && f < sp * soon && Math.abs(s) < 0.62) return s >= 0 ? out(-b.vz, b.vx) : out(b.vz, -b.vx);
  }
  return null;
}

// ------------------------------------------------------------------ attacks
/** clip choices (first one the model has), windup seconds, recovery seconds, reach the boss wants before using it */
const ATK: Record<string, { clips: string[]; wt: number; rest: number; max: number; min?: number }> = {
  slam: { clips: ['attack', 'atk3'], wt: 0.95, rest: 0.75, max: 4.4 }, leap: { clips: ['atk3', 'attack', 'atk2'], wt: 1.0, rest: 0.8, max: 14, min: 2.5 },
  sweep: { clips: ['atk2', 'attack'], wt: 0.8, rest: 0.6, max: 4.2 }, combo: { clips: ['atk2', 'attack'], wt: 0.7, rest: 0.7, max: 4.2 },
  charge: { clips: ['atk2', 'attack'], wt: 0.75, rest: 0.55, max: 14, min: 2.5 }, spin: { clips: ['spin', 'atk2', 'attack'], wt: 0.8, rest: 0.8, max: 7 },
  fissure: { clips: ['attack', 'atk3'], wt: 0.95, rest: 0.8, max: 12 }, rain: { clips: ['roar', 'atk3', 'attack'], wt: 0.7, rest: 0.7, max: 16 },
  ring: { clips: ['roar', 'atk3', 'attack'], wt: 0.7, rest: 0.6, max: 12 }, spiral: { clips: ['roar', 'atk3', 'attack'], wt: 0.7, rest: 0.6, max: 12 }, fan: { clips: ['atk2', 'attack'], wt: 0.65, rest: 0.6, max: 13 },
  quake: { clips: ['atk3', 'attack'], wt: 1.1, rest: 0.9, max: 9 }, beam: { clips: ['breath', 'atk3', 'attack'], wt: 1.0, rest: 0.7, max: 13 },
  breath: { clips: ['breath', 'atk3', 'attack'], wt: 0.85, rest: 0.7, max: 8 }, summon: { clips: ['roar', 'atk3', 'attack'], wt: 0.8, rest: 0.6, max: 20 }, roar: { clips: ['roar', 'atk3', 'attack'], wt: 0, rest: 0.4, max: 99 },
  cross: { clips: ['atk2', 'attack'], wt: 0.95, rest: 0.7, max: 12 }, stripes: { clips: ['atk3', 'attack'], wt: 0.95, rest: 0.8, max: 14 }, bolts: { clips: ['roar', 'atk3', 'attack'], wt: 0.65, rest: 0.7, max: 16 },
  meteor: { clips: ['roar', 'atk3', 'attack'], wt: 0.7, rest: 0.8, max: 16 }, coil: { clips: ['atk3', 'attack'], wt: 0.75, rest: 0.8, max: 9 }, pools: { clips: ['atk2', 'attack'], wt: 0.7, rest: 0.6, max: 12 },
  boomer: { clips: ['atk2', 'attack'], wt: 0.75, rest: 0.7, max: 12, min: 1.5 }, wisp: { clips: ['roar', 'atk3', 'attack'], wt: 0.75, rest: 0.6, max: 14 }, wall: { clips: ['atk3', 'attack'], wt: 0.8, rest: 0.7, max: 14 },
  vortex: { clips: ['roar', 'atk3', 'attack'], wt: 0.6, rest: 0.9, max: 10 }, beams: { clips: ['breath', 'roar', 'atk3', 'attack'], wt: 1.0, rest: 0.8, max: 9 }, burrow: { clips: ['atk3', 'attack'], wt: 0.6, rest: 0.8, max: 16 },
  blink: { clips: ['roar', 'atk3', 'attack'], wt: 0.45, rest: 0.3, max: 16, min: 2 }, hop: { clips: ['atk3', 'attack', 'atk2'], wt: 0.65, rest: 0.8, max: 12, min: 1.5 },
};
function start(b: B, atk: string, clip?: string) {
  const i = b.i, a = ATK[atk]; b.prev = b.atk; b.atk = atk; b.mode = 'windup'; b.t = 0; b.n = 0; b.rep = 0; b.tick = 0; b.seq.length = 0; b.sx = enemies.x[i]; b.sz = enemies.z[i];
  const px = G.player.pos.x, pz = G.player.pos.z, L = Math.hypot(px - b.sx, pz - b.sz) || 1; b.dx = (px - b.sx) / L; b.dz = (pz - b.sz) / L;
  b.clip = clip ?? enemies.has(i, ...a.clips); const c = enemies.clipOf(i, b.clip)!; b.hit = c.hit; b.wt = a.wt / Math.min(1.35, 0.85 + b.haste * 0.15); b.rest = Math.max(a.rest / Math.min(1.4, b.haste), 0.4);
  enemies.act[i] = b.clip; enemies.atk[i] = 0.001; enemies.hurt[i] = 0; const s = enemies.scale[i], D = enemies.dmg[i], x = b.sx, z = b.sz, k = Math.max(0.8, s / 2.7);
  // ---- markings
  if (atk === 'slam') hazard(b, { shape: 'circle', x: x + b.dx * k, z: z + b.dz * k, r: 3.3 * k, wait: b.wt, dmg: D * 1.3, hit: () => crash(b, x + b.dx * k, z + b.dz * k, 3.3 * k) });
  if (atk === 'leap') { const far = Math.min(L, 11); b.tx = x + b.dx * far; b.tz = z + b.dz * far; b.wt += 0.35; hazard(b, { shape: 'circle', x: b.tx, z: b.tz, r: 3.1 * k, wait: b.wt, dmg: D * 1.4, hit: () => crash(b, b.tx, b.tz, 3.1 * k) }); }
  if (atk === 'hop') { const far = Math.min(L, 5.5); b.tx = x + b.dx * far; b.tz = z + b.dz * far; b.wt += 0.2; hazard(b, { shape: 'circle', x: b.tx, z: b.tz, r: 2.5 * k, wait: b.wt, dmg: D * 1.1, hit: () => crash(b, b.tx, b.tz, 2.5 * k) }); }
  if (atk === 'cross') for (let j = 0; j < (b.phase2 ? 3 : 2); j++) j ? b.seq.push({ t: 0.12 + (j - 1) * 0.55, fn: () => cut(b, j, 0.75) }) : cut(b, 0, b.wt);
  if (atk === 'stripes') for (let j = -4; j <= 4; j++) { const odd = Math.abs(j) % 2, sx = px - b.dz * j * 2.1, sz = pz + b.dx * j * 2.1, go = (wait: number) => hazard(b, { shape: 'line', x: sx - b.dx * 9, z: sz - b.dz * 9, r: 18, dx: b.dx, dz: b.dz, w: 1.0, wait, dmg: D * 1.15, hit: () => row(b, sx, sz, b.dx, b.dz) }); if (odd) b.seq.push({ t: 0.1, fn: () => go(0.8) }); else go(b.wt); }
  if (atk === 'beams') { b.rep = b.phase2 || b.rank > 1 ? 3 : 2; b.n = Math.random() < 0.5 ? 1 : -1; const a0 = Math.atan2(b.dx, b.dz) - b.n * Math.PI / b.rep; b.tx = a0; for (let j = 0; j < b.rep; j++) { const an = a0 + j / b.rep * 6.283; hazard(b, { shape: 'line', x, z, r: BEAM_R, dx: Math.sin(an), dz: Math.cos(an), w: 0.55, wait: b.wt, dmg: 0 }); } }
  if (atk === 'vortex') hazard(b, { shape: 'circle', x, z, r: 4.4, wait: b.wt + 1.7, dmg: D * 1.5, hit: () => crash(b, x, z, 4.4) });
  if (atk === 'sweep' || atk === 'combo') cone(b, b.wt, 4.2 * k, 1.25, D * 1.15);
  if (atk === 'charge') hazard(b, { shape: 'line', x, z, r: 10, dx: b.dx, dz: b.dz, w: enemies.rad[i] + 0.3, wait: b.wt, dmg: 0 });
  if (atk === 'spin') hazard(b, { shape: 'circle', x, z, r: enemies.rad[i] + 1.5, wait: b.wt, dmg: 0 });
  if (atk === 'fissure') { const n = b.phase2 || b.rank > 1 ? 5 : 3; for (let j = 0; j < n; j++) { const an = Math.atan2(b.dx, b.dz) + (j - (n - 1) / 2) * 0.42, dx = Math.sin(an), dz = Math.cos(an); hazard(b, { shape: 'line', x: x + dx * 0.8, z: z + dz * 0.8, r: 10, dx, dz, w: 0.62, wait: b.wt, dmg: D * 1.15, hit: () => fissure(b, x + dx, z + dz, dx, dz) }); } }
  if (atk === 'quake') { hazard(b, { shape: 'circle', x, z, r: 2.9 * k, wait: b.wt, dmg: D * 1.3, hit: () => crash(b, x, z, 2.9 * k) }); for (let j = 1; j <= (b.phase2 ? 3 : 2); j++) { const r = (2.9 + j * 2.3) * k; b.seq.push({ t: (j - 1) * 0.42, fn: () => hazard(b, { shape: 'donut', x, z, r, w: (r - 2.3 * k) / r, wait: 0.75, dmg: D * 1.1, hit: () => wave(b, x, z, r - 1.15 * k) }) }); } }
  if (atk === 'beam') hazard(b, { shape: 'line', x: x + b.dx * 0.8, z: z + b.dz * 0.8, r: 13, dx: b.dx, dz: b.dz, w: 0.95 * k, wait: b.wt, dmg: D * 1.4, hit: () => ray(b, 0.95 * k) });
  if (atk === 'breath') hazard(b, { shape: 'cone', x, z, r: 8, dx: b.dx, dz: b.dz, w: 0.5, wait: b.wt, dmg: 0 });
  if (atk !== 'roar') { flash(_p.set(x, s * 0.7, z), b.color, 5, 0.35, 7); glint('f_flarefour', _p.set(x + b.dx * 0.6, s * 0.85, z + b.dz * 0.6), 1.7, b.color, 0.35, { grow: 0.5 }); sfx(['roar1', 'roar2', 'roar3'], { vol: 0.4, gap: 0.3, rate: b.final ? 0.8 : R(0.9, 1.1) }); }
}
function cone(b: B, wait: number, r: number, w: number, dmg: number) {
  const x = enemies.x[b.i], z = enemies.z[b.i], dx = b.dx, dz = b.dz;
  hazard(b, { shape: 'cone', x, z, r, dx, dz, w, wait, dmg, hit: () => {
    const an = Math.atan2(dx, dz); fbPop(b.rep % 2 ? 'v_heavy' : 'v_arc', _p.set(x + dx * r * 0.45, 0.7, z + dz * r * 0.45), r * 1.5, b.color, { ground: true, rot: -an + Math.PI, fps: 70 });
    for (let j = 0; j < 7; j++) { const q = an + R(-w, w); glint('dirt_0' + (1 + (j % 3)), _p.set(x + Math.sin(q) * r * 0.7, 0.3, z + Math.cos(q) * r * 0.7), R(0.6, 1.1), 0xd8c8c0, 0.5, { normal: true, vel: v3(Math.sin(q) * 4, R(2, 4), Math.cos(q) * 4), g: 12, opacity: 0.6 }); }
    shake(0.3); sfx(['blade1', 'blade2', 'blade3'], { vol: 0.5, rate: 0.75 }); sfx('whoosh1', { vol: 0.5, rate: 0.7 });
  } });
}
/** The ground gives way: impact of slams, leaps and quakes. */
function crash(b: B, x: number, z: number, r: number) {
  const i = b.i; enemies.squash[i] = 0.8;
  decal(_p.set(x, 0, z), r * 2.5, { ring: true, color: b.color, add: true, life: 0.55, alpha: 1.5 }); fbPop('v_ring', _p.set(x, 0.15, z), r * 2.1, b.color, { ground: true, fps: 55 });
  decal(_p.set(x, 0, z), r * 1.6, { color: 0x4a3040, grow: 0.06, life: 3, hold: 1.6, alpha: 0.5 });
  for (let k = 0; k < 9; k++) { const a = R(0, 6.28); glint('dirt_0' + (1 + (k % 3)), _p.set(x + Math.cos(a) * r * 0.4, 0.3, z + Math.sin(a) * r * 0.4), R(0.8, 1.5), 0xd8c0c8, 0.6, { normal: true, vel: v3(Math.cos(a) * 5, R(3, 6), Math.sin(a) * 5), g: 14, opacity: 0.7 }); }
  for (let k = 0; k < 5; k++) { const a = R(0, 6.28); debris('rock', v3(x + Math.cos(a) * r * 0.5, 0.2, z + Math.sin(a) * r * 0.5), v3(Math.cos(a) * 3, R(4, 7), Math.sin(a) * 3), R(0.12, 0.26), 0.9); }
  shake(0.55); sfx('stomp', { vol: 0.7 }); sfx(['rock1', 'rock2'], { vol: 0.5 });
  if (b.phase2 && (b.atk === 'slam' || b.atk === 'leap')) ring(b, b.rank > 1 ? 12 : 9, 0.4, x, z);
}
function wave(b: B, x: number, z: number, r: number) {
  const n = Math.round(r * 5); for (let k = 0; k < n; k++) { const a = k / n * 6.283; glint('dirt_0' + (1 + (k % 3)), _p.set(x + Math.cos(a) * r, 0.2, z + Math.sin(a) * r), R(0.9, 1.4), 0xe0ccc4, 0.5, { normal: true, vel: v3(0, R(3, 5), 0), g: 12, opacity: 0.65 }); if (k % 3 === 0) debris('rock', v3(x + Math.cos(a) * r, 0.1, z + Math.sin(a) * r), v3(R(-1, 1), R(3, 6), R(-1, 1)), R(0.12, 0.24), 0.7); }
  decal(_p.set(x, 0, z), r * 2.6, { ring: true, color: b.color, add: true, life: 0.4, alpha: 1.2 }); shake(0.35); sfx(['rock1', 'rock2'], { vol: 0.5, rate: 0.8 });
}
/** Spikes race outward along a line. */
function fissure(b: B, x: number, z: number, dx: number, dz: number) {
  for (let k = 0; k < 7; k++) b.seq.push({ t: b.t + k * 0.035, fn: () => { const q = v3(x + dx * k * 1.35, 0, z + dz * k * 1.35); fb('impact07', q.clone().setY(0.7), 2, { color: b.color, fps: 70, frames: 40 }); debris('rock', q.clone().setY(0.1), v3(R(-1, 1), R(4, 7), R(-1, 1)), R(0.16, 0.34), 0.8); if (k % 2) decal(q, 1.8, { color: 0x4a3040, grow: 0.05, life: 2, hold: 1, alpha: 0.5 }); } });
  shake(0.45); sfx('stomp', { vol: 0.6 }); sfx(['rock1', 'rock2'], { vol: 0.5, gap: 0.05 });
}
function ray(b: B, w: number) {
  const i = b.i, y = enemies.scale[i] * 0.5, x = enemies.x[i] + b.dx, z = enemies.z[i] + b.dz;
  for (let k = 0; k < 12; k++) b.seq.push({ t: b.t + k * 0.012, fn: () => { const q = v3(x + b.dx * k * 1.05, y * (1 - k / 16) + 0.3, z + b.dz * k * 1.05); fb('v_energy', q, w * 2.6, { color: b.color, fps: 75, frames: 44 }); glint('f_flarefour', q, w * 2, b.color, 0.3, { grow: 0.4 }); if (k % 2) decal(q, w * 2.4, { color: 0x3a2434, grow: 0.05, life: 2, hold: 1, alpha: 0.5 }); } });
  flash(_p.set(x + b.dx * 3, 1.5, z + b.dz * 3), b.color, 14, 0.35, 12); shake(0.5); sfx('thunder', { vol: 0.45, rate: 0.8 }); sfx('spell2', { vol: 0.5, rate: 0.7 });
}
export function shoot(b: Src, a: number, sp: number, x = enemies.x[b.i], z = enemies.z[b.i], o: { dmg?: number; r?: number; size?: number; life?: number; home?: number; path?: Bullet['path'] } = {}) {
  if (bullets.length > 90) return; bullets.push({ x, y: 1.0, z, vx: Math.sin(a) * sp, vz: Math.cos(a) * sp, life: o.life ?? 4.2, dmg: o.dmg ?? enemies.dmg[b.i] * 0.55, r: o.r ?? 0.32, home: o.home ?? 0, color: b.color, puff: 0, t: 0, path: o.path, core: o.path ? null : ball(_p.set(x, 1, z), o.size ?? 0.27, 0xff1f3d, true) });
}
function ring(b: B, n: number, off = 0, x = enemies.x[b.i], z = enemies.z[b.i]) {
  const base = Math.random() * 6.28; for (let k = 0; k < n; k++) shoot(b, base + k / n * 6.283 + off, b.final ? 5.2 : 4.4, x, z);
  glint('f_ring', _p.set(x, 1, z), 3, b.color, 0.35, { grow: 1.5 }); sfx('magic2', { vol: 0.35, gap: 0.2 });
}
/** Rocks (or fireballs) come down on marked spots, the first on her, the others around her. */
function rock(b: B, first: boolean) {
  const p = G.player.pos, a = R(0, 6.28), d = first ? 0 : R(1.5, 5), x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, fire = b.color === 0xff7a20;
  if (Math.hypot(x, z) > 23) return;
  hazard(b, { shape: 'circle', x, z, r: 1.55, wait: 1.0, dmg: enemies.dmg[b.i] * 1.05, hit: () => { fb(fire ? 'Explosion02HD' : 'impact07', v3(x, 0.8, z), 3, { color: b.color, fps: fire ? 40 : 70 }); decal(_p.set(x, 0, z), 3.6, { ring: true, color: b.color, add: true, life: 0.4, alpha: 1.2 }); if (!fire) for (let k = 0; k < 4; k++) debris('rock', v3(x, 0.3, z), v3(R(-3, 3), R(3, 6), R(-3, 3)), R(0.12, 0.25), 0.8); shake(0.25); sfx(fire ? 'boom' : 'rock1', { vol: 0.4, gap: 0.06 }); } });
  if (fire) fb('FireBall01', v3(x + 2.4, 9, z - 2.4), 1.9, { loop: true, life: 1.0, frames: 40, fps: 40, vel: v3(-2.4, -8.6, 2.4), color: b.color }); else debris('rock', v3(x, 14, z), v3(0, -4, 0), 0.75, 1.0, { g: 19.4, bounce: 0, spin: 5 });
}

/** Two crossing cuts through where she stands, turned a little more each time. */
function cut(b: B, j: number, wait: number) {
  const p = G.player.pos, x = p.x, z = p.z, a0 = Math.atan2(b.dx, b.dz) + (j % 2 ? 0 : Math.PI / 4);
  for (const a of [a0, a0 + Math.PI / 2]) { const dx = Math.sin(a), dz = Math.cos(a); hazard(b, { shape: 'line', x: x - dx * 6, z: z - dz * 6, r: 12, dx, dz, w: 0.55, wait, dmg: enemies.dmg[b.i] * 1.1, hit: () => {
    const A = v3(x - dx * 6.4, 0.9, z - dz * 6.4), Z = v3(x + dx * 6.4, 0.9, z + dz * 6.4); beam(A, Z, ['spark_07'], 1.5, b.color, 0.3, { opacity: 0.9 }); beam(A, Z, ['spark_07'], 0.5, 0xffffff, 0.24, { bright: 1.6 });
    fbPop('v_slash_hit', _p.set(x, 0.9, z), 3, b.color, { rot: a }); shake(0.25); sfx(['blade1', 'blade2', 'blade3'], { vol: 0.45, rate: 0.9, gap: 0.05 }); } }); }
}
/** Blasts along a whole line at once. */
function row(b: B, x: number, z: number, dx: number, dz: number) {
  for (let k = -3; k <= 3; k++) { const qx = x + dx * k * 2.4, qz = z + dz * k * 2.4; if (Math.hypot(qx, qz) > 24) continue; fb('impact07', v3(qx, 0.7, qz), 2.1, { color: b.color, fps: 70, frames: 40 }); if (k % 2 === 0) debris('rock', v3(qx, 0.1, qz), v3(R(-1, 1), R(4, 6), R(-1, 1)), R(0.12, 0.26), 0.8); }
  shake(0.25); sfx(['rock1', 'rock2'], { vol: 0.4, gap: 0.05 });
}
/** Lightning on the spot she was standing on a moment ago. */
function strike(b: B) {
  const p = G.player.pos, x = p.x + R(-0.3, 0.3), z = p.z + R(-0.3, 0.3);
  hazard(b, { shape: 'circle', x, z, r: 1.35, wait: 0.75, dmg: enemies.dmg[b.i] * 0.95, hit: () => {
    let a = v3(x + R(-1, 1), 11, z + R(-1, 1)); for (let k = 1; k <= 5; k++) { const q = k === 5 ? v3(x, 0.1, z) : v3(x + R(-0.7, 0.7), 11 - k * 2.2, z + R(-0.7, 0.7)); beam(a, q, ['spark_07'], 1.6, b.color, 0.24, { flick: 0.05, opacity: 0.8 }); beam(a, q, ['spark_07'], 0.45, 0xffffff, 0.2, { flick: 0.03, bright: 1.8 }); a = q; }
    fbPop('v_energy', _p.set(x, 0.6, z), 2.6, b.color, { fps: 70, frames: 40 }); decal(_p.set(x, 0, z), 3, { ring: true, color: b.color, add: true, life: 0.35, alpha: 1.3 }); flash(_p.set(x, 1.5, z), b.color, 8, 0.2, 8); shake(0.2); sfx('thunder', { vol: 0.3, rate: 1.3, gap: 0.08 }); } });
}
/** One huge rock, or a ball of fire. */
function meteor(b: B) {
  const p = G.player.pos, x = p.x, z = p.z, fire = b.color === 0xff7a20, T = 1.7, r = 4;
  hazard(b, { shape: 'circle', x, z, r, wait: T, dmg: enemies.dmg[b.i] * 1.6, hit: () => { fb(fire ? 'Explosion02HD' : 'impact07', v3(x, 1.6, z), 7, { color: b.color, fps: fire ? 34 : 55 }); crash(b, x, z, r); shake(0.8); flash(_p.set(x, 2, z), b.color, 16, 0.4, 14); sfx('boom', { vol: 0.6, rate: 0.7 }); if (b.phase2 || b.rank > 1) ring(b, 12, 0, x, z); } });
  if (fire) { fb('FireBall01', v3(x + 5, 17, z - 5), 5, { loop: true, life: T, frames: 40, fps: 40, vel: v3(-5 / T, -16 / T, 5 / T), color: b.color }); fb('FireBall01', v3(x + 6, 19.5, z - 6), 3.6, { loop: true, life: T, frames: 40, fps: 40, vel: v3(-6 / T, -17.5 / T, 6 / T), color: b.color }); }
  else debris('rock', v3(x, 20, z), v3(0, -20 / T, 0), 2.4, T * 1.6, { g: 0, bounce: 0, spin: 3, onEnd: () => {} });
}
/** Blobs that burst and leave a puddle. */
function blob(b: B, k: number) {
  const p = G.player.pos, a = R(0, 6.28), d = k ? R(1.8, 4.5) : 0, x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d, ex = enemies.x[b.i], ez = enemies.z[b.i], T = 0.95; if (Math.hypot(x, z) > 23) return;
  const c = ball(v3(ex, 1.5, ez), 0.34, b.color, true); for (let q = 1; q <= 19; q++) b.seq.push({ t: b.t + q / 20 * T, fn: () => { const u = q / 20; c.x = ex + (x - ex) * u; c.z = ez + (z - ez) * u; c.y = 1.5 * (1 - u) + Math.sin(u * Math.PI) * 3.4; } });
  c.life = T; hazard({ i: b.i, color: b.color }, { shape: 'circle', x, z, r: 1.7, wait: T, dmg: enemies.dmg[b.i] * 0.9, stay: 5, tint: b.color, hit: () => { stopFx(c); fbPop('v_magic', _p.set(x, 0.6, z), 3, b.color, { fps: 60, frames: 40 }); sfx('magic2', { vol: 0.25, gap: 0.08, rate: 0.7 }); } });
}
/** A wall of shots with one gap in it comes across the field. */
function wall(b: B) {
  const N = 15, gap = 3 + ((Math.random() * (N - 8)) | 0), a = Math.atan2(b.dx, b.dz), x = enemies.x[b.i], z = enemies.z[b.i];
  for (let k = 0; k < N; k++) { if (k >= gap && k < gap + 3) continue; const o = (k - (N - 1) / 2) * 1.05; shoot(b, a, 4.8, x - b.dz * o, z + b.dx * o); } sfx('magic2', { vol: 0.4, rate: 0.7 });
}
/** Two big blades fly out in an arc and come back. */
function boomerang(b: B) {
  const i = b.i, x = enemies.x[i], z = enemies.z[i], D = 8.5, T = 1.9, { dx, dz } = b;
  for (const s of b.phase2 || b.rank > 1 ? [1, -1, 0] : [1, -1]) shoot(b, 0, 0, x, z, { dmg: enemies.dmg[i] * 0.95, r: 0.75, life: T, path: (t) => { const u = Math.min(1, t / T), f = Math.sin(u * Math.PI) * (s ? D : D + 1.5), w = Math.sin(u * Math.PI * 2) * 3.4 * s; return [x + dx * f - dz * w, z + dz * f + dx * w]; } });
  sfx(['whoosh1', 'whoosh2'], { vol: 0.5, rate: 0.7 });
}

// ------------------------------------------------------------------ the brain
function think(b: B, dt: number) {
  const i = b.i, px = G.player.pos.x, pz = G.player.pos.z, dx = px - enemies.x[i], dz = pz - enemies.z[i], d = Math.hypot(dx, dz) || 1;
  // a fight that drags on makes the boss furious: more damage and speed every 10 s after RAGE_AT, so weak attack cannot win by patience
  b.age += dt; const rage = Math.max(0, Math.floor((b.age - RAGE_AT) / 10) + 1);
  if (rage > b.rage) { b.rage = rage; enemies.dmg[i] *= 1.35; enemies.spd[i] *= 1.12; b.haste *= 1.15; enemies.flash[i] = 1; glint('f_nova', _p.set(enemies.x[i], 1.5, enemies.z[i]), 5, 0xff4040, 0.4, { grow: 0.8 }); if (rage === 1) { onRage(); sfx('roar1', { vol: 0.7 }); } }
  b.t += dt; if (b.live && (b.mode !== 'act' || (b.atk !== 'spin' && b.atk !== 'breath'))) unlive(b);
  const slow = 1 - Math.min(0.6, enemies.frost[i] * 0.5), sp = enemies.spd[i] * (b.phase2 ? 1.2 : 1) * slow;
  const face = (tx: number, tz: number, k = 6) => { let dy = Math.atan2(tx, tz) - enemies.yaw[i]; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); enemies.yaw[i] += dy * Math.min(1, dt * k); };
  const clip = enemies.clipOf(i, b.clip)!;
  for (let k = b.seq.length - 1; k >= 0; k--) if (b.mode !== 'windup' && b.t >= b.seq[k].t) { const f = b.seq[k].fn; b.seq.splice(k, 1); f(); }
  if (b.mode === 'chase') {
    if (!b.phase2 && enemies.hp[i] < enemies.maxHp[i] * 0.5) { // second wind
      b.phase2 = true; b.next = 0.5; enemies.flash[i] = 1; start(b, 'roar'); b.mode = 'act'; sfx(['roar1', 'roar2', 'roar3'], { vol: 0.6 }); shake(0.4); glint('f_nova', _p.set(enemies.x[i], 1.5, enemies.z[i]), 6, b.color, 0.4, { grow: 0.8 }); decal(_p.set(enemies.x[i], 0, enemies.z[i]), 9, { ring: true, color: b.color, add: true, life: 0.7, alpha: 1.4 }); return true;
    }
    if (d > enemies.rad[i] + 0.6) { enemies.x[i] += (dx / d) * sp * dt; enemies.z[i] += (dz / d) * sp * dt; enemies.phase[i] += sp * dt; }
    enemies.atk[i] = 0; face(dx, dz); b.next -= dt;
    if (b.next <= 0) {
      const kit = BOSS_KIT[b.name]?.atk ?? ['slam', 'charge'], late = BOSS_KIT[b.name]?.late ?? [];
      const all = b.phase2 || b.rank > 1 ? [...kit, ...late] : kit; const ok = all.filter((a) => d <= ATK[a].max && d >= (ATK[a].min ?? 0)), fresh = ok.filter((a) => a !== b.atk && a !== b.prev), from = fresh.length ? fresh : ok;
      if (from.length) start(b, from[(Math.random() * from.length) | 0]); else if (b.next < -2.5) start(b, 'charge');
    }
    return true;
  }
  if (b.mode === 'windup') {
    const u = Math.min(1, b.t / b.wt); const jump = b.atk === 'leap' || b.atk === 'hop'; if (jump || b.atk === 'slam' || b.atk === 'quake' || b.atk === 'rain' || b.atk === 'ring' || b.atk === 'spiral' || b.atk === 'summon') face(jump ? b.dx : dx, jump ? b.dz : dz, 5); else face(b.dx, b.dz, 12);
    // anticipation: quickly into the raised pose, hold it, then the blow in the last moment
    enemies.atk[i] = Math.max(0.001, b.hit * (u < 0.55 ? 0.72 * (1 - (1 - u / 0.55) ** 2) : u < 0.84 ? 0.72 + 0.06 * (u - 0.55) / 0.29 : 0.78 + 0.22 * ((u - 0.84) / 0.16) ** 1.5));
    enemies.flash[i] = Math.max(enemies.flash[i], u > 0.8 ? 0.12 : 0);
    if (jump) { const j = Math.max(0, (u - 0.38) / 0.62), e = j * j * (3 - 2 * j); enemies.x[i] = b.sx + (b.tx - b.sx) * e; enemies.z[i] = b.sz + (b.tz - b.sz) * e; enemies.y[i] = Math.sin(j * Math.PI) * 2.4; if (j > 0 && b.n === 0) { b.n = 1; sfx('spring', { vol: 0.4, rate: 0.6 }); decal(_p.set(b.sx, 0, b.sz), 3, { ring: true, color: 0xffffff, add: true, life: 0.4, alpha: 0.8 }); } }
    if (b.t >= b.wt) { b.mode = 'act'; b.t = 0; if (b.atk !== 'beams') b.n = 0; else b.wt = b.tx; enemies.y[i] = 0; begin(b); }
    return true;
  }
  if (b.mode === 'act') {
    const done = () => { b.mode = 'recover'; b.t = 0; b.hit = enemies.atk[i]; };
    if (b.atk === 'roar') { enemies.atk[i] = Math.min(1, 0.001 + b.t / Math.min(1.6, clip.dur)); if (d > 0.1) face(dx, dz, 4); if (b.t >= Math.min(1.6, clip.dur)) { b.mode = 'chase'; enemies.atk[i] = 0; } return true; }
    if (b.atk === 'charge') {
      const cs = sp * 5.2 + 2; enemies.x[i] += b.dx * cs * dt; enemies.z[i] += b.dz * cs * dt; enemies.phase[i] += cs * dt; face(b.dx, b.dz, 14); enemies.atk[i] = 0;
      if ((b.tick -= dt) <= 0) { b.tick = 0.05; glint('dirt_0' + (1 + ((Math.random() * 3) | 0)), _p.set(enemies.x[i] - b.dx * 0.6, 0.3, enemies.z[i] - b.dz * 0.6), R(0.9, 1.5), 0xe0d0c8, 0.5, { normal: true, vel: v3(R(-1, 1), R(1, 2), R(-1, 1)), opacity: 0.6 }); }
      if (d < enemies.rad[i] + 0.5) damagePlayer(enemies.dmg[i] * 1.2, enemies.x[i], enemies.z[i]);
      if (b.t > 1.0 || Math.hypot(enemies.x[i], enemies.z[i]) > 23.3) { // later on it turns and comes again
        if (b.rep < (b.phase2 ? 2 : b.rank > 1 ? 1 : 0)) { const n = b.rep + 1; start(b, 'charge', b.clip); b.wt = 0.5; for (const h of hazards) if (h.bi === i && h.struck == null) h.wait = Math.min(h.wait, 0.5); b.rep = n; return true; }
        enemies.act[i] = b.clip; enemies.atk[i] = clip.hit; done();
      }
      return true;
    }
    if (b.atk === 'spin') {
      const T = b.phase2 ? 3.4 : 2.6, loops = b.clip === 'spin'; enemies.atk[i] = loops ? 0.001 + (b.t / clip.dur) % 0.998 : clip.hit; if (!loops) enemies.yaw[i] += dt * 15; else face(dx, dz, 3);
      const v = sp * 1.55; if (d > 0.5) { enemies.x[i] += dx / d * v * dt; enemies.z[i] += dz / d * v * dt; }
      if ((b.tick -= dt) <= 0) { b.tick = 0.13; fbPop('v_arc', _p.set(enemies.x[i], 0.8, enemies.z[i]), (enemies.rad[i] + 1.4) * 2, b.color, { ground: true, fps: 90, rot: b.t * 14 }); sfx(['whoosh1', 'whoosh2'], { vol: 0.35, rate: 0.75, gap: 0.12 }); glint('dirt_01', _p.set(enemies.x[i], 0.3, enemies.z[i]), 1.2, 0xe0d0c8, 0.4, { normal: true, vel: v3(R(-4, 4), 2, R(-4, 4)), opacity: 0.5 }); }
      live(b, 'circle', enemies.rad[i] + 1.4, 0); if (d < enemies.rad[i] + 1.4) damagePlayer(enemies.dmg[i] * 0.95, enemies.x[i], enemies.z[i]);
      if (b.t > T) { if (loops && enemies.clipOf(i, 'atk3')) { b.clip = enemies.act[i] = 'atk3'; enemies.atk[i] = 0.05; } done(); } return true;
    }
    if (b.atk === 'breath') {
      const sw = Math.sin(b.t * 2.2) * 0.75, a = Math.atan2(b.dx, b.dz) + dt * (sw > 0 ? 0.9 : -0.9); b.dx = Math.sin(a); b.dz = Math.cos(a); face(b.dx, b.dz, 9); live(b, 'cone', 8, 0.5);
      enemies.atk[i] = b.clip === 'breath' ? clip.hit + (0.84 - clip.hit) * Math.min(1, b.t / 1.7) : clip.hit + 0.03 * Math.sin(b.t * 30);
      const s = enemies.scale[i], ex = enemies.x[i] + b.dx * s * 0.55, ez = enemies.z[i] + b.dz * s * 0.55; b.tick += dt;
      while (b.tick > 0.028) { b.tick -= 0.028; const q = a + R(-0.33, 0.33), v = R(7, 10); fb(b.color === 0xff7a20 ? 'FireBall01' : 'FireBall01g', v3(ex, s * 0.5, ez), R(1.2, 1.9), { add: true, color: b.color, fps: 50, frames: 40, start: R(0, 6), vel: v3(Math.sin(q) * v, -1.3, Math.cos(q) * v), grow: 1.4, opacity: 0.85 }); }
      flash(_p.set(ex, 1.5, ez), b.color, 6, 0.1, 9); if (d < 8 && (dx * b.dx + dz * b.dz) / d > 0.87) damagePlayer(enemies.dmg[i] * 0.6, enemies.x[i], enemies.z[i]);
      if (b.t > 1.7) done(); return true;
    }
    if (b.atk === 'spiral') {
      const T = b.phase2 ? 2.6 : 1.9; enemies.atk[i] = clip.hit + (0.8 - clip.hit) * Math.min(1, b.t / T) * (clip.hit < 0.8 ? 1 : 0); b.tick -= dt;
      while (b.tick <= 0) { b.tick += 0.13; const arms = b.rank > 1 || b.phase2 ? 3 : 2; for (let k = 0; k < arms; k++) shoot(b, b.n * 0.33 + k / arms * 6.283, 4.6); b.n++; sfx('magic2', { vol: 0.2, gap: 0.12, rate: 1.3 }); }
      if (b.t > T) done(); return true;
    }
    if (b.atk === 'rain') {
      const N = b.phase2 ? 9 : 6; enemies.atk[i] = clip.hit + (0.8 - clip.hit) * Math.min(1, b.t / 1.5) * (clip.hit < 0.8 ? 1 : 0); b.tick -= dt; while (b.tick <= 0 && b.n < N) { b.tick += 0.2; rock(b, b.n % 3 === 0); b.n++; }
      if (b.n >= N) done(); return true;
    }
    if (b.atk === 'combo') { // three swings, stepping in
      const K = b.phase2 ? 3 : 2; enemies.atk[i] = Math.min(1, clip.hit + (1 - clip.hit) * b.t / 0.6); if (b.t > 0.16) face(b.dx, b.dz, 14);
      if (b.t < 0.2) { enemies.x[i] += b.dx * 2.5 * dt; enemies.z[i] += b.dz * 2.5 * dt; }
      if (b.t > 0.34) { if (b.rep >= K - 1) { done(); return true; } const n = b.rep + 1; const c2 = enemies.has(i, n % 2 ? 'attack' : 'atk2'); b.clip = enemies.act[i] = c2; b.hit = enemies.clipOf(i, c2)!.hit; b.rep = n; b.dx = dx / d; b.dz = dz / d; b.mode = 'windup'; b.t = 0; b.wt = 0.55; cone(b, 0.55, 4.2 * Math.max(0.8, enemies.scale[i] / 2.7), 1.15, enemies.dmg[i] * 1.05); }
      return true;
    }
    if (b.atk === 'fan') { const K = b.phase2 ? 4 : 3; enemies.atk[i] = Math.min(1, clip.hit + (1 - clip.hit) * b.t / 1.1); face(dx, dz, 6); b.tick -= dt; while (b.tick <= 0 && b.n < K) { b.tick += 0.3; const n = b.n % 2 ? 4 : 5, a = Math.atan2(dx, dz); for (let k = 0; k < n; k++) shoot(b, a + (k - (n - 1) / 2) * 0.24, 6); b.n++; sfx('magic2', { vol: 0.35, gap: 0.1 }); } if (b.n >= K) done(); return true; }
    // attacks that go off one by one
    const each = (N: number, gap: number, f: (k: number) => void) => { enemies.atk[i] = clip.hit + (0.8 - clip.hit) * Math.min(1, b.t / (N * gap)) * (clip.hit < 0.8 ? 1 : 0); b.tick -= dt; while (b.tick <= 0 && b.n < N) { b.tick += gap; f(b.n++); } if (b.n >= N && !b.seq.length) done(); };
    const more = b.phase2 || b.rank > 1;
    if (b.atk === 'bolts') { face(dx, dz, 4); each(more ? 10 : 7, 0.3, () => strike(b)); return true; }
    if (b.atk === 'meteor') { each(1, 0.5, () => meteor(b)); return true; }
    if (b.atk === 'pools') { face(dx, dz, 5); each(more ? 6 : 4, 0.16, (k) => blob(b, k)); return true; }
    if (b.atk === 'boomer') { each(1, 0.5, () => boomerang(b)); return true; }
    if (b.atk === 'wisp') { each(more ? 7 : 5, 0.16, (k) => { const N = more ? 7 : 5; shoot(b, Math.atan2(b.dx, b.dz) + (k - (N - 1) / 2) * 0.7, 3.7, enemies.x[i], enemies.z[i], { home: 1.5, life: 4.6, dmg: enemies.dmg[i] * 0.7 }); sfx('magic2', { vol: 0.25, gap: 0.1, rate: 1.4 }); }); return true; }
    if (b.atk === 'wall') { each(more ? 2 : 1, 0.95, () => wall(b)); return true; }
    if (b.atk === 'coil') { each(more ? 22 : 16, 0.07, (k) => { const a = Math.atan2(b.dx, b.dz) + k * 0.72, q = 1.4 + k * 0.36, x = b.sx + Math.sin(a) * q, z = b.sz + Math.cos(a) * q; if (Math.hypot(x, z) < 24) hazard(b, { shape: 'circle', x, z, r: 1.25, wait: 0.85, dmg: enemies.dmg[i] * 1.05, hit: () => { fb('impact07', v3(x, 0.7, z), 2.3, { color: b.color, fps: 70, frames: 40 }); if (k % 3 === 0) { shake(0.2); sfx(['rock1', 'rock2'], { vol: 0.35, gap: 0.05 }); } } }); }); return true; }
    if (b.atk === 'cross' || b.atk === 'stripes') { enemies.atk[i] = Math.min(0.9, clip.hit + 0.2 * b.t); if (!b.seq.length && b.t > 0.5) done(); return true; }
    if (b.atk === 'hop') { if (b.t < 0.12) return true; if (b.rep < (more ? 3 : 2)) { const n = b.rep + 1; start(b, 'hop', b.clip); b.rep = n; } else done(); return true; }
    if (b.atk === 'vortex') { // drags her in, then the ground bursts
      enemies.atk[i] = clip.hit * (0.8 + 0.05 * Math.sin(b.t * 20)); if (d > 0.9 && d < 13) { const v = (G.player.dashT > 0 ? 0 : 2.5) * dt; G.player.pos.x -= dx / d * v; G.player.pos.z -= dz / d * v; }
      if ((b.tick -= dt) <= 0) { b.tick = 0.05; const a = R(0, 6.28), q = R(3, 7), x = enemies.x[i] + Math.cos(a) * q, z = enemies.z[i] + Math.sin(a) * q; glint('trace_06', _p.set(x, R(0.2, 1.6), z), 0.4, b.color, 0.4, { velAxis: true, vel: v3(-Math.cos(a) * q * 2, 0, -Math.sin(a) * q * 2), aspect: 4, grow: -0.4 }); }
      if (b.t > 1.7) { enemies.atk[i] = clip.hit; done(); } return true;
    }
    if (b.atk === 'beams') { // b.wt: where the first beam points, b.n: which way they turn, b.rep: how many
      const T = more ? 3.2 : 2.5; b.wt += b.n * BEAM_V * dt * Math.min(1, b.t * 3); enemies.atk[i] = clip.hit + 0.02 * Math.sin(b.t * 30); const X = enemies.x[i], Z = enemies.z[i], y = Math.min(1.1, enemies.scale[i] * 0.4);
      const on = (b.tick -= dt) <= 0; if (on) b.tick = 0.035;
      for (let k = 0; k < b.rep; k++) { const an = b.wt + k / b.rep * 6.283, bx = Math.sin(an), bz = Math.cos(an), f = dx * bx + dz * bz, s = Math.abs(dx * bz - dz * bx); if (on) { const A = v3(X + bx * 0.7, y, Z + bz * 0.7), E = v3(X + bx * BEAM_R, y * 0.7, Z + bz * BEAM_R); for (const e of [2.6, 3.8]) beam(A, E, ['spark_07', 'spark_05'], e, b.color, 0.16); beam(A, E, ['spark_07'], 1.4, 0xffffff, 0.12, { bright: 1.8 }); flat(_p.set(X + bx * BEAM_R * 0.95, 0.08, Z + bz * BEAM_R * 0.95), 'light_02', 1.8, b.color, 0.1); } if (f > 0 && f < BEAM_R && s < 0.55) damagePlayer(enemies.dmg[i] * 1.1, X, Z); }
      if (b.t > T) done(); return true;
    }
    if (b.atk === 'burrow') { // under the ground, after her, and up again
      const s = enemies.scale[i], dive = 0.35, T = more ? 1.5 : 1.2; enemies.atk[i] = clip.hit;
      if (b.t < dive) enemies.y[i] = -s * 1.3 * (b.t / dive); else if (b.t < dive + T) {
        enemies.y[i] = -s * 1.3; if (d > 0.4) { enemies.x[i] += dx / d * 5.5 * dt; enemies.z[i] += dz / d * 5.5 * dt; } if ((b.tick -= dt) <= 0) { b.tick = 0.06; glint('dirt_0' + (1 + ((Math.random() * 3) | 0)), _p.set(enemies.x[i] + R(-0.4, 0.4), 0.25, enemies.z[i] + R(-0.4, 0.4)), R(1, 1.7), 0xd8c0a8, 0.5, { normal: true, vel: v3(R(-1, 1), R(1.5, 3), R(-1, 1)), g: 8, opacity: 0.75 }); debris('rock', v3(enemies.x[i], 0.1, enemies.z[i]), v3(R(-1.5, 1.5), R(2, 4), R(-1.5, 1.5)), R(0.08, 0.18), 0.6); sfx('rock1', { vol: 0.2, gap: 0.2, rate: 0.7 }); }
      } else if (b.n === 0) { b.n = 1; const x = enemies.x[i], z = enemies.z[i], r = 3 * Math.max(0.8, s / 2.7); b.sx = b.t; hazard(b, { shape: 'circle', x, z, r, wait: 0.7, dmg: enemies.dmg[i] * 1.45, hit: () => crash(b, x, z, r) }); }
      else { const u = (b.t - b.sx - 0.6) / 0.22; enemies.y[i] = u < 0 ? -s * 1.3 : u < 1 ? -s * 1.3 + (s * 1.3 + 0.8) * u : 0.8; if (u >= 1.2) done(); }
      return true;
    }
    if (b.atk === 'quake') { enemies.atk[i] = Math.min(0.9, clip.hit + 0.3 * b.t); if (!b.seq.length) done(); return true; }
    done(); return true;
  }
  // recover: the rest of the clip plays out, then a breather
  const left = Math.min(1.1, Math.max(b.rest, (1 - b.hit) * clip.dur * 0.7)); enemies.y[i] = Math.max(0, enemies.y[i] - dt * 8); enemies.atk[i] = b.t < left ? Math.min(1, b.hit + (1 - b.hit) * (b.t / left)) : 0;
  if (b.t > left) { b.mode = 'chase'; b.t = 0; b.next = ((b.phase2 ? 1.5 : 2.3) + Math.random() * 1.1) / b.haste; }
  return true;
}
/** The moment of the blow. */
function begin(b: B) {
  const i = b.i, x = enemies.x[i], z = enemies.z[i];
  if (b.atk === 'charge') sfx('whoosh1', { vol: 0.5, rate: 0.7 });
  if (b.atk === 'ring') { const n = b.final ? 20 : b.phase2 ? 17 : 13; ring(b, n); if (b.phase2 || b.rank > 1) b.seq.push({ t: 0.35, fn: () => ring(b, n, Math.PI / n) }); }
  if (b.atk === 'summon') { for (let k = 0; k < (b.final ? 6 : 8); k++) { const a = (k / 8) * Math.PI * 2; summon(k, x + Math.cos(a) * 2.5, z + Math.sin(a) * 2.5); } glint('f_nova', _p.set(x, 1.5, z), 5, b.color, 0.5, { grow: 0.6 }); flat(_p.set(x, 0.06, z), 'magic_04', 6, b.color, 0.9, { spin: 2, alpha: 0.8 }); sfx('magic4', { vol: 0.5 }); }
  if (b.atk === 'breath') { sfx(['fire2', 'fire3'], { vol: 0.6 }); }
  if (b.atk === 'blink') { // gone in a puff, and there it is behind her
    const p = G.player.pos, puff = (X: number, Z: number) => { for (let k = 0; k < 9; k++) glint('dirt_0' + (1 + k % 3), _p.set(X + R(-0.5, 0.5), R(0.3, enemies.scale[i] * 0.8), Z + R(-0.5, 0.5)), R(1.2, 2), b.color, 0.5, { normal: true, vel: v3(R(-2, 2), R(0, 1.5), R(-2, 2)), opacity: 0.7 }); fbPop('v_magic', _p.set(X, 1.2, Z), 4, b.color, { fps: 65, frames: 40 }); };
    puff(x, z); let nx = p.x + b.dx * 2.6, nz = p.z + b.dz * 2.6; const e = Math.hypot(nx, nz); if (e > 22.5) { nx = p.x - b.dz * 2.6; nz = p.z + b.dx * 2.6; } enemies.x[i] = nx; enemies.z[i] = nz; puff(nx, nz); sfx('magic4', { vol: 0.45, rate: 1.4 });
    const kit = BOSS_KIT[b.name].atk; start(b, kit.includes('combo') ? 'combo' : 'sweep'); b.wt *= 0.85; for (const h of hazards) if (h.bi === i && h.struck == null && h.t === 0) h.wait = b.wt; enemies.yaw[i] = Math.atan2(b.dx, b.dz);
  }
  if (b.atk === 'rain' || b.atk === 'spiral') { shake(0.3); glint('f_nova', _p.set(x, 1.6, z), 5, b.color, 0.45, { grow: 0.7 }); }
}

export function updateBoss(dt: number) {
  for (let k = bosses.length - 1; k >= 0; k--) if (!enemies.alive[bosses[k].i] || enemies.dying[bosses[k].i] > 0) { for (let j = hazards.length - 1; j >= 0; j--) if (hazards[j].bi === bosses[k].i) { drop(hazards[j]); hazards.splice(j, 1); } unlive(bosses[k]); bosses.splice(k, 1); }
  const px = G.player.pos.x, pz = G.player.pos.z;
  for (let k = hazards.length - 1; k >= 0; k--) {
    const h = hazards[k]; h.t += dt; const u = (h.mesh!.material as THREE.ShaderMaterial).uniforms; u.k.value = Math.min(1, h.t / h.wait); u.a.value = Math.min(1, h.t / 0.12);
    if (h.struck != null && h.stay! > 0) { // a puddle: it stays and bites
      h.stay! -= dt; u.k.value = 1; u.hot.value = 0; u.a.value = Math.min(0.8, h.stay! * 1.5); if (h.tint != null) u.col.value.set(h.tint).lerp(RED, 0.45);
      if ((h.tick = (h.tick ?? 0.5) - dt) <= 0) { h.tick = 0.55; const a = R(0, 6.28), q = Math.sqrt(Math.random()) * h.r * 0.8; glint('light_02', _p.set(h.x + Math.cos(a) * q, 0.2, h.z + Math.sin(a) * q), R(0.5, 0.9), h.tint ?? 0xff5a30, 0.6, { vel: v3(0, 1.2, 0), grow: -0.5 }); if (inside(h, px, pz) > 0) damagePlayer(h.dmg * 0.4, h.x, h.z); }
      if (h.stay! <= 0) { hazards.splice(k, 1); drop(h); } continue;
    }
    if (h.struck != null) { h.struck -= dt; u.hot.value = 1; u.a.value = Math.max(0, h.struck / STRUCK); if (h.struck <= 0) { hazards.splice(k, 1); drop(h); } continue; }
    const left = h.wait - h.t; u.hot.value = left < 0.24 ? 0.35 + 0.35 * Math.sin(left * 52) : 0;
    if (h.t < h.wait) continue;
    const hurt = h.dmg > 0 && inside(h, px, pz) > 0; h.struck = h.shape === 'line' && !h.dmg ? 0.6 : STRUCK; h.hit?.(); if (hurt) damagePlayer(h.dmg, h.x, h.z);
  }
  for (let k = bullets.length - 1; k >= 0; k--) {
    const b = bullets[k]; b.life -= dt; b.t += dt;
    if (b.path) { const [x, z] = b.path(b.t); if (dt > 0) { b.vx = (x - b.x) / dt; b.vz = (z - b.z) / dt; } b.x = x; b.z = z; } else {
      if (b.home) { const sp = Math.hypot(b.vx, b.vz), a = Math.atan2(b.vx, b.vz); let d = Math.atan2(px - b.x, pz - b.z) - a; d = Math.atan2(Math.sin(d), Math.cos(d)); const q = a + Math.max(-b.home * dt, Math.min(b.home * dt, d)); b.vx = Math.sin(q) * sp; b.vz = Math.cos(q) * sp; }
      b.x += b.vx * dt; b.z += b.vz * dt; b.core.x = b.x; b.core.y = b.y + Math.sin(b.life * 10) * 0.05; b.core.z = b.z;
    }
    if (b.path) { if ((b.puff -= dt) <= 0) { b.puff = 0.03; const s = b.r * 3.6; for (const k of [0, Math.PI]) { flat(_p.set(b.x, 0.8, b.z), 'slash_03', s, 0xff1030, 0.07, { rz: b.t * 22 + k, normal: true, grow: 0, curve: 0, fadeIn: 0.01, fade: 0.3 }); flat(_p.set(b.x, 0.84, b.z), 'slash_03', s * 0.72, 0xffffff, 0.07, { rz: b.t * 22 + k, normal: true, grow: 0, curve: 0, fadeIn: 0.01, fade: 0.3 }); } } }
    else if ((b.puff -= dt) <= 0) { b.puff = 0.06; glint('light_02', _p.set(b.x, b.y, b.z), 0.55, 0xff2440, 0.28, { normal: true, grow: -0.6, opacity: 0.55 }); }
    let end = b.life <= 0;
    if (Math.hypot(px - b.x, pz - b.z) < b.r + 0.3) { damagePlayer(b.dmg, b.x, b.z); end = true; glint('f_ring', _p.set(b.x, b.y, b.z), 1, b.color, 0.25, { grow: 1 }); }
    if (end && !(b.path && b.life > 0)) { stopFx(b.core); bullets.splice(k, 1); }
  }
  juice.sat = 1;
}
