// キャラクターの見た目(VRM または仮キャラ)と、ボーン回転による手続き的アニメーション
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm';

export const BONES = [
  'hips', 'spine', 'chest', 'neck', 'head',
  'leftUpperArm', 'leftLowerArm', 'leftHand', 'rightUpperArm', 'rightLowerArm', 'rightHand',
  'leftUpperLeg', 'leftLowerLeg', 'leftFoot', 'rightUpperLeg', 'rightLowerLeg', 'rightFoot',
] as const;
export type BoneName = (typeof BONES)[number];
type E = [number, number, number];

// 左側だけ書けば右側は鏡写しにする([x, -y, -z])
interface PoseDef {
  drop?: number; // 腰を落とす量(m)
  spine?: E; chest?: E; neck?: E; head?: E;
  uArm?: E; lArm?: E; hand?: E; uLeg?: E; lLeg?: E; foot?: E;
  R?: { uArm?: E; lArm?: E; hand?: E; uLeg?: E; lLeg?: E; foot?: E };
}
export interface Pose { drop: number; rot: Partial<Record<BoneName, E>> }

function build(d: PoseDef): Pose {
  const rot: Partial<Record<BoneName, E>> = {};
  const m = (e: E): E => [e[0], -e[1], -e[2]];
  if (d.spine) rot.spine = d.spine;
  if (d.chest) rot.chest = d.chest;
  if (d.neck) rot.neck = d.neck;
  if (d.head) rot.head = d.head;
  const pairs: [keyof NonNullable<PoseDef['R']>, string][] = [
    ['uArm', 'UpperArm'], ['lArm', 'LowerArm'], ['hand', 'Hand'], ['uLeg', 'UpperLeg'], ['lLeg', 'LowerLeg'], ['foot', 'Foot'],
  ];
  for (const [k, n] of pairs) {
    const l = d[k];
    if (l) rot[('left' + n) as BoneName] = l;
    const r = d.R?.[k] ?? (l ? m(l) : undefined);
    if (r) rot[('right' + n) as BoneName] = r;
  }
  return { drop: d.drop ?? 0, rot };
}

// 腕: z が上下(左は+で上げる)、y が前後(左は-で前へ)。脚: x が前後(-で前へ)。背骨: x+で前かがみ
export const POSES = {
  idle: build({ spine: [0.05, 0, 0], uArm: [0, -0.1, -1.2], lArm: [0, -0.3, 0], uLeg: [0, 0, 0.03] }),
  ready: build({
    drop: 0.12, spine: [0.35, 0, 0], neck: [-0.2, 0, 0], head: [-0.15, 0, 0],
    uArm: [0, -1.0, -0.95], lArm: [0, -1.2, 0], uLeg: [-0.55, 0, 0.08], lLeg: [0.95, 0, 0], foot: [-0.35, 0, 0],
  }),
  bump: build({
    drop: 0.16, spine: [0.35, 0, 0], neck: [-0.3, 0, 0], head: [-0.2, 0, 0],
    uArm: [0, -1.45, -0.45], lArm: [0, -0.05, 0], hand: [0, -0.2, 0],
    uLeg: [-0.7, 0, 0.1], lLeg: [1.1, 0, 0], foot: [-0.4, 0, 0],
  }),
  set: build({
    drop: 0.05, spine: [-0.05, 0, 0], neck: [-0.35, 0, 0], head: [-0.25, 0, 0],
    uArm: [0, -0.9, 1.05], lArm: [0, -1.5, 0], hand: [0, 0, 0.6],
    uLeg: [-0.3, 0, 0.05], lLeg: [0.5, 0, 0], foot: [-0.2, 0, 0],
  }),
  spikeWind: build({
    spine: [-0.3, 0, 0], neck: [-0.3, 0, 0], head: [-0.2, 0, 0],
    uArm: [0, -0.6, 1.2], lArm: [0, -0.4, 0],
    uLeg: [-0.6, 0, 0], lLeg: [1.2, 0, 0], foot: [0.3, 0, 0],
    R: { uArm: [0, 0.9, -1.35], lArm: [0, 1.6, 0], uLeg: [-0.2, 0, 0], lLeg: [1.4, 0, 0] },
  }),
  spikeHit: build({
    spine: [0.45, 0, 0], neck: [-0.1, 0, 0],
    uArm: [0, -0.9, -0.6], lArm: [0, -0.6, 0],
    uLeg: [-0.7, 0, 0], lLeg: [0.9, 0, 0], foot: [0.2, 0, 0],
    R: { uArm: [0, 1.35, -0.2], lArm: [0, 0.2, 0], uLeg: [-0.3, 0, 0], lLeg: [1.2, 0, 0] },
  }),
  block: build({
    spine: [0.05, 0, 0], neck: [-0.15, 0, 0],
    uArm: [0, -0.25, 1.45], lArm: [0, -0.1, 0], hand: [0, 0, 0.3],
    uLeg: [-0.15, 0, 0.06], lLeg: [0.35, 0, 0], foot: [0.2, 0, 0],
  }),
  jump: build({
    spine: [0.1, 0, 0], uArm: [0, -0.4, 0.4], lArm: [0, -0.6, 0],
    uLeg: [-0.5, 0, 0.05], lLeg: [1.0, 0, 0], foot: [0.3, 0, 0],
  }),
  serveToss: build({
    spine: [-0.05, 0, 0], neck: [-0.3, 0, 0],
    uArm: [0, -0.5, 1.25], lArm: [0, -0.1, 0],
    uLeg: [-0.25, 0, 0], lLeg: [0.3, 0, 0],
    R: { uArm: [0, 0.8, -1.3], lArm: [0, 1.5, 0], uLeg: [0.2, 0, 0], lLeg: [0.2, 0, 0] },
  }),
  dive: build({
    drop: 0.55, spine: [0.9, 0, 0], neck: [-0.7, 0, 0],
    uArm: [0, -1.4, -0.3], lArm: [0, 0, 0],
    uLeg: [-0.2, 0, 0.1], lLeg: [1.6, 0, 0], foot: [-0.4, 0, 0],
    R: { uLeg: [0.6, 0, -0.05], lLeg: [0.6, 0, 0] },
  }),
  cheer: build({
    spine: [-0.1, 0, 0], neck: [-0.2, 0, 0],
    uArm: [0, -0.2, 1.1], lArm: [0, -0.4, 0.2], hand: [0, 0, 0.3],
    uLeg: [0, 0, 0.08], lLeg: [0.1, 0, 0],
  }),
  sad: build({
    drop: 0.04, spine: [0.3, 0, 0], neck: [0.35, 0, 0], head: [0.25, 0, 0],
    uArm: [0, 0.05, -1.35], lArm: [0, -0.1, 0], uLeg: [-0.05, 0, 0.03], lLeg: [0.1, 0, 0],
  }),
} satisfies Record<string, Pose>;
export type PoseName = keyof typeof POSES;

export interface Rig {
  root: THREE.Group; // 位置と向きを外から動かす
  body: THREE.Group; // 腰の上下(しゃがみ)用
  bones: Partial<Record<BoneName, THREE.Object3D>>;
  vrm?: VRM;
  vrm0?: boolean; // VRM 0.x はボーンの向きが逆(x と z の回転を反転する)
  label: string;
}

const tmpE = new THREE.Euler();
const tmpQ = new THREE.Quaternion();

// 毎フレーム、目標ポーズ(+走りの揺れ)へなめらかに近づける
export class Animator {
  pose: PoseName = 'idle';
  speed = 14;
  run = 0; // 0..1 走りの強さ
  phase = 0;
  bounce = 0; // 応援のぴょんぴょん
  private drop = 0;
  constructor(public rig: Rig) {}

  update(dt: number) {
    const p: Pose = POSES[this.pose];
    const k = 1 - Math.exp(-this.speed * dt);
    this.phase += dt * (6 + this.run * 7);
    const s = Math.sin(this.phase);
    const runAmt = this.run;
    for (const name of BONES) {
      const bone = this.rig.bones[name];
      if (!bone || name === 'hips') continue;
      const e = p.rot[name];
      let x = e?.[0] ?? 0, y = e?.[1] ?? 0, z = e?.[2] ?? 0;
      if (runAmt > 0.01) {
        if (name === 'leftUpperLeg') x += -0.8 * s * runAmt;
        if (name === 'rightUpperLeg') x += 0.8 * s * runAmt;
        if (name === 'leftLowerLeg') x += Math.max(0, s) * 1.1 * runAmt;
        if (name === 'rightLowerLeg') x += Math.max(0, -s) * 1.1 * runAmt;
        if (name === 'leftUpperArm') y += 0.6 * s * runAmt;
        if (name === 'rightUpperArm') y += 0.6 * s * runAmt;
        if (name === 'spine') x += 0.15 * runAmt;
      }
      tmpE.set(x, y, z, 'XYZ');
      tmpQ.setFromEuler(tmpE);
      if (this.rig.vrm0) { tmpQ.x = -tmpQ.x; tmpQ.z = -tmpQ.z; }
      bone.quaternion.slerp(tmpQ, k);
    }
    const bob = runAmt > 0.01 ? Math.abs(Math.cos(this.phase)) * 0.05 * runAmt : 0;
    const cheerBob = this.bounce > 0 ? Math.abs(Math.sin(this.phase * 0.9)) * 0.18 * this.bounce : 0;
    this.drop += (p.drop + runAmt * 0.06 - this.drop) * k;
    this.rig.body.position.y = -this.drop + bob + cheerBob;
  }
}

// ---------- VRM ----------
const loader = new GLTFLoader();
loader.register((parser) => new VRMLoaderPlugin(parser));

export async function loadVrmRig(buf: ArrayBuffer, label: string): Promise<Rig> {
  const gltf = await loader.parseAsync(buf.slice(0), '');
  const vrm = gltf.userData.vrm as VRM | undefined;
  if (!vrm) throw new Error('VRMとして読み込めませんでした');
  VRMUtils.removeUnnecessaryVertices(vrm.scene);
  VRMUtils.combineSkeletons(vrm.scene);
  VRMUtils.rotateVRM0(vrm);
  vrm.scene.traverse((o) => {
    o.frustumCulled = false;
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  const bones: Rig['bones'] = {};
  for (const b of BONES) {
    const n = vrm.humanoid.getNormalizedBoneNode(b);
    if (n) bones[b] = n;
  }
  // chest が無いモデルもある
  // 身長をそろえる(約1.65m)
  vrm.scene.updateMatrixWorld(true);
  const head = vrm.humanoid.getNormalizedBoneNode('head');
  const hy = head ? head.getWorldPosition(new THREE.Vector3()).y + 0.12 : 1.6;
  const scale = THREE.MathUtils.clamp(1.65 / hy, 0.6, 1.6);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.add(vrm.scene);
  vrm.scene.scale.setScalar(scale);
  root.add(body);
  return { root, body, bones, vrm, vrm0: vrm.meta.metaVersion === '0', label };
}

// ---------- VRMが無いときの仮キャラ(同じボーン名・Tポーズ基準) ----------
export function mannequinRig(color: number, label: string): Rig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const skin = new THREE.MeshStandardMaterial({ color: 0xf1c7a5, roughness: 0.7 });
  const shirt = new THREE.MeshStandardMaterial({ color, roughness: 0.6 });
  const pants = new THREE.MeshStandardMaterial({ color: 0x23263a, roughness: 0.7 });
  const shoe = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 });
  const bones: Rig['bones'] = {};
  const node = (name: BoneName, parent: THREE.Object3D, x: number, y: number, z: number) => {
    const o = new THREE.Object3D();
    o.name = name;
    o.position.set(x, y, z);
    parent.add(o);
    bones[name] = o;
    return o;
  };
  // 骨の向き(子への方向)に沿ってカプセルを置く
  const limb = (o: THREE.Object3D, dir: THREE.Vector3, len: number, r: number, mat: THREE.Material) => {
    const g = new THREE.CapsuleGeometry(r, Math.max(0.01, len - r * 2), 4, 10);
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true;
    m.position.copy(dir).multiplyScalar(len / 2);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    o.add(m);
  };
  const up = new THREE.Vector3(0, 1, 0), down = new THREE.Vector3(0, -1, 0);
  const hips = node('hips', body, 0, 0.92, 0);
  limb(hips, up, 0.16, 0.13, pants);
  const spine = node('spine', hips, 0, 0.1, 0);
  limb(spine, up, 0.2, 0.135, shirt);
  const chest = node('chest', spine, 0, 0.15, 0);
  limb(chest, up, 0.24, 0.15, shirt);
  const neck = node('neck', chest, 0, 0.24, 0);
  limb(neck, up, 0.1, 0.05, skin);
  const head = node('head', neck, 0, 0.08, 0);
  const hm = new THREE.Mesh(new THREE.SphereGeometry(0.12, 18, 14), skin);
  hm.position.y = 0.11;
  hm.castShadow = true;
  head.add(hm);
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.128, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), new THREE.MeshStandardMaterial({ color: 0x3a2a22 }));
  hair.position.y = 0.12;
  head.add(hair);
  for (const side of [1, -1] as const) {
    const p = side === 1 ? 'left' : 'right';
    const dir = new THREE.Vector3(side, 0, 0);
    const ua = node(`${p}UpperArm` as BoneName, chest, 0.17 * side, 0.18, 0);
    limb(ua, dir, 0.27, 0.05, shirt);
    const la = node(`${p}LowerArm` as BoneName, ua, 0.27 * side, 0, 0);
    limb(la, dir, 0.24, 0.042, skin);
    const hd = node(`${p}Hand` as BoneName, la, 0.24 * side, 0, 0);
    limb(hd, dir, 0.1, 0.04, skin);
    const ul = node(`${p}UpperLeg` as BoneName, hips, 0.09 * side, -0.04, 0);
    limb(ul, down, 0.42, 0.075, pants);
    const ll = node(`${p}LowerLeg` as BoneName, ul, 0, -0.42, 0);
    limb(ll, down, 0.42, 0.058, skin);
    const ft = node(`${p}Foot` as BoneName, ll, 0, -0.42, 0);
    limb(ft, new THREE.Vector3(0, -0.25, 1).normalize(), 0.18, 0.045, shoe);
  }
  return { root, body, bones, label };
}
