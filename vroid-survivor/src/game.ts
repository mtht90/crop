import * as THREE from 'three';
import { Hero } from './hero';
import { Enemies, KINDS, type Enemy, type KindId } from './enemies';
import { Effects } from './effects';
import { Pickups } from './pickups';
import { Arsenal } from './weapons';
import { Looks } from './looks';
import { World } from './world';
import { Sfx } from './sfx';
import { Input } from './input';
import { Hud, $, buildHtml, choiceCard, fmtTime } from './ui';
import { rollChoices, MAX_LV, type Choice, type PassiveId } from './upgrades';
import { loadBest, saveBest } from './storage';
import { blobShadowTexture } from './toon';

type State = 'title' | 'playing' | 'levelup' | 'paused' | 'cutin' | 'ending' | 'over';

interface BossEvent {
  t: number;
  kind: KindId;
  hp: number;
  final?: boolean;
  done?: boolean;
}

const SPECIAL_MAX = 120;
const CAM_OFFSET = new THREE.Vector3(0, 7.8, 6.8);
const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
  private faceCam = new THREE.PerspectiveCamera(24, 3, 0.05, 2.5);
  private fx: CanvasRenderingContext2D;
  private world: World;
  private enemies = new Enemies();
  private effects = new Effects();
  private pickups = new Pickups();
  private arsenal = new Arsenal();
  private looks = new Looks();
  readonly sfx = new Sfx();
  private input: Input;
  private hud = new Hud();
  private heroShadow: THREE.Mesh;
  hero: Hero;

  state: State = 'title';
  private clock = new THREE.Clock();
  private realTime = 0;

  // 1回分の状態
  private time = 0;
  private kills = 0;
  private level = 1;
  private xp = 0;
  private hp = 100;
  private maxHp = 100;
  private passives = new Map<PassiveId, number>();
  private special = 0;
  private pendingLevels = 0;
  private bosses: BossEvent[] = [];
  private activeBoss: Enemy | null = null;
  private spawnAcc = 0;
  private hurtCd = 0;
  private shake = 0;
  private cutinT = 0;
  private endT = 0;
  private won = false;
  private choices: Choice[] = [];
  private ringEvents = new Set<number>();
  private lastMove = new THREE.Vector2(0, 1);
  private flashA = 0;

  constructor(canvas: HTMLCanvasElement, fxCanvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.fx = fxCanvas.getContext('2d')!;
    this.world = new World(this.scene);
    this.scene.add(this.world.group, this.enemies.group, this.pickups.group, this.arsenal.group, this.effects.group, this.looks.group);

    this.heroShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 1.1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: blobShadowTexture(), transparent: true, depthWrite: false }),
    );
    this.scene.add(this.heroShadow);

    this.hero = Hero.placeholder();
    this.scene.add(this.hero.root);

    this.input = new Input(canvas, $('joystick'));
    this.input.onKey = (code) => this.onKey(code);
    this.enemies.onKill = (e) => this.onKill(e);

    $('specialBtn').addEventListener('click', () => this.trySpecial());
    $('pauseBtn').addEventListener('click', () => this.pause());
    $('resumeBtn').addEventListener('click', () => this.resume());
    $('quitBtn').addEventListener('click', () => this.toTitle());
    $('retryBtn').addEventListener('click', () => this.start());
    $('titleBtn').addEventListener('click', () => this.toTitle());
    $('muteBtn').addEventListener('click', () => this.updateMuteLabel(this.sfx.toggleMute()));
    this.updateMuteLabel(this.sfx.muted);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing') this.pause();
    });

    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.showBest();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  setHero(hero: Hero): void {
    this.hero.dispose();
    this.hero = hero;
    this.scene.add(hero.root);
    this.looks.awakenCount = -1;
  }

  private updateMuteLabel(muted: boolean): void {
    $('muteBtn').textContent = muted ? '音:オフ' : '音:オン';
  }

  private resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    const dpr = Math.min(window.devicePixelRatio, 2);
    const c = this.fx.canvas;
    c.width = w * dpr;
    c.height = h * dpr;
    this.fx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private showBest(): void {
    const b = loadBest();
    $('bestText').textContent = b ? `ベスト記録 ${b.cleared ? '★クリア ' : ''}${fmtTime(b.time)} / Lv${b.level} / ${b.kills}体` : '';
  }

  // ---------------- 流れ ----------------

  start(): void {
    for (const id of ['title', 'result', 'pause', 'levelup']) $(id).hidden = true;
    $('hud').hidden = false;
    this.enemies.clear();
    this.pickups.clear();
    this.effects.clear();
    this.arsenal.reset();
    this.looks.reset();
    this.hud.reset();
    this.passives.clear();
    this.time = 0;
    this.kills = 0;
    this.level = 1;
    this.xp = 0;
    this.maxHp = 100;
    this.hp = 100;
    this.special = 0;
    this.pendingLevels = 0;
    this.spawnAcc = 0;
    this.won = false;
    this.activeBoss = null;
    this.ringEvents.clear();
    this.bosses = [
      { t: 180, kind: 'kingSlime', hp: 1 },
      { t: 360, kind: 'kingSlime', hp: 1.8 },
      { t: 540, kind: 'golemLord', hp: 1, final: true },
    ];
    this.hero.root.position.set(0, 0, 0);
    this.hero.clearReaction();
    this.hero.lookAt(null);
    this.hero.setRim(new THREE.Color(0), 0);
    this.arsenal.setLevel('bolt', 1);
    // 最初から少し敵がいるようにする
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.random() * 0.3;
      this.enemies.spawn('slime', Math.cos(a) * 11, Math.sin(a) * 11);
    }
    this.input.reset();
    this.state = 'playing';
    this.flashA = 0;
    this.hud.toast('10分間 生きのびろ! 最後に大ボスが現れる');
    this.sfx.play('select');
  }

  toTitle(): void {
    for (const id of ['result', 'pause', 'levelup', 'hud']) $(id).hidden = true;
    $('cutin').hidden = true;
    $('title').hidden = false;
    this.enemies.clear();
    this.pickups.clear();
    this.effects.clear();
    this.arsenal.reset();
    this.hero.root.position.set(0, 0, 0);
    this.hero.setFacing(0, 1);
    this.hero.clearReaction();
    this.hero.lookAt(this.camera);
    this.hero.setRim(new THREE.Color(0), 0);
    this.state = 'title';
    this.showBest();
  }

  pause(): void {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    $('pauseBuild').innerHTML = buildHtml(this.arsenal.levels, this.passives);
    $('pause').hidden = false;
  }

  resume(): void {
    if (this.state !== 'paused') return;
    $('pause').hidden = true;
    this.state = 'playing';
    this.clock.getDelta();
  }

  private onKey(code: string): void {
    if (code === 'Escape' || code === 'KeyP') {
      if (this.state === 'playing') this.pause();
      else if (this.state === 'paused') this.resume();
    }
    if (code === 'Space' && this.state === 'playing') this.trySpecial();
    if (this.state === 'levelup' && ['Digit1', 'Digit2', 'Digit3'].includes(code)) {
      const i = Number(code.slice(-1)) - 1;
      if (this.choices[i]) this.pick(i);
    }
    if (code === 'Enter' && this.state === 'title') this.start();
  }

  // ---------------- 毎フレーム ----------------

  private frame(): void {
    const dt = Math.min(this.clock.getDelta(), 1 / 30);
    this.realTime += dt;

    switch (this.state) {
      case 'title':
        this.updateTitle(dt);
        break;
      case 'playing':
        this.updatePlay(dt);
        break;
      case 'cutin':
        this.updateCutin(dt);
        break;
      case 'ending':
        this.updateEnding(dt);
        break;
      default:
        // レベルアップ・一時停止・結果中は止める(キャラの呼吸だけ動かす)
        this.hero.update(dt * 0.5, 0, this.realTime);
    }
    // 画面の白い光は、時間で消えていく
    if (this.flashA > 0) this.flashA = Math.max(0, this.flashA - dt * 2.2);
    this.hud.flash(this.flashA);
    this.render();
  }

  private updateTitle(dt: number): void {
    const h = this.hero.height / 1.6;
    const narrow = window.innerWidth < 720;
    const sway = Math.sin(this.realTime * 0.3) * 0.25;
    if (narrow) {
      // 縦長の画面では、下半分のパネルに隠れないよう上に寄せる
      this.camera.position.set(sway, 1.0 * h, 4.4 * h);
      this.camera.lookAt(0, 0.35 * h, 0);
    } else {
      this.camera.position.set(-0.9 * h + sway, 1.2 * h, 3.4 * h);
      this.camera.lookAt(-0.9 * h, 0.95 * h, 0);
    }
    this.hero.setFacing(0, 1);
    this.hero.update(dt, 0, this.realTime);
    this.hero.lookAt(this.camera);
    this.world.update(0, 0);
    this.heroShadow.position.set(0, 0.02, 0);
    this.looks.update(dt, this.realTime, this.hero, this.arsenal, this.effects);
    this.effects.update(dt);
  }

  private stat(id: PassiveId): number {
    return this.passives.get(id) ?? 0;
  }

  private updatePlay(dt: number): void {
    this.time += dt;
    const pos = this.hero.root.position;

    // 移動
    const ax = this.input.axis();
    const speed = 5.2 * (1 + 0.09 * this.stat('swift'));
    const mag = Math.hypot(ax.x, ax.y);
    pos.x += ax.x * speed * dt;
    pos.z += ax.y * speed * dt;
    if (mag > 0.01) {
      this.hero.setFacing(ax.x, ax.y);
      this.lastMove.set(ax.x / mag, ax.y / mag);
    }
    this.hero.update(dt, Math.min(1, mag), this.realTime);
    this.heroShadow.position.set(pos.x, 0.02, pos.z);

    this.spawnDirector(dt);
    this.enemies.update(dt, pos.x, pos.z, (e) => this.respawnFar(e));

    this.arsenal.update(dt, {
      px: pos.x, pz: pos.z, time: this.realTime,
      enemies: this.enemies, effects: this.effects, sfx: this.sfx,
      dmgMul: 1 + 0.12 * this.stat('might'),
      cdMul: 1 - 0.07 * this.stat('haste'),
    });

    // 敵に触れるとダメージ
    let touch = 0;
    this.enemies.forEachNear(pos.x, pos.z, 0.35, (e) => (touch += e.kind.dmg));
    this.hurtCd -= dt;
    if (touch > 0) {
      this.hp -= Math.min(touch, 60) * dt;
      if (this.hurtCd <= 0) {
        this.hurtCd = 0.45;
        this.hero.react('hurt');
        this.hud.hit();
        this.sfx.play('hurt');
        this.shake = Math.max(this.shake, 0.15);
      }
    }
    this.hp = Math.min(this.maxHp, this.hp + 0.5 * this.stat('regen') * dt);

    const range = 2.2 * (1 + 0.35 * this.stat('magnet'));
    this.pickups.update(dt, pos.x, pos.z, range, (k, v) => {
      if (k === 'heart') {
        this.hp = Math.min(this.maxHp, this.hp + 30);
        this.effects.text(pos.x, 2, pos.z, '+30', '#ff9aae', 20);
        this.sfx.play('levelup');
      } else {
        this.gainXp(v);
        this.sfx.play('pickup');
      }
    });

    this.looks.update(dt, this.realTime, this.hero, this.arsenal, this.effects);
    this.effects.update(dt);
    this.world.update(pos.x, pos.z);
    this.updateCamera(dt);
    this.updateHud();

    if (this.state !== 'playing') return; // 大ボスを倒した直後など
    if (this.hp <= 0) {
      this.hp = 0;
      this.endRun(false);
      return;
    }
    if (this.pendingLevels > 0) this.openLevelUp();
  }

  private updateCamera(dt: number, zoom = 1): void {
    const pos = this.hero.root.position;
    // 縦長の画面では左右が狭くなるので、少し引いて見せる
    if (this.camera.aspect < 1) zoom *= 1.3;
    tmpV.copy(CAM_OFFSET).multiplyScalar(zoom).add(pos);
    this.camera.position.lerp(tmpV, Math.min(1, dt * 6));
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt);
      const s = this.shake * 1.2;
      this.camera.position.x += (Math.random() - 0.5) * s;
      this.camera.position.y += (Math.random() - 0.5) * s;
    }
    tmpV2.set(this.camera.position.x - CAM_OFFSET.x * zoom, 0.5, this.camera.position.z - CAM_OFFSET.z * zoom);
    this.camera.lookAt(tmpV2);
  }

  private updateHud(): void {
    this.hud.timer(this.time);
    this.hud.kills(this.kills);
    this.hud.hp(this.hp, this.maxHp);
    this.hud.xp(this.xp / this.xpNeed(), this.level);
    this.hud.special(this.special / SPECIAL_MAX);
    this.hud.slots(this.arsenal.levels, this.passives);
    const b = this.activeBoss;
    if (b && b.alive) this.hud.boss(b.kind.name, b.hp / b.maxHp);
    else this.hud.boss(null);
  }

  // ---------------- 敵の出現 ----------------

  private spawnPoint(dist: number): { x: number; z: number } {
    const pos = this.hero.root.position;
    let a: number;
    if (Math.random() < 0.45) a = Math.atan2(this.lastMove.y, this.lastMove.x) + (Math.random() - 0.5) * 1.6;
    else a = Math.random() * Math.PI * 2;
    return { x: pos.x + Math.cos(a) * dist, z: pos.z + Math.sin(a) * dist };
  }

  private respawnFar(e: Enemy): void {
    const p = this.spawnPoint(17 + Math.random() * 3);
    e.x = p.x;
    e.z = p.z;
  }

  private pickKind(): KindId {
    const t = this.time;
    const table: [KindId, number][] =
      t < 60 ? [['slime', 8], ['bat', 2]]
      : t < 180 ? [['slime', 5], ['bat', 3.5], ['mushroom', 1.5]]
      : t < 360 ? [['slime', 3], ['bat', 3], ['mushroom', 3], ['golem', 1]]
      : [['slime', 2], ['bat', 3], ['mushroom', 3], ['golem', 2]];
    const total = table.reduce((s, [, w]) => s + w, 0);
    let r = Math.random() * total;
    for (const [k, w] of table) {
      r -= w;
      if (r <= 0) return k;
    }
    return 'slime';
  }

  private spawnDirector(dt: number): void {
    const t = this.time;
    const hpScale = 1 + t / 140;
    const rate = Math.min(16, 1.3 + t / 28);
    const cap = Math.min(480, 60 + t * 1.2);
    this.spawnAcc += rate * dt;
    while (this.spawnAcc >= 1) {
      this.spawnAcc -= 1;
      if (this.enemies.count >= cap) break;
      const k = this.pickKind();
      if (!this.enemies.canSpawn(k)) continue;
      const p = this.spawnPoint(16 + Math.random() * 4);
      this.enemies.spawn(k, p.x, p.z, hpScale);
    }

    // 包囲イベント:まわりをぐるりと囲まれる
    for (const et of [100, 280, 460]) {
      if (t >= et && !this.ringEvents.has(et)) {
        this.ringEvents.add(et);
        const pos = this.hero.root.position;
        const n = 48;
        const kind: KindId = et < 200 ? 'slime' : 'mushroom';
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          this.enemies.spawn(kind, pos.x + Math.cos(a) * 12, pos.z + Math.sin(a) * 12, hpScale);
        }
        this.hud.banner('囲まれた!');
      }
    }

    for (const b of this.bosses) {
      if (b.done || t < b.t) continue;
      b.done = true;
      const p = this.spawnPoint(15);
      const e = this.enemies.spawn(b.kind, p.x, p.z, b.hp * (1 + t / 600));
      if (e) {
        this.activeBoss = e;
        if (b.final) e.slot = -1; // 大ボスの目印
      }
      this.hud.banner(`⚠ ${KINDS[b.kind].name} 出現!`);
      this.sfx.play('boss');
      this.shake = 0.4;
    }
  }

  // ---------------- 撃破・成長 ----------------

  private onKill(e: Enemy): void {
    this.kills++;
    const colors: Record<KindId, number> = {
      slime: 0x8fe07c, bat: 0xb48ce8, mushroom: 0xff8a73, golem: 0xc9bfb3, kingSlime: 0x8fe07c, golemLord: 0xff9d8a,
    };
    if (e.kind.boss) {
      this.special = Math.min(SPECIAL_MAX, this.special + 40);
      this.effects.burst(e.x, 1.5, e.z, colors[e.kind.id], 60, 9, 0.4);
      this.effects.burst(e.x, 1.5, e.z, 0xffffff, 30, 6, 0.3);
      this.pickups.drop('gem', e.x, e.z, e.kind.xp);
      this.pickups.drop('heart', e.x + 1, e.z, 30);
      this.pickups.pullAll();
      this.shake = 0.5;
      this.hud.toast(`${e.kind.name}をたおした!`);
      if (e.slot === -1) this.endRun(true);
      return;
    }
    this.special = Math.min(SPECIAL_MAX, this.special + 1);
    this.effects.burst(e.x, 0.6, e.z, colors[e.kind.id], 6, 4, 0.16);
    this.pickups.drop('gem', e.x, e.z, e.kind.xp);
    const heartChance = e.kind.id === 'golem' ? 0.05 : 0.004;
    if (Math.random() < heartChance) this.pickups.drop('heart', e.x, e.z, 30);
  }

  private xpNeed(): number {
    const l = this.level - 1;
    return Math.floor(5 + l * 5 + l * l * 0.55);
  }

  private gainXp(v: number): void {
    this.xp += v;
    while (this.xp >= this.xpNeed()) {
      this.xp -= this.xpNeed();
      this.level++;
      this.pendingLevels++;
    }
  }

  private openLevelUp(): void {
    this.state = 'levelup';
    this.choices = rollChoices(this.arsenal.levels, this.passives);
    $('choices').innerHTML = this.choices.map(choiceCard).join('');
    $('choices').querySelectorAll<HTMLButtonElement>('.choice').forEach((b) => {
      b.addEventListener('click', () => this.pick(Number(b.dataset.i)));
    });
    $('levelup').hidden = false;
    this.hero.react('happy');
    this.sfx.play('levelup');
    const pos = this.hero.root.position;
    this.effects.burst(pos.x, 1, pos.z, 0xffe27a, 24, 5, 0.18);
    this.input.reset();
  }

  private pick(i: number): void {
    if (this.state !== 'levelup') return;
    const c = this.choices[i];
    if (c.kind === 'weapon') {
      this.arsenal.setLevel(c.id, c.next);
      if (c.next === MAX_LV) {
        this.hud.toast('✦ 覚醒! 装いが変わった');
        const pos = this.hero.root.position;
        this.effects.ring(pos.x, pos.z, 4, 0xffe27a, 0.7);
        this.effects.burst(pos.x, 1.2, pos.z, 0xfff2a8, 40, 6, 0.2);
        this.flashA = 0.5;
      }
    } else if (c.kind === 'passive') {
      this.passives.set(c.id, c.next);
      if (c.id === 'vital') {
        this.maxHp = 100 + 20 * c.next;
        this.hp = Math.min(this.maxHp, this.hp + 20);
      }
    } else {
      this.hp = Math.min(this.maxHp, this.hp + 40);
    }
    this.sfx.play('select');
    this.pendingLevels--;
    $('levelup').hidden = true;
    this.state = 'playing';
    this.clock.getDelta();
    if (this.pendingLevels > 0) setTimeout(() => this.state === 'playing' && this.openLevelUp(), 120);
  }

  // ---------------- 必殺技 ----------------

  private trySpecial(): void {
    if (this.state !== 'playing' || this.special < SPECIAL_MAX) return;
    this.special = 0;
    this.state = 'cutin';
    this.cutinT = 0;
    this.hero.react('special');
    this.hero.setFacing(0, 1);
    this.hero.lookAt(this.faceCam);
    $('cutName').textContent = this.hero.meta.name;
    $('cutin').hidden = false;
    this.sfx.play('special');
  }

  private updateCutin(dt: number): void {
    this.cutinT += dt;
    this.hero.update(dt, 0, this.realTime);
    this.looks.update(dt, this.realTime, this.hero, this.arsenal, this.effects);
    this.effects.update(dt * 0.2);

    // 顔の正面にカメラを置く
    const h = this.hero.height / 1.6;
    const head = this.hero.headNode.getWorldPosition(tmpV);
    head.y += 0.05 * h;
    const yaw = this.hero.body.rotation.y;
    this.faceCam.position.set(head.x + Math.sin(yaw) * 0.72 * h + 0.12 * h, head.y - 0.01, head.z + Math.cos(yaw) * 0.72 * h);
    this.faceCam.lookAt(head);
    this.faceCam.far = 2.5 * h;
    this.faceCam.updateProjectionMatrix();

    if (this.cutinT >= 1.6) {
      $('cutin').hidden = true;
      this.hero.clearReaction();
      this.hero.lookAt(null);
      this.state = 'playing';
      this.unleashSpecial();
    }
  }

  private unleashSpecial(): void {
    const pos = this.hero.root.position;
    const dmg = 150 + this.level * 25;
    this.enemies.forEachNear(pos.x, pos.z, 20, (e) => {
      const v = e.kind.boss ? dmg * 3 : dmg;
      this.enemies.damage(e, v, pos.x, pos.z, 12);
      this.effects.burst(e.x, 0.8, e.z, 0xfff2a8, 3, 4, 0.18);
    });
    this.effects.ring(pos.x, pos.z, 20, 0xffd1ec, 0.7);
    this.effects.ring(pos.x, pos.z, 14, 0xffffff, 0.5);
    this.flashA = 0.9;
    this.shake = 0.6;
  }

  // ---------------- 終了 ----------------

  private endRun(won: boolean): void {
    this.won = won;
    this.state = 'ending';
    this.endT = 0;
    this.hero.react(won ? 'victory' : 'down');
    if (won) {
      this.hero.setFacing(0, 1);
      this.hero.lookAt(this.camera);
      this.sfx.play('win');
      this.hud.banner('STAGE CLEAR!');
    } else {
      this.sfx.play('lose');
    }
  }

  private updateEnding(dt: number): void {
    this.endT += dt;
    this.hero.update(dt, 0, this.realTime);
    this.looks.update(dt, this.realTime, this.hero, this.arsenal, this.effects);
    this.effects.update(dt);
    if (this.won) {
      this.pickups.update(dt, this.hero.root.position.x, this.hero.root.position.z, 99, (k, v) => k === 'gem' && this.gainXp(v));
      this.enemies.forEachNear(this.hero.root.position.x, this.hero.root.position.z, 40, (e) => {
        if (Math.random() < dt * 3) this.enemies.damage(e, 99999, e.x, e.z, 0);
      });
      this.enemies.update(dt * 0.3, this.hero.root.position.x, this.hero.root.position.z, () => {});
    }
    this.updateCamera(dt, 1 - Math.min(0.55, this.endT * 0.4));
    if (this.endT > 2.4) this.showResult();
  }

  private showResult(): void {
    this.state = 'over';
    $('hud').hidden = true;
    const prev = loadBest();
    const score = (b: { cleared: boolean; time: number; kills: number }) => (b.cleared ? 1e9 : 0) + b.time * 1000 + b.kills;
    const cur = { time: this.time, kills: this.kills, level: this.level, cleared: this.won };
    const isBest = !prev || score(cur) > score(prev);
    if (isBest) saveBest(cur);
    $('resultTitle').textContent = this.won ? 'STAGE CLEAR!' : 'ゲームオーバー';
    $('resultStats').innerHTML = `
      <div class="stat ${isBest ? 'new-best' : ''}"><b>${fmtTime(this.time)}</b><span>生きのびた時間${isBest ? '(ベスト!)' : ''}</span></div>
      <div class="stat"><b>Lv ${this.level}</b><span>到達レベル</span></div>
      <div class="stat"><b>${this.kills}</b><span>たおした敵</span></div>
      <div class="stat"><b>${this.looks.awakenCount} / 4</b><span>覚醒した武器</span></div>`;
    $('resultBuild').innerHTML = buildHtml(this.arsenal.levels, this.passives);
    $('result').hidden = false;
  }

  // ---------------- 描画 ----------------

  private render(): void {
    const r = this.renderer;
    const w = window.innerWidth;
    const h = window.innerHeight;
    r.setViewport(0, 0, w, h);
    r.setScissorTest(false);
    r.render(this.scene, this.camera);

    if (this.state === 'cutin') {
      // 画面中央の帯に、顔のアップを重ねる
      const bandH = Math.round(h * 0.34);
      const y0 = Math.round((h - bandH) / 2);
      this.faceCam.aspect = w / bandH;
      this.faceCam.updateProjectionMatrix();
      const bg = this.scene.background;
      const fog = this.scene.fog;
      this.scene.background = new THREE.Color(0xffc4de);
      this.scene.fog = null;
      const hidden = [this.looks.group, this.effects.group, this.arsenal.group, this.pickups.group, this.enemies.group, this.world.group, this.heroShadow];
      const vis = hidden.map((o) => o.visible);
      hidden.forEach((o) => (o.visible = false));
      r.setScissorTest(true);
      r.setViewport(0, y0, w, bandH);
      r.setScissor(0, y0, w, bandH);
      r.render(this.scene, this.faceCam);
      r.setScissorTest(false);
      hidden.forEach((o, i) => (o.visible = vis[i]));
      this.scene.background = bg;
      this.scene.fog = fog;
    }

    const ctx = this.fx;
    ctx.clearRect(0, 0, w, h);
    if (this.state !== 'title') this.effects.drawTexts(ctx, this.camera, w, h);
  }
}
