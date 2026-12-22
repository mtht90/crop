import * as THREE from 'three';
import { scene } from '../core/render';
import { assets, loadMon } from '../core/assets';
import { ENEMIES, type EnemyDef } from './data';
import { collideObstacles } from '../world/world';

/**
 * Horde simulation. Struct-of-arrays sim + one InstancedMesh per monster type. Each instance blends two
 * baked frames (walk or attack), read from a texture in the vertex shader (cost does not grow with the number of frames), and adds procedural hop/squash,
 * hit flash, frost tint and knockback. A uniform grid answers radius queries and separation.
 */
export const CAP = 900;
const CELL = 2.0;

interface TypeR { def: EnemyDef; mesh: THREE.InstancedMesh; fx: THREE.InstancedBufferAttribute; frm: THREE.InstancedBufferAttribute; walk: [number, number, number]; attack: [number, number, number] | null; aspect: number; idx: number }

export class Enemies {
  n = 0; // high-water mark
  alive = new Uint8Array(CAP); type = new Uint8Array(CAP);
  x = new Float32Array(CAP); z = new Float32Array(CAP); y = new Float32Array(CAP);
  kx = new Float32Array(CAP); kz = new Float32Array(CAP);
  hp = new Float32Array(CAP); maxHp = new Float32Array(CAP); spd = new Float32Array(CAP); dmg = new Float32Array(CAP);
  rad = new Float32Array(CAP); scale = new Float32Array(CAP); phase = new Float32Array(CAP);
  flash = new Float32Array(CAP); frost = new Float32Array(CAP); squash = new Float32Array(CAP); dying = new Float32Array(CAP);
  slow = new Float32Array(CAP); yaw = new Float32Array(CAP); elite = new Uint8Array(CAP); boss = new Uint8Array(CAP);
  burn = new Float32Array(CAP); stun = new Float32Array(CAP); xpv = new Float32Array(CAP);
  /** aggro: idle enemies mill about until the hero comes within aggroR (or hits them) */
  agg = new Uint8Array(CAP); aggroR = 1e9;
  /** attack clip: progress 0..1 (0 = not attacking), time to the next one, and whether the boss brain drives it */
  atk = new Float32Array(CAP); atkCd = new Float32Array(CAP);
  free: number[] = []; count = 0;
  types: TypeR[] = []; byName: Record<string, TypeR> = {};
  hitCd = new Map<string, Float32Array>();
  // grid
  private head = new Int32Array(4096).fill(-1); private next = new Int32Array(CAP).fill(-1); private gx0 = 0; private gz0 = 0; private gw = 64;
  onDeath: (i: number) => void = () => {};
  ctrl: ((i: number, dt: number) => boolean) | null = null; // boss override: return true if handled movement

  /** Load these monsters if needed and make them spawnable. */
  ensure(names: string[]) { return Promise.all(names.filter((n) => ENEMIES[n]).map(async (n) => { await loadMon(n, !!ENEMIES[n].m2); this.build1(n); })); }
  private build1(name: string) {
    {
      const def = ENEMIES[name], m = assets.mon[name]; if (!m || this.byName[name]) return;
      const cap = def.boss ? 3 : 130;
      const mat = new THREE.MeshLambertMaterial({ map: m.map, emissive: 0xffffff, emissiveMap: m.map, emissiveIntensity: 0.3 });
      const fx = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); fx.setUsage(THREE.DynamicDrawUsage);
      const uni = { tFrm: { value: m.frames }, uNv: { value: m.nv } };
      const HEAD = `attribute vec3 aFrm;\nuniform highp sampler2D tFrm; uniform int uNv;
        vec4 frm(float f) { int i = int(f) * uNv + gl_VertexID; return texelFetch(tFrm, ivec2(i & 1023, i >> 10), 0); }
        vec3 frmN(float w) { return (vec3(mod(w, 256.0), mod(floor(w / 256.0), 256.0), floor(w / 65536.0)) - 127.0) / 127.0; }\n`;
      const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
      depth.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, uni); sh.vertexShader = HEAD + sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = mix(frm(aFrm.x).xyz, frm(aFrm.y).xyz, aFrm.z);'); };
      depth.customProgramCacheKey = () => 'enemydepth';
      mat.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, uni);
        sh.vertexShader = HEAD + 'attribute vec3 aFx;\nvarying vec3 vFx;\n' + sh.vertexShader
          .replace('#include <beginnormal_vertex>', 'vec4 fA = frm(aFrm.x), fB = frm(aFrm.y); vec3 objectNormal = mix(frmN(fA.w), frmN(fB.w), aFrm.z);')
          .replace('#include <begin_vertex>', 'vec3 transformed = mix(fA.xyz, fB.xyz, aFrm.z);\nvFx = aFx;');
        sh.fragmentShader = 'varying vec3 vFx;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          if (vFx.y > 0.02) { totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(0.25, 0.6, 1.0) * (0.2 + vFx.y * 0.35), min(0.7, vFx.y * 1.2)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.45, 0.78, 1.0), vFx.y * 0.5); }
          if (vFx.z > 0.02) { totalEmissiveRadiance += vec3(1.0, 0.45, 0.85) * vFx.z * (0.35 + 0.25 * sin(vFx.z * 40.0)); }
          if (vFx.x > 0.02) { totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(1.0) * (0.35 + vFx.x * 0.45), min(0.6, vFx.x * 1.6)); }`);
      };
      mat.customProgramCacheKey = () => 'enemyfx';
      const geo = m.geo.clone(); geo.setAttribute('aFx', fx);
      const frm = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); frm.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aFrm', frm);
      const mesh = new THREE.InstancedMesh(geo, mat, cap); mesh.castShadow = true; mesh.customDepthMaterial = depth; mesh.receiveShadow = false; mesh.frustumCulled = false;
      mesh.count = 0;
      scene.add(mesh);
      const t: TypeR = { def, mesh, fx, frm, walk: m.walk, attack: m.attack, aspect: Math.min((m.aspect[0] + m.aspect[1]) / 2, def.boss && def.m2 && name !== 'SpiderQueen' ? 0.75 : 9), // long weapons are not part of the body
        idx: this.types.length };
      this.types.push(t); this.byName[name] = t;
    }
  }
  reset() {
    this.alive.fill(0); this.n = 0; this.count = 0; this.free.length = 0; for (const a of this.hitCd.values()) a.fill(0);
    for (const t of this.types) t.mesh.count = 0;
    this.head.fill(-1); this.next.fill(-1);
  }
  spawn(name: string, x: number, z: number, hpMul = 1, o: { elite?: boolean; boss?: boolean; scale?: number } = {}) {
    const t = this.byName[name]; if (!t) return -1;
    let i: number;
    if (this.free.length) i = this.free.pop()!; else { if (this.n >= CAP) return -1; i = this.n++; }
    const d = t.def; const sc = (o.scale ?? 1) * (o.elite ? 1.55 : 1);
    this.alive[i] = 1; this.type[i] = t.idx; this.x[i] = x; this.z[i] = z; this.y[i] = 0; this.kx[i] = this.kz[i] = 0;
    this.maxHp[i] = this.hp[i] = d.hp * hpMul * (o.elite ? 6 : 1); this.spd[i] = d.spd * (0.9 + Math.random() * 0.2) * (o.elite ? 0.85 : 1); this.dmg[i] = d.dmg * (o.elite ? 1.5 : 1);
    this.scale[i] = d.h * sc; this.rad[i] = d.h * sc * t.aspect * 0.42; this.phase[i] = Math.random() * 10;
    this.flash[i] = 0; this.frost[i] = 0; this.squash[i] = 0; this.dying[i] = 0; this.slow[i] = 0; this.elite[i] = o.elite ? 1 : 0; this.boss[i] = d.boss ? 1 : 0;
    this.atk[i] = 0; this.atkCd[i] = Math.random() * 0.5; this.burn[i] = 0; this.stun[i] = 0; this.agg[i] = 0; this.xpv[i] = d.xp * (o.elite ? 8 : 1); this.yaw[i] = 0;
    for (const a of this.hitCd.values()) a[i] = 0;
    this.count++;
    return i;
  }
  def(i: number) { return this.types[this.type[i]].def; }
  /** Per-(weapon, enemy) hit cooldown gate. */
  gate(key: string, i: number, cd: number, now: number) {
    let a = this.hitCd.get(key); if (!a) { a = new Float32Array(CAP); this.hitCd.set(key, a); }
    if (a[i] > now) return false; a[i] = now + cd; return true;
  }
  /** Apply damage. Returns true if this hit killed. */
  damage(i: number, dmg: number, kx: number, kz: number, kb: number) {
    if (!this.alive[i] || this.dying[i] > 0) return false;
    this.hp[i] -= dmg; this.agg[i] = 1; this.flash[i] = this.boss[i] ? 0.22 : 1; this.squash[i] = this.boss[i] ? 0.4 : 1;
    const res = this.boss[i] ? 0.08 : this.elite[i] ? 0.35 : 1; const L = Math.hypot(kx, kz) || 1;
    this.kx[i] += (kx / L) * kb * res; this.kz[i] += (kz / L) * kb * res;
    if (this.hp[i] <= 0) { this.dying[i] = 0.0001; this.onDeath(i); return true; }
    return false;
  }
  kill(i: number) { this.alive[i] = 0; this.free.push(i); this.count--; }

  // ---------------- spatial grid
  private build(cx: number, cz: number) {
    this.head.fill(-1); this.gx0 = Math.floor(cx / CELL) - 32; this.gz0 = Math.floor(cz / CELL) - 32;
    for (let i = 0; i < this.n; i++) {
      if (!this.alive[i] || this.dying[i] > 0) continue;
      const gx = Math.floor(this.x[i] / CELL) - this.gx0, gz = Math.floor(this.z[i] / CELL) - this.gz0;
      if (gx < 0 || gz < 0 || gx >= this.gw || gz >= this.gw) { this.next[i] = -2; continue; }
      const c = gz * this.gw + gx; this.next[i] = this.head[c]; this.head[c] = i;
    }
  }
  /** Iterate live enemies whose body overlaps the circle (x,z,r). Return true from cb to stop. */
  query(x: number, z: number, r: number, cb: (i: number) => boolean | void) {
    const R = r + 2.2; const x0 = Math.floor((x - R) / CELL) - this.gx0, x1 = Math.floor((x + R) / CELL) - this.gx0, z0 = Math.floor((z - R) / CELL) - this.gz0, z1 = Math.floor((z + R) / CELL) - this.gz0;
    for (let gz = Math.max(0, z0); gz <= Math.min(this.gw - 1, z1); gz++) for (let gx = Math.max(0, x0); gx <= Math.min(this.gw - 1, x1); gx++) {
      for (let i = this.head[gz * this.gw + gx]; i >= 0; i = this.next[i]) {
        const dx = this.x[i] - x, dz = this.z[i] - z, rr = r + this.rad[i];
        if (dx * dx + dz * dz <= rr * rr && cb(i)) return;
      }
    }
    // far-out bosses (outside grid) are rare: brute check
    for (let i = 0; i < this.n; i++) if (this.alive[i] && this.next[i] === -2 && this.dying[i] === 0) { const dx = this.x[i] - x, dz = this.z[i] - z, rr = r + this.rad[i]; if (dx * dx + dz * dz <= rr * rr && cb(i)) return; }
  }
  nearest(x: number, z: number, maxR = 30, skip?: Set<number>) {
    let best = -1, bd = maxR * maxR;
    for (let i = 0; i < this.n; i++) {
      if (!this.alive[i] || this.dying[i] > 0 || (skip && skip.has(i))) continue;
      const dx = this.x[i] - x, dz = this.z[i] - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  /** Pick a random live enemy within r (weighted to the near ones). */
  randomNear(x: number, z: number, r: number) {
    const c: number[] = []; this.query(x, z, r, (i) => { c.push(i); }); return c.length ? c[(Math.random() * c.length) | 0] : -1;
  }

  // ---------------- simulation + render
  update(dt: number, px: number, pz: number, now: number) {
    this.build(px, pz);
    for (let i = 0; i < this.n; i++) {
      if (!this.alive[i]) continue;
      if (this.dying[i] > 0) { this.dying[i] += dt; if (this.dying[i] > 0.2) this.kill(i); continue; }
      this.flash[i] = Math.max(0, this.flash[i] - dt * 6); this.squash[i] = Math.max(0, this.squash[i] - dt * 4);
      this.frost[i] = Math.max(0, this.frost[i] - dt * 0.5); this.slow[i] = Math.max(0, this.slow[i] - dt); this.stun[i] = Math.max(0, this.stun[i] - dt); this.burn[i] = Math.max(0, this.burn[i] - dt);
      const handled = this.boss[i] && this.ctrl ? this.ctrl(i, dt) : false;
      const dx = px - this.x[i], dz = pz - this.z[i]; const d = Math.hypot(dx, dz) || 1;
      if (!handled) {
        const sp = this.spd[i] * (1 - Math.min(0.85, this.frost[i] * 0.8)) * (this.slow[i] > 0 ? 0.55 : 1) * (this.stun[i] > 0 ? 0 : 1);
        if (!this.agg[i] && d < this.aggroR) this.agg[i] = 1;
        let mx = dx, mz = dz, md = d, sp2 = sp;
        if (!this.agg[i]) { const a = now * 0.25 + i * 1.7; mx = Math.cos(a); mz = Math.sin(a); md = 1; sp2 = sp * 0.22; }
        if (md > 0.3) { this.x[i] += (mx / md) * sp2 * dt; this.z[i] += (mz / md) * sp2 * dt; }
        let ty = Math.atan2(mx, mz), dy = ty - this.yaw[i]; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); this.yaw[i] += dy * Math.min(1, dt * 8);
        // swing at her when close: the clip starts a little before contact and repeats while she stays in reach
        if (this.atk[i] > 0) { this.atk[i] += dt / 0.62; if (this.atk[i] >= 1) { this.atk[i] = 0; this.atkCd[i] = 0.35 + Math.random() * 0.4; } }
        else if ((this.atkCd[i] -= dt) <= 0 && this.agg[i] && this.stun[i] <= 0 && d < this.rad[i] + 0.95) this.atk[i] = 0.001;
        this.phase[i] += dt * sp2 * (1 - Math.min(0.8, this.frost[i] * 0.8));
      }
      this.x[i] += this.kx[i] * dt; this.z[i] += this.kz[i] * dt; const kd = Math.exp(-dt * 7); this.kx[i] *= kd; this.kz[i] *= kd;
      // separation (cheap: only within own and neighbour cells, capped)
      const r0 = this.rad[i]; let checks = 0;
      this.queryRaw(this.x[i], this.z[i], r0 + 0.8, (j) => {
        if (j === i || ++checks > 10) return checks > 10;
        const sx = this.x[i] - this.x[j], sz = this.z[i] - this.z[j]; const rr = (r0 + this.rad[j]) * 0.9; const d2 = sx * sx + sz * sz;
        if (d2 < rr * rr && d2 > 1e-6) {
          const dd = Math.sqrt(d2); const push = (rr - dd) * 0.5; const wi = this.boss[i] ? 0.05 : this.boss[j] ? 1.0 : 0.5;
          this.x[i] += (sx / dd) * push * wi * 2; this.z[i] += (sz / dd) * push * wi * 2;
        }
        return false;
      });
      if (!this.def(i).fly) { const p = { x: this.x[i], z: this.z[i] }; collideObstacles(p, r0 * 0.6); this.x[i] = p.x; this.z[i] = p.z; }
    }
    this.render(now);
  }
  private queryRaw(x: number, z: number, r: number, cb: (i: number) => boolean) {
    const gx0 = Math.floor((x - r) / CELL) - this.gx0, gx1 = Math.floor((x + r) / CELL) - this.gx0, gz0 = Math.floor((z - r) / CELL) - this.gz0, gz1 = Math.floor((z + r) / CELL) - this.gz0;
    for (let gz = Math.max(0, gz0); gz <= Math.min(this.gw - 1, gz1); gz++) for (let gx = Math.max(0, gx0); gx <= Math.min(this.gw - 1, gx1); gx++)
      for (let j = this.head[gz * this.gw + gx]; j >= 0; j = this.next[j]) if (cb(j)) return;
  }
  private render(now: number) {
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (const t of this.types) t.mesh.count = 0;
    for (let i = 0; i < this.n; i++) {
      if (!this.alive[i]) continue;
      const t = this.types[this.type[i]]; const k = t.mesh.count; if (k >= t.mesh.instanceMatrix.count) continue;
      const def = t.def; let sy = 1, sxz = 1, yOff = 0;
      if (this.dying[i] > 0) { const u = Math.min(1, this.dying[i] / 0.2); sy = Math.max(0.02, 1 - u); sxz = 1 + u * 0.7; }
      else {
        const hop = def.hop ? Math.abs(Math.sin(this.phase[i] * 7)) : 0; const sq = this.squash[i];
        sy = 1 + hop * 0.08 - sq * 0.35 * Math.sin(sq * Math.PI); sxz = 1 / Math.sqrt(sy); yOff = hop * 0.1 * this.scale[i];
        if (def.fly) yOff = 0.35 + Math.sin(now * 3 + i) * 0.12;
      }
      const sc = this.scale[i];
      q.setFromAxisAngle(up, this.yaw[i]); s.set(sc * sxz, sc * sy, sc * sxz); m4.compose(p.set(this.x[i], yOff + this.y[i], this.z[i]), q, s);
      t.mesh.setMatrixAt(k, m4);
      // walk cycle: two neighbouring baked frames
      const swing = t.attack && this.atk[i] > 0, c = swing ? t.attack! : t.walk, nf = c[1];
      if (swing) { const f = Math.min(1, this.atk[i]) * (nf - 1), a = Math.min(nf - 1, Math.floor(f)); t.frm.setXYZ(k, c[0] + a, c[0] + Math.min(nf - 1, a + 1), f - a); }
      else {
        const cyc = def.fly || def.hop ? (now + i * 0.37) / c[2] * (this.frost[i] > 0.05 ? 0.3 : 1) : this.phase[i] / ((def.stride ?? 0.8) * this.scale[i]);
        const f = ((cyc % 1) + 1) % 1 * nf, a = Math.floor(f) % nf; t.frm.setXYZ(k, c[0] + a, c[0] + (a + 1) % nf, f - Math.floor(f));
      }
      const ex = this.elite[i] ? 0.6 + 0.4 * Math.sin(now * 6 + i) : this.burn[i] > 0 ? 0.5 : 0;
      t.fx.setXYZ(k, this.dying[i] > 0 ? 1 : this.flash[i], this.frost[i], ex);
      t.mesh.count++;
    }
    for (const t of this.types) { if (!t.mesh.count) continue; t.mesh.instanceMatrix.needsUpdate = true; t.fx.needsUpdate = true; t.frm.needsUpdate = true; }
  }
}
export const enemies = new Enemies();
