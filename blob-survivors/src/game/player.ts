import * as THREE from 'three';
import type { VRM } from '@pixiv/three-vrm';
import { assets, modelClone } from '../core/assets';
import { ARM } from './arms';
import { Trail } from '../fx/trail';
import { scene } from '../core/render';
import { COMBO, STANCE, CAST, TRAIL_GRIP } from './moves';
import type { Style } from './meta';

/**
 * The VRoid heroine. Clips are baked offline and split into a legs layer and an upper-body layer.
 * Attacks are full-body moves: standing still they drive everything (lunges, crouches, leaps); on the
 * run the legs keep running. Consecutive moves cross-fade, so combos flow from one pose into the next.
 * Procedural polish: slight lean, head + eyes follow the aim, blinking, softer hair/skirt springs.
 */
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
const LEGS = /_C_Hips\.|_(UpperLeg|LowerLeg|Foot|ToeBase)\./;
const layer = (c: THREE.AnimationClip, legs: boolean) => new THREE.AnimationClip(c.name + (legs ? '#lo' : '#up'), c.duration, c.tracks.filter((t) => LEGS.test(t.name) === legs));
interface Move { name: string; lo: THREE.AnimationAction; up: THREE.AnimationAction; dur: number; w: number; full: boolean; sp: number; end: number }
const POLISHED = ['leftUpperArm', 'rightUpperArm', 'spine', 'chest', 'upperChest', 'neck', 'head'] as const;

export class Player {
  vrm: VRM; root = new THREE.Group(); mx: THREE.AnimationMixer;
  idle: Move; run: Move; moves: Record<string, Move> = {}; cur: Move | null = null; atkW = 0; legK = 1;
  hit: THREE.AnimationAction; full: Record<string, THREE.AnimationAction> = {};
  moveW = 0; vel = new THREE.Vector3(); prevVel = new THREE.Vector3(); speed = 0; yaw = 0; lean = 0; side = 0; turnRate = 0;
  hitT = 0; blinkT = 2; blink = 0; face: Record<string, { v: number; t: number }> = {};
  aimPoint = new THREE.Object3D(); hasAim = false; fullAct: THREE.AnimationAction | null = null; fullOut: THREE.AnimationAction | null = null; fullW = 0; inv = 0;
  maxSpeed = 3.2; yawVel = 0; faceYaw: number | null = null;
  trailColor = new THREE.Color(0x8fc8ff);
  /** seconds the feet stay planted for the current move; `ghost`: untouchable (rolls, dashes) */
  plant = 0; ghost = 0; dashT = 0; dashV = new THREE.Vector3(); blades: { tip: THREE.Object3D; inner: THREE.Object3D; trail: Trail }[] = []; private clean = new Map<string, THREE.Quaternion>();

  private held: THREE.Object3D | null = null; /** weapon in hand */ arm = '';
  constructor(vrm: VRM, clips: THREE.AnimationClip[], public style: Style = 'sword', private scale = 1, color = '#8fc8ff') {
    const hsl = { h: 0, s: 0, l: 0 }; new THREE.Color(color).getHSL(hsl); this.trailColor.setHSL(hsl.h, 1, 0.55);
    this.vrm = vrm; vrm.scene.scale.setScalar(scale); this.root.add(vrm.scene); scene.add(this.root); scene.add(this.aimPoint);
    this.mx = new THREE.AnimationMixer(vrm.scene);
    const clip = (n: string) => { const c = clips.find((x) => x.name === n); if (!c) throw new Error('clip ' + n); return c; };
    const A = (n: string, loop = true) => { const a = this.mx.clipAction(clip(n)); if (!loop) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } return a; };
    const M = this.mk = (n: string, loop = false): Move => {
      const c = clip(n); const lo = this.mx.clipAction(layer(c, true)), up = this.mx.clipAction(layer(c, false));
      if (!loop) for (const a of [lo, up]) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
      return { name: n, lo, up, dur: c.duration, w: 0, full: false, sp: 1, end: c.duration };
    };
    this.idle = this.stand(style); this.run = M('run', true);
    for (const a of [this.run.lo, this.run.up]) { a.play(); a.setEffectiveWeight(0); }
    const names = new Set([...COMBO[style].map((s) => s.clip), ...Object.values(CAST).map((c) => c.clip), 'claw2', 'claw3', 'Roll:all']);
    for (const n of names) this.moves[n] = M(n);
    this.hit = A('Hit_Knockback:upper', false);
    this.full = { death: A('Death01:all', false), dance: A('Dance_Loop:all'), idle: A('Idle_Loop:all'), chest: A('Chest_Open:all', false), yes: A('Yes:upper', false), cast: A('float', false), roll: A('Roll:all', false) };
    // firmer hair/skirt: more damping and stiffness so they settle instead of flopping
    for (const j of (vrm.springBoneManager as any)?.joints ?? []) { j.settings.dragForce = Math.min(0.85, j.settings.dragForce * 2 + 0.2); j.settings.stiffness *= 2.2; j.settings.gravityPower *= 0.6; }
    this.hold();
  }
  private mk!: (n: string, loop?: boolean) => Move; private stands = new Map<string, Move>();
  /** The standing pose of a way of fighting (made once). */
  private stand(s: Style) {
    const n = STANCE[s]; let m = this.stands.get(n); if (!m) { m = this.mk(n, true); this.stands.set(n, m); }
    for (const a of [m.lo, m.up]) { a.play(); a.setEffectiveWeight(0); } return m;
  }
  /** Fight the way another kind of weapon asks for: its pose and its motions. */
  setStyle(s: Style) {
    if (s === this.style) return; this.style = s;
    for (const { clip } of COMBO[s]) this.moves[clip] ??= this.mk(clip);
    const old = this.idle; this.idle = this.stand(s); if (old !== this.idle) { this.idle.w = old.w; old.lo.stop(); old.up.stop(); }
    if (this.cur) { this.cur.lo.stop(); this.cur.up.stop(); this.cur.w = 0; this.cur = null; this.plant = 0; }
  }
  /** Take another weapon in hand. `model`: from loadArm (grip at the origin, tip along +Y, one unit tall). */
  wield(id: string, model: THREE.Object3D) {
    if (this.arm === id) return; this.arm = id; this.setStyle(ARM[id].style);
    const len = (this.style === 'heavy' ? 1.1 : 0.985) * ARM[id].len / this.scale, w = new THREE.Group(); w.add(model.clone()); w.scale.setScalar(len);
    this.fist(w, new THREE.Box3().setFromObject(model).max.y * len * 0.95);
  }
  /** The plain sword, for when a weapon's file did not arrive. */
  private hold() {
    if (!assets.models.kk_sword_1handed) return; const len = 0.88 / this.scale;
    const w = modelClone('kk_sword_1handed', 1, 'raw'), sz = new THREE.Box3().setFromObject(w).getSize(new THREE.Vector3()); w.scale.multiplyScalar(len / Math.max(sz.x, sz.y, sz.z, 1e-4)); this.fist(w, len * 0.78);
  }
  /** Put a weapon in the right fist. Model +Y is the blade; it leaves the fist on the thumb side, leaning out along the fingers. `tip`: height of the end that leaves the trail. */
  private fist(w: THREE.Object3D, tip: number) {
    this.held?.removeFromParent(); this.held = null; for (const b of this.blades) b.trail.dispose(); this.blades = [];
    const hand = this.vrm.humanoid.getRawBoneNode('rightHand'); if (!hand) return; const g = new THREE.Group(); g.add(w);
    const y = new THREE.Vector3(-0.35, 0, -1).normalize(), x = new THREE.Vector3(0, 1, 0); g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)));
    // into the palm: most of the way to the root of the middle finger, whichever way this model's hand points
    const root = this.vrm.humanoid.getRawBoneNode('rightMiddleProximal')?.position, x0 = root ? root.x : 0.07;
    const holder = this.held = new THREE.Group(); holder.add(g); holder.position.set(x0 * 1.05, -Math.abs(x0) * 0.3, -0.005); hand.add(holder);
    const mk = (h: number) => { const o = new THREE.Object3D(); o.position.set(0, h, 0); g.add(o); return o; };
    this.blades.push({ tip: mk(tip), inner: mk(tip * 0.35), trail: new Trail(this.trailColor) });
  }
  get pos() { return this.root.position; }
  /** Remove from the scene (when switching characters). */
  dispose() { this.mx.stopAllAction(); this.mx.uncacheRoot(this.mx.getRoot() as THREE.Object3D); this.held?.removeFromParent(); this.held = null; for (const b of this.blades) b.trail.dispose(); this.blades = []; scene.remove(this.root); scene.remove(this.aimPoint); }
  reset() {
    this.root.position.set(0, 0, 0); this.vel.set(0, 0, 0); this.yawVel = 0; this.faceYaw = null; this.yaw = 0; this.root.rotation.y = 0; this.face = {}; this.inv = 0; this.hitT = 0;
    for (const b of this.blades) b.trail.clear();
    this.plant = this.ghost = this.dashT = 0; this.root.visible = true; this.cur = null; this.atkW = 0;
    for (const m of Object.values(this.moves)) { m.w = 0; m.lo.stop(); m.up.stop(); }
    this.fullOut?.stop(); this.fullOut = null; this.fullAct?.stop(); this.fullAct = null; this.fullW = 0;
    this.animate(0.016, 0); this.vrm.update(0.016);
  }
  /** Play a full-body move. `plant`: how long the feet stay put (real seconds). `full`: legs always follow, even on the run. */
  play(name: string, sp = 1, plant = 0, full = false) {
    const m = this.moves[name]; if (!m || this.fullAct) return;
    for (const a of [m.lo, m.up]) { a.reset(); a.timeScale = sp; a.play(); }
    m.sp = sp; m.full = full; m.end = m.dur * 0.8; this.cur = m; this.plant = plant;
    if (Math.random() < 0.35) this.setFace('happy', 0.35, 0.5);
  }
  /** Rush in a direction (skill dash, dodge roll). */
  dash(dx: number, dz: number, dist: number, time: number) { const L = Math.hypot(dx, dz) || 1; this.dashV.set(dx / L * dist / time, 0, dz / L * dist / time); this.dashT = time; this.ghost = Math.max(this.ghost, time + 0.12); }
  hurt() { this.hit.reset(); this.hit.play(); this.hitT = 0.45; this.setFace('surprised', 0.9, 0.6); }
  setFace(name: string, v: number, dur: number) { this.face[name] = { v, t: dur }; }
  playFull(name: string, _fade = 0.25) {
    const a = this.full[name]; if (!a || this.fullAct === a) return;
    this.fullOut?.stop(); this.fullOut = null; if (this.fullAct) { this.fullAct.stop(); }
    a.reset(); a.play(); this.fullAct = a; this.cur = null;
  }
  stopFull() { if (this.fullAct) { this.fullOut?.stop(); this.fullOut = this.fullAct; this.fullAct = null; } }

  /** wish: desired move dir (x,z) magnitude 0..1 */
  update(dt: number, wish: THREE.Vector3, moveScale = 1) {
    this.plant = Math.max(0, this.plant - dt); this.ghost = Math.max(0, this.ghost - dt);
    this.prevVel.copy(this.vel);
    if (this.dashT > 0) {
      this.dashT -= dt; this.vel.copy(this.dashV);
      if (this.dashT <= 0) this.vel.setLength(Math.min(this.vel.length(), this.maxSpeed * 0.9));
    } else {
      const target = _v.copy(wish).multiplyScalar(this.maxSpeed * moveScale * (this.plant > 0 ? 0.12 : 1));
      // acceleration-limited velocity: quick to start, a short glide to stop, no instant reversals
      const dv = _v2.copy(target).sub(this.vel); const maxDv = (target.lengthSq() > this.vel.lengthSq() ? 16 : 13) * dt;
      dv.multiplyScalar(1 - Math.exp(-dt * 9)); if (dv.length() > maxDv) dv.setLength(maxDv);
      this.vel.add(dv);
    }
    this.root.position.addScaledVector(this.vel, dt);
    this.speed = this.vel.length();
    // heading: a critically damped spring toward the run direction; attacks always face the target
    const swinging = this.cur && this.plant > 0 && this.dashT <= 0;
    const run = swinging ? 0 : THREE.MathUtils.smoothstep(this.speed, 0.5, 1.5);
    let want = this.yaw;
    if (this.speed > 0.15) want = Math.atan2(this.vel.x, this.vel.z);
    if (this.faceYaw != null && run < 1) { let a = this.faceYaw - want; a = Math.atan2(Math.sin(a), Math.cos(a)); want += a * (1 - run); }
    let d = want - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    const w = swinging || this.dashT > 0 ? 22 : 13; const h = Math.min(dt, 0.033);
    this.yawVel = (this.yawVel + w * w * d * h) / (1 + 2 * w * h + w * w * h * h);
    this.yaw += this.yawVel * h; this.yaw = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw));
    this.turnRate += (THREE.MathUtils.clamp(this.yawVel * 0.12, -1, 1) - this.turnRate) * (1 - Math.exp(-dt * 8));
    this.root.rotation.y = this.yaw;
    this.animate(dt, this.speed);
    if (!this.fullAct) this.polish(dt); else this.faceOnly(dt);
    this.vrm.update(dt);
    // blade trails follow the tips while a move is swinging
    const sw = !!this.cur && this.cur.w > 0.5 && this.root.parent != null && !this.fullAct;
    if (sw || this.blades.some((b) => b.trail.s.length)) { this.root.updateMatrixWorld(true); for (const b of this.blades) b.trail.update(dt, sw, b.tip.getWorldPosition(_v), b.inner.getWorldPosition(_v2)); }
    // invulnerability flicker
    this.inv = Math.max(0, this.inv - dt);
    this.vrm.scene.visible = this.inv <= 0 || Math.floor(this.inv * 18) % 2 === 0;
  }
  /** Layer weights: full-screen acts > moves > hit reaction > run/idle. All weights are eased, nothing snaps. */
  private animate(dt: number, speed: number) {
    const ease = (v: number, to: number, rate: number) => v + (to - v) * (1 - Math.exp(-dt * rate));
    const running = this.dashT > 0 ? 0 : THREE.MathUtils.smoothstep(speed, 0.25, 1.7);
    this.moveW = ease(this.moveW, running, 14);
    // moves: the current one fades in while the others fade out at the same rate, so the sum stays <= 1
    if (this.cur && this.cur.up.time >= this.cur.end) this.cur = null;
    const rate = this.cur ? 24 : 9; let sum = 0;
    for (const m of Object.values(this.moves)) {
      if (m === this.cur || m.w > 0) { m.w = ease(m.w, m === this.cur ? 1 : 0, rate); if (m !== this.cur && m.w < 0.01) { m.w = 0; m.lo.stop(); m.up.stop(); } sum += m.w; }
    }
    this.atkW = Math.min(1, sum);
    this.legK = ease(this.legK, this.cur?.full || this.plant > 0 || this.dashT > 0 ? 1 : 1 - THREE.MathUtils.smoothstep(speed, 0.6, 1.6), 14);
    this.hitT = Math.max(0, this.hitT - dt); const hw = Math.sin(Math.min(1, this.hitT / 0.45) * Math.PI) * 0.5 * (1 - this.atkW);
    if (this.hitT <= 0 && this.hit.isRunning()) this.hit.stop();
    this.fullW = ease(this.fullW, this.fullAct ? 1 : 0, this.fullAct ? 16 : 9);
    if (this.fullOut && this.fullW < 0.02) { this.fullOut.stop(); this.fullOut = null; this.fullW = 0; }
    (this.fullAct ?? this.fullOut)?.setEffectiveWeight(this.fullW);
    const F = 1 - this.fullW, up = (1 - this.atkW) * (1 - hw) * F, lo = (1 - this.atkW * this.legK) * F;
    this.hit.setEffectiveWeight(hw * F);
    for (const m of Object.values(this.moves)) if (m.w > 0) { m.up.setEffectiveWeight(m.w * F); m.lo.setEffectiveWeight(m.w * this.legK * F); }
    this.run.lo.timeScale = this.run.up.timeScale = THREE.MathUtils.clamp(speed / 3.7, 0.62, 1.3);
    for (const [m, k] of [[this.idle, 1 - this.moveW], [this.run, this.moveW]] as const) { m.lo.setEffectiveWeight(k * lo); m.up.setEffectiveWeight(k * up); }
    if (this.held) this.held.rotation.y = TRAIL_GRIP * this.moveW * up;
    // the mixer skips bones whose result did not change, so undo last frame's polish before it runs
    const h = this.vrm.humanoid;
    for (const b of POLISHED) { const n = h.getNormalizedBoneNode(b), c = this.clean.get(b); if (n && c) n.quaternion.copy(c); }
    this.mx.update(dt);
    for (const b of POLISHED) { const n = h.getNormalizedBoneNode(b); if (n) { let c = this.clean.get(b); if (!c) this.clean.set(b, c = new THREE.Quaternion()); c.copy(n.quaternion); } }
  }
  private polish(dt: number) {
    const h = this.vrm.humanoid; const free = 1 - this.atkW; const up = this.moveW * free;
    for (const [b, sgn] of [['leftUpperArm', 1], ['rightUpperArm', -1]] as const) h.getNormalizedBoneNode(b)!.quaternion.premultiply(_q.setFromEuler(_e.set(0, 0, -sgn * 0.1 * free)));
    // a slight lean into acceleration and turns, chest and head held up while running
    const acc = _v.copy(this.vel).sub(this.prevVel).divideScalar(Math.max(dt, 1e-4));
    const accF = acc.x * Math.sin(this.yaw) + acc.z * Math.cos(this.yaw);
    this.lean += (THREE.MathUtils.clamp(accF * 0.006, -0.05, 0.06) - this.lean) * (1 - Math.exp(-dt * 5));
    this.side += (THREE.MathUtils.clamp(-this.turnRate * 0.16, -0.1, 0.1) - this.side) * (1 - Math.exp(-dt * 5));
    h.getNormalizedBoneNode('spine')!.quaternion.premultiply(_q.setFromEuler(_e.set((this.lean - 0.05 * up) * free, 0, this.side * free)));
    h.getNormalizedBoneNode('chest')?.quaternion.premultiply(_q.setFromEuler(_e.set(-0.05 * up, 0, 0)));
    h.getNormalizedBoneNode('head')!.quaternion.premultiply(_q.setFromEuler(_e.set(-0.1 * up, 0, 0)));
    if (this.hasAim) {
      this.vrm.lookAt!.target = this.aimPoint;
      const local = this.root.worldToLocal(_v.copy(this.aimPoint.position));
      const yaw = THREE.MathUtils.clamp(Math.atan2(local.x, local.z), -0.9, 0.9) * free;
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
