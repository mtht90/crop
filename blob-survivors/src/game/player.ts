import * as THREE from 'three';
import type { VRM } from '@pixiv/three-vrm';
import { assets, modelClone } from '../core/assets';
import { scene } from '../core/render';

/**
 * The VRoid heroine. Retargeted UAL clips (baked offline) are split into lower/upper body layers so
 * attacks play over running. Procedural polish: arm adduction, lean into acceleration and turns,
 * head + eyes follow the aim, blinking and timed expressions, softer hair/skirt springs, stride sync.
 */
type AtkKind = 'spell' | 'sword' | 'throw';
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
const TORSO = /_C_(Spine|Chest|UpperChest|Neck|Head)\./;
/** keep only (or drop) the torso tracks of an upper-body clip */
function part(c: THREE.AnimationClip, torso: boolean, tag: string) {
  return new THREE.AnimationClip(c.name + tag, c.duration, c.tracks.filter((t) => TORSO.test(t.name) === torso));
}

export class Player {
  vrm: VRM; root = new THREE.Group(); mx: THREE.AnimationMixer;
  loco: Record<string, { lo: THREE.AnimationAction; up: THREE.AnimationAction; tor: THREE.AnimationAction }> = {};
  atk: Record<AtkKind, THREE.AnimationAction>; hit: THREE.AnimationAction; full: Record<string, THREE.AnimationAction> = {};
  moveW = 0; vel = new THREE.Vector3(); prevVel = new THREE.Vector3(); speed = 0; yaw = 0; lean = 0; side = 0; turnRate = 0;
  atkW = 0; curAtk: THREE.AnimationAction | null = null; hitT = 0; blinkT = 2; blink = 0; face: Record<string, { v: number; t: number }> = {};
  aimPoint = new THREE.Object3D(); hasAim = false; fullAct: THREE.AnimationAction | null = null; fullW = 0; inv = 0; wand: THREE.Object3D | null = null;
  maxSpeed = 3.2; yawVel = 0; faceYaw: number | null = null;

  constructor(vrm: VRM, clips: THREE.AnimationClip[], prop = 'kk_wand', scale = 1) {
    this.vrm = vrm; vrm.scene.scale.setScalar(scale); this.root.add(vrm.scene); scene.add(this.root); scene.add(this.aimPoint);
    this.mx = new THREE.AnimationMixer(vrm.scene);
    const clip = (n: string) => { const c = clips.find((x) => x.name === n); if (!c) throw new Error('clip ' + n); return c; };
    const A = (n: string, loop = true) => { const a = this.mx.clipAction(clip(n)); if (!loop) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } return a; };
    const P = (n: string, torso: boolean, loop = true) => { const a = this.mx.clipAction(part(clip(n), torso, torso ? '#t' : '#a')); if (!loop) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } return a; };
    // torso (spine..head) is driven by locomotion only, so attacks swing the arms over a stable core
    for (const n of ['Idle_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop']) {
      this.loco[n] = { lo: A(n + ':lower'), up: P(n + ':upper', false), tor: P(n + ':upper', true) };
      for (const a of [this.loco[n].lo, this.loco[n].up, this.loco[n].tor]) { a.play(); a.setEffectiveWeight(0); }
    }
    this.atk = { spell: P('Spell_Simple_Shoot:upper', false, false), sword: P('Sword_Regular_A:upper', false, false), throw: P('OverhandThrow:upper', false, false) };
    this.hit = A('Hit_Knockback:upper', false);
    this.full = { death: A('Death01:all', false), dance: A('Dance_Loop:all'), idle: A('Idle_Loop:all'), chest: A('Chest_Open:all', false), yes: A('Yes:upper', false), cast: A('Spell_Simple_Idle_Loop:all'), roll: A('Roll:all', false) };
    // firmer hair/skirt: more damping and stiffness so they settle instead of flopping
    for (const j of (vrm.springBoneManager as any)?.joints ?? []) { j.settings.dragForce = Math.min(0.85, j.settings.dragForce * 2 + 0.2); j.settings.stiffness *= 2.2; j.settings.gravityPower *= 0.6; }
    // the character's weapon in the right hand (wand, sword, bow or dagger)
    try {
      const hand = vrm.humanoid.getRawBoneNode('rightHand');
      if (hand && assets.models[prop]) {
        const len = prop === 'kk_sword_1handed' ? 0.62 : prop === 'kk_arrow_bow' ? 0.6 : prop === 'kk_dagger' ? 0.32 : 0.42;
        const w = modelClone(prop, 1, 'mid');
        // size by the longest side (height-normalising a model that lies flat, like the bow, blows it up)
        const sz = new THREE.Box3().setFromObject(w).getSize(new THREE.Vector3()); w.scale.setScalar(len / scale / Math.max(sz.x, sz.y, sz.z, 1e-4));
        const holder = new THREE.Group(); holder.add(w);
        w.rotation.set(0, 0, Math.PI / 2); holder.position.set(-0.07, -0.01, 0.02); holder.rotation.set(0.2, 0, -0.25);
        hand.add(holder); this.wand = holder;
      }
    } catch { /* optional prop */ }
  }
  get pos() { return this.root.position; }
  /** Remove from the scene (when switching characters). */
  dispose() { this.mx.stopAllAction(); scene.remove(this.root); scene.remove(this.aimPoint); }
  reset() {
    this.root.position.set(0, 0, 0); this.vel.set(0, 0, 0); this.yawVel = 0; this.faceYaw = null; this.yaw = 0; this.root.rotation.y = 0; this.face = {}; this.inv = 0; this.hitT = 0;
    this.stopFull(); this.root.visible = true; this.curAtk?.stop(); this.curAtk = null; this.atkW = 0;
    this.mx.update(0.016); this.vrm.update(0.016);
  }
  attack(kind: AtkKind, speed = 1) {
    if (this.fullAct) return;
    const a = this.atk[kind]; if (this.curAtk && this.curAtk !== a) this.curAtk.stop();
    // don't restart the same swing every frame when several weapons fire together
    if (this.curAtk === a && a.isRunning() && a.time / a.getClip().duration < 0.45) return;
    a.reset(); a.timeScale = 1.35 * speed; a.play(); this.curAtk = a; this.atkW = Math.max(this.atkW, 0.0001);
    if (Math.random() < 0.5) this.setFace('happy', 0.35, 0.5);
  }
  hurt() { this.hit.reset(); this.hit.play(); this.hitT = 0.45; this.setFace('surprised', 0.9, 0.6); }
  setFace(name: string, v: number, dur: number) { this.face[name] = { v, t: dur }; }
  playFull(name: string, fade = 0.25) {
    const a = this.full[name]; if (!a) return; if (this.fullAct === a) return;
    this.fullAct?.fadeOut(fade); a.reset(); a.setEffectiveWeight(1); a.fadeIn(fade); a.play(); this.fullAct = a;
  }
  stopFull() { if (this.fullAct) { this.fullAct.stop(); this.fullAct = null; } }

  /** wish: desired move dir (x,z) magnitude 0..1 */
  update(dt: number, wish: THREE.Vector3, moveScale = 1) {
    const target = _v.copy(wish).multiplyScalar(this.maxSpeed * moveScale);
    this.prevVel.copy(this.vel);
    // acceleration-limited velocity: quick to start, a short glide to stop, no instant reversals
    const dv = _v2.copy(target).sub(this.vel); const maxDv = (target.lengthSq() > this.vel.lengthSq() ? 14 : 10) * dt;
    dv.multiplyScalar(1 - Math.exp(-dt * 9)); if (dv.length() > maxDv) dv.setLength(maxDv);
    this.vel.add(dv);
    this.root.position.addScaledVector(this.vel, dt);
    this.speed = this.vel.length();
    // heading: a critically damped spring toward the run direction, blending to the aim while slow
    const run = THREE.MathUtils.smoothstep(this.speed, 0.4, 1.6);
    let want = this.yaw;
    if (this.speed > 0.15) want = Math.atan2(this.vel.x, this.vel.z);
    if (this.faceYaw != null && run < 1) { let a = this.faceYaw - want; a = Math.atan2(Math.sin(a), Math.cos(a)); want += a * (1 - run); }
    let d = want - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    const w = 13; this.yawVel += (w * w * d - 2 * w * this.yawVel) * Math.min(dt, 0.05);
    this.yaw += this.yawVel * dt; this.yaw = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw));
    this.turnRate += (THREE.MathUtils.clamp(this.yawVel * 0.12, -1, 1) - this.turnRate) * (1 - Math.exp(-dt * 8));
    this.root.rotation.y = this.yaw;
    const s = this.speed / this.maxSpeed * 3.2;
    const wIdle = THREE.MathUtils.clamp(1 - s / 1.6, 0, 1), wSprint = THREE.MathUtils.clamp((s - 3.0) / 0.6, 0, 1), wJog = Math.max(0, 1 - wIdle - wSprint);
    const W: Record<string, number> = { Idle_Loop: wIdle, Jog_Fwd_Loop: wJog, Sprint_Loop: wSprint };
    const jog = this.loco.Jog_Fwd_Loop; const k = THREE.MathUtils.clamp(this.speed / 2.8, 0.75, 1.3); jog.lo.timeScale = jog.up.timeScale = jog.tor.timeScale = k;
    const spr = this.loco.Sprint_Loop; spr.lo.timeScale = spr.up.timeScale = spr.tor.timeScale = THREE.MathUtils.clamp(this.speed / 3.6, 0.8, 1.3);
    this.moveW = wJog + wSprint;
    if (this.curAtk) {
      const a = this.curAtk, t = a.time / a.getClip().duration; const tw = (!a.isRunning() || t > 0.85) ? 0 : 1;
      this.atkW += (tw - this.atkW) * (1 - Math.exp(-dt * 18));
      if (!a.isRunning() && this.atkW < 0.02) { a.stop(); this.curAtk = null; this.atkW = 0; } else a.setEffectiveWeight(this.atkW);
    }
    this.hitT = Math.max(0, this.hitT - dt); const hw = Math.sin(Math.min(1, this.hitT / 0.45) * Math.PI) * 0.6;
    this.hit.setEffectiveWeight(hw); if (this.hitT <= 0 && this.hit.isRunning()) this.hit.stop();
    const fw = this.fullAct ? this.fullAct.getEffectiveWeight() : 0;
    const upScale = (1 - Math.min(1, this.atkW + hw)) * (1 - fw), torScale = (1 - hw) * (1 - fw);
    for (const [n, a] of Object.entries(this.loco)) { a.lo.setEffectiveWeight(W[n] * (1 - fw)); a.up.setEffectiveWeight(W[n] * upScale); a.tor.setEffectiveWeight(W[n] * torScale); }
    this.mx.update(dt);
    if (!this.fullAct) this.polish(dt);
    else { this.vrm.humanoid.getNormalizedBoneNode('spine')!.quaternion.identity(); this.faceOnly(dt); }
    this.vrm.update(dt);
    // invulnerability flicker
    this.inv = Math.max(0, this.inv - dt);
    this.vrm.scene.visible = this.inv <= 0 || Math.floor(this.inv * 18) % 2 === 0;
  }
  private polish(dt: number) {
    const h = this.vrm.humanoid;
    for (const [b, sgn] of [['leftUpperArm', 1], ['rightUpperArm', -1]] as const) h.getNormalizedBoneNode(b)!.quaternion.premultiply(_q.setFromEuler(_e.set(0, 0, -sgn * 0.22)));
    // stable core: cancel most of the jog clip's forward hunch, only a slight lean into acceleration and turns
    const acc = _v.copy(this.vel).sub(this.prevVel).divideScalar(Math.max(dt, 1e-4));
    const accF = acc.x * Math.sin(this.yaw) + acc.z * Math.cos(this.yaw);
    this.lean += (THREE.MathUtils.clamp(accF * 0.006, -0.05, 0.06) - this.lean) * (1 - Math.exp(-dt * 5));
    this.side += (THREE.MathUtils.clamp(-this.turnRate * 0.12, -0.07, 0.07) - this.side) * (1 - Math.exp(-dt * 5));
    const up = this.moveW;
    // NB: the baked clips never key the spine (constant identity), so the mixer doesn't rewrite it -> set, don't accumulate
    h.getNormalizedBoneNode('spine')!.quaternion.identity().premultiply(_q.setFromEuler(_e.set(this.lean - 0.06 * up, 0, this.side)));
    h.getNormalizedBoneNode('chest')?.quaternion.premultiply(_q.setFromEuler(_e.set(-0.05 * up, 0, 0)));
    h.getNormalizedBoneNode('neck')!.quaternion.premultiply(_q.setFromEuler(_e.set(-0.06 * up, 0, 0)));
    h.getNormalizedBoneNode('head')!.quaternion.premultiply(_q.setFromEuler(_e.set(-0.08 * up, 0, 0)));
    if (this.hasAim) {
      this.vrm.lookAt!.target = this.aimPoint;
      const local = this.root.worldToLocal(_v.copy(this.aimPoint.position));
      const yaw = THREE.MathUtils.clamp(Math.atan2(local.x, local.z), -0.9, 0.9);
      h.getNormalizedBoneNode('neck')!.quaternion.premultiply(_q.setFromEuler(_e.set(0, yaw * 0.3, 0)));
      h.getNormalizedBoneNode('upperChest')?.quaternion.premultiply(_q.setFromEuler(_e.set(0, yaw * 0.12, 0)));
    } else if (this.vrm.lookAt) this.vrm.lookAt.target = undefined;
    this.faceOnly(dt);
  }
  private faceOnly(dt: number) {
    const em = this.vrm.expressionManager;
    this.blinkT -= dt; if (this.blinkT <= 0) { this.blink = 0.14; this.blinkT = 1.8 + Math.random() * 2.6; }
    let bl = 0; if (this.blink > 0) { this.blink -= dt; bl = Math.sin((1 - this.blink / 0.14) * Math.PI); }
    let happy = 0, surp = 0, sad = 0, relaxed = 0;
    for (const [k, f] of Object.entries(this.face)) { f.t -= dt; if (f.t <= 0) delete this.face[k]; else { const v = f.v * Math.min(1, f.t * 4); if (k === 'happy') happy = v; if (k === 'surprised') surp = v; if (k === 'sad') sad = v; if (k === 'relaxed') relaxed = v; } }
    em?.setValue('blink', happy > 0.2 || sad > 0.5 ? 0 : bl); em?.setValue('happy', happy); em?.setValue('surprised', surp); em?.setValue('sad', sad); em?.setValue('relaxed', relaxed);
  }
}
