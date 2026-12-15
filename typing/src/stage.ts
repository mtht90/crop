// 3D の舞台と、タイピングに合わせたキャラの動き。
import * as THREE from 'three';
import { Avatar, Expr, makeChibi } from './avatar';

/** ばねで 0 に戻る値 */
class Spring {
  v = 0;
  vel = 0;
  constructor(private k = 180, private d = 14) {}
  kick(a: number) {
    this.vel += a;
  }
  update(dt: number) {
    this.vel += (-this.k * this.v - this.d * this.vel) * dt;
    this.v += this.vel * dt;
  }
}

/** なめらかに目標へ近づく値 */
const approach = (cur: number, target: number, rate: number, dt: number) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(28, 1, 0.05, 50);
  private avatar: Avatar;
  private clock = new THREE.Clock();
  private t = 0;
  private camTarget = new THREE.Vector3(0, 1.1, 0);
  private camGoal = new THREE.Vector3(0, 1.1, 0);

  // 動きの状態
  private bounce = new Spring(220, 16);
  private tapL = new Spring(320, 20);
  private tapR = new Spring(320, 20);
  private shake = new Spring(120, 6);
  private hand = 0;
  private joy = 0; // 1 → 0 で減る(言葉を打ちきったとき)
  private shock = 0; // ミスしたとき
  private mouth = 0;
  private energy = 0; // 連打の勢い
  private energyGoal = 0;
  private lastKey = -10;
  private blinkAt = 2;
  private blink = 0;
  private celebrate = 0; // 結果画面でのよろこび(0〜1)
  private mood: 'title' | 'play' | 'result' = 'title';
  private particles: { m: THREE.Sprite; v: THREE.Vector3; life: number }[] = [];
  private sparkTex: THREE.Texture;
  private ring: THREE.Mesh;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    const hemi = new THREE.HemisphereLight(0xffffff, 0xd8c8ff, 1.6);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(1.2, 2.5, 2);
    this.scene.add(key);

    // 足もとの丸いステージ
    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(1.1, 64),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }),
    );
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(1.05, 1.12, 64),
      new THREE.MeshBasicMaterial({ color: 0xff8cc6, transparent: true, opacity: 0.6 }),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.002;
    this.scene.add(this.ring);

    this.sparkTex = makeSparkTexture();
    this.avatar = makeChibi();
    this.setAvatar(this.avatar);

    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  setAvatar(a: Avatar) {
    if (this.avatar !== a) {
      this.scene.remove(this.avatar.root);
      this.scene.remove(this.avatar.lookTarget);
      this.avatar.dispose();
    }
    this.avatar = a;
    this.scene.add(a.root);
    this.scene.add(a.lookTarget);
    // 腰から上が入るようにカメラを合わせる
    this.camGoal.set(0, a.eyeY - 0.32, 0);
    this.camTarget.copy(this.camGoal);
    this.resize();
  }

  useDefaultAvatar() {
    this.setAvatar(makeChibi());
  }

  setMood(m: 'title' | 'play' | 'result', happy = 0) {
    this.mood = m;
    this.celebrate = m === 'result' ? happy : 0;
    if (m !== 'play') this.energyGoal = 0;
  }

  /** 正しく打った */
  onKey() {
    this.bounce.kick(1.6 + this.energy * 1.2);
    this.hand ^= 1;
    (this.hand ? this.tapL : this.tapR).kick(9);
    this.mouth = Math.min(1, this.mouth + 0.35);
    this.lastKey = this.t;
    this.energyGoal = Math.min(1, this.energyGoal + 0.08);
  }

  /** 言葉を打ちきった */
  onWord(combo: number) {
    this.joy = 1;
    this.bounce.kick(4);
    const n = 8 + Math.min(combo, 30);
    this.burst(n, combo >= 20 ? 0xffd34d : combo >= 10 ? 0xff7ac0 : 0x8fd3ff);
  }

  /** 間違えた */
  onMiss() {
    this.shock = 1;
    this.shake.kick(18);
    this.energyGoal *= 0.5;
  }

  private burst(n: number, color: number) {
    const head = this.avatar.bones.head;
    const origin = new THREE.Vector3(0, this.avatar.eyeY + 0.1, 0);
    if (head) head.getWorldPosition(origin).add(new THREE.Vector3(0, 0.15, 0));
    for (let i = 0; i < n; i++) {
      const m = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: this.sparkTex, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      m.position.copy(origin);
      const s = 0.05 + Math.random() * 0.06;
      m.scale.set(s, s, s);
      const a = Math.random() * Math.PI * 2;
      const v = new THREE.Vector3(Math.cos(a) * (0.4 + Math.random() * 0.6), 0.8 + Math.random() * 1.2, Math.sin(a) * 0.4 + 0.3);
      this.scene.add(m);
      this.particles.push({ m, v, life: 1 });
    }
  }

  private resize() {
    const c = this.renderer.domElement;
    const w = c.clientWidth || innerWidth;
    const h = c.clientHeight || innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // 縦に狭い画面ほど引いて撮る
    const dist = 2.7 / Math.min(1, this.camera.aspect / 1.2) ** 0.5;
    this.camera.position.set(0, this.camGoal.y + 0.05, dist);
    this.camera.updateProjectionMatrix();
  }

  private frame() {
    const dt = Math.min(this.clock.getDelta(), 1 / 20);
    this.t += dt;
    const t = this.t;
    const a = this.avatar;
    const b = a.bones;
    const f = a.flip;

    // 状態を進める
    this.bounce.update(dt);
    this.tapL.update(dt);
    this.tapR.update(dt);
    this.shake.update(dt);
    this.joy = Math.max(0, this.joy - dt * 1.6);
    this.shock = Math.max(0, this.shock - dt * 2.5);
    this.mouth = Math.max(0, this.mouth - dt * 4);
    const idleFor = t - this.lastKey;
    if (idleFor > 0.8) this.energyGoal = Math.max(0, this.energyGoal - dt * 0.4);
    this.energy = approach(this.energy, this.energyGoal, 3, dt);

    const playing = this.mood === 'play';
    const cel = this.celebrate;
    const joy = easeOut(this.joy);

    // 体の上下(呼吸・リズム・はずみ)
    const breath = Math.sin(t * 2.1);
    const groove = playing ? Math.sin(t * (6 + this.energy * 4)) * this.energy : 0;
    const hop = cel > 0 ? Math.max(0, Math.sin(t * 7)) * 0.05 * cel : 0;
    a.root.position.y = -Math.abs(this.bounce.v) * 0.012 + joy * 0.03 + hop;
    a.root.rotation.y = Math.sin(t * 0.7) * 0.06 + (this.mood === 'title' ? Math.sin(t * 0.35) * 0.12 : 0);

    // 腕: 遊んでいるあいだはキーボードを打つ形、ほかは下ろす。言葉を打ちきるとバンザイ寄りに
    const typeW = playing ? 1 : 0.15;
    const up = Math.max(joy * 0.9, cel * (0.7 + 0.3 * Math.sin(t * 7)));
    const armDown = 1.35;
    const setArm = (side: 1 | -1, tap: number, phase: number) => {
      const ua = side === 1 ? b.leftUpperArm : b.rightUpperArm;
      const la = side === 1 ? b.leftLowerArm : b.rightLowerArm;
      if (!ua || !la) return;
      const sway = Math.sin(t * 2.1 + phase) * 0.03;
      // 下ろした腕(z)→ 持ち上げた腕へ
      const zDown = -armDown * side;
      const zUp = 0.5 * side + Math.sin(t * 9 + phase) * 0.15 * cel * side;
      ua.rotation.set(
        f * (-0.4 * typeW * (1 - up) + tap * 0.1 + sway),
        0,
        f * THREE.MathUtils.lerp(zDown + 0.12 * side * typeW, zUp, up),
      );
      const bend = THREE.MathUtils.lerp(0.25 + 1.15 * typeW, 0.5, up) - tap * 0.12;
      la.rotation.set(0, -bend * side, 0);
    };
    setArm(1, this.tapL.v, 0);
    setArm(-1, this.tapR.v, 1.3);

    // 背骨と頭
    const nod = this.bounce.v * 0.05;
    if (b.spine) b.spine.rotation.set(f * (breath * 0.015 + nod * 0.4 + 0.04 * typeW), 0, f * groove * 0.03);
    if (b.chest) b.chest.rotation.set(f * (breath * 0.02 - joy * 0.1), Math.sin(t * 1.3) * 0.03, f * groove * 0.04);
    const shakeY = this.shake.v * 0.03;
    // 何も打たないまま少したつと、きょろきょろする
    const bored = playing ? 0 : 1;
    const lookAround = Math.sin(t * 0.5) * 0.25 * bored * (Math.sin(t * 0.21) > 0.3 ? 1 : 0);
    if (b.neck) b.neck.rotation.set(f * nod * 0.6, lookAround * 0.4, 0);
    if (b.head)
      b.head.rotation.set(
        f * (nod + 0.08 * typeW * (1 - joy) - joy * 0.12),
        lookAround * 0.6 + shakeY,
        f * (Math.sin(t * 1.1) * 0.05 + groove * 0.06 + joy * 0.1 + cel * Math.sin(t * 3.5) * 0.12),
      );

    // 目線はカメラ(きょろきょろ中は横)
    a.lookTarget.position.set(this.camera.position.x + lookAround * 3, this.camera.position.y, this.camera.position.z);

    // まばたき
    if (t > this.blinkAt) {
      this.blink = 1;
      this.blinkAt = t + 2 + Math.random() * 3.5;
    }
    this.blink = Math.max(0, this.blink - dt * 7);
    const blinkV = this.blink > 0 ? Math.sin(this.blink * Math.PI) : 0;

    // 表情
    const happy = Math.max(joy, cel, playing ? this.energy * 0.35 : 0.2);
    const ex: Record<Expr, number> = {
      happy: happy * (1 - this.shock),
      surprised: this.shock,
      sad: 0,
      relaxed: this.mood === 'title' ? 0.3 : 0,
      aa: Math.max(this.mouth * 0.5, joy * 0.6, cel * 0.5) * (1 - this.shock),
      blink: happy > 0.6 ? 0 : blinkV,
    };
    for (const k of Object.keys(ex) as Expr[]) a.setExpr(k, ex[k]);

    a.update(dt);

    // 床の輪は勢いで色づく
    const rm = this.ring.material as THREE.MeshBasicMaterial;
    rm.opacity = 0.35 + this.energy * 0.5 + joy * 0.3;
    this.ring.scale.setScalar(1 + joy * 0.05 + this.energy * 0.03);

    // きらきら
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt * 1.2;
      p.v.y -= dt * 2.4;
      p.m.position.addScaledVector(p.v, dt);
      (p.m.material as THREE.SpriteMaterial).opacity = Math.max(0, p.life);
      if (p.life <= 0) {
        this.scene.remove(p.m);
        p.m.material.dispose();
        this.particles.splice(i, 1);
      }
    }

    // タイトル・結果ではパネルが左にあるので、キャラを右に寄せて見せる
    const side = this.mood === 'play' || this.camera.aspect < 1.1 ? 0 : -0.42;
    this.camGoal.x = side;
    this.camera.position.x = approach(this.camera.position.x, side, 4, dt);
    this.camTarget.lerp(this.camGoal, 1 - Math.exp(-4 * dt));
    this.camera.lookAt(this.camTarget);
    this.renderer.render(this.scene, this.camera);
  }
}

const easeOut = (x: number) => 1 - (1 - x) ** 3;

function makeSparkTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.25, 'rgba(255,255,255,0.8)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.beginPath();
  // 星形
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 10 : 32;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r);
  }
  g.closePath();
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
