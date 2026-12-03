// 試合の進行・ボール・選手AI・プレイヤー操作
//
// 操作はボタン1つ。ラリー中は次にボールを触る選手へ操作が自動で移り、選手は自動で落下点へ寄る。
// 押した瞬間にタイミングを判定して「早い / ナイス / 遅い」を出す。少しずれてもラリーは続く。
import * as THREE from 'three';
import {
  COURT, NET_H, BALL_R, G, PG, JUMP_H, REACH, WIN_POINTS,
  side, timeToHeight, posAt, arcTo, shotTo, heightAtNet, rand, clamp,
} from './rules';
import { Animator, type PoseName, type Mask, type Rig } from './rig';
import type { ClipName } from './motion';
import type { World } from './world';
import type { Input } from './input';
import type { Audio } from './audio';
import type { Passive } from './roster';
import { Fx } from './fx';

export interface Skill {
  react: number; speed: number; passErr: number; spikeQ: [number, number];
  blockProb: number; serveFault: number; hitProb: number; reach: number;
}
export const SKILLS: Record<'easy' | 'normal' | 'hard' | 'mate', Skill> = {
  easy: { react: 0.38, speed: 4.8, passErr: 1.5, spikeQ: [0.25, 0.65], blockProb: 0.3, serveFault: 0.12, hitProb: 0.8, reach: 0.85 },
  normal: { react: 0.25, speed: 5.5, passErr: 1.0, spikeQ: [0.4, 0.85], blockProb: 0.4, serveFault: 0.07, hitProb: 0.9, reach: 0.95 },
  hard: { react: 0.1, speed: 6.6, passErr: 0.5, spikeQ: [0.65, 1.0], blockProb: 0.7, serveFault: 0.03, hitProb: 0.97, reach: 1.15 },
  mate: { react: 0.16, speed: 6.0, passErr: 0.55, spikeQ: [0.5, 0.9], blockProb: 0.55, serveFault: 0.05, hitProb: 0.96, reach: 1.05 },
};

type Kind = 'bump' | 'set' | 'spike' | 'over';
export type Grade = 'early' | 'nice' | 'late';
export type Play = 'quick' | 'open' | 'back' | 'feint';
export const PLAYS: { id: Play; name: string; desc: string }[] = [
  { id: 'quick', name: 'クイック', desc: '低く速いトス。ブロックが間に合いにくい' },
  { id: 'open', name: 'オープン', desc: '高いトスで、しっかり打ち込む' },
  { id: 'back', name: 'バック', desc: '後ろから打つ。ブロックの上を越えやすい' },
  { id: 'feint', name: 'フェイント', desc: 'ブロックの裏にふわっと落とす' },
];
type Role = 'none' | 'setter' | 'approach' | 'block' | 'back' | 'cover' | 'base';
const SPIKE_H = REACH + 0.85 - 0.08;
const PASS_H = 0.95; // レシーブ: 腕に当たる高さ
const SET_H = 2.05; // トス: 頭の上
const SERVE_H = 2.55; // サーブを打つ高さ
const NICE = 0.085; // ナイスの幅(秒)
const EARLY_MAX = 0.6; // これより早い押しは数えない
const LATE_MAX = 0.3;

function vibrate(ms: number) {
  try { navigator.vibrate?.(ms); } catch { /* 使えない端末 */ }
}

interface Commit { kind: Kind; q: number; grade: Grade }

class Player {
  pos = new THREE.Vector3(); // x,z は床、y はジャンプの高さ
  vel = new THREE.Vector3();
  facing = 0;
  airborne = false;
  role: Role = 'base';
  roleTarget = new THREE.Vector3();
  reactUntil = 0;
  jumpAt: number | null = null;
  // 人の入力
  commit: Commit | null = null; // 早めに押した → ボールが来たら当てる
  crossT = -99; // ボールが打点を過ぎた時刻(遅れて押したとき用)
  jumpGrade: Grade | null = null;
  minD = 99; minT = -99; // 空中でボールに一番近づいた距離と時刻
  // 動き
  actPose: PoseName | null = null;
  actMask: Mask = 'upper';
  actT = 0;
  landT = 0;
  spikeDone = false;
  celebrate: ClipName = 'yes';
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
  hand(out = new THREE.Vector3()) {
    // スパイクで手が届く位置(体の少し前)
    return out.set(this.pos.x - this.side * 0.2, this.pos.y + REACH, this.pos.z);
  }
  get spikeH() {
    return SPIKE_H + (this.pv.jump ?? 0);
  }
  act(p: PoseName, t: number, mask: Mask = 'upper') { this.actPose = p; this.actT = t; this.actMask = mask; }
}

export interface Prompt { t: number | null; at: THREE.Vector3 | null; good: boolean }
export interface GameEvents {
  popup(text: string, cls?: string): void;
  judge(g: Grade, at: THREE.Vector3): void;
  score(s: [number, number], serveTeam: number): void;
  over(win: boolean, s: [number, number]): void;
}

type Phase = 'intro' | 'serve' | 'toss' | 'rally' | 'dead' | 'over';
interface PendingShot { p: Player; kind: 'spike' | 'serve'; q: number; until: number; dir: number | null; perfect: boolean }

export class Game {
  players: Player[] = [];
  ball = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), prevY: 0 };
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
  controlled: Player;
  nextControl: Player | null = null; // 相手のスパイクがネットを越えたら操作を移す先
  attacker: Player | null = null; // 今スパイクを打とうとしている選手
  tossHitDone = false;
  prompt: Prompt | null = null;
  actionLabel: string | null = null; // ボタンの表示
  humanPlay: Play = 'open';
  curPlay: [Play, Play] = ['open', 'open'];
  playWindow = false;
  // 3タッチの出来(レシーブ・トス)
  chain: number[] = [];
  chainNice: boolean[] = [];
  log: string[] = [];
  // 手ごたえ
  fx: Fx;
  hitstop = 0;
  timeScale = 1;
  shake = 0;
  zoom = 0; // 自分のスパイクで少し寄る
  private pending: PendingShot | null = null;
  private tmp = new THREE.Vector3();
  private tmp2 = new THREE.Vector3();

  constructor(
    private world: World,
    rigs: Rig[],
    oppSkill: Skill,
    passives: Passive[],
    private input: Input,
    private audio: Audio,
    private ev: GameEvents,
  ) {
    rigs.forEach((rig, i) => {
      const team = (i < 2 ? 0 : 1) as 0 | 1;
      const ring = world.rings[team].clone();
      ring.material = (ring.material as THREE.Material).clone();
      ring.rotation.x = -Math.PI / 2;
      world.scene.add(ring);
      world.scene.add(rig.root);
      const p = new Player(i, team, rig, team === 0 ? SKILLS.mate : oppSkill, ring, passives[i] ?? { name: '', desc: '' });
      if (rig.vrm?.lookAt) rig.vrm.lookAt.target = world.ball;
      this.players.push(p);
    });
    this.fx = new Fx(world.scene);
    this.controlled = this.players[0];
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
  isHuman(p: Player) { return p === this.controlled && p.team === 0; }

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
      p.commit = null;
      p.crossT = -99;
      p.jumpGrade = null;
    }
    this.server = server;
    this.assign = null;
    this.attacker = null;
    this.nextControl = null;
    this.touches = 0;
    this.blockedThisFlight = false;
    this.tossHitDone = false;
    this.lastTeam = st;
    this.chain = [];
    this.chainNice = [];
    this.pending = null;
    this.controlled = st === 0 ? server : this.team(0)[0];
    this.input.clear();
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
    this.ball.pos.set(s.pos.x - s.side * 0.3, 1.5, s.pos.z + 0.1);
    this.ball.vel.set(-s.side * 0.25, 5.3, 0);
    this.phase = 'toss';
    this.phaseT = 0;
    s.act('serveToss', 1.2);
    this.audio.play('set', 0.35, 1.3);
  }

  private serveHit(q: number, dir: number | null, perfect = false) {
    const s = this.server!;
    const rs = -s.side;
    const human = this.isHuman(s);
    let tx: number, tz: number;
    if (human) {
      tx = rs * (6.2 + q * 1.6);
      tz = dir ? dir * 3.3 : clamp(s.pos.z * 0.5, -2, 2);
    } else {
      const g = this.findGap(1 - s.team, 3.5, 8.2);
      tx = g.x; tz = g.z;
    }
    const err = (1 - q) * 1.4;
    tx += rand(-err, err);
    tz += rand(-err, err);
    let fault = false;
    if (!human && Math.random() < s.skill.serveFault) fault = true;
    if (fault) {
      if (Math.random() < 0.5) tx = rs * rand(9.6, 11);
      else tx = rs * 1.0;
    }
    const sq = clamp(q + (s.pv.serve ?? 0), 0, 1.2);
    this.ball.vel.copy(this.solveClear(this.ball.pos, tx, tz, 9.5 + 5.5 * sq * (perfect ? 1.1 : 1), !fault || Math.abs(tx) > 9));
    s.act('spikeHit', 0.45);
    this.hitSound(q, true);
    this.impact(s.team, 0.4 + 0.4 * q, human ? 0.06 : 0.04, human && q > 0.9);
    this.lastTeam = s.team;
    this.lastToucher = s;
    this.lastKind = 'serve';
    this.touches = 0;
    this.blockedThisFlight = false;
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
  private predict(h: number) {
    const b = this.ball;
    const t = timeToHeight(b.pos.y, b.vel.y, h);
    if (t === null) return null;
    return { t, p: posAt(b.pos, b.vel, t, new THREE.Vector3()) };
  }

  private assignReceive(team: 0 | 1, react = true) {
    const pr = this.predict(PASS_H) ?? this.predict(0.2);
    const ps = this.team(team);
    const at = pr?.p ?? this.ball.pos;
    let recv = ps[0];
    let best = 1e9;
    for (const p of ps) {
      // ブロックで跳んでいる選手ではなく、後ろの選手が拾う
      const d = Math.hypot(p.pos.x - at.x, p.pos.z - at.z) + (p.role === 'block' || p.airborne ? 4 : 0);
      if (d < best) { best = d; recv = p; }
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
      p.commit = null;
      p.crossT = -99;
      if (react) p.reactUntil = this.now + p.skill.react * (team === 0 && p === recv ? 0 : 1);
    }
    if (team === 0) {
      this.playWindow = true;
      this.chain = [];
      this.chainNice = [];
      // 相手のスパイク中はブロックの操作を残し、ネットを越えたら切り替える
      if (blocking && this.controlled === other) this.nextControl = recv;
      else this.controlled = recv;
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

  // ---------------- 打つ ----------------
  private hit(p: Player, kind: Kind, q: number, dive = false, dir: number | null = null, perfect = false) {
    if (import.meta.env.DEV) this.log.push(`${this.now.toFixed(1)} hit p${p.id} ${kind} q=${q.toFixed(2)} y=${this.ball.pos.y.toFixed(2)}`);
    const b = this.ball;
    const s = p.side;
    const sameTeam = this.lastTeam === p.team && this.lastKind !== 'serve' && this.lastKind !== 'block';
    this.touches = sameTeam ? this.touches + 1 : 1;
    this.lastTeam = p.team;
    this.lastToucher = p;
    this.blockedThisFlight = false;
    p.commit = null;
    p.crossT = -99;
    const human = this.isHuman(p);
    const incoming = Math.hypot(b.vel.x, b.vel.z);
    const v = new THREE.Vector3();

    if (kind === 'bump' && this.touches >= 2) kind = this.touches === 2 ? 'set' : 'over';
    if (kind === 'set' && this.touches >= 3) kind = 'over';

    if (kind === 'bump') {
      // レシーブ → セッターの位置へ。うまいほど正確
      const e = (1 - q) * 2.0 * (human ? 1 : p.skill.passErr) + Math.max(0, incoming - 13) * 0.06;
      let tx = s * 1.1 + rand(-e, e) * 0.8, tz = 0.4 + rand(-e, e);
      if (q < 0.25 && Math.random() < 0.35) { tx = s * rand(2, 7); tz = rand(-5, 5); } // はじいた
      tx = s > 0 ? Math.max(tx, 0.4) : Math.min(tx, -0.4);
      arcTo(b.pos, tx, SET_H, tz, 4.3 + rand(-0.3, 0.3) * (1 - q), v);
      p.act(dive ? 'dive' : 'bump', dive ? 0.9 : 0.5, dive ? 'full' : 'upper');
      this.ball.vel.copy(v);
      this.lastKind = 'bump';
      if (p.team === 0) { this.chain.push(q); this.chainNice.push(q >= 0.99); }
      const setter = this.mate(p);
      this.assign = { p: setter, kind: 'set', h: SET_H };
      const pr = this.predict(SET_H);
      if (!pr || pr.p.y < SET_H - 0.1) this.assign.h = PASS_H;
      setter.reactUntil = this.now + (p.team === 0 ? 0 : setter.skill.react * 0.5);
      setter.commit = null;
      setter.crossT = -99;
      const play = p.team === 0 ? this.humanPlay : this.aiPlay();
      this.curPlay[p.team] = play;
      p.role = 'approach';
      p.roleTarget.set(s * (play === 'back' ? 4.8 : play === 'quick' ? 2.4 : 3.8), 0, clamp(p.pos.z, -3, 3));
      if (Math.abs(p.roleTarget.z) < 1.2) p.roleTarget.z = p.pos.z >= 0 ? 2.2 : -2.2;
      if (play === 'quick') p.roleTarget.z = clamp(p.roleTarget.z, -1.6, 1.6);
      setter.role = 'none';
      if (p.team === 0) this.controlled = setter; // 次に触る選手へ
      this.hitSound(q * 0.6, false);
      this.impact(p.team, 0.2 + 0.2 * q, human && q > 0.95 ? 0.045 : 0.02, human && q > 0.95);
    } else if (kind === 'set') {
      // トス → アタッカーへ。レシーブとトスがうまいほど、いつも同じ読みやすい球になる
      const atk = this.mate(p);
      const play = this.curPlay[p.team];
      let qq = q;
      if (p.team === 0) {
        const qr = this.chain[0] ?? 0.6;
        qq = clamp(q * 0.6 + qr * 0.4, 0, 1);
        this.chain.push(q);
        this.chainNice.push(q >= 0.99);
      }
      const e = (1 - qq) * 1.5 * (p.team === 0 ? 1 : p.skill.passErr) * (1 - (p.pv.set ?? 0));
      let tz = clamp(atk.role === 'approach' ? atk.roleTarget.z : atk.pos.z, -3.4, 3.4) + rand(-e, e);
      let tx = s * (0.9 + rand(0, e * 0.6));
      // 乱れたトスは高さもばらつく(タイミングが読みにくい)
      let apex = 4.7 + rand(-1, 1) * e * 0.7;
      if (play === 'quick') { tx = s * (0.8 + rand(0, e * 0.4)); tz = clamp(tz, -1.8, 1.8); apex = atk.spikeH + 0.45 + rand(0, e * 0.4); }
      if (play === 'back') { tx = s * (3.7 + rand(0, e * 0.5)); apex = 4.5 + rand(-1, 1) * e * 0.6; }
      arcTo(b.pos, tx, atk.spikeH, tz, apex, v);
      p.act('set', 0.5);
      this.audio.play('set', 0.7 + 0.3 * q, 0.95 + 0.1 * q);
      this.ball.vel.copy(v);
      this.lastKind = 'set';
      this.assign = { p: atk, kind: 'spike', h: atk.spikeH };
      this.playWindow = false;
      this.attacker = atk;
      atk.role = 'none';
      atk.spikeDone = false;
      atk.reactUntil = this.now;
      atk.jumpGrade = null;
      atk.minD = 99;
      atk.commit = null;
      p.role = 'cover';
      p.roleTarget.set(s * 3.5, 0, -Math.sign(tz || 1) * 1.5);
      const pr = this.predict(atk.spikeH);
      if (pr && atk.team !== 0) atk.jumpAt = this.now + pr.t - atk.apexT - rand(0, 0.04);
      if (atk.team === 0) this.controlled = atk;
      this.setupBlock((1 - p.team) as 0 | 1, pr?.p.z ?? tz, play);
      if (p.team === 1) this.ev.popup(`相手: ${PLAYS.find((x) => x.id === play)!.name}`, 'ok');
      this.impact(p.team, 0.2 + 0.15 * q, human && q > 0.95 ? 0.04 : 0.015, human && q > 0.95);
    } else if (kind === 'spike') {
      const rs = -s;
      let tx: number, tz: number;
      if (p.team === 0) {
        // 方向なし → 正面、左右 → 打ち分け(画面の右 = +z)
        tx = rs * (5.4 + q * 2.4);
        tz = dir ? clamp(dir * 3.5 + p.pos.z * 0.15, -4, 4) : clamp(p.pos.z, -3.6, 3.6);
      } else {
        const g = this.findGap(1 - p.team, 1.5, 8.3);
        tx = g.x; tz = g.z;
      }
      const e = (1 - q) * 1.4;
      tx += rand(-e, e); tz += rand(-e, e) * 0.7;
      const low = b.pos.y < NET_H + 0.2;
      let pw = clamp(q + (p.pv.power ?? 0), 0, 1.25);
      if (perfect) pw *= 1.25;
      if (this.curPlay[p.team] === 'feint') {
        const fz = p.team === 0 && dir ? dir * 3 : rand(-3.5, 3.5);
        arcTo(b.pos, rs * rand(1.0, 2.4), 0, fz, Math.max(b.pos.y, NET_H) + 0.8, v);
        this.ev.popup('フェイント!', p.team === 0 ? 'good' : 'bad');
        this.audio.play('bump', 0.6, 1.3);
      } else {
        v.copy(this.solveClear(b.pos, tx, tz, 10.5 + 7.5 * pw, !low && q > 0.25));
        this.hitSound(q, true, perfect);
      }
      this.ball.vel.copy(v);
      p.act('spikeHit', 0.4);
      p.spikeDone = true;
      this.lastKind = 'spike';
      this.attacker = null;
      this.assignReceive((1 - p.team) as 0 | 1);
      this.sendCover(p.team);
      this.blockPenalty = 0;
      const feint = this.curPlay[p.team] === 'feint';
      this.impact(p.team, feint ? 0.25 : 0.55 + 0.45 * q + (perfect ? 0.3 : 0), feint ? 0.03 : p.team === 0 ? 0.1 + (perfect ? 0.06 : 0) : 0.06, perfect || (p.team === 0 && q > 0.95));
      if (!feint) this.fx.resetTrail();
      if (perfect) {
        this.ev.popup('パーフェクト スパイク!!', 'perfect');
        this.zoom = 1;
      } else if (p.team === 1 && q > 0.85 && !feint) this.ev.popup('スパイク!', 'bad');
    } else {
      // つなぐだけ(相手コートへ返す)
      const g = this.findGap(1 - p.team, 4, 8);
      arcTo(b.pos, g.x, 0, g.z + rand(-1, 1) * (1 - q), 4.3, v);
      this.ball.vel.copy(v);
      p.act(b.pos.y > 1.6 ? 'set' : 'bump', 0.45);
      this.audio.play('bump', 0.8);
      this.lastKind = 'over';
      this.attacker = null;
      this.assignReceive((1 - p.team) as 0 | 1);
      this.sendCover(p.team);
      this.impact(p.team, 0.2, 0.02);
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
    return r < 0.25 ? 'quick' : r < 0.6 ? 'open' : r < 0.8 ? 'back' : 'feint';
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
    blocker.jumpGrade = null;
    back.role = 'back';
    back.roleTarget.set(s * 5.8, 0, -clamp(z, -3, 3) * 0.4);
    if (team === 0) { this.controlled = blocker; this.nextControl = null; }
    if (team !== 0) blocker.reactUntil = this.now + blocker.skill.react * 0.6 + (play === 'quick' ? 0.25 : 0);
  }

  // 当たった瞬間の手ごたえ(止め・ゆれ・光・振動)
  private impact(team: 0 | 1, strength: number, stop: number, perfect = false) {
    const human = team === 0;
    this.hitstop = Math.max(this.hitstop, stop);
    this.shake = Math.max(this.shake, strength * (human ? 0.3 : 0.2));
    const color = perfect ? 0xffd24a : team === 0 ? 0x5ad1ff : 0xff6a5a;
    this.fx.burst(this.ball.pos, strength, color);
    if (human) vibrate(Math.round(8 + strength * 30));
  }

  private judge(p: Player, g: Grade) {
    this.ev.judge(g, this.tmp2.set(p.pos.x, p.pos.y + 2.0, p.pos.z));
  }

  // ---------------- ラリーの終わり ----------------
  private endRally(winner: 0 | 1, reason: string) {
    if (this.phase === 'dead' || this.phase === 'over') return;
    if (import.meta.env.DEV) this.log.push(`${this.now.toFixed(1)} END winner=${winner} ${reason}`);
    this.phase = 'dead';
    this.phaseT = 0;
    this.score[winner]++;
    this.winnerCache = winner;
    this.audio.play('whistle', 0.5);
    if (winner === 0) this.audio.play('applause', 0.7);
    this.ev.popup(reason, winner === 0 ? 'good' : 'bad');
    this.ev.score(this.score, winner);
    this.assign = null;
    this.attacker = null;
    this.nextControl = null;
    this.playWindow = false;
    this.pending = null;
    for (const p of this.players) {
      p.jumpAt = null;
      p.actT = 0;
      p.commit = null;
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

  private winnerCache: 0 | 1 = 0;

  // ---------------- 人の操作 ----------------
  // いま押すと何をするか(ボタンの表示)
  private context(): 'serveToss' | 'serveHit' | 'bump' | 'set' | 'over' | 'jump' | 'spike' | 'block' | null {
    const c = this.controlled;
    if (c.team !== 0) return null;
    if (this.phase === 'serve' && this.server === c) return 'serveToss';
    if (this.phase === 'toss' && this.server === c && !this.tossHitDone) return 'serveHit';
    if (this.phase !== 'rally') return null;
    const a = this.assign;
    if (a && a.p === c) {
      if (a.kind === 'spike') {
        if (c.spikeDone) return null;
        if (c.airborne) return 'spike';
        return c.landT > 0 ? null : 'jump';
      }
      return a.kind === 'set' ? 'set' : a.kind === 'over' ? 'over' : 'bump';
    }
    if (c.role === 'block' && !c.airborne && this.ball.pos.x * c.side < 0.4) return 'block';
    return null;
  }

  private handleInput() {
    const press = this.input.takePress();
    const ctx = this.context();
    if (!press || !ctx) return;
    const c = this.controlled;
    switch (ctx) {
      case 'serveToss':
        if (this.phaseT > 0.4) this.toss();
        return;
      case 'serveHit': {
        const tc = timeToHeight(this.ball.pos.y, this.ball.vel.y, SERVE_H);
        const off = tc !== null ? -tc : this.ball.vel.y < 0 ? (SERVE_H - this.ball.pos.y) / Math.max(1, -this.ball.vel.y) : -1;
        if (off < -0.8) return; // 上がっている最中の早押しは数えない
        const g = this.grade(off);
        this.judge(c, g);
        this.tossHitDone = true;
        const q = this.quality(off);
        this.startShot({ p: c, kind: 'serve', q, until: 0, dir: press.dir, perfect: g === 'nice' });
        return;
      }
      case 'bump': case 'set': case 'over':
        this.pressPass(c, ctx);
        return;
      case 'jump': {
        const pr = this.predict(c.spikeH);
        // ボールが打点に来る瞬間に、ジャンプの頂点が来るのが理想
        const off = pr ? -(pr.t - c.apexT) : 0.25;
        const g = this.grade(off, 0.09);
        c.jumpGrade = g;
        this.judge(c, g);
        if (import.meta.env.DEV) this.log.push(`${this.now.toFixed(2)} JUMP off=${off.toFixed(2)} prt=${pr?.t.toFixed(2)} ball=${this.ball.pos.y.toFixed(2)} d=${Math.hypot(this.ball.pos.x - c.pos.x, this.ball.pos.z - c.pos.z).toFixed(2)}`);
        this.jump(c);
        return;
      }
      case 'spike':
        this.pressSpike(c, press.dir);
        return;
      case 'block': {
        const off = -(this.blockCrossTime() - c.apexT);
        const g = this.grade(off, 0.1);
        c.jumpGrade = g;
        this.judge(c, g);
        this.jump(c);
        return;
      }
    }
  }

  private grade(off: number, nice = NICE): Grade {
    return Math.abs(off) <= nice ? 'nice' : off < 0 ? 'early' : 'late';
  }
  // ずれ(秒) → 出来(0.3..1)
  private quality(off: number, nice = NICE) {
    const a = Math.abs(off);
    if (a <= nice) return 1;
    return clamp(1 - (a - nice) / (off < 0 ? 0.55 : 0.32), 0.3, 0.88);
  }

  // レシーブ・トス: ボールが打点に来る瞬間がベスト
  private pressPass(c: Player, kind: 'bump' | 'set' | 'over') {
    if (c.commit) return;
    const a = this.assign!;
    const b = this.ball;
    const h = a.h;
    let off: number;
    const tc = b.vel.y < 0 || b.pos.y > h ? timeToHeight(b.pos.y, b.vel.y, h) : null;
    if (tc !== null && b.pos.y >= h - 0.02) {
      if (tc > EARLY_MAX) return; // 早すぎ(まだ遠い)
      off = -tc;
    } else {
      off = c.crossT > 0 ? this.now - c.crossT : 0;
      if (off > LATE_MAX || b.pos.y < 0.3) return;
    }
    const g = this.grade(off);
    const q = this.quality(off);
    this.judge(c, g);
    const k: Kind = kind;
    if (off < -0.02) {
      // 早め → 構えて、ボールが来たら当てる
      c.commit = { kind: k, q, grade: g };
      c.act(k === 'set' || (k === 'over' && h > 1.5) ? 'set' : 'bump', clamp(-off + 0.25, 0.3, 0.9));
    } else {
      this.tryContact(c, k, q);
    }
  }

  private tryContact(p: Player, kind: Kind, q: number) {
    const b = this.ball;
    const d = Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z);
    const reach = 1.5 + (p.pv.dig ?? 0);
    if (b.pos.y < 0.22) return;
    if (d > reach + 0.9) {
      this.ev.popup('とどかない!', 'bad');
      p.commit = null;
      return;
    }
    const dive = d > reach;
    if (dive) {
      // 飛びついて拾う
      p.facing = Math.atan2(b.pos.x - p.pos.x, b.pos.z - p.pos.z);
      p.vel.x = (b.pos.x - p.pos.x) * 3;
      p.vel.z = (b.pos.z - p.pos.z) * 3;
    }
    this.hit(p, kind, q * (dive ? 0.6 : 1), dive);
  }

  private aiContact(p: Player, kind: Kind) {
    const b = this.ball;
    const d = Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z);
    if (this.touches === 0 || this.lastTeam !== p.team) {
      const land = this.predict(0.1);
      if (land && (Math.abs(land.p.x) > COURT.halfLen + 0.4 || Math.abs(land.p.z) > COURT.halfWid + 0.4) && Math.random() < 0.85) return;
    }
    const r = p.skill.reach + (p.pv.dig ?? 0);
    if (d <= r) {
      if (Math.random() < p.skill.hitProb) this.hit(p, kind, rand(0.45, 1) * (1 - 0.3 * (d / r)));
    } else if (d <= r + 1.0 && Math.random() < 0.55) {
      this.hit(p, kind, rand(0.2, 0.5), true);
    }
  }

  private jump(p: Player) {
    if (p.airborne) return;
    p.airborne = true;
    p.pos.y = 0.001;
    p.vel.y = p.jumpV;
    p.jumpAt = null;
    p.minD = 99;
    p.minT = -99;
    this.audio.play('thud', 0.25, 1.6);
  }

  // スパイクの2回目: 空中でボールが打点に来た瞬間がベスト
  private pressSpike(c: Player, dir: number | null) {
    if (c.commit || this.pending) return;
    const dNow = c.hand(this.tmp).distanceTo(this.ball.pos);
    const { d: best, t: bestT } = this.closest(c);
    let off: number;
    if (bestT > 0 && best < 0.95) {
      off = -bestT;
    } else if (dNow < 1.1 && c.minT > 0) {
      off = this.now - c.minT;
      if (off > 0.22) return;
    } else {
      // 空振り
      c.act('spikeHit', 0.3);
      this.judge(c, bestT > 0 ? 'early' : 'late');
      return;
    }
    const g = this.grade(off, 0.065);
    this.judge(c, g);
    if (import.meta.env.DEV) this.log.push(`${this.now.toFixed(2)} SPK off=${off.toFixed(2)} best=${best.toFixed(2)} dNow=${dNow.toFixed(2)} py=${c.pos.y.toFixed(2)} vy=${c.vel.y.toFixed(2)} by=${this.ball.pos.y.toFixed(2)}`);
    // 打点の高さ(ネットより上ほど強く打てる)
    const hq = clamp((this.ball.pos.y - NET_H) / 0.7, 0.35, 1);
    const jq = c.jumpGrade === 'nice' ? 1 : 0.9;
    const q = clamp(this.quality(off, 0.065) * (0.55 + 0.45 * hq) * jq, 0.2, 1);
    const perfect = g === 'nice' && this.chainNice.length >= 2 && this.chainNice.every(Boolean);
    if (off < -0.02) {
      c.commit = { kind: 'spike', q, grade: g };
      this.pendingDir = dir;
      this.pendingPerfect = perfect;
    } else {
      this.startShot({ p: c, kind: 'spike', q, until: 0, dir, perfect });
    }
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
  private pendingDir: number | null = null;
  private pendingPerfect = false;

  // 打つ瞬間に一瞬止めて、スマホは指を離したときの向きで打つ
  private startShot(s: PendingShot) {
    s.until = this.now + 0.2;
    this.pending = s;
    s.p.act('spikeHit', 0.4);
    if (s.dir !== null || !this.input.held) this.resolveShot();
  }

  private resolveShot() {
    const s = this.pending;
    if (!s) return;
    this.pending = null;
    const dir = s.dir ?? (this.input.held ? this.input.swipeDir() : this.input.releaseDir ?? 0);
    if (s.kind === 'serve') this.serveHit(s.q, dir, s.perfect);
    else this.hit(s.p, 'spike', s.q, false, dir, s.perfect);
  }

  // 相手の打球がネットを越えるまでの時間(ブロックの目安)
  private blockCrossTime() {
    const at = this.attacker;
    if (at && at.team === 1) {
      const toApex = at.airborne ? Math.max(0, (at.vel.y) / PG) : at.jumpAt !== null ? Math.max(0, at.jumpAt - this.now) + at.apexT : null;
      if (toApex !== null) return toApex + Math.abs(at.pos.x) / 16 + 0.02;
      const pr = this.predict(at.spikeH);
      if (pr) return pr.t + 0.1;
    }
    return 0.5;
  }

  // パス・トス: ボールが高さ h を下向きに通る瞬間
  private checkPassContact(prevY: number) {
    const a = this.assign;
    if (!a || this.phase !== 'rally') return;
    if (a.kind === 'spike') return;
    const p = a.p;
    const h = a.h;
    const b = this.ball;
    if (!(prevY > h && b.pos.y <= h && b.vel.y < 0)) return;
    if (Math.sign(b.pos.x) !== p.side && Math.abs(b.pos.x) > 0.3) return;
    if (this.isHuman(p)) {
      if (p.commit) this.tryContact(p, p.commit.kind, p.commit.q);
      else p.crossT = this.now;
    } else {
      this.aiContact(p, a.kind);
    }
  }

  // スパイク: 空中で手の近くにボールが来たら
  private checkSpikeContact() {
    const a = this.assign;
    if (!a || a.kind !== 'spike' || this.phase !== 'rally') return;
    const p = a.p;
    if (!p.airborne || p.spikeDone) return;
    const hand = p.hand(this.tmp);
    const d = hand.distanceTo(this.ball.pos);
    const next = this.tmp2.copy(this.ball.pos).addScaledVector(this.ball.vel, 1 / 240);
    next.y -= p.vel.y / 240;
    const closing = next.distanceTo(hand) < d - 0.0005;
    if (d < p.minD) { p.minD = d; p.minT = this.now; }
    if (p.team === 0) {
      if (p.commit && !closing && d < 1.0) {
        const c = p.commit;
        p.commit = null;
        this.startShot({ p, kind: 'spike', q: c.q, until: 0, dir: this.pendingDir, perfect: this.pendingPerfect });
      } else if (!p.commit && !closing && d < 0.75 && this.now - p.minT > 0.18) {
        // 打てなかった → 体に当たって相手へ(ラリーは続く)
        this.ev.popup('おしい!', 'ok');
        this.hit(p, 'over', 0.3);
      }
      return;
    }
    if (d > 0.85 || closing) return;
    this.hit(p, 'spike', rand(p.skill.spikeQ[0], p.skill.spikeQ[1]));
  }

  // ---------------- 毎フレーム ----------------
  update(realDt: number) {
    realDt = Math.min(realDt, 1 / 20);
    this.shake = Math.max(0, this.shake - realDt * 1.6);
    this.zoom = Math.max(0, this.zoom - realDt * 1.2);
    // 自分がスパイクで跳んでいる間は少しスロー
    const c = this.controlled;
    const a = this.assign;
    const slow = this.phase === 'rally' && !!a && a.p === c && c.team === 0 && a.kind === 'spike' && c.airborne && !c.spikeDone;
    const target = slow ? 0.55 : 1;
    this.timeScale += (target - this.timeScale) * (1 - Math.exp(-(slow ? 14 : 6) * realDt));
    let dt = realDt * this.timeScale;
    if (this.pending) {
      // 打つ瞬間で止めて、向きの入力を待つ
      dt = realDt * 0.02;
      this.hitstop = Math.max(this.hitstop, 0.04);
      if (!this.input.held || this.now >= this.pending.until || (this.pendingWait += realDt) > 0.22) {
        this.pendingWait = 0;
        this.resolveShot();
      }
    } else if (this.hitstop > 0) {
      this.hitstop -= realDt;
      dt = realDt * 0.03;
    }
    this.now += dt;
    this.phaseT += dt;
    this.handleInput();

    if (this.phase === 'intro' && this.phaseT > 1.6) {
      this.phase = 'serve';
      this.phaseT = 0;
    }
    if (this.phase === 'serve') {
      this.holdBall();
      if (this.server && this.server.team !== 0 && this.phaseT > 1.3) this.toss();
      if (this.server && this.server.team === 0 && this.server !== this.controlled) this.controlled = this.server;
    }
    if (this.phase === 'dead' && this.phaseT > 2.6) {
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

    this.updateBall(dt);
    this.updatePlayers(dt);
    this.updatePrompt();
    this.syncVisuals(dt, realDt);
  }
  private pendingWait = 0;

  private updateBall(dt: number) {
    if (this.phase === 'serve' || this.phase === 'intro') return;
    const b = this.ball;
    const steps = 4;
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      if (this.pending) break;
      const prev = this.tmp.copy(b.pos);
      b.vel.y -= G * h;
      b.pos.addScaledVector(b.vel, h);
      const live = this.phase === 'rally' || this.phase === 'toss';

      // サーブのトス
      if (this.phase === 'toss') {
        const s = this.server!;
        if (!this.tossHitDone && prev.y > SERVE_H && b.pos.y <= SERVE_H && b.vel.y < 0 && s.team !== 0) {
          this.tossHitDone = true;
          this.serveHit(rand(0.5, 1), null);
        }
        if (this.phase === 'toss' && b.pos.y < 1.0) {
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
          const t = (b.pos.x < 0 ? 0 : 1) as 0 | 1;
          // ネットを越えた → 後ろの選手に操作を移す
          if (t === 0 && this.nextControl) { this.controlled = this.nextControl; this.nextControl = null; }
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
            const top = p.pos.y + REACH + 0.3, bottom = p.pos.y + 1.75;
            if (b.pos.y < bottom || b.pos.y > top || Math.abs(b.pos.z - p.pos.z) > 0.55 + (p.pv.block ?? 0)) continue;
            this.blockedThisFlight = true;
            const human = p.team === 0 && (this.controlled === p || this.nextControl !== null);
            if (human) {
              // 人のブロックは、手が出ていれば必ず触れる。タイミングがナイスならシャットアウト
              this.doBlock(p, p.jumpGrade === 'nice' ? Math.random() < 0.6 : Math.random() < 0.2);
            } else {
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
        const spd = Math.abs(b.vel.y);
        b.vel.y = spd * 0.45;
        b.vel.x *= 0.7;
        b.vel.z *= 0.7;
        if (spd > 1.5) this.audio.play('thud', Math.min(1, spd / 10));
        if (live && this.phase === 'rally') {
          this.fx.floor(b.pos, 0xffffff);
          this.shake = Math.max(this.shake, Math.min(0.3, spd / 40));
          this.hitstop = Math.max(this.hitstop, 0.06);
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

      this.checkPassContact(prev.y);
      this.checkSpikeContact();
      this.checkMissedSpike();
    }
    this.ball.prevY = b.pos.y;
  }

  // 跳ばなかった・早すぎて着地した → まだ触れるならレシーブでつなぐ
  private checkMissedSpike() {
    const a = this.assign;
    if (!a || a.kind !== 'spike' || this.phase !== 'rally') return;
    const p = a.p;
    if (p.airborne || p.spikeDone) return;
    const b = this.ball;
    if (b.vel.y < 0 && b.pos.y < p.spikeH - 0.5) {
      this.assign = { p, kind: this.touches >= 2 ? 'over' : 'bump', h: PASS_H };
      p.commit = null;
      p.crossT = -99;
      this.attacker = null;
    }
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
    p.commit = null;
    p.crossT = -99;
    if (t === 0) { this.controlled = p; this.nextControl = null; }
  }

  private doBlock(p: Player, stuff: boolean) {
    if (import.meta.env.DEV) this.log.push(`${this.now.toFixed(1)} BLOCK p${p.id} stuff=${stuff}`);
    const b = this.ball;
    const human = p.team === 0;
    if (stuff) {
      b.vel.set(-b.vel.x * 0.35, 1.2, b.vel.z * 0.3 + rand(-1, 1));
      b.pos.x = -p.side * 0.25;
      this.lastTeam = p.team;
      this.lastKind = 'block';
      this.touches = 0;
      this.ev.popup('ブロック!', human ? 'perfect' : 'bad');
      this.audio.play('spike', 0.9, 0.8);
      this.nextControl = null;
      this.assignReceive((1 - p.team) as 0 | 1);
    } else {
      b.vel.set(p.side * rand(1.5, 3), rand(4.5, 6), rand(-1, 1));
      b.pos.x = p.side * 0.3;
      this.lastTeam = p.team;
      this.lastKind = 'block';
      this.touches = 0;
      this.ev.popup('ワンタッチ!', 'ok');
      this.audio.play('bump', 0.7, 1.2);
      this.nextControl = null;
      this.assignReceive(p.team, false);
      if (this.assign && this.assign.p === p) {
        this.assign.p = this.mate(p);
        if (p.team === 0) this.controlled = this.assign.p;
        this.mate(p).role = 'none';
        p.role = 'setter';
        p.roleTarget.set(p.side * 1.0, 0, 0.4);
      }
      if (p.team === 0) this.controlled = this.assign?.p ?? this.controlled;
    }
    p.act('block', 0.5);
    this.impact(p.team, 0.9, 0.12, human && stuff);
  }

  private updatePlayers(dt: number) {
    const a = this.assign;
    for (const p of this.players) {
      if (p.role === 'block' && p.team !== 0 && p.jumpAt === null && this.attacker && this.attacker.team !== p.team && this.attacker.airborne && !p.airborne) {
        p.jumpAt = this.now + rand(0.0, 0.14);
      }
      // 自分のチームのブロッカーが操作対象でないとき(後ろの選手を操作中)は自動で跳ぶ
      if (p.role === 'block' && p.team === 0 && p !== this.controlled && p.jumpAt === null && this.attacker?.team === 1 && this.attacker.airborne && !p.airborne) {
        p.jumpAt = this.now + rand(0.0, 0.1);
      }
    }
    for (const p of this.players) {
      let tx = p.roleTarget.x, tz = p.roleTarget.z;
      let canMove = this.phase === 'rally' && this.now >= p.reactUntil;
      if (this.phase === 'rally' && a && a.p === p) {
        let pr = a.kind === 'spike' ? this.predict(a.p.spikeH) : this.predict(a.h);
        if (!pr) pr = this.predict(PASS_H) ?? this.predict(0.2);
        if (pr) {
          const back = a.kind === 'spike' ? 0.15 : 0.25;
          tx = pr.p.x + p.side * back;
          tz = pr.p.z;
        }
      } else if (p.role === 'block') {
        const pr = this.attacker ? this.predict(this.attacker.spikeH) : null;
        if (pr) tz = clamp(pr.p.z, -4.2, 4.2);
        else if (this.attacker) tz = this.attacker.pos.z;
        tx = p.side * 0.5;
      }
      if (this.phase === 'serve' || this.phase === 'intro' || this.phase === 'toss') canMove = false;

      const v = p.vel;
      let wantX = 0, wantZ = 0;
      const speed = (p.team === 0 ? 6.4 : p.skill.speed) * (p.pv.speed ?? 1);
      if (canMove && p.actPose !== 'dive') {
        const dx = tx - p.pos.x, dz = tz - p.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.04) {
          const s = Math.min(speed, d * 5);
          wantX = (dx / d) * s;
          wantZ = (dz / d) * s;
        }
      }
      const accel = p.airborne ? 3 : p.actT > 0 && p.actPose === 'dive' ? 2 : 26;
      const k = 1 - Math.exp(-accel * dt);
      v.x += (wantX - v.x) * k;
      v.z += (wantZ - v.z) * k;
      p.pos.x += v.x * dt;
      p.pos.z += v.z * dt;
      const s = p.side;
      if (this.phase !== 'serve' && this.phase !== 'toss') {
        if (s < 0) p.pos.x = clamp(p.pos.x, -12, -0.3);
        else p.pos.x = clamp(p.pos.x, 0.3, 12);
      }
      p.pos.z = clamp(p.pos.z, -7, 7);

      if (p.jumpAt !== null && this.now >= p.jumpAt && !p.airborne) this.jump(p);
      if (p.airborne) {
        p.pos.y += v.y * dt;
        v.y -= PG * dt;
        if (p.pos.y <= 0) {
          p.pos.y = 0;
          v.y = 0;
          p.airborne = false;
          p.landT = 0.32;
          p.anim.play('jumpLand', { restart: true, fade: 0.06, speed: 1.6, at: 0.15 });
        }
      }
      if (p.landT > 0) p.landT -= dt;

      // 向き: 基本はネットの方、遠くへ走るときは進む方向
      const hs = Math.hypot(v.x, v.z);
      let face = s < 0 ? Math.PI / 2 : -Math.PI / 2;
      if (hs > 3.2 && !p.airborne && p.actT <= 0) {
        const runFace = Math.atan2(v.x, v.z);
        const dot = Math.cos(runFace - face);
        if (dot < 0.5) face = runFace;
      }
      if (!(p.actPose === 'dive' && p.actT > 0)) {
        let df = face - p.facing;
        df = Math.atan2(Math.sin(df), Math.cos(df));
        p.facing += df * (1 - Math.exp(-10 * dt));
      }
      this.animate(p, hs, dt);
    }
  }

  // 下地のモーションと、重ねるポーズを決める
  private animate(p: Player, hs: number, dt: number) {
    const an = p.anim;
    const a = this.assign;
    if (p.actT > 0) p.actT -= dt;
    const acting = p.actT > 0 && p.actPose;

    if (this.phase === 'dead' || this.phase === 'over') {
      const won = this.phase === 'over' ? (this.score[0] > this.score[1] ? 0 : 1) === p.team : this.winnerCache === p.team;
      if (!p.airborne) an.play(won ? p.celebrate : 'no', { fade: 0.3 });
      an.setPose(null);
      return;
    }
    if (p.airborne) {
      const spiker = a && a.p === p && a.kind === 'spike';
      an.play(spiker ? 'bigJumpLoop' : 'jumpLoop', { fade: 0.08 });
      if (acting) an.setPose(p.actPose, 'upper', 22);
      else if (spiker && !p.spikeDone) an.setPose('spikeWind', 'upper', 16);
      else if (p.role === 'block') an.setPose('block', 'upper', 18);
      else an.setPose('jump', 'arms', 12);
      return;
    }
    if (p.landT > 0) {
      an.setPose(acting ? p.actPose : null, 'upper', 18);
      return;
    }
    if (this.phase === 'serve' || this.phase === 'intro' || this.phase === 'toss') {
      if (p === this.server) {
        an.play('idle', { fade: 0.2 });
        if (acting) an.setPose(p.actPose, 'upper', 14);
        else an.setPose(null);
      } else {
        an.play('crouch', { fade: 0.3, speed: 0.6 });
        an.setPose('ready', 'arms', 8);
      }
      return;
    }
    // ラリー中
    if (acting && p.actMask === 'full') {
      an.setPose(p.actPose, 'full', 18);
      return;
    }
    if (hs > 4.2) an.play('sprint', { fade: 0.15, speed: clamp(hs / 6.5, 0.7, 1.3) });
    else if (hs > 1.4) an.play('jog', { fade: 0.15, speed: clamp(hs / 3.6, 0.6, 1.4) });
    else an.play('crouch', { fade: 0.2, speed: 0.6 });
    if (acting) {
      an.setPose(p.actPose, 'upper', 20);
    } else if (a && a.p === p && a.kind !== 'spike' && (p.team === 1 || !this.isHuman(p))) {
      // CPU は打つ前に構える
      const t = timeToHeight(this.ball.pos.y, this.ball.vel.y, a.h);
      if (t !== null && t < 0.35) an.setPose(a.kind === 'set' && a.h > 1.5 ? 'set' : 'bump', 'upper', 14);
      else an.setPose(hs > 1.4 ? null : 'ready', 'arms', 8);
    } else {
      an.setPose(hs > 1.4 ? null : 'ready', 'arms', 8);
    }
  }

  private updatePrompt() {
    const c = this.controlled;
    const b = this.ball;
    this.prompt = null;
    const ctx = this.pending ? null : this.context();
    const labels: Record<string, string> = {
      serveToss: 'サーブ', serveHit: 'サーブ', bump: 'レシーブ', set: 'トス', over: 'レシーブ', jump: 'ジャンプ', spike: 'スパイク', block: 'ブロック',
    };
    this.actionLabel = ctx ? labels[ctx] : null;
    if (!ctx) return;
    if (ctx === 'serveHit') {
      const t = timeToHeight(b.pos.y, b.vel.y, SERVE_H);
      this.prompt = { t, at: b.pos, good: t !== null && t < NICE };
    } else if (ctx === 'bump' || ctx === 'set' || ctx === 'over') {
      if (c.commit) return;
      const t = timeToHeight(b.pos.y, b.vel.y, this.assign!.h);
      if (t !== null && t < 1.6) this.prompt = { t, at: b.pos, good: t < NICE };
    } else if (ctx === 'jump') {
      const pr = this.predict(c.spikeH);
      const t = pr ? pr.t - c.apexT : null;
      this.prompt = { t, at: b.pos, good: t !== null && Math.abs(t) < 0.09 };
    } else if (ctx === 'spike') {
      if (c.commit) return;
      const cl = this.closest(c);
      const t = cl.d < 0.95 ? cl.t : null;
      this.prompt = { t, at: b.pos, good: t !== null && t < 0.065 };
    } else if (ctx === 'block') {
      const t = this.blockCrossTime() - c.apexT;
      this.prompt = { t, at: this.attacker ? this.attacker.hand(new THREE.Vector3()) : b.pos, good: Math.abs(t) < 0.1 };
    }
  }

  updateFx(realDt: number, cam: THREE.Camera) {
    this.fx.update(realDt, cam, this.ball.pos, this.phase === 'rally' ? this.ball.vel.length() : 0);
  }

  private syncVisuals(dt: number, realDt: number) {
    const w = this.world;
    w.ball.position.copy(this.ball.pos);
    w.ball.rotation.x += this.ball.vel.z * dt * 3;
    w.ball.rotation.z -= this.ball.vel.x * dt * 3;
    w.ballShadow.position.set(this.ball.pos.x, 0.006, this.ball.pos.z);
    const sh = clamp(1 - this.ball.pos.y / 12, 0.3, 1);
    w.ballShadow.scale.setScalar(sh);
    const land = this.phase === 'rally' ? this.predict(0.1) : null;
    w.landing.visible = !!land && this.ball.pos.y > 0.4;
    if (land) w.landing.position.set(land.p.x, 0.008, land.p.z);
    for (const p of this.players) {
      p.rig.root.position.set(p.pos.x, p.pos.y, p.pos.z);
      p.rig.root.rotation.y = p.facing;
      // 飛びつき: 体ごと前へ倒す
      const diving = p.actPose === 'dive' && p.actT > 0;
      p.rig.root.rotation.x = 0;
      p.rig.body.rotation.x += ((diving ? 0.9 : 0) - p.rig.body.rotation.x) * (1 - Math.exp(-12 * dt));
      p.anim.update(dt);
      p.rig.vrm?.update(dt);
      // 足元のマーカー: 操作中の選手だけ大きく光らせる
      const me = p === this.controlled && p.team === 0;
      p.ring.position.set(p.pos.x, 0.007, p.pos.z);
      p.ring.visible = me || p.team === 1;
      const pulse = me ? 1.15 + Math.sin(this.now * 8) * 0.08 : 0.75;
      p.ring.scale.setScalar(pulse);
      (p.ring.material as THREE.MeshBasicMaterial).opacity = me ? 0.95 : 0.35;
    }
    w.arrow.visible = false;
    void realDt;
  }
}
