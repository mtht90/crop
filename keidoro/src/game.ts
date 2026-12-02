// ケイドロ1試合分のルール
import * as THREE from 'three';
import type { Actor } from './actor';
import { Brain } from './ai';
import type { Stage } from './stage';
import type { GameConfig } from './config';
import type { Hud } from './hud';
import type { Audio2 } from './audio';
import type { Input } from './input';
import type { FollowCamera } from './camera';

export type Phase = 'countdown' | 'play' | 'end';

export interface MatchResult {
  policeWin: boolean;
  caught: number;
  total: number;
}

export class Match {
  phase: Phase = 'countdown';
  time = 0;
  timeLeft: number;
  private countdown = 3;
  private brains: Brain[] = [];
  private pending: { thief: Actor; at: number }[] = [];
  private jailMarker: THREE.Group;
  private teamRings = new Map<Actor, THREE.Mesh>();
  private lateMusic = false;
  onEnd: ((r: MatchResult) => void) | null = null;

  constructor(
    private scene: THREE.Scene,
    private stage: Stage,
    readonly actors: Actor[],
    readonly player: Actor,
    private cfg: GameConfig,
    private hud: Hud,
    private audio: Audio2,
    private input: Input,
    private cam: FollowCamera,
  ) {
    this.timeLeft = cfg.rules.timeLimit;
    let pi = 0, ti = 0;
    for (const a of actors) {
      // CPUの警察は少しだけ遅くして、泥棒側にも逃げ切るチャンスを残す
      a.speedScale = a !== player && a.team === 'police' ? 0.92 : 1;
      if (a === player) continue;
      this.brains.push(new Brain(a, a.team === 'police' ? pi++ : ti++));
    }
    this.jailMarker = makeJailMarker(cfg.rules.jailRadius);
    this.jailMarker.position.copy(stage.jail);
    scene.add(this.jailMarker);
    for (const a of actors) {
      const ring = makeTeamRing(a.team, a === player);
      a.root.add(ring);
      this.teamRings.set(a, ring);
    }
    this.placeEveryone();
    hud.show(true);
    hud.say('3', 'info', 1);
  }

  dispose() {
    this.scene.remove(this.jailMarker);
    for (const [a, r] of this.teamRings) a.root.remove(r);
  }

  private placeEveryone() {
    const police = this.actors.filter((a) => a.team === 'police');
    const thieves = this.actors.filter((a) => a.team === 'thief');
    const nav = this.stage.nav;
    police.forEach((a, i) => {
      const p = this.stage.policeSpawn.clone().add(new THREE.Vector3((i - 0.5) * 1.6, 0, 0));
      const c = nav.nearestUsable(p);
      a.teleport(c >= 0 ? nav.center(c) : p);
      a.facing = Math.atan2(this.stage.jail.x - a.position.x, this.stage.jail.z - a.position.z) + Math.PI;
    });
    thieves.forEach((a, i) => {
      const base = this.stage.thiefSpawns[i % this.stage.thiefSpawns.length];
      const c = nav.nearestUsable(base.clone().add(new THREE.Vector3(Math.floor(i / this.stage.thiefSpawns.length) * 1.2, 0, 0)));
      a.teleport(c >= 0 ? nav.center(c) : base);
      // 牢屋(ステージの中心側)を向いてスタート
      a.facing = Math.atan2(this.stage.jail.x - a.position.x, this.stage.jail.z - a.position.z);
    });
    for (const a of this.actors) {
      a.state = 'free';
      a.locked = true;
      a.invincibleUntil = 0;
      a.stamina = this.cfg.rules.staminaMax;
      a.setExpression(null);
      a.play('idle', 0);
    }
    this.cam.yaw = this.player.facing + Math.PI;
  }

  update(dt: number) {
    this.time += dt;
    this.jailMarker.rotation.y += dt * 0.4;
    (this.jailMarker.children[0] as THREE.Mesh).scale.setScalar(1 + Math.sin(this.time * 3) * 0.03);

    if (this.phase === 'countdown') {
      const before = Math.ceil(this.countdown);
      this.countdown -= dt;
      const now = Math.ceil(this.countdown);
      if (now !== before && now > 0) this.hud.say(String(now), 'info', 1);
      if (this.countdown <= 0) {
        this.phase = 'play';
        for (const a of this.actors) a.locked = false;
        this.hud.say(this.player.team === 'police' ? '捕まえろ！' : '逃げろ！', this.player.team, 1.4);
        this.audio.se('start');
        this.audio.playBgm('bgm');
      }
    } else if (this.phase === 'play') {
      this.timeLeft -= dt;
      if (this.timeLeft < 30 && !this.lateMusic) {
        this.lateMusic = true;
        this.audio.playBgm('bgmLate');
        this.hud.say('残り30秒！', 'info');
      }
    }

    // プレイヤーの操作
    this.input.poll();
    const look = this.input.consumeLook();
    this.cam.rotate(look.dx, look.dy, look.zoom);
    const { fwd, right } = this.cam.basis();
    const p = this.player;
    p.wish.set(0, 0);
    if (this.phase === 'play' && p.state === 'free') {
      p.wish.addScaledVector(fwd, this.input.moveY).addScaledVector(right, this.input.moveX);
      p.wantSprint = this.input.sprint;
    }

    const world = { stage: this.stage, actors: this.actors, time: this.time, jailRadius: this.cfg.rules.jailRadius };
    if (this.phase === 'play') for (const b of this.brains) b.update(dt, world);
    for (const a of this.actors) a.update(dt, this.stage, this.time);
    this.separate();
    // 遊べる範囲の外には出られない
    const area = this.stage.playArea;
    if (area)
      for (const a of this.actors) {
        a.position.x = THREE.MathUtils.clamp(a.position.x, area[0] + 0.3, area[2] - 0.3);
        a.position.z = THREE.MathUtils.clamp(a.position.z, area[1] + 0.3, area[3] - 0.3);
      }
    if (this.phase === 'play') this.rules();

    const st = this.counts();
    this.hud.update(
      {
        timeLeft: this.timeLeft,
        free: st.free,
        jailed: st.jailed + st.caught,
        total: st.total,
        stamina: p.stamina / this.cfg.rules.staminaMax,
        role: p.team,
        playerState: p.state,
      },
      dt,
    );
  }

  private counts() {
    const thieves = this.actors.filter((a) => a.team === 'thief');
    return {
      total: thieves.length,
      free: thieves.filter((a) => a.state === 'free').length,
      caught: thieves.filter((a) => a.state === 'caught').length,
      jailed: thieves.filter((a) => a.state === 'jailed').length,
    };
  }

  private rules() {
    const r = this.cfg.rules;
    const police = this.actors.filter((a) => a.team === 'police');
    const thieves = this.actors.filter((a) => a.team === 'thief');

    // 確保
    for (const t of thieves) {
      if (t.state !== 'free' || this.time < t.invincibleUntil) continue;
      for (const p of police) {
        if (flat(p.position, t.position) < r.catchRadius && Math.abs(p.position.y - t.position.y) < 1.2) {
          t.state = 'caught';
          t.locked = true;
          t.velocity.set(0, 0, 0);
          t.facing = Math.atan2(p.position.x - t.position.x, p.position.z - t.position.z);
          t.play('hit', 0.1);
          t.setExpression('surprised', 2);
          p.setExpression('happy', 2);
          this.pending.push({ thief: t, at: this.time + 1.1 });
          this.audio.se('catch');
          const who = t === this.player ? 'あなた' : t.label;
          this.hud.say(`${who} 確保！`, 'police');
          break;
        }
      }
    }
    // 確保された泥棒を牢屋へ
    for (const pend of this.pending.splice(0)) {
      if (this.time < pend.at) {
        this.pending.push(pend);
        continue;
      }
      const t = pend.thief;
      if (t.state !== 'caught') continue;
      t.state = 'jailed';
      t.teleport(this.jailSlot(t));
      t.facing = Math.atan2(this.stage.jail.x - t.position.x, this.stage.jail.z - t.position.z) + Math.PI;
      t.play('idle', 0.3);
      t.setExpression('sad', 999);
    }

    // 救出:自由な泥棒が牢屋に入ると、捕まっている全員が逃げられる
    const jailed = thieves.filter((a) => a.state === 'jailed');
    if (jailed.length) {
      for (const t of thieves) {
        if (t.state !== 'free' || flat(t.position, this.stage.jail) > r.jailRadius) continue;
        jailed.forEach((j, i) => {
          j.state = 'free';
          j.locked = false;
          j.invincibleUntil = this.time + r.rescueInvincible;
          const a = (i / jailed.length) * Math.PI * 2;
          const out = this.stage.jail.clone().add(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).multiplyScalar(r.jailRadius + 1.2));
          const c = this.stage.nav.nearestUsable(out);
          j.teleport(c >= 0 ? this.stage.nav.center(c) : out);
          j.setExpression('happy', 2);
        });
        t.setExpression('happy', 2);
        this.audio.se('rescue');
        this.hud.say(`${t === this.player ? 'あなた' : t.label}が${jailed.length}人を救出！`, 'thief');
        break;
      }
    }

    const c = this.counts();
    if (c.free === 0 && c.caught === 0 && c.jailed === c.total) this.finish(true);
    else if (this.timeLeft <= 0) this.finish(false);
  }

  private jailSlot(t: Actor) {
    const idx = this.actors.filter((a) => a.team === 'thief').indexOf(t);
    const a = idx * 1.7;
    const p = this.stage.jail.clone().add(new THREE.Vector3(Math.cos(a) * 0.9, 0.05, Math.sin(a) * 0.9));
    return p;
  }

  private finish(policeWin: boolean) {
    this.phase = 'end';
    this.timeLeft = Math.max(0, this.timeLeft);
    const c = this.counts();
    for (const a of this.actors) {
      a.locked = true;
      a.wish.set(0, 0);
      const won = (a.team === 'police') === policeWin;
      a.state = a.team === 'thief' && a.state !== 'free' ? a.state : 'free';
      a.play(won ? 'dance' : 'idle', 0.4);
      a.setExpression(won ? 'happy' : 'sad', 999);
    }
    const playerWin = (this.player.team === 'police') === policeWin;
    this.audio.stopBgm();
    this.audio.se(playerWin ? 'win' : 'lose');
    this.hud.say(policeWin ? '警察の勝ち！' : '泥棒の勝ち！', policeWin ? 'police' : 'thief', 3);
    setTimeout(() => this.onEnd?.({ policeWin, caught: c.jailed + c.caught, total: c.total }), 2600);
  }

  private separate() {
    const list = this.actors;
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        if (a.state === 'jailed' || b.state === 'jailed') continue;
        const dx = b.position.x - a.position.x, dz = b.position.z - a.position.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.001 && d < 0.55 && Math.abs(a.position.y - b.position.y) < 1.2) {
          const push = (0.55 - d) / 2;
          a.position.x -= (dx / d) * push;
          a.position.z -= (dz / d) * push;
          b.position.x += (dx / d) * push;
          b.position.z += (dz / d) * push;
        }
      }
  }
}

function flat(a: THREE.Vector3, b: THREE.Vector3) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/** 牢屋の範囲を示す光る輪(UI素材が決まるまでの仮表示) */
function makeJailMarker(radius: number): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0xff3d6e, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(radius - 0.08, radius, 96), mat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  g.add(ring);
  const inner = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 64),
    new THREE.MeshBasicMaterial({ color: 0xff3d6e, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  inner.rotation.x = -Math.PI / 2;
  inner.position.y = 0.03;
  g.add(inner);
  const light = new THREE.PointLight(0xff4f7b, 6, radius * 4, 1.6);
  light.position.y = 2.2;
  g.add(light);
  return g;
}

/** 足もとのチーム色の輪(警察=青、泥棒=赤) */
function makeTeamRing(team: 'police' | 'thief', isPlayer: boolean): THREE.Mesh {
  const color = team === 'police' ? 0x46b4ff : 0xff5d72;
  const m = new THREE.Mesh(
    new THREE.RingGeometry(isPlayer ? 0.34 : 0.36, isPlayer ? 0.46 : 0.42, 48),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: isPlayer ? 0.95 : 0.7, blending: THREE.AdditiveBlending, depthWrite: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.03;
  m.renderOrder = 2;
  return m;
}
