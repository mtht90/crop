// キャラクターの見た目(VRM または仮キャラ)と、ボーン回転による手続き的アニメーション(バレーゲームと共通)
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm';
import { MOTION_BONES, MOTION_PARENT, getClip, sampleWorld, sampleHips, type Clip, type ClipName } from './motion';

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
  // 高めの球(胸〜顔の高さ): 腕を前へまっすぐ、体を起こす
  bumpHigh: build({
    drop: 0.08, spine: [0.08, 0, 0], neck: [-0.4, 0, 0], head: [-0.25, 0, 0],
    uArm: [0, -1.5, 0.05], lArm: [0, -0.05, 0], hand: [0, -0.15, 0],
    uLeg: [-0.4, 0, 0.08], lLeg: [0.7, 0, 0], foot: [-0.3, 0, 0],
  }),
  // 低い球: 深く前へかがんで、腕を下へ
  bumpLow: build({
    drop: 0.22, spine: [0.55, 0, 0], neck: [-0.45, 0, 0], head: [-0.25, 0, 0],
    uArm: [0, -1.3, -0.8], lArm: [0, -0.05, 0], hand: [0, -0.2, 0],
    uLeg: [-0.85, 0, 0.12], lLeg: [1.3, 0, 0], foot: [-0.45, 0, 0],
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
  // 飛びつき: 体を水平にして両腕を前へ伸ばす(体の傾きは game 側で付ける)
  dive: build({
    spine: [0.05, 0, 0], neck: [-0.75, 0, 0], head: [-0.35, 0, 0],
    uArm: [0, -0.45, 1.25], lArm: [0, -0.1, 0], hand: [0, -0.1, 0],
    uLeg: [0.12, 0, 0.1], lLeg: [0.55, 0, 0], foot: [0.35, 0, 0],
    R: { uLeg: [0.05, 0, -0.06], lLeg: [0.9, 0, 0], foot: [0.35, 0, 0] },
  }),
  // 飛びつきから起き上がる: 手で床を押して片ひざを立てる
  getup: build({
    drop: 0.1, spine: [0.55, 0, 0], neck: [-0.55, 0, 0], head: [-0.2, 0, 0],
    uArm: [0, -1.15, -0.75], lArm: [0, -0.25, 0], hand: [0, 0, 0],
    uLeg: [-1.25, 0, 0.12], lLeg: [1.85, 0, 0], foot: [-0.3, 0, 0],
    R: { uLeg: [-0.35, 0, -0.08], lLeg: [1.45, 0, 0], foot: [0.2, 0, 0] },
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
// 構え(Animator.stance): 腰を少し落とし、ひざを曲げ、少し前かがみ
const STANCE = build({ drop: 0.07, spine: [0.16, 0, 0], uLeg: [-0.38, 0, 0.08], lLeg: [0.65, 0, 0], foot: [-0.26, 0, 0] });

export interface Rig {
  root: THREE.Group; // 位置と向きを外から動かす
  body: THREE.Group; // 腰の上下(しゃがみ)用
  bones: Partial<Record<string, THREE.Object3D>>;
  vrm?: VRM;
  vrm0?: boolean; // VRM 0.x はボーンの向きが逆(x と z の回転を反転する)
  label: string;
}

const tmpE = new THREE.Euler();
const tmpQ = new THREE.Quaternion();
const UPPER = new Set([
  'spine', 'chest', 'upperChest', 'neck', 'head', 'leftShoulder', 'rightShoulder',
  'leftUpperArm', 'leftLowerArm', 'leftHand', 'rightUpperArm', 'rightLowerArm', 'rightHand',
]);
const LOWER = new Set(['hips', 'leftUpperLeg', 'leftLowerLeg', 'leftFoot', 'leftToes', 'rightUpperLeg', 'rightLowerLeg', 'rightFoot', 'rightToes']);
const TWIST_K: Record<string, number> = {
  spine: 0.3, chest: 0.6, upperChest: 0.8, neck: 0.9, head: 1,
  leftShoulder: 0.8, rightShoulder: 0.8, leftUpperArm: 0.8, rightUpperArm: 0.8, leftLowerArm: 0.8, rightLowerArm: 0.8, leftHand: 0.8, rightHand: 0.8,
};
const ARMS = new Set(['leftUpperArm', 'leftLowerArm', 'leftHand', 'rightUpperArm', 'rightLowerArm', 'rightHand', 'leftShoulder', 'rightShoulder']);
export type Mask = 'full' | 'upper' | 'arms';

interface Layer { clip: Clip; t: number; loop: boolean; speed: number }
interface UpperLayer { clip: Clip; t: number; speed: number; w: number; target: number; end: number }
const yAxis = new THREE.Vector3(0, 1, 0);
// 歩き・小走り・全力を「足並みをそろえて」速さに応じて混ぜる、まとめのクリップ(印)
const LOCO_CLIP = { name: 'loco', frames: 2, dur: 1, bones: new Map(), hipsY: new Float32Array(2) } as unknown as Clip;
// 3 つのクリップの「左足が前から後ろへ動き始める所」をそろえる(1 周期 = 1)
const LOCO_OFF = { walk: 0.07, jog: 0, sprint: 0.015 } as const;
const LOCO_NAMES = ['walk', 'jog', 'sprint'] as const;

// モーション(クリップ)を下地に、バレーの動き(手続きポーズ)を上から重ねる
export class Animator {
  private cur: Layer | null = null;
  private prev: Layer | null = null;
  // 切り替えの途中でまた切り替えたときは、その時見えていた姿勢から移る(パッと飛ばない)
  private snap: Map<string, THREE.Quaternion> | null = null;
  private snapHy = 0;
  private shown = new Map<string, THREE.Quaternion>();
  private shownHy = 0;
  private fade = 1; // 0→1 で prev から cur へ
  private fadeDur = 0.15;
  // 重ねるポーズ
  private pose: Pose | null = null;
  private poseName: PoseName | null = null;
  private mask: Mask = 'upper';
  private poseW = 0;
  private poseTarget = 0;
  private poseRate = 14;
  private poseCur: Map<string, THREE.Quaternion> = new Map();
  private chain: (string | null)[] = [];
  private world = new Map<string, THREE.Quaternion>();
  private q2 = new THREE.Quaternion();
  private q3 = new THREE.Quaternion();
  drop = 0; // 外から足す腰の上下
  // 構え(ひざを軽く曲げて少し前かがみ)。脚と背骨だけに、なめらかに重ねる(0〜1)
  stance = 0;
  private stanceW = 0;
  hipsY = 0;
  // 下半身だけ進む方向へひねる(横・後ろへ動くとき。上半身は前を向いたまま)
  legYaw = 0;
  private legYawCur = 0;
  // 胸から上だけ縦軸まわりにひねる(体は進む方向、顔と胸は前)。背骨から頭へ少しずつ
  twist = 0;
  // 上半身だけに重ねるクリップ(スパイクの腕の振りなど)
  private upper: UpperLayer | null = null;
  private aworld = new Map<string, THREE.Quaternion>();
  private q4 = new THREE.Quaternion();
  private qy = new THREE.Quaternion();
  private q5 = new THREE.Quaternion();
  // 足並みをそろえた混ぜ合わせ(loco)
  private lg = 0; // 0 止まる / 1 歩き / 2 小走り / 3 全力(間は混ぜる)
  private lPhase = 0; // 何周目か(0〜1 をくり返す)
  private lRate = 0; // 1 秒に何周
  private idleT = 0;
  constructor(public rig: Rig) {
    for (const b of MOTION_BONES) { this.world.set(b, new THREE.Quaternion()); this.aworld.set(b, new THREE.Quaternion()); }
    // 無いボーンの親は、さらに上の親にする
    this.chain = MOTION_BONES.map((b) => {
      let par = MOTION_PARENT[b];
      while (par && !rig.bones[par]) par = MOTION_PARENT[par];
      return par;
    });
    this.play('idle');
  }

  get clipName(): ClipName | null { return this.cur?.clip.name ?? null; }
  get clipTime() { return this.cur?.t ?? 0; }
  get clipDone() { return !!this.cur && !this.cur.loop && this.cur.t >= this.cur.clip.dur; }

  play(name: ClipName, o: { loop?: boolean; fade?: number; speed?: number; restart?: boolean; at?: number } = {}) {
    const clip = (name as string) === 'loco' ? LOCO_CLIP : getClip(name);
    if (!clip) return;
    const loop = o.loop ?? name.endsWith('Loop') ?? false;
    // 同じクリップでも、再生の向きが逆になるとき(前→後ろ)は、なめらかに切り替える
    const flip = !!this.cur && this.cur.clip === clip && (o.speed ?? 1) * this.cur.speed < 0;
    const oldT = this.cur?.t ?? 0;
    if (this.cur && this.cur.clip === clip && !o.restart && !flip) {
      this.cur.speed = o.speed ?? 1;
      this.cur.loop = o.loop ?? this.cur.loop;
      return;
    }
    if (this.cur && (this.prev || this.snap) && this.fade < 1) {
      // 前の切り替えがまだ途中 → 今見えている混ざった姿勢を止め絵にして、そこから移る
      if (!this.snap) this.snap = new Map();
      for (const [b, q] of this.shown) (this.snap.get(b) ?? this.snap.set(b, new THREE.Quaternion()).get(b)!).copy(q);
      this.snapHy = this.shownHy;
      this.prev = null;
      this.fade = 0;
    } else {
      this.snap = null;
      this.prev = this.cur;
      this.fade = this.prev ? 0 : 1;
    }
    this.fadeDur = o.fade ?? 0.15;
    this.cur = { clip, t: o.at ?? (flip ? oldT : 0), loop: o.loop ?? (clip === LOCO_CLIP || isLoop(name)), speed: o.speed ?? 1 };
    void loop;
  }

  // 歩き・走り: g = 0(止まる)〜3(全力) の間を連続で混ぜる。rate = 1 秒に何周(後ろ向きはマイナス)
  loco(g: number, rate: number, o: { fade?: number } = {}) {
    this.lg = THREE.MathUtils.clamp(g, 0, 3);
    this.lRate = rate;
    this.play('loco' as ClipName, { fade: o.fade ?? 0.2 });
  }
  get inLoco() { return this.cur?.clip === LOCO_CLIP; }

  // 上半身にクリップを重ねる。speed 0 なら その時刻の姿勢で止める(構え)
  playUpper(name: ClipName, o: { at?: number; speed?: number; end?: number } = {}) {
    const clip = getClip(name);
    if (!clip) return;
    const keep = this.upper && this.upper.clip === clip;
    const w = keep ? this.upper!.w : this.upper?.w ?? 0;
    this.upper = { clip, t: o.at ?? (keep ? this.upper!.t : 0), speed: o.speed ?? 1, w, target: 1, end: o.end ?? clip.dur };
  }
  stopUpper() { if (this.upper) this.upper.target = 0; }
  // 止めて構えているだけのクリップは外す(振っている最中は最後まで)
  stopUpperIfHeld() { if (this.upper && this.upper.speed === 0) this.upper.target = 0; }
  // 振りの当たる所(t)を過ぎていれば、振り終わりを待たずに外す(走り出したときなど)
  fadeUpperAfter(t: number) { if (this.upper && this.upper.speed > 0 && this.upper.t > t) this.upper.target = 0; }
  get upperActive() { return !!this.upper && this.upper.w > 0.05; }

  // ポーズを重ねる(null で外す)。rate が大きいほど速く切り替わる
  setPose(name: PoseName | null, mask: Mask = 'upper', rate = 14, weight = 1) {
    if (name) {
      if (name !== this.poseName || mask !== this.mask) {
        // 切り替え時は、今見えている姿勢から次の姿勢へ移る
        this.poseName = name;
        this.pose = POSES[name];
        if (this.poseW < 0.01) this.poseCur.clear();
        this.mask = mask;
      }
      this.poseTarget = weight;
    } else this.poseTarget = 0;
    this.poseRate = rate;
  }

  // loco の中身: となり合う 2 つの走り(と止まり)を、足並みをそろえて混ぜる
  private locoParts(): [ClipName, number, ClipName | null, number, number] {
    const g = this.lg;
    if (g <= 1) return ['walk', 1, null, 0, 1 - g]; // 最後 = 止まり(idle)の重み
    const i = Math.min(1, Math.floor(g - 1));
    return [LOCO_NAMES[i], 1 - (g - 1 - i), LOCO_NAMES[i + 1], g - 1 - i, 0];
  }
  private locoT(n: ClipName, c: Clip) {
    return ((this.lPhase + LOCO_OFF[n as keyof typeof LOCO_OFF]) % 1) * c.dur;
  }
  private sampleL(L: Layer, b: string, out: THREE.Quaternion): boolean {
    if (L.clip !== LOCO_CLIP) return sampleWorld(L.clip, b, L.t, L.loop, out);
    const [na, wa, nb, wb, wi] = this.locoParts();
    const ca = getClip(na);
    if (!ca || !sampleWorld(ca, b, this.locoT(na, ca), true, out)) return false;
    const cb = nb ? getClip(nb) : null;
    if (cb && wb > 0.001 && sampleWorld(cb, b, this.locoT(nb!, cb), true, this.q5)) out.slerp(this.q5, wb / (wa + wb));
    const ci = getClip('idle');
    if (ci && wi > 0.001 && sampleWorld(ci, b, this.idleT, true, this.q5)) out.slerp(this.q5, wi);
    return true;
  }
  private hipsL(L: Layer): number {
    if (L.clip !== LOCO_CLIP) return sampleHips(L.clip, L.t, L.loop);
    const [na, wa, nb, wb, wi] = this.locoParts();
    const ca = getClip(na);
    let h = ca ? sampleHips(ca, this.locoT(na, ca), true) : 0;
    const cb = nb ? getClip(nb) : null;
    if (cb && wb > 0.001) h = h * (wa / (wa + wb)) + sampleHips(cb, this.locoT(nb!, cb), true) * (wb / (wa + wb));
    const ci = getClip('idle');
    if (ci && wi > 0.001) h = h * (1 - wi) + sampleHips(ci, this.idleT, true) * wi;
    return h;
  }

  update(dt: number) {
    const rig = this.rig;
    // クリップを進める
    for (const L of [this.cur, this.prev]) {
      if (!L) continue;
      L.t += dt * L.speed;
      if (!L.loop) L.t = Math.min(L.t, L.clip.dur);
    }
    if (this.prev || this.snap) {
      this.fade = Math.min(1, this.fade + dt / Math.max(0.01, this.fadeDur));
      if (this.fade >= 1) { this.prev = null; this.snap = null; }
    }
    const f = smooth(this.fade);
    this.lPhase = (((this.lPhase + this.lRate * dt) % 1) + 1) % 1;
    this.idleT += dt;
    // 各ボーンの「Tポーズからのワールド回転」
    for (const b of MOTION_BONES) {
      const w = this.world.get(b)!;
      if (this.cur && this.sampleL(this.cur, b, w)) {
        if (this.prev && this.sampleL(this.prev, b, this.q2)) w.slerpQuaternions(this.q2, w, f);
        else if (this.snap?.has(b)) w.slerpQuaternions(this.snap.get(b)!, w, f);
      } else w.identity();
      (this.shown.get(b) ?? this.shown.set(b, new THREE.Quaternion()).get(b)!).copy(w);
    }
    let hy = this.cur ? this.hipsL(this.cur) : 0;
    if (this.prev) hy = this.hipsL(this.prev) * (1 - f) + hy * f;
    else if (this.snap) hy = this.snapHy * (1 - f) + hy * f;
    this.shownHy = hy;

    // 下半身のひねり(ワールド回転に、縦軸まわりの回転を前から掛ける)
    this.legYawCur += (this.legYaw - this.legYawCur) * (1 - Math.exp(-10 * dt));
    if (Math.abs(this.legYawCur) > 0.001) {
      this.qy.setFromAxisAngle(yAxis, this.legYawCur);
      for (const b of LOWER) this.world.get(b)!.premultiply(this.qy);
    }
    if (Math.abs(this.twist) > 0.001) {
      for (const b of MOTION_BONES) {
        const k = TWIST_K[b];
        if (k === undefined) continue;
        this.qy.setFromAxisAngle(yAxis, this.twist * k);
        this.world.get(b)!.premultiply(this.qy);
      }
    }
    // 上半身のクリップ
    const U = this.upper;
    let uw = 0;
    if (U) {
      U.t += dt * U.speed;
      // 振り終わったら外す(end がクリップより長くても、最後まで来たら終わり)
      if (U.speed > 0 && U.t >= Math.min(U.end, U.clip.dur) - 1e-3) U.target = 0;
      U.t = Math.min(U.t, U.clip.dur);
      U.w += (U.target - U.w) * (1 - Math.exp(-(U.target > U.w ? 22 : 9) * dt));
      if (U.target === 0 && U.w < 0.01) this.upper = null;
      else {
        uw = smooth(Math.min(1, U.w));
        for (const b of MOTION_BONES) if (!sampleWorld(U.clip, b, U.t, false, this.aworld.get(b)!)) this.aworld.get(b)!.identity();
      }
    }

    this.poseW += (this.poseTarget - this.poseW) * (1 - Math.exp(-this.poseRate * dt));
    this.stanceW += (this.stance - this.stanceW) * (1 - Math.exp(-(this.stance > this.stanceW ? 6 : 4) * dt));
    const sw = smooth(Math.min(1, Math.max(0, this.stanceW)));
    let pw = this.poseW;
    let pose = this.pose;
    // モーションが読めなかったときは、手続きポーズだけで動かす
    if (!this.cur) {
      if (!pose || pw < 0.5) pose = POSES.ready;
      pw = 1;
      this.mask = 'full';
    }
    MOTION_BONES.forEach((b, i) => {
      const bone = rig.bones[b];
      if (!bone) return;
      // 下地(クリップ)のローカル回転 = 親の逆 × 自分
      const par = this.chain[i];
      const local = this.q3.copy(this.world.get(b)!);
      if (par) local.premultiply(this.q2.copy(this.world.get(par)!).invert());
      const up = UPPER.has(b);
      if (uw > 0 && up) {
        const la = this.q4.copy(this.aworld.get(b)!);
        if (par) la.premultiply(this.q2.copy(this.aworld.get(par)!).invert());
        local.slerp(la, uw);
      }
      // 構え(脚・背骨)
      const se = STANCE.rot[b as BoneName];
      if (sw > 0.001 && se && b !== 'hips') {
        tmpE.set(se[0], se[1], se[2], 'XYZ');
        tmpQ.setFromEuler(tmpE);
        local.slerp(tmpQ, sw * (up ? 1 - uw : 1));
      }
      // ポーズを重ねる(上半身のクリップ中は、その分だけ弱める)
      const pwb = up ? pw * (1 - uw) : pw;
      if (pose && pwb > 0.001 && inMask(b, this.mask)) {
        const e = pose.rot[b as BoneName];
        tmpE.set(e?.[0] ?? 0, e?.[1] ?? 0, e?.[2] ?? 0, 'XYZ');
        tmpQ.setFromEuler(tmpE);
        if (b === 'hips' || (!e && !BONE_SET.has(b))) tmpQ.copy(local); // ポーズに無い補助ボーンは下地のまま
        // ポーズ同士の切り替えもなめらかに
        let pc = this.poseCur.get(b);
        if (!pc) { pc = tmpQ.clone(); this.poseCur.set(b, pc); }
        pc.slerp(tmpQ, 1 - Math.exp(-this.poseRate * 1.2 * dt));
        local.slerp(pc, pwb);
      }
      if (rig.vrm0) { local.x = -local.x; local.z = -local.z; }
      bone.quaternion.copy(local);
    });
    const pdrop = pose && this.mask === 'full' ? pose.drop * pw : pose ? pose.drop * pw * 0.6 : 0;
    this.hipsY = hy * 1.65 - pdrop - this.drop - STANCE.drop * sw * (pose && this.mask === 'full' ? 1 - pw : 1);
    rig.body.position.y = this.hipsY;
  }
}

const BONE_SET = new Set<string>(BONES);
function inMask(b: string, m: Mask) {
  if (m === 'full') return true;
  if (m === 'upper') return UPPER.has(b);
  return ARMS.has(b);
}
function smooth(x: number) { return x * x * (3 - 2 * x); }
function isLoop(n: ClipName) {
  return n.endsWith('Loop') || ['idle', 'crouch', 'walk', 'jog', 'sprint', 'dance', 'yes', 'no', 'foldArms'].includes(n);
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
  for (const b of MOTION_BONES) {
    const n = vrm.humanoid.getNormalizedBoneNode(b as Parameters<typeof vrm.humanoid.getNormalizedBoneNode>[0]);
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
