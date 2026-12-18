// ゲーム本体: 主人公、敵、ボス、弾、クリスタル、強化
import * as THREE from 'three';
import { projectBent } from './bend';
import type { Assets } from './assets';
import { CharTemplate, CLIP_SPEED, setDissolve, setFlash } from './characters';
import type { CharUniforms } from './materials';
import {
  BOSS_INTERVAL, BOSS_NAME, BOSS_STOP_Z, CRIT_CHANCE, ENEMIES, SPAWN_Z, X_LIMIT, UPGRADES,
  hpScale, runSpeed, xpNeed, rollRarity, RARITIES, type EnemyKind, type EnemySpec, type UpgradeId,
} from './config';
import { Particles } from './fx';
import { World } from './world';
import { Sound } from './audio';
import { UI, type Offer } from './ui';
import { store } from './look';

type State = 'title' | 'play' | 'levelup' | 'dying' | 'over';

interface Inst {
  holder: THREE.Group;
  root: THREE.Object3D;
  mixer: THREE.AnimationMixer;
  uniforms: CharUniforms[];
}

interface Enemy {
  kind: EnemyKind;
  spec: EnemySpec;
  inst: Inst;
  run: THREE.AnimationAction;
  death: THREE.AnimationAction;
  punch?: THREE.AnimationAction;
  hp: number;
  maxHp: number;
  x: number;
  z: number;
  vx: number;
  alive: boolean;
  dying: number; // 死んでからの秒数(-1 = 生きている)
  flash: number;
  active: boolean;
  wobble: number;
  /** 精鋭(大きく硬く、多く落とす) */
  elite?: boolean;
  burn?: number;
  burnTick?: number;
  burnDmg?: number;
  // ボス用
  attackT?: number;
  punchFired?: boolean;
}

interface Bullet {
  p: THREE.Vector3;
  v: THREE.Vector3;
  dmg: number;
  pierce: number;
  hits: Enemy[];
  life: number;
  bounce: number;
}
interface Fireball {
  p: THREE.Vector3;
  v: THREE.Vector3;
  life: number;
}
interface Crystal {
  p: THREE.Vector3;
  vy: number;
  xp: number;
  t: number;
  pulled: boolean;
  big: boolean;
}

const HERO_H = 1.72;
const BULLET_SPEED = 44;

export class Game {
  state: State = 'title';
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(66, 1, 0.1, 400);
  private world: World;
  private fx: Particles;
  private templates: Record<'hero' | 'puglin' | 'imp' | 'orc' | 'orc_armor', CharTemplate>;
  private hero: Inst;
  private heroActs: Record<string, THREE.AnimationAction> = {};
  private gun = new THREE.Group();
  /** 一人称の銃(カメラに付ける) */
  private vm = new THREE.Group();
  private vmMuzzle = new THREE.Object3D();
  private vmKick = 0;
  private muzzle = new THREE.Vector3();
  private pools = new Map<string, Enemy[]>();
  private enemies: Enemy[] = [];
  private boss: Enemy | null = null;
  private bullets: Bullet[] = [];
  private fireballs: Fireball[] = [];
  private crystals: Crystal[] = [];
  private bulletMesh: THREE.InstancedMesh;
  private fireMesh: THREE.InstancedMesh;
  private crystalMesh: THREE.InstancedMesh;
  private bigCrystalMesh: THREE.InstancedMesh;
  private ring: THREE.Mesh;

  // 進行
  time = 0;
  private realTime = 0;
  private spawnT = 1;
  private nextBoss = BOSS_INTERVAL;
  private bossCount = 0;
  private speed = 3;
  // 主人公
  heroX = 0;
  private targetX = 0;
  private heroVX = 0;
  hp = 100;
  maxHp = 100;
  lv = 1;
  xp = 0;
  private pendingLv = 0;
  private invuln = 0;
  private fireT = 0;
  private shotFlash = 0;
  private aimYaw = 0;
  private combo = 0;
  private comboT = 0;
  kills = 0;
  // 強化
  private up: Record<UpgradeId, number> = {
    rate: 0, dmg: 0, spread: 0, pierce: 0, blast: 0, magnet: 0, maxhp: 0, heal: 0, ricochet: 0, reload: 0, mag: 0, fire: 0, chain: 0,
  };
  // リボルバー: 撃ち切ったらリロード
  private ammo = 6;
  private reloadT = 0;
  // 必殺技「ルーン解放」: 倒すとたまる
  private ult = 0;
  private aimAt: THREE.Vector3 | null = null;
  // 演出
  private shake = 0;
  private slowmo = 1;
  private camBlend = 0; // 0=タイトルの構図, 1=プレイの構図
  private keys = new Set<string>();
  private dragId: number | null = null;
  private dragStartX = 0;
  private dragStartTarget = 0;
  private dyingT = 0;
  best = Number(store('rr_best') || 0);

  constructor(
    a: Assets,
    renderer: THREE.WebGLRenderer,
    private sound: Sound,
    private ui: UI,
  ) {
    this.world = new World(this.scene, a, renderer);
    this.fx = new Particles(a.tex.fx);
    this.scene.add(this.fx.mesh);
    this.templates = {
      hero: new CharTemplate(a.chars.hero, a.anims),
      puglin: new CharTemplate(a.chars.puglin, a.anims),
      imp: new CharTemplate(a.chars.imp, a.anims),
      orc: new CharTemplate(a.chars.orc, a.anims),
      orc_armor: new CharTemplate(a.chars.orc_armor, a.anims),
    };
    for (const k of Object.keys(a.tex) as (keyof typeof a.tex)[]) {
      if (/^(puglin|imp|orc)_/.test(k)) {
        const t = a.tex[k];
        t.flipY = false;
        t.colorSpace = THREE.SRGBColorSpace;
        t.anisotropy = 4;
      }
    }
    this.skinTex = a.tex;

    // 主人公
    const h = this.templates.hero.instantiate({ height: HERO_H, rim: new THREE.Color(0xff9a50).multiplyScalar(0.55) });
    this.hero = h;
    h.holder.rotation.y = Math.PI;
    this.scene.add(h.holder);
    const T = this.templates.hero;
    const mk = (map: Map<string, THREE.AnimationClip>, n: string, w: number) => {
      const act = h.mixer.clipAction(map.get(n)!);
      act.setEffectiveWeight(w).play();
      return act;
    };
    this.heroActs.legsJog = mk(T.lowerClips, 'Jog_Fwd_Loop', 1);
    this.heroActs.legsSprint = mk(T.lowerClips, 'Sprint_Loop', 0);
    this.heroActs.armsRun = mk(T.upperClips, 'Jog_Fwd_Loop', 0.25);
    this.heroActs.aim = mk(T.upperClips, 'Pistol_Aim_Neutral', 0.75);
    const death = h.mixer.clipAction(T.clips.get('Death01')!);
    death.setLoop(THREE.LoopOnce, 1);
    death.clampWhenFinished = true;
    this.heroActs.death = death;
    this.buildGun();

    // 足元のルーンの輪
    const ringMat = new THREE.MeshBasicMaterial({
      map: this.ringTexture(), color: new THREE.Color(0.6, 1.6, 2.2), transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.ring = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1.6), ringMat);
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.03;
    this.scene.add(this.ring);

    // 弾・炎弾・クリスタル
    const bgeo = new THREE.CapsuleGeometry(0.07, 0.55, 3, 8).rotateX(Math.PI / 2);
    this.bulletMesh = new THREE.InstancedMesh(bgeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 2.4, 3.2) }), 400);
    const fgeo = new THREE.IcosahedronGeometry(0.42, 2);
    this.fireMesh = new THREE.InstancedMesh(fgeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(4.0, 1.6, 0.4) }), 60);
    // 経験値: 邪魔にならない小さな光の粒
    const cgeo = new THREE.SphereGeometry(0.07, 8, 6);
    this.crystalMesh = new THREE.InstancedMesh(cgeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 0.9, 2.6) }), 500);
    this.bigCrystalMesh = new THREE.InstancedMesh(cgeo.clone().scale(1.6, 1.6, 1.6), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.8, 2.2, 2.8) }), 120);
    for (const m of [this.bulletMesh, this.fireMesh, this.crystalMesh, this.bigCrystalMesh]) {
      m.frustumCulled = false;
      m.count = 0;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(m);
    }

    // 敵を先に少し作っておく(初回の引っかかりを減らす)
    for (const k of ['puglin', 'puglin', 'puglin', 'imp', 'orc'] as EnemyKind[]) this.release(this.make(k));

    this.bindInput();
    this.ui.onCard = (u, n) => this.applyUpgrade(u, n);
    this.ui.onUlt = () => this.useUlt();
  }
  private skinTex: Assets['tex'];

  // ---------- 見た目の部品 ----------
  private ringTexture() {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    g.translate(128, 128);
    g.strokeStyle = '#fff';
    g.lineWidth = 5;
    g.globalAlpha = 0.9;
    g.beginPath(); g.arc(0, 0, 118, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 2;
    g.beginPath(); g.arc(0, 0, 100, 0, Math.PI * 2); g.stroke();
    g.font = 'bold 20px serif';
    g.textAlign = 'center';
    g.fillStyle = '#fff';
    const runes = 'ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒ';
    for (let i = 0; i < runes.length; i++) {
      g.save();
      g.rotate((i / runes.length) * Math.PI * 2);
      g.fillText(runes[i], 0, -103);
      g.restore();
    }
    g.globalAlpha = 0.5;
    g.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const b = ((i + 2) / 6) * Math.PI * 2;
      g.moveTo(Math.cos(a) * 82, Math.sin(a) * 82);
      g.lineTo(Math.cos(b) * 82, Math.sin(b) * 82);
    }
    g.stroke();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  /** 魔法銃: 黒鉄の銃身に光るルーンの輪 */
  private buildGun() {
    const metal = new THREE.MeshStandardMaterial({ color: 0x2b2522, metalness: 0.85, roughness: 0.35 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xc89a4a, metalness: 0.9, roughness: 0.3 });
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 2.8, 3.6) });
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      this.gun.add(m);
      return m;
    };
    add(new THREE.BoxGeometry(0.07, 0.1, 0.26), metal, 0, 0.02, 0.02);
    add(new THREE.CylinderGeometry(0.03, 0.035, 0.34, 10).rotateX(Math.PI / 2), metal, 0, 0.05, 0.25);
    add(new THREE.BoxGeometry(0.06, 0.14, 0.07).rotateX(-0.35), brass, 0, -0.07, -0.06);
    add(new THREE.TorusGeometry(0.055, 0.012, 6, 16), glow, 0, 0.05, 0.2);
    add(new THREE.TorusGeometry(0.05, 0.01, 6, 16), glow, 0, 0.05, 0.32);
    add(new THREE.BoxGeometry(0.02, 0.03, 0.16), glow, 0, 0.09, 0.04);
    this.scene.add(this.gun);

    // 一人称: 同じ銃を手前に大きく。革の手袋と袖も付ける
    const g = this.gun.clone();
    g.position.set(0, 0, 0);
    // 目の前だとブルームで白く飛ぶので、光る部分は弱めにする
    const dim = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.9, 1.15) });
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      m.castShadow = false;
      if (m.isMesh && (m.material as THREE.Material).type === 'MeshBasicMaterial') m.material = dim;
    });
    g.rotation.y = Math.PI; // 銃口を -z(前)へ
    const leather = new THREE.MeshStandardMaterial({ color: 0x4a2c1c, roughness: 0.7, metalness: 0.05 });
    const cloth = new THREE.MeshStandardMaterial({ color: 0x2f4a32, roughness: 0.85 });
    const glove = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.09, 0.11), leather);
    glove.position.set(0.005, -0.07, 0.07);
    glove.rotation.x = -0.35;
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.08, 10).rotateX(Math.PI / 2 - 0.25), leather);
    cuff.position.set(0.02, -0.1, 0.16);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.075, 0.42, 10).rotateX(Math.PI / 2 - 0.25), cloth);
    sleeve.position.set(0.035, -0.15, 0.37);
    // 手元で見るぶん、銃身に細部を足す
    const steel = (g.children[0] as THREE.Mesh).material as THREE.Material;
    const brassM = (g.children[2] as THREE.Mesh).material as THREE.Material;
    const part = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
      const o = new THREE.Mesh(geo, m);
      o.position.set(x, y, z);
      g.add(o);
    };
    part(new THREE.CylinderGeometry(0.038, 0.038, 0.05, 16).rotateX(Math.PI / 2), brassM, 0, 0.05, 0.42);
    part(new THREE.BoxGeometry(0.012, 0.03, 0.02), steel, 0, 0.1, 0.4);
    part(new THREE.BoxGeometry(0.05, 0.02, 0.022), steel, 0, 0.09, -0.07);
    part(new THREE.CylinderGeometry(0.045, 0.045, 0.07, 12), brassM, 0, 0.03, 0.06);
    part(new THREE.TorusGeometry(0.03, 0.006, 6, 12, Math.PI).rotateY(Math.PI / 2), steel, 0, -0.035, 0.02);
    g.scale.setScalar(0.62);
    glove.scale.setScalar(0.62);
    cuff.scale.setScalar(0.62);
    sleeve.scale.setScalar(0.62);
    for (const o of [glove, cuff, sleeve]) o.position.multiplyScalar(0.62);
    this.vm.add(g, glove, cuff, sleeve);
    this.vmMuzzle.position.set(0, 0.031, -0.3);
    this.vm.add(this.vmMuzzle);
    this.vm.traverse((o) => {
      o.frustumCulled = false;
      o.renderOrder = 5;
    });
    this.camera.add(this.vm);
    this.scene.add(this.camera);
  }

  // ---------- 入力 ----------
  private bindInput() {
    const el = document.body;
    el.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button, .card, #look')) return;
      this.dragId = e.pointerId;
      this.dragStartX = e.clientX;
      this.dragStartTarget = this.targetX;
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.dragId) return;
      const w = Math.min(window.innerWidth, window.innerHeight * 1.0);
      const k = (X_LIMIT * 2) / (w * 0.72);
      this.targetX = THREE.MathUtils.clamp(this.dragStartTarget + (e.clientX - this.dragStartX) * k, -X_LIMIT, X_LIMIT);
    });
    const up = (e: PointerEvent) => {
      if (e.pointerId === this.dragId) this.dragId = null;
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    window.addEventListener('keydown', (e) => {
      this.keys.add(e.key.toLowerCase());
      if (e.key === ' ') this.useUlt();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
  }

  // ---------- 流れ ----------
  start() {
    for (const e of [...this.enemies]) this.release(e);
    if (this.boss) this.release(this.boss);
    this.boss = null;
    this.bullets.length = this.fireballs.length = this.crystals.length = 0;
    this.fx.clear();
    this.time = 0;
    this.spawnT = 0.8;
    this.nextBoss = BOSS_INTERVAL;
    this.bossCount = 0;
    this.hp = this.maxHp = 100;
    this.lv = 1;
    this.xp = 0;
    this.pendingLv = 0;
    this.kills = 0;
    this.heroX = this.targetX = 0;
    this.invuln = 0;
    for (const k of Object.keys(this.up) as UpgradeId[]) this.up[k] = 0;
    this.ammo = this.magSize;
    this.reloadT = 0;
    this.ult = 0;
    this.ui.setUlt(0);
    this.world.reset();
    const d = this.heroActs.death;
    d.stop();
    for (const k of ['legsJog', 'legsSprint', 'armsRun', 'aim']) this.heroActs[k].play();
    this.hero.root.scale.setScalar(this.hero.root.scale.x);
    this.gun.visible = true;
    this.vm.visible = true;
    this.slowmo = 1;
    this.state = 'play';
    this.ui.showHud(true);
    this.ui.hideBoss();
    this.sound.play('start', 0.8);
    this.sound.startMusic();
    this.updateHud();
  }

  private gameOver() {
    this.state = 'dying';
    this.dyingT = 0;
    this.slowmo = 0.35;
    const a = this.heroActs;
    for (const k of ['legsJog', 'legsSprint', 'armsRun', 'aim']) a[k].stop();
    a.death.reset().play();
    this.gun.visible = false;
    this.vm.visible = false;
    this.sound.stopMusic(1.2);
    this.sound.play('gameover', 0.9);
  }

  private finishGameOver() {
    this.state = 'over';
    const dist = Math.floor(this.world.distance);
    const isBest = dist > this.best;
    if (isBest) {
      this.best = dist;
      store('rr_best', String(dist));
    }
    this.ui.showOver({ dist, lv: this.lv, kills: this.kills, best: this.best, isBest, time: this.time });
  }

  // ---------- 敵 ----------
  private make(kind: EnemyKind): Enemy {
    const pool = this.pools.get(kind);
    if (pool && pool.length) {
      const e = pool.pop()!;
      return e;
    }
    const spec = ENEMIES[kind];
    const T = this.templates[spec.model];
    const skin = spec.skins[Math.floor(Math.random() * spec.skins.length)];
    const map = skin ? this.skinTex[skin as keyof Assets['tex']] : undefined;
    const rim = kind === 'boss' ? new THREE.Color(0xff5a2a).multiplyScalar(0.9) : new THREE.Color(0xffa060).multiplyScalar(0.45);
    const inst = T.instantiate({ height: spec.height, rim, map, tint: spec.tint ? new THREE.Color(...spec.tint) : undefined });
    const clips = kind === 'boss' ? T.lowerClips : T.clips;
    const run = inst.mixer.clipAction(clips.get(spec.clip)!);
    const death = inst.mixer.clipAction(T.clips.get('Death01')!);
    death.setLoop(THREE.LoopOnce, 1);
    death.clampWhenFinished = true;
    const e: Enemy = {
      kind, spec, inst, run, death, hp: 1, maxHp: 1, x: 0, z: 0, vx: 0, alive: false, dying: -1, flash: 0, active: false, wobble: Math.random() * 10,
    };
    if (kind === 'boss') {
      const p = inst.mixer.clipAction(T.upperClips.get('Punch_Cross')!);
      p.setLoop(THREE.LoopOnce, 1);
      p.clampWhenFinished = false;
      e.punch = p;
      const arms = inst.mixer.clipAction(T.upperClips.get('Walk_Loop')!);
      arms.play();
      (e as Enemy & { arms?: THREE.AnimationAction }).arms = arms;
      // 将軍の目印: 足元の赤い魔法陣と、頭上の光
      const halo = new THREE.Mesh(
        new THREE.PlaneGeometry(5.5, 5.5),
        new THREE.MeshBasicMaterial({ map: this.ringTexture(), color: new THREE.Color(2.4, 0.5, 0.2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = 0.05;
      halo.name = 'halo';
      inst.holder.add(halo);
    }
    return e;
  }

  private release(e: Enemy) {
    e.active = false;
    e.alive = false;
    this.scene.remove(e.inst.holder);
    const i = this.enemies.indexOf(e);
    if (i >= 0) this.enemies.splice(i, 1);
    let pool = this.pools.get(e.kind);
    if (!pool) this.pools.set(e.kind, (pool = []));
    pool.push(e);
  }

  private spawn(kind: EnemyKind, x: number, z = SPAWN_Z) {
    const e = this.make(kind);
    const sc = hpScale(this.time);
    e.hp = e.maxHp = Math.round(e.spec.hp * sc);
    e.x = x;
    e.z = z;
    e.vx = 0;
    e.alive = true;
    e.active = true;
    e.dying = -1;
    e.flash = 0;
    e.inst.mixer.stopAllAction();
    e.run.reset().play();
    e.run.time = Math.random() * e.run.getClip().duration;
    // 精鋭: ときどき金色に光る大きな個体が混じる
    e.elite = kind !== 'boss' && this.time > 25 && Math.random() < Math.min(0.1, 0.04 + this.time / 3000);
    e.burn = 0;
    if (e.elite) e.hp = e.maxHp = e.maxHp * 4;
    e.inst.root.scale.setScalar((e.spec.height / this.templates[e.spec.model].height) * (e.elite ? 1.3 : 1));
    for (const u of e.inst.uniforms) {
      (u as typeof u & { rim0?: THREE.Color }).rim0 ??= u.uRim.value.clone();
      u.uRim.value.copy(e.elite ? new THREE.Color(1.6, 1.15, 0.3) : (u as typeof u & { rim0: THREE.Color }).rim0);
    }
    setDissolve(e.inst.uniforms, 0);
    setFlash(e.inst.uniforms, 0);
    e.inst.holder.position.set(x, 0, z);
    e.inst.holder.rotation.set(0, 0, 0);
    this.scene.add(e.inst.holder);
    if (kind === 'boss') {
      (e as Enemy & { arms?: THREE.AnimationAction }).arms!.reset().play();
      e.attackT = 3.5;
      this.boss = e;
    } else this.enemies.push(e);
    return e;
  }

  private spawnWave() {
    const t = this.time;
    const w: [EnemyKind, number][] = [
      ['puglin', 1],
      ['imp', t > 16 ? 0.3 + t / 260 : 0],
      ['orc', t > 42 ? 0.25 + t / 240 : 0],
      ['heavy', t > 85 ? 0.1 + t / 700 : 0],
    ];
    const sum = w.reduce((a, b) => a + b[1], 0);
    let r = Math.random() * sum;
    let kind: EnemyKind = 'puglin';
    for (const [k, v] of w) {
      if ((r -= v) <= 0) {
        kind = k;
        break;
      }
    }
    const x = (Math.random() * 2 - 1) * (X_LIMIT - 0.4);
    if (kind === 'puglin' && Math.random() < (t < 70 ? 0.65 : 0.4)) {
      // 群れ
      const n = 3 + Math.floor(Math.random() * (t < 40 ? 3 : 5));
      for (let i = 0; i < n; i++) {
        const ox = THREE.MathUtils.clamp(x + (Math.random() - 0.5) * 3.2, -X_LIMIT, X_LIMIT);
        this.spawn('puglin', ox, SPAWN_Z - Math.random() * 4 - i * 0.6);
      }
    } else this.spawn(kind, x);
  }

  private spawnBoss() {
    this.bossCount++;
    const b = this.spawn('boss', 0, SPAWN_Z - 6);
    b.hp = b.maxHp = Math.round(ENEMIES.boss.hp * hpScale(this.time) * (1 + (this.bossCount - 1) * 0.25));
    this.ui.showBoss(BOSS_NAME + (this.bossCount > 1 ? ` ${['', 'II', 'III', 'IV', 'V'][Math.min(this.bossCount - 1, 4)] || this.bossCount}` : ''));
    this.sound.play('boss', 1);
    this.sound.duckMusic(true);
    setTimeout(() => this.sound.duckMusic(false), 1600);
    this.shake = Math.max(this.shake, 0.6);
  }

  // ---------- ダメージ ----------
  private damage(e: Enemy, base: number, at: THREE.Vector3, canCrit = true) {
    if (!e.alive) return;
    const crit = canCrit && Math.random() < CRIT_CHANCE;
    const d = crit ? base * 2 : base;
    e.hp -= d;
    e.flash = 1;
    this.ui.damageNumber(at, d, crit, this.camera);
    this.ui.hitMarker(e.hp <= 0);
    this.sound.hit(crit);
    this.fx.burst(crit ? 7 : 4, { tile: 'spark', pos: at, life: 0.28, size: crit ? 0.5 : 0.35, size1: 0.05, color: crit ? 0xffd46a : 0x9ff0ff, drag: 4, scroll: true }, 6, 1);
    this.fx.emit({ tile: 'flare', pos: at, life: 0.12, size: crit ? 1.6 : 1.0, size1: 0.3, color: crit ? 0xffc860 : 0x7fe6ff, scroll: true });
    if (e.hp <= 0) this.kill(e);
  }

  private kill(e: Enemy) {
    e.alive = false;
    e.dying = 0;
    this.kills++;
    e.run.fadeOut(0.15);
    (e as Enemy & { arms?: THREE.AnimationAction }).arms?.fadeOut(0.15);
    e.punch?.stop();
    e.death.reset().setEffectiveWeight(1).fadeIn(0.1).play();
    const h = e.spec.height;
    const c = new THREE.Vector3(e.x, h * 0.5, e.z);
    // 結晶を落とす
    const isBoss = e.kind === 'boss';
    let n = isBoss ? 14 : e.spec.xp >= 8 ? 4 : e.spec.xp >= 4 ? 2 : 1;
    if (e.elite) n *= 3;
    const big = e.spec.xp >= 4 || !!e.elite;
    this.ult = Math.min(1, this.ult + (isBoss ? 0.5 : e.elite ? 0.12 : 0.018));
    this.ui.setUlt(this.ult);
    if (e.elite) {
      this.explosionFx(c, 1.6);
      this.sound.explode(false);
    }
    for (let i = 0; i < n; i++) {
      const p = c.clone().add(new THREE.Vector3((Math.random() - 0.5) * (isBoss ? 5 : 1), 0, (Math.random() - 0.5) * (isBoss ? 4 : 1)));
      this.crystals.push({ p, vy: 1.5 + Math.random() * 2, xp: isBoss ? Math.ceil(e.spec.xp / n) * 2 : Math.ceil(e.spec.xp / n), t: -Math.random() * 0.3, pulled: false, big: big || isBoss });
    }
    this.fx.burst(isBoss ? 40 : 10, { tile: 'magic', pos: c, life: 0.6, size: 0.5, size1: 0.1, color: 0xb88aff, drag: 3, scroll: true }, isBoss ? 10 : 5, 2);
    this.fx.emit({ tile: 'circle', pos: c, life: 0.35, size: 0.4, size1: h * 1.6, color: 0xffb070, alpha: 0.7, scroll: true });
    if (isBoss) {
      this.sound.explode(true);
      this.sound.play('victory', 1);
      this.shake = 1.2;
      this.slowmo = 0.25;
      setTimeout(() => (this.slowmo = 1), 900);
      for (let i = 0; i < 6; i++) {
        setTimeout(() => {
          const p = new THREE.Vector3(e.x + (Math.random() - 0.5) * 3, 1 + Math.random() * 4, e.z + (Math.random() - 0.5) * 2);
          this.explosionFx(p, 2.5);
          this.sound.explode(false);
        }, i * 140);
      }
      this.ui.hideBoss();
      this.nextBoss = this.time + BOSS_INTERVAL;
    }
  }

  private explosionFx(p: THREE.Vector3, r: number) {
    this.fx.emit({ tile: 'light', pos: p, life: 0.3, size: r * 2.4, size1: r * 3, color: 0xff9a40, alpha: 0.9, scroll: true });
    this.fx.burst(8, { tile: 'flame', pos: p, life: 0.45, size: r * 0.7, size1: r * 0.2, color: 0xff7030, drag: 3, scroll: true, spin: 3 }, r * 4, 1);
    this.fx.burst(5, { tile: 'smoke', pos: p, life: 0.9, size: r * 0.6, size1: r * 1.4, color: 0x5a4038, alpha: 0.55, add: 0, drag: 2, scroll: true, spin: 1 }, r * 1.5, 1);
    this.fx.emit({ tile: 'circle', pos: p, life: 0.3, size: 0.2, size1: r * 2.2, color: 0xffd080, alpha: 0.8, scroll: true });
  }

  private hurtHero(d: number) {
    if (this.invuln > 0 || this.state !== 'play') return;
    this.hp = Math.max(0, this.hp - d);
    this.invuln = 0.7;
    this.shake = Math.max(this.shake, 0.5);
    this.sound.hurt();
    this.ui.hurtFlash();
    setFlash(this.hero.uniforms, 0.9);
    this.ui.damageNumber(new THREE.Vector3(this.heroX, 1.35, -1.4), d, false, this.camera, true);
    if (this.hp <= 0) this.gameOver();
    this.updateHud();
  }

  // ---------- 強化 ----------
  private levelUp() {
    this.state = 'levelup';
    const opts = UPGRADES.filter((u) => !(u.max && this.up[u.id] >= u.max)).filter((u) => !(u.id === 'heal' && this.hp >= this.maxHp));
    const choice: Offer[] = [];
    while (choice.length < 3 && opts.length) {
      const def = opts.splice(Math.floor(Math.random() * opts.length), 1)[0];
      let rarity = rollRarity(this.lv);
      // 上限のある強化は、残りの段階より強いレア度にしない
      const room = def.max ? def.max - this.up[def.id] : 9;
      while (rarity > 0 && RARITIES[rarity].steps > room) rarity--;
      choice.push({ def, rarity, steps: Math.min(RARITIES[rarity].steps, room) });
    }
    this.sound.play('levelup', 0.9);
    this.sound.duckMusic(true);
    this.ui.showCards(choice, this.lv, (id) => this.up[id]);
    this.fx.burst(24, { tile: 'star', pos: new THREE.Vector3(this.heroX, 1, 0), life: 0.8, size: 0.4, size1: 0.05, color: 0xffe08a, drag: 2 }, 5, 2);
  }

  private applyUpgrade(id: UpgradeId, n = 1) {
    this.up[id] += n;
    if (id === 'maxhp') {
      this.maxHp += 25 * n;
      this.hp = this.maxHp;
    }
    if (id === 'heal') this.hp = Math.min(this.maxHp, this.hp + this.maxHp * Math.min(1, 0.3 + 0.2 * n));
    if (id === 'mag') this.ammo = this.magSize;
    this.sound.play('confirm', 0.8);
    this.sound.duckMusic(false);
    this.ui.hideCards();
    this.state = 'play';
    this.pendingLv--;
    if (this.pendingLv > 0) setTimeout(() => this.state === 'play' && this.levelUp(), 250);
    this.fx.emit({ tile: 'symbol', pos: new THREE.Vector3(this.heroX, 0.1, 0), life: 0.9, size: 1, size1: 4, color: 0x8ae8ff, alpha: 0.9 });
    this.updateHud();
  }

  private get fireInterval() {
    return 0.2 / Math.pow(1.25, this.up.rate);
  }
  private get magSize() {
    return 6 + this.up.mag * 3;
  }
  private get reloadTime() {
    return 1.0 * Math.pow(0.7, this.up.reload);
  }
  private get bulletDmg() {
    return 4 + this.up.dmg * 2;
  }

  // ---------- 毎フレーム ----------
  update(rawDt: number) {
    const dt = Math.min(rawDt, 1 / 20) * this.slowmo;
    this.realTime += rawDt;
    const playing = this.state === 'play';
    const paused = this.state === 'levelup';
    if (paused) {
      this.updateCamera(rawDt);
      return;
    }

    if (playing) {
      this.time += dt;
      this.speed = runSpeed(this.time);
    } else if (this.state === 'title') this.speed = 3.2;
    else this.speed = THREE.MathUtils.damp(this.speed, 0, 2, dt);

    // 主人公の移動
    let kx = 0;
    if (this.keys.has('arrowleft') || this.keys.has('a')) kx -= 1;
    if (this.keys.has('arrowright') || this.keys.has('d')) kx += 1;
    if (playing && kx) this.targetX = THREE.MathUtils.clamp(this.targetX + kx * 9 * dt, -X_LIMIT, X_LIMIT);
    if (!playing && this.state === 'title') this.targetX = Math.sin(this.realTime * 0.5) * 0.6;
    const prevX = this.heroX;
    if (this.state === 'play' || this.state === 'title') this.heroX = THREE.MathUtils.damp(this.heroX, this.targetX, 14, dt);
    this.heroVX = (this.heroX - prevX) / Math.max(dt, 1e-4);

    this.world.update(dt, this.speed, this.fx, this.realTime);
    if (playing) {
      this.updateSpawns(dt);
      this.updateShooting(dt);
    }
    this.updateEnemies(dt);
    this.updateBoss(dt);
    this.updateBullets(dt);
    this.updateFireballs(dt);
    this.updateCrystals(dt);
    this.updateHero(dt);
    this.fx.update(dt, this.speed);
    this.updateCamera(rawDt);
    this.invuln -= dt;
    this.comboT -= dt;
    if (this.comboT <= 0) this.combo = 0;

    if (this.state === 'dying') {
      this.dyingT += rawDt;
      if (this.dyingT > 2.2) this.finishGameOver();
    }
    if (playing) this.ui.setDistance(this.world.distance);
    if (playing && this.pendingLv > 0) this.levelUp();
  }

  private updateSpawns(dt: number) {
    if (!this.boss && this.time >= this.nextBoss) this.spawnBoss();
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      let iv = Math.max(0.32, 1.25 - this.time * 0.0065);
      if (this.boss) iv *= 2.6;
      this.spawnT = iv * (0.7 + Math.random() * 0.6);
      if (this.enemies.length < 46) this.spawnWave();
    }
  }

  private findTarget(): { e: Enemy; p: THREE.Vector3 } | null {
    let best: Enemy | null = null;
    let bd = Infinity;
    const cand = this.boss && this.boss.alive && this.boss.z > -48 ? [...this.enemies, this.boss] : this.enemies;
    for (const e of cand) {
      if (!e.alive || e.z > -0.8 || e.z < -46) continue;
      const dx = e.x - this.heroX;
      // 一人称では画面の外の敵を後回しにする
      const off = Math.max(0, Math.abs(Math.atan2(dx, -e.z)) - 0.42);
      const d = Math.hypot(dx, e.z) * (e.kind === 'boss' ? 1.6 : 1) * (1 + off * 4);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    if (!best) return null;
    // 先読み: 弾が届くまでに敵が動くぶんを足す
    const vz = this.speed + best.spec.speed;
    const ty = best.spec.height * (best.kind === 'boss' ? 0.5 : 0.55);
    const p = new THREE.Vector3(best.x, ty, best.z);
    for (let i = 0; i < 2; i++) {
      const t = p.distanceTo(this.muzzle) / BULLET_SPEED;
      p.set(best.x + best.vx * t * 0.8, ty, best.z + (best.kind === 'boss' ? 0 : vz * t * 0.85));
    }
    return { e: best, p };
  }

  private updateShooting(dt: number) {
    this.fireT -= dt;
    const tgt = this.findTarget();
    const yawTarget = tgt ? Math.atan2(tgt.p.x - this.heroX, -tgt.p.z) : 0;
    this.aimYaw = THREE.MathUtils.damp(this.aimYaw, THREE.MathUtils.clamp(yawTarget, -0.9, 0.9), 12, dt);
    this.aimAt = tgt ? tgt.p : null;
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) {
        this.ammo = this.magSize;
        this.sound.reloadDone();
      }
      this.ui.setAmmo(this.ammo, this.magSize, 1 - Math.max(0, this.reloadT) / this.reloadTime);
      return;
    }
    if (!tgt || this.fireT > 0) return;
    this.fireT = this.fireInterval;
    this.vmKick = 1;
    if (--this.ammo <= 0) {
      this.reloadT = this.reloadTime;
      this.sound.reloadStart();
    }
    this.ui.setAmmo(this.ammo, this.magSize, 1);
    const dir = tgt.p.clone().sub(this.muzzle).normalize();
    const n = 1 + this.up.spread;
    const step = 0.11;
    for (let i = 0; i < n; i++) {
      const a = (i - (n - 1) / 2) * step;
      const v = dir.clone().applyAxisAngle(_up, a).multiplyScalar(BULLET_SPEED);
      this.bullets.push({ p: this.muzzle.clone(), v, dmg: this.bulletDmg, pierce: this.up.pierce, hits: [], life: 1.4, bounce: this.up.ricochet });
    }
    this.shotFlash = 1;
    this.sound.shoot();
    const fs = this.camBlend > 0.8 ? 0.3 : 1;
    this.fx.emit({ tile: 'muzzle', pos: this.muzzle.clone().addScaledVector(dir, 0.12 * fs), life: 0.05, size: 0.45 * fs, size1: 0.6 * fs, color: 0x6fd8ff, alpha: 0.8, rot: Math.random() * 6 });
    this.fx.emit({ tile: 'light', pos: this.muzzle, life: 0.07, size: 0.7 * fs, color: 0x2f9fe0, alpha: 0.35 * fs });
  }

  private updateBullets(dt: number) {
    const m4 = _m4;
    let n = 0;
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.p.addScaledVector(b.v, dt);
      b.life -= dt;
      let dead = b.life <= 0 || b.p.z < -70 || b.p.y < -0.2;
      if (!dead) {
        const targets = this.boss && this.boss.alive ? [...this.enemies, this.boss] : this.enemies;
        for (const e of targets) {
          if (!e.alive || b.hits.includes(e)) continue;
          const r = e.spec.radius + 0.12;
          const dx = b.p.x - e.x, dz = b.p.z - e.z;
          if (dx * dx + dz * dz > r * r * 1.3) continue;
          if (b.p.y < 0 || b.p.y > e.spec.height * 1.05) continue;
          b.hits.push(e);
          const at = b.p.clone();
          this.damage(e, b.dmg, at);
          if (this.up.blast > 0) this.blast(at, e);
          if (this.up.fire > 0 && e.alive) {
            e.burn = 2.2;
            e.burnDmg = Math.max(1, Math.round(b.dmg * (0.2 + this.up.fire * 0.12)));
          }
          if (this.up.chain > 0) this.chainBolt(e, at, b.dmg);
          // 跳弾: 次の敵へ向きを変える(貫通より先に使う)
          if (b.bounce > 0) {
            const nx = this.nearestEnemy(at, b.hits, 12);
            if (nx) {
              b.bounce--;
              b.v.set(nx.x - at.x, nx.spec.height * 0.55 - at.y, nx.z - at.z).normalize().multiplyScalar(BULLET_SPEED);
              b.life = Math.max(b.life, 0.6);
              this.fx.emit({ tile: 'flare', pos: at, life: 0.15, size: 0.9, size1: 0.2, color: 0xfff0a0, scroll: true });
              break;
            }
          }
          if (b.pierce-- <= 0) {
            dead = true;
            break;
          }
        }
      }
      if (dead) {
        this.bullets.splice(i, 1);
        continue;
      }
      // 尾を引く光
      if (Math.random() < 0.7) this.fx.emit({ tile: 'light', pos: b.p, life: 0.12, size: 0.38, size1: 0.08, color: 0x3aa8f0, alpha: 0.6 });
      _q.setFromUnitVectors(_fwd, _v.copy(b.v).normalize());
      m4.compose(b.p, _q, _one);
      if (n < 400) this.bulletMesh.setMatrixAt(n++, m4);
    }
    this.bulletMesh.count = n;
    this.bulletMesh.instanceMatrix.needsUpdate = true;
  }

  private blastCd = 0;
  private blast(at: THREE.Vector3, hit: Enemy) {
    const r = Math.min(4.5, 1.4 + this.up.blast * 0.45);
    const d = Math.max(1, Math.round(this.bulletDmg * Math.min(1, 0.35 + this.up.blast * 0.12)));
    for (const e of this.enemies) {
      if (e === hit || !e.alive) continue;
      if (Math.hypot(e.x - at.x, e.z - at.z) < r + e.spec.radius) this.damage(e, d, new THREE.Vector3(e.x, e.spec.height * 0.5, e.z), false);
    }
    this.fx.emit({ tile: 'circle', pos: at, life: 0.25, size: 0.3, size1: r * 2, color: 0xffa040, alpha: 0.8, scroll: true });
    this.fx.burst(4, { tile: 'flame', pos: at, life: 0.3, size: 0.7, size1: 0.2, color: 0xff7a30, drag: 3, scroll: true }, 4, 0.5);
    if (this.realTime - this.blastCd > 0.12) {
      this.blastCd = this.realTime;
      this.sound.explode(false);
    }
  }

  private nearestEnemy(at: THREE.Vector3, skip: Enemy[], maxD: number) {
    let best: Enemy | null = null;
    let bd = maxD;
    for (const e of this.enemies) {
      if (!e.alive || skip.includes(e) || e.z > -0.5) continue;
      const d = Math.hypot(e.x - at.x, e.z - at.z);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    return best;
  }

  /** 雷の弾: 近くの敵へ雷が走る */
  private chainBolt(from: Enemy, at: THREE.Vector3, dmg: number) {
    const hit: Enemy[] = [from];
    let p = at.clone();
    const d = Math.max(1, Math.round(dmg * 0.5));
    for (let i = 0; i < this.up.chain; i++) {
      const nx = this.nearestEnemy(p, hit, 5);
      if (!nx) break;
      hit.push(nx);
      const q = new THREE.Vector3(nx.x, nx.spec.height * 0.55, nx.z);
      for (let k = 1; k <= 6; k++) {
        const t = k / 7;
        const m = p.clone().lerp(q, t).add(new THREE.Vector3((Math.random() - 0.5) * 0.4, (Math.random() - 0.5) * 0.4, 0));
        this.fx.emit({ tile: 'spark', pos: m, life: 0.14, size: 0.5, size1: 0.1, color: 0xb8e8ff, scroll: true });
      }
      this.damage(nx, d, q, false);
      p = q;
    }
  }

  /** 燃えている敵に少しずつダメージ */
  private updateBurn(e: Enemy, dt: number) {
    if (!e.alive || !e.burn || e.burn <= 0) return;
    e.burn -= dt;
    e.burnTick = (e.burnTick ?? 0) - dt;
    if (Math.random() < 0.5) {
      this.fx.emit({ tile: 'flame', pos: new THREE.Vector3(e.x + (Math.random() - 0.5) * 0.6, e.spec.height * (0.3 + Math.random() * 0.6), e.z), vel: new THREE.Vector3(0, 1.6, 0), life: 0.35, size: 0.5, size1: 0.1, color: 0xff6a20, scroll: true });
    }
    if (e.burnTick <= 0) {
      e.burnTick = 0.4;
      this.damage(e, e.burnDmg ?? 1, new THREE.Vector3(e.x, e.spec.height * 0.8, e.z), false);
    }
  }

  /** 必殺技「ルーン解放」: 前方の敵をまとめて吹き飛ばす */
  useUlt() {
    if (this.state !== 'play' || this.ult < 1) return;
    this.ult = 0;
    this.ui.setUlt(0);
    this.shake = 1;
    this.sound.explode(true);
    this.ui.ultFlash();
    const big = this.bulletDmg * 12;
    for (const e of [...this.enemies]) {
      if (!e.alive || e.z < -40) continue;
      this.damage(e, big, new THREE.Vector3(e.x, e.spec.height * 0.6, e.z), false);
    }
    if (this.boss && this.boss.alive) this.damage(this.boss, Math.round(this.boss.maxHp * 0.12), new THREE.Vector3(this.boss.x, 3, this.boss.z), false);
    for (let i = 0; i < 7; i++) {
      const p = new THREE.Vector3((Math.random() - 0.5) * 8, 1 + Math.random() * 2, -6 - i * 4);
      setTimeout(() => this.explosionFx(p, 2.2), i * 60);
    }
    this.fx.emit({ tile: 'symbol', pos: new THREE.Vector3(this.heroX, 0.1, -3), life: 1, size: 2, size1: 14, color: 0x8ae8ff, alpha: 1 });
  }

  private updateEnemies(dt: number) {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      this.stepEnemy(e, dt);
      if (this.state === 'play') this.updateBurn(e, dt);
    }
  }

  private stepEnemy(e: Enemy, dt: number) {
    const s = e.spec;
    const h = e.inst.holder;
    if (e.alive) {
      const vz = this.speed + s.speed;
      e.z += vz * dt;
      // 主人公の方へ少し寄ってくる
      if (e.z < -5 && this.state === 'play') {
        const want = THREE.MathUtils.clamp((this.heroX - e.x) * 0.6, -1, 1) * (e.kind === 'imp' ? 1.8 : 1.0);
        e.vx = THREE.MathUtils.damp(e.vx, want, 2, dt);
      } else e.vx = THREE.MathUtils.damp(e.vx, 0, 3, dt);
      e.x = THREE.MathUtils.clamp(e.x + e.vx * dt, -X_LIMIT - 0.3, X_LIMIT + 0.3);
      // 足が滑らないアニメ速度
      e.run.timeScale = s.speed / (CLIP_SPEED[s.clip] * (s.height / 1.8));
      h.rotation.y = Math.atan2(e.vx, s.speed) * 0.8;
      // 接触
      if (this.state === 'play' && Math.abs(e.z) < s.radius + 0.35 && Math.abs(e.x - this.heroX) < s.radius + 0.38) {
        this.hurtHero(s.dmg);
        this.fx.burst(10, { tile: 'smoke', pos: new THREE.Vector3(e.x, s.height * 0.5, e.z), life: 0.6, size: 0.8, size1: 1.6, color: 0x6a5048, alpha: 0.6, add: 0, drag: 3, scroll: true }, 3, 0.5);
        this.release(e);
        return;
      }
      if (e.z > 3.5) {
        this.release(e);
        return;
      }
    } else if (e.dying >= 0) {
      e.dying += dt;
      e.z += this.speed * dt;
      const dur = e.death.getClip().duration * 0.75;
      if (e.dying > dur) {
        const k = Math.min(1, (e.dying - dur) / 0.35);
        const base = s.height / this.templates[s.model].height;
        e.inst.root.scale.setScalar(base * (1 - k * k));
        setDissolve(e.inst.uniforms, k * 0.8);
        if (k >= 1) {
          if (e.kind === 'boss') {
            this.scene.remove(e.inst.holder);
            this.boss = null;
            e.active = false;
            let pool = this.pools.get('boss');
            if (!pool) this.pools.set('boss', (pool = []));
            pool.push(e);
          } else this.release(e);
          return;
        }
      }
    }
    e.flash = Math.max(0, e.flash - dt * 10);
    setFlash(e.inst.uniforms, e.flash * (e.kind === 'boss' ? 0.28 : 0.6));
    h.position.set(e.x, 0, e.z);
    e.inst.mixer.update(dt);
  }

  private updateBoss(dt: number) {
    if (this.boss && this.state === 'play') this.updateBurn(this.boss, dt);
    const b = this.boss;
    if (!b) return;
    const arms = (b as Enemy & { arms?: THREE.AnimationAction }).arms!;
    if (b.alive) {
      // 近づいてきて z=-16 で止まり、その場で歩き続ける(地面が流れるので歩いて見える)
      const approach = b.z < BOSS_STOP_Z ? 5 : 0;
      b.z = Math.min(BOSS_STOP_Z, b.z + approach * dt);
      b.x = THREE.MathUtils.damp(b.x, THREE.MathUtils.clamp(this.heroX * 0.5, -2.5, 2.5), 0.6, dt);
      b.vx = 0;
      const groundSpeed = this.speed + approach;
      b.run.timeScale = groundSpeed / (CLIP_SPEED.Walk_Loop * (b.spec.height / 1.8));
      arms.timeScale = b.run.timeScale;
      b.inst.holder.rotation.y = Math.atan2(this.heroX - b.x, -b.z) * 0.6;
      // 攻撃
      if (this.state === 'play' && b.z >= BOSS_STOP_Z - 0.1) {
        b.attackT! -= dt;
        const p = b.punch!;
        if (b.attackT! <= 0) {
          const hpFrac = b.hp / b.maxHp;
          b.attackT = 1.7 + hpFrac * 1.4;
          p.reset().setEffectiveWeight(1).fadeIn(0.12).play();
          p.timeScale = 1.1;
          arms.fadeOut(0.12);
          b.punchFired = false;
          this.fx.emit({ tile: 'flame', pos: new THREE.Vector3(b.x, 4.4, b.z + 0.6), life: 0.5, size: 1.5, size1: 3, color: 0xff6020, alpha: 0.8 });
        }
        if (p.isRunning()) {
          const f = p.time / p.getClip().duration;
          if (!b.punchFired && f > 0.36) {
            b.punchFired = true;
            this.bossShoot(b);
          }
          if (f > 0.85 && arms.getEffectiveWeight() < 0.5) arms.reset().fadeIn(0.25).play();
        }
      }
      const halo = b.inst.holder.getObjectByName('halo');
      if (halo) halo.rotation.z += dt * 0.6;
      if (Math.random() < 0.5) this.fx.emit({ tile: 'flame', pos: new THREE.Vector3(b.x + (Math.random() - 0.5) * 3, 0.2, b.z + (Math.random() - 0.5) * 2), vel: new THREE.Vector3(0, 2.5, 0), life: 0.7, size: 0.9, size1: 0.2, color: 0xff4a1a });
      this.ui.setBossHp(b.hp / b.maxHp);
    }
    this.stepEnemy(b, dt);
  }

  private bossShoot(b: Enemy) {
    const hand = b.inst.root.getObjectByName('hand_r');
    const from = new THREE.Vector3();
    if (hand) hand.getWorldPosition(from);
    else from.set(b.x, 4, b.z + 1);
    from.z += 0.5;
    const to = new THREE.Vector3(this.heroX, 1.0, 0);
    const dir = to.sub(from).normalize();
    for (const a of [-0.26, 0, 0.26]) {
      const v = dir.clone().applyAxisAngle(_up, a).multiplyScalar(14);
      this.fireballs.push({ p: from.clone(), v, life: 3 });
    }
    this.sound.fireball();
    this.shake = Math.max(this.shake, 0.25);
    this.fx.emit({ tile: 'light', pos: from, life: 0.3, size: 5, color: 0xff6020 });
    this.fx.burst(12, { tile: 'flame', pos: from, life: 0.4, size: 1, size1: 0.2, color: 0xff7a30, drag: 3 }, 6, 0);
  }

  private updateFireballs(dt: number) {
    let n = 0;
    for (let i = this.fireballs.length - 1; i >= 0; i--) {
      const f = this.fireballs[i];
      f.p.addScaledVector(f.v, dt);
      f.life -= dt;
      // 地面近くを転がるように少しずつ下げる
      if (f.p.y > 1.0) f.p.y = Math.max(1.0, f.p.y - dt * 2.2);
      if (this.state === 'play' && Math.abs(f.p.z) < 0.7 && Math.abs(f.p.x - this.heroX) < 0.75) {
        this.hurtHero(16);
        this.explosionFx(f.p.clone(), 1.2);
        this.sound.explode(false);
        this.fireballs.splice(i, 1);
        continue;
      }
      if (f.life <= 0 || f.p.z > 6) {
        this.fireballs.splice(i, 1);
        continue;
      }
      this.fx.emit({ tile: 'flame', pos: f.p, vel: _v.set((Math.random() - 0.5), 1, (Math.random() - 0.5)), life: 0.35, size: 1.1, size1: 0.25, color: 0xff6a20, spin: 4 });
      if (Math.random() < 0.3) this.fx.emit({ tile: 'smoke', pos: f.p, life: 0.6, size: 0.6, size1: 1.2, color: 0x3a2a24, alpha: 0.5, add: 0, scroll: true });
      _m4.makeScale(1 + Math.sin(this.realTime * 30 + i) * 0.12, 1, 1).setPosition(f.p);
      this.fireMesh.setMatrixAt(n++, _m4);
    }
    this.fireMesh.count = n;
    this.fireMesh.instanceMatrix.needsUpdate = true;
  }

  private updateCrystals(dt: number) {
    let n = 0, nb = 0;
    // 少し浮かんでから、ふわっと画面の下(自分)へ吸い込まれる
    const hp = this.camBlend > 0.8 ? _v2.set(this.heroX, 0.6, 0.6) : _v2.set(this.heroX, 0.9, 0);
    for (let i = this.crystals.length - 1; i >= 0; i--) {
      const c = this.crystals[i];
      c.t += dt;
      if (!c.pulled) {
        c.vy = THREE.MathUtils.damp(c.vy, 0, 3, dt);
        c.p.y += c.vy * dt;
        c.p.z += this.speed * dt * 0.6;
        if (c.t > 0.45 + (c.xp % 3) * 0.05 && this.state === 'play') c.pulled = true;
        if (c.p.z > 6) {
          this.crystals.splice(i, 1);
          continue;
        }
      } else {
        const dir = _v.copy(hp).sub(c.p);
        const len = dir.length();
        const sp = 6 + (c.t - 0.45) * 30;
        // 少し弧を描いて飛ぶ
        c.p.addScaledVector(dir.normalize(), Math.min(len, sp * dt));
        c.p.y += Math.sin(c.t * 9) * 0.01;
        if (len < 0.6) {
          this.collect(c);
          this.crystals.splice(i, 1);
          continue;
        }
      }
      const y = c.p.y + Math.sin(c.t * 5) * 0.05;
      const s = 0.8 + Math.sin(c.t * 12) * 0.2;
      _m4.compose(_v.set(c.p.x, y, c.p.z), _q.identity(), _c1.set(s, s, s));
      if (c.big) this.bigCrystalMesh.setMatrixAt(nb++, _m4);
      else this.crystalMesh.setMatrixAt(n++, _m4);
      if (Math.random() < 0.25) this.fx.emit({ tile: 'light', pos: _v.set(c.p.x, y, c.p.z), life: 0.25, size: c.big ? 0.45 : 0.3, size1: 0.05, color: c.big ? 0x5ae0ff : 0xb07aff, alpha: 0.6, scroll: !c.pulled });
    }
    this.crystalMesh.count = Math.min(n, 500);
    this.bigCrystalMesh.count = Math.min(nb, 120);
    this.crystalMesh.instanceMatrix.needsUpdate = this.bigCrystalMesh.instanceMatrix.needsUpdate = true;
  }

  private collect(c: Crystal) {
    this.xp += c.xp * (1 + this.up.magnet * 0.25);
    this.combo++;
    this.comboT = 0.6;
    this.sound.pickup(this.combo);

    while (this.xp >= xpNeed(this.lv)) {
      this.xp -= xpNeed(this.lv);
      this.lv++;
      this.pendingLv++;
    }
    this.updateHud();
  }

  private updateHero(dt: number) {
    const h = this.hero;
    const a = this.heroActs;
    h.holder.position.x = this.heroX;
    const lean = THREE.MathUtils.clamp(this.heroVX * 0.05, -0.3, 0.3);
    h.holder.rotation.z = THREE.MathUtils.damp(h.holder.rotation.z, -lean * 0.5, 10, dt);
    if (this.state !== 'dying' && this.state !== 'over') {
      const v = this.speed;
      const sprintW = THREE.MathUtils.clamp((v - 4.2) / 2, 0, 1);
      a.legsJog.setEffectiveWeight(1 - sprintW);
      a.legsSprint.setEffectiveWeight(sprintW);
      const s = HERO_H / 1.8;
      a.legsJog.timeScale = v / (CLIP_SPEED.Jog_Fwd_Loop * s);
      a.legsSprint.timeScale = v / (CLIP_SPEED.Sprint_Loop * s);
      a.armsRun.timeScale = a.legsJog.timeScale;
      // 走りの位相を合わせる
      a.legsSprint.time = (a.legsJog.time / a.legsJog.getClip().duration) * a.legsSprint.getClip().duration;
      const aimW = this.state === 'title' ? 0.2 : 0.78;
      a.aim.setEffectiveWeight(aimW);
      a.armsRun.setEffectiveWeight(1 - aimW);
    }
    h.mixer.update(dt);
    // 上半身を狙う方向へひねる
    const spine = h.root.getObjectByName('spine_03');
    if (spine && this.state === 'play') spine.rotateY(-this.aimYaw * 0.55);
    const hit = Math.max(0, this.invuln);
    setFlash(h.uniforms, hit > 0.45 ? 0.8 * Math.sin(hit * 40) ** 2 : 0);
    h.holder.updateMatrixWorld(true);

    // 銃: 右手に持たせ、狙う方向へ向ける
    const hand = h.root.getObjectByName('hand_r');
    if (hand) {
      hand.getWorldPosition(_v);
      const dir = _v2.set(Math.sin(this.aimYaw), -0.04, -Math.cos(this.aimYaw));
      this.gun.position.copy(_v).addScaledVector(dir, 0.06);
      _q.setFromUnitVectors(_fwd, dir);
      this.gun.quaternion.copy(_q);
      this.shotFlash = Math.max(0, this.shotFlash - dt * 12);
      this.gun.position.addScaledVector(dir, -this.shotFlash * 0.05);
      this.muzzle.copy(this.gun.position).addScaledVector(dir, 0.45);
    }
    // 一人称に入ったら主人公の体は隠し、弾は手元の銃から出す
    const fp = this.camBlend > 0.8;
    h.holder.visible = !fp;
    this.gun.visible = !fp && this.state !== 'dying' && this.state !== 'over';
    if (fp && this.vm.visible) this.vmMuzzle.getWorldPosition(this.muzzle);
    this.ring.position.x = this.heroX;
    this.ring.rotation.z += dt * 1.2;
    (this.ring.material as THREE.MeshBasicMaterial).opacity = this.state === 'title' ? 0.4 : 0.75;
  }

  private updateCamera(dt: number) {
    const target = this.state === 'title' ? 0 : 1;
    this.camBlend = THREE.MathUtils.damp(this.camBlend, target, 2.6, dt);
    const k = this.camBlend * this.camBlend * (3 - 2 * this.camBlend);
    const hx = this.heroX;
    const portrait = this.camera.aspect < 1;
    // プレイ中: 一人称。走りに合わせて頭が上下し、横移動で少し傾く
    const run = this.state === 'play' ? 1 : 0;
    const ph = this.world.distance * 1.35;
    const bob = Math.abs(Math.sin(ph)) * 0.045 * run;
    const sway = Math.sin(ph) * 0.02 * run;
    const pp = _c1.set(hx + sway, 1.58 + bob, 0.1);
    const pl = _c2.set(hx * 0.72, -1.4, -14);
    if (this.state === 'dying' || this.state === 'over') {
      // 倒れる: 視点が地面へ落ちて傾く
      const d = Math.min(1, this.dyingT / 0.9);
      const e = d * d;
      pp.y = THREE.MathUtils.lerp(pp.y, 0.35, e);
      pl.y = THREE.MathUtils.lerp(pl.y, 0.6, e);
      pl.x += e * 3;
    }
    // タイトル: 前から主人公を見上げる
    const tp = _c3.set(0.9 + Math.sin(this.realTime * 0.25) * 0.5, 1.15, -4.6);
    const tl = _c4.set(0.05, 1.32, 0);
    const pos = tp.lerp(pp, k);
    const look = tl.lerp(pl, k);
    if (this.shake > 0) {
      const s = this.shake * this.shake * 0.22;
      pos.x += (Math.random() - 0.5) * s;
      pos.y += (Math.random() - 0.5) * s;
      this.shake = Math.max(0, this.shake - dt * 2.5);
    }
    this.camera.position.copy(pos);
    this.camera.lookAt(look);
    const lean = THREE.MathUtils.clamp(this.heroVX * 0.012, -0.06, 0.06);
    const roll = this.state === 'dying' || this.state === 'over' ? Math.min(1, this.dyingT / 0.9) * 0.5 : -lean;
    this.camera.rotateZ(roll * k);
    const fov = THREE.MathUtils.lerp(portrait ? 66 : 52, portrait ? 80 : 64, k);
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }

    // 手元の銃: 画面の右下。狙う方向へ少し向き、撃つたびに跳ねる
    this.vmKick = Math.max(0, this.vmKick - dt * 9);
    const kick = this.vmKick * this.vmKick;
    const wide = portrait ? 1 : 1.6;
    this.vm.position.set(0.115 * wide + sway * 0.5, -0.135 - bob * 0.4 + kick * 0.012, -0.46 + kick * 0.04);
    const camYaw = Math.atan2(pl.x - pp.x, -(pl.z - pp.z));
    this.vm.rotation.set(0.06 + kick * 0.12, -(this.aimYaw - camYaw) * 0.8 + 0.1, -lean * 2 + 0.05);
    this.vm.position.y -= (1 - k) * 0.5;
    // リロード: 銃を下げて傾け、シリンダーを回す
    if (this.reloadT > 0) {
      const f = 1 - this.reloadT / this.reloadTime;
      const w = Math.sin(Math.min(1, f) * Math.PI);
      this.vm.position.y -= w * 0.06;
      this.vm.rotation.x += w * 0.5;
      this.vm.rotation.z += w * 0.9;
    }
    // 照準: 狙っている敵の上に出す
    if (this.aimAt && this.state === 'play' && k > 0.8) {
      const s = projectBent(_v.copy(this.aimAt), this.camera);
      this.ui.setCrosshair((s.x * 0.5 + 0.5) * window.innerWidth, (-s.y * 0.5 + 0.5) * window.innerHeight, true, this.reloadT > 0);
    } else this.ui.setCrosshair(0, 0, false, false);
  }

  updateHud() {
    this.ui.setHud({ hp: this.hp, maxHp: this.maxHp, lv: this.lv, xp: this.xp, need: xpNeed(this.lv) });
  }
}

const _up = new THREE.Vector3(0, 1, 0);
const _fwd = new THREE.Vector3(0, 0, 1);
const _one = new THREE.Vector3(1, 1, 1);
const _m4 = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _c1 = new THREE.Vector3();
const _c2 = new THREE.Vector3();
const _c3 = new THREE.Vector3();
const _c4 = new THREE.Vector3();
