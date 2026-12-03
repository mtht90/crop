import * as THREE from 'three';
import { toonMaterial, outlineMaterial } from './toon';

export type PickupKind = 'gem' | 'heart';

interface Pickup {
  kind: PickupKind;
  x: number;
  z: number;
  value: number;
  pulled: boolean;
  speed: number;
  t: number;
}

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpP = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const tmpE = new THREE.Euler();
const tmpC = new THREE.Color();

function gemColor(v: number): number {
  if (v >= 50) return 0xffd34d;
  if (v >= 10) return 0xff6b8b;
  if (v >= 3) return 0x6be08b;
  return 0x6bc4ff;
}

/** 経験値の結晶と回復アイテム */
export class Pickups {
  readonly group = new THREE.Group();
  private items: Pickup[] = [];
  private gemMesh: THREE.InstancedMesh;
  private heartMesh: THREE.InstancedMesh;
  private readonly cap = 900;

  constructor() {
    const gemGeo = new THREE.OctahedronGeometry(0.2, 0).scale(1, 1.5, 1);
    this.gemMesh = new THREE.InstancedMesh(gemGeo, toonMaterial({ emissive: 0x223355 }), this.cap);
    this.gemMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 3), 3);
    const heart = new THREE.Shape();
    heart.moveTo(0, -0.25);
    heart.bezierCurveTo(-0.35, 0, -0.3, 0.3, 0, 0.15);
    heart.bezierCurveTo(0.3, 0.3, 0.35, 0, 0, -0.25);
    const heartGeo = new THREE.ExtrudeGeometry(heart, { depth: 0.12, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 2 });
    heartGeo.center();
    this.heartMesh = new THREE.InstancedMesh(heartGeo, toonMaterial({ color: 0xff5d7a, emissive: 0x551122 }), 40);
    const heartOutline = new THREE.InstancedMesh(heartGeo, outlineMaterial(0x2a2238, 0.025), 40);
    this.heartMesh.userData.outline = heartOutline;
    for (const m of [this.gemMesh, this.heartMesh, heartOutline]) {
      m.count = 0;
      m.frustumCulled = false;
      this.group.add(m);
    }
  }

  drop(kind: PickupKind, x: number, z: number, value: number): void {
    if (kind === 'gem') {
      const gems = this.items.filter((p) => p.kind === 'gem');
      if (gems.length >= this.cap - 1) {
        // 上限を超えたら、近くの結晶にまとめる
        const g = gems[Math.floor(Math.random() * gems.length)];
        g.value += value;
        return;
      }
    } else if (this.items.filter((p) => p.kind === 'heart').length >= 40) return;
    this.items.push({ kind, x, z, value, pulled: false, speed: 0, t: Math.random() * 6 });
  }

  /** 画面にある結晶をすべて引き寄せる */
  pullAll(): void {
    for (const p of this.items) if (p.kind === 'gem') p.pulled = true;
  }

  update(dt: number, px: number, pz: number, range: number, collect: (k: PickupKind, v: number) => void): void {
    let w = 0;
    for (const p of this.items) {
      p.t += dt;
      const dx = px - p.x;
      const dz = pz - p.z;
      const d = Math.hypot(dx, dz);
      if (!p.pulled && d < range) p.pulled = true;
      if (p.pulled) {
        p.speed = Math.min(26, p.speed + dt * 40);
        const step = Math.min(d, p.speed * dt);
        p.x += (dx / (d || 1)) * step;
        p.z += (dz / (d || 1)) * step;
      }
      if (d < 0.6) {
        collect(p.kind, p.value);
        continue;
      }
      this.items[w++] = p;
    }
    this.items.length = w;

    let gi = 0;
    let hi = 0;
    const outline = this.heartMesh.userData.outline as THREE.InstancedMesh;
    for (const p of this.items) {
      const bob = 0.45 + Math.sin(p.t * 3) * 0.1;
      if (p.kind === 'gem') {
        const s = p.value >= 50 ? 2.2 : p.value >= 10 ? 1.5 : p.value >= 3 ? 1.2 : 1;
        tmpE.set(0, p.t * 2, 0);
        tmpQ.setFromEuler(tmpE);
        tmpP.set(p.x, bob, p.z);
        tmpS.setScalar(s);
        tmpM.compose(tmpP, tmpQ, tmpS);
        this.gemMesh.setMatrixAt(gi, tmpM);
        this.gemMesh.setColorAt(gi, tmpC.set(gemColor(p.value)));
        gi++;
      } else {
        tmpE.set(0, p.t * 2.5, 0);
        tmpQ.setFromEuler(tmpE);
        tmpP.set(p.x, bob + 0.1, p.z);
        tmpS.setScalar(1.4);
        tmpM.compose(tmpP, tmpQ, tmpS);
        this.heartMesh.setMatrixAt(hi, tmpM);
        outline.setMatrixAt(hi, tmpM);
        hi++;
      }
    }
    this.gemMesh.count = gi;
    this.heartMesh.count = outline.count = hi;
    this.gemMesh.instanceMatrix.needsUpdate = true;
    if (this.gemMesh.instanceColor) this.gemMesh.instanceColor.needsUpdate = true;
    this.heartMesh.instanceMatrix.needsUpdate = true;
    outline.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    this.items.length = 0;
    this.update(0, 0, 0, 0, () => {});
  }
}
