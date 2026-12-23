import * as THREE from 'three';
import { scene } from '../core/render';
import { assets, bakeGeo } from '../core/assets';
import { settings } from '../core/save';
import { sfx } from '../core/audio';
import { fb, fbPop, withOutline, fxCount, glint, flat, beam, decal, debris, debrisPool, flash, juice, shake, hitstop, R, stopFx, dmgNum } from '../fx/fx';
import { enemies } from './enemies';
import { G, hitEnemy, hitArea, type WeaponSlot } from './state';
import type { WeaponId } from './data';
import { SK } from './meta';

/**
 * The skills: swords, lightning, energy slashes, fire, arcane light, dashes, tornadoes and gravity.
 * Effects are external sprite sheets (Unity VFX, vinish.dev, Kenney, CC0 slashes) turned into anime-style tone maps by tools/fx_cel.py.
 * Orbit Sword and Spin Slash use the outlined version (withOutline), everything else the glow version.
 */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const _p = V(), _q = new THREE.Quaternion(), _s = V(), _m = new THREE.Matrix4(), _e = new THREE.Euler(), UP = V(0, 1, 0);
const P = () => G.player.pos;

// ------------------------------------------------------------ timers & temp updaters
const timers: { fn: () => void; t: number }[] = [];
const ticks: ((dt: number) => boolean)[] = [];
const later = (fn: () => void, t: number) => timers.push({ fn, t });
const every = (fn: (dt: number) => boolean) => ticks.push(fn);

// ------------------------------------------------------------ instanced mesh pools
class Pool {
  mesh: THREE.InstancedMesh; n = 0;
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], cap: number, shadow = false) {
    this.mesh = new THREE.InstancedMesh(geo, mat as any, cap); this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = shadow; scene.add(this.mesh); pools.push(this);
  }
  add(pos: THREE.Vector3, q: THREE.Quaternion, s: THREE.Vector3 | number) { if (this.n >= this.mesh.instanceMatrix.count) return; _m.compose(pos, q, typeof s === 'number' ? _s.setScalar(s) : s); this.mesh.setMatrixAt(this.n++, _m); }
  end() { this.mesh.count = this.n; this.mesh.instanceMatrix.needsUpdate = true; this.n = 0; }
}
const pools: Pool[] = [];
function geoOf(name: string, h: number, center: 'base' | 'mid' = 'mid') { const parts = bakeGeo(assets.models[name], h, center); return parts[0]; }

// ------------------------------------------------------------ shared materials
export const M = {} as Record<string, THREE.Material>;
let crystalGeo: THREE.BufferGeometry, rockGeo: THREE.BufferGeometry;
export function initWeaponAssets() {
  const hq = settings.quality >= 2;
  crystalGeo = bakeGeo(assets.models.crystal, 1, 'base')[0].geo;
  const iceN = assets.fx.iceN, iceC = assets.fx.iceCol;
  M.ice = hq ? new THREE.MeshPhysicalMaterial({ color: 0xd8f3ff, map: iceC, normalMap: iceN, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.12, transmission: 0.75, thickness: 0.5, ior: 1.31, attenuationColor: new THREE.Color(0x2f9fff), attenuationDistance: 0.35, clearcoat: 1, clearcoatRoughness: 0.05, emissive: 0x3fa8ff, emissiveIntensity: 0.35, transparent: true })
    : new THREE.MeshStandardMaterial({ color: 0xcff0ff, map: iceC, normalMap: iceN, roughness: 0.1, metalness: 0.1, emissive: 0x3fa8ff, emissiveIntensity: 0.45, transparent: true, opacity: 0.88 });
  // molten meteor rock: Quaternius rock mesh, dark crust with an orange inner glow
  const rk = bakeGeo(assets.nature.Rock_Medium_1, 1, 'mid')[0]; rockGeo = rk.geo;
  M.magma = new THREE.MeshStandardMaterial({ color: 0x4a3a34, map: (Array.isArray(rk.mat) ? rk.mat[0] : rk.mat as any).map ?? null, roughness: 0.85, emissive: 0xff5a14, emissiveIntensity: 0.75 });
  M.glass = hq ? new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transmission: 1, thickness: 0.1, ior: 1.5, clearcoat: 1, side: THREE.DoubleSide, transparent: true })
    : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
  M.drop = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.1 });
  M.water = hq ? new THREE.MeshPhysicalMaterial({ color: 0xbfe8ff, roughness: 0.05, transmission: 0.9, thickness: 0.3, ior: 1.33, clearcoat: 1, emissive: 0x2a7ab8, emissiveIntensity: 0.1, transparent: true })
    : new THREE.MeshStandardMaterial({ color: 0xbfe8ff, roughness: 0.05, emissive: 0x2a7ab8, emissiveIntensity: 0.3, transparent: true, opacity: 0.8 });
  debrisPool('iceShard', crystalGeo, M.ice, 260);
  debrisPool('magma', rockGeo, M.magma, 160);
  { const m = (Array.isArray(rk.mat) ? rk.mat[0] : rk.mat) as THREE.MeshStandardMaterial; debrisPool('rock', rockGeo, new THREE.MeshLambertMaterial({ map: m.map, color: m.color }), 120); }
  debrisPool('glass', new THREE.TetrahedronGeometry(0.06), M.glass, 200);
  debrisPool('drop', new THREE.SphereGeometry(0.05, 8, 6), M.drop, 400, true);
  debrisPool('water', new THREE.SphereGeometry(0.05, 8, 6), M.water, 200);
  const petal = assets.nature.Petal_2 ?? assets.nature.Petal_1;
  if (petal) { const pg = bakeGeo(petal, 0.16, 'mid')[0]; debrisPool('petal', pg.geo, new THREE.MeshLambertMaterial({ map: (pg.mat as any).map, alphaTest: 0.4, side: THREE.DoubleSide, color: 0xffc4dc, emissive: 0xff7fb0, emissiveIntensity: 0.35 }), 260); }
}
const nearestT = (x: number, z: number, r = 14, skip?: Set<number>) => enemies.nearest(x, z, r, skip);
const handPos = () => V(P().x + Math.sin(G.player.yaw) * 0.3, 1.15, P().z + Math.cos(G.player.yaw) * 0.3);

// ------------------------------------------------------------ shared hit / trail / lightning helpers
/** Diagonal energy slash from the CC0 slash sheet (row 5), camera-facing. */
export function slashHit(x: number, y: number, z: number, color: number, size = 1.1, ang = R(0, 6.28)) {
  fb('slashC', _p.set(x, y, z), size, { add: true, color, fps: 42, start: 24, frames: 30, rot: ang, bright: 1.15 });
  if (fxCount() < 1400) fbPop('v_slash_hit', _p.set(x, y + 0.05, z), size * 1.6, color, { fps: 75, frames: 40, rot: ang + 0.8 });
}
/** Hot sparks that streak along their velocity and fall. */
export function sparks(x: number, y: number, z: number, color: number, n = 4, sp = 5, size = 1) {
  for (let k = 0; k < n; k++) glint('trace_06', _p.set(x, y, z), R(0.18, 0.32) * size, color, R(0.18, 0.34), { vel: V(R(-sp, sp), R(1, sp), R(-sp, sp)), g: 16, grow: -0.6, velAxis: true, aspect: 1.6, bright: 1.6 });
}
/** Velocity-aligned streak (motion trail for fast projectiles). */
export function streak(x: number, y: number, z: number, vx: number, vy: number, vz: number, w: number, color: number, life = 0.14, aspect = 5, opacity = 1) {
  glint('trace_06', _p.set(x, y, z), w, color, life, { velAxis: true, vel: V(vx * 1e-4, vy * 1e-4, vz * 1e-4), aspect, grow: -0.4, opacity, bright: 1.3 });
}
/** Jagged lightning: a chain of flickering beam segments with a wide blue glow. Returns the kink points. */
function bolt(a: THREE.Vector3, b: THREE.Vector3, segs: number, jit: number, w: number, life: number) {
  const pts = [a.clone()];
  for (let i = 1; i < segs; i++) pts.push(a.clone().lerp(b, i / segs).add(V(R(-jit, jit), R(-jit, jit) * 0.3, R(-jit, jit))));
  pts.push(b.clone());
  for (let i = 0; i < pts.length - 1; i++) {
    beam(pts[i], pts[i + 1], ['spark_07'], w, 0xf4f8ff, life, { bright: 1.8, flick: 0.03 });
    beam(pts[i], pts[i + 1], ['spark_07'], w * 4.5, 0x3f62ff, life * 0.9, { flick: 0.05, opacity: 0.6 });
  }
  return pts;
}

// ============================================================ base
export abstract class Weapon {
  t = 0.4;
  constructor(public s: WeaponSlot) {}
  get lv() { return this.s.lv; }
  get evo() { return this.s.evo; }
  L(n: number) { return this.s.lv >= n ? 1 : 0; }
  get area() { return G.stats.area; }
  get ps() { return G.stats.speed; }
  abstract cd(): number;
  fire(): boolean | void { return true; }
  tick(_dt: number) {}
  init() {}
  dispose() {}
  /** Skill window: the weapon only fires while its skill is active, at a burst rate. Projectiles in flight keep ticking. */
  get on() { return this.s.active > 0; }
  update(dt: number) {
    this.tick(dt);
    if (!this.on) { this.t = 0; return; }
    this.t -= dt;
    if (this.t <= 0) { const ok = this.fire(); this.t = ok === false ? 0.15 : Math.max(0.08, this.cd() * this.s.burst); }
  }
}

// ============================================================ 1. Magic Missile (homing arcane bolts)
interface Star { x: number; y: number; z: number; vx: number; vy: number; vz: number; tgt: number; life: number; pierce: number; hit: Set<number>; core: any; halo: any; big: boolean; fall?: boolean; tx?: number; tz?: number }
class StarWand extends Weapon {
  stars: Star[] = []; skyT = 0;
  cd() { return this.evo ? 0.9 : 1.1 * (this.lv >= 5 ? 0.85 : 1); }
  dmg() { return (this.evo ? 24 : 10 + 5 * this.L(3) + 8 * this.L(7)); }
  fire() {
    const n = this.evo ? 4 : 1 + this.L(2) + this.L(4) + this.L(6);
    if (nearestT(P().x, P().z, 16) < 0) return false;
    for (let k = 0; k < n; k++) later(() => this.spawn(), 0.12 + k * 0.07);
    sfx(['spell1', 'spell2'], { vol: 0.35, rate: 1.25, gap: 0.08 });
    return true;
  }
  spawn(fromSky = false) {
    const h = handPos(); const a = Math.atan2(G.aim.x, G.aim.z) + R(-0.6, 0.6); const sp = 9 * this.ps;
    let st: Star;
    if (fromSky) {
      const ti = enemies.randomNear(P().x, P().z, 9); const tx = ti >= 0 ? enemies.x[ti] : P().x + R(-5, 5), tz = ti >= 0 ? enemies.z[ti] : P().z + R(-5, 5);
      const sx = tx - 4.5, sz = tz - 3.0, sy = 9; const d = V(tx - sx, -sy, tz - sz).normalize().multiplyScalar(17);
      st = { x: sx, y: sy, z: sz, vx: d.x, vy: d.y, vz: d.z, tgt: -1, life: 2, pierce: 99, hit: new Set(), core: null, halo: null, big: true, fall: true, tx, tz };
    } else st = { x: h.x, y: h.y, z: h.z, vx: Math.sin(a) * sp, vy: 1.5, vz: Math.cos(a) * sp, tgt: -1, life: 2.6, pierce: 1 + this.L(8) + (this.evo ? 2 : 0), hit: new Set(), core: null, halo: null, big: this.evo };
    const s = st.big ? 1.4 : 1;
    const m = { loop: true, life: 99, fps: 30, color: 0x3f86ff, velAxis: true, vel: V(st.vx, st.vy, st.vz), fade: 0.001 }; _p.set(st.x, st.y, st.z);
    st.core = fb('v_missile', _p, 1.5 * s, m); st.halo = fb('v_missile', _p, 1.5 * s, { ...m, soft: true });
    this.stars.push(st);
  }
  tick(dt: number) {
    if (this.evo) { this.skyT -= dt; if (this.skyT <= 0) { this.skyT = 0.22 / this.ps; if (enemies.count) this.spawn(true); } }
    for (let i = this.stars.length - 1; i >= 0; i--) {
      const s = this.stars[i]; s.life -= dt;
      if (!s.fall) {
        if (s.tgt < 0 || !enemies.alive[s.tgt] || enemies.dying[s.tgt] > 0 || s.hit.has(s.tgt)) s.tgt = nearestT(s.x, s.z, 12, s.hit);
        if (s.tgt >= 0) {
          const dx = enemies.x[s.tgt] - s.x, dy = enemies.scale[s.tgt] * 0.55 - s.y, dz = enemies.z[s.tgt] - s.z; const L = Math.hypot(dx, dy, dz) || 1; const sp = Math.hypot(s.vx, s.vy, s.vz);
          const k = Math.min(1, dt * 7); s.vx += (dx / L * sp - s.vx) * k; s.vy += (dy / L * sp - s.vy) * k; s.vz += (dz / L * sp - s.vz) * k;
        } else s.vy -= dt * 2;
      }
      s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
      s.core.x = s.halo.x = s.x; s.core.y = s.halo.y = s.y; s.core.z = s.halo.z = s.z;
      for (const g of [s.core, s.halo]) { g.vx = s.vx; g.vy = s.vy; g.vz = s.vz; }
      // energy trail: a velocity streak plus drifting motes
      const bs = s.big ? 1.5 : 1;
      streak(s.x - s.vx * 0.025, s.y - s.vy * 0.025, s.z - s.vz * 0.025, s.vx, s.vy, s.vz, 0.26 * bs, 0x7fc4ff, 0.12, 4.5);
      if (Math.random() < 0.6) glint('star_07', _p.set(s.x + R(-0.1, 0.1), s.y + R(-0.1, 0.1), s.z + R(-0.1, 0.1)), R(0.1, 0.2) * bs, 0xbfe6ff, R(0.2, 0.4), { vel: V(R(-0.4, 0.4), R(-0.2, 0.4), R(-0.4, 0.4)), grow: -0.6 });
      let end = s.life <= 0 || s.y < -0.2;
      if (s.fall) {
        if (s.y <= 0.15) { this.skyImpact(s.x, s.z); end = true; }
      } else {
        enemies.query(s.x, s.z, 0.25, (j) => {
          if (s.hit.has(j) || Math.abs(enemies.scale[j] * 0.5 - s.y) > enemies.scale[j] * 0.7 + 0.3) return;
          s.hit.add(j); hitEnemy(j, this.dmg(), s.x - s.vx, s.z - s.vz, { kb: 3, fx: 0x9fd4ff }, this.s);
          sparks(s.x, s.y, s.z, 0xa8dcff, 5, 4);
          fbPop('v_magic', _p.set(s.x, s.y, s.z), 1.9, 0x3f86ff); fbPop('v_energy', _p.set(s.x, s.y, s.z), 1.5, 0x6a5cff, { frames: 36 });
          sfx(['tink1', 'tink2'], { vol: 0.18, rate: 1.6, gap: 0.05 });
          if (--s.pierce <= 0) { end = true; return true; }
          s.tgt = -1;
        });
      }
      if (end) { stopFx(s.core); stopFx(s.halo); this.stars.splice(i, 1); }
    }
  }
  skyImpact(x: number, z: number) {
    const p = V(x, 0.2, z); const r = 1.5 * this.area;
    glint('f_nova', _p.set(x, 0.5, z), 2.4 * this.area, 0x9fd0ff, 0.25, { grow: 0.6 });
    fb('impact07', _p.set(x, 0.6, z), 2.2 * this.area, { add: true, color: 0xb8e0ff, fps: 60, frames: 40 });
    flat(_p.set(x, 0.05, z), 'circle_03', 0.8, 0x8fc8ff, 0.4, { grow: 3.5 * this.area, alpha: 0.9 });
    flat(_p.set(x, 0.04, z), 'scorch_02', 1.6 * this.area, 0x223048, 1.6, { normal: true, alpha: 0.45 });
    sparks(p.x, 0.3, p.z, 0xbfe4ff, 7, 5);
    flash(_p.set(x, 1.2, z), 0x8fc8ff, 6, 0.25, 7);
    hitArea(x, z, r, this.dmg(), { kb: 4, fx: 0xa8d8ff }, this.s);
    sfx(['tink1', 'tink2'], { vol: 0.2, rate: 1.2, gap: 0.06 });
  }
  dispose() { for (const s of this.stars) { stopFx(s.core); stopFx(s.halo); } this.stars.length = 0; }
}

// ============================================================ 2. Orbit Swords
class HeartOrbit extends Weapon {
  pool!: Pool; ph = 0; pulseT = 1; hearts: { x: number; y: number; z: number }[] = [];
  init() {
    const g = geoOf('kk_sword_1handed', 1.05); const m = ((Array.isArray(g.mat) ? g.mat[0] : g.mat) as THREE.MeshStandardMaterial).clone();
    m.emissive = new THREE.Color(0x9fc8ff); m.emissiveIntensity = 0.5; m.metalness = 0.25; m.roughness = 0.3;
    this.pool = new Pool(g.geo, m, 12, true);
  }
  cd() { return 99; }
  fire() { return true; }
  tick(dt: number) { withOutline(() => this.orbit(dt)); }
  private orbit(dt: number) {
    const n = !this.on ? 0 : this.evo ? 6 : 2 + this.L(2) + this.L(5) + this.L(8);
    const r = (this.evo ? 2.5 : 1.7 * (1 + 0.2 * this.L(3))) * this.area; const spd = (this.evo ? 3.2 : 2.6 * (1 + 0.25 * this.L(6))) * this.ps;
    const dmg = this.evo ? 22 : 9 + 4 * this.L(4) + 6 * this.L(7); const sc = (this.evo ? 1.3 : 1) * Math.sqrt(this.area);
    this.ph += dt * spd; this.hearts.length = 0;
    for (let k = 0; k < n; k++) {
      const a = this.ph + (k / n) * Math.PI * 2; const ca = Math.cos(a), sa = Math.sin(a);
      const x = P().x + ca * r, z = P().z + sa * r, y = 0.85 + Math.sin(this.ph * 2 + k) * 0.08;
      this.hearts.push({ x, y, z });
      // blade points outward, edge leading, slightly tipped down like a thrown spin
      _q.setFromUnitVectors(UP, _s.set(ca, -0.12, sa).normalize()); _q.multiply(new THREE.Quaternion().setFromAxisAngle(UP, Math.PI / 2));
      this.pool.add(_p.set(x, y, z), _q, sc);
      // light trail behind the tip and the middle of the blade (tangent direction)
      const tx = -sa, tz = ca;
      streak(P().x + ca * (r + 0.42 * sc) - tx * 0.25, y, P().z + sa * (r + 0.42 * sc) - tz * 0.25, tx, 0, tz, 0.16 * sc, 0x9fd4ff, 0.12, 4.5, 0.85);
      streak(x - tx * 0.3, y, z - tz * 0.3, tx, 0, tz, 0.12 * sc, 0x5f9cff, 0.1, 4, 0.5);
      if (Math.random() < 0.15) glint('star_07', _p.set(x + R(-0.2, 0.2), y + R(-0.1, 0.1), z + R(-0.2, 0.2)), R(0.1, 0.2), 0xcfe8ff, R(0.2, 0.35), { grow: -0.6 });
      enemies.query(x, z, 0.45 * sc, (j) => {
        if (!enemies.gate('heart', j, 0.45, G.t)) return;
        hitEnemy(j, dmg, P().x, P().z, { kb: 6, fx: 0xcfe6ff }, this.s);
        slashHit(enemies.x[j], enemies.scale[j] * 0.55, enemies.z[j], 0x8fc4ff, 1.3, -a);
        sparks(enemies.x[j], enemies.scale[j] * 0.55, enemies.z[j], 0xffe6b8, 3, 4);
        sfx(['blade1', 'blade2', 'blade3'], { vol: 0.16, gap: 0.08, rate: 1.25 });
      });
    }
    this.pool.end();
    if (this.evo) {
      this.pulseT -= dt;
      if (this.pulseT <= 0) {
        this.pulseT = 1.3; const R0 = 3.8 * this.area;
        decal(P(), R0 * 2, { ring: true, color: 0x6ab0ff, add: true, life: 0.5, alpha: 1.3, follow: G.player.root });
        flat(_p.set(P().x, 0.06, P().z), 'magic_04', R0 * 1.6, 0x7fb8ff, 0.5, { spin: 2, alpha: 0.6, follow: G.player.root });
        for (let k = 0; k < 14; k++) { const a = (k / 14) * 6.283; streak(P().x + Math.cos(a) * 1.2, 0.7, P().z + Math.sin(a) * 1.2, Math.cos(a), 0, Math.sin(a), 0.2, 0xcfe8ff, 0.3, 6); glint('trace_06', _p.set(P().x + Math.cos(a) * 1.2, 0.7, P().z + Math.sin(a) * 1.2), 0.2, 0xbfe0ff, 0.35, { velAxis: true, vel: V(Math.cos(a) * 9, 0, Math.sin(a) * 9), drag: 3, aspect: 5, grow: 0 }); }
        flash(_p.set(P().x, 1.2, P().z), 0x8fc0ff, 5, 0.3, 8);
        hitArea(P().x, P().z, R0, 20, { kb: 5, fx: 0xbfe0ff }, this.s); sfx('magic4', { vol: 0.25, rate: 1.3 });
      }
    }
  }
  dispose() { this.pool.end(); }
}

// ============================================================ 3. Thunder Staff
class Thunder extends Weapon {
  cd() { return this.evo ? 0.8 : 1.7 * (this.lv >= 5 ? 0.85 : 1); }
  fire() {
    const strikes = this.evo ? 4 : 1 + this.L(4) + this.L(8); const chain = this.evo ? 5 : 1 + this.L(2) + this.L(6);
    const dmg = this.evo ? 46 : 18 + 8 * this.L(3) + 10 * this.L(7);
    const used = new Set<number>(); let any = false;
    for (let s = 0; s < strikes; s++) {
      const first = s === 0 ? nearestT(P().x, P().z, 10, used) : enemies.randomNear(P().x, P().z, 10);
      if (first < 0 || used.has(first)) continue; any = true;
      let prev = -1, cur = first; const hits: number[] = [];
      for (let c = 0; c <= chain && cur >= 0; c++) { hits.push(cur); used.add(cur); prev = cur; cur = nearestT(enemies.x[prev], enemies.z[prev], 4, used); }
      hits.forEach((j, k) => later(() => {
        if (!enemies.alive[j]) return;
        const p = V(enemies.x[j], 0, enemies.z[j]);
        if (k === 0) this.strike(p, j, dmg); else { const q = hits[k - 1]; this.arc(V(enemies.x[q], 0.6, enemies.z[q]), V(p.x, 0.6, p.z)); this.zap(p, j, dmg * 0.8); }
      }, s * 0.11 + k * 0.08));
    }
    if (!any) return false;
    if (this.evo) { fb('ElectricRing', V(P().x, 0.5, P().z), 3.4 * this.area, { add: true, fps: 50, color: 0x9cc0ff }); }
    return true;
  }
  strike(p: THREE.Vector3, j: number, dmg: number) {
    const top = p.clone().add(V(R(-1.4, 1.4), 8, R(-1.4, 1.4)));
    const pts = bolt(top, p.clone().setY(0.05), 9, 0.6, 0.3, 0.24);
    for (let b = 0; b < 3; b++) { const s0 = pts[2 + ((Math.random() * 5) | 0)]; bolt(s0, s0.clone().add(V(R(-1.8, 1.8), -R(1, 2.4), R(-1.8, 1.8))), 4, 0.35, 0.14, 0.16); }
    beam(top, p.clone().setY(0), ['spark_05', 'spark_06'], 2.6, 0x5a7cff, 0.16, { flick: 0.05, opacity: 0.35 });
    juice.dim = Math.max(juice.dim, 0.16);
    fb('impact08', _p.set(p.x, 0.6, p.z), 2.4, { add: true, color: 0xcfe0ff, fps: 60, frames: 40 });
    fbPop('v_strike', _p.set(p.x, 2.2, p.z), 5.2, 0x3a6aff, { fps: 45, frames: 34, rot: 0, glow: 0xe0ecff });
    fbPop('v_zap', _p.set(p.x, 0.7, p.z), 2.6, 0x4a6aff, { fps: 50, frames: 40, glow: 0xe0ecff });
    glint('magic_05', _p.set(p.x, 0.4, p.z), 3.0, 0xbfd8ff, 0.18, { grow: 0.3 });
    glint('spotlight_04', _p.set(p.x, 0.3, p.z), 1.4, 0x7aa8ff, 0.25);
    fb('ElectricRing', _p.set(p.x, 0.4, p.z), 1.6, { add: true, fps: 60, color: 0x9cc0ff });
    flat(_p.set(p.x, 0.04, p.z), 'scorch_02', 1.8, 0x3a4a7a, 1.8, { normal: true, alpha: 0.55 });
    flat(_p.set(p.x, 0.05, p.z), 'circle_03', 0.6, 0x9cc8ff, 0.35, { grow: 4, alpha: 0.9 });
    sparks(p.x, 0.3, p.z, 0xdff0ff, 9, 6);
    flash(_p.set(p.x, 2, p.z), 0x9cc8ff, 16, 0.2, 11);
    sfx('thunder', { vol: 0.42, gap: 0.18, max: 2, rate: R(0.9, 1.15) });
    hitEnemy(j, dmg, P().x, P().z, { kb: 2, fx: 0xcfe6ff, stop: 0.04, shake: 0.16, stun: 0.25 }, this.s);
    if (this.evo) hitArea(p.x, p.z, 1.3, dmg * 0.5, { kb: 3, fx: null, stun: 0.2 }, this.s);
  }
  zap(p: THREE.Vector3, j: number, dmg: number) {
    glint('magic_05', _p.set(p.x, 0.6, p.z), 1.4, 0xa8c8ff, 0.15, { grow: 0.3 }); sparks(p.x, 0.6, p.z, 0xdff0ff, 4, 4);
    fbPop('v_zap', _p.set(p.x, 0.6, p.z), 1.7, 0x4a6aff, { fps: 60, frames: 36, glow: 0xe0ecff });
    hitEnemy(j, dmg, p.x, p.z, { kb: 1, fx: 0xcfe6ff, stun: 0.2 }, this.s);
  }
  arc(a: THREE.Vector3, b: THREE.Vector3) { bolt(a, b, 5, 0.3, 0.2, 0.22); }
}

// ============================================================ 4. Whirlwind Slash
class SpinSlash extends Weapon {
  cd() { return this.evo ? 1.05 : 1.35 * (this.lv >= 4 ? 0.88 : 1); }
  rad() { return (this.evo ? 3.4 : 2.3 * (1 + 0.15 * this.L(2) + 0.15 * this.L(5))) * this.area; }
  dmg() { return this.evo ? 46 : 15 + 6 * this.L(3) + 8 * this.L(6) + 10 * this.L(8); }
  fire() {
    let any = false; enemies.query(P().x, P().z, this.rad() + 0.5, () => { any = true; return true; }); if (!any) return false;
    if (G.player.plant <= 0.1 && this.s.active < SK.slash.dur - 0.4) G.player.play('sw4', 1.6, 0.5, true);
    later(() => this.spin(1), 0.16 / this.ps);
    if (this.evo || this.lv >= 7) later(() => this.spin(-1), 0.36 / this.ps);
    return true;
  }
  spin(dir: number) { withOutline(() => this.sweep(dir)); }
  private sweep(dir: number) {
    const c = P().clone(); const rz = R(0, 6.28); const r = this.rad(); const k = r / 2.3; const root = G.player.root;
    // two crescent sweeps from the CC0 slash sheet, lying flat around the hero, over a faint motion blur
    const hot = this.evo ? 0x4aa0ff : 0xff9a30;
    fb('slashC', _p.set(c.x, 0.75, c.z), 2.8 * r, { add: true, ground: true, color: hot, fps: 28, frames: 6, rot: rz, bright: 1.1, opacity: 0.9, follow: root });
    fb('slashC', _p.set(c.x, 0.8, c.z), 2.5 * r, { add: true, ground: true, color: this.evo ? 0xbfe0ff : 0xffe0a8, fps: 30, start: 6, frames: 12, rot: rz + Math.PI * 0.9, bright: 0.9, opacity: 0.75, follow: root, delay: 0.05 });
    for (let n = 0; n < 2; n++) fbPop('v_heavy', _p.set(c.x, 0.6 + n * 0.05, c.z), 2.5 * r, hot, { ground: true, fps: 64, frames: 40, rot: rz + n * Math.PI, follow: root, delay: n * 0.04 });
    flat(_p.set(c.x, 0.7, c.z), 'twirl_01', 4.6 * k, this.evo ? 0x6ab0ff : 0xffb060, 0.26, { spin: -6 * dir, rz, alpha: 0.35, follow: root });
    flat(_p.set(c.x, 0.05, c.z), 'circle_02', 1.5, 0xe0ecff, 0.35, { grow: 2.4 * k, alpha: 0.6 });
    sfx(['blade1', 'blade2', 'blade3'], { vol: 0.5, gap: 0.1 });
    if (this.evo) { // vacuum blades fly outward in a ring
      for (let n = 0; n < 8; n++) { const a = rz + (n / 8) * 6.283; fb('slashC', _p.set(c.x + Math.cos(a) * r * 0.8, 0.65, c.z + Math.sin(a) * r * 0.8), 2.0 * k, { add: true, ground: true, color: 0x9fd0ff, fps: 40, start: 24, frames: 30, rot: -a - 0.8, bright: 1.6, delay: n * 0.02, vel: V(Math.cos(a) * 3, 0, Math.sin(a) * 3) }); }
      flash(_p.set(c.x, 1, c.z), 0x9fc8ff, 5, 0.25, 7);
    }
    let hits = 0;
    enemies.query(c.x, c.z, r, (j) => {
      hits++; const dx = enemies.x[j] - c.x, dz = enemies.z[j] - c.z;
      hitEnemy(j, this.dmg(), c.x, c.z, { kb: 7, fx: 0xfff0d8, stop: hits < 3 ? 0.03 : 0, shake: 0.1 }, this.s);
      if (hits < 14) {
        const y = enemies.scale[j] * 0.55; slashHit(enemies.x[j], y, enemies.z[j], 0xffb860, 1.5, Math.atan2(dz, dx) + 1.2);
        sparks(enemies.x[j], y, enemies.z[j], 0xffe2a8, 3, 4);
      }
    });
  }
}

// ============================================================ 5. Boomerang Axe
interface Axe { x: number; z: number; y: number; dx: number; dz: number; d: number; out: boolean; t: number; spin: number; range: number; big: number }
class BoomerangAxe extends Weapon {
  pool!: Pool; axes: Axe[] = [];
  init() { const g = geoOf('kk_axe_1handed', 0.75); this.pool = new Pool(g.geo, g.mat, 24, true); }
  cd() { return this.evo ? 1.4 : 1.7 * (this.lv >= 7 ? 0.85 : 1); }
  dmg() { return this.evo ? 38 : 14 + 6 * this.L(3) + 8 * this.L(6); }
  fire() {
    const n = this.evo ? 2 : 1 + this.L(2) + this.L(5) + this.L(8); const base = Math.atan2(G.aim.x, G.aim.z);
    const range = (this.evo ? 7.5 : 5.5 * (1 + 0.2 * this.L(4))) * Math.sqrt(this.area);
    const dirs: number[] = [];
    if (this.evo) for (let k = 0; k < n; k++) { dirs.push(base + (k - (n - 1) / 2) * 0.35, base + Math.PI + (k - (n - 1) / 2) * 0.35); }
    else for (let k = 0; k < n; k++) dirs.push(base + (k - (n - 1) / 2) * 0.32);
    dirs.forEach((a, k) => later(() => { this.axes.push({ x: P().x, z: P().z, y: 1.0, dx: Math.sin(a), dz: Math.cos(a), d: 0, out: true, t: 0, spin: R(0, 6), range, big: this.evo ? 1.5 : 1 }); sfx(['whoosh3', 'whoosh2'], { vol: 0.35, gap: 0.05, rate: 1.2 }); }, 0.2 / this.ps + k * 0.05));
    return true;
  }
  tick(dt: number) {
    const sp = 10 * this.ps;
    for (let i = this.axes.length - 1; i >= 0; i--) {
      const a = this.axes[i]; a.t += dt; a.spin += dt * 18;
      if (a.out) { const v = sp * Math.max(0.15, 1 - a.d / a.range); a.d += v * dt; a.x += a.dx * v * dt; a.z += a.dz * v * dt; if (a.d >= a.range * 0.98) a.out = false; }
      else { const dx = P().x - a.x, dz = P().z - a.z, L = Math.hypot(dx, dz); const v = Math.min(sp * 1.3, 2 + a.t * 6); if (L < 0.6) { this.axes.splice(i, 1); continue; } a.x += dx / L * v * dt; a.z += dz / L * v * dt; }
      _q.setFromEuler(_e.set(Math.PI / 2, 0, -a.spin)); this.pool.add(_p.set(a.x, a.y, a.z), _q, a.big * Math.sqrt(this.area));
      glint('trace_02', _p.set(a.x, a.y, a.z), 1.0 * a.big, 0xeaf2ff, 0.14, { rot: a.spin, grow: 0.2, opacity: 0.55 });
      if (Math.random() < 0.5) flat(_p.set(a.x, a.y - 0.05, a.z), 'twirl_03', 1.3 * a.big, 0xffffff, 0.12, { rz: -a.spin, alpha: 0.35 });
      const key = 'axe' + (a.out ? 'o' : 'i') + i;
      enemies.query(a.x, a.z, 0.55 * a.big * Math.sqrt(this.area), (j) => {
        if (!enemies.gate(key, j, 0.3, G.t)) return;
        hitEnemy(j, this.dmg(), a.x - a.dx, a.z - a.dz, { kb: 5, fx: 0xfff0e0 }, this.s);
        slashHit(enemies.x[j], enemies.scale[j] * 0.55, enemies.z[j], 0xffd090, 1.2); sparks(enemies.x[j], enemies.scale[j] * 0.55, enemies.z[j], 0xffd8a0, 3, 4);
        sfx(['hit1', 'hit2', 'hit3'], { vol: 0.25, gap: 0.05 });
      });
    }
    this.pool.end();
  }
  dispose() { this.axes.length = 0; this.pool.end(); }
}

// ============================================================ 6. Ice Shard
class IceShard extends Weapon {
  stormT = 0;
  cd() { return this.evo ? 1.25 : 2.3; }
  dmg() { return this.evo ? 30 : 12 + 5 * this.L(3) + 8 * this.L(7); }
  fire() {
    const c = P().clone(); const N = this.evo ? 12 : 6 + 2 * this.L(2) + 2 * this.L(5) + 3 * this.L(8); const base = R(0, 6.28);
    const rr0 = 2.2 * this.area * (1 + 0.15 * this.L(4));
    sfx('magic3', { vol: 0.3, gap: 0.3, rate: 1.1 });
    const rings = this.evo ? 2 : 1;
    for (let ring = 0; ring < rings; ring++) for (let i = 0; i < N; i++) {
      const a = base + (i / N) * Math.PI * 2 + ring * 0.25, rr = rr0 * (ring ? 1.55 : 1) * R(0.85, 1.1);
      later(() => this.spike(V(c.x + Math.cos(a) * rr, 0, c.z + Math.sin(a) * rr), a), 0.15 + i * 0.035 + ring * 0.25);
    }
    return true;
  }
  spike(p: THREE.Vector3, a: number) {
    decal(p, 2.0, { map: true, color: 0xdff4ff, grow: 0.12, life: 1.6, hold: 0.9, alpha: 0.55 });
    decal(p, 1.6, { color: 0x6cc8ff, add: true, grow: 0.08, life: 0.9, hold: 0.2, alpha: 0.5 });
    const g = new THREE.Group(); g.position.copy(p); scene.add(g);
    const tilt = R(0.15, 0.45); const spikes: { m: THREE.Mesh; h: number; w: number; d: number }[] = [];
    const axis = V(-Math.sin(a), 0, Math.cos(a));
    for (let j = 0; j < 3; j++) {
      const m = new THREE.Mesh(crystalGeo, M.ice); const h = j === 0 ? R(1.3, 1.7) : R(0.55, 0.95), w = j === 0 ? 0.62 : 0.38;
      m.scale.set(w, 0.001, w); m.position.set(j ? R(-0.25, 0.25) : 0, -0.05, j ? R(-0.25, 0.25) : 0);
      m.rotation.set(R(-0.2, 0.2), R(0, 6.28), j ? R(-0.6, 0.6) : 0); m.rotateOnWorldAxis(axis, -tilt); m.castShadow = true; g.add(m); spikes.push({ m, h, w, d: j * 0.04 });
    }
    glint('f_sparkle', _p.set(p.x, 0.9, p.z), 0.9, 0x9ad8ff, 0.3);
    flash(_p.set(p.x, 0.9, p.z), 0x8fd4ff, 2, 0.3, 4);
    sfx(['tink1', 'tink2'], { vol: 0.2, gap: 0.05, rate: R(0.8, 1.1) });
    const fr = 1.0 * (1 + 0.5 * this.L(6)) * (this.evo ? 1.5 : 1);
    hitArea(p.x, p.z, 1.0, this.dmg(), { frost: fr, fx: 0xbfe8ff, kb: 3 }, this.s);
    let t = 0;
    every((dt) => {
      t += dt;
      for (const s of spikes) { const k = THREE.MathUtils.clamp((t - s.d) / 0.13, 0, 1); const e = k < 1 ? 1 - Math.pow(1 - k, 3) * Math.cos(k * 4) : 1; s.m.scale.set(s.w, s.h * Math.max(0.001, e * (1 + 0.12 * Math.sin(Math.min(1, k) * Math.PI))), s.w); }
      if (t > 0.85) { this.shatter(g, p, spikes); return true; }
      return false;
    });
  }
  shatter(g: THREE.Group, p: THREE.Vector3, spikes: { h: number }[]) {
    scene.remove(g);
    for (const s of spikes) for (let k = 0; k < 5; k++) {
      const sc = R(0.08, 0.17); const pos = V(p.x + R(-0.3, 0.3), R(0.1, s.h * 0.9), p.z + R(-0.3, 0.3));
      const v = pos.clone().sub(p).setY(0).normalize().multiplyScalar(R(1.5, 4)).setY(R(2, 5));
      debris('iceShard', pos, v, V(sc, sc * R(1.2, 2.2), sc), R(0.7, 1.1), { g: 16, bounce: 0.35 });
    }
    for (let k = 0; k < 3; k++) glint('f_sparkle', _p.set(p.x + R(-0.5, 0.5), R(0.3, 1.4), p.z + R(-0.5, 0.5)), R(0.4, 0.8), 0xcff0ff, 0.4, { vel: V(R(-1, 1), R(1, 2), R(-1, 1)), g: 3 });
    sfx(['glass1', 'glass2', 'glass3'], { vol: 0.22, gap: 0.08, max: 3 });
    hitArea(p.x, p.z, 1.1, this.dmg() * 0.5, { frost: 0.8, fx: null, kb: 2, noNum: false }, this.s);
  }
  tick(dt: number) {
    if (!this.evo) return;
    const r = 3.6 * this.area; const c = P();
    for (let k = 0; k < 3; k++) { const a = R(0, 6.28), rr = R(0.5, r); const vt = V(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(R(2, 4)); glint(Math.random() < 0.5 ? 'f_sparkle' : 'f_pollen', _p.set(c.x + Math.cos(a) * rr, R(0.2, 2.2), c.z + Math.sin(a) * rr), R(0.1, 0.24), 0xeaf8ff, R(0.5, 0.9), { vel: vt.setY(R(-0.5, 0.2)), grow: 0, normal: false }); }
    this.stormT -= dt;
    if (this.stormT <= 0) { this.stormT = 0.5; hitArea(c.x, c.z, r, 7, { frost: 1.2, fx: null, kb: 0.5, noNum: true, sound: false }, this.s); }
  }
}

// ============================================================ 7. Meteor (molten rock, real fire)
class Meteor extends Weapon {
  cd() { return this.evo ? 1.7 : 2.6 * (this.lv >= 5 ? 0.85 : 1); }
  dmg() { return this.evo ? 70 : 40 + 15 * this.L(2) + 20 * this.L(6); }
  rad() { return 2.3 * this.area * (1 + 0.15 * this.L(3) + 0.2 * this.L(7)); }
  fire() {
    const n = this.evo ? 5 : 1 + this.L(4) + this.L(8);
    if (!enemies.count) return false;
    sfx(['fire1', 'fire3'], { vol: 0.4, gap: 0.2 });
    for (let k = 0; k < n; k++) later(() => {
      const j = k === 0 ? nearestT(P().x, P().z, 10) : enemies.randomNear(P().x, P().z, 10);
      const tgt = j >= 0 ? V(enemies.x[j], 0, enemies.z[j]) : V(P().x + R(-5, 5), 0, P().z + R(-5, 5));
      this.drop(tgt, this.evo ? 0.8 : 1);
    }, k * (this.evo ? 0.16 : 0.22));
    if (this.evo) juice.dim = Math.max(juice.dim, 0.35);
    return true;
  }
  drop(tgt: THREE.Vector3, s: number) {
    const start = tgt.clone().add(V(-3.2, 11, -2.4));
    const g = new THREE.Group(); const cr = new THREE.Mesh(rockGeo, M.magma); cr.scale.setScalar(1.05 * s); cr.rotation.set(R(0, 6), R(0, 6), 0); g.add(cr);
    g.position.copy(start); scene.add(g);
    const aura = glint('circle_05', start, 2.0 * s, 0xff6a20, 9, { grow: 0, opacity: 0.6 });
    decal(tgt, 2.4 * this.rad() / 2.3, { color: 0xff6a20, add: true, grow: 0.5, life: 0.62, hold: 0.5, alpha: 0.35 });
    let t = 0; const T0 = 0.62; const dir = tgt.clone().sub(start); const back = dir.clone().normalize().multiplyScalar(-0.5);
    every((dt) => {
      t += dt; const k = Math.min(1, t / T0); const e = k * k * (0.6 + 0.4 * k);
      g.position.copy(start).addScaledVector(dir, e); aura.x = g.position.x; aura.y = g.position.y; aura.z = g.position.z; cr.rotation.x += dt * 5; cr.rotation.y += dt * 3;
      fb('FireBall01', _p.copy(g.position).addScaledVector(back, 0.3), R(1.0, 1.3) * (0.7 + k * 0.6) * s, { add: true, color: 0xffb070, opacity: 0.9, fps: 60, frames: 40, start: R(0, 10), vel: back.clone().multiplyScalar(2) });
      if (Math.random() < 0.7) fb('SmallFlame01', _p.copy(g.position).add(back), 1.0 * s, { add: true, color: 0xffd0a0, fps: 60, vel: back.clone().multiplyScalar(4).add(V(R(-0.5, 0.5), 0, R(-0.5, 0.5))) });
      if (Math.random() < 0.5) glint('trace_06', _p.copy(g.position).addScaledVector(back, R(0.5, 1.5)), R(0.1, 0.2), 0xffa040, R(0.3, 0.5), { vel: back.clone().multiplyScalar(R(3, 6)).add(V(R(-1, 1), R(-1, 1), R(-1, 1))), velAxis: true, aspect: 3, g: 6, grow: -0.5 });
      if (k >= 1) { scene.remove(g); stopFx(aura); this.impact(tgt, s); return true; }
      return false;
    });
  }
  impact(p: THREE.Vector3, s: number) {
    const r = this.rad() * s; const k = r / 2.3;
    fb('Explosion02HD', _p.set(p.x, 1.15 * k, p.z), 4.0 * k, { bright: 1.25, fps: 30, color: 0xffffff });
    decal(p, 3.2 * k, { ring: true, color: 0xffd8a0, add: true, life: 0.45, alpha: 1.6 });
    decal(p, 7.5 * k, { ring: true, color: 0xff7a30, add: true, life: 0.7, alpha: 0.9 });
    decal(p, 3.6 * k, { color: 0x1a120e, grow: 0.06, life: 3.2, hold: 2, alpha: 0.55 });
    decal(p, 2.2 * k, { color: 0xff5a10, add: true, grow: 0.06, life: 1.6, hold: 0.4, alpha: 0.5 });
    glint('f_nova', _p.set(p.x, 0.8, p.z), 2.6 * k, 0xffb060, 0.25, { grow: 0.6 });
    flash(_p.set(p.x, 1.6, p.z), 0xff8a30, 16, 0.45, 10);
    for (let n = 0; n < 10; n++) { const sc = R(0.07, 0.15); const a = R(0, 6.28); debris('magma', _p.set(p.x, 0.3, p.z), V(Math.cos(a) * R(2, 6), R(3, 7), Math.sin(a) * R(2, 6)), sc, R(0.8, 1.3), { g: 18, spin: 15 }); }
    for (let n = 0; n < 14; n++) glint('trace_06', _p.set(p.x, 0.4, p.z), R(0.14, 0.26), 0xffa040, R(0.5, 0.9), { vel: V(R(-6, 6), R(3, 9), R(-6, 6)), g: 14, grow: -0.5, velAxis: true, aspect: 3, bright: 1.5 });
    hitArea(p.x, p.z, r, this.dmg(), { kb: 9, fx: 0xffc890, stop: 0.05, burn: 1.5 }, this.s);
    shake(0.3); hitstop(0.04);
    sfx('boom', { vol: 0.5, gap: 0.08, max: 3 }); sfx(['rock1', 'rock2'], { vol: 0.35, gap: 0.08 });
  }
}

// ============================================================ 8. Arcane Orbs
class MagicBook extends Weapon {
  orbs: { core: any; halo: any }[] = []; ph = 0; auraT = 0; sanct: any = null;
  cd() { return 99; }
  fire() { return true; }
  ensure(n: number) {
    while (this.orbs.length < n) this.orbs.push({ core: glint('magic_05', P(), 0.6, 0xf0ecff, 1e9, { grow: 0, fadeIn: 0.01, spin: 3, bright: 1.3 }), halo: glint('circle_05', P(), 1.25, 0x6a4cff, 1e9, { grow: 0, fadeIn: 0.01, opacity: 0.6 }) });
    while (this.orbs.length > n) { const o = this.orbs.pop()!; stopFx(o.core); stopFx(o.halo); }
  }
  tick(dt: number) {
    const n = !this.on ? 0 : this.evo ? 5 : 2 + this.L(2) + this.L(5) + this.L(8); this.ensure(n);
    const r = (this.evo ? 2.6 : 1.9 * (1 + 0.15 * this.L(4))) * this.area; const spd = 2.7 * (1 + 0.2 * this.L(6)) * this.ps * (this.evo ? 1.15 : 1);
    const dmg = this.evo ? 28 : 10 + 5 * this.L(3) + 7 * this.L(7); this.ph += dt * spd;
    this.orbs.forEach((o, k) => { const flame = Math.random() < dt * 22;
      const ph = this.ph + (k / n) * Math.PI * 2; const y = 1.0 + Math.sin(ph * 2) * 0.12;
      const pos = V(P().x + Math.cos(ph) * r, y, P().z + Math.sin(ph) * r);
      for (const g of [o.core, o.halo]) { g.x = pos.x; g.y = pos.y; g.z = pos.z; }
      // violet magic fire wrapped around a white core, trailing behind the orbit
      const tx = -Math.sin(ph), tz = Math.cos(ph);
      if (flame) fb('FireBall01g', _p.set(pos.x + R(-0.06, 0.06), pos.y + R(-0.06, 0.06), pos.z + R(-0.06, 0.06)), R(0.85, 1.05), { add: true, color: 0x7a52ff, opacity: 0.9, fps: 60, frames: 18, start: R(0, 10), vel: V(-tx * 1.2, 0.5, -tz * 1.2) });
      if (Math.random() < 0.4) glint('star_07', _p.set(pos.x + R(-0.2, 0.2), pos.y + R(-0.2, 0.2), pos.z + R(-0.2, 0.2)), R(0.1, 0.2), 0xd8c8ff, R(0.3, 0.5), { vel: V(-tx, R(0.2, 0.6), -tz), grow: -0.6 });
      enemies.query(pos.x, pos.z, 0.6, (j) => {
        if (!enemies.gate('book', j, 0.45, G.t)) return;
        hitEnemy(j, dmg, P().x, P().z, { kb: 6, fx: 0xb8a0ff }, this.s);
        glint('magic_05', V(enemies.x[j], 0.6, enemies.z[j]), 1.1, 0xc8b0ff, 0.16, { grow: 0.5 }); sparks(enemies.x[j], 0.6, enemies.z[j], 0xd0c0ff, 4, 4);
        sfx(['magic1', 'magic2'], { vol: 0.16, gap: 0.08, rate: 1.4 });
      });
    });
    if (this.evo) { // arcane circle under the hero
      const R0 = 3.2 * this.area;
      if (!this.sanct || this.sanct.t > this.sanct.life - 0.2) this.sanct = decal(P(), R0 * 2, { color: 0x7a5cff, add: true, grow: 0.3, life: 1e9, hold: 1e9, alpha: 0.3, follow: G.player.root });
      if (Math.random() < 0.6) { const a = R(0, 6.28), rr = R(0.3, R0); glint(Math.random() < 0.5 ? 'f_pearl' : 'star_07', V(P().x + Math.cos(a) * rr, 0.1, P().z + Math.sin(a) * rr), R(0.12, 0.25), 0xc8b8ff, R(0.8, 1.4), { vel: V(0, R(0.6, 1.4), 0), grow: -0.3 }); }
      if (Math.random() < dt * 2) flat(V(P().x, 0.05, P().z), 'magic_04', R0 * 2, 0x9a80ff, 1.2, { alpha: 0.4, spin: 0.6, follow: G.player.root });
      this.auraT -= dt; if (this.auraT <= 0) { this.auraT = 0.5; hitArea(P().x, P().z, R0, 9, { slow: 0.6, fx: null, kb: 0, noNum: true, sound: false }, this.s); }
    }
  }
  dispose() { this.ensure(0); if (this.sanct) this.sanct.life = 0; }
}

// ============================================================ 9. Light Bow
interface Arrow { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; pierce: number; hit: Set<number>; core: any; rain?: boolean }
class LightBow extends Weapon {
  arrows: Arrow[] = []; rainT = 0.5;
  cd() { return this.evo ? 1.0 : 1.25 * (this.lv >= 6 ? 0.85 : 1); }
  dmg() { return this.evo ? 22 : 9 + 4 * this.L(3) + 6 * this.L(7); }
  fire() {
    const n = this.evo ? 5 : 3 + this.L(2) + this.L(5) + 2 * this.L(8); const base = Math.atan2(G.aim.x, G.aim.z); const spread = 0.7;
    sfx(['draw1', 'draw2'], { vol: 0.5, gap: 0.1 });
    const h = handPos();
    for (let k = 0; k < n; k++) {
      const a = base + (n === 1 ? 0 : (k / (n - 1) - 0.5) * spread); const sp = 16 * this.ps;
      this.add({ x: h.x, y: 0.95, z: h.z, vx: Math.sin(a) * sp, vy: 0, vz: Math.cos(a) * sp, life: 0.9, pierce: this.evo ? 4 : 2 + this.L(4), hit: new Set(), core: null });
    }
    glint('muzzle_02', _p.set(h.x + G.aim.x * 0.4, 0.95, h.z + G.aim.z * 0.4), 0.9, 0xfff0b0, 0.15, { grow: 0.5 });
    return true;
  }
  add(a: Arrow) { a.core = fb('v_arrow', _p.set(a.x, a.y, a.z), 1.5, { loop: true, life: 99, fps: 30, color: 0xffb020, velAxis: true, vel: V(a.vx, a.vy, a.vz), fade: 0.001 }); this.arrows.push(a); }
  tick(dt: number) {
    if (this.evo) {
      this.rainT -= dt;
      if (this.rainT <= 0) {
        this.rainT = 0.9 / this.ps; const j = enemies.randomNear(P().x + G.aim.x * 4, P().z + G.aim.z * 4, 7);
        const c = j >= 0 ? V(enemies.x[j], 0, enemies.z[j]) : V(P().x + G.aim.x * 5, 0, P().z + G.aim.z * 5);
        decal(c, 4.5 * this.area, { color: 0xfff0b0, add: true, grow: 0.3, life: 0.9, hold: 0.6, alpha: 0.25 });
        for (let k = 0; k < 18; k++) later(() => { const a = R(0, 6.28), rr = Math.sqrt(Math.random()) * 2.2 * this.area; const tx = c.x + Math.cos(a) * rr, tz = c.z + Math.sin(a) * rr;
          this.add({ x: tx - 1.2, y: 7, z: tz - 0.8, vx: 1.2 * 22 / 7, vy: -22, vz: 0.8 * 22 / 7, life: 1, pierce: 99, hit: new Set(), core: null, rain: true }); }, k * 0.03);
        sfx(['draw1', 'draw2'], { vol: 0.35, gap: 0.1, rate: 1.3 });
      }
    }
    for (let i = this.arrows.length - 1; i >= 0; i--) {
      const a = this.arrows[i]; a.life -= dt; a.x += a.vx * dt; a.y += a.vy * dt; a.z += a.vz * dt;
      const c = a.core; c.x = a.x; c.y = a.y; c.z = a.z; c.vx = a.vx; c.vy = a.vy; c.vz = a.vz;
      streak(a.x - a.vx * 0.02, a.y - a.vy * 0.02, a.z - a.vz * 0.02, a.vx, a.vy, a.vz, 0.2, 0xffd890, 0.1, 5, 0.8);
      let end = a.life <= 0;
      if (a.rain) {
        if (a.y <= 0.1) { end = true; glint('f_ring', _p.set(a.x, 0.2, a.z), 0.6, 0xfff0b0, 0.25, { grow: 1.5 }); flat(_p.set(a.x, 0.04, a.z), 'circle_03', 0.3, 0xfff0b0, 0.3, { grow: 2, alpha: 0.7 }); hitArea(a.x, a.z, 0.75 * this.area, this.dmg(), { kb: 2, fx: 0xfff8d0 }, this.s); sfx('hit3', { vol: 0.15, gap: 0.05, rate: 1.5 }); }
      } else {
        enemies.query(a.x, a.z, 0.2, (j) => {
          if (a.hit.has(j)) return; a.hit.add(j);
          hitEnemy(j, this.dmg(), a.x - a.vx, a.z - a.vz, { kb: 3, fx: 0xfff8d0 }, this.s);
          fbPop('v_ring', _p.set(a.x, a.y, a.z), 1.5, 0xffa020, { fps: 70, frames: 36 }); sparks(a.x, a.y, a.z, 0xffe0a0, 3, 4); sfx('hit3', { vol: 0.18, gap: 0.05, rate: 1.4 });
          if (--a.pierce <= 0) { end = true; return true; }
        });
      }
      if (end) { stopFx(a.core); this.arrows.splice(i, 1); }
    }
  }
  dispose() { for (const a of this.arrows) stopFx(a.core); this.arrows.length = 0; }
}

// ============================================================ 10. Fire Bottle
const POT_COLORS: [string, number][] = [['Red', 0xff6a20]];
class PotionBomb extends Weapon {
  idx = 0; protos: THREE.Object3D[] = [];
  init() {
    for (const [c] of POT_COLORS) {
      const tx = assets.potionTex[c]; const g = new THREE.Group();
      for (const { geo, mat } of bakeGeo(assets.models.potion, 0.55, 'mid')) {
        const src = (Array.isArray(mat) ? mat[0] : mat) as THREE.MeshStandardMaterial;
        const m = new THREE.MeshStandardMaterial({ map: tx?.map ?? null, emissiveMap: tx?.emi ?? null, emissive: tx?.emi ? 0xffffff : 0x000000, emissiveIntensity: 1.2, normalMap: assets.potionNormal ?? null, roughness: 0.25, metalness: 0.1, color: src.color });
        const mesh = new THREE.Mesh(geo, m); mesh.castShadow = true; g.add(mesh);
      }
      this.protos.push(g);
    }
  }
  cd() { return this.evo ? 1.5 : 1.6; }
  dmg() { return this.evo ? 14 : 8 + 3 * this.L(3) + 5 * this.L(7); }
  rad() { return (this.evo ? 2.6 : 1.4 * (1 + 0.2 * this.L(4) + 0.2 * this.L(8))) * this.area; }
  fire() {
    const n = this.evo ? 3 : 1 + this.L(2) + this.L(6);
    if (!enemies.count) return false;
    for (let k = 0; k < n; k++) later(() => {
      const j = k === 0 ? nearestT(P().x, P().z, 9) : enemies.randomNear(P().x, P().z, 9);
      const tgt = j >= 0 ? V(enemies.x[j], 0, enemies.z[j]) : V(P().x + G.aim.x * 4 + R(-1.5, 1.5), 0, P().z + G.aim.z * 4 + R(-1.5, 1.5));
      this.throw(tgt);
    }, 0.28 / this.ps + k * 0.12);
    return true;
  }
  throw(tgt: THREE.Vector3) {
    const ci = this.idx++ % POT_COLORS.length; const liq = POT_COLORS[ci][1]; const pot = this.protos[ci].clone(); scene.add(pot);
    const start = handPos().setY(1.55); pot.position.copy(start); const glow = glint('f_pearl', start, 0.4, liq, 9, { grow: 0 });
    const Tf = 0.62; let t = 0; const sx = R(6, 10), sz = R(-4, 4);
    sfx(['whoosh2', 'whoosh1'], { vol: 0.25, gap: 0.06, rate: 1.4 });
    every((dt) => {
      t += dt; const k = Math.min(1, t / Tf); pot.position.lerpVectors(start, _p.set(tgt.x, 0.2, tgt.z), k); pot.position.y += Math.sin(k * Math.PI) * 2.4 * (1 - k * 0.1);
      pot.rotation.x += sx * dt; pot.rotation.z += sz * dt; glow.x = pot.position.x; glow.y = pot.position.y; glow.z = pot.position.z;
      fb('SmallFlame01', _p.copy(pot.position).add(V(0, 0.25, 0)), 0.6, { add: true, color: 0xffd0a0, fps: 60, frames: 30, vel: V(0, 0.8, 0) });
      if (k >= 1) { scene.remove(pot); stopFx(glow); this.burst(tgt, liq); return true; }
      return false;
    });
  }
  burst(p: THREE.Vector3, liq: number) {
    const r = this.rad(); const k = r / 1.4;
    for (let n = 0; n < 12; n++) { const a = R(0, 6.28); debris('glass', _p.set(p.x, 0.25, p.z), V(Math.cos(a) * R(1.5, 4.5), R(1.5, 4.5), Math.sin(a) * R(1.5, 4.5)), V(R(0.5, 1.2), R(1, 2.5), R(0.2, 0.5)), R(0.6, 1.0), { g: 16, bounce: 0.4, spin: 20 }); }
    for (let n = 0; n < 16; n++) { const a = R(0, 6.28), sp = R(1, 4.2) * Math.sqrt(k); debris('drop', _p.set(p.x, 0.25, p.z), V(Math.cos(a) * sp, R(2, 5.5), Math.sin(a) * sp), R(0.6, 1.4), 1.6, { g: 15, stretch: 0.25, bounce: 0, color: 0xffa040, onEnd: (q: THREE.Vector3) => fb('SmallFlame01', q.clone().setY(0.25), R(0.5, 0.8), { add: true, color: 0xffd0a0, fps: 50 }) }); }
    fb('FireBall01', _p.set(p.x, 0.8 * k, p.z), 2.6 * k, { add: true, color: 0xffc080, fps: 50, frames: 40 });
    glint('f_nova', _p.set(p.x, 0.4, p.z), 1.8 * k, liq, 0.25, { grow: 0.6 });
    decal(p, 3.0 * k, { ring: true, color: 0xffa040, add: true, life: 0.35, alpha: 1.2 });
    flash(_p.set(p.x, 1.0, p.z), 0xff8030, 9, 0.4, 7);
    sfx(['glass1', 'glass2', 'glass3'], { vol: 0.4, gap: 0.06 }); sfx(['fire1', 'fire3'], { vol: 0.4, gap: 0.08 });
    hitArea(p.x, p.z, r * 1.1, this.dmg() * 1.5, { kb: 6, fx: 0xffb060 }, this.s);
    const dur = 2.4 * (1 + 0.3 * this.L(5)) * (this.evo ? 1.3 : 1);
    decal(p, r * 2, { color: 0xff5010, add: true, grow: 0.18, life: dur, hold: dur * 0.7, alpha: 0.38 });
    decal(p, r * 2.1, { color: 0x1a0e08, grow: 0.18, life: dur + 1.2, hold: dur, alpha: 0.55 });
    let t = 0, tick = 0;
    every((dt) => {
      t += dt; tick -= dt; if (t > dur - 0.2) return true;
      const fade = Math.min(1, (dur - t) / 0.8);
      // a sea of real flames (Unity VFX flipbook) licking up from the burning puddle
      if (Math.random() < dt * 9 * k * fade) { const a = R(0, 6.28), rr = Math.sqrt(Math.random()) * r * 0.85; const sz = R(0.9, 1.4) * (this.evo ? 1.25 : 1); fb('Flame02', _p.set(p.x + Math.cos(a) * rr, sz * 0.42, p.z + Math.sin(a) * rr), sz, { add: true, color: 0xffe0c0, fps: 44, rot: R(-0.15, 0.15) }); }
      if (Math.random() < dt * 10 * k) glint('trace_06', _p.set(p.x + R(-0.7, 0.7) * r, 0.2, p.z + R(-0.7, 0.7) * r), R(0.08, 0.16), 0xffa040, R(0.6, 1.0), { vel: V(R(-0.5, 0.5), R(1.5, 3), R(-0.5, 0.5)), velAxis: true, aspect: 2.5, grow: -0.5 });
      if (tick <= 0) { tick = 0.4; hitArea(p.x, p.z, r, this.dmg(), { kb: 0.5, fx: null, slow: 0.5, sound: false }, this.s); }
      return false;
    });
  }
}

// ============================================================ 11. Throwing Knives
interface Knife { x: number; z: number; vx: number; vz: number; life: number; pierce: number; hit: Set<number>; trail: any }
class Knives extends Weapon {
  pool!: Pool; ks: Knife[] = []; 
  init() { const g = geoOf('kk_dagger', 0.55); g.geo.rotateX(Math.PI / 2); this.pool = new Pool(g.geo, g.mat, 120); }
  cd() { return this.evo ? 0.11 : 0.55 * (this.lv >= 8 ? 0.8 : 1); }
  dmg() { return this.evo ? 16 : 7 + 3 * this.L(3) + 5 * this.L(7); }
  fire() {
    const n = this.evo ? 2 : 1 + this.L(2) + this.L(4) + this.L(6);
    for (let k = 0; k < n; k++) later(() => {
      const base = Math.atan2(G.aim.x, G.aim.z) + (this.evo ? R(-0.35, 0.35) : (k - (n - 1) / 2) * 0.12 + R(-0.04, 0.04)); const sp = 15 * this.ps; const h = handPos();
      this.ks.push({ x: h.x, z: h.z, vx: Math.sin(base) * sp, vz: Math.cos(base) * sp, life: 0.8, pierce: this.evo ? 3 : 1 + this.L(5), hit: new Set(), trail: null });
      sfx(['knife1', 'knife2'], { vol: 0.22, gap: this.evo ? 0.09 : 0.05, rate: 1.3 });
    }, k * 0.06);
    return true;
  }
  tick(dt: number) {
    for (let i = this.ks.length - 1; i >= 0; i--) {
      const k = this.ks[i]; k.life -= dt; k.x += k.vx * dt; k.z += k.vz * dt;
      _q.setFromUnitVectors(UP, _s.set(k.vx, 0, k.vz).normalize()); _q.setFromAxisAngle(UP, Math.atan2(k.vx, k.vz));
      this.pool.add(_p.set(k.x, 1.0, k.z), _q, 1);
      if (Math.random() < 0.6) glint('trace_03', _p.set(k.x - k.vx * 0.02, 1.0, k.z - k.vz * 0.02), 0.25, 0xe8f0ff, 0.12, { velAxis: true, vel: V(k.vx, 0, k.vz), aspect: 3.5, grow: 0, opacity: 0.7 });
      let end = k.life <= 0;
      enemies.query(k.x, k.z, 0.2, (j) => {
        if (k.hit.has(j)) return; k.hit.add(j);
        hitEnemy(j, this.dmg(), k.x - k.vx, k.z - k.vz, { kb: 2.5, fx: 0xe8f0ff }, this.s);
        slashHit(k.x, 0.9, k.z, 0xbfd8ff, 0.9, Math.atan2(k.vz, k.vx)); sparks(k.x, 0.9, k.z, 0xfff0d0, 2, 3);
        if (--k.pierce <= 0) { end = true; return true; }
      });
      if (end) this.ks.splice(i, 1);
    }
    this.pool.end();
  }
  dispose() { this.ks.length = 0; this.pool.end(); }
}

// ============================================================ 12. Wisps (blue-flame spirits)
interface Shot { x: number; y: number; z: number; vx: number; vz: number; tgt: number; life: number; core: any }
class Friend extends Weapon {
  ph = 0; shots: Shot[] = []; pos: THREE.Vector3[] = []; wisps: { core: any; halo: any }[] = [];
  cd() { return this.evo ? 0.55 : 1.0 * (this.lv >= 7 ? 0.8 : 1); }
  dmg() { return this.evo ? 16 : 8 + 4 * this.L(3) + 6 * this.L(6); }
  count() { return !this.on ? 0 : this.evo ? 4 : 2 + this.L(4) + this.L(8); }
  fire() {
    if (!this.pos.length || !enemies.count) return false;
    const shots = this.evo ? 3 : 1 + this.L(2);
    this.pos.forEach((p, fi) => { for (let k = 0; k < shots; k++) later(() => {
      const j = nearestT(p.x, p.z, 11); if (j < 0) return;
      this.shots.push({ x: p.x, y: p.y, z: p.z, vx: 0, vz: 0, tgt: j, life: 2, core: glint('magic_05', p, this.evo ? 0.55 : 0.45, 0xd8f0ff, 99, { grow: 0, fadeIn: 0.01, spin: 5, bright: 1.4 }) });
      glint('magic_05', p, 0.9, 0x6ab8ff, 0.14, { grow: 0.6 }); sfx('magic5', { vol: 0.12, rate: 1.6, gap: 0.06 });
    }, fi * 0.07 + k * 0.1); });
    return true;
  }
  tick(dt: number) {
    const n = this.count(); this.ph += dt; this.pos.length = 0;
    while (this.wisps.length < n) this.wisps.push({ core: glint('f_pearl', P(), 0.32, 0xeaf8ff, 1e9, { grow: 0, fadeIn: 0.01, bright: 1.5 }), halo: glint('circle_05', P(), 1.0, 0x2f8cff, 1e9, { grow: 0, fadeIn: 0.01, opacity: 0.55 }) });
    while (this.wisps.length > n) { const w = this.wisps.pop()!; stopFx(w.core); stopFx(w.halo); }
    for (let k = 0; k < n; k++) {
      const a = this.ph * 0.9 + (k / n) * Math.PI * 2; const r = 1.2 + 0.15 * Math.sin(this.ph * 1.7 + k);
      const p = V(P().x + Math.cos(a) * r, 1.5 + Math.sin(this.ph * 2.3 + k) * 0.18, P().z + Math.sin(a) * r); this.pos.push(p);
      const w = this.wisps[k]; for (const g of [w.core, w.halo]) { g.x = p.x; g.y = p.y; g.z = p.z; }
      // the spirit itself: blue flame flipbook licking upward from the core
      if (Math.random() < dt * 14) fb('FireBall01g', _p.set(p.x + R(-0.05, 0.05), p.y + 0.05, p.z + R(-0.05, 0.05)), R(0.85, 1.05), { add: true, color: 0x3f8cff, fps: 60, frames: 26, vel: V(0, 0.9, 0), bright: 1.2 });
      if (Math.random() < 0.2) glint('star_07', _p.set(p.x + R(-0.2, 0.2), p.y + R(-0.2, 0.1), p.z + R(-0.2, 0.2)), R(0.08, 0.16), 0xbfe6ff, R(0.4, 0.7), { vel: V(0, R(0.3, 0.7), 0), grow: -0.5 });
    }
    const sp = 8 * (1 + 0.25 * this.L(5)) * this.ps;
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i]; s.life -= dt;
      if (s.tgt < 0 || !enemies.alive[s.tgt] || enemies.dying[s.tgt] > 0) s.tgt = nearestT(s.x, s.z, 8);
      if (s.tgt >= 0) { const dx = enemies.x[s.tgt] - s.x, dz = enemies.z[s.tgt] - s.z, L = Math.hypot(dx, dz) || 1; s.vx += (dx / L * sp - s.vx) * Math.min(1, dt * 8); s.vz += (dz / L * sp - s.vz) * Math.min(1, dt * 8); s.y += (enemies.scale[s.tgt] * 0.5 - s.y) * Math.min(1, dt * 4); }
      s.x += s.vx * dt; s.z += s.vz * dt; s.core.x = s.x; s.core.y = s.y; s.core.z = s.z;
      streak(s.x - s.vx * 0.025, s.y, s.z - s.vz * 0.025, s.vx, 0, s.vz, 0.2, 0x6ab8ff, 0.12, 4.5);
      let end = s.life <= 0;
      enemies.query(s.x, s.z, 0.22, (j) => { hitEnemy(j, this.dmg(), s.x - s.vx, s.z - s.vz, { kb: 2.5, fx: 0x9fd0ff }, this.s); sparks(s.x, s.y, s.z, 0xbfe4ff, 4, 4); end = true; return true; });
      if (end) { stopFx(s.core); this.shots.splice(i, 1); }
    }
  }
  dispose() { for (const s of this.shots) stopFx(s.core); this.shots.length = 0; for (const w of this.wisps) { stopFx(w.core); stopFx(w.halo); } this.wisps.length = 0; }
}

// ============================================================ new skills: claws, waves, healing, dashes, quake, tornado, beam, gravity
const aimA = () => Math.atan2(G.aim.z, G.aim.x);
/** Drag nearby monsters toward a point (bosses and elites resist). */
function pull(x: number, z: number, r: number, v: number, dt: number) {
  enemies.query(x, z, r, (j) => { if (enemies.boss[j]) return; const dx = x - enemies.x[j], dz = z - enemies.z[j], d = Math.hypot(dx, dz); if (d < 0.25) return; const k = Math.min(d, v * dt * (enemies.elite[j] ? 0.4 : 1)); enemies.x[j] += dx / d * k; enemies.z[j] += dz / d * k; });
}
/** A steady thick ray made of layered streaks (redrawn every frame). */
function ray(a: THREE.Vector3, dir: THREE.Vector3, len: number, w: number, color: number) {
  const vel = V(dir.x * 1e-3, 0, dir.z * 1e-3);
  for (let s = 0; s < len; s += w * 0.9) { const m = V(a.x + dir.x * s, a.y, a.z + dir.z * s), k = w * R(0.92, 1.08) * Math.min(1, 0.6 + s, (len - s) * 0.6 + 0.3); glint('circle_05', m, k * 2.3, color, 0.05, { velAxis: true, vel, aspect: 1.8, grow: 0, fadeIn: 0.01, opacity: 0.5 }); glint('circle_05', m, k * 1.15, 0xffffff, 0.05, { velAxis: true, vel, aspect: 2.4, grow: 0, fadeIn: 0.01, opacity: 0.8, bright: 1.3 }); }
}

class Claw extends Weapon {
  n = 0;
  cd() { return 0.34 * (this.lv >= 5 ? 0.85 : 1); }
  dmg() { return 9 + 4 * this.L(2) + 5 * this.L(4) + 6 * this.L(6) + 8 * this.L(8); }
  fire() {
    if (nearestT(P().x, P().z, 9) < 0) return false;
    const k = this.n++ % 3; G.player.play(['claw1', 'claw2', 'claw3'][k], 2.1, 0.3, true);
    const a = aimA(); G.player.vel.x += Math.cos(a) * 3.2; G.player.vel.z += Math.sin(a) * 3.2;
    later(() => this.rip(aimA(), k), 0.16); return true;
  }
  rip(a: number, k: number) {
    const r = 2.5 * (1 + 0.15 * this.L(3) + 0.15 * this.L(7)) * this.area, c = P(); const cx = c.x + Math.cos(a) * 1.1, cz = c.z + Math.sin(a) * 1.1;
    for (let i = -1; i <= 1; i++) fbPop('v_slash_hit', _p.set(cx - Math.sin(a) * i * 0.1, 1.0 + i * 0.34, cz + Math.cos(a) * i * 0.1), 2.5, 0xffa030, { fps: 62, frames: 40, rot: k === 1 ? 0.7 : k === 2 ? Math.PI / 2 : -0.7, delay: (i + 1) * 0.02, glow: 0xfff0c0 });
    fbPop('v_arc', _p.set(cx, 0.9, cz), r * 1.4, 0xff7a20, { fps: 64, frames: 36, rot: k === 1 ? Math.PI - 0.5 : 0.5 });
    sfx(['blade1', 'blade2', 'blade3'], { vol: 0.4, gap: 0.05, rate: 1.3 });
    let n = 0;
    enemies.query(c.x, c.z, r, (j) => {
      let d = Math.atan2(enemies.z[j] - c.z, enemies.x[j] - c.x) - a; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) > 1.2) return;
      hitEnemy(j, this.dmg(), c.x, c.z, { kb: 3, fx: 0xffe0a0, stop: n === 0 ? 0.03 : 0 }, this.s); if (n++ < 5) sparks(enemies.x[j], enemies.scale[j] * 0.55, enemies.z[j], 0xffd080, 4, 5);
    });
  }
}

class Wave extends Weapon {
  list: { x: number; z: number; dx: number; dz: number; t: number; hit: Set<number>; fx: any[] }[] = []; k = 0;
  cd() { return 0.55; }
  dmg() { return 17 + 6 * this.L(2) + 8 * this.L(5) + 12 * this.L(8); }
  w() { return 1.5 * (1 + 0.2 * this.L(4) + 0.2 * this.L(7)) * this.area; }
  fire() {
    const c = ['sw1', 'sw2', 'sw3'][this.k++ % 3]; if (this.k > 1) G.player.play(c, 1.6, 0.4, true);
    later(() => { const n = 1 + this.L(3) + this.L(6), a0 = aimA(); for (let i = 0; i < n; i++) this.shoot(a0 + (i - (n - 1) / 2) * 0.45); sfx(['blade1', 'blade2', 'blade3'], { vol: 0.5, gap: 0.05, rate: 0.8 }); sfx(['whoosh2', 'whoosh3'], { vol: 0.35, gap: 0.05 }); }, 0.24); return true;
  }
  shoot(a: number) {
    const dx = Math.cos(a), dz = Math.sin(a), x = P().x + dx * 0.6, z = P().z + dz * 0.6; const vel = V(dx * 13, 0, dz * 13); const w = this.w();
    const fx = [fb('v_arc', _p.set(x, 0.8, z), w * 2.7, { ground: true, color: 0x2fd8c0, fps: 22, start: 8, frames: 30, rot: -a - Math.PI / 2, vel }), fb('v_heavy', _p.set(x, 0.7, z), w * 2.5, { ground: true, color: 0x40b0ff, fps: 24, start: 8, frames: 36, rot: -a, vel })];
    this.list.push({ x, z, dx, dz, t: 0, hit: new Set(), fx });
  }
  tick(dt: number) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i]; s.t += dt; s.x += s.dx * 13 * dt; s.z += s.dz * 13 * dt; const w = this.w();
      for (let k = -2; k <= 2; k++) streak(s.x - s.dz * k * w * 0.4 - s.dx * Math.abs(k) * 0.25, 0.75, s.z + s.dx * k * w * 0.4 - s.dz * Math.abs(k) * 0.25, s.dx, 0, s.dz, 0.2, 0x9ffff0, 0.14, 5, 0.7);
      for (const q of [-0.6, 0, 0.6]) enemies.query(s.x - s.dz * q * w, s.z + s.dx * q * w, w * 0.45, (j) => {
        if (s.hit.has(j)) return; s.hit.add(j); hitEnemy(j, this.dmg(), s.x - s.dx, s.z - s.dz, { kb: 5, fx: 0xc0fff4, stop: s.hit.size === 1 ? 0.03 : 0 }, this.s);
        if (s.hit.size < 9) { slashHit(enemies.x[j], enemies.scale[j] * 0.55, enemies.z[j], 0x5fffe0, 1.4); sparks(enemies.x[j], 0.6, enemies.z[j], 0xc0fff0, 3, 4); }
      });
      if (s.t > 0.85) { for (const f of s.fx) stopFx(f); this.list.splice(i, 1); }
    }
  }
  dispose() { this.list.length = 0; }
}

class Heal extends Weapon {
  cd() { return 0.5; }
  fire() {
    const c = P(), pct = (0.18 + 0.03 * this.L(2) + 0.03 * this.L(4) + 0.04 * this.L(6) + 0.05 * this.L(8)) / 3; const v = Math.round(G.stats.maxHp * pct); const r = 2.8 * (1 + 0.2 * this.L(5)) * this.area;
    const got = Math.min(v, G.stats.maxHp - G.hp); G.hp = Math.min(G.stats.maxHp, G.hp + v); if (got > 0) dmgNum(V(c.x, 1.9, c.z), got, false, 0x5fe08a);
    flat(_p.set(c.x, 0.06, c.z), 'magic_04', r * 1.7, 0x40e080, 0.7, { spin: 1.6, alpha: 0.5, follow: G.player.root }); decal(c, r * 2, { ring: true, color: 0x50f090, add: true, life: 0.5, alpha: 0.7, follow: G.player.root });
    fbPop('v_ring', _p.set(c.x, 1, c.z), 2.6, 0x30e080, { fps: 45, frames: 40, follow: G.player.root });
    for (let k = 0; k < 14; k++) { const a = R(0, 6.28), rr = R(0.3, r * 0.8); glint(Math.random() < 0.5 ? 'f_sparkle' : 'star_07', V(c.x + Math.cos(a) * rr, 0.2, c.z + Math.sin(a) * rr), R(0.15, 0.34), 0xc8ffd8, R(0.7, 1.2), { vel: V(0, R(1, 2.4), 0), grow: -0.4 }); }
    flash(_p.set(c.x, 1.4, c.z), 0x80ffb0, 2.5, 0.4, 6); sfx('magic4', { vol: 0.4, rate: 1.2 }); G.player.setFace('relaxed', 1, 0.8);
    hitArea(c.x, c.z, r, 10 + 8 * this.L(3) + 10 * this.L(7), { kb: 9, fx: 0xc0ffd0 }, this.s); return true;
  }
}

class DashCut extends Weapon {
  left = 0; last = new Set<number>();
  cd() { return 0.36; }
  dmg() { return 18 + 6 * this.L(2) + 8 * this.L(4) + 10 * this.L(7); }
  fire() {
    if (this.s.active > SK.dash.dur - 0.05) { this.left = 3 + this.L(3) + this.L(6) + this.L(8); this.last.clear(); }
    if (this.left <= 0) return true;
    let j = nearestT(P().x, P().z, 10, this.last); if (j < 0) { this.last.clear(); j = nearestT(P().x, P().z, 10); } if (j < 0) return false;
    this.left--; const c = P().clone(); const dx = enemies.x[j] - c.x, dz = enemies.z[j] - c.z, d = Math.hypot(dx, dz) || 1, D = Math.min(8, d + 1.8), T = 0.17; const ux = dx / d, uz = dz / d, a = Math.atan2(uz, ux);
    G.player.play(this.left % 2 ? 'dash' : 'sw2', 2.4, 0, true); G.player.dash(ux, uz, D, T); G.player.yaw = Math.atan2(ux, uz);
    sfx(['whoosh1', 'whoosh3'], { vol: 0.45, rate: 1.4, gap: 0.05 }); flat(_p.set(c.x, 0.06, c.z), 'circle_02', 0.8, 0xffd0e8, 0.3, { grow: 2.4, alpha: 0.7 });
    const w = 1.05 * (1 + 0.2 * this.L(5)) * this.area; let t = 0; const hit = new Set<number>(); const pp = c.clone();
    every((dt) => {
      t += dt; const p = P(); const mx = p.x - pp.x, mz = p.z - pp.z, L = Math.hypot(mx, mz), n = Math.max(1, Math.ceil(L / 0.7));
      for (let k = 0; k < n; k++) {
        const x = pp.x + mx * k / n, z = pp.z + mz * k / n; streak(x, 0.95, z, ux, 0, uz, 0.42, 0xff5fa8, 0.26, 5, 0.9); streak(x, 0.95, z, ux, 0, uz, 0.16, 0xffffff, 0.2, 9);
        enemies.query(x, z, w, (i) => { if (hit.has(i)) return; hit.add(i); this.last.add(i); hitEnemy(i, this.dmg(), c.x, c.z, { kb: 2, fx: 0xffd0e8, stop: hit.size === 1 ? 0.03 : 0 }, this.s); slashHit(enemies.x[i], enemies.scale[i] * 0.55, enemies.z[i], 0xff5fa8, 1.7, a); sparks(enemies.x[i], 0.6, enemies.z[i], 0xffd0e8, 4, 5); });
      }
      pp.copy(p); if (t < T + 0.03) return false;
      fbPop('v_arc', _p.set(p.x, 0.9, p.z), 3.0, 0xff4f9a, { fps: 64, frames: 36, rot: R(0, 6.28) }); sfx(['blade1', 'blade2', 'blade3'], { vol: 0.45, gap: 0.05, rate: 1.1 }); return true;
    });
    return true;
  }
}

class Quake extends Weapon {
  cd() { return 99; }
  dmg() { return 46 + 15 * this.L(2) + 20 * this.L(5) + 30 * this.L(8); }
  fire() {
    const j = nearestT(P().x, P().z, 7); if (j < 0) return false;
    const c = P(), dx = enemies.x[j] - c.x, dz = enemies.z[j] - c.z, d = Math.hypot(dx, dz); if (d > 1.4) later(() => G.player.dash(dx, dz, Math.min(4.5, d - 0.8), 0.45), 0.22);
    G.player.plant = 1.05; G.player.ghost = 0.95; later(() => this.land(), 0.72); return true;
  }
  land() {
    const c = P().clone(); const r = 3.9 * (1 + 0.12 * this.L(3) + 0.12 * this.L(6)) * this.area; const n = 1 + this.L(7);
    for (let w = 0; w < n; w++) later(() => {
      const q = w ? 1.25 : 1; decal(c, r * 2.2 * q, { ring: true, color: 0xffc060, add: true, life: 0.55, alpha: 1.8 }); decal(c, r * 1.5 * q, { ring: true, color: 0xffffff, add: true, life: 0.35, alpha: 1.3 });
      fbPop('v_heavy', _p.set(c.x, 0.4, c.z), r * 2.0 * q, 0xff8a20, { ground: true, fps: 55, frames: 40, glow: 0xffe0a0 }); fb('impact07', _p.set(c.x, 0.8, c.z), r * 1.5, { color: 0xffa040, fps: 55 });
      for (let k = 0; k < 16; k++) { const a = k / 16 * 6.283 + R(-0.1, 0.1), rr = r * R(0.45, 0.9); debris('magma', _p.set(c.x + Math.cos(a) * rr * 0.6, 0.15, c.z + Math.sin(a) * rr * 0.6), V(Math.cos(a) * R(1, 3), R(4, 8), Math.sin(a) * R(1, 3)), R(0.1, 0.24), R(0.8, 1.2), { g: 18, spin: 12 }); glint('smoke_04', V(c.x + Math.cos(a) * rr, 0.3, c.z + Math.sin(a) * rr), R(0.9, 1.5), 0xe8d0a8, R(0.4, 0.7), { normal: true, opacity: 0.55, vel: V(Math.cos(a) * 2, 0.8, Math.sin(a) * 2), grow: 0.8 }); }
      hitArea(c.x, c.z, r * q, this.dmg() * (w ? 0.6 : 1), { kb: 10, fx: 0xffe0a0, stun: 1 + 0.5 * this.L(4), stop: w ? 0 : 0.09 }, this.s);
      shake(w ? 0.35 : 0.6); sfx('boom', { vol: 0.6, rate: 0.8 }); sfx(['rock1', 'rock2'], { vol: 0.5 });
    }, w * 0.28);
    decal(c, r * 1.2, { color: 0x3a2a1a, grow: 0.05, life: 2.4, hold: 1.4, alpha: 0.5 }); flash(_p.set(c.x, 1.5, c.z), 0xffb050, 14, 0.35, 10);
  }
}

class Tornado extends Weapon {
  list: { x: number; z: number; t: number; life: number; ph: number; tick: number }[] = [];
  cd() { return 99; }
  dmg() { return 6 + 3 * this.L(2) + 4 * this.L(5) + 6 * this.L(8); }
  fire() {
    const n = 1 + this.L(3) + this.L(7), a0 = aimA(); sfx(['whoosh1', 'whoosh2'], { vol: 0.6, rate: 0.6 });
    for (let k = 0; k < n; k++) { const a = a0 + (k - (n - 1) / 2) * 0.9; this.list.push({ x: P().x + Math.cos(a) * 1.6, z: P().z + Math.sin(a) * 1.6, t: 0, life: 4.5 + this.L(6), ph: R(0, 6), tick: 0 }); } return true;
  }
  tick(dt: number) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i]; s.t += dt; s.ph += dt * 9; if (s.t > s.life) { this.list.splice(i, 1); continue; }
      const k = Math.min(1, s.t * 3, (s.life - s.t) * 2); const j = nearestT(s.x, s.z, 14); if (j >= 0) { const dx = enemies.x[j] - s.x, dz = enemies.z[j] - s.z, d = Math.hypot(dx, dz) || 1, v = Math.min(3.2, d * 2) * dt; s.x += dx / d * v; s.z += dz / d * v; }
      const r = 2.7 * this.area; pull(s.x, s.z, r, 3.4 * (1 + 0.2 * this.L(4)), dt);
      // funnel: stacked spinning swirls, wider toward the top, swaying
      for (let h = 0; h < 7; h++) { const y = 0.15 + h * 0.36, w = (0.8 + h * 0.36) * k; flat(_p.set(s.x + Math.sin(s.ph * 0.5 + h * 0.5) * 0.08 * h, y, s.z + Math.cos(s.ph * 0.5 + h * 0.5) * 0.08 * h), h % 2 ? 'twirl_01' : 'twirl_03', w, h % 3 ? 0x7fd8e8 : 0xffffff, 0.09, { rz: -s.ph * (1.3 - h * 0.08) + h, alpha: 0.7, grow: 0.05 }); }
      const a = s.ph + R(0, 6), rr = R(0.3, 1.2); streak(s.x + Math.cos(a) * rr, R(0.2, 2.2), s.z + Math.sin(a) * rr, -Math.sin(a), 0.2, Math.cos(a), 0.12, 0xe8ffff, 0.2, 6, 0.8);
      if (Math.random() < dt * 14) debris('petal', _p.set(s.x + Math.cos(a) * rr, R(0.2, 1.6), s.z + Math.sin(a) * rr), V(-Math.sin(a) * 4, R(2, 5), Math.cos(a) * 4), 1, R(0.6, 1), { g: 3, spin: 9 });
      s.tick -= dt; if (s.tick <= 0) { s.tick = 0.3; hitArea(s.x, s.z, 1.35 * this.area, this.dmg(), { kb: 0.5, fx: 0xd0ffff, sound: false }, this.s); fbPop('v_ring', _p.set(s.x, 0.9, s.z), 2.0, 0x40c8d8, { fps: 60, frames: 40 }); }
    }
  }
  dispose() { this.list.length = 0; }
}

class Laser extends Weapon {
  a = 0; tk = 0; live = false;
  cd() { return 99; }
  dmg() { return 9 + 4 * this.L(2) + 5 * this.L(4) + 6 * this.L(6) + 8 * this.L(8); }
  fire() { this.a = aimA(); this.live = true; this.tk = 0; sfx('magic3', { vol: 0.6, rate: 0.7 }); return true; }
  tick(dt: number) {
    if (!this.live) return; if (!this.on) { this.live = false; return; }
    const el = SK.laser.dur - this.s.active; G.player.plant = Math.max(G.player.plant, 0.15); let d = aimA() - this.a; d = Math.atan2(Math.sin(d), Math.cos(d)); this.a += THREE.MathUtils.clamp(d, -1.6 * dt, 1.6 * dt);
    const dir = V(Math.cos(this.a), 0, Math.sin(this.a)), o = V(P().x + dir.x * 0.7, 1.0, P().z + dir.z * 0.7);
    if (el < 0.4) { glint('f_nova', o, 0.6 + el * 3, 0xff8ad8, 0.08, { grow: -0.3 }); const a = R(0, 6.28); streak(o.x + Math.cos(a), o.y + R(-0.5, 0.5), o.z + Math.sin(a), -Math.cos(a), 0, -Math.sin(a), 0.14, 0xffc0f0, 0.14, 5); return; }
    const k = Math.min(1, (el - 0.4) * 8, this.s.active * 5), len = 11 * (1 + 0.2 * this.L(5)), w = 0.75 * (1 + 0.2 * this.L(3) + 0.2 * this.L(7)) * this.area;
    ray(o, dir, len, w * k, 0xff50c0); glint('f_flarefour', o, 1.3 * k, 0xffd0f0, 0.06, { grow: 0 });
    const q = R(0, len), side = R(-0.5, 0.5) * w; streak(o.x + dir.x * q - dir.z * side, 1 + R(-0.3, 0.3), o.z + dir.z * q + dir.x * side, dir.x, 0, dir.z, 0.16, 0xffffff, 0.16, 7);
    flat(_p.set(o.x + dir.x * q, 0.05, o.z + dir.z * q), 'circle_05', 1.8, 0xff60c0, 0.25, { alpha: 0.5 });
    this.tk -= dt; if (this.tk > 0) return; this.tk = 0.13; shake(0.16); flash(_p.copy(o).addScaledVector(dir, 2.5), 0xff70d0, 9, 0.16, 9); sfx(['spell1', 'spell2'], { vol: 0.3, rate: 0.6, gap: 0.1 });
    let n = 0; const seen = new Set<number>();
    for (let s = 0; s < len; s += 1) enemies.query(o.x + dir.x * s, o.z + dir.z * s, w * 0.75, (j) => { if (seen.has(j)) return; seen.add(j); hitEnemy(j, this.dmg(), P().x, P().z, { kb: 1.6, fx: 0xffc0ec, sound: n === 0 }, this.s); if (n++ < 4) fbPop('v_magic', _p.set(enemies.x[j], enemies.scale[j] * 0.55, enemies.z[j]), 1.7, 0xff3fae, { frames: 40 }); });
  }
  dispose() { this.live = false; }
}

class Hole extends Weapon {
  cd() { return 99; }
  dmg() { return 62 + 20 * this.L(2) + 25 * this.L(5) + 30 * this.L(7); }
  fire() {
    let bx = P().x + G.aim.x * 4, bz = P().z + G.aim.z * 4, bs = 0; const r = 4.4 * (1 + 0.12 * this.L(3) + 0.12 * this.L(6)) * this.area;
    enemies.query(P().x, P().z, 7.5, (j) => { let n = enemies.boss[j] ? 6 : 1; enemies.query(enemies.x[j], enemies.z[j], 2.2, () => { n++; }); if (n > bs) { bs = n; bx = enemies.x[j]; bz = enemies.z[j]; } }); if (!bs) return false;
    let t = 0, tk = 0; const T = 2.3, c = V(bx, 1.1, bz); sfx('magic3', { vol: 0.6, rate: 0.5 }); decal(c, r * 2, { color: 0x3a1070, grow: 0.3, life: T + 0.2, hold: T - 0.2, alpha: 0.5 });
    every((dt) => {
      t += dt; const k = Math.min(1, t * 3); pull(bx, bz, r, 4.6 * (1 + 0.2 * this.L(4)), dt);
      for (let h = 0; h < 3; h++) flat(_p.set(bx, 0.35 + h * 0.3, bz), ['twirl_01', 'twirl_03', 'twirl_02'][h], (3.6 - h * 0.7) * k, [0x9a4cff, 0xd86aff, 0x5a3cff][h], 0.09, { rz: t * (7 + h * 3) + h, alpha: 0.85, grow: 0 });
      glint('circle_05', c, 2.4 * k, 0x8a3cff, 0.07, { grow: 0, opacity: 0.9 }); glint('circle_05', c, 1.5 * k, 0x12001f, 0.07, { normal: true, grow: 0, bright: 1 }); glint('f_ring', c, 1.0 * k, 0xc060ff, 0.06, { grow: 0, opacity: 0.6 });
      for (let n = 0; n < 2; n++) { const a = R(0, 6.28), rr = R(1.4, r); streak(bx + Math.cos(a) * rr, R(0.3, 1.6), bz + Math.sin(a) * rr, -Math.cos(a) - Math.sin(a) * 0.8, 0, -Math.sin(a) + Math.cos(a) * 0.8, 0.16, 0xd8a0ff, 0.22, 6); }
      tk -= dt; if (tk <= 0) { tk = 0.3; hitArea(bx, bz, 1.7, this.dmg() * 0.09, { kb: 0, fx: null, sound: false }, this.s); }
      if (t < T) return false; this.boom(c, r); if (this.lv >= 8) later(() => this.boom(c, r * 0.9), 0.3); return true;
    });
    return true;
  }
  boom(c: THREE.Vector3, r: number) {
    fbPop('v_energy', c, r * 1.9, 0x8a30ff, { fps: 42, glow: 0xf0c8ff }); fbPop('v_magic', c, r * 1.6, 0xd040ff, { fps: 48 }); fbPop('v_ring', c, r * 2.0, 0x6a4cff, { fps: 45 }); glint('f_nova', c, r, 0xe0a0ff, 0.3, { grow: 0.8 });
    decal(c, r * 2.3, { ring: true, color: 0xc070ff, add: true, life: 0.6, alpha: 1.8 }); flash(_p.set(c.x, 1.6, c.z), 0xb060ff, 18, 0.4, 12); sparks(c.x, 1, c.z, 0xf0d0ff, 18, 9, 1.5);
    hitArea(c.x, c.z, r * 0.85, this.dmg(), { kb: 11, fx: 0xe8c0ff, stop: 0.08 }, this.s); shake(0.55); juice.dim = Math.max(juice.dim, 0.3); sfx('boom', { vol: 0.65, rate: 0.7 });
  }
}

// ============================================================ registry
const CLS: Record<WeaponId, new (s: WeaponSlot) => Weapon> = { star: StarWand, heart: HeartOrbit, thunder: Thunder, slash: SpinSlash, axe: BoomerangAxe, ice: IceShard, meteor: Meteor, book: MagicBook, bow: LightBow, potion: PotionBomb, knife: Knives, friend: Friend, dash: DashCut, claw: Claw, wave: Wave, heal: Heal, quake: Quake, tornado: Tornado, laser: Laser, hole: Hole };
const protoCache = new Map<WeaponId, Weapon>();
export function makeWeapon(s: WeaponSlot): Weapon {
  // weapon pools/meshes are created once per id and reused across runs
  let w = protoCache.get(s.id);
  if (!w) { w = new CLS[s.id](s); w.init(); protoCache.set(s.id, w); }
  w.s = s; w.t = 0.4; return w;
}
export function updateWeapons(dt: number) {
  for (let i = timers.length - 1; i >= 0; i--) { timers[i].t -= dt; if (timers[i].t <= 0) { const f = timers[i].fn; timers.splice(i, 1); f(); } }
  for (let i = ticks.length - 1; i >= 0; i--) if (ticks[i](dt)) ticks.splice(i, 1);
  for (const s of G.weapons) s.inst.update(dt);
}
export function resetWeapons() {
  timers.length = 0;
  // finish any in-flight temp updaters quickly (meteor groups, ice spikes) by running them to completion
  for (let n = 0; n < 200 && ticks.length; n++) for (let i = ticks.length - 1; i >= 0; i--) if (ticks[i](0.1)) ticks.splice(i, 1);
  ticks.length = 0;
  for (const w of protoCache.values()) w.dispose();
  for (const p of pools) { p.n = 0; p.end(); }
}
/** For the title screen / UI preview: hold the wand prop. */
export { Weapon as WeaponBase };
