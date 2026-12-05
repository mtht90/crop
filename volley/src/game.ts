// 試合の進行・ボール・選手AI・プレイヤー操作
//
// 自分の選手(players[0])は自分で動かす。味方(players[1])と相手2人はAI。
// 移動・ジャンプ(ため)・レシーブ・トス・スパイク(ため)・飛びつき・ブロックを自分で入力し、
// 打つ方向は狙いの印(PCはマウス、スマホは自動)で決める。
import { FootPlant } from './footik';
import * as THREE from 'three';
import {
  COURT, NET_H, BALL_R, G, PG, JUMP_H, REACH, WIN_POINTS,
  side, timeToHeight, posAt, arcTo, shotTo, heightAtNet, rand, clamp,
} from './rules';
import { Animator, type PoseName, type Mask, type Rig } from './rig';
import type { ClipName } from './motion';
import type { World } from './world';
import type { Btn } from './input';
import type { Audio } from './audio';
import type { Passive } from './roster';
import { Fx } from './fx';

export interface Skill {
  react: number; speed: number; passErr: number; spikeQ: [number, number];
  blockProb: number; serveFault: number; hitProb: number; reach: number;
}
export const SKILLS: Record<'easy' | 'normal' | 'hard' | 'mate' | 'mateHard', Skill> = {
  easy: { react: 0.3, speed: 5.2, passErr: 1.2, spikeQ: [0.35, 0.75], blockProb: 0.3, serveFault: 0.09, hitProb: 0.86, reach: 0.95 },
  normal: { react: 0.19, speed: 5.9, passErr: 0.8, spikeQ: [0.5, 0.92], blockProb: 0.45, serveFault: 0.06, hitProb: 0.93, reach: 1.05 },
  hard: { react: 0.07, speed: 7.0, passErr: 0.35, spikeQ: [0.75, 1.0], blockProb: 0.68, serveFault: 0.025, hitProb: 0.985, reach: 1.25 },
  mate: { react: 0.12, speed: 6.2, passErr: 0.45, spikeQ: [0.55, 0.95], blockProb: 0.5, serveFault: 0.04, hitProb: 0.97, reach: 1.1 },
  // 「つよい」のときの味方(相手と同じくらい)
  mateHard: { react: 0.07, speed: 7.0, passErr: 0.3, spikeQ: [0.75, 1.0], blockProb: 0.66, serveFault: 0.025, hitProb: 0.985, reach: 1.25 },
};

// 操作の入力(人の Input と、開発用の自動操作が同じ形を持つ)
export interface Ctl {
  move: { x: number; y: number };
  sprint: boolean;
  touchMode: boolean;
  poll(): void;
  pressed(k: Btn): boolean;
  released(k: Btn): boolean;
  held(k: Btn): boolean;
  takeAimDelta(): { x: number; y: number };
  clear(): void;
}

type Kind = 'bump' | 'set' | 'spike' | 'over';
export type Grade = 'perfect' | 'nice' | 'good' | 'early' | 'late';
// タイミングの判定の幅(秒): 輪が閉じる瞬間からのずれ
export const WIN = { perfect: 0.03, nice: 0.075, good: 0.13 };
export const WIN_SPIKE = { perfect: 0.035, nice: 0.08, good: 0.14 };
const isGood = (g: Grade) => g === 'perfect' || g === 'nice';
type Play = 'quick' | 'open' | 'back' | 'feint';
const PLAY_NAME: Record<Play, string> = { quick: 'クイック', open: 'オープン', back: 'バック', feint: 'フェイント' };
type Role = 'none' | 'setter' | 'approach' | 'block' | 'back' | 'cover' | 'base';
const SPIKE_H = REACH + JUMP_H - 0.08;
const PASS_H = 0.95; // レシーブ: 腕に当たる高さ
const SET_H = 2.05; // トス: 頭の上
const SERVE_H = 2.55; // CPUがサーブを打つ高さ

// 人の操作の数値
const RUN = 5.2, SPRINT = 7.4;
const LOCO = new Set(['walk', 'jog', 'sprint', 'loco']);
// レシーブの腕: 球の高さで変える(顔の高さで腕が下を向いていると、顔で受けて見える)
function bumpPose(y: number): PoseName { return y > 1.25 ? 'bumpHigh' : y < 0.7 ? 'bumpLow' : 'bump'; }
// 骨の位置から床までに空けておく厚み(m): 頭・胸は体の厚みぶん
const FLOOR_MARGIN: [string, number][] = [
  ['head', 0.15], ['neck', 0.12], ['chest', 0.13], ['spine', 0.13], ['hips', 0.13],
  ['leftHand', 0.04], ['rightHand', 0.04], ['leftLowerArm', 0.05], ['rightLowerArm', 0.05],
  ['leftLowerLeg', 0.07], ['rightLowerLeg', 0.07], ['leftFoot', 0.04], ['rightFoot', 0.04],
];
const STAM_RUN = 0.25, STAM_REGEN = 0.18, DIVE_COST = 0.4;
const CHARGE_FULL = 0.55; // ジャンプのため(秒)
const BAM_FROM = 0.72, BAM_TO = 0.95; // この間で離すと大ジャンプ(スタミナ満タンのとき)
const ARM = 0.34; // 押してから当たりを待つ時間
const SPIKE_REACH = 0.88;

function vibrate(ms: number) {
  try { navigator.vibrate?.(ms); } catch { /* 使えない端末 */ }
}

class Player {
  pos = new THREE.Vector3(); // x,z は床、y はジャンプの高さ
  vel = new THREE.Vector3();
  facing = 0;
  airborne = false;
  role: Role = 'base';
  roleTarget = new THREE.Vector3();
  reactUntil = 0;
  jumpAt: number | null = null;
  minD = 99;
  // 動き
  actPose: PoseName | null = null;
  actMask: Mask = 'upper';
  actT = 0;
  landT = 0;
  spikeDone = false;
  celebrate: ClipName = 'yes';
  leanF = 0; leanS = 0; // 体の傾き(前後・左右)
  gait: 0 | 1 | 2 | 3 = 0; // 0 構え / 1 歩き / 2 小走り / 3 全力(境目で行ったり来たりしないよう、上げ下げで境目をずらす)
  back = false; // 後ろ向きに進んでいる
  wantSp = 0; wantX = 0; wantZ = 0;
  sideK = 0;
  // 見た目の体の向き(facing からのずれ)。走るときは体ごと進む方向へ向け、胸から上は facing へひねり戻す
  bodyOff = 0; bodyOffT = 0; locoRel = 0; locoRelT = 0;
  gf = 0; // 歩き〜全力の混ぜ具合(0〜3、なめらかに)
  visYaw: number | null = null; // 画面に出す体の向き(facing + bodyOff へ、回る速さに上限を付けて追う)
  feet: FootPlant | null = null; // 出そうとしている速さ(足の運びを先に切り替える)
  lift = 0; // 床にめり込まないよう持ち上げている量(なめらかに)
  prevV = new THREE.Vector3();
  anim: Animator;
  ring: THREE.Mesh;
  jumpV: number;
  apexT: number;
  constructor(public id: number, public team: 0 | 1, public rig: Rig, public skill: Skill, ring: THREE.Mesh, public pv: Passive) {
    this.jumpV = Math.sqrt(2 * PG * (JUMP_H + (pv.jump ?? 0)));
    this.apexT = this.jumpV / PG;
    this.anim = new Animator(rig);
    this.ring = ring;
  }
  get side() { return side(this.team); }
  // スパイクで手が届く位置(体の少し前)
  hand(out = new THREE.Vector3()) {
    return out.set(this.pos.x + Math.sin(this.facing) * 0.2, this.pos.y + REACH, this.pos.z + Math.cos(this.facing) * 0.2);
  }
  get spikeH() { return SPIKE_H + (this.pv.jump ?? 0); }
  act(p: PoseName, t: number, mask: Mask = 'upper') { this.actPose = p; this.actT = t; this.actMask = mask; }
}

// 自分の選手の、入力まわりの状態
class HumanState {
  stamina = 1;
  charge: number | null = null; // ジャンプのため
  spikeHold: number | null = null; // 空中でスパイクのため
  spikeCommit: number | null = null; // 少し早く離した → 一番近づいた所で打つ
  swung = false;
  spikeErr: number | null = null; // スパイクを離した時の、一番近づく瞬間とのずれ(+ 早い)
  passT: number | null = null; // ボールが手の一番近くを過ぎた時刻
  errHit: number | null = null; errSet: number | null = null; // 押した時の、輪が閉じる瞬間とのずれ(+ 早い)
  armHit = -99; pressHit = -99;
  armSet = -99; pressSet = -99; setHold = 0;
  touchCD = -99;
  diveT = 0; lieT = 0; lieLen = 0;
  sprinting = false;
  blockHeld = false;
  lastD = 99;
}

export interface GameEvents {
  popup(text: string, cls?: string): void;
  judge(g: Grade, at: THREE.Vector3): void;
  score(s: [number, number], serveTeam: number): void;
  over(win: boolean, s: [number, number]): void;
}

type Phase = 'intro' | 'serve' | 'toss' | 'rally' | 'dead' | 'over';
export type AimKind = 'bump' | 'set' | 'spike' | 'serve';

export class Game {
  players: Player[] = [];
  ball = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), prevY: 0, spin: 0 };
  phase: Phase = 'intro';
  phaseT = 0;
  now = 0;
  score: [number, number] = [0, 0];
  serveTeam: 0 | 1 = 0;
  serverIdx = [0, 1];
  server: Player | null = null;
  touches = 0;
  lastTeam: 0 | 1 = 0;
  lastToucher: Player | null = null;
  lastKind: Kind | 'serve' | 'block' = 'serve';
  assign: { p: Player; kind: Kind; h: number } | null = null;
  blockedThisFlight = false;
  attacker: Player | null = null; // 今スパイクを打とうとしている選手
  tossHitDone = false;
  curPlay: [Play, Play] = ['open', 'open'];
  // 3タッチの出来
  chain: number[] = [];
  chainNice: boolean[] = [];
  goldSet = false; // ジャストのトスを上げた
  log: string[] = [];
  // 自分
  human: Player;
  hs = new HumanState();
  pointerAim: THREE.Vector3 | null = null; // PC: マウスが指す床の位置(main が入れる)
  aimAttack = new THREE.Vector3(6, 0, 0); // スマホ: 攻撃の狙い(相手のいない所へ自動で動く)
  ctl: Ctl;
  // 手ごたえ
  fx: Fx;
  hitstop = 0;
  timeScale = 1;
  shake = 0;
  zoom = 0;
  // 観客の盛り上がり(0..1)と、得点の瞬間の歓声
  excite = 0;
  cheer = 0;
  private rallyLen = 0;
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();
  private aimV = new THREE.Vector3();
  private winnerCache: 0 | 1 = 0;
  private reassignT = 0;
  private wantToss = false;

  constructor(
    private world: World,
    rigs: Rig[],
    oppSkill: Skill,
    mateSkill: Skill,
    passives: Passive[],
    input: Ctl,
    private audio: Audio,
    private ev: GameEvents,
  ) {
    this.ctl = input;
    rigs.forEach((rig, i) => {
      const team = (i < 2 ? 0 : 1) as 0 | 1;
      const ring = world.rings[team].clone();
      ring.material = (ring.material as THREE.Material).clone();
      ring.rotation.x = -Math.PI / 2;
      world.scene.add(ring);
      world.scene.add(rig.root);
      const p = new Player(i, team, rig, team === 0 ? mateSkill : oppSkill, ring, passives[i] ?? { name: '', desc: '' });
      if (rig.vrm?.lookAt) rig.vrm.lookAt.target = world.ball;
      this.players.push(p);
    });
    this.human = this.players[0];
    this.fx = new Fx(world.scene);
    this.setupServe(true);
    this.phase = 'intro';
    this.phaseT = 0;
    ev.score(this.score, this.serveTeam);
  }

  dispose() {
    this.fx.dispose();
    for (const p of this.players) {
      this.world.scene.remove(p.rig.root);
      this.world.scene.remove(p.ring);
    }
  }

  team(t: number) { return this.players.filter((p) => p.team === t); }
  mate(p: Player) { return this.players.find((q) => q.team === p.team && q !== p)!; }
  isHuman(p: Player) { return p === this.human; }

  // ---------------- サーブ ----------------
  private setupServe(first = false) {
    const st = this.serveTeam;
    const s = side(st);
    const servers = this.team(st);
    const server = servers[this.serverIdx[st]];
    const partner = this.mate(server);
    const zs = first ? 1.5 : rand(-2, 2);
    server.pos.set(s * 9.8, 0, zs);
    partner.pos.set(s * 2.2, 0, -zs * 0.6);
    const rt = (1 - st) as 0 | 1;
    const rs = side(rt);
    const recv = this.team(rt);
    recv[0].pos.set(rs * 6, 0, 2.1);
    recv[1].pos.set(rs * 6, 0, -2.1);
    for (const p of this.players) {
      p.vel.set(0, 0, 0);
      p.airborne = false;
      p.jumpAt = null;
      p.role = 'base';
      p.roleTarget.copy(p.pos);
      p.facing = p.side < 0 ? Math.PI / 2 : -Math.PI / 2;
      p.actT = 0;
    }
    const keepStam = this.hs.stamina;
    this.hs = new HumanState();
    this.hs.stamina = Math.max(keepStam, 0.6);
    this.server = server;
    this.assign = null;
    this.attacker = null;
    this.touches = 0;
    this.blockedThisFlight = false;
    this.tossHitDone = false;
    this.lastTeam = st;
    this.lastToucher = null;
    this.chain = [];
    this.chainNice = []; this.goldSet = false;
    this.ball.spin = 0;
    this.ctl.clear();
    this.holdBall();
    this.phase = 'serve';
    this.phaseT = 0;
  }

  private holdBall() {
    const s = this.server!;
    this.ball.pos.set(s.pos.x - s.side * 0.35, 1.25, s.pos.z + 0.15);
    this.ball.vel.set(0, 0, 0);
    this.ball.prevY = this.ball.pos.y;
  }

  private toss() {
    const s = this.server!;
    const human = this.isHuman(s);
    this.ball.pos.set(s.pos.x - s.side * (human ? 0.45 : 0.3), 1.5, s.pos.z + 0.1);
    // 自分のトスは少し前へ(走り込んでジャンプサーブも打てる)
    this.ball.vel.set(-s.side * (human ? 0.35 : 0.25), human ? 5.6 : 5.3, 0);
    this.phase = 'toss';
    this.phaseT = 0;
    s.act('serveToss', 1.0);
    this.audio.play('set', 0.35, 1.3);
  }

  // CPU のサーブ
  private serveHit(q: number) {
    const s = this.server!;
    const rs = -s.side;
    const g = this.findGap(1 - s.team, 3.5, 8.2);
    let tx = g.x, tz = g.z;
    const err = (1 - q) * 1.4;
    tx += rand(-err, err);
    tz += rand(-err, err);
    let fault = false;
    if (Math.random() < s.skill.serveFault) fault = true;
    if (fault) {
      if (Math.random() < 0.5) tx = rs * rand(9.6, 11);
      else tx = rs * 1.0;
    }
    const sq = clamp(q + (s.pv.serve ?? 0), 0, 1.2);
    this.ball.vel.copy(this.solveClear(this.ball.pos, tx, tz, 9.5 + 5.5 * sq, !fault || Math.abs(tx) > 9));
    s.anim.playUpper('throw', { at: 0.2, speed: 1.4, end: 0.8 });
    this.hitSound(q, true);
    this.impact(s.team, 0.4 + 0.4 * q, 0.02);
    this.serveDone(s);
  }

  private serveDone(s: Player) {
    this.lastTeam = s.team;
    this.lastToucher = s;
    this.lastKind = 'serve';
    this.touches = 0;
    this.blockedThisFlight = false;
    this.tossHitDone = true;
    this.phase = 'rally';
    this.phaseT = 0;
    this.assignReceive((1 - s.team) as 0 | 1);
    this.sendCover(s.team as 0 | 1);
  }

  private solveClear(from: THREE.Vector3, tx: number, tz: number, vh: number, mustClear: boolean) {
    const v = shotTo(from, tx, 0, tz, vh, new THREE.Vector3());
    if (!mustClear) return v;
    for (let i = 0; i < 8; i++) {
      const hn = heightAtNet(from, v);
      if (hn === null || hn > NET_H + 0.25) break;
      vh *= 0.85;
      shotTo(from, tx, 0, tz, vh, v);
    }
    return v;
  }

  private findGap(team: number, minD: number, maxD: number) {
    const s = side(team);
    const opp = this.team(team);
    let best = { x: s * 5, z: 0 }, bestScore = -1;
    for (let i = 0; i < 24; i++) {
      const x = s * rand(minD, maxD), z = rand(-3.8, 3.8);
      const d = Math.min(...opp.map((p) => Math.hypot(p.pos.x - x, p.pos.z - z)));
      const sc = d + rand(0, 1.2);
      if (sc > bestScore) { bestScore = sc; best = { x, z }; }
    }
    return best;
  }

  // ---------------- 役割の割り当て ----------------
  predict(h: number) {
    const b = this.ball;
    const t = timeToHeight(b.pos.y, b.vel.y, h);
    if (t === null) return null;
    return { t, p: posAt(b.pos, b.vel, t, new THREE.Vector3()) };
  }

  // 自分のチームで、どちらが拾うか(人が近ければ人に任せ、味方は手を出さない)
  private pickTeam0Receiver(at: THREE.Vector3, current: Player | null) {
    const h = this.human, m = this.mate(h);
    const dh = Math.hypot(h.pos.x - at.x, h.pos.z - at.z);
    const dm = Math.hypot(m.pos.x - at.x, m.pos.z - at.z) + (m.airborne || m.role === 'block' ? 4 : 0);
    const humanBusy = h.airborne || this.hs.lieT > 0;
    const bias = current === m ? -0.4 : current === h ? 0.4 : 0; // 行ったり来たりしない
    if (humanBusy) return m;
    if (dm + 0.8 + bias < dh || (dh > 3 + bias && dm < dh)) return m;
    return h;
  }

  private assignReceive(team: 0 | 1, react = true) {
    const pr = this.predict(PASS_H) ?? this.predict(0.2);
    const ps = this.team(team);
    const at = pr?.p ?? this.ball.pos;
    let recv = ps[0];
    if (team === 0) {
      recv = this.pickTeam0Receiver(at, null);
    } else {
      let best = 1e9;
      for (const p of ps) {
        const d = Math.hypot(p.pos.x - at.x, p.pos.z - at.z) + (p.role === 'block' || p.airborne ? 4 : 0);
        if (d < best) { best = d; recv = p; }
      }
    }
    this.assign = { p: recv, kind: 'bump', h: PASS_H };
    const other = this.mate(recv);
    const s = side(team);
    const blocking = other.role === 'block' && other.airborne;
    if (!blocking) {
      other.role = 'setter';
      other.roleTarget.set(s * 1.0, 0, 0.4);
    }
    recv.role = 'none';
    for (const p of ps) {
      if (!p.airborne) p.jumpAt = null;
      if (react) p.reactUntil = this.now + p.skill.react;
    }
    if (team === 0) {
      this.chain = [];
      this.chainNice = []; this.goldSet = false;
    }
  }

  // 相手の球が飛んでくる間、人と味方のどちらが拾うかを見直す
  private refreshTeam0Receive(dt: number) {
    const a = this.assign;
    if (!a || a.p.team !== 0 || a.kind !== 'bump' || this.phase !== 'rally') return;
    if (this.lastTeam === 0 && this.lastKind !== 'block') return;
    this.reassignT -= dt;
    if (this.reassignT > 0) return;
    this.reassignT = 0.1;
    const pr = this.predict(PASS_H);
    if (!pr || pr.t < 0.4) return;
    const r = this.pickTeam0Receiver(pr.p, a.p);
    if (r === a.p) return;
    const other = this.mate(r);
    this.assign = { p: r, kind: 'bump', h: PASS_H };
    r.role = 'none';
    if (!(other.role === 'block' && other.airborne)) {
      other.role = 'setter';
      other.roleTarget.set(-1.0, 0, 0.4);
    }
  }

  private sendCover(team: 0 | 1) {
    const s = side(team);
    for (const p of this.team(team)) {
      p.role = 'cover';
      p.roleTarget.set(s * 5.6, 0, p.pos.z > 0 ? 2.0 : -2.0);
      p.jumpAt = null;
    }
    const [a, b] = this.team(team);
    if (Math.sign(a.roleTarget.z) === Math.sign(b.roleTarget.z)) b.roleTarget.z *= -1;
  }

  // ---------------- CPU が打つ ----------------
  private hit(p: Player, kind: Kind, q: number, dive = false) {
    if (import.meta.env.DEV) this.log.push(`${this.now.toFixed(1)} hit p${p.id} ${kind} q=${q.toFixed(2)} y=${this.ball.pos.y.toFixed(2)}`);
    const b = this.ball;
    const s = p.side;
    const sameTeam = this.lastTeam === p.team && this.lastKind !== 'serve' && this.lastKind !== 'block';
    this.touches = sameTeam ? this.touches + 1 : 1;
    this.lastTeam = p.team;
    this.lastToucher = p;
    this.blockedThisFlight = false;
    b.spin = 0;
    const incoming = Math.hypot(b.vel.x, b.vel.z);
    const v = new THREE.Vector3();

    if (kind === 'bump' && this.touches >= 2) kind = this.touches === 2 ? 'set' : 'over';
    if (kind === 'set' && this.touches >= 3) kind = 'over';

    if (kind === 'bump') {
      // レシーブ → セッターの位置へ(人がセッターなら、人の前のネット寄り)
      const setter = this.mate(p);
      const e = (1 - q) * 2.0 * p.skill.passErr + Math.max(0, incoming - 13) * 0.06;
      let tx = s * 1.1 + rand(-e, e) * 0.8, tz = 0.4 + rand(-e, e);
      if (this.isHuman(setter)) {
        tx = s * 1.6 + rand(-e, e) * 0.6;
        tz = clamp(setter.pos.z, -2.6, 2.6) * 0.7 + rand(-e, e);
      }
      if (q < 0.25 && Math.random() < 0.35) { tx = s * rand(2, 7); tz = rand(-5, 5); } // はじいた
      tx = s > 0 ? Math.max(tx, 0.4) : Math.min(tx, -0.4);
      arcTo(b.pos, tx, SET_H, tz, 4.3 + rand(-0.3, 0.3) * (1 - q), v);
      p.act(dive ? 'dive' : bumpPose(b.pos.y), dive ? 0.9 : 0.5, dive ? 'full' : 'upper');
      b.vel.copy(v);
      this.lastKind = 'bump';
      if (p.team === 0) { this.chain.push(q); this.chainNice.push(q >= 0.8); }
      this.assign = { p: setter, kind: 'set', h: SET_H };
      const pr = this.predict(SET_H);
      if (!pr || pr.p.y < SET_H - 0.1) this.assign.h = PASS_H;
      setter.reactUntil = this.now + setter.skill.react * 0.5;
      const play = p.team === 0 ? 'open' : this.aiPlay();
      this.curPlay[p.team] = play;
      p.role = 'approach';
      p.roleTarget.set(s * (play === 'back' ? 4.8 : play === 'quick' ? 2.4 : 3.8), 0, clamp(p.pos.z, -3, 3));
      if (Math.abs(p.roleTarget.z) < 1.2) p.roleTarget.z = p.pos.z >= 0 ? 2.2 : -2.2;
      if (play === 'quick') p.roleTarget.z = clamp(p.roleTarget.z, -1.6, 1.6);
      setter.role = 'none';
      this.hitSound(q * 0.6, false);
      this.impact(p.team, 0.2 + 0.2 * q, 0);
    } else if (kind === 'set') {
      // トス → アタッカーへ
      const atk = this.mate(p);
      const play = this.curPlay[p.team];
      const e = (1 - q) * 1.5 * p.skill.passErr * (1 - (p.pv.set ?? 0));
      let tz: number, tx: number, apex: number;
      if (this.isHuman(atk)) {
        // 人へのトス: 人の前のネット寄りへ、いつも同じ高さで(タイミングを読みやすく)
        tz = clamp(atk.pos.z, -3.4, 3.4) + rand(-e, e) * 0.6;
        tx = s * (1.3 + rand(0, e * 0.4));
        apex = 4.6 + rand(-1, 1) * e * 0.4;
        if (p.team === 0) { this.chain.push(q); this.chainNice.push(q >= 0.75); }
      } else {
        tz = clamp(atk.role === 'approach' ? atk.roleTarget.z : atk.pos.z, -3.4, 3.4) + rand(-e, e);
        tx = s * (0.9 + rand(0, e * 0.6));
        apex = 4.7 + rand(-1, 1) * e * 0.7;
        if (play === 'quick') { tx = s * (0.8 + rand(0, e * 0.4)); tz = clamp(tz, -1.8, 1.8); apex = atk.spikeH + 0.45 + rand(0, e * 0.4); }
        if (play === 'back') { tx = s * (3.7 + rand(0, e * 0.5)); apex = 4.5 + rand(-1, 1) * e * 0.6; }
      }
      arcTo(b.pos, tx, atk.spikeH, tz, apex, v);
      p.act('set', 0.5);
      this.audio.play('set', 0.7 + 0.3 * q, 0.95 + 0.1 * q);
      b.vel.copy(v);
      this.lastKind = 'set';
      this.assign = { p: atk, kind: 'spike', h: atk.spikeH };
      this.attacker = atk;
      atk.role = 'none';
      atk.spikeDone = false;
      atk.reactUntil = this.now;
      atk.minD = 99;
      p.role = 'cover';
      p.roleTarget.set(s * 3.5, 0, -Math.sign(tz || 1) * 1.5);
      const pr = this.predict(atk.spikeH);
      if (pr && !this.isHuman(atk)) atk.jumpAt = this.now + pr.t - atk.apexT - rand(0, 0.04);
      this.setupBlock((1 - p.team) as 0 | 1, pr?.p.z ?? tz, play);
      if (p.team === 1 && play !== 'open') this.ev.popup(`相手: ${PLAY_NAME[play]}`, 'ok');
      this.impact(p.team, 0.2 + 0.15 * q, 0);
    } else if (kind === 'spike') {
      const g = this.findGap(1 - p.team, 1.5, 8.3);
      let tx = g.x, tz = g.z;
      const e = (1 - q) * 1.4;
      tx += rand(-e, e); tz += rand(-e, e) * 0.7;
      const low = b.pos.y < NET_H + 0.2;
      const pw = clamp(q + (p.pv.power ?? 0), 0, 1.25);
      const feint = this.curPlay[p.team] === 'feint';
      if (feint) {
        arcTo(b.pos, -s * rand(1.0, 2.4), 0, rand(-3.5, 3.5), Math.max(b.pos.y, NET_H) + 0.8, v);
        this.ev.popup('フェイント!', p.team === 0 ? 'good' : 'bad');
        this.audio.play('bump', 0.6, 1.3);
      } else {
        v.copy(this.solveClear(b.pos, tx, tz, 10.5 + 7.5 * pw, !low && q > 0.25));
        this.hitSound(q, true);
      }
      b.vel.copy(v);
      if (feint) p.act('spikeHit', 0.3); else { p.actT = 0; p.actPose = null; p.anim.playUpper('throw', { at: 0.22, speed: 1.5, end: 0.8 }); }
      p.spikeDone = true;
      this.lastKind = 'spike';
      this.attacker = null;
      this.assignReceive((1 - p.team) as 0 | 1);
      this.sendCover(p.team);
      this.blockPenalty = 0;
      this.impact(p.team, feint ? 0.25 : 0.55 + 0.45 * q, feint ? 0 : 0.035);
      if (!feint) this.fx.resetTrail();
      if (p.team === 1 && q > 0.85 && !feint) this.ev.popup('スパイク!', 'bad');
    } else {
      // つなぐだけ(相手コートへ返す)
      const g = this.findGap(1 - p.team, 4, 8);
      arcTo(b.pos, g.x, 0, g.z + rand(-1, 1) * (1 - q), 4.3, v);
      b.vel.copy(v);
      p.act(b.pos.y > 1.6 ? 'set' : bumpPose(b.pos.y), 0.45);
      this.audio.play('bump', 0.8);
      this.lastKind = 'over';
      this.attacker = null;
      this.assignReceive((1 - p.team) as 0 | 1);
      this.sendCover(p.team);
      this.impact(p.team, 0.2, 0);
    }
  }

  // 打球音: うまいほど高く鋭い音
  private hitSound(q: number, hard: boolean, perfect = false) {
    if (hard) {
      this.audio.play('spike', 0.55 + 0.45 * q, 0.85 + 0.25 * q);
      if (q > 0.95) this.audio.play('spike', 0.5, 1.45);
      if (perfect) this.audio.play('thud', 0.8, 0.7);
    } else {
      this.audio.play('bump', 0.6 + 0.4 * q, 0.9 + 0.2 * q);
    }
  }

  private aiPlay(): Play {
    const r = Math.random();
    return r < 0.25 ? 'quick' : r < 0.65 ? 'open' : r < 0.85 ? 'back' : 'feint';
  }

  blockPenalty = 0;
  private setupBlock(team: 0 | 1, z: number, play: Play) {
    this.blockPenalty = play === 'quick' ? 0.3 : play === 'back' ? 0.2 : 0;
    const s = side(team);
    const ps = this.team(team);
    const blocker = Math.abs(ps[0].pos.x) < Math.abs(ps[1].pos.x) ? ps[0] : ps[1];
    const back = this.mate(blocker);
    blocker.role = 'block';
    blocker.roleTarget.set(s * 0.55, 0, clamp(z, -4, 4));
    blocker.jumpAt = null;
    back.role = 'back';
    back.roleTarget.set(s * 5.8, 0, -clamp(z, -3, 3) * 0.4);
    if (team !== 0) blocker.reactUntil = this.now + blocker.skill.react * 0.6 + (play === 'quick' ? 0.25 : 0);
  }

  // 当たった瞬間の手ごたえ(止め・ゆれ・光・振動)
  private impact(team: 0 | 1, strength: number, stop: number, perfect = false, mine = false) {
    this.hitstop = Math.max(this.hitstop, stop);
    this.shake = Math.max(this.shake, strength * (mine ? 0.32 : 0.18));
    this.excite = Math.min(1, this.excite + strength * 0.06);
    if (perfect) this.cheer = Math.max(this.cheer, 0.6);
    const color = perfect ? 0xffd24a : team === 0 ? 0x5ad1ff : 0xff6a5a;
    this.fx.burst(this.ball.pos, strength, color);
    if (mine) vibrate(Math.round(8 + strength * 30));
  }

  private judge(p: Player, g: Grade) {
    this.ev.judge(g, this.tmp2.set(p.pos.x, p.pos.y + 2.0, p.pos.z));
  }

  // ---------------- ラリーの終わり ----------------
  private endRally(winner: 0 | 1, reason: string) {
    if (this.phase === 'dead' || this.phase === 'over') return;
    if (import.meta.env.DEV) {
      const a = this.assign;
      this.log.push(`${this.now.toFixed(1)} END winner=${winner} ${reason} assign=${a ? 'p' + a.p.id + ':' + a.kind : '-'} touches=${this.touches} last=p${this.lastToucher?.id}:${this.lastKind} ball=${this.ball.pos.x.toFixed(1)},${this.ball.pos.z.toFixed(1)}`);
    }
    this.phase = 'dead';
    this.phaseT = 0;
    this.cheer = Math.min(1, 0.55 + this.rallyLen * 0.08 + this.excite * 0.3);
    this.rallyLen = 0;
    this.score[winner]++;
    this.winnerCache = winner;
    this.audio.play('whistle', 0.5);
    if (winner === 0) this.audio.play('applause', 0.7);
    this.ev.popup(reason, winner === 0 ? 'good' : 'bad');
    this.ev.score(this.score, winner);
    this.assign = null;
    this.attacker = null;
    for (const p of this.players) {
      p.jumpAt = null;
      p.actT = 0;
      p.celebrate = Math.random() < 0.5 ? 'yes' : 'dance';
      this.expr(p, p.team === winner ? 'happy' : 'sad');
    }
    if (winner !== this.serveTeam) {
      this.serveTeam = winner;
      this.serverIdx[winner] = (this.serverIdx[winner] + 1) % 2;
    }
  }

  private expr(p: Player, e: 'happy' | 'sad' | 'neutral') {
    const em = p.rig.vrm?.expressionManager;
    if (!em) return;
    for (const n of ['happy', 'sad', 'relaxed']) em.setValue(n, 0);
    if (e !== 'neutral') em.setValue(e, 0.8);
  }

  // ================= 自分の操作 =================
  // 今のタッチ数(自分のチームが何回触ったか)
  private ourTouches() {
    return this.lastTeam === 0 && this.lastKind !== 'serve' && this.lastKind !== 'block' ? this.touches : 0;
  }

  // 狙い: PC はマウス、スマホは場面に合わせた所(攻撃は aimAttack)
  aimFor(kind: AimKind, out = this.aimV) {
    if (this.pointerAim) {
      out.copy(this.pointerAim);
      out.x = clamp(out.x, -11, 12);
      out.z = clamp(out.z, -6.5, 6.5);
      return out;
    }
    const m = this.mate(this.human);
    const t = this.ourTouches();
    if (kind === 'bump') {
      if (t === 0) return out.set(-1.3, 0, clamp(m.pos.z * 0.4, -1.5, 1.5));
      if (t === 1) return out.set(-1.6, 0, clamp(m.pos.z, -3, 3));
    }
    if (kind === 'set' && t <= 1) return out.set(-1.5, 0, clamp(m.pos.z, -3.2, 3.2));
    return out.copy(this.aimAttack);
  }

  // スマホの自動の狙い: 相手コートで、相手2人から一番離れた所(奥・サイド寄りを少し好む)
  private autoAimT = 0;
  private autoGoal = new THREE.Vector3(6, 0, 0);
  private updateAutoAim(dt: number) {
    this.autoAimT -= dt;
    if (this.autoAimT <= 0) {
      this.autoAimT = 0.2;
      const opp = this.players.filter((p) => p.team === 1);
      let best = -1e9;
      for (let x = 2; x <= 8.01; x += 1) {
        for (let z = -4; z <= 4.01; z += 1) {
          let dmin = 99;
          for (const o of opp) {
            // 動いている相手は、少し先の位置で考える
            const ox = o.pos.x + o.vel.x * 0.3, oz = o.pos.z + o.vel.z * 0.3;
            dmin = Math.min(dmin, Math.hypot(x - ox, z - oz));
          }
          const sc = Math.min(dmin, 4.5) + x * 0.06 + Math.abs(z) * 0.05
            - Math.hypot(x - this.autoGoal.x, z - this.autoGoal.z) * 0.12; // ころころ変えない
          if (sc > best) { best = sc; this.tmp.set(x, 0, z); }
        }
      }
      this.autoGoal.copy(this.tmp);
    }
    const k = 1 - Math.exp(-5 * dt);
    this.aimAttack.x += (this.autoGoal.x - this.aimAttack.x) * k;
    this.aimAttack.z += (this.autoGoal.z - this.aimAttack.z) * k;
  }

  // 今の場面の狙いの種類(印の表示用)
  aimKindNow(): AimKind {
    const h = this.human;
    if (this.server === h && (this.phase === 'serve' || this.phase === 'toss')) return 'serve';
    if (h.airborne) return 'spike';
    if (this.hs.armSet > this.now) return 'set';
    return 'bump';
  }

  // ボタンの表示(スマホ)
  labels() {
    const h = this.human;
    const serving = this.server === h && (this.phase === 'serve' || this.phase === 'toss');
    return {
      hit: serving && !h.airborne ? 'サーブ' : h.airborne ? 'スパイク' : 'レシーブ',
      dive: h.airborne ? 'ブロック' : 'ダイブ',
    };
  }

  // ジャストタイミングまでの時間(ボールの周りの輪が縮んで重なる瞬間 = 押すとき)
  timing(): { t: number; kind: 'hit' | 'set' | 'jump' | 'spike' | 'serve' | 'dive' } | null {
    const h = this.human, b = this.ball, hs = this.hs;
    if (this.now < hs.touchCD || hs.diveT > 0 || hs.lieT > 0) return null;
    if (this.phase === 'toss' && this.server === h) {
      if (h.airborne) {
        if (hs.swung) return null;
        const cl = this.closest(h);
        return cl.d < 1.0 ? { t: cl.t, kind: 'spike' } : null;
      }
      const t = timeToHeight(b.pos.y, b.vel.y, 2.35);
      return t !== null && t < 1.2 ? { t: t - 0.05, kind: 'serve' } : null;
    }
    if (this.phase !== 'rally' || b.pos.x > 0.4 && b.vel.x > 0) return null;
    if (h.airborne) {
      if (hs.swung) return null;
      const cl = this.closest(h);
      return cl.d < 1.0 ? { t: cl.t, kind: 'spike' } : null;
    }
    const near = (p: THREE.Vector3, r: number) => p.x < 0.35 && Math.hypot(p.x - h.pos.x, p.z - h.pos.z) < r;
    // 自分が打つ番: ジャンプの踏み切り(頂点でボールに届く時刻から逆算)
    if (this.attacker === h || (this.ourTouches() === 2 && this.lastToucher !== h)) {
      const pr = this.predict(2.8);
      if (pr && near(pr.p, 2.6)) {
        const apexT = Math.sqrt(2 * PG * (0.6 + (h.pv.jump ?? 0))) / PG;
        const t = pr.t - apexT;
        if (t > -0.12) return { t, kind: 'jump' };
      }
    }
    const dc = this.diveChance();
    if (dc) return { t: dc.t, kind: 'dive' };
    const setter = this.ourTouches() === 1 && this.lastToucher !== h;
    const pr = this.predict(setter ? 2.15 : PASS_H);
    if (!pr || !near(pr.p, 1.9)) return null;
    return { t: pr.t - 0.05, kind: setter ? 'set' : 'hit' };
  }

  // 今押せば当たりそうなボタン(スマホのボタンを光らせる)
  // 走っても届かないが、飛びつけば届く低い球(レシーブを押すと自動でダイブ)
  diveChance(): { t: number } | null {
    const h = this.human, b = this.ball, hs = this.hs;
    if (this.phase !== 'rally' || h.airborne || hs.diveT > 0 || hs.lieT > 0 || this.now < hs.touchCD) return null;
    if (b.pos.x > 0.4 && b.vel.x > 0) return null;
    if (this.lastToucher === h && this.lastTeam === 0 && this.lastKind !== 'block' && this.lastKind !== 'serve') return null;
    const pr = this.predict(0.45);
    if (!pr || pr.p.x > 0.3 || pr.t > 1.0) return null;
    const d = Math.hypot(pr.p.x - h.pos.x, pr.p.z - h.pos.z);
    const reach = 1.05 + (h.pv.dig ?? 0);
    // 走って間に合う球はふつうに取る。間に合わない(走れる距離 + 腕の届く所 より遠い)なら飛びつく。最大 5m
    const runCan = RUN * 0.75 * Math.max(0, pr.t - 0.25);
    if (d <= reach + 0.15 + runCan || d > 5.0) return null;
    const m = this.mate(h);
    if (!m.airborne && Math.hypot(pr.p.x - m.pos.x, pr.p.z - m.pos.z) < Math.min(d, 1.3)) return null; // 味方が取れる
    return { t: pr.t - 0.3 };
  }

  readyHint(): 'hit' | 'set' | null {
    const h = this.human, b = this.ball;
    if (this.phase !== 'rally' || b.pos.x > 0.4 || this.now < this.hs.touchCD) return null;
    if (h.airborne) return !this.hs.swung && h.hand(this.tmp2).distanceTo(b.pos) < 1.3 ? 'hit' : null;
    const dc = this.diveChance();
    if (dc && dc.t < 0.12) return 'hit';
    const d = Math.hypot(b.pos.x - h.pos.x, b.pos.z - h.pos.z);
    if (d > 1.4 || b.vel.y > 0.5) return null;
    const y = b.pos.y;
    if (y > 1.3 && y < 3.0 && this.ourTouches() === 1 && this.lastToucher !== h) return 'set';
    if (y < 1.9) return 'hit';
    return null;
  }

  // ジャンプ・スパイクのため(表示用)
  chargeInfo(): { v: number; bam: boolean; kind: 'jump' | 'spike' } | null {
    const hs = this.hs;
    if (hs.charge !== null) {
      const bamOk = hs.stamina >= 0.98;
      return { v: Math.min(1, hs.charge / CHARGE_FULL), bam: bamOk && hs.charge >= BAM_FROM && hs.charge <= BAM_TO, kind: 'jump' };
    }
    if (hs.spikeHold !== null) return { v: Math.min(1, hs.spikeHold / 0.45), bam: false, kind: 'spike' };
    return null;
  }

  // 毎フレーム: 入力を読む
  private handleInput(realDt: number) {
    const c = this.ctl;
    c.poll();
    const h = this.human, hs = this.hs;
    // スマホ: 攻撃の狙いは自動(相手のいない所へ)
    c.takeAimDelta();
    if (c.touchMode) this.updateAutoAim(realDt);
    const pHit = c.pressed('hit'), pSet = c.pressed('set'), pJump = c.pressed('jump'), pDive = c.pressed('dive');
    c.released('hit'); c.released('set'); c.released('jump'); c.released('dive');
    if (this.phase === 'intro' || this.phase === 'dead' || this.phase === 'over') {
      hs.charge = null;
      hs.spikeHold = null;
      return;
    }
    const busy = hs.diveT > 0 || hs.lieT > 0;
    const serving = this.server === h && this.phase === 'serve';

    // サーブのトス
    if (serving) {
      if (pHit) this.wantToss = true;
      if (this.wantToss && this.phaseT > 0.3) { this.wantToss = false; this.toss(); }
      return;
    }
    this.wantToss = false;

    // ジャンプ(押してため、離して跳ぶ)
    if (pJump && !h.airborne && !busy && h.landT <= 0.12) hs.charge = 0;
    if (hs.charge !== null) {
      if (busy || h.airborne) hs.charge = null;
      else if (c.held('jump')) hs.charge += realDt;
      else { this.humanJump(hs.charge); hs.charge = null; }
    }

    // 左クリック: 地上ならレシーブ(サーブ)、空中ならスパイクのため
    if (pHit && !busy) {
      if (h.airborne) {
        if (!hs.swung && hs.spikeHold === null) hs.spikeHold = 0;
      } else if ((this.diveChance()?.t ?? 9) < 0.6) {
        this.humanDive();
      } else {
        const tm = this.timing();
        hs.errHit = tm && (tm.kind === 'hit' || tm.kind === 'serve') ? tm.t : null;
        hs.armHit = this.now + ARM;
        hs.pressHit = this.now;
        h.act(bumpPose(this.ball.pos.y - 0.25), 0.3); // 押した少し後に来る高さで構える
      }
    }
    if (hs.spikeHold !== null) {
      if (!h.airborne || hs.swung) hs.spikeHold = null;
      else if (c.held('hit')) hs.spikeHold += realDt;
      else this.releaseSpike();
    }

    // E: トス(長押しで低く速いトス)
    if (pSet && !busy) {
      const tm = this.timing();
      hs.errSet = tm && tm.kind === 'set' ? tm.t : null;
      hs.armSet = this.now + ARM + 0.04;
      hs.pressSet = this.now;
      hs.setHold = 0;
      h.act('set', 0.35);
    }
    if (c.held('set')) hs.setHold += realDt; else hs.setHold = 0;

    // 右クリック: 地上なら飛びつき、空中ならブロック
    if (pDive && !h.airborne && !busy && this.phase === 'rally') this.humanDive();
    hs.blockHeld = h.airborne && c.held('dive');
  }

  private humanJump(charge: number) {
    const h = this.human, hs = this.hs;
    const k = Math.min(1, charge / CHARGE_FULL);
    let height = 0.6 + 0.35 * k + (h.pv.jump ?? 0);
    if (charge >= BAM_FROM && charge <= BAM_TO && hs.stamina >= 0.98) {
      // 大ジャンプ: スタミナを全部使う
      height = 1.32 + (h.pv.jump ?? 0);
      hs.stamina = 0;
      this.ev.popup('BAM!', 'perfect');
      this.fx.burst(this.tmp.set(h.pos.x, 0.1, h.pos.z), 0.6, 0x7dff9a);
      this.audio.play('thud', 0.6, 0.8);
      vibrate(25);
    }
    this.jump(h, height);
    hs.swung = false;
    hs.spikeCommit = null;
    hs.lastD = 99; hs.passT = null; hs.spikeErr = null;
    // 地上から押しっぱなしなら、そのままスパイクのため
    if (this.ctl.held('hit')) hs.spikeHold = 0.1;
  }

  private humanDive() {
    const h = this.human, hs = this.hs;
    const tired = hs.stamina < DIVE_COST;
    hs.stamina = Math.max(0, hs.stamina - DIVE_COST);
    // 落下点へ向かって飛ぶ(落下点が遠い・無いときは移動の向き)
    let dx = 0, dz = 0;
    const pr = this.predict(0.45);
    if (pr && pr.p.x < 0.3 && Math.hypot(pr.p.x - h.pos.x, pr.p.z - h.pos.z) < 5.5) {
      dx = pr.p.x - h.pos.x; dz = pr.p.z - h.pos.z;
    } else {
      dx = this.ctl.move.y; dz = this.ctl.move.x;
      if (Math.hypot(dx, dz) < 0.1) { dx = Math.sin(h.facing); dz = Math.cos(h.facing); }
    }
    const len = Math.hypot(dx, dz) || 1;
    const dist = clamp(len - 0.5, 1.2, 3.6); // 手が届けばいいので、少し手前まで
    hs.diveT = 0.36;
    hs.lieLen = hs.lieT = tired ? 2.0 : 0.6;
    h.vel.set((dx / len) * dist / 0.36, 0, (dz / len) * dist / 0.36);
    h.facing = Math.atan2(dx, dz);
    h.act('dive', hs.diveT + hs.lieT, 'full');
    this.audio.play('thud', 0.35, 1.2);
    if (tired) this.ev.popup('つかれた…', 'bad');
  }

  // 空中でボタンを離した
  private releaseSpike() {
    const h = this.human, hs = this.hs;
    const hold = hs.spikeHold ?? 0;
    hs.spikeHold = null;
    if (hs.swung) return;
    const d = h.hand(this.tmp).distanceTo(this.ball.pos);
    const cl = this.closest(h);
    if (d <= SPIKE_REACH + 0.05 && this.canHumanTouch()) {
      const err = cl.t > 0 ? cl.t : -(this.now - (hs.passT ?? this.now));
      this.humanSpike(hold, err);
      return;
    }
    if (cl.d < SPIKE_REACH && cl.t <= 0.13 && this.canHumanTouch()) { hs.spikeCommit = hold; hs.spikeErr = cl.t; return; } // 少し早い → 来たら打つ
    // 空振り
    hs.swung = true;
    h.act('spikeHit', 0.35);
    this.audio.play('bump', 0.25, 1.8);
    this.judge(h, cl.t > 0 && cl.d < 1.6 ? 'early' : 'late');
  }

  // 空中の選手の手と、ボールが一番近づく時刻と距離(この先 0.4 秒)
  private closest(c: Player) {
    const hand = c.hand(this.tmp2);
    const bp = this.ball.pos, bv = this.ball.vel;
    let best = hand.distanceTo(bp), bestT = 0;
    for (let i = 1; i <= 24; i++) {
      const t = i / 60;
      const by = bp.y + bv.y * t - 0.5 * G * t * t;
      const hy = c.pos.y + c.vel.y * t - 0.5 * PG * t * t + REACH;
      const d = Math.hypot(bp.x + bv.x * t - (hand.x + c.vel.x * t), by - hy, bp.z + bv.z * t - (hand.z + c.vel.z * t));
      if (d < best) { best = d; bestT = t; }
    }
    return { d: best, t: bestT };
  }

  private canHumanTouch() {
    const b = this.ball;
    if (this.phase !== 'rally' && this.phase !== 'toss') return false;
    if (this.phase === 'toss' && this.server !== this.human) return false;
    if (this.now < this.hs.touchCD) return false;
    if (b.pos.x > 0.4) return false; // 相手コートの球は触れない
    return true;
  }

  // タッチの数え方(同じ人の2回連続・4回目は反則)
  private countTouch(p: Player) {
    if (this.phase === 'toss') return true;
    const same = this.lastTeam === p.team && this.lastKind !== 'serve' && this.lastKind !== 'block';
    if (same && this.lastToucher === p) {
      this.endRally((1 - p.team) as 0 | 1, 'ドリブル(2回連続)');
      return false;
    }
    const n = same ? this.touches + 1 : 1;
    if (n > 3) {
      this.endRally((1 - p.team) as 0 | 1, 'フォアヒット(4回)');
      return false;
    }
    this.touches = n;
    this.lastTeam = p.team;
    this.lastToucher = p;
    this.blockedThisFlight = false;
    this.ball.spin = 0;
    return true;
  }

  // ボールが当たる範囲に入ったら打つ(物理の小さいステップごと)
  private humanContact() {
    const h = this.human, hs = this.hs, b = this.ball;
    if (!this.canHumanTouch()) return;
    const dx = b.pos.x - h.pos.x, dz = b.pos.z - h.pos.z;
    const d = Math.hypot(dx, dz);
    const y = b.pos.y - h.pos.y;
    // 横から速く来る球は一番近づいた所で、上から落ちてくる球は打点の高さで当てる
    const hsp = Math.hypot(b.vel.x, b.vel.z);
    const closing = !(hsp > 3 && d > 0.12 && dx * (b.vel.x - h.vel.x) + dz * (b.vel.z - h.vel.z) >= 0);

    // 空中: スパイク(押しっぱなし・少し早く離した → 一番近づいた所で自動で打つ)
    if (h.airborne && !hs.swung) {
      const hd = h.hand(this.tmp).distanceTo(b.pos);
      const nearing = hd < hs.lastD - 0.0005;
      hs.lastD = hd;
      if (nearing) hs.passT = null; else if (hs.passT === null) hs.passT = this.now;
      const want = hs.spikeCommit !== null || (hs.spikeHold !== null && hs.spikeHold > 0.06);
      if (want && hd < SPIKE_REACH && !nearing) {
        const hold = hs.spikeCommit ?? hs.spikeHold ?? 0.3;
        const err = hs.spikeCommit !== null ? hs.spikeErr : null;
        hs.spikeHold = null;
        hs.spikeCommit = null;
        hs.spikeErr = null;
        this.humanSpike(Math.max(hold, 0.13), err);
        return;
      }
    }

    // 飛びつき中: 近くの低い球を拾う
    const lieDone = hs.lieLen - hs.lieT;
    if ((hs.diveT > 0 || (hs.lieT > 0 && lieDone < 0.25)) && d <= 1.6 && b.pos.y > 0.06 && b.pos.y < 1.45 && this.phase === 'rally') {
      this.humanPass('bump', 'nice', rand(0.55, 0.8) * (1 - 0.3 * (d / 1.6)), true);
      this.excite = Math.min(1, this.excite + 0.2);
      this.cheer = Math.max(this.cheer, 0.35);
      return;
    }
    if (hs.diveT > 0 || hs.lieT > 0) return;

    // サーブ(立って打つ)
    if (this.phase === 'toss') {
      if (hs.armHit > this.now && !h.airborne && d <= 1.1 && y > 1.4 && y < 3.1 && (y <= 2.35 || !closing) && b.vel.y < 0.8) {
        const g = this.gradePress(hs.pressHit, y, 2.35, hs.errHit);
        this.humanServe(g.grade, g.q * (1 - 0.25 * (d / 1.1) ** 2));
      }
      return;
    }

    // トス(空中でも打てる)
    if (hs.armSet > this.now && d <= 0.95 + (h.pv.set ?? 0) && y > 1.3 && y < 2.85 && (y <= 2.15 || !closing)) {
      const g = this.gradePress(hs.pressSet, y, 2.15, hs.errSet);
      this.humanPass('set', g.grade, g.q * (1 - 0.3 * (d / 0.95) ** 2), false);
      return;
    }
    // レシーブ
    const reach = 1.05 + (h.pv.dig ?? 0);
    if (!h.airborne && hs.armHit > this.now && d <= reach && y > 0.12 && y < 1.65 && (y <= PASS_H || !closing)) {
      const g = this.gradePress(hs.pressHit, y, PASS_H, hs.errHit);
      this.humanPass('bump', g.grade, g.q * (1 - 0.35 * (d / reach) ** 2), false);
    }
  }

  // ずれ(秒, + 早い)から判定。ジャストは威力・精度にボーナス
  private gradeErr(err: number, w = WIN): { grade: Grade; q: number } {
    const a = Math.abs(err);
    if (a <= w.perfect) return { grade: 'perfect', q: 1 };
    if (a <= w.nice) return { grade: 'nice', q: 0.97 - (a - w.perfect) * 1.2 };
    if (a <= w.good) return { grade: 'good', q: 0.88 - (a - w.nice) * 1.6 };
    return { grade: err > 0 ? 'early' : 'late', q: clamp(0.76 - (a - w.good) * 1.5, 0.45, 0.76) };
  }

  // 押した時のずれ(わかれば)と、当たった高さから判定
  private gradePress(pressT: number, y: number, ideal: number, err: number | null) {
    if (y < ideal - 0.26) return { grade: 'late' as Grade, q: clamp(1 - (ideal - y) * 0.7, 0.35, 0.76) };
    if (err !== null) return this.gradeErr(err);
    const lead = this.now - pressT;
    if (lead > 0.14) return { grade: 'early' as Grade, q: clamp(1 - (lead - 0.14) * 1.6, 0.55, 0.8) };
    return { grade: 'good' as Grade, q: 0.88 };
  }

  // 自分のレシーブ・トス
  private humanPass(kind: 'bump' | 'set', grade: Grade, q: number, dive: boolean) {
    const h = this.human, hs = this.hs, b = this.ball;
    const aimKind: AimKind = kind;
    const aim = this.aimFor(aimKind).clone(); // 数える前に(タッチ数で既定の狙いが変わる)
    if (!this.countTouch(h)) return;
    hs.touchCD = this.now + 0.35;
    hs.armHit = hs.armSet = -99;
    this.judge(h, grade);
    if (import.meta.env.DEV) this.log.push(`${this.now.toFixed(1)} H ${kind} ${grade} q=${q.toFixed(2)} y=${b.pos.y.toFixed(2)} dive=${dive}`);
    const incoming = Math.hypot(b.vel.x, b.vel.z);
    const v = new THREE.Vector3();
    const s = -1;
    const over = aim.x > 0.3; // 相手コートを狙った → そのまま返す
    const just = grade === 'perfect';
    if (kind === 'bump') {
      const e = just ? 0 : (1 - q) * 1.7 + Math.max(0, incoming - 12) * 0.07 * (1 - (h.pv.dig ?? 0));
      if (over) {
        arcTo(b.pos, aim.x + rand(-e, e), 0, aim.z + rand(-e, e), 4.2 + rand(-0.4, 0.4) * e, v);
      } else {
        const tx = Math.min(aim.x + rand(-e, e) * 0.7, s * 0.4);
        arcTo(b.pos, tx, SET_H, aim.z + rand(-e, e), 4.1 + rand(-0.5, 0.5) * e, v);
      }
      if (q < 0.4 && Math.random() < 0.3) { v.x += rand(-2, 2); v.z += rand(-2, 2); } // はじいた
      h.act(dive ? 'dive' : bumpPose(b.pos.y), dive ? Math.max(h.actT, 0.5) : 0.45, dive ? 'full' : 'upper');
      this.lastKind = 'bump';
      this.hitSound(q * 0.7, false);
    } else {
      const quick = this.ctl.held('set') && hs.setHold >= 0.18;
      const e = just ? 0 : (1 - q) * 1.1 * (1 - (h.pv.set ?? 0));
      if (just && !over) this.goldSet = true; // ジャストのトス → 味方のスパイクが最高の質に
      if (over) {
        arcTo(b.pos, aim.x + rand(-e, e), 0, aim.z + rand(-e, e), Math.max(b.pos.y + 0.5, NET_H + 0.9), v);
      } else {
        const tx = Math.min(aim.x + rand(-e, e) * 0.5, s * 0.5);
        const apex = (quick ? 3.4 : 4.7) + rand(-1, 1) * e * 0.5;
        arcTo(b.pos, tx, 2.9, aim.z + rand(-e, e) * 0.7, apex, v);
      }
      h.act('set', 0.45);
      this.lastKind = 'set';
      this.audio.play('set', 0.7 + 0.3 * q, 0.95 + 0.1 * q + (quick ? 0.1 : 0));
      if (quick) this.ev.popup('クイックトス', 'ok');
    }
    b.vel.copy(v);
    this.chain.push(q);
    this.chainNice.push(isGood(grade));
    this.impact(0, 0.2 + 0.25 * q + (just ? 0.2 : 0), just ? 0.07 : 0, just, true);
    this.afterHumanTouch();
  }

  // 立って打つサーブ
  private humanServe(grade: Grade, q: number) {
    const h = this.human, b = this.ball;
    h.actT = 0; h.actPose = null; // レシーブの構えを外して、振りだけにする
    this.hs.armHit = -99;
    this.judge(h, grade);
    const aim = this.aimFor('serve');
    let tx = Math.max(aim.x, 1.0), tz = aim.z;
    const e = (1 - q) * 1.5;
    tx += rand(-e, e); tz += rand(-e, e);
    const just = grade === 'perfect';
    const vh = 9.5 + 4 * q + (h.pv.serve ?? 0) * 4 + (just ? 3 : 0);
    b.vel.copy(this.solveClear(b.pos, tx, tz, vh, true));
    h.anim.playUpper('throw', { at: 0.2, speed: 1.4, end: 0.8 });
    this.hitSound(q * 0.8, true, just);
    this.impact(0, 0.35 + 0.3 * q + (just ? 0.3 : 0), just ? 0.09 : 0.015, just, true);
    if (just) this.ev.popup('ジャストサーブ!', 'perfect');
    this.serveDone(h);
  }

  // 自分のスパイク(ジャンプサーブも)
  private humanSpike(hold: number, err: number | null = null) {
    const h = this.human, hs = this.hs, b = this.ball;
    const serving = this.phase === 'toss';
    if (!this.countTouch(h)) return;
    hs.swung = true;
    hs.touchCD = this.now + 0.35;
    // 跳んだ高さのどこで打ったか: 上がっている途中 = 早い、落ちながら = 遅い
    // 離した瞬間のずれで判定(押しっぱなしの自動打ちはナイスまで)。跳んだ頂点から外れて打つと落ちる
    const vy = h.vel.y;
    let gq = err !== null ? this.gradeErr(err, WIN_SPIKE) : { grade: 'nice' as Grade, q: 0.95 };
    if (vy > 1.3 || vy < -1.9) {
      const off: Grade = vy > 0 ? 'early' : 'late';
      gq = isGood(gq.grade) || gq.grade === 'good' ? { grade: off, q: Math.min(gq.q, 0.78) } : gq;
    }
    const grade = gq.grade;
    const tq = gq.q;
    const hq = clamp((b.pos.y - NET_H) / 0.6, 0.25, 1); // ネットより上で打つほど強い
    const q = clamp(tq * (0.55 + 0.45 * hq), 0.2, 1);
    this.judge(h, grade);
    if (import.meta.env.DEV) this.log.push(`${this.now.toFixed(1)} H spike ${grade} hold=${hold.toFixed(2)} y=${b.pos.y.toFixed(2)} vy=${vy.toFixed(1)}`);
    const aim = this.aimFor(serving ? 'serve' : 'spike').clone();
    if (aim.x < 1.0) aim.x = 1.0 + Math.max(0, aim.x) * 0.2; // 自分のコートは狙えない
    const tip = hold < 0.12 && !serving;
    const v = new THREE.Vector3();
    const just = grade === 'perfect';
    const chainPerfect = !serving && isGood(grade) && this.chainNice.length >= 2 && this.chainNice.every(Boolean);
    const perfect = just || chainPerfect;
    if (tip) {
      // 軽く押しただけ → ブロックの裏へフェイント
      const tx = clamp(aim.x, 1.0, 3.2), tz = clamp(aim.z, -4.2, 4.2);
      arcTo(b.pos, tx, 0, tz, Math.max(b.pos.y, NET_H) + 0.6, v);
      b.vel.copy(v);
      this.ev.popup('フェイント', 'good');
      this.audio.play('bump', 0.6, 1.3);
      h.act('spikeHit', 0.3);
      this.impact(0, 0.25, 0, false, true);
    } else {
      const power = Math.min(1, hold / 0.45);
      let vh = 9 + 10 * power * (0.55 + 0.45 * hq) + (h.pv.power ?? 0) * 5;
      if (this.ctl.move.y > 0.5) vh += 2; // 前を押しながら → 強打
      if (just) vh *= 1.25;
      if (chainPerfect) vh *= 1.1;
      const e = (1 - q) * 1.2;
      let tx = aim.x + rand(-e, e), tz = aim.z + rand(-e, e) * 0.7;
      // 左右を押しながら → 曲がる球(狙いがずれないよう、曲がる分を先に戻しておく)
      const spin = Math.abs(this.ctl.move.x) > 0.5 ? Math.sign(this.ctl.move.x) * 7 : 0;
      if (spin) {
        const T = Math.hypot(tx - b.pos.x, tz - b.pos.z) / vh;
        tz -= 0.5 * spin * T * T;
      }
      const mustClear = b.pos.y > NET_H - 0.1;
      v.copy(this.solveClear(b.pos, tx, tz, vh, mustClear));
      b.vel.copy(v);
      b.spin = spin;
      h.act('spikeHit', 0.4);
      this.hitSound(q * (0.6 + 0.4 * power), true, perfect);
      const st = 0.45 + 0.4 * power * q + (just ? 0.45 : chainPerfect ? 0.3 : 0);
      this.impact(0, st, 0.025 + 0.03 * power + (just ? 0.11 : perfect ? 0.05 : 0), perfect, true);
      this.fx.resetTrail();
      if (just && chainPerfect) { this.ev.popup('パーフェクト ジャストミート!!', 'perfect'); this.zoom = 1; }
      else if (just) { this.ev.popup(serving ? 'ジャストサーブ!!' : 'ジャストミート!!', 'perfect'); this.zoom = 1; }
      else if (chainPerfect) { this.ev.popup('パーフェクト スパイク!!', 'perfect'); this.zoom = 1; }
      else if (spin) this.ev.popup(spin > 0 ? 'カーブ →' : '← カーブ', 'ok');
    }
    h.anim.playUpper('throw', { at: tip ? 0.3 : 0.22, speed: tip ? 1 : 1.5, end: 0.8 });
    if (serving) { this.serveDone(h); return; }
    this.lastKind = 'spike';
    this.attacker = null;
    this.assignReceive(1);
    this.sendCover(0);
  }

  // 自分が触ったあと: 味方が次に何をするか
  private afterHumanTouch() {
    const h = this.human, m = this.mate(h);
    const land = this.predict(1.0);
    const home = !!land && land.p.x < -0.1 && this.ball.vel.x < 6;
    if (!home || this.touches >= 3) {
      this.assign = null;
      this.attacker = null;
      if (!home) this.sendCover(0);
      return;
    }
    m.reactUntil = this.now;
    if (this.touches === 1) {
      // 味方がトスを上げる → 自分が打つ
      this.curPlay[0] = 'open';
      const pr = this.predict(SET_H);
      this.assign = { p: m, kind: 'set', h: pr ? SET_H : PASS_H };
      m.role = 'none';
    } else {
      // 2回目は自分 → 味方が打つ
      const pr = this.predict(m.spikeH);
      if (pr && pr.t > 0.25) {
        this.assign = { p: m, kind: 'spike', h: m.spikeH };
        this.attacker = m;
        m.spikeDone = false;
        m.minD = 99;
        m.role = 'none';
        m.jumpAt = this.now + Math.max(0, pr.t - m.apexT - rand(0, 0.04));
        this.setupBlock(1, pr.p.z, 'open');
      } else {
        this.assign = { p: m, kind: 'over', h: PASS_H };
        m.role = 'none';
      }
    }
  }

  // ---------------- CPU の当たり判定 ----------------
  private aiContact(p: Player, kind: Kind) {
    const b = this.ball;
    const d = Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z);
    if (this.touches === 0 || this.lastTeam !== p.team) {
      const land = this.predict(0.1);
      if (land && (Math.abs(land.p.x) > COURT.halfLen + 0.4 || Math.abs(land.p.z) > COURT.halfWid + 0.4) && Math.random() < 0.85) return;
    }
    const r = p.skill.reach + (p.pv.dig ?? 0);
    if (import.meta.env.DEV && d > r) this.log.push(`${this.now.toFixed(1)} AIMISS p${p.id} ${kind} d=${d.toFixed(2)} air=${p.airborne} role=${p.role}`);
    if (d <= r) {
      if (Math.random() < p.skill.hitProb) this.hit(p, kind, rand(0.45, 1) * (1 - 0.3 * (d / r)));
    } else if (d <= r + 1.0 && Math.random() < 0.55) {
      this.hit(p, kind, rand(0.2, 0.5), true);
    }
  }

  private jump(p: Player, height?: number) {
    if (p.airborne) return;
    p.airborne = true;
    p.pos.y = 0.001;
    p.vel.y = height === undefined ? p.jumpV : Math.sqrt(2 * PG * height);
    p.jumpAt = null;
    p.minD = 99;
    this.audio.play('thud', 0.25, 1.6);
  }

  // パス・トス: ボールが高さ h を下向きに通る瞬間(CPU)
  private checkPassContact(prevY: number) {
    const a = this.assign;
    if (!a || this.phase !== 'rally' || a.kind === 'spike' || this.isHuman(a.p)) return;
    const p = a.p;
    const h = a.h;
    const b = this.ball;
    if (!(prevY > h && b.pos.y <= h && b.vel.y < 0)) return;
    if (Math.sign(b.pos.x) !== p.side && Math.abs(b.pos.x) > 0.3) return;
    this.aiContact(p, a.kind);
  }

  // スパイク: 空中で手の近くにボールが来たら(CPU)
  private checkSpikeContact() {
    const a = this.assign;
    if (!a || a.kind !== 'spike' || this.phase !== 'rally' || this.isHuman(a.p)) return;
    const p = a.p;
    if (!p.airborne || p.spikeDone) return;
    const hand = p.hand(this.tmp);
    const d = hand.distanceTo(this.ball.pos);
    const next = this.tmp2.copy(this.ball.pos).addScaledVector(this.ball.vel, 1 / 240);
    next.y -= p.vel.y / 240;
    const closing = next.distanceTo(hand) < d - 0.0005;
    if (d > 0.85 || closing) return;
    const gold = p.team === 0 && this.goldSet;
    this.goldSet = false;
    this.hit(p, 'spike', gold ? 1 : rand(p.skill.spikeQ[0], p.skill.spikeQ[1]));
  }

  // 跳ばなかった・早すぎて着地した → まだ触れるならレシーブでつなぐ(CPU)
  private checkMissedSpike() {
    const a = this.assign;
    if (!a || a.kind !== 'spike' || this.phase !== 'rally' || this.isHuman(a.p)) return;
    const p = a.p;
    if (p.airborne || p.spikeDone) return;
    const b = this.ball;
    if (b.vel.y < 0 && b.pos.y < p.spikeH - 0.5) {
      this.assign = { p, kind: this.touches >= 2 ? 'over' : 'bump', h: PASS_H };
      this.attacker = null;
    }
  }

  // ---------------- 毎フレーム ----------------
  update(realDt: number) {
    realDt = Math.min(realDt, 1 / 20);
    this.shake = Math.max(0, this.shake - realDt * 1.6);
    this.zoom = Math.max(0, this.zoom - realDt * 1.2);
    this.cheer = Math.max(0, this.cheer - realDt * 0.4);
    this.excite = Math.max(0, this.excite - realDt * (this.phase === 'rally' ? 0.03 : 0.12));
    let dt = realDt;
    if (this.hitstop > 0) {
      this.hitstop -= realDt;
      dt = realDt * 0.05;
    }
    this.now += dt;
    this.phaseT += dt;
    this.handleInput(realDt);

    if (this.phase === 'intro' && this.phaseT > 1.4) {
      this.phase = 'serve';
      this.phaseT = 0;
    }
    if (this.phase === 'serve') {
      this.holdBall();
      if (this.server && !this.isHuman(this.server) && this.phaseT > 1.3) this.toss();
    }
    if (this.phase === 'dead' && this.phaseT > 2.4) {
      const [s0, s1] = this.score;
      if ((s0 >= WIN_POINTS || s1 >= WIN_POINTS) && Math.abs(s0 - s1) >= 2) {
        this.phase = 'over';
        this.ev.over(s0 > s1, [s0, s1]);
        for (const p of this.players) this.expr(p, p.team === (s0 > s1 ? 0 : 1) ? 'happy' : 'sad');
      } else {
        for (const p of this.players) this.expr(p, 'neutral');
        this.setupServe();
        this.ev.score(this.score, this.serveTeam);
      }
    }
    this.refreshTeam0Receive(dt);

    this.updateBall(dt);
    this.updatePlayers(dt);
    this.syncVisuals(dt);
  }

  private updateBall(dt: number) {
    if (this.phase === 'serve' || this.phase === 'intro') return;
    const b = this.ball;
    const steps = 4;
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      const prev = this.tmp.copy(b.pos);
      b.vel.y -= G * h;
      b.vel.z += b.spin * h;
      b.pos.addScaledVector(b.vel, h);
      const live = this.phase === 'rally' || this.phase === 'toss';

      // サーブのトス
      if (this.phase === 'toss') {
        const s = this.server!;
        if (!this.isHuman(s)) {
          if (!this.tossHitDone && prev.y > SERVE_H && b.pos.y <= SERVE_H && b.vel.y < 0) {
            this.tossHitDone = true;
            this.serveHit(rand(0.5, 1));
          }
        } else {
          this.humanContact();
        }
        if (this.phase === 'toss' && b.pos.y < (this.isHuman(s) ? 0.35 : 1.0)) {
          this.phase = 'rally';
          this.lastTeam = s.team;
          this.endRally((1 - s.team) as 0 | 1, 'サーブミス');
        }
        continue;
      }

      // ネット
      if (Math.sign(prev.x) !== Math.sign(b.pos.x) && prev.x !== 0) {
        const inside = Math.abs(b.pos.z) <= COURT.halfWid + 0.05;
        if (b.pos.y < NET_H + BALL_R && b.pos.y > NET_H - 1.05 && Math.abs(b.pos.z) < COURT.halfWid + 0.6) {
          b.spin = 0;
          if (b.pos.y > NET_H - 0.05 && Math.abs(b.vel.x) > 3) {
            b.vel.x *= 0.45;
            b.vel.y = Math.abs(b.vel.y) * 0.3 + 1.2;
            if (live) this.ev.popup('ネットイン!', 'ok');
          } else {
            b.pos.x = Math.sign(prev.x) * (BALL_R + 0.01);
            b.vel.x *= -0.25;
            b.vel.z *= 0.5;
            b.vel.y = Math.min(b.vel.y, 0) * 0.3;
            if (live) {
              this.ev.popup('ネット!', 'ok');
              this.audio.play('thud', 0.4, 1.4);
              this.afterNet();
            }
            continue;
          }
        } else if (live && b.pos.y >= NET_H && !inside) {
          this.endRally((1 - this.lastTeam) as 0 | 1, 'アンテナの外!');
        } else if (live && b.pos.y <= NET_H - 1.05) {
          this.endRally((1 - this.lastTeam) as 0 | 1, 'ネットの下!');
        }
        if (live && this.phase === 'rally') {
          this.rallyLen++;
          this.excite = Math.min(1, this.excite + 0.1);
          const t = (b.pos.x < 0 ? 0 : 1) as 0 | 1;
          if (!this.assign || this.assign.p.team !== t) {
            this.assignReceive(t);
            this.touches = 0;
            this.lastTeam = (1 - t) as 0 | 1;
            this.lastKind = 'over';
          }
        }
      }

      // ブロック: 打球がネットを越える瞬間に手が出ていれば止まる
      if (live && this.phase === 'rally' && !this.blockedThisFlight && Math.abs(b.pos.x) < 0.5) {
        const rt = (b.vel.x < 0 ? 0 : 1) as 0 | 1;
        if (rt !== this.lastTeam) {
          for (const p of this.team(rt)) {
            if (!p.airborne || Math.abs(p.pos.x) > 1.3) continue;
            const human = this.isHuman(p);
            const top = p.pos.y + REACH + 0.3, bottom = p.pos.y + 1.75;
            const dz = Math.abs(b.pos.z - p.pos.z);
            if (b.pos.y < bottom || b.pos.y > top || dz > 0.6 + (p.pv.block ?? 0)) continue;
            if (human) {
              // 右クリック(ブロック)を押していれば手が出る。真ん中で止めるほどシャットアウトしやすい
              if (!this.hs.blockHeld) continue;
              this.blockedThisFlight = true;
              this.doBlock(p, Math.random() < (dz < 0.3 ? 0.62 : 0.22));
            } else {
              this.blockedThisFlight = true;
              const bp = p.skill.blockProb + (p.pv.block ?? 0) * 0.5 - this.blockPenalty;
              if (Math.random() > bp) continue;
              this.doBlock(p, Math.random() < 0.45);
            }
            break;
          }
        }
      }

      // 床
      if (b.pos.y <= BALL_R) {
        b.pos.y = BALL_R;
        b.spin = 0;
        const spd = Math.abs(b.vel.y);
        b.vel.y = spd * 0.45;
        b.vel.x *= 0.7;
        b.vel.z *= 0.7;
        if (spd > 1.5) this.audio.play('thud', Math.min(1, spd / 10));
        if (live && this.phase === 'rally') {
          this.fx.floor(b.pos, 0xffffff);
          this.shake = Math.max(this.shake, Math.min(0.3, spd / 40));
          this.hitstop = Math.max(this.hitstop, 0.05);
          const inCourt = Math.abs(b.pos.x) <= COURT.halfLen + BALL_R && Math.abs(b.pos.z) <= COURT.halfWid + BALL_R;
          if (inCourt) {
            const loser = (b.pos.x < 0 ? 0 : 1) as 0 | 1;
            this.endRally((1 - loser) as 0 | 1, loser === 0 ? '失点…' : '得点!');
          } else {
            this.endRally((1 - this.lastTeam) as 0 | 1, 'アウト!');
          }
        }
      }
      if (Math.abs(b.pos.x) > 21.5) { b.vel.x *= -0.5; b.pos.x = Math.sign(b.pos.x) * 21.5; }
      if (Math.abs(b.pos.z) > 14.5) { b.vel.z *= -0.5; b.pos.z = Math.sign(b.pos.z) * 14.5; }

      if (this.phase === 'rally') {
        this.humanContact();
        this.checkPassContact(prev.y);
        this.checkSpikeContact();
        this.checkMissedSpike();
      }
    }
    this.ball.prevY = b.pos.y;
  }

  private afterNet() {
    const t = (this.ball.pos.x < 0 ? 0 : 1) as 0 | 1;
    const used = this.lastTeam === t ? this.touches : 0;
    if (used >= 3) { this.assign = null; return; }
    const ps = this.team(t);
    let p = ps[0];
    if (this.lastTeam === t && this.lastToucher === p) p = ps[1];
    else if (Math.abs(ps[1].pos.x - this.ball.pos.x) + Math.abs(ps[1].pos.z - this.ball.pos.z) <
      Math.abs(ps[0].pos.x - this.ball.pos.x) + Math.abs(ps[0].pos.z - this.ball.pos.z) && this.lastToucher !== ps[1]) p = ps[1];
    if (this.lastTeam !== t) { this.touches = 0; this.lastTeam = t; this.lastKind = 'over'; }
    this.assign = { p, kind: used >= 2 ? 'over' : 'bump', h: PASS_H };
    p.spikeDone = false;
  }

  private doBlock(p: Player, stuff: boolean) {
    if (import.meta.env.DEV) this.log.push(`${this.now.toFixed(1)} BLOCK p${p.id} stuff=${stuff}`);
    const b = this.ball;
    const mine = this.isHuman(p);
    b.spin = 0;
    if (stuff) {
      b.vel.set(-b.vel.x * 0.35, 1.2, b.vel.z * 0.3 + rand(-1, 1));
      b.pos.x = -p.side * 0.25;
      this.lastTeam = p.team;
      this.lastKind = 'block';
      this.lastToucher = p;
      this.touches = 0;
      this.ev.popup('ブロック!', p.team === 0 ? 'perfect' : 'bad');
      this.cheer = Math.max(this.cheer, 0.7);
      if (mine) this.judge(p, 'nice');
      this.audio.play('spike', 0.9, 0.8);
      this.assignReceive((1 - p.team) as 0 | 1);
    } else {
      b.vel.set(p.side * rand(1.5, 3), rand(4.5, 6), rand(-1, 1));
      b.pos.x = p.side * 0.3;
      this.lastTeam = p.team;
      this.lastKind = 'block';
      this.lastToucher = p;
      this.touches = 0;
      this.ev.popup('ワンタッチ!', 'ok');
      this.audio.play('bump', 0.7, 1.2);
      this.assignReceive(p.team, false);
      if (this.assign && this.assign.p === p) {
        const m = this.mate(p);
        this.assign.p = m;
        m.role = 'none';
        p.role = 'setter';
        p.roleTarget.set(p.side * 1.0, 0, 0.4);
      }
    }
    p.act('block', 0.5);
    this.impact(p.team, 0.9, 0.1, mine && stuff, mine);
  }

  private updatePlayers(dt: number) {
    const a = this.assign;
    for (const p of this.players) {
      if (this.isHuman(p)) continue;
      if (p.role === 'block' && p.jumpAt === null && this.attacker && this.attacker.team !== p.team && this.attacker.airborne && !p.airborne) {
        p.jumpAt = this.now + rand(0.0, p.team === 0 ? 0.1 : 0.14);
      }
    }
    for (const p of this.players) {
      const v = p.vel;
      const s = p.side;
      if (this.isHuman(p)) {
        this.moveHuman(dt);
      } else {
        let tx = p.roleTarget.x, tz = p.roleTarget.z;
        let canMove = this.phase === 'rally' && this.now >= p.reactUntil;
        if (this.phase === 'rally' && a && a.p === p) {
          let pr = a.kind === 'spike' ? this.predict(a.p.spikeH) : this.predict(a.h);
          if (!pr) pr = this.predict(PASS_H) ?? this.predict(0.2);
          if (pr) {
            const back = a.kind === 'spike' ? 0.15 : 0.25;
            tx = pr.p.x + s * back;
            tz = pr.p.z;
          }
        } else if (p.role === 'block') {
          const pr = this.attacker ? this.predict(this.attacker.spikeH) : null;
          if (pr) tz = clamp(pr.p.z, -4.2, 4.2);
          else if (this.attacker) tz = this.attacker.pos.z;
          tx = s * 0.5;
        }
        // 味方は自分とぶつからないよう、近すぎたら少しよける
        if (p.team === 0 && !(a && a.p === p)) {
          const h = this.human;
          const dx = tx - h.pos.x, dz = tz - h.pos.z;
          const d = Math.hypot(dx, dz);
          if (d < 1.4) { tz += (dz >= 0 ? 1 : -1) * (1.4 - d); }
        }
        if (this.phase === 'serve' || this.phase === 'intro' || this.phase === 'toss') canMove = false;

        let wantX = 0, wantZ = 0;
        const speed = p.skill.speed * (p.pv.speed ?? 1);
        if (canMove && !(p.actPose === 'dive' && p.actT > 0)) {
          const dx = tx - p.pos.x, dz = tz - p.pos.z;
          const d = Math.hypot(dx, dz);
          // 止まっているときは、少しのずれでは動き出さない(ちょこちょこ動きを減らす)
          const still = Math.hypot(v.x, v.z) < 0.4;
          const dead = still ? (a && a.p === p ? 0.15 : 0.35) : 0.04;
          if (d > dead) {
            const sp = Math.min(speed, d * 4);
            wantX = (dx / d) * sp;
            wantZ = (dz / d) * sp;
          }
        }
        const accel = p.airborne ? 3 : p.actT > 0 && p.actPose === 'dive' ? 2 : 16;
        const k = 1 - Math.exp(-accel * dt);
        v.x += (wantX - v.x) * k;
        v.z += (wantZ - v.z) * k;
        p.wantSp = Math.hypot(wantX, wantZ); p.wantX = wantX; p.wantZ = wantZ;
        p.pos.x += v.x * dt;
        p.pos.z += v.z * dt;
        if (this.phase !== 'serve' && this.phase !== 'toss') {
          if (s < 0) p.pos.x = clamp(p.pos.x, -12, -0.3);
          else p.pos.x = clamp(p.pos.x, 0.3, 12);
        }
        p.pos.z = clamp(p.pos.z, -7, 7);
        if (p.jumpAt !== null && this.now >= p.jumpAt && !p.airborne) this.jump(p);
      }

      if (p.airborne) {
        p.pos.y += v.y * dt;
        v.y -= PG * dt;
        if (p.pos.y <= 0) {
          p.pos.y = 0;
          v.y = 0;
          p.airborne = false;
          p.landT = 0.3;
          p.anim.play('jumpLand', { restart: true, fade: 0.06, speed: 1.6, at: 0.15 });
          if (this.isHuman(p)) { this.hs.spikeHold = null; this.hs.spikeCommit = null; this.hs.blockHeld = false; }
        }
      }
      if (p.landT > 0) p.landT -= dt;

      const hsp = Math.hypot(v.x, v.z);
      if (!this.isHuman(p)) {
        // 向き: 基本はネットの方、遠くへ走るときは進む方向
        let face = s < 0 ? Math.PI / 2 : -Math.PI / 2;
        if (hsp > 3.2 && !p.airborne && p.actT <= 0) {
          const runFace = Math.atan2(v.x, v.z);
          if (Math.cos(runFace - face) < 0.5) face = runFace;
        }
        if (!(p.actPose === 'dive' && p.actT > 0)) this.turn(p, face, 10, dt);
      }
      this.animate(p, hsp, dt);
    }
  }

  private turn(p: Player, face: number, rate: number, dt: number) {
    let df = face - p.facing;
    df = Math.atan2(Math.sin(df), Math.cos(df));
    p.facing += clamp(df * (1 - Math.exp(-rate * dt)), -14 * dt, 14 * dt); // 一瞬でくるっと回らない
  }

  // 自分の選手を動かす(地上はきびきび、空中は勢いのまま)
  private moveHuman(dt: number) {
    const h = this.human, hs = this.hs, v = h.vel, c = this.ctl;
    const ph = this.phase;
    const frozen = ph === 'intro' || ph === 'dead' || ph === 'over';
    hs.sprinting = false;
    if (hs.diveT > 0) {
      hs.diveT -= dt;
      if (hs.diveT <= 0) { this.audio.play('thud', 0.45, 0.9); this.shake = Math.max(this.shake, 0.08); }
    } else if (hs.lieT > 0) {
      hs.lieT -= dt;
      const k = 1 - Math.exp(-9 * dt);
      v.x -= v.x * k;
      v.z -= v.z * k;
    } else {
      const mv = c.move;
      const len = Math.min(1, Math.hypot(mv.x, mv.y));
      const canSprint = !frozen && c.sprint && hs.stamina > 0.02 && !h.airborne && len > 0.1;
      hs.sprinting = canSprint;
      let speed = (canSprint ? SPRINT : RUN) * (h.pv.speed ?? 1);
      if (hs.charge !== null) speed *= 0.6;
      if (h.landT > 0) speed *= 0.6;
      if (frozen) speed = 0;
      // 画面の奥(+y) = ネットの方(+x)、画面の右(+x) = +z
      const wantX = len > 0.05 ? mv.y * speed : 0;
      const wantZ = len > 0.05 ? mv.x * speed : 0;
      const accel = h.airborne ? 1.5 : 18;
      const k = 1 - Math.exp(-accel * dt);
      v.x += (wantX - v.x) * k;
      v.z += (wantZ - v.z) * k;
      h.wantSp = Math.hypot(wantX, wantZ); h.wantX = wantX; h.wantZ = wantZ;
    }
    // スタミナ
    if (hs.sprinting) hs.stamina = Math.max(0, hs.stamina - STAM_RUN * dt);
    else if (hs.lieT <= 0 && hs.diveT <= 0) hs.stamina = Math.min(1, hs.stamina + STAM_REGEN * dt);

    h.pos.x += v.x * dt;
    h.pos.z += v.z * dt;
    if (ph === 'serve' && this.server === h) {
      h.pos.x = clamp(h.pos.x, -11.5, -9.3);
      h.pos.z = clamp(h.pos.z, -4.3, 4.3);
    } else {
      h.pos.x = clamp(h.pos.x, -12, -0.3);
    }
    h.pos.z = clamp(h.pos.z, -7, 7);

    // 向き: 狙いの方(ダッシュ中は進む方向)
    if (hs.diveT > 0 || hs.lieT > 0) return;
    const hsp = Math.hypot(v.x, v.z);
    let face: number;
    if (hs.sprinting && hsp > 2) face = Math.atan2(v.x, v.z);
    else {
      const aim = this.aimFor(this.aimKindNow(), this.tmp2);
      const dx = aim.x - h.pos.x, dz = aim.z - h.pos.z;
      face = Math.hypot(dx, dz) > 0.6 ? Math.atan2(dx, dz) : h.facing;
      // 後ろ向きにはならない(打つときは前を向く)
      const net = Math.PI / 2;
      let df = Math.atan2(Math.sin(face - net), Math.cos(face - net));
      df = clamp(df, -1.3, 1.3);
      face = net + df;
    }
    this.turn(h, face, h.airborne ? 6 : 14, dt);
  }

  // 走り・歩き: 進む向きに合わせて下半身をひねり、後ろへは逆再生(上半身は前を向いたまま)
  // 足の運び: クリップごとの「速さ 1 で再生したときに足が床を蹴る速さ」(実測)。体の速さに合わせて再生速度を決め、足がすべらないように
  private static STRIDE = { walk: 0.95, jog: 4.4, sprint: 4.0 };
  private locomotion(p: Player, hs: number) {
    // 速さの段階: 上がるときと下がるときで境目を変える。加速中は「出そうとしている速さ」で先に切り替える(1歩目から走る)
    const UP = [0.6, 1.7, 5.9], DOWN = [0.3, 1.2, 5.2];
    const gs = p.wantSp > hs ? Math.max(hs, Math.min(p.wantSp, hs + 2.5)) : hs;
    const from = p.gait;
    let g = p.gait;
    while (g < 3 && gs > UP[g]) g++;
    while (g > 0 && gs < DOWN[g - 1] && hs < DOWN[g - 1]) g--;
    p.gait = g as Player['gait'];
    // 止まっているときから動き出すときは、早めに切り替える
    const fade = from === 0 || g === 0 ? 0.14 : 0.2;
    if (g === 0 && p.gf < 0.05) {
      p.bodyOffT = 0;
      this.locoBlend(p, 0, 1, from === 0 ? 0.22 : fade);
      return;
    }
    // 進む向き(ほとんど止まっているときは、向きが定まらないので前のまま)
    // 動き出しは「進もうとしている向き」で決める(速さがまだ無いと向きがぶれて、前後が途中で入れ替わる)
    const useWant = hs < 1.2 && p.wantSp > 0.5;
    if (hs > 0.7 || useWant) {
      let a = (useWant ? Math.atan2(p.wantX, p.wantZ) : Math.atan2(p.vel.x, p.vel.z)) - p.facing;
      a = Math.atan2(Math.sin(a), Math.cos(a));
      // 後ろ歩き・後ろ走りは「ほぼ真後ろ」のときだけ(全力では後ろ向きにしない)
      if (g === 3) p.back = false;
      else if (p.back ? Math.abs(a) < 2.0 : Math.abs(a) > 2.45) p.back = !p.back;
      const rel = p.back ? Math.atan2(Math.sin(a - Math.PI), Math.cos(a - Math.PI)) : a;
      // 小走り以上: 体ごと進む方向へ向ける(脚はまっすぐ)。歩き: 体は半分だけ回し、残りは脚のひねり(横歩き)
      const k = g >= 2 ? 1 : 0.45;
      p.bodyOffT = rel * k;
      p.locoRelT = rel;
      p.sideK = Math.abs(Math.sin(a));
    } else p.bodyOffT = p.locoRelT * (g >= 2 ? 1 : 0.45);
    // 速さ → 混ぜ具合(1 = 歩き、2 = 小走り、3 = 全力)。小走りは 3〜5.4 m/s の間ずっと
    const v = gs;
    let gt = v < 1 ? v : v < 3 ? 1 + (v - 1) / 2 : v < 5.4 ? 2 : v < 7 ? 2 + (v - 5.4) / 1.6 : 3;
    if (g === 0 && hs < 0.3) gt = 0;
    if (p.back) gt = Math.min(gt, 2);
    this.locoBlend(p, gt, p.back ? -1 : 1, fade);
  }

  // 足並みをそろえた歩き・走りの混ぜ合わせ。回す速さは、体の速さと足の運びが合うように
  private static DUR = { walk: 1.3333, jog: 0.9333, sprint: 0.6667 };
  private locoBlend(p: Player, gt: number, dir: number, fade: number) {
    const dt = this.lastAnimDt;
    p.gf += (gt - p.gf) * (1 - Math.exp(-9 * dt));
    if (Math.abs(gt - p.gf) < 0.002) p.gf = gt;
    const v = Math.max(Math.hypot(p.vel.x, p.vel.z), 0.4);
    const S = Game.STRIDE, D = Game.DUR;
    const rw = clamp(v / S.walk, 0.55, 1.8) / D.walk, rj = clamp(v / S.jog, 0.55, 1.6) / D.jog, rs = clamp(v / S.sprint, 0.9, 2.0) / D.sprint;
    const g = p.gf;
    const rate = g <= 1 ? rw : g <= 2 ? rw + (rj - rw) * (g - 1) : rj + (rs - rj) * (g - 2);
    p.anim.loco(g, rate * dir, { fade });
  }

  // 下地のモーションと、重ねるポーズを決める
  private lastAnimDt = 1 / 60;
  private animate(p: Player, hs: number, dt: number) {
    this.lastAnimDt = dt;
    p.bodyOffT = 0;
    this.animateBase(p, hs, dt);
    // 打つとき(構え・振り)は体ごと facing へ
    if (p.actT > 0 && p.actPose) p.bodyOffT = 0;
    if (this.diveVis(p) > 0) { p.bodyOff = 0; p.bodyOffT = 0; p.locoRel = 0; }
    // 脚(進む向き)が先に回り、体があとから付いてくる
    // (回る速さには上限: 一瞬でくるっと回らないように)
    const ease = (cur: number, to: number, rate: number, max: number) => cur + clamp((to - cur) * (1 - Math.exp(-rate * dt)), -max * dt, max * dt);
    p.locoRel = ease(p.locoRel, p.locoRelT, 16, 16);
    p.bodyOff = ease(p.bodyOff, p.bodyOffT, 11, 9);
    // 見た目の向き: 打った瞬間などに facing がパッと変わっても、体はなめらかに回る
    const want = p.facing + p.bodyOff;
    if (p.visYaw === null || this.diveVis(p) > 0) p.visYaw = want;
    else {
      const d = Math.atan2(Math.sin(want - p.visYaw), Math.cos(want - p.visYaw));
      p.visYaw += clamp(d * (1 - Math.exp(-16 * dt)), -11 * dt, 11 * dt);
    }
    const rel = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
    if (LOCO.has(p.anim.clipName ?? '')) p.anim.legYaw = clamp(rel(p.facing + p.locoRel - p.visYaw), -1.1, 1.1);
    // 胸から上は facing の方へひねり戻す(見ている方・打つ方を向いたまま)
    p.anim.twist = clamp(rel(p.facing - p.visYaw), -1.0, 1.0);
  }

  private animateBase(p: Player, hs: number, dt: number) {
    const an = p.anim;
    // 体の傾き: 速さと加速の向きへ少し
    const ax = (p.vel.x - p.prevV.x) / Math.max(dt, 1e-3), az = (p.vel.z - p.prevV.z) / Math.max(dt, 1e-3);
    p.prevV.copy(p.vel);
    const vy = p.visYaw ?? p.facing;
    const fs = Math.sin(vy), fc = Math.cos(vy);
    const vf = p.vel.x * fs + p.vel.z * fc, vs = p.vel.x * fc - p.vel.z * fs;
    const af = ax * fs + az * fc, as = ax * fc - az * fs;
    const grounded = !p.airborne && this.phase !== 'dead' && this.phase !== 'over';
    const tf = grounded ? clamp(vf * 0.018 + af * 0.012, -0.18, 0.28) : 0;
    const ts = grounded ? clamp(vs * 0.02 + as * 0.012, -0.22, 0.22) : 0;
    p.leanF += (tf - p.leanF) * (1 - Math.exp(-8 * dt));
    p.leanS += (ts - p.leanS) * (1 - Math.exp(-8 * dt));
    if (p.airborne || this.phase === 'dead' || this.phase === 'over') an.legYaw = 0;
    const a = this.assign;
    if (p.actT > 0) p.actT -= dt;
    // 構え: 地上で止まっている・ゆっくりのときだけ(走る・跳ぶ・飛びつき・試合の外ではなし)
    // 構えるのは「ボールがこちらへ来る / こちらのコートにある」ときだけ(それ以外はふつうに立つ)
    const sd = p.side, bx = this.ball.pos.x * sd, bvx = this.ball.vel.x * sd;
    const incoming = (this.phase === 'rally' && (bx > -1 || bvx > 0)) || (this.phase === 'toss' && !!this.server && p.team !== this.server.team);
    an.stance = incoming && !p.airborne && p.landT <= 0 && hs < 1.5
      && !(p.actT > 0 && p.actMask === 'full') && this.diveVis(p) <= 0 && !(this.isHuman(p) && (this.hs.charge !== null)) ? 1 - hs / 1.5 : 0;
    const acting = p.actT > 0 && p.actPose;
    const me = this.isHuman(p);

    if (this.phase === 'dead' || this.phase === 'over') {
      const won = this.phase === 'over' ? (this.score[0] > this.score[1] ? 0 : 1) === p.team : this.winnerCache === p.team;
      if (!p.airborne) an.play(won ? p.celebrate : 'no', { fade: 0.3 });
      an.setPose(null);
      return;
    }
    if (me && (this.hs.diveT > 0 || this.hs.lieT > 0)) {
      an.legYaw = 0;
      if (this.diveVis(p) < 1) { an.play('crouch', { fade: 0.25 }); an.setPose('getup', 'full', 9); }
      else { an.play('idle', { fade: 0.12 }); an.setPose('dive', 'full', 14); }
      return;
    }
    if (p.airborne) {
      const spiker = me ? this.hs.spikeHold !== null || this.hs.spikeCommit !== null : a && a.p === p && a.kind === 'spike';
      an.play(spiker || (me && p.vel.y > 5.5) ? 'bigJumpLoop' : 'jumpLoop', { fade: 0.08 });
      const swung = me ? this.hs.swung : p.spikeDone;
      if (spiker && !swung) an.playUpper('throw', { at: 0.2, speed: 0 }); // 腕を引いて構える
      else an.stopUpperIfHeld();
      if (acting) an.setPose(p.actPose, 'upper', 22);
      else if (spiker && !swung) an.setPose(null);
      else if (me ? this.hs.blockHeld : p.role === 'block') an.setPose('block', 'upper', 18);
      else an.setPose('jump', 'arms', 12);
      return;
    }
    if (p.landT > 0) {
      an.setPose(acting ? p.actPose : null, 'upper', 18);
      return;
    }
    an.stopUpperIfHeld();
    // 打ち終わって走り出したら、振りの名残(前かがみ)をすぐ消す
    if (hs > 1.2) an.fadeUpperAfter(0.45);
    if (me && this.hs.charge !== null) {
      an.play('crouch', { fade: 0.08, speed: 0.4 });
      an.setPose('jump', 'arms', 10);
      return;
    }
    if (this.phase === 'serve' || this.phase === 'intro' || this.phase === 'toss') {
      if (p === this.server || (me && hs > 0.5)) {
        if (hs > 0.5) this.locomotion(p, hs);
        else { an.play('idle', { fade: 0.2 }); an.legYaw = 0; }
        if (acting) an.setPose(p.actPose, 'upper', 14);
        else an.setPose(null);
      } else {
        an.play('idle', { fade: 0.3 });
        an.setPose('ready', 'arms', 8);
      }
      return;
    }
    // ラリー中
    if (acting && p.actMask === 'full') {
      if (p.actPose === 'dive') {
        an.legYaw = 0;
        if (this.diveVis(p) < 1) { an.play('crouch', { fade: 0.25 }); an.setPose('getup', 'full', 9); }
        else { an.play('idle', { fade: 0.12 }); an.setPose('dive', 'full', 14); }
        return;
      }
      an.setPose(p.actPose, 'full', 18);
      return;
    }
    this.locomotion(p, hs);
    if (acting) {
      an.setPose(p.actPose, 'upper', 20);
    } else if (!me && a && a.p === p && a.kind !== 'spike') {
      // CPU は打つ前に構える
      const t = timeToHeight(this.ball.pos.y, this.ball.vel.y, a.h);
      if (t !== null && t < 0.35) p.bodyOffT = 0;
      if (t !== null && t < 0.35) an.setPose(a.kind === 'set' && a.h > 1.5 ? 'set' : bumpPose(a.h), 'upper', 14);
      else an.setPose(p.gait >= 2 ? null : 'ready', 'arms', 8);
    } else {
      an.setPose(p.gait >= 2 ? null : 'ready', 'arms', 8);
    }
  }

  updateFx(realDt: number, cam: THREE.Camera) {
    this.fx.update(realDt, cam, this.ball.pos, this.phase === 'rally' ? this.ball.vel.length() : 0);
  }

  // 飛びつきの見た目: 1 = 寝ている / 飛んでいる、0→1 の途中 = 起き上がり中
  private diveVis(p: Player) {
    if (this.isHuman(p)) {
      const hs = this.hs;
      if (hs.diveT > 0) return 1;
      if (hs.lieT > 0) return Math.min(1, hs.lieT / 0.42);
      return 0;
    }
    if (p.actPose === 'dive' && p.actT > 0) return Math.min(1, p.actT / 0.38);
    return 0;
  }

  // 体のどこかが床より下に来たら、体ごと持ち上げる(飛びつき・しゃがみでめり込まないように)
  private keepAboveFloor(p: Player) {
    const rig = p.rig;
    rig.root.updateMatrixWorld(true);
    let lift = 0;
    for (const [name, m] of FLOOR_MARGIN) {
      const b = rig.bones[name];
      if (!b) continue;
      b.getWorldPosition(this.tmp2);
      lift = Math.max(lift, m - this.tmp2.y);
    }
    // 自分の飛びつき中は、低く宙を飛んでから床に着く
    if (this.isHuman(p) && this.hs.diveT > 0) {
      const k = 1 - this.hs.diveT / 0.36;
      rig.body.position.y += Math.max(0, lift) + Math.sin(Math.PI * Math.min(1, k * 1.15)) * 0.3;
      return;
    }
    // 急に上下しないよう、なめらかに(めり込みは最大 4cm まで)
    const want = Math.max(0, lift);
    p.lift += (want - p.lift) * (1 - Math.exp(-(want > p.lift ? 25 : 8) * this.lastDt));
    p.lift = Math.max(p.lift, want - 0.04);
    if (p.lift > 0.001) rig.body.position.y += p.lift;
  }

  private lastDt = 1 / 60;
  private syncVisuals(dt: number) {
    this.lastDt = dt;
    const w = this.world;
    w.ball.position.copy(this.ball.pos);
    w.ball.rotation.x += this.ball.vel.z * dt * 3;
    w.ball.rotation.z -= this.ball.vel.x * dt * 3;
    w.ballShadow.position.set(this.ball.pos.x, 0.006, this.ball.pos.z);
    const sh = clamp(1 - this.ball.pos.y / 12, 0.3, 1);
    w.ballShadow.scale.setScalar(sh);
    const land = this.phase === 'rally' || this.phase === 'toss' ? this.predict(0.1) : null;
    w.landing.visible = !!land && this.ball.pos.y > 0.4;
    if (land) w.landing.position.set(land.p.x, 0.008, land.p.z);
    for (const p of this.players) {
      p.rig.root.position.set(p.pos.x, p.pos.y, p.pos.z);
      p.rig.root.rotation.y = p.visYaw ?? p.facing;
      // 飛びつき: 体ごと前へ倒す
      const dv = this.diveVis(p);
      const ss = dv * dv * (3 - 2 * dv);
      p.rig.root.rotation.x = 0;
      p.rig.body.rotation.x += (p.leanF + (1.42 - p.leanF) * ss - p.rig.body.rotation.x) * (1 - Math.exp(-(dv >= 1 ? 9 : 14) * dt));
      p.rig.body.rotation.z = -p.leanS * (1 - ss);
      p.anim.update(dt);
      this.keepAboveFloor(p);
      // 走り・歩きで、床に着いた足をすべらせない
      p.feet ??= new FootPlant(p.rig.bones);
      const grounded = !p.airborne && dv <= 0 && p.landT <= 0 && this.phase !== 'dead' && this.phase !== 'over'
        && !(p.actT > 0 && p.actMask === 'full') && LOCO.has(p.anim.clipName ?? '');
      p.rig.root.updateMatrixWorld(true);
      p.feet.update(grounded, dt);
      p.rig.vrm?.update(dt);
      // 足元のマーカー: 自分だけ大きく光らせる
      const me = this.isHuman(p);
      p.ring.position.set(p.pos.x, 0.007, p.pos.z);
      p.ring.visible = true;
      const pulse = me ? 1.1 + Math.sin(this.now * 6) * 0.05 : 0.7;
      p.ring.scale.setScalar(pulse);
      (p.ring.material as THREE.MeshBasicMaterial).opacity = me ? 0.95 : 0.3;
    }
    w.arrow.visible = false;
  }
}
