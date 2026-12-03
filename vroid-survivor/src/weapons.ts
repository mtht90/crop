import * as THREE from 'three';
import type { Enemies, Enemy } from './enemies';
import type { Effects } from './effects';
import { MAX_LV, weaponStats, type WeaponId } from './upgrades';
import type { Sfx } from './sfx';

export interface CombatCtx {
  px: number;
  pz: number;
  time: number;
  enemies: Enemies;
  effects: Effects;
  sfx: Sfx;
  dmgMul: number;
  cdMul: number;
}

interface Bolt {
  x: number; z: number; vx: number; vz: number;
  life: number; pierce: number; dmg: number; hit: Set<Enemy>; gold: boolean;
}

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpP = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const FWD = new THREE.Vector3(0, 0, 1);
const tmpD = new THREE.Vector3();

function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.8)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

/** 自動で撃つ武器のまとめ */
export class Arsenal {
  readonly group = new THREE.Group();
  readonly levels = new Map<WeaponId, number>();
  private timers = new Map<WeaponId, number>();
  private bolts: Bolt[] = [];
  private boltMesh: THREE.InstancedMesh;
  private orbs: THREE.Sprite[] = [];
  private orbAngle = 0;
  private glow = glowTexture();

  constructor() {
    this.boltMesh = new THREE.InstancedMesh(
      new THREE.CapsuleGeometry(0.12, 0.5, 4, 8).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ toneMapped: false }),
      300,
    );
    this.boltMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(900), 3);
    this.boltMesh.count = 0;
    this.boltMesh.frustumCulled = false;
    this.group.add(this.boltMesh);
  }

  level(id: WeaponId): number {
    return this.levels.get(id) ?? 0;
  }

  awakened(id: WeaponId): boolean {
    return this.level(id) >= MAX_LV;
  }

  setLevel(id: WeaponId, lv: number): void {
    this.levels.set(id, lv);
    if (!this.timers.has(id)) this.timers.set(id, 0.2);
  }

  reset(): void {
    this.levels.clear();
    this.timers.clear();
    this.bolts.length = 0;
    for (const o of this.orbs) o.removeFromParent();
    this.orbs.length = 0;
    this.boltMesh.count = 0;
  }

  update(dt: number, c: CombatCtx): void {
    for (const [id, lv] of this.levels) {
      if (lv <= 0) continue;
      const st = weaponStats(id, lv);
      if (id === 'orbit') {
        this.updateOrbit(dt, c, st.count, st.radius, st.dmg * c.dmgMul, st.cd);
        continue;
      }
      let t = (this.timers.get(id) ?? 0) - dt;
      if (t <= 0) {
        t = st.cd * c.cdMul;
        if (id === 'bolt') this.fireBolts(c, st.count, st.dmg * c.dmgMul, st.pierce);
        if (id === 'wave') this.fireWave(c, st.radius, st.dmg * c.dmgMul);
        if (id === 'thunder') this.fireThunder(c, st.count, st.radius, st.dmg * c.dmgMul);
      }
      this.timers.set(id, t);
    }
    this.updateBolts(dt, c);
  }

  private hit(c: CombatCtx, e: Enemy, dmg: number, fx: number, fz: number, knock = 4, color = '#fff'): void {
    const v = Math.round(dmg * (0.9 + Math.random() * 0.2));
    c.enemies.damage(e, v, fx, fz, knock);
    c.effects.text(e.x, 1.4 * e.kind.scale, e.z, String(v), color, e.kind.boss ? 22 : 17);
  }

  private fireBolts(c: CombatCtx, count: number, dmg: number, pierce: number): void {
    const skip = new Set<Enemy>();
    const gold = this.awakened('bolt');
    for (let i = 0; i < count; i++) {
      const target = c.enemies.nearest(c.px, c.pz, 16, skip) ?? c.enemies.nearest(c.px, c.pz, 16);
      let ang: number;
      if (target) {
        skip.add(target);
        ang = Math.atan2(target.z - c.pz, target.x - c.px);
      } else {
        ang = Math.random() * Math.PI * 2;
      }
      ang += (i - (count - 1) / 2) * 0.08;
      const sp = 15;
      this.bolts.push({
        x: c.px, z: c.pz, vx: Math.cos(ang) * sp, vz: Math.sin(ang) * sp,
        life: 1.3, pierce, dmg, hit: new Set(), gold,
      });
    }
    c.sfx.play('shoot');
  }

  private updateBolts(dt: number, c: CombatCtx): void {
    let w = 0;
    const blue = new THREE.Color(0x9fe6ff);
    const gold = new THREE.Color(0xffe27a);
    for (const b of this.bolts) {
      b.life -= dt;
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      if (b.life > 0 && b.pierce > 0) {
        c.enemies.forEachNear(b.x, b.z, 0.3, (e) => {
          if (b.pierce <= 0 || b.hit.has(e)) return;
          b.hit.add(e);
          b.pierce--;
          this.hit(c, e, b.dmg, b.x - b.vx, b.z - b.vz, 3, b.gold ? '#ffe27a' : '#cdf3ff');
          c.effects.burst(e.x, 0.8, e.z, b.gold ? 0xffe27a : 0x9fe6ff, 4, 3, 0.12);
        });
      }
      if (b.life > 0 && b.pierce > 0) this.bolts[w++] = b;
    }
    this.bolts.length = w;
    const n = Math.min(w, 300);
    for (let i = 0; i < n; i++) {
      const b = this.bolts[i];
      tmpD.set(b.vx, 0, b.vz).normalize();
      tmpQ.setFromUnitVectors(FWD, tmpD);
      tmpP.set(b.x, 0.9, b.z);
      tmpS.setScalar(b.gold ? 1.3 : 1);
      tmpM.compose(tmpP, tmpQ, tmpS);
      this.boltMesh.setMatrixAt(i, tmpM);
      this.boltMesh.setColorAt(i, b.gold ? gold : blue);
    }
    this.boltMesh.count = n;
    this.boltMesh.instanceMatrix.needsUpdate = true;
    if (this.boltMesh.instanceColor) this.boltMesh.instanceColor.needsUpdate = true;
  }

  private updateOrbit(dt: number, c: CombatCtx, count: number, radius: number, dmg: number, hitCd: number): void {
    const aw = this.awakened('orbit');
    while (this.orbs.length < count) {
      const s = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: this.glow, color: 0xffb3e6, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
      );
      this.group.add(s);
      this.orbs.push(s);
    }
    this.orbAngle += dt * 3.3;
    const size = aw ? 1.25 : 0.85;
    for (let i = 0; i < this.orbs.length; i++) {
      const o = this.orbs[i];
      const a = this.orbAngle + (i / this.orbs.length) * Math.PI * 2;
      o.position.set(c.px + Math.cos(a) * radius, 0.9 + Math.sin(c.time * 3 + i) * 0.12, c.pz + Math.sin(a) * radius);
      o.scale.setScalar(size * (1 + Math.sin(c.time * 10 + i) * 0.08));
      (o.material as THREE.SpriteMaterial).color.set(aw ? 0xff7ad9 : 0xffb3e6);
      c.enemies.forEachNear(o.position.x, o.position.z, aw ? 0.55 : 0.4, (e) => {
        if (e.orbitCd > 0) return;
        e.orbitCd = hitCd;
        this.hit(c, e, dmg, c.px, c.pz, 6, '#ffd1f0');
      });
    }
  }

  private fireWave(c: CombatCtx, radius: number, dmg: number): void {
    const aw = this.awakened('wave');
    c.effects.ring(c.px, c.pz, radius, aw ? 0x6dffa8 : 0xb8ffc6, 0.45);
    if (aw) c.effects.ring(c.px, c.pz, radius * 0.6, 0xffffff, 0.35);
    c.enemies.forEachNear(c.px, c.pz, radius, (e) => this.hit(c, e, dmg, c.px, c.pz, 9, '#c8ffd2'));
    c.sfx.play('wave');
  }

  private fireThunder(c: CombatCtx, count: number, radius: number, dmg: number): void {
    const candidates: Enemy[] = [];
    c.enemies.forEachNear(c.px, c.pz, 13, (e) => candidates.push(e));
    if (!candidates.length) return;
    const aw = this.awakened('thunder');
    for (let i = 0; i < count && candidates.length; i++) {
      const idx = Math.floor(Math.random() * candidates.length);
      const t = candidates.splice(idx, 1)[0];
      c.effects.beam(t.x, t.z, aw ? 0xfff2a8 : 0xffe066);
      c.effects.burst(t.x, 0.3, t.z, 0xffe066, 8, 5, 0.15);
      c.enemies.forEachNear(t.x, t.z, radius, (e) => this.hit(c, e, dmg, t.x, t.z, 5, '#fff3a0'));
    }
    c.sfx.play('thunder');
  }
}
