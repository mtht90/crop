// 画面に出るキャラ 1 体の見た目(モデルの複製・アニメーション・光らせる)
import * as THREE from 'three';
import { cloneSkinned, loadModel, loadUnit, ownMaterials, type UnitTemplate } from './assets';
import type { ClipName } from './motion';
import type { EnemyDef, UnitDef } from './data';

export type Act = 'walk' | 'idle' | 'attack' | 'hit' | 'kb' | 'death' | 'win' | 'lose';

export abstract class Actor {
  readonly root = new THREE.Group(); // 位置(x, y, z)
  readonly body = new THREE.Group(); // 向き・大きさ・跳ねる
  protected mixer!: THREE.AnimationMixer;
  protected cur: THREE.AnimationAction | null = null;
  protected curName = '';
  protected mats: THREE.MeshStandardMaterial[] = [];
  private flashT = 0;
  private flashC = new THREE.Color(1, 1, 1);
  private freeze = 0;
  private tintFreeze = false;
  height = 1.5;
  constructor() { this.root.add(this.body); }
  abstract play(a: Act, o?: { dur?: number; speed?: number; variant?: number }): number;
  update(dt: number) {
    if (this.freeze <= 0) this.mixer?.update(dt);
    if (this.flashT > 0 || this.tintFreeze) {
      this.flashT = Math.max(0, this.flashT - dt);
      const k = this.flashT / 0.12;
      for (const m of this.mats) {
        const be = m.userData.baseEmissive as THREE.Color;
        const bi = m.userData.baseEI as number;
        if (this.tintFreeze) { m.emissive.setRGB(0.35, 0.75, 1); m.emissiveIntensity = 0.55 + k * 0.6; continue; }
        m.emissive.copy(be).lerp(this.flashC, k);
        m.emissiveIntensity = bi + k * 1.1;
      }
    }
  }
  flash(c = 0xffffff) { this.flashT = 0.12; this.flashC.set(c); }
  setFrozen(on: boolean) {
    if (on === this.tintFreeze) return;
    this.tintFreeze = on;
    this.freeze = on ? 1 : 0;
    if (!on) for (const m of this.mats) { m.emissive.copy(m.userData.baseEmissive); m.emissiveIntensity = m.userData.baseEI; }
  }
  setOpacity(o: number) {
    for (const m of this.mats) {
      m.transparent = o < 1 || m.userData.wasTransparent;
      m.opacity = o;
      m.depthWrite = o >= 1;
    }
  }
  protected fade(next: THREE.AnimationAction, name: string, fade: number, restart: boolean) {
    if (this.cur === next && !restart) return;
    next.reset();
    next.enabled = true;
    next.setEffectiveWeight(1);
    if (this.cur && this.cur !== next) next.crossFadeFrom(this.cur, fade, false);
    else next.fadeIn(fade);
    next.play();
    this.cur = next;
    this.curName = name;
  }
  dispose() {
    this.mixer?.stopAllAction();
    for (const m of this.mats) m.dispose();
    this.root.removeFromParent();
  }
}

// ---------- 味方(VRM) ----------
export class UnitActor extends Actor {
  private acts = new Map<ClipName, THREE.AnimationAction>();
  private constructor(public def: UnitDef, private tpl: UnitTemplate, evolved: boolean) {
    super();
    const o = cloneSkinned(tpl.scene);
    this.mats = ownMaterials(o);
    for (const m of this.mats) m.userData.wasTransparent = m.transparent;
    const s = (def.height / tpl.height) * (evolved ? 1.12 : 1);
    o.scale.setScalar(s);
    this.height = def.height * (evolved ? 1.12 : 1);
    this.body.add(o);
    this.mixer = new THREE.AnimationMixer(o);
    // 左(敵の城の方)を向き、少しだけカメラへ体を向ける
    this.body.rotation.y = -Math.PI / 2 + 0.42;
    if (evolved) {
      // 進化: ほんのり光る
      for (const m of this.mats) {
        m.userData.baseEmissive = new THREE.Color(def.tint ?? 0xffffff).lerp(new THREE.Color(1, 1, 1), 0.5);
        m.userData.baseEI = 0.3;
        m.emissive.copy(m.userData.baseEmissive);
        m.emissiveIntensity = 0.3;
      }
    }
    this.play('idle');
  }
  static async create(def: UnitDef, evolved: boolean) {
    const tpl = await loadUnit(def.file);
    return new UnitActor(def, tpl, evolved);
  }
  private act(n: ClipName) {
    let a = this.acts.get(n);
    if (!a) {
      const c = this.tpl.clips.get(n);
      if (!c) return null;
      a = this.mixer.clipAction(c);
      this.acts.set(n, a);
    }
    return a;
  }
  /** 再生して、そのクリップの長さ(速さ込み)を返す */
  play(a: Act, o: { dur?: number; speed?: number; variant?: number } = {}): number {
    const d = this.def;
    let n: ClipName;
    let loop = true;
    let fade = 0.18;
    let restart = false;
    switch (a) {
      case 'walk': n = d.walk; break;
      case 'idle': n = d.shot === 'magic' || d.shot === 'holy' ? 'spellIdle' : d.attack[0].startsWith('sl') || d.attack[0].startsWith('sword') ? 'swordIdle' : 'idle'; break;
      case 'attack': n = d.attack[(o.variant ?? 0) % d.attack.length]; loop = false; fade = 0.08; restart = true; break;
      case 'hit': n = 'hitChest'; loop = false; fade = 0.05; restart = true; break;
      case 'kb': n = 'knockback'; loop = false; fade = 0.06; restart = true; break;
      case 'death': n = 'death'; loop = false; fade = 0.1; restart = true; break;
      case 'win': n = 'dance'; break;
      case 'lose': n = 'no'; break;
    }
    const act = this.act(n) ?? this.act('idle');
    if (!act) return 0;
    act.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    act.clampWhenFinished = !loop;
    const clipDur = act.getClip().duration;
    let speed = o.speed ?? 1;
    if (o.dur) speed = clipDur / o.dur;
    act.timeScale = speed;
    this.fade(act, n, fade, restart);
    return clipDur / speed;
  }
}

// ---------- 敵(glTF の魔物) ----------
export class EnemyActor extends Actor {
  private acts = new Map<string, THREE.AnimationAction>();
  private clips = new Map<string, THREE.AnimationClip>();
  private hopT = Math.random() * 10;
  private hopping = false;
  private hopRate = 1;
  private inner: THREE.Object3D;
  private constructor(public def: EnemyDef, scene: THREE.Object3D, anims: THREE.AnimationClip[], mag: number) {
    super();
    const o = cloneSkinned(scene);
    this.mats = ownMaterials(o);
    for (const m of this.mats) m.userData.wasTransparent = m.transparent;
    // 大きさを合わせる(元のモデルの高さを測る)
    // スキンの曲げ込みで測る(骨の倍率が入った魔物があるので、頂点そのままだと 100 倍になる)
    o.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(o, true);
    const h = box.max.y - box.min.y;
    const s = def.height / Math.max(0.01, h);
    o.scale.setScalar(s);
    o.position.y = -box.min.y * s;
    this.inner = o;
    const wrap = new THREE.Group();
    wrap.add(o);
    this.body.add(wrap);
    this.height = def.height;
    for (const c of anims) this.clips.set(c.name.replace(/^.*\|/, ''), c);
    this.mixer = new THREE.AnimationMixer(o);
    this.body.rotation.y = Math.PI / 2 - 0.42;
    // 強い個体(倍率が高い)は少し赤みがかる
    if (mag >= 200) for (const m of this.mats) { m.color.multiply(new THREE.Color(1, 0.85, 0.85)); }
    this.play('idle');
  }
  static async create(def: EnemyDef, mag: number) {
    const g = await loadModel(def.file);
    return new EnemyActor(def, g.scene, g.animations, mag);
  }
  private act(n?: string) {
    if (!n) return null;
    let a = this.acts.get(n);
    if (!a) {
      const c = this.clips.get(n);
      if (!c) return null;
      a = this.mixer.clipAction(c);
      this.acts.set(n, a);
    }
    return a;
  }
  play(a: Act, o: { dur?: number; speed?: number } = {}): number {
    const C = this.def.clips;
    let n: string | undefined;
    let loop = true;
    let restart = false;
    let fade = 0.15;
    this.hopping = false;
    switch (a) {
      case 'walk': n = C.walk ?? C.idle; this.hopping = !!this.def.hop; this.hopRate = Math.max(1.2, this.def.speed * 1.6); break;
      case 'idle': case 'win': case 'lose': n = C.idle ?? C.walk; break;
      case 'attack': n = C.attack ?? C.idle; loop = false; restart = true; fade = 0.06; break;
      case 'hit': n = C.hit ?? C.idle; loop = false; restart = true; fade = 0.05; break;
      case 'kb': n = C.hit ?? C.idle; loop = false; restart = true; fade = 0.05; break;
      case 'death': n = C.death ?? C.hit ?? C.idle; loop = false; restart = true; fade = 0.06; break;
    }
    const act = this.act(n);
    if (!act) return o.dur ?? 0.5;
    act.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    act.clampWhenFinished = !loop;
    const clipDur = act.getClip().duration;
    let speed = o.speed ?? 1;
    if (o.dur) speed = clipDur / o.dur;
    if (a === 'walk' && C.walk) speed = Math.max(0.6, this.def.speed / 1.4);
    act.timeScale = speed;
    this.fade(act, n!, fade, restart);
    // 攻撃モーションが無い魔物は、体当たりで代わりにする
    return clipDur / speed;
  }
  update(dt: number) {
    super.update(dt);
    // 歩くモーションが無い魔物は、ぴょんぴょん跳ねて進む
    if (this.hopping) {
      this.hopT += dt * this.hopRate * 2.2;
      const p = Math.abs(Math.sin(this.hopT * Math.PI));
      this.inner.parent!.position.y = p * 0.22 * this.height;
      this.inner.parent!.scale.set(1 + (1 - p) * 0.06, 1 - (1 - p) * 0.1, 1 + (1 - p) * 0.06);
    } else {
      this.inner.parent!.position.y *= 0.8;
      this.inner.parent!.scale.lerp(new THREE.Vector3(1, 1, 1), 0.3);
    }
  }
  // 攻撃モーションが無い魔物のための、前へ突き出す動き(0〜1)
  lunge(k: number) {
    this.inner.parent!.position.z = Math.sin(k * Math.PI) * 0.35 * this.height;
  }
}
