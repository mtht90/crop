import * as THREE from 'three';
import { scene } from '../core/render';
import { assets, bakeGeo } from '../core/assets';
import { settings } from '../core/save';
import { sfx } from '../core/audio';
import { fb, glint, flat, beam, decal, debris, debrisPool, flash, juice, shake, hitstop, R, stopFx } from '../fx/fx';
import { enemies } from './enemies';
import { G, hitEnemy, hitArea, type WeaponSlot } from './state';
import type { WeaponId } from './data';

/**
 * The twelve weapons and their evolutions. Visuals reuse the prototypes approved in the
 * effect checks (ice, meteor, books, potion, thunder, slash) and add the remaining six.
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
let crystalGeo: THREE.BufferGeometry;
export function initWeaponAssets() {
  const hq = settings.quality >= 2;
  crystalGeo = bakeGeo(assets.models.crystal, 1, 'base')[0].geo;
  const iceN = assets.fx.iceN, iceC = assets.fx.iceCol;
  M.ice = hq ? new THREE.MeshPhysicalMaterial({ color: 0xd8f3ff, map: iceC, normalMap: iceN, normalScale: new THREE.Vector2(0.8, 0.8), roughness: 0.12, transmission: 0.75, thickness: 0.5, ior: 1.31, attenuationColor: new THREE.Color(0x2f9fff), attenuationDistance: 0.35, clearcoat: 1, clearcoatRoughness: 0.05, emissive: 0x3fa8ff, emissiveIntensity: 0.35, transparent: true })
    : new THREE.MeshStandardMaterial({ color: 0xcff0ff, map: iceC, normalMap: iceN, roughness: 0.1, metalness: 0.1, emissive: 0x3fa8ff, emissiveIntensity: 0.45, transparent: true, opacity: 0.88 });
  M.amethyst = hq ? new THREE.MeshPhysicalMaterial({ color: 0xd3a6ff, normalMap: iceN, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.15, transmission: 0.45, thickness: 0.8, ior: 1.54, attenuationColor: new THREE.Color(0xa24bff), attenuationDistance: 0.5, clearcoat: 1, emissive: 0xb45cff, emissiveIntensity: 0.9 })
    : new THREE.MeshStandardMaterial({ color: 0xd3a6ff, normalMap: iceN, roughness: 0.15, emissive: 0xb45cff, emissiveIntensity: 1.0 });
  M.glass = hq ? new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.05, transmission: 1, thickness: 0.1, ior: 1.5, clearcoat: 1, side: THREE.DoubleSide, transparent: true })
    : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
  M.drop = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.1 });
  M.water = hq ? new THREE.MeshPhysicalMaterial({ color: 0xbfe8ff, roughness: 0.05, transmission: 0.9, thickness: 0.3, ior: 1.33, clearcoat: 1, emissive: 0x2a7ab8, emissiveIntensity: 0.1, transparent: true })
    : new THREE.MeshStandardMaterial({ color: 0xbfe8ff, roughness: 0.05, emissive: 0x2a7ab8, emissiveIntensity: 0.3, transparent: true, opacity: 0.8 });
  M.heart = new THREE.MeshPhysicalMaterial({ color: 0xff6fa5, emissive: 0xff3d86, emissiveIntensity: 0.65, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1 });
  debrisPool('iceShard', crystalGeo, M.ice, 260);
  debrisPool('amethyst', crystalGeo, M.amethyst, 160);
  debrisPool('glass', new THREE.TetrahedronGeometry(0.06), M.glass, 200);
  debrisPool('drop', new THREE.SphereGeometry(0.05, 8, 6), M.drop, 400, true);
  debrisPool('water', new THREE.SphereGeometry(0.05, 8, 6), M.water, 200);
  const petal = assets.nature.Petal_2 ?? assets.nature.Petal_1;
  if (petal) { const pg = bakeGeo(petal, 0.16, 'mid')[0]; debrisPool('petal', pg.geo, new THREE.MeshLambertMaterial({ map: (pg.mat as any).map, alphaTest: 0.4, side: THREE.DoubleSide, color: 0xffc4dc, emissive: 0xff7fb0, emissiveIntensity: 0.35 }), 260); }
}
const nearestT = (x: number, z: number, r = 14, skip?: Set<number>) => enemies.nearest(x, z, r, skip);
const handPos = () => V(P().x + Math.sin(G.player.yaw) * 0.3, 1.15, P().z + Math.cos(G.player.yaw) * 0.3);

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
  update(dt: number) {
    this.tick(dt); this.t -= dt;
    if (this.t <= 0) { const ok = this.fire(); this.t = ok === false ? 0.2 : this.cd() * G.stats.cd * G.paintCd / (1 + (G.stats.speed - 1) * 0.5); }
  }
}

// ============================================================ 1. Star Wand
interface Star { x: number; y: number; z: number; vx: number; vy: number; vz: number; tgt: number; life: number; pierce: number; hit: Set<number>; core: any; halo: any; big: boolean; fall?: boolean; tx?: number; tz?: number }
class StarWand extends Weapon {
  stars: Star[] = []; skyT = 0;
  cd() { return this.evo ? 0.9 : 1.1 * (this.lv >= 5 ? 0.85 : 1); }
  dmg() { return (this.evo ? 24 : 10 + 5 * this.L(3) + 8 * this.L(7)); }
  fire() {
    const n = this.evo ? 4 : 1 + this.L(2) + this.L(4) + this.L(6);
    if (nearestT(P().x, P().z, 16) < 0) return false;
    G.player.attack('spell', this.ps);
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
    st.core = glint('f_star', _p.set(st.x, st.y, st.z), 0.62 * s, 0xffd24a, 99, { grow: 0, fadeIn: 0.01, spin: 6 });
    st.halo = glint('f_aura', _p, 0.8 * s, 0xff6fb0, 99, { grow: 0, fadeIn: 0.01, opacity: 0.3 });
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
      // sparkling trail
      if (Math.random() < 0.9) glint(Math.random() < 0.5 ? 'f_sparkle' : 'star_06', _p.set(s.x + R(-0.08, 0.08), s.y + R(-0.08, 0.08), s.z + R(-0.08, 0.08)), R(0.14, 0.3) * (s.big ? 1.5 : 1), Math.random() < 0.5 ? 0xfff0a0 : 0xff9ad0, R(0.25, 0.5), { vel: V(R(-0.3, 0.3), R(-0.2, 0.3), R(-0.3, 0.3)), grow: -0.6 });
      let end = s.life <= 0 || s.y < -0.2;
      if (s.fall) {
        if (s.y <= 0.15) { this.skyImpact(s.x, s.z); end = true; }
      } else {
        enemies.query(s.x, s.z, 0.25, (j) => {
          if (s.hit.has(j) || Math.abs(enemies.scale[j] * 0.5 - s.y) > enemies.scale[j] * 0.7 + 0.3) return;
          s.hit.add(j); hitEnemy(j, this.dmg(), s.x - s.vx, s.z - s.vz, { kb: 3, fx: 0xfff0b0 }, this.s);
          for (let k = 0; k < 5; k++) glint('star_06', _p.set(s.x, s.y, s.z), R(0.18, 0.34), 0xffe890, R(0.2, 0.4), { vel: V(R(-3, 3), R(1, 4), R(-3, 3)), g: 10, grow: -0.5 });
          glint('f_ring', _p.set(s.x, s.y, s.z), 0.7, 0xffc0e0, 0.22, { grow: 1.2 });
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
    glint('f_nova', _p.set(x, 0.5, z), 2.4 * this.area, 0xffe0a0, 0.25, { grow: 0.6 });
    fb('impact07', _p.set(x, 0.6, z), 2.2 * this.area, { add: true, color: 0xffd8f0, fps: 60, frames: 40 });
    flat(_p.set(x, 0.05, z), 'circle_03', 0.8, 0xffe6a0, 0.4, { grow: 3.5 * this.area, alpha: 0.9 });
    for (let k = 0; k < 6; k++) glint('star_07', p, R(0.2, 0.4), 0xfff4c0, R(0.3, 0.6), { vel: V(R(-4, 4), R(2, 6), R(-4, 4)), g: 14, grow: -0.5 });
    flash(_p.set(x, 1.2, z), 0xffe0a0, 4, 0.25, 6);
    hitArea(x, z, r, this.dmg(), { kb: 4, fx: 0xfff0b0 }, this.s);
    sfx(['tink1', 'tink2'], { vol: 0.2, rate: 1.2, gap: 0.06 });
  }
  dispose() { for (const s of this.stars) { stopFx(s.core); stopFx(s.halo); } this.stars.length = 0; }
}

// ============================================================ 2. Heart Orbit
class HeartOrbit extends Weapon {
  pool!: Pool; ph = 0; pulseT = 1; hearts: { x: number; y: number; z: number }[] = [];
  init() { const g = geoOf('Heart', 0.5); this.pool = new Pool(g.geo, M.heart, 12, true); }
  cd() { return 99; }
  fire() { return true; }
  tick(dt: number) {
    const n = this.evo ? 6 : 2 + this.L(2) + this.L(5) + this.L(8);
    const r = (this.evo ? 2.5 : 1.7 * (1 + 0.2 * this.L(3))) * this.area; const spd = (this.evo ? 3.2 : 2.6 * (1 + 0.25 * this.L(6))) * this.ps;
    const dmg = this.evo ? 22 : 9 + 4 * this.L(4) + 6 * this.L(7); const sc = (this.evo ? 1.35 : 1) * Math.sqrt(this.area);
    this.ph += dt * spd; this.hearts.length = 0;
    for (let k = 0; k < n; k++) {
      const a = this.ph + (k / n) * Math.PI * 2; const x = P().x + Math.cos(a) * r, z = P().z + Math.sin(a) * r, y = 0.9 + Math.sin(this.ph * 2 + k) * 0.15;
      this.hearts.push({ x, y, z });
      _q.setFromEuler(_e.set(-0.5, Math.sin(this.ph * 1.5 + k * 1.3) * 0.6, Math.sin(this.ph * 3 + k) * 0.15)); this.pool.add(_p.set(x, y, z), _q, sc * (1 + Math.sin(this.ph * 6 + k) * 0.06));
      if (Math.random() < 0.5) glint(Math.random() < 0.3 ? 'symbol_01' : 'f_sparkle', _p.set(x + R(-0.15, 0.15), y + R(-0.1, 0.1), z + R(-0.15, 0.15)), R(0.12, 0.26), Math.random() < 0.5 ? 0xff8ec0 : 0xffd0e4, R(0.3, 0.6), { vel: V(R(-0.3, 0.3), R(0.3, 0.8), R(-0.3, 0.3)), grow: -0.5 });
      if (Math.random() < 0.2) glint('f_aura', _p.set(x, y, z), 0.9 * sc, 0xff5c9e, 0.25, { grow: 0, opacity: 0.4 });
      enemies.query(x, z, 0.35 * sc, (j) => {
        if (!enemies.gate('heart', j, 0.45, G.t)) return;
        hitEnemy(j, dmg, P().x, P().z, { kb: 6, fx: 0xff9ac8 }, this.s);
        glint('f_ring', _p.set(x, y, z), 0.8, 0xff90c8, 0.25, { grow: 1.4 }); sfx(['pop1', 'pop2'], { vol: 0.25, gap: 0.06, rate: 1.2 });
      });
    }
    this.pool.end();
    if (this.evo) {
      this.pulseT -= dt;
      if (this.pulseT <= 0) {
        this.pulseT = 1.3; const R0 = 3.8 * this.area;
        decal(P(), R0 * 2, { ring: true, color: 0xff5ca0, add: true, life: 0.55, alpha: 1.4, follow: G.player.root });
        flat(_p.set(P().x, 0.06, P().z), 'circle_05', 1.5, 0xff8ec0, 0.5, { grow: R0 * 1.1, alpha: 0.8 });
        for (let k = 0; k < 10; k++) { const a = R(0, 6.28); glint('symbol_01', _p.set(P().x + Math.cos(a) * 1.2, 0.5, P().z + Math.sin(a) * 1.2), R(0.25, 0.4), 0xff7fb5, 0.7, { vel: V(Math.cos(a) * 4, R(1, 2), Math.sin(a) * 4), drag: 2, grow: -0.3 }); }
        hitArea(P().x, P().z, R0, 20, { kb: 5, fx: 0xff9ac8 }, this.s); sfx('bell', { vol: 0.25, rate: 1.5 });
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
    G.player.attack('spell', this.ps);
    if (this.evo) { fb('ElectricRing', V(P().x, 0.5, P().z), 3.4 * this.area, { add: true, fps: 50, color: 0x9cc0ff }); }
    return true;
  }
  strike(p: THREE.Vector3, j: number, dmg: number) {
    const top = p.clone().add(V(R(-0.6, 0.6), 6.5, R(-0.6, 0.6)));
    beam(top, p.clone().setY(0), ['spark_05', 'spark_06'], 1.3, 0xd8e8ff, 0.24, { bright: 1.3, flick: 0.035 });
    beam(top, p.clone().setY(0), ['spark_06', 'spark_05'], 2.2, 0x3a58d8, 0.2, { flick: 0.05 });
    juice.dim = Math.max(juice.dim, 0.14);
    glint('spark_0' + (1 + Math.floor(Math.random() * 4)), _p.set(p.x, 0.5, p.z), 2.2, 0x9cc0ff, 0.25, { grow: 0.3 });
    glint('spotlight_04', _p.set(p.x, 0.3, p.z), 1.4, 0x7aa8ff, 0.25);
    fb('ElectricRing', _p.set(p.x, 0.4, p.z), 1.6, { add: true, fps: 60, color: 0x9cc0ff });
    flat(_p.set(p.x, 0.04, p.z), 'scorch_02', 1.8, 0x3a4a7a, 1.8, { normal: true, alpha: 0.55 });
    flat(_p.set(p.x, 0.05, p.z), 'circle_03', 0.6, 0x9cc8ff, 0.35, { grow: 4, alpha: 0.9 });
    for (let k = 0; k < 6; k++) glint('star_07', _p.set(p.x, 0.3, p.z), R(0.2, 0.45), 0xdff0ff, R(0.25, 0.5), { vel: V(R(-4, 4), R(2, 6), R(-4, 4)), g: 14, grow: -0.5 });
    flash(_p.set(p.x, 2, p.z), 0x9cc8ff, 10, 0.18, 9);
    sfx('thunder', { vol: 0.42, gap: 0.18, max: 2, rate: R(0.9, 1.15) });
    hitEnemy(j, dmg, P().x, P().z, { kb: 2, fx: 0xcfe6ff, stop: 0.04, shake: 0.16, stun: 0.25 }, this.s);
    if (this.evo) hitArea(p.x, p.z, 1.3, dmg * 0.5, { kb: 3, fx: null, stun: 0.2 }, this.s);
  }
  zap(p: THREE.Vector3, j: number, dmg: number) {
    glint('spark_0' + (1 + Math.floor(Math.random() * 4)), _p.set(p.x, 0.6, p.z), 1.4, 0x9cc0ff, 0.2, { grow: 0.3 });
    hitEnemy(j, dmg, p.x, p.z, { kb: 1, fx: 0xcfe6ff, stun: 0.2 }, this.s);
  }
  arc(a: THREE.Vector3, b: THREE.Vector3) { beam(a, b, ['spark_07'], 0.7, 0xa8c8ff, 0.25, { bright: 1.3, flick: 0.03 }); }
}

// ============================================================ 4. Spin Slash
class SpinSlash extends Weapon {
  cd() { return this.evo ? 1.05 : 1.35 * (this.lv >= 4 ? 0.88 : 1); }
  rad() { return (this.evo ? 3.4 : 2.3 * (1 + 0.15 * this.L(2) + 0.15 * this.L(5))) * this.area; }
  dmg() { return this.evo ? 46 : 15 + 6 * this.L(3) + 8 * this.L(6) + 10 * this.L(8); }
  fire() {
    let any = false; enemies.query(P().x, P().z, this.rad() + 0.5, () => { any = true; return true; }); if (!any) return false;
    G.player.attack('sword', this.ps);
    later(() => this.spin(1), 0.16 / this.ps);
    if (this.evo || this.lv >= 7) later(() => this.spin(-1), 0.36 / this.ps);
    return true;
  }
  spin(dir: number) {
    const c = P().clone(); const rz = R(0, 6.28); const r = this.rad(); const k = r / 2.3; const root = G.player.root;
    flat(_p.set(c.x, 0.7, c.z), 'twirl_02', 5.2 * k, this.evo ? 0xff4f8e : 0xff5f9e, 0.4, { spin: -5 * dir, rz: rz + 0.4, alpha: 0.55, normal: true, follow: root });
    flat(_p.set(c.x, 0.75, c.z), 'twirl_01', 4.6 * k, 0xffd0e4, 0.3, { spin: -5.5 * dir, rz, alpha: 1, bright: 1.2, follow: root });
    flat(_p.set(c.x, 0.78, c.z), 'twirl_03', 3.8 * k, 0xffb070, 0.24, { spin: -6.5 * dir, rz: rz - 0.3, alpha: 0.8, follow: root });
    flat(_p.set(c.x, 0.05, c.z), 'circle_02', 1.5, 0xffc0dc, 0.35, { grow: 2.4 * k, alpha: 0.7 });
    fb('WispySmoke02', _p.set(c.x, 0.25, c.z), 3.2 * k, { bright: 2.0, color: 0xfff0f6, opacity: 0.25, fps: 45, frames: 40, grow: 0.6 });
    sfx(['blade1', 'blade2', 'blade3'], { vol: 0.5, gap: 0.1 });
    if (this.evo) { // sakura storm
      for (let n = 0; n < 26; n++) { const a = R(0, 6.28), sp = R(3, 7); debris('petal', _p.set(c.x + Math.cos(a) * 0.6, R(0.5, 1.2), c.z + Math.sin(a) * 0.6), V(Math.cos(a) * sp, R(1, 3.5), Math.sin(a) * sp), R(0.8, 1.4), R(1.0, 1.6), { g: 2.2, bounce: 0, spin: 14 }); }
      for (let n = 0; n < 12; n++) { const a = R(0, 6.28); glint('f_pollen', _p.set(c.x, 0.8, c.z), R(0.2, 0.4), 0xffb0d0, R(0.5, 0.9), { vel: V(Math.cos(a) * R(3, 6), R(0, 2), Math.sin(a) * R(3, 6)), drag: 2.5, grow: -0.3 }); }
    }
    let hits = 0;
    enemies.query(c.x, c.z, r, (j) => {
      hits++; const dx = enemies.x[j] - c.x, dz = enemies.z[j] - c.z;
      hitEnemy(j, this.dmg(), c.x, c.z, { kb: 7, fx: 0xffe0ee, stop: hits < 3 ? 0.03 : 0, shake: 0.1 }, this.s);
      if (hits < 14) {
        const q = V(enemies.x[j], enemies.scale[j] * 0.55, enemies.z[j]); const s = glint('scratch_01', q, 1.5, 0xffffff, 0.22, { grow: 0.2 }); s.rot = Math.atan2(dz, dx) + 1.2;
        for (let n = 0; n < 3; n++) glint('star_06', q, R(0.2, 0.4), 0xffd2e6, R(0.2, 0.4), { vel: V(dx, 0, dz).normalize().multiplyScalar(R(2, 5)).setY(R(1, 4)), g: 12, grow: -0.5 });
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
    G.player.attack('throw', this.ps * 1.3);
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
      if (Math.random() < 0.6) glint('trace_02', _p.set(a.x, a.y, a.z), 0.9 * a.big, 0xfff0e0, 0.18, { rot: a.spin, grow: 0.2, opacity: 0.6 });
      if (this.evo && Math.random() < 0.2) fb('WispySmoke02', _p.set(a.x, 0.4, a.z), 1.4, { bright: 2.2, color: 0xf0f8ff, opacity: 0.16, fps: 45, frames: 40, grow: 0.8, spin: 4 });
      const key = 'axe' + (a.out ? 'o' : 'i') + i;
      enemies.query(a.x, a.z, 0.55 * a.big * Math.sqrt(this.area), (j) => {
        if (!enemies.gate(key, j, 0.3, G.t)) return;
        hitEnemy(j, this.dmg(), a.x - a.dx, a.z - a.dz, { kb: 5, fx: 0xfff0e0 }, this.s);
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
    G.player.attack('spell', this.ps); sfx('magic3', { vol: 0.3, gap: 0.3, rate: 1.1 });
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
    fb('Explosion01-light-nofire', _p.set(p.x, 0.35, p.z), 1.4, { bright: 1.7, color: 0xe6f6ff, fps: 40, opacity: 0.35, grow: 0.5 });
    fb('Cloud02', _p.set(p.x, 0.25, p.z), 1.3, { bright: 1.7, color: 0xdff3ff, fps: 45, opacity: 0.3, grow: 0.6, vel: V(Math.cos(a) * 0.6, 0.5, Math.sin(a) * 0.6) });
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
    fb('WispySmoke02', _p.set(p.x, 0.6, p.z), 1.6, { bright: 2.0, color: 0xeaf7ff, fps: 40, opacity: 0.3, grow: 0.8, vel: V(0, 0.6, 0) });
    for (let k = 0; k < 3; k++) glint('f_sparkle', _p.set(p.x + R(-0.5, 0.5), R(0.3, 1.4), p.z + R(-0.5, 0.5)), R(0.4, 0.8), 0xcff0ff, 0.4, { vel: V(R(-1, 1), R(1, 2), R(-1, 1)), g: 3 });
    sfx(['glass1', 'glass2', 'glass3'], { vol: 0.22, gap: 0.08, max: 3 });
    hitArea(p.x, p.z, 1.1, this.dmg() * 0.5, { frost: 0.8, fx: null, kb: 2, noNum: false }, this.s);
  }
  tick(dt: number) {
    if (!this.evo) return;
    const r = 3.6 * this.area; const c = P();
    for (let k = 0; k < 3; k++) { const a = R(0, 6.28), rr = R(0.5, r); const vt = V(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(R(2, 4)); glint(Math.random() < 0.5 ? 'f_sparkle' : 'f_pollen', _p.set(c.x + Math.cos(a) * rr, R(0.2, 2.2), c.z + Math.sin(a) * rr), R(0.1, 0.24), 0xeaf8ff, R(0.5, 0.9), { vel: vt.setY(R(-0.5, 0.2)), grow: 0, normal: false }); }
    if (Math.random() < dt * 5) fb('Cloud02', _p.set(c.x + R(-r, r) * 0.7, R(0.3, 1.2), c.z + R(-r, r) * 0.7), R(1.5, 2.5), { bright: 1.8, color: 0xeaf6ff, opacity: 0.18, fps: 30, frames: 50, grow: 0.6, vel: V(R(-1, 1), 0, R(-1, 1)) });
    this.stormT -= dt;
    if (this.stormT <= 0) { this.stormT = 0.5; hitArea(c.x, c.z, r, 7, { frost: 1.2, fx: null, kb: 0.5, noNum: true, sound: false }, this.s); }
  }
}

// ============================================================ 7. Crystal Meteor
class Meteor extends Weapon {
  cd() { return this.evo ? 1.7 : 2.6 * (this.lv >= 5 ? 0.85 : 1); }
  dmg() { return this.evo ? 70 : 40 + 15 * this.L(2) + 20 * this.L(6); }
  rad() { return 2.3 * this.area * (1 + 0.15 * this.L(3) + 0.2 * this.L(7)); }
  fire() {
    const n = this.evo ? 5 : 1 + this.L(4) + this.L(8);
    if (!enemies.count) return false;
    G.player.attack('spell', this.ps); sfx(['fire1', 'fire3'], { vol: 0.4, gap: 0.2 });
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
    const g = new THREE.Group(); const cr = new THREE.Mesh(crystalGeo, M.amethyst); cr.scale.set(0.55 * s, 1.1 * s, 0.55 * s); cr.position.y = -0.55 * s; g.add(cr);
    for (let k = 0; k < 3; k++) { const m = new THREE.Mesh(crystalGeo, M.amethyst); m.scale.set(0.25 * s, 0.55 * s, 0.25 * s); m.position.set(R(-0.2, 0.2), -0.4 * s, R(-0.2, 0.2)); m.rotation.set(R(-1.2, 1.2), 0, R(-1.2, 1.2)); g.add(m); }
    g.position.copy(start); g.lookAt(tgt); g.rotateX(-Math.PI / 2); scene.add(g);
    const aura = glint('f_aura', start, 1.6 * s, 0xb070ff, 9, { grow: 0, opacity: 0.5 });
    decal(tgt, 2.4 * this.rad() / 2.3, { color: 0x9040ff, add: true, grow: 0.5, life: 0.62, hold: 0.5, alpha: 0.35 });
    let t = 0; const T0 = 0.62; const dir = tgt.clone().sub(start); const back = dir.clone().normalize().multiplyScalar(-0.5);
    every((dt) => {
      t += dt; const k = Math.min(1, t / T0); const e = k * k * (0.6 + 0.4 * k);
      g.position.copy(start).addScaledVector(dir, e); aura.x = g.position.x; aura.y = g.position.y; aura.z = g.position.z; cr.rotation.y += dt * 9;
      fb('FireBall01', _p.copy(g.position).addScaledVector(back, 0.3), R(0.9, 1.2) * (0.6 + k * 0.6) * s, { add: true, color: 0xff5ac8, opacity: 0.8, fps: 60, frames: 40, start: R(0, 10), vel: back.clone().multiplyScalar(2) });
      if (Math.random() < 0.6) fb('SmallFlame01', _p.copy(g.position).add(back), 0.9 * s, { add: true, color: 0xffc0ff, fps: 60, vel: back.clone().multiplyScalar(4).add(V(R(-0.5, 0.5), 0, R(-0.5, 0.5))) });
      if (Math.random() < 0.3) fb('WispySmoke02', _p.copy(g.position).addScaledVector(back, 1.5), 1.3 * s, { bright: 2.3, color: 0xc9a8e0, opacity: 0.22, fps: 30, frames: 40, grow: 1 });
      if (k >= 1) { scene.remove(g); stopFx(aura); this.impact(tgt, s); return true; }
      return false;
    });
  }
  impact(p: THREE.Vector3, s: number) {
    const r = this.rad() * s; const k = r / 2.3;
    fb('Explosion02HD', _p.set(p.x, 1.15 * k, p.z), 3.8 * k, { bright: 1.35, fps: 30, color: 0xfff0f8 });
    fb('Explosion02HD', _p.set(p.x, 0.9 * k, p.z), 3.2 * k, { fps: 28, add: true, color: 0xc050ff, opacity: 0.3 });
    fb('DiscSmoke01', _p.set(p.x, 0.35, p.z), 5.2 * k, { bright: 2.1, fps: 40, color: 0xf3dcec, opacity: 0.5, grow: 0.5 });
    decal(p, 3.2 * k, { ring: true, color: 0xffd6ff, add: true, life: 0.45, alpha: 1.6 });
    decal(p, 7.5 * k, { ring: true, color: 0xb070ff, add: true, life: 0.7, alpha: 0.9 });
    decal(p, 3.4 * k, { color: 0x3a2433, grow: 0.06, life: 3, hold: 1.8, alpha: 0.38 });
    glint('f_nova', _p.set(p.x, 0.8, p.z), 2.6 * k, 0xd890ff, 0.25, { grow: 0.6 });
    flash(_p.set(p.x, 1.6, p.z), 0xff8ae0, 14, 0.4, 9);
    for (let n = 0; n < 10; n++) { const sc = R(0.07, 0.16); const a = R(0, 6.28); debris('amethyst', _p.set(p.x, 0.3, p.z), V(Math.cos(a) * R(2, 6), R(3, 7), Math.sin(a) * R(2, 6)), V(sc, sc * 1.8, sc), R(0.8, 1.3), { g: 18, spin: 15 }); }
    for (let n = 0; n < 8; n++) glint('f_sparkle', _p.set(p.x, 0.4, p.z), R(0.25, 0.5), 0xffb8f0, R(0.5, 0.9), { vel: V(R(-5, 5), R(3, 8), R(-5, 5)), g: 14, grow: -0.5 });
    hitArea(p.x, p.z, r, this.dmg(), { kb: 9, fx: 0xffc8f2, stop: 0.05, burn: 1.5 }, this.s);
    shake(0.3); hitstop(0.04);
    sfx('boom', { vol: 0.5, gap: 0.08, max: 3 }); sfx(['rock1', 'rock2'], { vol: 0.35, gap: 0.08 });
  }
}

// ============================================================ 8. Magic Book
class MagicBook extends Weapon {
  books: { o: THREE.Object3D; ph: number }[] = []; ph = 0; auraT = 0; sanct: any = null;
  cd() { return 99; }
  fire() { return true; }
  ensure(n: number) {
    while (this.books.length < n) {
      const src = assets.books[this.books.length % assets.books.length]; const b = src.clone(); const w = new THREE.Group();
      b.position.set(0, 0, 0); b.rotation.set(0, 0, 0); b.updateMatrixWorld(); const bb = new THREE.Box3().setFromObject(b); b.position.sub(bb.getCenter(V()));
      w.add(b); const sz = bb.getSize(V()); w.scale.setScalar(0.8 / Math.max(sz.x, sz.y, sz.z)); w.traverse((m: any) => { if (m.isMesh) m.castShadow = true; });
      scene.add(w); this.books.push({ o: w, ph: 0 });
    }
    while (this.books.length > n) scene.remove(this.books.pop()!.o);
  }
  tick(dt: number) {
    const n = this.evo ? 5 : 1 + this.L(2) + this.L(5) + this.L(8); this.ensure(n);
    const r = (this.evo ? 2.6 : 1.9 * (1 + 0.15 * this.L(4))) * this.area; const spd = 2.7 * (1 + 0.2 * this.L(6)) * this.ps * (this.evo ? 1.15 : 1);
    const dmg = this.evo ? 28 : 10 + 5 * this.L(3) + 7 * this.L(7); this.ph += dt * spd;
    this.books.forEach((b, k) => {
      const ph = this.ph + (k / n) * Math.PI * 2; const y = 1.0 + Math.sin(ph * 2) * 0.12;
      const pos = _p.set(P().x + Math.cos(ph) * r, y, P().z + Math.sin(ph) * r); b.o.position.copy(pos);
      b.o.rotation.set(-0.9 + 0.2 * Math.sin(ph * 1.3), -ph, 0.3 * Math.sin(ph));
      if (Math.random() < 0.15) glint('f_aura', pos, 0.9, 0xff9a40, 0.2, { grow: 0, opacity: 0.35 });
      if (Math.random() < 0.8) glint(Math.random() < 0.5 ? 'f_sparkle' : 'f_pearl', V(pos.x + R(-0.25, 0.25), pos.y + R(-0.2, 0.2), pos.z + R(-0.25, 0.25)), R(0.1, 0.22), Math.random() < 0.5 ? 0xffb050 : 0xff80c0, R(0.4, 0.8), { vel: V(R(-0.3, 0.3), R(0.2, 0.7), R(-0.3, 0.3)), grow: -0.6 });
      if (Math.random() < 0.12) fb('WispySmoke02', pos, 0.7, { add: true, color: 0x8a5a30, opacity: 0.5, fps: 40, frames: 40, grow: 0.8 });
      enemies.query(pos.x, pos.z, 0.6, (j) => {
        if (!enemies.gate('book', j, 0.45, G.t)) return;
        hitEnemy(j, dmg, P().x, P().z, { kb: 6, fx: 0xffd8a0 }, this.s);
        glint('f_star', V(enemies.x[j], 0.6, enemies.z[j]), 0.6, 0xffa040, 0.2); glint('f_ring', V(enemies.x[j], 0.6, enemies.z[j]), 0.8, 0xff90c8, 0.3, { grow: 1.4 });
        sfx(['page1', 'page2', 'page3'], { vol: 0.3, gap: 0.06 });
      });
    });
    if (this.evo) { // golden sanctuary
      const R0 = 3.2 * this.area;
      if (!this.sanct || this.sanct.t > this.sanct.life - 0.2) this.sanct = decal(P(), R0 * 2, { color: 0xffc860, add: true, grow: 0.3, life: 1e9, hold: 1e9, alpha: 0.32, follow: G.player.root });
      if (Math.random() < 0.6) { const a = R(0, 6.28), rr = R(0.3, R0); glint(Math.random() < 0.5 ? 'f_pearl' : 'f_sparkle', V(P().x + Math.cos(a) * rr, 0.1, P().z + Math.sin(a) * rr), R(0.12, 0.25), 0xffd890, R(0.8, 1.4), { vel: V(0, R(0.6, 1.4), 0), grow: -0.3 }); }
      if (Math.random() < dt * 2) flat(V(P().x, 0.05, P().z), 'magic_04', R0 * 2, 0xffd080, 1.2, { alpha: 0.35, spin: 0.6, follow: G.player.root });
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
    G.player.attack('spell', this.ps); sfx(['draw1', 'draw2'], { vol: 0.5, gap: 0.1 });
    const h = handPos();
    for (let k = 0; k < n; k++) {
      const a = base + (n === 1 ? 0 : (k / (n - 1) - 0.5) * spread); const sp = 16 * this.ps;
      this.add({ x: h.x, y: 0.95, z: h.z, vx: Math.sin(a) * sp, vy: 0, vz: Math.cos(a) * sp, life: 0.9, pierce: this.evo ? 4 : 2 + this.L(4), hit: new Set(), core: null });
    }
    glint('muzzle_02', _p.set(h.x + G.aim.x * 0.4, 0.95, h.z + G.aim.z * 0.4), 0.9, 0xfff0b0, 0.15, { grow: 0.5 });
    return true;
  }
  add(a: Arrow) { a.core = glint('trace_02', _p.set(a.x, a.y, a.z), 0.34, 0xfff6c8, 99, { velAxis: true, vel: V(a.vx, a.vy, a.vz), aspect: 4.2, grow: 0, fadeIn: 0.01, bright: 1.4 }); this.arrows.push(a); }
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
      if (Math.random() < 0.7) glint('f_sparkle', _p.set(a.x, a.y, a.z), R(0.12, 0.22), 0xfff0b0, 0.25, { grow: -0.6 });
      let end = a.life <= 0;
      if (a.rain) {
        if (a.y <= 0.1) { end = true; glint('f_ring', _p.set(a.x, 0.2, a.z), 0.6, 0xfff0b0, 0.25, { grow: 1.5 }); flat(_p.set(a.x, 0.04, a.z), 'circle_03', 0.3, 0xfff0b0, 0.3, { grow: 2, alpha: 0.7 }); hitArea(a.x, a.z, 0.75 * this.area, this.dmg(), { kb: 2, fx: 0xfff8d0 }, this.s); sfx('hit3', { vol: 0.15, gap: 0.05, rate: 1.5 }); }
      } else {
        enemies.query(a.x, a.z, 0.2, (j) => {
          if (a.hit.has(j)) return; a.hit.add(j);
          hitEnemy(j, this.dmg(), a.x - a.vx, a.z - a.vz, { kb: 3, fx: 0xfff8d0 }, this.s);
          glint('f_flarefour', _p.set(a.x, a.y, a.z), 0.6, 0xfff0b0, 0.15, { grow: 0.5 }); sfx('hit3', { vol: 0.18, gap: 0.05, rate: 1.4 });
          if (--a.pierce <= 0) { end = true; return true; }
        });
      }
      if (end) { stopFx(a.core); this.arrows.splice(i, 1); }
    }
  }
  dispose() { for (const a of this.arrows) stopFx(a.core); this.arrows.length = 0; }
}

// ============================================================ 10. Potion Bomb
const POT_COLORS: [string, number][] = [['Red', 0xff4f9a], ['Blue', 0x3fd0ff], ['Purple', 0xb26cff], ['Green', 0x5ee08a]];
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
    G.player.attack('throw', this.ps * 1.2);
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
      if (Math.random() < 0.5) glint('f_sparkle', pot.position, 0.2, liq, 0.4, { grow: -0.5 });
      if (k >= 1) { scene.remove(pot); stopFx(glow); this.burst(tgt, liq); return true; }
      return false;
    });
  }
  burst(p: THREE.Vector3, liq: number) {
    const c = new THREE.Color(liq); const lite = (k: number) => c.clone().lerp(new THREE.Color(0xffffff), k).getHex(); const r = this.rad(); const k = r / 1.4;
    for (let n = 0; n < 12; n++) { const a = R(0, 6.28); debris('glass', _p.set(p.x, 0.25, p.z), V(Math.cos(a) * R(1.5, 4.5), R(1.5, 4.5), Math.sin(a) * R(1.5, 4.5)), V(R(0.5, 1.2), R(1, 2.5), R(0.2, 0.5)), R(0.6, 1.0), { g: 16, bounce: 0.4, spin: 20 }); }
    for (let n = 0; n < 18; n++) { const a = R(0, 6.28), sp = R(1, 4.2) * Math.sqrt(k); debris('drop', _p.set(p.x, 0.25, p.z), V(Math.cos(a) * sp, R(2, 5.5), Math.sin(a) * sp), R(0.6, 1.4), 1.6, { g: 15, stretch: 0.25, bounce: 0, color: liq, onEnd: (q: THREE.Vector3) => decal(q, R(0.25, 0.45), { color: liq, add: true, grow: 0.05, life: 1.6, hold: 0.8, alpha: 0.45 }) }); }
    fb('Explosion01-light-nofire', _p.set(p.x, 0.7, p.z), 2.6 * k, { bright: 1.9, color: lite(0.45), fps: 38, opacity: 0.85 });
    fb('Cloud02', _p.set(p.x, 0.4, p.z), 2.4 * k, { bright: 1.9, color: lite(0.6), fps: 30, opacity: 0.45, grow: 0.7 });
    glint('f_nova', _p.set(p.x, 0.4, p.z), 1.8 * k, liq, 0.25, { grow: 0.6 });
    decal(p, 3.0 * k, { ring: true, color: liq, add: true, life: 0.35, alpha: 1.2 });
    flash(_p.set(p.x, 1.0, p.z), liq, 6, 0.35, 6);
    sfx(['glass1', 'glass2', 'glass3'], { vol: 0.4, gap: 0.06 }); sfx(['splash1', 'splash2', 'splash3'], { vol: 0.35, gap: 0.06 });
    hitArea(p.x, p.z, r * 1.1, this.dmg() * 1.5, { kb: 6, fx: liq }, this.s);
    const dur = 2.4 * (1 + 0.3 * this.L(5)) * (this.evo ? 1.3 : 1);
    decal(p, r * 2, { color: liq, add: true, grow: 0.18, life: dur, hold: dur * 0.7, alpha: 0.4 });
    decal(p, r * 2, { color: c.clone().multiplyScalar(0.25).getHex(), grow: 0.18, life: dur, hold: dur * 0.7, alpha: 0.5 });
    let t = 0, tick = 0;
    every((dt) => {
      t += dt; tick -= dt; if (t > dur - 0.2) return true;
      if (Math.random() < 0.4 * k) { const q = V(p.x + R(-0.7, 0.7) * r, 0.05, p.z + R(-0.7, 0.7) * r); glint('f_pearl', q, R(0.1, 0.24) * (this.evo ? 1.25 : 1), liq, R(0.3, 0.6), { vel: V(0, R(0.3, 0.8), 0), grow: 0.6, opacity: 0.7 }); }
      if (this.evo && Math.random() < 0.25) { const q = V(p.x + R(-0.6, 0.6) * r, R(0.2, 0.8), p.z + R(-0.6, 0.6) * r); glint('circle_05', q, R(0.25, 0.5), lite(0.5), R(0.5, 0.8), { vel: V(0, 0.6, 0), grow: 0.3, opacity: 0.4 }); if (Math.random() < 0.2) sfx(['bubble1', 'bubble2', 'bubble3'], { vol: 0.15, gap: 0.12 }); }
      if (Math.random() < 0.06) fb('WispySmoke02', _p.set(p.x + R(-0.6, 0.6), 0.5, p.z + R(-0.6, 0.6)), R(0.9, 1.3) * k, { bright: 2.1, color: lite(0.5), opacity: 0.2, fps: 30, frames: 50, vel: V(0, 0.8, 0), grow: 0.6 });
      if (tick <= 0) { tick = 0.4; hitArea(p.x, p.z, r, this.dmg(), { kb: 0.5, fx: null, slow: 0.5, sound: false }, this.s); }
      return false;
    });
  }
}

// ============================================================ 11. Throwing Knives
interface Knife { x: number; z: number; vx: number; vz: number; life: number; pierce: number; hit: Set<number>; trail: any }
class Knives extends Weapon {
  pool!: Pool; ks: Knife[] = []; throwT = 0;
  init() { const g = geoOf('kk_dagger', 0.55); g.geo.rotateX(Math.PI / 2); this.pool = new Pool(g.geo, g.mat, 120); }
  cd() { return this.evo ? 0.11 : 0.55 * (this.lv >= 8 ? 0.8 : 1); }
  dmg() { return this.evo ? 16 : 7 + 3 * this.L(3) + 5 * this.L(7); }
  fire() {
    const n = this.evo ? 2 : 1 + this.L(2) + this.L(4) + this.L(6);
    if (G.real - this.throwT > 0.6) { G.player.attack('throw', 1.8); this.throwT = G.real; }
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
        glint('slash_03', _p.set(k.x, 0.9, k.z), 0.7, 0xffffff, 0.15, { grow: 0.4 });
        if (--k.pierce <= 0) { end = true; return true; }
      });
      if (end) this.ks.splice(i, 1);
    }
    this.pool.end();
  }
  dispose() { this.ks.length = 0; this.pool.end(); }
}

// ============================================================ 12. Ghost Friend
interface Shot { x: number; y: number; z: number; vx: number; vz: number; tgt: number; life: number; core: any }
class Friend extends Weapon {
  pool!: Pool; mat!: THREE.MeshLambertMaterial; ph = 0; shots: Shot[] = []; pos: THREE.Vector3[] = [];
  init() {
    const m = assets.mon.Ghost; this.mat = new THREE.MeshLambertMaterial({ map: m.map, color: 0xfff0f8, emissive: 0xffc0e0, emissiveIntensity: 0.55, transparent: true, opacity: 0.92 });
    const g = m.geo.clone(); g.morphAttributes = {}; g.morphTargetsRelative = false; this.pool = new Pool(g, this.mat, 6, true);
  }
  cd() { return this.evo ? 0.55 : 1.0 * (this.lv >= 7 ? 0.8 : 1); }
  dmg() { return this.evo ? 16 : 8 + 4 * this.L(3) + 6 * this.L(6); }
  count() { return this.evo ? 4 : 1 + this.L(4) + this.L(8); }
  fire() {
    if (!this.pos.length || !enemies.count) return false;
    const shots = this.evo ? 3 : 1 + this.L(2);
    this.pos.forEach((p, fi) => { for (let k = 0; k < shots; k++) later(() => {
      const j = nearestT(p.x, p.z, 11); if (j < 0) return;
      this.shots.push({ x: p.x, y: p.y, z: p.z, vx: 0, vz: 0, tgt: j, life: 2, core: glint(this.evo ? 'f_star' : 'f_pearl', p, this.evo ? 0.5 : 0.42, this.evo ? 0xfff0a0 : 0xff9ad0, 99, { grow: 0, fadeIn: 0.01, spin: 5 }) });
      glint('f_ring', p, 0.6, 0xffc0e0, 0.2, { grow: 1 }); sfx('pop1', { vol: 0.2, rate: 1.7, gap: 0.05 });
    }, fi * 0.07 + k * 0.1); });
    return true;
  }
  tick(dt: number) {
    const n = this.count(); this.ph += dt; this.pos.length = 0;
    for (let k = 0; k < n; k++) {
      const a = this.ph * 0.9 + (k / n) * Math.PI * 2; const r = 1.2 + 0.15 * Math.sin(this.ph * 1.7 + k);
      const p = V(P().x + Math.cos(a) * r, 1.5 + Math.sin(this.ph * 2.3 + k) * 0.18, P().z + Math.sin(a) * r); this.pos.push(p);
      _q.setFromAxisAngle(UP, Math.atan2(G.aim.x, G.aim.z) + Math.sin(this.ph * 2 + k) * 0.2); this.pool.add(p, _q, 0.55);
      if (Math.random() < 0.25) glint(Math.random() < 0.3 ? 'symbol_01' : 'f_sparkle', V(p.x + R(-0.2, 0.2), p.y + R(-0.3, 0.1), p.z + R(-0.2, 0.2)), R(0.12, 0.22), 0xffb6d8, R(0.4, 0.7), { vel: V(0, R(0.2, 0.5), 0), grow: -0.4 });
    }
    this.pool.end();
    const sp = 8 * (1 + 0.25 * this.L(5)) * this.ps;
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i]; s.life -= dt;
      if (s.tgt < 0 || !enemies.alive[s.tgt] || enemies.dying[s.tgt] > 0) s.tgt = nearestT(s.x, s.z, 8);
      if (s.tgt >= 0) { const dx = enemies.x[s.tgt] - s.x, dz = enemies.z[s.tgt] - s.z, L = Math.hypot(dx, dz) || 1; s.vx += (dx / L * sp - s.vx) * Math.min(1, dt * 8); s.vz += (dz / L * sp - s.vz) * Math.min(1, dt * 8); s.y += (enemies.scale[s.tgt] * 0.5 - s.y) * Math.min(1, dt * 4); }
      s.x += s.vx * dt; s.z += s.vz * dt; s.core.x = s.x; s.core.y = s.y; s.core.z = s.z;
      if (Math.random() < 0.6) glint('f_sparkle', _p.set(s.x, s.y, s.z), 0.16, 0xffc0e0, 0.25, { grow: -0.5 });
      let end = s.life <= 0;
      enemies.query(s.x, s.z, 0.22, (j) => { hitEnemy(j, this.dmg(), s.x - s.vx, s.z - s.vz, { kb: 2.5, fx: 0xffc0e0 }, this.s); glint('f_ring', _p.set(s.x, s.y, s.z), 0.6, 0xffb0d8, 0.2, { grow: 1.2 }); end = true; return true; });
      if (end) { stopFx(s.core); this.shots.splice(i, 1); }
    }
  }
  dispose() { for (const s of this.shots) stopFx(s.core); this.shots.length = 0; this.pool.end(); }
}

// ============================================================ registry
const CLS: Record<WeaponId, new (s: WeaponSlot) => Weapon> = { star: StarWand, heart: HeartOrbit, thunder: Thunder, slash: SpinSlash, axe: BoomerangAxe, ice: IceShard, meteor: Meteor, book: MagicBook, bow: LightBow, potion: PotionBomb, knife: Knives, friend: Friend };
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
