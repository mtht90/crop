import * as THREE from 'three';
import { lerp } from './noise';

// 手足の角度(体を立てた状態で考える。+z が前=おなか側、+y が頭)
export interface Pose {
  shZ: number; // 肩: 横に上げる(+で外へ)
  shX: number; // 肩: 前後(+で後ろ)
  elZ: number; // ひじ: 曲げ(+で上へ)
  hipX: number; // 股: 前後(+で後ろ)
  hipZ: number; // 股: 開き
  knee: number; // ひざ(+で後ろへ曲げる)
}

export const POSES: Record<string, Pose> = {
  stand: { shZ: 0.15, shX: 0, elZ: 0.1, hipX: 0, hipZ: 0.05, knee: 0 },
  arch: { shZ: 1.45, shX: -0.1, elZ: 1.35, hipX: 0.15, hipZ: 0.32, knee: 1.25 },
  track: { shZ: 0.28, shX: 0.35, elZ: 0.05, hipX: 0.05, hipZ: 0.1, knee: 0.08 },
  brake: { shZ: 1.9, shX: -0.4, elZ: 0.5, hipX: -0.05, hipZ: 0.45, knee: 0.9 },
  canopy: { shZ: 2.55, shX: -0.2, elZ: 0.35, hipX: -0.25, hipZ: 0.12, knee: 0.35 },
  pull: { shZ: 0.9, shX: 0.6, elZ: 0.9, hipX: 0.15, hipZ: 0.3, knee: 1.1 },
  flare: { shZ: 0.45, shX: 0.1, elZ: 0.1, hipX: -0.6, hipZ: 0.08, knee: 0.3 },
  land: { shZ: 0.7, shX: -0.4, elZ: 0.6, hipX: -0.9, hipZ: 0.15, knee: 1.4 },
};

interface Limb {
  root: THREE.Group;
  mid: THREE.Group;
  side: number;
}

const SUIT = 0xff5a3c;
const SUIT2 = 0x2b3b8f;

export class Diver {
  readonly root = new THREE.Group(); // 位置と向き(yaw)
  readonly bank = new THREE.Group(); // 左右の傾き
  readonly pitchG = new THREE.Group(); // 体の前傾
  readonly canopy: THREE.Group;
  private arms: Limb[] = [];
  private legs: Limb[] = [];
  private cur: Pose = { ...POSES.stand };
  private canopyCells: THREE.Mesh[] = [];

  constructor() {
    const suit = new THREE.MeshLambertMaterial({ color: SUIT, flatShading: true });
    const suit2 = new THREE.MeshLambertMaterial({ color: SUIT2, flatShading: true });
    const skin = new THREE.MeshLambertMaterial({ color: 0xf1c7a0 });
    const helmetM = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const visorM = new THREE.MeshLambertMaterial({ color: 0x1a2230 });
    const rigM = new THREE.MeshLambertMaterial({ color: 0x2a2a2a, flatShading: true });

    this.root.add(this.bank);
    this.bank.add(this.pitchG);
    const body = new THREE.Group();
    this.pitchG.add(body);

    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.62, 0.26), suit);
    torso.position.y = 0.33;
    body.add(torso);
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.1, 0.28), suit2);
    belt.position.y = 0.06;
    body.add(belt);
    const rig = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.52, 0.18), rigM);
    rig.position.set(0, 0.36, -0.21);
    body.add(rig);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), skin);
    head.position.y = 0.82;
    body.add(head);
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.155, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), helmetM);
    helmet.position.y = 0.84;
    body.add(helmet);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.07, 0.05), visorM);
    visor.position.set(0, 0.84, 0.13);
    body.add(visor);

    const limb = (x: number, y: number, len: number, w: number, side: number, mat1: THREE.Material, mat2: THREE.Material, end?: THREE.Mesh) => {
      const r = new THREE.Group();
      r.position.set(x, y, 0);
      const up = new THREE.Mesh(new THREE.BoxGeometry(w, len, w), mat1);
      up.position.y = -len / 2;
      r.add(up);
      const mid = new THREE.Group();
      mid.position.y = -len;
      r.add(mid);
      const lo = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, len, w * 0.9), mat2);
      lo.position.y = -len / 2;
      mid.add(lo);
      if (end) {
        end.position.y = -len;
        mid.add(end);
      }
      body.add(r);
      return { root: r, mid, side };
    };
    for (const s of [1, -1]) {
      this.arms.push(limb(0.27 * s, 0.6, 0.3, 0.11, s, suit, suit, new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 6), skin)));
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 0.22), suit2);
      boot.position.z = 0.05;
      this.legs.push(limb(0.11 * s, 0.0, 0.43, 0.15, s, suit2, suit, boot));
    }
    body.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) o.castShadow = true;
    });

    this.canopy = this.buildCanopy();
    this.canopy.visible = false;
    this.bank.add(this.canopy);
    this.applyPose();
  }

  private buildCanopy(): THREE.Group {
    const g = new THREE.Group();
    const N = 9;
    const span = 8.4;
    const R = 7.5;
    const colors = [0xffd23f, 0xee4266, 0x3bceac, 0x540d6e];
    const anchors: THREE.Vector3[] = [];
    for (let i = 0; i < N; i++) {
      const x = ((i + 0.5) / N - 0.5) * span;
      const phi = x / R;
      const cell = new THREE.Mesh(
        new THREE.BoxGeometry((span / N) * 1.01, 0.5, 3.0),
        new THREE.MeshLambertMaterial({ color: colors[i % colors.length], flatShading: true }),
      );
      cell.position.set(R * Math.sin(phi), R * Math.cos(phi) - R, 0);
      cell.rotation.z = -phi;
      cell.castShadow = true;
      g.add(cell);
      this.canopyCells.push(cell);
      // 下面の前寄りに線をつなぐ
      const ax = (R - 0.25) * Math.sin(phi);
      const ay = (R - 0.25) * Math.cos(phi) - R;
      anchors.push(new THREE.Vector3(ax, ay, 0.6), new THREE.Vector3(ax, ay, -0.9));
    }
    g.position.set(0, 6.8, 0.3);
    // 線(肩から)
    const pts: number[] = [];
    for (const a of anchors) {
      const sx = a.x > 0 ? 0.22 : -0.22;
      pts.push(sx, 0.62 - 6.8, -0.1, a.x, a.y, a.z);
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0xeeeeee, transparent: true, opacity: 0.7 })));
    return g;
  }

  /** 傘の開き具合 0..1 */
  setCanopy(open: number, t: number) {
    const c = this.canopy;
    c.visible = open > 0.001;
    if (!c.visible) return;
    const e = Math.min(1, open);
    c.scale.set(lerp(0.08, 1, e * e), lerp(0.4, 1, e), lerp(0.3, 1, Math.sqrt(e)));
    c.position.y = lerp(2.5, 6.8, Math.sqrt(e));
    // 開いている最中は少し揺らす
    const wob = (1 - e) * 0.5;
    c.rotation.x = Math.sin(t * 17) * wob * 0.3;
    c.rotation.z = Math.sin(t * 13) * wob * 0.3;
  }

  /** 布のはためき */
  flutter(t: number, amount: number) {
    this.canopyCells.forEach((cell, i) => {
      cell.scale.y = 1 + Math.sin(t * 9 + i * 1.3) * amount;
    });
  }

  blendTo(target: Pose, k: number) {
    const c = this.cur;
    for (const key of Object.keys(target) as (keyof Pose)[]) c[key] = lerp(c[key], target[key], k);
    this.applyPose();
  }

  setPose(p: Pose) {
    this.cur = { ...p };
    this.applyPose();
  }

  private applyPose() {
    const p = this.cur;
    for (const a of this.arms) {
      a.root.rotation.set(p.shX, 0, p.shZ * a.side, 'XZY');
      a.mid.rotation.set(0, 0, p.elZ * a.side);
    }
    for (const l of this.legs) {
      l.root.rotation.set(p.hipX, 0, p.hipZ * l.side, 'XZY');
      l.mid.rotation.set(p.knee, 0, 0);
    }
  }
}

export function mixPose(a: Pose, b: Pose, t: number): Pose {
  const o = { ...a };
  for (const k of Object.keys(a) as (keyof Pose)[]) o[k] = lerp(a[k], b[k], t);
  return o;
}
