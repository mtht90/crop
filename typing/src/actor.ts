// キャラの動き。いすに座って、キーボードを打つ・待っている間にいろいろする。
// 腕は手首の目標位置から 2 本の骨を解く(IK)ので、どんな体格のキャラでもキーに手が届く。
import * as THREE from 'three';
import { Avatar, Expr } from './avatar';
import { Fit, Room, keyRC } from './room';

const V = () => new THREE.Vector3();
const Q = () => new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const FWD = new THREE.Vector3(0, 0, 1);
const RIGHT = new THREE.Vector3(-1, 0, 0); // キャラから見て右

type Side = 'left' | 'right';
type FingerName = 'Thumb' | 'Index' | 'Middle' | 'Ring' | 'Little';

/** 打つキー → 担当する手と指 */
function fingerFor(ch: string): { side: Side; finger: FingerName } {
  if (ch === ' ') return { side: Math.random() < 0.5 ? 'left' : 'right', finger: 'Thumb' };
  const rc = keyRC(ch);
  const c = rc ? rc[1] : 4;
  const col = Math.round(c);
  if (col <= 0) return { side: 'left', finger: 'Little' };
  if (col === 1) return { side: 'left', finger: 'Ring' };
  if (col === 2) return { side: 'left', finger: 'Middle' };
  if (col <= 4) return { side: 'left', finger: 'Index' };
  if (col <= 6) return { side: 'right', finger: 'Index' };
  if (col === 7) return { side: 'right', finger: 'Middle' };
  if (col === 8) return { side: 'right', finger: 'Ring' };
  return { side: 'right', finger: 'Little' };
}
const FINGER_SHIFT: Record<FingerName, number> = { Little: 0.034, Ring: 0.014, Middle: -0.004, Index: -0.022, Thumb: -0.03 };

type ActionKind = 'stretch' | 'sip' | 'chin' | 'hum' | 'wave' | 'pet' | 'ponder' | 'sleepy' | 'look';
type Action = { kind: ActionKind; t: number; dur: number };

/** 片腕の情報 */
class Arm {
  upper: THREE.Object3D;
  lower: THREE.Object3D;
  hand: THREE.Object3D;
  lenA: number;
  lenB: number;
  /** 手首から指先の真ん中あたりまで */
  reach: number;
  pos = V(); // いまの手首の位置(なめらかに動かす)
  vel = V();
  target = V();
  lastKey = -10;
  press = 0;
  pressFinger: FingerName = 'Index';
  fingers: Record<FingerName, THREE.Object3D[]>;
  constructor(public side: Side, a: Avatar) {
    const cap = side === 'left' ? 'left' : 'right';
    this.upper = a.bone(`${cap}UpperArm`)!;
    this.lower = a.bone(`${cap}LowerArm`)!;
    this.hand = a.bone(`${cap}Hand`)!;
    this.lenA = this.lower.position.length();
    this.lenB = this.hand.position.length();
    const f = (n: string) => [a.bone(`${cap}${n}Proximal`), a.bone(`${cap}${n}Intermediate`), a.bone(`${cap}${n}Distal`)].filter(Boolean) as THREE.Object3D[];
    this.fingers = {
      Thumb: [a.bone(`${cap}ThumbMetacarpal`), a.bone(`${cap}ThumbProximal`), a.bone(`${cap}ThumbDistal`)].filter(Boolean) as THREE.Object3D[],
      Index: f('Index'),
      Middle: f('Middle'),
      Ring: f('Ring'),
      Little: f('Little'),
    };
    const mid = this.fingers.Middle;
    this.reach = mid.length ? mid.reduce((sum, b) => sum + b.position.length(), 0) * 0.75 + 0.01 : this.lenB * 0.35;
  }
  get s() {
    return this.side === 'left' ? 1 : -1;
  }
}

export type Mood = 'title' | 'play' | 'result';

export class Actor {
  readonly a: Avatar;
  readonly fit: Fit;
  private room: Room;
  private L: Arm;
  private R: Arm;
  private restHipY = 0;
  private dy = 0;
  private headRest = V();
  /** VRM 0.x は読み込み時に 180 度回してあるので、その向きを保つ */
  private baseRotY = 0;
  private eye = V();
  private scale = 1;
  private t = 0;
  private mood: Mood = 'title';
  private lastKey = -10;
  private action: Action | null = null;
  private nextIdle = 2;
  private joy = 0;
  private shock = 0;
  private cheer = 0;
  private cheerSide: Side = 'right';
  private nod = 0;
  private energy = 0;
  private celebrate = 0;
  private resultKind: 'best' | 'good' | 'meh' = 'good';
  private blinkAt = 1;
  private blink = 0;
  private saccade = V();
  private saccadeAt = 0;
  private look = V();
  private lookW = V();
  private mugHeld = false;
  private mugOffset = new THREE.Matrix4();
  private expr: Record<Expr, number> = { happy: 0, sad: 0, surprised: 0, relaxed: 0, angry: 0, aa: 0, oh: 0, blink: 0 };
  private camera: THREE.Camera;
  private sleepyAllowed = () => false;

  constructor(a: Avatar, room: Room, camera: THREE.Camera, isNight: () => boolean) {
    this.a = a;
    this.room = room;
    this.camera = camera;
    this.sleepyAllowed = isNight;
    this.baseRotY = a.root.rotation.y;
    this.L = new Arm('left', a);
    this.R = new Arm('right', a);
    this.fit = this.measure();
    room.fitTo(this.fit);
    this.L.pos.copy(this.home('left'));
    this.R.pos.copy(this.home('right'));
    this.look.copy(this.room.monitorPos);
    this.lookW.copy(this.look);
    this.start('wave', 3.2);
  }

  /** 体の寸法を測って、座る高さと机の高さを決める */
  private measure(): Fit {
    const a = this.a;
    a.root.position.set(0, 0, 0);
    a.root.updateMatrixWorld(true);
    const wp = (n: string) => (a.bone(n) ? a.bone(n)!.getWorldPosition(V()) : null);
    const hips = wp('hips')!;
    const uLeg = wp('leftUpperLeg') ?? hips.clone().add(new THREE.Vector3(0.08, -0.05, 0));
    const lLeg = wp('leftLowerLeg') ?? uLeg.clone().add(new THREE.Vector3(0, -0.4, 0));
    const foot = wp('leftFoot') ?? lLeg.clone().add(new THREE.Vector3(0, -0.4, 0));
    const head = wp('head')!;
    const sh = wp('leftUpperArm')!;
    this.restHipY = hips.y;
    const shin = lLeg.distanceTo(foot);
    const ankle = Math.max(0.03, foot.y);
    // 座ると太ももが水平になる。足の裏が床につく高さに腰を置く
    const kneeY = ankle + shin;
    this.dy = kneeY - uLeg.y;
    this.scale = Math.max(0.45, (head.y - 0) / 1.45);
    this.headRest.copy(head);
    const sitShoulderY = sh.y + this.dy;
    const L = this.L.lenA + this.L.lenB;
    const elbowY = sitShoulderY - this.L.lenA * 0.92;
    const deskTop = Math.max(0.35, elbowY - 0.025);
    const reach = this.L.lenB * 0.95 + this.L.lenA * 0.3;
    const kb = new THREE.Vector3(0, deskTop + 0.02, sh.z + Math.max(0.18, Math.min(L * 0.88, reach + 0.13)));
    const thick = 0.05 * this.scale;
    return { seatY: kneeY - thick, deskTop, kb, scale: this.scale };
  }

  setMood(m: Mood, result: 'best' | 'good' | 'meh' = 'good') {
    this.mood = m;
    this.resultKind = result;
    this.celebrate = m === 'result' ? 1 : 0;
    if (m === 'play') {
      this.action = null;
      this.releaseMug();
    } else if (m === 'result') {
      this.action = null;
      this.releaseMug();
    }
  }

  onKey(ch: string, combo: number) {
    const { side, finger } = fingerFor(ch);
    const arm = side === 'left' ? this.L : this.R;
    // 指の位置ずれのぶん、手首をずらしてキーの上に
    const key = this.room.keyWorld(ch);
    const s = arm.s;
    arm.target.copy(key).addScaledVector(RIGHT, -FINGER_SHIFT[finger] * s * -1 * this.kbScale());
    arm.lastKey = this.t;
    arm.press = 1;
    arm.pressFinger = finger;
    this.lastKey = this.t;
    this.energy = Math.min(1, this.energy + 0.06);
    this.nod = Math.min(1, this.nod + 0.15);
    this.room.pressKey(ch, combo);
    if (this.action && this.mood === 'play') this.endAction();
  }

  onWord(combo: number) {
    this.joy = 1;
    this.nod = 1;
    if (combo > 0 && (combo === 10 || combo === 25 || combo % 50 === 0)) {
      this.cheer = 1;
      this.cheerSide = Math.random() < 0.5 ? 'left' : 'right';
      this.room.catWake(1);
    }
    const head = this.a.bone('head')!.getWorldPosition(V()).add(new THREE.Vector3(0, 0.2 * this.scale, 0));
    this.room.sparkle(head, 6 + Math.min(combo, 24), combo >= 50 ? 0xffd34d : combo >= 25 ? 0xff7ac0 : 0x8fd3ff);
  }

  onMiss() {
    this.shock = 1;
    this.energy *= 0.5;
  }

  private kbScale() {
    return Math.max(0.8, Math.min(1.1, this.scale));
  }

  /** 手首を置く場所(ホームポジション) */
  private home(side: Side) {
    const k = this.room.keyWorld(side === 'left' ? 'd' : 'k');
    const s = side === 'left' ? 1 : -1;
    const arm = side === 'left' ? this.L : this.R;
    return k.addScaledVector(RIGHT, 0.012 * s).addScaledVector(FWD, -arm.reach).add(new THREE.Vector3(0, 0.02, 0));
  }
  /** 机の上に手を置いて休む場所 */
  private rest(side: Side) {
    const s = side === 'left' ? 1 : -1;
    return this.fit.kb.clone().add(new THREE.Vector3(s * 0.15 * this.kbScale(), 0.015, -0.09));
  }

  private start(kind: ActionKind, dur: number) {
    this.action = { kind, t: 0, dur };
    if (kind === 'pet') this.room.catWake(1.2);
  }
  private endAction() {
    if (this.action?.kind === 'pet') this.room.catPet(false);
    this.releaseMug();
    this.action = null;
    this.nextIdle = this.t + 3 + Math.random() * 5;
  }
  private releaseMug() {
    if (this.mugHeld) {
      this.mugHeld = false;
    }
  }

  private pickIdle() {
    const night = this.sleepyAllowed();
    const pool: [ActionKind, number, number][] = [
      ['stretch', 3.6, 2],
      ['sip', 5.2, 3],
      ['chin', 6.5, 2],
      ['hum', 6, 2],
      ['pet', 5.5, 2],
      ['ponder', 4.5, 1.5],
      ['look', 3, 1.5],
      ['wave', 2.8, 0.8],
    ];
    if (night) pool.push(['sleepy', 7, 2.5]);
    if (this.mood === 'play') {
      // 遊んでいる途中で手が止まったときは、短めのしぐさだけ
      const short = pool.filter(([k]) => k === 'stretch' || k === 'look' || k === 'ponder' || k === 'sip');
      return short[Math.floor(Math.random() * short.length)];
    }
    let sum = pool.reduce((s, p) => s + p[2], 0);
    let r = Math.random() * sum;
    for (const p of pool) if ((r -= p[2]) <= 0) return p;
    return pool[0];
  }

  update(dt: number) {
    this.t += dt;
    const t = this.t;
    const a = this.a;
    const f = a.flip;

    // 状態
    this.joy = Math.max(0, this.joy - dt * 1.4);
    this.shock = Math.max(0, this.shock - dt * 2.4);
    this.cheer = Math.max(0, this.cheer - dt * 0.9);
    this.nod = Math.max(0, this.nod - dt * 4);
    if (t - this.lastKey > 0.8) this.energy = Math.max(0, this.energy - dt * 0.25);
    const typing = this.mood === 'play' && t - this.lastKey < 2.5;

    // 何もしていなければ、しぐさを始める
    if (this.action) {
      this.action.t += dt;
      if (this.action.t >= this.action.dur) this.endAction();
    } else if (!typing && t > this.nextIdle && this.mood !== 'result') {
      const [k, d] = this.pickIdle();
      if (this.mood !== 'play' || t - this.lastKey > 4) this.start(k, d);
      else this.nextIdle = t + 1;
    }
    const act = this.action;
    const ap = act ? act.t / act.dur : 0;
    const aw = act ? env(act.t, act.dur, Math.min(0.6, act.dur * 0.2)) : 0; // しぐさの効き具合

    // ---- 体の土台 ----
    a.root.position.set(0, this.dy, 0);
    a.root.rotation.set(0, this.baseRotY, 0);
    const bone = (n: string) => a.bone(n);
    for (const n of ['spine', 'chest', 'upperChest', 'neck', 'head', 'leftShoulder', 'rightShoulder']) bone(n)?.rotation.set(0, 0, 0);
    // 座った脚
    for (const s of [1, -1]) {
      const side = s > 0 ? 'left' : 'right';
      bone(`${side}UpperLeg`)?.rotation.set(f * -1.52, 0, f * s * -0.04);
      bone(`${side}LowerLeg`)?.rotation.set(f * (1.5 + Math.sin(t * 0.8 + s) * 0.03), 0, 0);
      bone(`${side}Foot`)?.rotation.set(f * 0.05, 0, 0);
    }
    const breath = Math.sin(t * 2.0);
    let lean = this.mood === 'play' ? 0.1 + this.energy * 0.05 : 0.04;
    let sway = 0;
    let headTilt = 0;
    let lookWeight = 1;

    // 目線の行き先
    const camPos = this.camera.position;
    const head0 = bone('head')!.getWorldPosition(V());
    let lookTarget = typing || this.mood === 'play' ? this.room.monitorPos.clone().add(new THREE.Vector3(0, -0.02, 0)) : camPos.clone();
    if (this.mood === 'title' && !act) lookTarget = Math.sin(t * 0.13) > -0.2 ? this.room.monitorPos.clone() : camPos.clone();
    if (this.shock > 0.3) lookTarget = this.fit.kb.clone();

    // 手首の行き先(ふだん)
    const lT = V();
    const rT = V();
    if (this.mood === 'play') {
      for (const arm of [this.L, this.R]) {
        const out = arm === this.L ? lT : rT;
        const since = t - arm.lastKey;
        if (since < 0.22) out.copy(arm.target).add(new THREE.Vector3(0, 0.016 - arm.press * 0.012, -arm.reach));
        else out.copy(this.home(arm.side));
        if (!typing) out.lerp(this.rest(arm.side), smoothstep(2.5, 4, t - this.lastKey));
      }
    } else {
      lT.copy(this.rest('left'));
      rT.copy(this.rest('right'));
    }
    // 手のひらの向き: 0 = 下向き(キーボード)、それ以外はしぐさで決める
    let lPalm: [THREE.Vector3, THREE.Vector3] | null = null;
    let rPalm: [THREE.Vector3, THREE.Vector3] | null = null;
    let lCurl = 0.35;
    let rCurl = 0.35;

    // ---- しぐさ ----
    const shoulderL = bone('leftUpperArm')!.getWorldPosition(V()).add(new THREE.Vector3(0, this.dy - a.root.position.y, 0));
    const shoulderR = bone('rightUpperArm')!.getWorldPosition(V()).add(new THREE.Vector3(0, this.dy - a.root.position.y, 0));
    const armLen = this.L.lenA + this.L.lenB;
    const headSeat = this.headRest.clone().add(new THREE.Vector3(0, this.dy, 0));
    if (act) {
      const k = act.kind;
      if (k === 'stretch') {
        // 両手を上に、背中をそらして目を閉じる
        const up = (s: number, sh: THREE.Vector3) => sh.clone().add(new THREE.Vector3(s * 0.06 * this.scale, armLen * 0.92, -0.03));
        lT.lerp(up(1, shoulderL), aw);
        rT.lerp(up(-1, shoulderR), aw);
        lPalm = [UP.clone(), FWD.clone()];
        rPalm = [UP.clone(), FWD.clone()];
        lean -= 0.22 * aw;
        sway = Math.sin(ap * Math.PI * 2) * 0.08 * aw;
        lookTarget = headSeat.clone().add(new THREE.Vector3(0, 1, 0.6));
        this.target('relaxed', aw);
        this.target('blink', aw * 0.9);
        this.target('aa', this.sleepyAllowed() ? aw * smoothstep(0.3, 0.5, ap) * (1 - smoothstep(0.7, 0.85, ap)) : 0);
        lCurl = rCurl = 0.1;
      } else if (k === 'sip') {
        // 右手でマグを取って、口もとへ
        const mug = this.room.mugHome.clone().add(new THREE.Vector3(0.05, 0.05, -0.03));
        const mouth = headSeat.clone().add(new THREE.Vector3(-0.05 * this.scale, -0.07 * this.scale, 0.13 * this.scale));
        const p1 = smoothstep(0.0, 0.18, ap);
        const p2 = smoothstep(0.22, 0.38, ap) * (1 - smoothstep(0.66, 0.82, ap));
        const p3 = smoothstep(0.85, 1.0, ap);
        const tgt = rT.clone().lerp(mug, p1 * (1 - p3)).lerp(mouth, p2);
        rT.copy(tgt);
        rPalm = [FWD.clone().lerp(new THREE.Vector3(0.3, 0.4, 0.6), p2).normalize(), new THREE.Vector3(1, 0, 0)];
        rCurl = 0.9;
        if (!this.mugHeld && ap > 0.17 && ap < 0.8) this.grabMug();
        if (this.mugHeld && ap >= 0.83) this.releaseMug();
        lookTarget = p2 > 0.5 ? camPos.clone() : mug.clone();
        lookWeight = 1 - p2 * 0.6;
        lean += p2 * -0.05;
        this.target('relaxed', p2 * 0.8);
        this.target('blink', smoothstep(0.42, 0.5, ap) * (1 - smoothstep(0.6, 0.66, ap)));
        this.target('happy', smoothstep(0.65, 0.75, ap) * (1 - p3) * 0.7);
      } else if (k === 'chin') {
        // ほおづえ
        const chin = headSeat.clone().add(new THREE.Vector3(-0.06 * this.scale, -0.12 * this.scale, 0.08 * this.scale));
        rT.lerp(chin, aw);
        rPalm = [new THREE.Vector3(0.2, 1, 0.2).normalize(), new THREE.Vector3(0.8, 0, 0.2).normalize()];
        rCurl = 0.6;
        lean += 0.12 * aw;
        headTilt = -0.18 * aw;
        lookTarget = this.room.monitorPos.clone().add(new THREE.Vector3(Math.sin(t * 0.4) * 0.3, 0, 0));
        this.target('relaxed', aw * 0.7);
      } else if (k === 'hum') {
        // 目を閉じて鼻歌、ゆらゆら
        sway = Math.sin(t * 2.4) * 0.12 * aw;
        headTilt = Math.sin(t * 2.4 + 0.5) * 0.16 * aw;
        this.target('happy', aw);
        this.target('oh', aw * (0.3 + 0.3 * Math.sin(t * 6)));
        lookTarget = camPos.clone();
        if (Math.random() < dt * 1.2 * aw) this.room.notes(headSeat.clone().add(new THREE.Vector3(0.1, 0.12, 0.08)));
      } else if (k === 'wave') {
        // カメラに手をふる
        const pos = shoulderL.clone().add(new THREE.Vector3(0.12 * this.scale, armLen * 0.55, armLen * 0.25));
        pos.x += Math.sin(t * 9) * 0.06 * this.scale;
        lT.lerp(pos, aw);
        lPalm = [new THREE.Vector3(Math.sin(t * 9) * 0.3, 1, 0).normalize(), new THREE.Vector3(0, 0, -1)];
        lCurl = 0.05;
        lookTarget = camPos.clone();
        headTilt = 0.12 * aw;
        this.target('happy', aw);
        this.target('aa', aw * 0.4);
      } else if (k === 'pet') {
        // 猫をなでる
        const cat = this.room.catPos.clone().add(new THREE.Vector3(0, 0.06, 0));
        cat.x += Math.sin(t * 3) * 0.05;
        cat.y += Math.abs(Math.sin(t * 3)) * 0.015;
        lT.lerp(cat, aw);
        lPalm = [new THREE.Vector3(1, 0, 0.5).normalize(), new THREE.Vector3(0, -1, 0)];
        lCurl = 0.2;
        lookTarget = this.room.catPos.clone();
        headTilt = 0.15 * aw;
        lean += 0.06 * aw;
        this.target('happy', aw);
        this.room.catPet(aw > 0.5);
      } else if (k === 'ponder') {
        // 考えごと: 上を見て、人さし指をあごに
        const chin = headSeat.clone().add(new THREE.Vector3(-0.04 * this.scale, -0.09 * this.scale, 0.1 * this.scale));
        rT.lerp(chin, aw);
        rPalm = [UP.clone(), new THREE.Vector3(0.6, 0, 0.6).normalize()];
        rCurl = 0.8;
        lookTarget = headSeat.clone().add(new THREE.Vector3(0.6, 0.6, 1));
        headTilt = -0.12 * aw;
        this.target('relaxed', aw * 0.3);
        this.target('oh', aw * 0.25);
      } else if (k === 'look') {
        lookTarget = camPos.clone();
        headTilt = 0.15 * aw;
        this.target('happy', aw * 0.8);
      } else if (k === 'sleepy') {
        // うとうと → はっ
        const doze = smoothstep(0.05, 0.8, ap) * (1 - smoothstep(0.82, 0.86, ap));
        lean += doze * 0.25;
        lookTarget = this.fit.kb.clone().add(new THREE.Vector3(0, -0.3, 0)).lerp(camPos, 1 - doze);
        lookWeight = 1;
        headTilt = doze * 0.2 + Math.sin(t * 3) * 0.04 * doze;
        this.target('blink', doze);
        this.target('relaxed', doze * 0.5);
        if (ap > 0.84 && ap < 0.95) this.shock = Math.max(this.shock, 0.8);
      }
    }

    // ---- 遊んでいるときのできごと ----
    if (this.cheer > 0) {
      const w = env(1 - this.cheer, 1, 0.2);
      const sh = this.cheerSide === 'left' ? shoulderL : shoulderR;
      const s = this.cheerSide === 'left' ? 1 : -1;
      const fist = sh.clone().add(new THREE.Vector3(s * 0.08 * this.scale, armLen * (0.75 + Math.sin(t * 14) * 0.05), 0.08));
      (this.cheerSide === 'left' ? lT : rT).lerp(fist, w);
      if (this.cheerSide === 'left') {
        lPalm = [UP.clone(), new THREE.Vector3(0, 0, -1)];
        lCurl = 1.2;
      } else {
        rPalm = [UP.clone(), new THREE.Vector3(0, 0, -1)];
        rCurl = 1.2;
      }
      lookTarget.lerp(camPos, w);
      this.target('happy', w);
      this.target('aa', w * 0.7);
      lean -= 0.08 * w;
    }
    if (this.mood === 'result') {
      const c = this.celebrate;
      if (this.resultKind === 'best') {
        // ばんざいで、はねる
        const bounce = Math.abs(Math.sin(t * 5));
        lT.copy(shoulderL).add(new THREE.Vector3(0.12 * this.scale, armLen * (0.8 + bounce * 0.1), 0.05));
        rT.copy(shoulderR).add(new THREE.Vector3(-0.12 * this.scale, armLen * (0.8 + bounce * 0.1), 0.05));
        lPalm = [UP.clone(), FWD.clone()];
        rPalm = [UP.clone(), FWD.clone()];
        lCurl = rCurl = 0.1;
        a.root.position.y += bounce * 0.025 * this.scale;
        sway = Math.sin(t * 2.5) * 0.08;
        this.target('happy', c);
        this.target('aa', c * 0.6);
        if (Math.random() < dt * 2) this.room.sparkle(headSeat.clone().add(new THREE.Vector3(0, 0.25, 0)), 5, 0xffd34d);
      } else if (this.resultKind === 'good') {
        // 拍手
        const clap = Math.sin(t * 9);
        const mid = headSeat.clone().add(new THREE.Vector3(0, -0.32 * this.scale, 0.22 * this.scale));
        lT.copy(mid).add(new THREE.Vector3(0.025 + Math.max(0, clap) * 0.06, 0, 0));
        rT.copy(mid).add(new THREE.Vector3(-0.025 - Math.max(0, clap) * 0.06, 0, 0));
        lPalm = [new THREE.Vector3(0, 0.6, 1).normalize(), new THREE.Vector3(-1, 0, 0)];
        rPalm = [new THREE.Vector3(0, 0.6, 1).normalize(), new THREE.Vector3(1, 0, 0)];
        lCurl = rCurl = 0.1;
        this.target('happy', c);
        headTilt = Math.sin(t * 2) * 0.08;
      } else {
        // 頭をかく
        const top = headSeat.clone().add(new THREE.Vector3(-0.13 * this.scale, 0.1 * this.scale, 0.03 * this.scale));
        rT.copy(top);
        rT.x += Math.sin(t * 10) * 0.015;
        rPalm = [new THREE.Vector3(0.8, 1, 0.1).normalize(), new THREE.Vector3(1, -0.3, 0).normalize()];
        rCurl = 0.7;
        headTilt = -0.15;
        this.target('happy', 0.4);
        this.target('relaxed', 0.4);
      }
      lookTarget = camPos.clone();
    }
    if (this.shock > 0) {
      // びくっ: 手がキーから浮いて、肩がすくむ
      const w = this.shock;
      lT.add(new THREE.Vector3(0, 0.04 * w, -0.03 * w));
      rT.add(new THREE.Vector3(0, 0.04 * w, -0.03 * w));
      lean -= 0.06 * w;
      this.target('surprised', w);
    }

    // ---- 体と頭 ----
    const nod = this.nod * 0.08 + this.joy * 0.05;
    const groove = this.mood === 'play' ? Math.sin(t * 7) * this.energy * 0.03 : 0;
    bone('spine')?.rotation.set(f * (lean * 0.5 + breath * 0.008), sway * 0.3, f * (sway * 0.5 + groove));
    bone('chest')?.rotation.set(f * (lean * 0.35 - breath * 0.012), sway * 0.2 + Math.sin(t * 0.9) * 0.015, f * (sway * 0.4 + groove));
    bone('upperChest')?.rotation.set(f * (lean * 0.15), 0, 0);
    // 肩: すくむ
    const shrug = this.shock * 0.12 + (act?.kind === 'stretch' ? aw * 0.1 : 0);
    bone('leftShoulder')?.rotation.set(0, 0, f * shrug);
    bone('rightShoulder')?.rotation.set(0, 0, f * -shrug);
    a.root.updateMatrixWorld(true);

    // 頭の向き(目線の先へ。首と頭で分ける)
    if (t > this.saccadeAt) {
      this.saccade.set((Math.random() - 0.5) * 0.08, (Math.random() - 0.5) * 0.05, 0);
      this.saccadeAt = t + 0.6 + Math.random() * 2.2;
    }
    this.look.lerp(lookTarget, 1 - Math.exp(-dt * 6));
    this.lookW.lerp(this.look, 1 - Math.exp(-dt * 4));
    const hp = bone('head')!.getWorldPosition(V());
    const dir = this.lookW.clone().sub(hp);
    // 体の曲がり(前かがみなど)だけを打ち消す。VRM 0.x の 180 度回転は残す(回転の向きはワールド基準で決めているため)
    const rootQ = a.root.getWorldQuaternion(Q());
    const bend = bone('neck')!.parent!.getWorldQuaternion(Q()).multiply(rootQ.clone().invert());
    dir.applyQuaternion(bend.invert());
    const yaw = THREE.MathUtils.clamp(Math.atan2(dir.x, dir.z), -1.1, 1.1) * lookWeight;
    const pitch = THREE.MathUtils.clamp(-Math.atan2(dir.y, Math.hypot(dir.x, dir.z)), -0.6, 0.7) * lookWeight;
    const shake = this.shock * Math.sin(t * 28) * 0.06;
    bone('neck')?.rotation.set(f * (pitch * 0.4 + nod * 0.5), yaw * 0.4, f * headTilt * 0.4);
    bone('head')?.rotation.set(f * (pitch * 0.6 + nod), yaw * 0.6 + shake, f * (headTilt * 0.6 + groove * 1.5));
    a.root.updateMatrixWorld(true);
    a.lookTarget.position.copy(this.lookW).add(this.saccade);

    // ---- 腕(IK) ----
    for (const [arm, tgt, palm, curl] of [
      [this.L, lT, lPalm, lCurl],
      [this.R, rT, rPalm, rCurl],
    ] as const) {
      // 打鍵中は素早く、ほかはゆったり(フレームが重くても発散しない SmoothDamp)
      smoothDamp(arm.pos, tgt, arm.vel, this.mood === 'play' && typing ? 0.05 : 0.28, dt);
      arm.press = Math.max(0, arm.press - dt * 9);
      this.solveArm(arm, arm.pos);
      this.orientHand(arm, palm);
      this.curlFingers(arm, curl);
    }
    if (this.mugHeld) {
      const m = this.R.hand.matrixWorld.clone().multiply(this.mugOffset);
      const p = V();
      const q = Q();
      const sc = V();
      m.decompose(p, q, sc);
      this.room.mug.position.copy(p);
      // マグはまっすぐ立てたまま、飲むときだけ傾ける
      const tilt = act?.kind === 'sip' ? smoothstep(0.38, 0.45, ap) * (1 - smoothstep(0.6, 0.68, ap)) : 0;
      this.room.mug.rotation.set(0, 0.6, 0);
      this.room.mug.rotateOnWorldAxis(new THREE.Vector3(1, 0, 0), -tilt * 0.9);
    } else {
      this.room.mug.position.lerp(this.room.mugHome, 1 - Math.exp(-dt * 12));
      this.room.mug.rotation.set(0, 0.6, 0);
    }

    // ---- 表情 ----
    if (t > this.blinkAt) {
      this.blink = 1;
      this.blinkAt = t + 1.8 + Math.random() * 3.5;
      if (Math.random() < 0.15) this.blinkAt = t + 0.25; // 2 回まばたき
    }
    this.blink = Math.max(0, this.blink - dt * 7);
    const blinkV = this.blink > 0 ? Math.sin(this.blink * Math.PI) : 0;
    if (this.mood === 'play') this.target('happy', Math.max(this.joy, this.energy * 0.3));
    if (this.mood === 'title' && !act) this.target('happy', 0.25 + Math.max(0, Math.sin(t * 0.3)) * 0.2);
    this.target('happy', this.joy * 0.9);
    this.target('aa', this.joy * 0.3);
    const happy = this.expr.happy;
    for (const k of Object.keys(this.expr) as Expr[]) {
      let v = this.expr[k];
      if (k === 'blink') v = Math.max(v, happy > 0.6 ? 0 : blinkV);
      if (k !== 'surprised' && k !== 'blink') v *= 1 - this.shock * 0.8;
      a.setExpr(k, Math.min(1, v));
    }
    // 次のフレームのために、表情の目標を少しずつ戻す
    for (const k of Object.keys(this.expr) as Expr[]) this.expr[k] = Math.max(0, this.expr[k] - dt * 3.5);
    this.room.setEnergy(this.energy);
    a.update(dt);
  }

  /** 表情を、少なくともこの値まで上げる(戻りはゆっくり) */
  private target(k: Expr, v: number) {
    this.expr[k] = Math.max(this.expr[k], v);
  }

  private grabMug() {
    this.mugHeld = true;
    this.room.mug.updateMatrixWorld(true);
    this.R.hand.updateMatrixWorld(true);
    const handInv = this.R.hand.matrixWorld.clone().invert();
    const mugM = new THREE.Matrix4().compose(this.room.mug.position, this.room.mug.quaternion, new THREE.Vector3(1, 1, 1));
    this.mugOffset.copy(handInv).multiply(mugM);
  }

  // ---------- IK ----------
  private solveArm(arm: Arm, target: THREE.Vector3) {
    const s = arm.upper.getWorldPosition(V());
    const a = arm.lenA;
    const b = arm.lenB;
    const toT = target.clone().sub(s);
    let d = toT.length();
    const dirT = toT.normalize();
    d = THREE.MathUtils.clamp(d, Math.abs(a - b) + 0.01, (a + b) * 0.999);
    const cosA = (a * a + d * d - b * b) / (2 * a * d);
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    // ひじは下・外・少し後ろへ
    const pole = new THREE.Vector3(arm.s * 0.3, -1, -0.45);
    const perp = pole.sub(dirT.clone().multiplyScalar(pole.dot(dirT))).normalize();
    const elbow = s.clone().addScaledVector(dirT, a * cosA).addScaledVector(perp, a * sinA);
    const wrist = s.clone().addScaledVector(dirT, d);
    aim(arm.upper, arm.lower.position, elbow.clone().sub(s));
    arm.upper.updateMatrixWorld(true);
    aim(arm.lower, arm.hand.position, wrist.sub(elbow));
    arm.lower.updateMatrixWorld(true);
  }

  /** 手の向き。palm = [指の向き, 手の甲と逆(手のひら)の向き]、null ならキーボードの上(指は前、手のひらは下) */
  private orientHand(arm: Arm, palm: [THREE.Vector3, THREE.Vector3] | null) {
    const rootQ = this.a.root.getWorldQuaternion(Q());
    const toWorld = (v: THREE.Vector3) => v.applyQuaternion(Q().setFromAxisAngle(UP, this.baseRotY).invert()).applyQuaternion(rootQ);
    // 指の向き・手のひらの向きは「キャラ基準(キャラが +Z を向く)」で書いてあるので、いまの体の向きへ
    let fingerDir: THREE.Vector3;
    if (palm) fingerDir = toWorld(palm[0].clone().normalize());
    else {
      // キーボードの上: 前腕の流れに沿わせつつ、少し前へ戻す(手首が横に折れないように)
      const fa = arm.hand.getWorldPosition(V()).sub(arm.lower.getWorldPosition(V()));
      fa.y = 0;
      fa.normalize().lerp(toWorld(FWD.clone()), 0.35).normalize();
      fingerDir = fa.add(new THREE.Vector3(0, -0.22, 0)).normalize();
    }
    const palmN = toWorld(palm ? palm[1].clone().normalize() : new THREE.Vector3(arm.s * 0.25, -1, 0.1).normalize());
    // T ポーズの手: 指はキャラの外側(左手ならキャラの左)、手の甲は上。
    // VRM0 は 180 度回して読み込んでいるが、「キャラの左」はどちらでも同じなので、キャラ基準の向きをそのまま使う
    const restX = toWorld(new THREE.Vector3(arm.s, 0, 0));
    const restUp = toWorld(new THREE.Vector3(0, 1, 0));
    // 正規化ボーンは T ポーズで手のワールド回転 = root の回転
    const want = basisQ(fingerDir, palmN.clone().negate());
    const rest = basisQ(restX, restUp);
    const handWorld = want.multiply(rest.invert()).multiply(rootQ);
    // 前腕から見た手の回転
    const lowerW = arm.lower.getWorldQuaternion(Q());
    const local = lowerW.clone().invert().multiply(handWorld);
    // ねじり(前腕の軸まわり)は前腕に任せる。手首だけでひねると皮がつぶれて、ふにゃっと見える
    const axis = arm.hand.position.clone().normalize();
    const { swing, twist } = swingTwist(local, axis);
    arm.lower.quaternion.multiply(twist);
    arm.lower.updateMatrixWorld(true);
    // 手首の曲がりは 55 度まで
    const ang = 2 * Math.acos(Math.min(1, Math.abs(swing.w)));
    const lim = 0.96;
    if (ang > lim) swing.slerp(new THREE.Quaternion(), 1 - lim / ang);
    arm.hand.quaternion.copy(swing);
    arm.hand.updateMatrixWorld(true);
  }

  private curlFingers(arm: Arm, base: number) {
    const f = this.a.flip;
    const s = arm.s;
    (['Index', 'Middle', 'Ring', 'Little'] as FingerName[]).forEach((n, i) => {
      const extra = arm.pressFinger === n ? arm.press * 0.6 : 0;
      const c = base + i * 0.05 + extra;
      arm.fingers[n].forEach((b, j) => b.rotation.set(0, 0, f * -s * c * (j === 0 ? 0.8 : 1.0)));
    });
    const thumbExtra = arm.pressFinger === 'Thumb' ? arm.press * 0.5 : 0;
    arm.fingers.Thumb.forEach((b, j) => b.rotation.set(0, f * -s * (0.25 + thumbExtra) * (j === 0 ? 0.5 : 1), f * -s * 0.15));
  }

  dispose() {
    this.releaseMug();
  }
}

/** Unity の SmoothDamp と同じ。目標へ、行き過ぎずなめらかに近づく */
function smoothDamp(cur: THREE.Vector3, target: THREE.Vector3, vel: THREE.Vector3, smoothTime: number, dt: number) {
  const omega = 2 / smoothTime;
  const x = omega * dt;
  const e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  const change = cur.clone().sub(target);
  const temp = vel.clone().addScaledVector(change, omega).multiplyScalar(dt);
  vel.addScaledVector(temp, -omega).multiplyScalar(e);
  cur.copy(target).add(change.add(temp).multiplyScalar(e));
}

/** bone の子の向き(childLocal)が、ワールドで worldDir を向くように回す */
function aim(bone: THREE.Object3D, childLocal: THREE.Vector3, worldDir: THREE.Vector3) {
  const parentQ = bone.parent!.getWorldQuaternion(Q()).invert();
  const want = worldDir.clone().applyQuaternion(parentQ).normalize();
  bone.quaternion.setFromUnitVectors(childLocal.clone().normalize(), want);
}

/** q を、axis まわりのねじり(twist)とそれ以外(swing)に分ける。q = twist * swing */
function swingTwist(q: THREE.Quaternion, axis: THREE.Vector3) {
  const p = axis.clone().multiplyScalar(axis.dot(new THREE.Vector3(q.x, q.y, q.z)));
  const twist = new THREE.Quaternion(p.x, p.y, p.z, q.w);
  if (twist.lengthSq() < 1e-9) twist.identity();
  else twist.normalize();
  const swing = twist.clone().invert().multiply(q);
  return { swing, twist };
}

function basisQ(x: THREE.Vector3, upHint: THREE.Vector3) {
  const X = x.clone().normalize();
  const Z = new THREE.Vector3().crossVectors(X, upHint).normalize();
  const Y = new THREE.Vector3().crossVectors(Z, X).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
}

function smoothstep(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** しぐさの入り・抜け(0→1→0) */
function env(t: number, dur: number, fade: number) {
  return smoothstep(0, fade, t) * (1 - smoothstep(dur - fade, dur, t));
}
