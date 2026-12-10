// 盤の上を歩くキャラクター(VRM)。歩く・跳ぶ・喜ぶ・がっかりする
import { res as resUrl } from './res';
import * as THREE from 'three';
import { Animator, loadVrmRig, mannequinRig, type Rig } from './rig';
import type { CharInfo } from './defs';

const tmp = new THREE.Vector3();

export async function loadRig(c: CharInfo, onProgress?: (k: number) => void): Promise<Rig> {
  try {
    const res = await fetch(resUrl(`vrm/${c.file}`));
    if (!res.ok) throw new Error(String(res.status));
    const len = Number(res.headers.get('content-length') ?? 0);
    let buf: ArrayBuffer;
    if (res.body && len && onProgress) {
      const rd = res.body.getReader();
      const parts: Uint8Array[] = [];
      let got = 0;
      for (;;) {
        const { done, value } = await rd.read();
        if (done) break;
        parts.push(value);
        got += value.length;
        onProgress(Math.min(1, got / len));
      }
      const all = new Uint8Array(got);
      let o = 0;
      for (const p of parts) { all.set(p, o); o += p.length; }
      buf = all.buffer;
    } else buf = await res.arrayBuffer();
    onProgress?.(1);
    return await loadVrmRig(buf, c.name);
  } catch (e) {
    console.warn('VRM', c.file, e);
    onProgress?.(1);
    return mannequinRig(new THREE.Color(c.color).getHex(), c.name);
  }
}

type Mood = 'idle' | 'happy' | 'sad' | 'think';
export class Piece {
  anim: Animator;
  pos = new THREE.Vector3();
  yaw = 0;
  private yawTarget = 0;
  private walk: { from: THREE.Vector3; to: THREE.Vector3; t: number; dur: number; done: () => void; hop: boolean } | null = null;
  private jumpT = -1;
  private jumpDone: (() => void) | null = null;
  private jumpAt: (() => void) | null = null;
  private moodT = 0;
  private mood: Mood = 'idle';
  private exprCur: Record<string, number> = { happy: 0, sad: 0, relaxed: 0, surprised: 0 };
  private exprTarget: Record<string, number> = { happy: 0, sad: 0, relaxed: 0, surprised: 0 };
  ring: THREE.Mesh;
  private blinkT = 2;

  constructor(public rig: Rig, public color: string, scene: THREE.Scene) {
    this.anim = new Animator(rig);
    scene.add(rig.root);
    rig.root.scale.setScalar(0.8); // 盤に合わせて少し小さめ
    // 足もとの色の輪(だれの番か分かる)
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.56, 40), new THREE.MeshBasicMaterial({
      color: new THREE.Color(color), transparent: true, opacity: 0.85, depthWrite: false,
    }));
    ring.rotation.x = -Math.PI / 2;
    ring.renderOrder = 2;
    scene.add(ring);
    this.ring = ring;
    if (rig.vrm?.lookAt) rig.vrm.lookAt.autoUpdate = true;
  }

  place(p: THREE.Vector3, yaw?: number) {
    this.pos.copy(p);
    if (yaw !== undefined) { this.yaw = yaw; this.yawTarget = yaw; }
  }
  face(yaw: number) { this.yawTarget = yaw; }
  faceTo(p: THREE.Vector3) {
    if (Math.hypot(p.x - this.pos.x, p.z - this.pos.z) > 0.01) this.yawTarget = Math.atan2(p.x - this.pos.x, p.z - this.pos.z);
  }

  // 次のマスへ走る
  runTo(p: THREE.Vector3, speed = 6.2): Promise<void> {
    return new Promise((done) => {
      const d = Math.hypot(p.x - this.pos.x, p.z - this.pos.z);
      this.faceTo(p);
      this.walk = { from: this.pos.clone(), to: p.clone(), t: 0, dur: Math.max(0.12, d / speed), done, hop: false };
      this.anim.loco(2.1, 1.55);
    });
  }
  // ぴょんと跳んで移動(ワープの着地・いれかえ)
  hopTo(p: THREE.Vector3, dur = 0.55): Promise<void> {
    return new Promise((done) => {
      this.faceTo(p);
      this.walk = { from: this.pos.clone(), to: p.clone(), t: 0, dur, done, hop: true };
      this.anim.play('jumpLoop', { fade: 0.1 });
    });
  }
  stop() {
    this.anim.play('idle', { fade: 0.25 });
  }

  // その場でジャンプ(頭の上のサイコロをたたく)。at = 一番高い所で呼ぶ
  jump(at?: () => void): Promise<void> {
    return new Promise((done) => {
      this.jumpT = 0;
      this.jumpDone = done;
      this.jumpAt = at ?? null;
      this.anim.play('jumpStart', { fade: 0.08, speed: 1.6 });
      this.anim.setPose('cheer', 'arms', 18, 1);
    });
  }

  setMood(m: Mood, sec = 2.2) {
    this.mood = m;
    this.moodT = sec;
    for (const k in this.exprTarget) this.exprTarget[k] = 0;
    if (m === 'happy') {
      this.exprTarget.happy = 0.85;
      this.anim.play(Math.random() < 0.5 ? 'dance' : 'yes', { fade: 0.25 });
    } else if (m === 'sad') {
      this.exprTarget.sad = 0.8;
      this.anim.play(Math.random() < 0.5 ? 'no' : 'hitChest', { fade: 0.2 });
    } else if (m === 'think') {
      this.exprTarget.relaxed = 0.4;
      this.anim.play('foldArms', { fade: 0.3 });
    } else this.anim.play('idle', { fade: 0.3 });
  }
  surprised() {
    this.exprTarget.surprised = 0.8;
    this.moodT = Math.max(this.moodT, 1.2);
    this.anim.play('knockback', { fade: 0.1 });
  }

  get busy() { return !!this.walk || this.jumpT >= 0; }

  update(dt: number) {
    const w = this.walk;
    let lift = 0;
    if (w) {
      w.t += dt;
      const k = Math.min(1, w.t / w.dur);
      const e = w.hop ? k : k;
      this.pos.lerpVectors(w.from, w.to, e);
      if (w.hop) lift = Math.sin(k * Math.PI) * 1.4;
      else lift = Math.abs(Math.sin(k * Math.PI)) * 0.08;
      if (k >= 1) {
        this.walk = null;
        if (w.hop) this.anim.play('jumpLand', { fade: 0.05, speed: 1.4 });
        w.done();
      }
    }
    if (this.jumpT >= 0) {
      const T = 0.62;
      const prevT = this.jumpT;
      this.jumpT += dt;
      const k = Math.min(1, this.jumpT / T);
      lift = Math.sin(k * Math.PI) * 1.0;
      if (prevT < T * 0.5 && this.jumpT >= T * 0.5) {
        this.jumpAt?.();
        this.jumpAt = null;
      }
      if (this.jumpT > T * 0.3 && this.anim.clipName === 'jumpStart') this.anim.play('jumpLoop', { fade: 0.08 });
      if (k >= 1) {
        this.jumpT = -1;
        this.anim.setPose(null);
        this.anim.play('jumpLand', { fade: 0.05, speed: 1.3 });
        const d = this.jumpDone;
        this.jumpDone = null;
        setTimeout(() => { if (!this.busy && this.anim.clipName === 'jumpLand') this.anim.play('idle', { fade: 0.3 }); }, 380);
        d?.();
      }
    }
    if (this.moodT > 0) {
      this.moodT -= dt;
      if (this.moodT <= 0) {
        for (const k in this.exprTarget) this.exprTarget[k] = 0;
        if (this.mood !== 'idle' && !this.busy) this.anim.play('idle', { fade: 0.35 });
        this.mood = 'idle';
      }
    }
    // 向き
    let dy = this.yawTarget - this.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.yaw += dy * Math.min(1, dt * 12);
    const root = this.rig.root;
    root.position.set(this.pos.x, this.pos.y + lift, this.pos.z);
    root.rotation.y = this.yaw;
    this.ring.position.set(this.pos.x, this.pos.y + 0.24, this.pos.z);
    // 表情(なめらかに)とまばたき
    const em = this.rig.vrm?.expressionManager;
    if (em) {
      for (const k in this.exprCur) {
        this.exprCur[k] += (this.exprTarget[k] - this.exprCur[k]) * Math.min(1, dt * 8);
        em.setValue(k, this.exprCur[k]);
      }
      this.blinkT -= dt;
      const bl = this.blinkT < 0.12 && this.exprCur.happy < 0.5 ? Math.sin((this.blinkT / 0.12) * Math.PI) : 0;
      em.setValue('blink', Math.max(0, bl));
      if (this.blinkT < 0) this.blinkT = 2 + Math.random() * 3;
    }
    this.anim.update(dt);
    this.rig.vrm?.update(dt);
  }

  headPos(out = tmp) {
    return out.set(this.pos.x, this.pos.y + 1.45, this.pos.z);
  }
}
