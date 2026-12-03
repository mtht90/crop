import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { outlineMaterial, painted, toonMaterial, blobShadowTexture } from './toon';

/**
 * 敵は数百体を同時に出すので、種類ごとに InstancedMesh でまとめて描く。
 * いまの見た目は仮のもの。Dungeon Mason などの素材に差し替えるときは
 * build() の中身(ジオメトリ)と anim() の動きを置き換える。
 */
export type KindId = 'slime' | 'bat' | 'mushroom' | 'golem' | 'kingSlime' | 'golemLord';

export interface EnemyKind {
  id: KindId;
  name: string;
  hp: number;
  speed: number;
  dmg: number; // 接触ダメージ(1秒あたり)
  radius: number;
  xp: number;
  scale: number;
  boss?: boolean;
  capacity: number;
  tint?: [number, number, number];
  build: () => THREE.BufferGeometry;
  anim: 'hop' | 'fly' | 'waddle' | 'stomp';
}

const g = {
  sphere: (r: number, w = 16, h = 12) => new THREE.SphereGeometry(r, w, h),
  box: (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z),
};
const at = (geo: THREE.BufferGeometry, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) => {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz),
  );
  geo.applyMatrix4(m);
  return geo;
};
const merge = (parts: THREE.BufferGeometry[]) => {
  return mergeGeometries(parts)!;
};

function slimeGeo(crown = false) {
  const parts = [
    painted(at(g.sphere(0.5, 20, 14), 0, 0.36, 0, 1, 0.75, 1), 0x7fd46e),
    painted(at(g.sphere(0.07), -0.16, 0.45, 0.42, 1, 1.4, 0.6), 0x2a2238),
    painted(at(g.sphere(0.07), 0.16, 0.45, 0.42, 1, 1.4, 0.6), 0x2a2238),
    painted(at(g.sphere(0.1), -0.2, 0.62, 0.25), 0xeaffe0),
  ];
  if (crown) {
    parts.push(painted(at(new THREE.CylinderGeometry(0.22, 0.25, 0.12, 10), 0, 0.78, 0), 0xffd34d));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      parts.push(painted(at(new THREE.ConeGeometry(0.06, 0.16, 6), Math.sin(a) * 0.2, 0.9, Math.cos(a) * 0.2), 0xffd34d));
    }
  }
  return merge(parts);
}

function batGeo() {
  return merge([
    painted(at(g.sphere(0.3), 0, 0, 0), 0x8a5cc4),
    painted(at(g.box(0.55, 0.04, 0.3), -0.42, 0.05, -0.02, 1, 1, 1, 0, 0, 0.35), 0x5d3a94),
    painted(at(g.box(0.55, 0.04, 0.3), 0.42, 0.05, -0.02, 1, 1, 1, 0, 0, -0.35), 0x5d3a94),
    painted(at(new THREE.ConeGeometry(0.08, 0.18, 6), -0.15, 0.3, 0), 0x8a5cc4),
    painted(at(new THREE.ConeGeometry(0.08, 0.18, 6), 0.15, 0.3, 0), 0x8a5cc4),
    painted(at(g.sphere(0.06), -0.1, 0.05, 0.26), 0xffe066),
    painted(at(g.sphere(0.06), 0.1, 0.05, 0.26), 0xffe066),
  ]);
}

function mushroomGeo() {
  const parts = [
    painted(at(new THREE.CylinderGeometry(0.2, 0.25, 0.45, 12), 0, 0.22, 0), 0xf4e6c8),
    painted(at(g.sphere(0.42, 18, 10), 0, 0.5, 0, 1, 0.65, 1), 0xe0533f),
    painted(at(g.sphere(0.045), -0.08, 0.3, 0.2), 0x2a2238),
    painted(at(g.sphere(0.045), 0.08, 0.3, 0.2), 0x2a2238),
  ];
  for (const [x, z] of [[0.2, 0.2], [-0.25, 0.05], [0.05, -0.28], [0, 0.32]]) {
    parts.push(painted(at(g.sphere(0.07), x, 0.66, z, 1, 0.5, 1), 0xffffff));
  }
  return merge(parts);
}

function golemGeo() {
  return merge([
    painted(at(g.box(0.8, 0.75, 0.6), 0, 0.75, 0, 1, 1, 1, 0.1, 0, 0), 0x9b8f84),
    painted(at(g.box(0.5, 0.42, 0.45), 0, 1.3, 0.05), 0x8a7e73),
    painted(at(g.box(0.28, 0.75, 0.3), -0.58, 0.6, 0.05, 1, 1, 1, 0, 0, 0.15), 0x7d7268),
    painted(at(g.box(0.28, 0.75, 0.3), 0.58, 0.6, 0.05, 1, 1, 1, 0, 0, -0.15), 0x7d7268),
    painted(at(g.box(0.3, 0.4, 0.32), -0.2, 0.2, 0), 0x6f655c),
    painted(at(g.box(0.3, 0.4, 0.32), 0.2, 0.2, 0), 0x6f655c),
    painted(at(g.box(0.1, 0.06, 0.05), -0.1, 1.34, 0.28), 0xffa63d),
    painted(at(g.box(0.1, 0.06, 0.05), 0.1, 1.34, 0.28), 0xffa63d),
    painted(at(g.box(0.2, 0.2, 0.1), 0.15, 0.85, 0.3), 0x7fc6d9),
  ]);
}

export const KINDS: Record<KindId, EnemyKind> = {
  slime: { id: 'slime', name: 'スライム', hp: 14, speed: 1.9, dmg: 8, radius: 0.45, xp: 1, scale: 1, capacity: 500, build: () => slimeGeo(), anim: 'hop' },
  bat: { id: 'bat', name: 'コウモリ', hp: 9, speed: 3.6, dmg: 6, radius: 0.4, xp: 1, scale: 1, capacity: 400, build: batGeo, anim: 'fly' },
  mushroom: { id: 'mushroom', name: 'キノコ', hp: 32, speed: 1.6, dmg: 12, radius: 0.45, xp: 2, scale: 1.1, capacity: 300, build: mushroomGeo, anim: 'waddle' },
  golem: { id: 'golem', name: 'ゴーレム', hp: 120, speed: 1.25, dmg: 20, radius: 0.7, xp: 5, scale: 1.15, capacity: 150, build: golemGeo, anim: 'stomp' },
  kingSlime: { id: 'kingSlime', name: 'キングスライム', hp: 1800, speed: 1.7, dmg: 30, radius: 1.5, xp: 60, scale: 3.4, boss: true, capacity: 4, build: () => slimeGeo(true), anim: 'hop' },
  golemLord: { id: 'golemLord', name: 'ゴーレムロード', hp: 7000, speed: 1.4, dmg: 45, radius: 2, xp: 200, scale: 3.6, boss: true, capacity: 2, tint: [1.35, 0.75, 0.7], build: golemGeo, anim: 'stomp' },
};

export interface Enemy {
  kind: EnemyKind;
  alive: boolean;
  x: number;
  z: number;
  kx: number; // ノックバック速度
  kz: number;
  hp: number;
  maxHp: number;
  flash: number;
  t: number;
  orbitCd: number;
  yaw: number;
  slot: number;
}

interface Pool {
  kind: EnemyKind;
  mesh: THREE.InstancedMesh;
  outline: THREE.InstancedMesh;
  list: Enemy[];
}

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpP = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const tmpE = new THREE.Euler();
const tmpC = new THREE.Color();
const CELL = 2;

export class Enemies {
  readonly group = new THREE.Group();
  readonly all: Enemy[] = [];
  private pools = new Map<KindId, Pool>();
  private shadows: THREE.InstancedMesh;
  private grid = new Map<number, Enemy[]>();
  onKill: (e: Enemy) => void = () => {};

  constructor() {
    const outlineMat = outlineMaterial(0x2a2238, 0.035);
    let total = 0;
    for (const kind of Object.values(KINDS)) {
      const geo = kind.build();
      const mesh = new THREE.InstancedMesh(geo, toonMaterial({ vertexColors: true }), kind.capacity);
      const outline = new THREE.InstancedMesh(geo, outlineMat, kind.capacity);
      for (const m of [mesh, outline]) {
        m.count = 0;
        m.frustumCulled = false;
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      }
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(kind.capacity * 3).fill(1), 3);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      this.group.add(outline, mesh);
      this.pools.set(kind.id, { kind, mesh, outline, list: [] });
      total += kind.capacity;
    }
    this.shadows = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: blobShadowTexture(), transparent: true, depthWrite: false }),
      total,
    );
    this.shadows.count = 0;
    this.shadows.frustumCulled = false;
    this.shadows.renderOrder = -1;
    this.group.add(this.shadows);
  }

  get count(): number {
    return this.all.length;
  }

  canSpawn(id: KindId): boolean {
    const p = this.pools.get(id)!;
    return p.list.length < p.kind.capacity;
  }

  spawn(id: KindId, x: number, z: number, hpScale = 1): Enemy | null {
    const p = this.pools.get(id)!;
    if (p.list.length >= p.kind.capacity) return null;
    const hp = p.kind.hp * hpScale;
    const e: Enemy = {
      kind: p.kind, alive: true, x, z, kx: 0, kz: 0, hp, maxHp: hp,
      flash: 0, t: Math.random() * 10, orbitCd: 0, yaw: 0, slot: 0,
    };
    p.list.push(e);
    this.all.push(e);
    return e;
  }

  damage(e: Enemy, amount: number, fromX: number, fromZ: number, knock = 4): boolean {
    if (!e.alive) return false;
    e.hp -= amount;
    e.flash = 0.12;
    if (!e.kind.boss) {
      const dx = e.x - fromX;
      const dz = e.z - fromZ;
      const d = Math.hypot(dx, dz) || 1;
      e.kx += (dx / d) * knock;
      e.kz += (dz / d) * knock;
    }
    if (e.hp <= 0) {
      e.alive = false;
      this.onKill(e);
      return true;
    }
    return false;
  }

  private key(cx: number, cz: number): number {
    return (cx + 32768) * 65536 + (cz + 32768);
  }

  /** 半径 r の中にいる敵を順に渡す */
  forEachNear(x: number, z: number, r: number, cb: (e: Enemy, d2: number) => void): void {
    const c0x = Math.floor((x - r) / CELL);
    const c1x = Math.floor((x + r) / CELL);
    const c0z = Math.floor((z - r) / CELL);
    const c1z = Math.floor((z + r) / CELL);
    for (let cx = c0x; cx <= c1x; cx++) {
      for (let cz = c0z; cz <= c1z; cz++) {
        const cell = this.grid.get(this.key(cx, cz));
        if (!cell) continue;
        for (const e of cell) {
          if (!e.alive) continue;
          const dx = e.x - x;
          const dz = e.z - z;
          const rr = r + e.kind.radius;
          const d2 = dx * dx + dz * dz;
          if (d2 <= rr * rr) cb(e, d2);
        }
      }
    }
  }

  nearest(x: number, z: number, maxR: number, skip?: Set<Enemy>): Enemy | null {
    let best: Enemy | null = null;
    let bd = maxR * maxR;
    for (const e of this.all) {
      if (!e.alive || skip?.has(e)) continue;
      const d = (e.x - x) ** 2 + (e.z - z) ** 2;
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  update(dt: number, px: number, pz: number, respawn: (e: Enemy) => void): void {
    // 死んだ敵を取り除く
    for (const p of this.pools.values()) p.list = p.list.filter((e) => e.alive);
    let w = 0;
    for (const e of this.all) if (e.alive) this.all[w++] = e;
    this.all.length = w;

    // 空間グリッドを作り直す
    this.grid.clear();
    for (const e of this.all) {
      const k = this.key(Math.floor(e.x / CELL), Math.floor(e.z / CELL));
      let cell = this.grid.get(k);
      if (!cell) this.grid.set(k, (cell = []));
      cell.push(e);
    }

    for (const e of this.all) {
      const dx = px - e.x;
      const dz = pz - e.z;
      const d = Math.hypot(dx, dz) || 1;
      if (d > 30 && !e.kind.boss) {
        respawn(e);
        continue;
      }
      let vx = (dx / d) * e.kind.speed;
      let vz = (dz / d) * e.kind.speed;
      // 押し合い
      const r = e.kind.radius;
      this.forEachNear(e.x, e.z, r, (o, d2) => {
        if (o === e || d2 < 1e-6) return;
        const od = Math.sqrt(d2);
        const overlap = r + o.kind.radius - od;
        if (overlap <= 0) return;
        const push = (overlap / od) * 6 * (o.kind.boss && !e.kind.boss ? 3 : 1);
        vx += (e.x - o.x) * push;
        vz += (e.z - o.z) * push;
      });
      e.x += (vx + e.kx) * dt;
      e.z += (vz + e.kz) * dt;
      const damp = Math.exp(-dt * 8);
      e.kx *= damp;
      e.kz *= damp;
      e.t += dt;
      e.flash = Math.max(0, e.flash - dt);
      e.orbitCd = Math.max(0, e.orbitCd - dt);
      e.yaw = Math.atan2(dx, dz);
    }

    this.writeInstances();
  }

  private writeInstances(): void {
    let si = 0;
    for (const p of this.pools.values()) {
      const k = p.kind;
      let i = 0;
      for (const e of p.list) {
        if (!e.alive) continue;
        let y = 0;
        let sx = 1, sy = 1, sz = 1;
        let rx = 0, rz = 0;
        const t = e.t;
        switch (k.anim) {
          case 'hop': {
            const h = Math.sin(t * 7);
            y = Math.max(0, h) * 0.35;
            sy = 1 + h * 0.13;
            sx = sz = 1 - h * 0.07;
            break;
          }
          case 'fly':
            y = 1.0 + Math.sin(t * 5) * 0.15;
            rz = Math.sin(t * 18) * 0.25;
            break;
          case 'waddle':
            rz = Math.sin(t * 8) * 0.18;
            y = Math.abs(Math.sin(t * 8)) * 0.08;
            break;
          case 'stomp':
            rz = Math.sin(t * 4) * 0.1;
            rx = 0.08;
            y = Math.abs(Math.sin(t * 4)) * 0.06;
            break;
        }
        const s = k.scale;
        tmpE.set(rx, e.yaw, rz);
        tmpQ.setFromEuler(tmpE);
        tmpP.set(e.x, y * s, e.z);
        tmpS.set(sx * s, sy * s, sz * s);
        tmpM.compose(tmpP, tmpQ, tmpS);
        p.mesh.setMatrixAt(i, tmpM);
        p.outline.setMatrixAt(i, tmpM);
        const f = e.flash > 0 ? 2.6 : 1;
        if (k.tint) tmpC.setRGB(k.tint[0] * f, k.tint[1] * f, k.tint[2] * f);
        else tmpC.setRGB(f, f, f);
        p.mesh.setColorAt(i, tmpC);
        i++;

        const shadowSize = k.radius * 2.4;
        tmpQ.identity();
        tmpP.set(e.x, 0.02, e.z);
        tmpS.set(shadowSize, 1, shadowSize);
        tmpM.compose(tmpP, tmpQ, tmpS);
        this.shadows.setMatrixAt(si++, tmpM);
      }
      p.mesh.count = p.outline.count = i;
      p.mesh.instanceMatrix.needsUpdate = true;
      p.outline.instanceMatrix.needsUpdate = true;
      if (p.mesh.instanceColor) p.mesh.instanceColor.needsUpdate = true;
    }
    this.shadows.count = si;
    this.shadows.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    for (const e of this.all) e.alive = false;
    this.all.length = 0;
    for (const p of this.pools.values()) p.list = [];
    this.writeInstances();
  }
}
