// 試合の進行・ボール・選手AI・プレイヤー操作
import * as THREE from 'three';
import {
  COURT, NET_H, BALL_R, G, PG, JUMP_H, REACH, WIN_POINTS,
  side, timeToHeight, posAt, arcTo, shotTo, heightAtNet, rand, clamp,
} from './rules';
import { Animator, type PoseName, type Rig } from './rig';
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
export type Play = 'quick' | 'open' | 'back' | 'feint';
export const PLAYS: { id: Play; name: string; desc: string }[] = [
  { id: 'quick', name: 'クイック', desc: '低く速いトス。ブロックが間に合いにくい' },
  { id: 'open', name: 'オープン', desc: '高いトスで、しっかり打ち込む' },
  { id: 'back', name: 'バック', desc: '後ろから打つ。ブロックの上を越えやすい' },
  { id: 'feint', name: 'フェイント', desc: 'ブロックの裏にふわっと落とす' },
];
type Role = 'none' | 'setter' | 'approach' | 'block' | 'back' | 'cover' | 'base';
const SPIKE_H = REACH + 0.85 - 0.08;
const PASS_H = 0.95;
const SET_H = 2.05;
const EARLY_WIN = 0.6; // 何秒前までのタップを受けつけるか
const LATE_WIN = 0.25; // 遅れたタップの猶予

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
  tapT = -99;
  lateUntil = -99;
  actPose: PoseName | null = null;
  actT = 0;
  spikeDone = false;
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
  // スパイクで一番高く届く高さ
  get spikeH() {
    return SPIKE_H + (this.pv.jump ?? 0);
  }
  act(p: PoseName, t: number) { this.actPose = p; this.actT = t; }
}

export interface Prompt { text: string; t: number | null; at: THREE.Vector3 | null; good: boolean }
export interface GameEvents {
  popup(text: string, cls?: string): void;
  score(s: [number, number], serveTeam: number): void;
  over(win: boolean, s: [number, number]): void;
}

type Phase = 'intro' | 'serve' | 'toss' | 'rally' | 'dead' | 'over';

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
  attacker: Player | null = null; // 今スパイクを打とうとしている選手
  tossHitDone = false;
  prompt: Prompt | null = null;
  humanPlay: Play = 'open'; // あなたのチームの次の攻撃
  curPlay: [Play, Play] = ['open', 'open'];
  playWindow = false; // 作戦を選べる時間
  log: string[] = []; // 開発用の記録
  // 手ごたえ: ヒットストップ・スロー・画面ゆれ
  fx: Fx;
  hitstop = 0;
  timeScale = 1;
  shake = 0;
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
  isHuman(p: Player) { return p === this.controlled; }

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
      p.tapT = -99;
      p.lateUntil = -99;
    }
    this.server = server;
    this.assign = null;
    this.attacker = null;
    this.touches = 0;
    this.blockedThisFlight = false;
    this.tossHitDone = false;
    this.lastTeam = st;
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
    this.ball.pos.set(s.pos.x - s.side * 0.4, 1.6, s.pos.z);
    this.ball.vel.set(-s.side * 0.25, 5.3, 0);
    this.phase = 'toss';
    this.phaseT = 0;
    s.act('serveToss', 1.2);
  }

  private serveHit(q: number) {
    const s = this.server!;
    const rs = -s.side;
    const human = this.isHuman(s);
    let tx: number, tz: number;
    if (human && this.input.aimSet) {
      tx = rs * clamp(5.2 + this.input.aim.y * 3, 1.5, 8.4);
      tz = clamp(this.input.aim.x * 3.9, -4.1, 4.1);
    } else {
      const g = this.findGap(1 - s.team, 3.5, 8.2);
      tx = g.x; tz = g.z;
    }
    const err = (1 - q) * 1.6;
    tx += rand(-err, err);
    tz += rand(-err, err);
    let fault = false;
    if (!human && Math.random() < s.skill.serveFault) fault = true;
    if (human && q < 0.18) fault = true;
    if (fault) {
      if (Math.random() < 0.5) tx = rs * rand(9.6, 11); // ロング
      else tx = rs * 1.0; // ネット
    }
    const sq = clamp(q + (s.pv.serve ?? 0), 0, 1.2);
    this.ball.vel.copy(this.solveClear(this.ball.pos, tx, tz, 9.5 + 5.5 * sq, !fault || Math.abs(tx) > 9));
    s.act('spikeHit', 0.45);
    this.audio.play('spike', 0.8, 1.1);
    this.impact(s.team, 0.4 + 0.4 * q, human ? 0.08 : 0.05, human && q > 0.85);
    if (human) this.rating(q, 'サーブ');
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

  // 水平速度 vh で狙い、ネットに掛かるなら少しずつ山なりにする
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

  // 相手のいない場所を探す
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
      const d = Math.hypot(p.pos.x - at.x, p.pos.z - at.z);
      if (d < best) { best = d; recv = p; }
    }
    this.assign = { p: recv, kind: 'bump', h: PASS_H };
    const other = this.mate(recv);
    const s = side(team);
    other.role = 'setter';
    other.roleTarget.set(s * 1.0, 0, 0.4);
    recv.role = 'none';
    for (const p of ps) {
      p.jumpAt = null;
      p.tapT = -99;
      if (react) p.reactUntil = this.now + p.skill.react * (this.isHuman(p) ? 0 : 1);
    }
    if (team === 0) { this.controlled = recv; this.playWindow = true; }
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
  private hit(p: Player, kind: Kind, q: number, dive = false) {
    if (import.meta.env.DEV) this.log.push(`${this.now.toFixed(1)} hit p${p.id} ${kind} q=${q.toFixed(2)} y=${this.ball.pos.y.toFixed(2)}`);
    const b = this.ball;
    const s = p.side;
    const sameTeam = this.lastTeam === p.team && this.lastKind !== 'serve' && this.lastKind !== 'block';
    this.touches = sameTeam ? this.touches + 1 : 1;
    this.lastTeam = p.team;
    this.lastToucher = p;
    this.blockedThisFlight = false;
    const human = this.isHuman(p);
    const incoming = Math.hypot(b.vel.x, b.vel.z);
    const v = new THREE.Vector3();

    if (kind === 'bump' && this.touches >= 2) kind = this.touches === 2 ? 'set' : 'over';
    if (kind === 'set' && this.touches >= 3) kind = 'over';

    if (kind === 'bump') {
      // レシーブ → セッターの位置へ
      const e = (1 - q) * 2.0 * (human ? 1 : p.skill.passErr) + Math.max(0, incoming - 12) * 0.08;
      let tx = s * 1.1 + rand(-e, e) * 0.8, tz = 0.4 + rand(-e, e);
      if (q < 0.22 && Math.random() < 0.4) { tx = s * rand(2, 9); tz = rand(-6, 6); } // はじいた
      tx = s > 0 ? Math.max(tx, 0.4) : Math.min(tx, -0.4);
      arcTo(b.pos, tx, SET_H, tz, 4.3 + rand(-0.3, 0.3), v);
      p.act(dive ? 'dive' : 'bump', dive ? 0.9 : 0.45);
      this.audio.play('bump', 0.9, rand(0.95, 1.05));
      this.ball.vel.copy(v);
      this.lastKind = 'bump';
      // 次はもう一人がトス、レシーブした人がアタック
      const setter = this.mate(p);
      this.assign = { p: setter, kind: 'set', h: SET_H };
      const pr = this.predict(SET_H);
      if (!pr || pr.p.y < SET_H - 0.1) this.assign.h = PASS_H;
      setter.reactUntil = this.now + (this.isHuman(setter) ? 0 : setter.skill.react * 0.5);
      const play = p.team === 0 ? this.humanPlay : this.aiPlay();
      this.curPlay[p.team] = play;
      p.role = 'approach';
      p.roleTarget.set(s * (play === 'back' ? 4.8 : play === 'quick' ? 2.4 : 3.8), 0, clamp(p.pos.z, -3, 3));
      if (Math.abs(p.roleTarget.z) < 1.2) p.roleTarget.z = p.pos.z >= 0 ? 2.2 : -2.2;
      if (play === 'quick') p.roleTarget.z = clamp(p.roleTarget.z, -1.6, 1.6);
      setter.role = 'none';
    } else if (kind === 'set') {
      // トス → アタッカーへ
      const atk = this.mate(p);
      const play = this.curPlay[p.team];
      const e = (1 - q) * 1.3 * (human ? 1 : p.skill.passErr) * (1 - (p.pv.set ?? 0));
      let tz = clamp(atk.role === 'approach' ? atk.roleTarget.z : atk.pos.z, -3.4, 3.4) + rand(-e, e);
      let tx = s * (0.9 + rand(0, e * 0.6));
      let apex = 4.7;
      if (play === 'quick') { tx = s * (0.8 + rand(0, e * 0.4)); tz = clamp(tz, -1.8, 1.8); apex = atk.spikeH + 0.45; }
      if (play === 'back') { tx = s * (3.7 + rand(0, e * 0.5)); apex = 4.5; }
      arcTo(b.pos, tx, atk.spikeH, tz, apex, v);
      p.act('set', 0.5);
      this.audio.play('set', 0.9);
      this.ball.vel.copy(v);
      this.lastKind = 'set';
      this.assign = { p: atk, kind: 'spike', h: atk.spikeH };
      this.playWindow = false;
      this.attacker = atk;
      atk.role = 'none';
      atk.spikeDone = false;
      atk.reactUntil = this.now;
      p.role = 'cover';
      p.roleTarget.set(s * 3.5, 0, -Math.sign(tz || 1) * 1.5);
      const pr = this.predict(atk.spikeH);
      if (pr && !this.isHuman(atk)) atk.jumpAt = this.now + pr.t - atk.apexT - rand(0, 0.04);
      if (atk.team === 0) this.controlled = atk;
      this.setupBlock((1 - p.team) as 0 | 1, pr?.p.z ?? tz, play);
      if (p.team === 1) this.ev.popup(`相手: ${PLAYS.find((x) => x.id === play)!.name}`, 'ok');
    } else if (kind === 'spike') {
      const rs = -s;
      let tx: number, tz: number;
      if (human && this.input.aimSet) {
        tx = rs * clamp(4.8 + this.input.aim.y * 3.4, 1.2, 8.6);
        tz = clamp(this.input.aim.x * 4.0, -4.2, 4.2);
      } else {
        const g = this.findGap(1 - p.team, 1.5, 8.3);
        tx = g.x; tz = g.z;
      }
      const e = (1 - q) * 1.6;
      tx += rand(-e, e); tz += rand(-e, e);
      const low = b.pos.y < NET_H + 0.2;
      const pw = clamp(q + (p.pv.power ?? 0), 0, 1.25);
      if (this.curPlay[p.team] === 'feint') {
        // ブロックの裏(ネット際)にふわっと落とす
        const fz = human && this.input.aimSet ? clamp(this.input.aim.x * 3.5, -4, 4) : rand(-3.5, 3.5);
        arcTo(b.pos, rs * rand(1.0, 2.4), 0, fz, Math.max(b.pos.y, NET_H) + 0.8, v);
        this.ev.popup('フェイント!', human ? 'good' : 'bad');
      } else v.copy(this.solveClear(b.pos, tx, tz, 10 + 6.5 * pw, !low && q > 0.25));
      this.ball.vel.copy(v);
      p.act('spikeHit', 0.4);
      p.spikeDone = true;
      this.audio.play('spike', 1, rand(0.9, 1.0));
      this.lastKind = 'spike';
      this.attacker = null;
      this.assignReceive((1 - p.team) as 0 | 1);
      this.sendCover(p.team);
      if (q > 0.85 && this.curPlay[p.team] !== 'feint') this.ev.popup(human ? 'ナイススパイク!' : 'スパイク!', human ? 'good' : 'bad');
      this.blockPenalty = 0;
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
    }
    if (kind === 'spike') {
      const feint = this.curPlay[p.team] === 'feint';
      this.impact(p.team, feint ? 0.25 : 0.55 + 0.45 * q, feint ? 0.03 : human ? 0.11 : 0.07, human && q > 0.85);
      if (!feint) this.fx.resetTrail();
    } else {
      this.impact(p.team, 0.2 + 0.2 * q, human && q > 0.85 ? 0.06 : 0.025, human && q > 0.85);
    }
    if (human && kind !== 'spike') this.rating(q, kind === 'bump' ? 'レシーブ' : kind === 'set' ? 'トス' : '');
    if (human && kind === 'spike' && q <= 0.85 && this.curPlay[p.team] !== 'feint') this.rating(q, 'スパイク');
  }

  private aiPlay(): Play {
    const r = Math.random();
    return r < 0.25 ? 'quick' : r < 0.6 ? 'open' : r < 0.8 ? 'back' : 'feint';
  }

  blockPenalty = 0; // クイック・バックはブロックしにくい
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
    if (team === 0) this.controlled = blocker;
    if (!this.isHuman(blocker)) blocker.reactUntil = this.now + blocker.skill.react * 0.6 + (play === 'quick' ? 0.25 : 0);
  }

  // 当たった瞬間の手ごたえ(止め・ゆれ・光・振動)
  private impact(team: 0 | 1, strength: number, stop: number, perfect = false) {
    const human = team === 0;
    this.hitstop = Math.max(this.hitstop, stop);
    this.shake = Math.max(this.shake, strength * (human ? 0.32 : 0.22));
    const color = perfect ? 0xffd24a : team === 0 ? 0x5ad1ff : 0xff6a5a;
    this.fx.burst(this.ball.pos, strength, color);
    if (human) vibrate(Math.round(8 + strength * 30));
  }

  private rating(q: number, what: string) {
    if (q > 0.85) this.ev.popup(`PERFECT! ${what}`, 'perfect');
    else if (q > 0.6) this.ev.popup(`GOOD ${what}`, 'good');
    else this.ev.popup(`OK ${what}`, 'ok');
  }

  // ---------------- ラリーの終わり ----------------
  private endRally(winner: 0 | 1, reason: string) {
    if (this.phase === 'dead' || this.phase === 'over') return;
    if (import.meta.env.DEV) this.log.push(`${this.now.toFixed(1)} END winner=${winner} ${reason} ball=${this.ball.pos.toArray().map((v) => v.toFixed(1))} assign=p${this.assign?.p.id}:${this.assign?.kind}`);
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
    this.playWindow = false;
    for (const p of this.players) {
      p.jumpAt = null;
      p.actT = 0;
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

  // ---------------- 人の操作 ----------------
  private handleInput() {
    const inp = this.input;
    inp.poll();
    const action = inp.takeAction();
    const jump = inp.takeJump();
    const c = this.controlled;
    if (this.phase === 'serve' && this.server === c && c.team === 0) {
      if (action && this.phaseT > 0.4) this.toss();
      return;
    }
    if (this.phase === 'toss' && this.server === c && c.team === 0) {
      if (action) c.tapT = this.now;
      if (action && this.ball.vel.y < 0 && this.ball.pos.y < 2.55 && !this.tossHitDone) {
        // 遅れて押した
        const late = (2.55 - this.ball.pos.y) / 1.2;
        this.tossHitDone = true;
        this.serveHit(clamp(0.75 - late, 0.15, 0.75));
      }
      return;
    }
    if (this.phase !== 'rally') return;
    const a = this.assign;
    const auto = inp.mode === 'auto';
    if (jump && !c.airborne) this.jump(c);
    if (!action) return;
    if (a && a.p === c) {
      if (a.kind === 'spike') {
        if (auto && !c.airborne && !c.spikeDone) {
          // 遅れて押してもとりあえず跳ぶ(打点は下がる)
          this.jump(c);
        } else c.tapT = this.now;
      } else {
        c.tapT = this.now;
        if (this.now < c.lateUntil) {
          const late = 1 - (c.lateUntil - this.now) / LATE_WIN;
          this.tryContact(c, a.kind, clamp(0.78 - late * 0.45, 0.25, 0.78), true);
        } else {
          // 押した瞬間に構える(反応が見えるように)
          const t = timeToHeight(this.ball.pos.y, this.ball.vel.y, a.h);
          const setPose = a.kind === 'set' && a.h > 1.5;
          c.act(setPose ? 'set' : 'bump', clamp((t ?? 0.3) + 0.2, 0.25, 0.75));
        }
      }
    } else if (c.role === 'block' && auto && !c.airborne) {
      this.jump(c);
    }
  }

  private jump(p: Player) {
    if (p.airborne) return;
    p.airborne = true;
    p.pos.y = 0.001;
    p.vel.y = p.jumpV;
    p.jumpAt = null;
  }

  // パス・トス: ボールが高さ h を下向きに通る瞬間に判定
  private checkPassContact(prevY: number) {
    const a = this.assign;
    if (!a || this.phase !== 'rally' || a.kind === 'spike' && a.p.airborne) return;
    const p = a.p;
    const h = a.kind === 'spike' ? PASS_H : a.h;
    const b = this.ball;
    if (!(prevY > h && b.pos.y <= h && b.vel.y < 0)) return;
    if (Math.sign(b.pos.x) !== p.side && Math.abs(b.pos.x) > 0.3) return;
    const kind: Kind = a.kind === 'spike' ? 'over' : a.kind;
    if (this.isHuman(p)) {
      const dt = this.now - p.tapT;
      if (dt >= 0 && dt <= EARLY_WIN) {
        // 0〜0.2秒前ならPERFECT。それより早いほど少しずつ乱れる
        const q = 1 - Math.max(0, dt - 0.2) / 0.55;
        this.tryContact(p, kind, clamp(q, 0.3, 1), false);
      } else {
        p.lateUntil = this.now + LATE_WIN;
      }
    } else {
      this.aiContact(p, kind);
    }
  }

  private tryContact(p: Player, kind: Kind, q: number, late: boolean) {
    const b = this.ball;
    const d = Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z);
    const reach = (this.input.mode === 'auto' ? 1.4 : 1.2) + (p.pv.dig ?? 0);
    if (b.pos.y < 0.25) return;
    if (import.meta.env.DEV) this.log.push(`${this.now.toFixed(1)} human p${p.id} ${kind} d=${d.toFixed(2)} q=${q.toFixed(2)}`);
    if (d > reach + 0.7) {
      this.ev.popup('とどかない!', 'bad');
      p.lateUntil = -99;
      return;
    }
    const dive = d > reach;
    const qd = q * (1 - 0.35 * Math.min(1, d / reach) ** 2) * (dive ? 0.5 : 1);
    p.lateUntil = -99;
    p.tapT = -99;
    if (late) p.act(kind === 'set' ? 'set' : 'bump', 0.4);
    this.hit(p, kind, qd, dive);
  }

  private aiContact(p: Player, kind: Kind) {
    const b = this.ball;
    const d = Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z);
    // アウトになりそうな球は見送る
    if (this.touches === 0 || this.lastTeam !== p.team) {
      const land = this.predict(0.1);
      if (land && (Math.abs(land.p.x) > COURT.halfLen + 0.4 || Math.abs(land.p.z) > COURT.halfWid + 0.4) && Math.random() < 0.85) return;
    }
    const r = p.skill.reach + (p.pv.dig ?? 0);
    if (import.meta.env.DEV) this.log.push(`${this.now.toFixed(1)} ai p${p.id} ${kind} d=${d.toFixed(2)}`);
    if (d <= r) {
      if (Math.random() < p.skill.hitProb) this.hit(p, kind, rand(0.45, 1) * (1 - 0.3 * (d / r)));
    } else if (d <= r + 1.0 && Math.random() < 0.55) {
      this.hit(p, kind, rand(0.2, 0.5), true);
    }
  }

  // スパイク・ブロック: 空中で手の近くにボールが来たら
  private checkSpikeContact() {
    const a = this.assign;
    if (!a || a.kind !== 'spike' || this.phase !== 'rally') return;
    const p = a.p;
    if (!p.airborne || p.spikeDone) return;
    const hand = p.hand(this.tmp);
    const d = hand.distanceTo(this.ball.pos);
    if (d > 0.85) return;
    const human = this.isHuman(p);
    const manual = human && this.input.mode === 'manual';
    if (manual && this.now - p.tapT > 0.35) return;
    if (!manual) {
      // 最も近づく瞬間まで待つ(手も動くので、次の瞬間の相対位置で見る)
      const next = this.tmp2.copy(this.ball.pos).addScaledVector(this.ball.vel, 1 / 120);
      next.y -= p.vel.y / 120;
      if (next.distanceTo(hand) < d - 0.002) return;
    }
    let q: number;
    if (human) {
      q = (1 - d / 0.85) * 0.6 + 0.4 * (1 - Math.min(1, Math.abs(p.vel.y) / p.jumpV));
      q = clamp(q * 1.15, 0.15, 1);
    } else {
      q = rand(p.skill.spikeQ[0], p.skill.spikeQ[1]);
    }
    this.hit(p, 'spike', q);
  }

  // ---------------- 毎フレーム ----------------
  update(realDt: number) {
    realDt = Math.min(realDt, 1 / 20);
    this.shake = Math.max(0, this.shake - realDt * 1.6);
    // 自分がスパイクで跳んでいる間は少しスローに(タイミングを合わせやすく、気持ちよく)
    const c = this.controlled;
    const a = this.assign;
    const slow = this.phase === 'rally' && a && a.p === c && c.team === 0 && a.kind === 'spike' && c.airborne && !c.spikeDone;
    const target = slow ? 0.5 : 1;
    this.timeScale += (target - this.timeScale) * (1 - Math.exp(-(slow ? 14 : 6) * realDt));
    let dt = realDt * this.timeScale;
    if (this.hitstop > 0) {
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
      if (this.server && (!this.isHuman(this.server) || this.server.team !== 0) && this.phaseT > 1.3) this.toss();
    }
    if (this.phase === 'dead' && this.phaseT > 2.4) {
      const [a, b] = this.score;
      if ((a >= WIN_POINTS || b >= WIN_POINTS) && Math.abs(a - b) >= 2) {
        this.phase = 'over';
        this.ev.over(a > b, [a, b]);
        for (const p of this.players) this.expr(p, p.team === (a > b ? 0 : 1) ? 'happy' : 'sad');
      } else {
        for (const p of this.players) this.expr(p, 'neutral');
        this.setupServe();
        this.ev.score(this.score, this.serveTeam);
      }
    }

    this.updateBall(dt);
    this.updatePlayers(dt);
    this.updatePrompt();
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
      b.pos.addScaledVector(b.vel, h);
      const live = this.phase === 'rally' || this.phase === 'toss';

      // サーブのトス
      if (this.phase === 'toss') {
        const s = this.server!;
        if (!this.tossHitDone && prev.y > 2.55 && b.pos.y <= 2.55 && b.vel.y < 0) {
          if (this.isHuman(s) && s.team === 0) {
            const dtp = this.now - s.tapT;
            if (dtp >= 0 && dtp <= 0.45) {
              this.tossHitDone = true;
              this.serveHit(clamp(1 - Math.max(0, dtp - 0.08) / 0.4, 0.2, 1));
            }
          } else {
            this.tossHitDone = true;
            this.serveHit(rand(0.5, 1));
          }
        }
        if (this.phase === 'toss' && b.pos.y < 0.9) {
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
            // 白帯に当たって越える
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
        // 相手コートに入った → 割り当てを確認
        if (live && this.phase === 'rally') {
          const t = (b.pos.x < 0 ? 0 : 1) as 0 | 1;
          if (!this.assign || this.assign.p.team !== t) {
            if (this.lastTeam === t) this.lastKind = 'over';
            this.assignReceive(t);
            this.touches = 0;
            this.lastTeam = (1 - t) as 0 | 1;
            this.lastKind = 'over';
          }
        }
      }

      // ブロック
      if (live && this.phase === 'rally' && !this.blockedThisFlight && Math.abs(b.pos.x) < 0.5) {
        const rt = (b.vel.x < 0 ? 0 : 1) as 0 | 1;
        if (rt !== this.lastTeam) {
          for (const p of this.team(rt)) {
            if (!p.airborne || Math.abs(p.pos.x) > 1.3) continue;
            const top = p.pos.y + REACH + 0.3, bottom = p.pos.y + 1.7;
            if (b.pos.y < bottom || b.pos.y > top || Math.abs(b.pos.z - p.pos.z) > 0.5 + (p.pv.block ?? 0)) continue;
            this.blockedThisFlight = true;
            if (import.meta.env.DEV) this.log.push(`${this.now.toFixed(1)} blockchance p${p.id}`);
            const bp = p.skill.blockProb + (p.pv.block ?? 0) * 0.5 - this.blockPenalty;
            if (!this.isHuman(p) && Math.random() > bp) continue;
            if (this.isHuman(p) && Math.random() < this.blockPenalty) continue;
            this.doBlock(p);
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
        }
        if (live && this.phase === 'rally') {
          const inCourt = Math.abs(b.pos.x) <= COURT.halfLen + BALL_R && Math.abs(b.pos.z) <= COURT.halfWid + BALL_R;
          if (inCourt) {
            const loser = (b.pos.x < 0 ? 0 : 1) as 0 | 1;
            this.endRally((1 - loser) as 0 | 1, loser === 0 ? '失点…' : '得点!');
          } else {
            this.endRally((1 - this.lastTeam) as 0 | 1, 'アウト!');
          }
        }
      }
      // 壁
      if (Math.abs(b.pos.x) > 21.5) { b.vel.x *= -0.5; b.pos.x = Math.sign(b.pos.x) * 21.5; }
      if (Math.abs(b.pos.z) > 14.5) { b.vel.z *= -0.5; b.pos.z = Math.sign(b.pos.z) * 14.5; }

      this.checkPassContact(prev.y);
      this.checkSpikeContact();
    }
    this.ball.prevY = b.pos.y;
  }

  private afterNet() {
    // ネットに当たって戻ってきたボールは、まだ触れるなら拾いに行く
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
    if (t === 0) this.controlled = p;
  }

  private doBlock(p: Player) {
    if (import.meta.env.DEV) this.log.push(`${this.now.toFixed(1)} BLOCK p${p.id}`);
    const b = this.ball;
    const human = p.team === 0;
    if (Math.random() < 0.45) {
      // シャットアウト
      b.vel.set(-b.vel.x * 0.35, 1.2, b.vel.z * 0.3 + rand(-1, 1));
      b.pos.x = -p.side * 0.25;
      this.lastTeam = p.team;
      this.lastKind = 'block';
      this.touches = 0;
      this.ev.popup('ブロック!', human ? 'perfect' : 'bad');
      this.audio.play('spike', 0.9, 0.8);
      this.assignReceive((1 - p.team) as 0 | 1);
    } else {
      // ワンタッチ
      b.vel.set(p.side * rand(1.5, 3), rand(4.5, 6), rand(-1, 1));
      b.pos.x = p.side * 0.3;
      this.lastTeam = p.team;
      this.lastKind = 'block';
      this.touches = 0;
      this.ev.popup('ワンタッチ!', 'ok');
      this.audio.play('bump', 0.7, 1.2);
      this.assignReceive(p.team, false);
      // ブロックした本人は着地中なので、もう一人が拾う
      if (this.assign && this.assign.p === p) {
        this.assign.p = this.mate(p);
        if (p.team === 0) this.controlled = this.assign.p;
        this.mate(p).role = 'none';
        p.role = 'setter';
        p.roleTarget.set(p.side * 1.0, 0, 0.4);
      }
    }
    p.act('block', 0.5);
    this.impact(p.team, 0.9, 0.12, p.team === 0);
  }

  private updatePlayers(dt: number) {
    const auto = this.input.mode === 'auto';
    const a = this.assign;
    // 相手アタッカーのジャンプに合わせてブロック(AI)
    for (const p of this.players) {
      if (p.role === 'block' && !this.isHuman(p) && p.jumpAt === null && this.attacker && this.attacker.team !== p.team && this.attacker.airborne && !p.airborne) {
        p.jumpAt = this.now + rand(0.0, 0.14);
      }
    }
    for (const p of this.players) {
      const human = this.isHuman(p) && p.team === 0;
      // 目標位置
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
        tx = p.side * 0.5;
      }
      if (this.phase === 'serve' || this.phase === 'intro' || this.phase === 'toss') canMove = false;

      const v = p.vel;
      let wantX = 0, wantZ = 0;
      const speed = (human ? 6.2 : p.skill.speed) * (p.pv.speed ?? 1);
      if (human && !auto && this.phase === 'rally') {
        // スティック操作(画面の奥=+x、右=+z)
        wantX = this.input.move.y * speed;
        wantZ = this.input.move.x * speed;
      } else if (canMove) {
        const dx = tx - p.pos.x, dz = tz - p.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.04) {
          const s = Math.min(speed, d * 5);
          wantX = (dx / d) * s;
          wantZ = (dz / d) * s;
        }
      }
      const accel = p.airborne ? 4 : 30;
      const k = 1 - Math.exp(-accel * dt);
      v.x += (wantX - v.x) * k;
      v.z += (wantZ - v.z) * k;
      p.pos.x += v.x * dt;
      p.pos.z += v.z * dt;
      // 自分のコート側から出ない
      const s = p.side;
      if (this.phase !== 'serve' && this.phase !== 'toss') {
        if (s < 0) p.pos.x = clamp(p.pos.x, -12, -0.3);
        else p.pos.x = clamp(p.pos.x, 0.3, 12);
      }
      p.pos.z = clamp(p.pos.z, -7, 7);

      // ジャンプ
      if (p.jumpAt !== null && this.now >= p.jumpAt && !p.airborne) this.jump(p);
      if (p.airborne) {
        p.pos.y += v.y * dt;
        v.y -= PG * dt;
        if (p.pos.y <= 0) {
          p.pos.y = 0;
          v.y = 0;
          p.airborne = false;
        }
      }

      // 向き: 基本はネットの方、遠くへ走るときは進む方向
      const hs = Math.hypot(v.x, v.z);
      let face = s < 0 ? Math.PI / 2 : -Math.PI / 2;
      if (hs > 3.5 && !p.airborne) {
        const runFace = Math.atan2(v.x, v.z);
        const dot = Math.cos(runFace - face);
        if (dot < 0.2) face = runFace;
      }
      let df = face - p.facing;
      df = Math.atan2(Math.sin(df), Math.cos(df));
      p.facing += df * (1 - Math.exp(-10 * dt));

      // ポーズ
      const an = p.anim;
      an.run = 0;
      an.bounce = 0;
      if (p.actT > 0) {
        p.actT -= dt;
        an.pose = p.actPose!;
      } else if (this.phase === 'dead' || this.phase === 'over') {
        const won = this.phase === 'over' ? (this.score[0] > this.score[1] ? 0 : 1) === p.team : this.lastWinner() === p.team;
        an.pose = won ? 'cheer' : 'sad';
        an.bounce = won ? 1 : 0;
      } else if (p.airborne) {
        an.pose = a && a.p === p && a.kind === 'spike' && !p.spikeDone ? 'spikeWind' : p.role === 'block' ? 'block' : 'jump';
      } else if (this.phase === 'serve' || this.phase === 'intro') {
        an.pose = p === this.server ? 'idle' : 'ready';
      } else {
        an.pose = 'ready';
        if (a && a.p === p && a.kind !== 'spike' && !human) {
          const t = timeToHeight(this.ball.pos.y, this.ball.vel.y, a.h);
          if (t !== null && t < 0.35) an.pose = a.kind === 'set' && a.h > 1.5 ? 'set' : 'bump';
        }
        an.run = clamp(hs / 6, 0, 1);
      }
      an.speed = p.actT > 0 ? 22 : 12;
    }
  }

  private winnerCache: 0 | 1 = 0;
  private lastWinner(): 0 | 1 {
    return this.winnerCache;
  }

  private updatePrompt() {
    const c = this.controlled;
    const auto = this.input.mode === 'auto';
    const A = auto ? 'タップ' : 'A';
    const b = this.ball;
    this.prompt = null;
    if (this.phase === 'serve' && this.server === c && c.team === 0) {
      this.prompt = { text: auto ? 'タップでトス(スワイプで狙う)' : 'A でトス(スティックで狙う)', t: null, at: null, good: false };
    } else if (this.phase === 'toss' && this.server === c && c.team === 0 && !this.tossHitDone) {
      const t = timeToHeight(b.pos.y, b.vel.y, 2.55);
      this.prompt = { text: `${A}でサーブ!`, t, at: b.pos, good: t !== null && t < 0.3 };
    } else if (this.phase === 'rally') {
      const a = this.assign;
      if (a && a.p === c) {
        if (a.kind === 'spike' && !c.spikeDone) {
          if (!c.airborne) {
            const pr = this.predict(c.spikeH);
            const t = pr ? pr.t - c.apexT : null;
            this.prompt = { text: auto ? 'タップでジャンプ!(スワイプで狙う)' : 'B でジャンプ → A で打つ', t, at: b.pos, good: t !== null && Math.abs(t) < 0.12 };
          } else if (!auto) {
            this.prompt = { text: 'A で打つ!', t: null, at: b.pos, good: true };
          }
        } else if (a.kind !== 'spike') {
          const t = timeToHeight(b.pos.y, b.vel.y, a.h);
          const label = a.kind === 'set' ? 'トス' : a.kind === 'over' ? 'かえす' : 'レシーブ';
          if (t !== null && t < 1.6) this.prompt = { text: `${A}で${label}!`, t, at: b.pos, good: t < 0.35 };
        }
      } else if (c.role === 'block' && this.attacker && !c.airborne) {
        const at = this.attacker;
        const t = at.airborne ? Math.max(0, c.apexT - (at.jumpV - at.vel.y) / PG) - 0.05 : at.jumpAt !== null ? at.jumpAt - this.now + 0.0 : null;
        this.prompt = { text: auto ? 'タップでブロック!' : 'B でブロック!', t, at: at.hand(new THREE.Vector3()), good: t !== null && t < 0.15 };
      }
    }
  }

  updateFx(realDt: number, cam: THREE.Camera) {
    this.fx.update(realDt, cam, this.ball.pos, this.phase === 'rally' ? this.ball.vel.length() : 0);
  }

  private syncVisuals(dt: number) {
    const w = this.world;
    w.ball.position.copy(this.ball.pos);
    w.ball.rotation.x += this.ball.vel.z * dt * 3;
    w.ball.rotation.z -= this.ball.vel.x * dt * 3;
    w.ballShadow.position.set(this.ball.pos.x, 0.006, this.ball.pos.z);
    const sh = clamp(1 - this.ball.pos.y / 12, 0.3, 1);
    w.ballShadow.scale.setScalar(sh);
    // 落下地点
    const land = this.phase === 'rally' ? this.predict(0.1) : null;
    w.landing.visible = !!land && this.ball.pos.y > 0.4;
    if (land) w.landing.position.set(land.p.x, 0.008, land.p.z);
    for (const p of this.players) {
      p.rig.root.position.set(p.pos.x, p.pos.y, p.pos.z);
      p.rig.root.rotation.y = p.facing;
      p.anim.update(dt);
      p.rig.vrm?.update(dt);
      p.ring.position.set(p.pos.x, 0.007, p.pos.z);
    }
    const c = this.controlled;
    w.arrow.position.set(c.pos.x, c.pos.y + 2.05 + Math.sin(this.now * 6) * 0.06, c.pos.z);
    w.arrow.rotation.y += dt * 3;
  }
}
