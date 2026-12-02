// キャラクター(VRM)1人分:移動・当たり判定・アニメーション・表情
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, type VRM } from '@pixiv/three-vrm';
import { retargetClip, type SourceAnimations } from './retarget';
import type { Stage } from './stage';
import { assetUrl } from './config';

export type Team = 'police' | 'thief';
export type ThiefState = 'free' | 'caught' | 'jailed';
type AnimName = 'idle' | 'walk' | 'jog' | 'sprint' | 'fall' | 'hit' | 'sit' | 'dance' | 'death' | 'interact';

const CLIPS: Record<AnimName, { name: string; loop: boolean }> = {
  idle: { name: 'Idle_Loop', loop: true },
  walk: { name: 'Walk_Loop', loop: true },
  jog: { name: 'Jog_Fwd_Loop', loop: true },
  sprint: { name: 'Sprint_Loop', loop: true },
  fall: { name: 'Jump_Loop', loop: true },
  hit: { name: 'Hit_Chest', loop: false },
  sit: { name: 'Sitting_Idle_Loop', loop: true },
  dance: { name: 'Dance_Loop', loop: true },
  death: { name: 'Death01', loop: false },
  interact: { name: 'Interact', loop: false },
};

const vrmBuffers = new Map<string, Promise<ArrayBuffer>>();
const loader = new GLTFLoader();
loader.register((p) => new VRMLoaderPlugin(p));

/** 同じVRMファイルを何体分も使うので、ファイルは1回だけ取得して毎回パースする */
export async function loadVRM(file: string): Promise<VRM> {
  let buf = vrmBuffers.get(file);
  if (!buf) {
    buf = fetch(assetUrl(file)).then((r) => {
      if (!r.ok) throw new Error(`${file} が読み込めませんでした`);
      return r.arrayBuffer();
    });
    vrmBuffers.set(file, buf);
  }
  const gltf = await loader.parseAsync(await buf, assetUrl(file));
  const vrm = gltf.userData.vrm as VRM;
  VRMUtils.removeUnnecessaryVertices(gltf.scene);
  VRMUtils.combineSkeletons(gltf.scene);
  VRMUtils.rotateVRM0(vrm);
  vrm.scene.traverse((o) => {
    o.frustumCulled = false;
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  return vrm;
}

const RADIUS = 0.3;
const GRAVITY = -22;
const tmpSeg = new THREE.Line3();
const tmpBox = new THREE.Box3();
const triPoint = new THREE.Vector3();
const capPoint = new THREE.Vector3();
const tmpV = new THREE.Vector3();

export class Actor {
  readonly root = new THREE.Group();
  readonly mixer: THREE.AnimationMixer;
  readonly actions = new Map<AnimName, THREE.AnimationAction>();
  current: AnimName | null = null;
  readonly velocity = new THREE.Vector3();
  onGround = false;
  /** 進みたい方向(XZ平面、長さ0〜1) */
  readonly wish = new THREE.Vector2();
  wantSprint = false;
  speedScale = 1;
  stamina: number;
  facing = 0;
  state: ThiefState = 'free';
  invincibleUntil = 0;
  locked = false; // 演出中などで動けない
  expressionTimer = 0;
  private blinkTimer = 2 + Math.random() * 3;
  private capsuleTop: number;
  lastSafe = new THREE.Vector3();

  constructor(
    readonly vrm: VRM,
    readonly team: Team,
    readonly label: string,
    public isPlayer: boolean,
    src: SourceAnimations,
    cacheKey: string,
    private rules: { walkSpeed: number; runSpeed: number; sprintSpeed: number; staminaMax: number; staminaRegen: number },
  ) {
    this.root.add(vrm.scene);
    this.mixer = new THREE.AnimationMixer(vrm.scene);
    for (const [k, def] of Object.entries(CLIPS) as [AnimName, (typeof CLIPS)[AnimName]][]) {
      const clip = retargetClip(src, def.name, vrm, cacheKey);
      if (!clip) continue;
      const a = this.mixer.clipAction(clip);
      a.setLoop(def.loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
      a.clampWhenFinished = !def.loop;
      this.actions.set(k, a);
    }
    this.stamina = rules.staminaMax;
    const head = vrm.humanoid.getNormalizedBoneNode('head')?.getWorldPosition(new THREE.Vector3()).y ?? 1.4;
    this.capsuleTop = Math.max(1.0, head - RADIUS);
    this.play('idle', 0);
  }

  get position() {
    return this.root.position;
  }
  get height() {
    return this.capsuleTop + RADIUS;
  }

  play(name: AnimName, fade = 0.2) {
    if (this.current === name) return;
    const next = this.actions.get(name);
    if (!next) return;
    const prev = this.current ? this.actions.get(this.current) : null;
    next.reset().play();
    if (prev) next.crossFadeFrom(prev, fade, false);
    this.current = name;
  }

  setExpression(name: 'happy' | 'surprised' | 'angry' | 'sad' | 'relaxed' | null, seconds = 1.5) {
    const em = this.vrm.expressionManager;
    if (!em) return;
    for (const n of ['happy', 'surprised', 'angry', 'sad', 'relaxed']) em.setValue(n, 0);
    if (name) {
      em.setValue(name, 1);
      this.expressionTimer = seconds;
    }
  }

  teleport(p: THREE.Vector3) {
    this.root.position.copy(p);
    this.velocity.set(0, 0, 0);
    this.lastSafe.copy(p);
  }

  update(dt: number, stage: Stage, time: number) {
    // 移動速度
    const r = this.rules;
    const moving = this.wish.lengthSq() > 0.01 && !this.locked;
    let speed = 0;
    let sprinting = false;
    if (moving) {
      const mag = Math.min(1, this.wish.length());
      if (this.wantSprint && this.stamina > 0.05) {
        sprinting = true;
        speed = r.sprintSpeed;
        this.stamina = Math.max(0, this.stamina - dt);
      } else {
        speed = mag > 0.6 ? r.runSpeed : r.walkSpeed;
      }
      speed *= this.speedScale;
      const target = Math.atan2(this.wish.x, this.wish.y);
      let d = target - this.facing;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.facing += d * Math.min(1, dt * 12);
    }
    if (!sprinting) this.stamina = Math.min(r.staminaMax, this.stamina + dt * r.staminaRegen);

    const dir = moving ? tmpV.set(this.wish.x, 0, this.wish.y).normalize() : tmpV.set(0, 0, 0);
    const accel = this.onGround ? 14 : 4;
    this.velocity.x += (dir.x * speed - this.velocity.x) * Math.min(1, dt * accel);
    this.velocity.z += (dir.z * speed - this.velocity.z) * Math.min(1, dt * accel);
    this.velocity.y += GRAVITY * dt;
    this.collide(dt, stage);

    // 落ちたら最後に立っていた場所へ戻す
    if (this.position.y < stage.bounds.min.y - 8) this.teleport(this.lastSafe);
    if (this.onGround) this.lastSafe.copy(this.position);

    this.root.rotation.y = this.facing;

    // アニメーション
    if (this.state === 'free' && !this.locked) {
      const hs = Math.hypot(this.velocity.x, this.velocity.z);
      if (!this.onGround && this.velocity.y < -3) this.play('fall');
      else if (hs > 5.2) this.play('sprint', 0.15);
      else if (hs > 3.0) this.play('jog', 0.2);
      else if (hs > 0.4) this.play('walk', 0.2);
      else this.play('idle', 0.25);
      const a = this.current ? this.actions.get(this.current) : null;
      if (a && (this.current === 'walk' || this.current === 'jog' || this.current === 'sprint')) {
        const base = this.current === 'walk' ? 1.6 : this.current === 'jog' ? 3.6 : 5.6;
        a.timeScale = THREE.MathUtils.clamp(hs / base, 0.6, 1.5);
      }
    }

    // 無敵中は点滅
    this.vrm.scene.visible = time >= this.invincibleUntil || Math.floor(time * 10) % 2 === 0;

    // 表情とまばたき
    const em = this.vrm.expressionManager;
    if (em) {
      if (this.expressionTimer > 0) {
        this.expressionTimer -= dt;
        if (this.expressionTimer <= 0) this.setExpression(null);
      }
      this.blinkTimer -= dt;
      const b = this.blinkTimer < 0 ? Math.max(0, 1 - Math.abs(this.blinkTimer + 0.08) / 0.08) : 0;
      if (this.blinkTimer < -0.16) this.blinkTimer = 2 + Math.random() * 4;
      em.setValue('blink', b);
    }

    this.mixer.update(dt);
    this.vrm.update(dt);
  }

  private collide(dt: number, stage: Stage) {
    const pos = this.root.position;
    pos.addScaledVector(this.velocity, dt);
    tmpSeg.start.set(pos.x, pos.y + RADIUS, pos.z);
    tmpSeg.end.set(pos.x, pos.y + this.capsuleTop, pos.z);
    tmpBox.makeEmpty().expandByPoint(tmpSeg.start).expandByPoint(tmpSeg.end);
    tmpBox.min.addScalar(-RADIUS);
    tmpBox.max.addScalar(RADIUS);

    stage.bvh.shapecast({
      intersectsBounds: (box) => box.intersectsBox(tmpBox),
      intersectsTriangle: (tri) => {
        const distance = tri.closestPointToSegment(tmpSeg, triPoint, capPoint);
        if (distance < RADIUS) {
          const depth = RADIUS - distance;
          const direction = capPoint.sub(triPoint).normalize();
          tmpSeg.start.addScaledVector(direction, depth);
          tmpSeg.end.addScaledVector(direction, depth);
        }
      },
    });

    const newY = tmpSeg.start.y - RADIUS;
    const delta = tmpV.set(tmpSeg.start.x - pos.x, newY - pos.y, tmpSeg.start.z - pos.z);
    this.onGround = delta.y > Math.abs(dt * this.velocity.y * 0.25);
    const offset = Math.max(0, delta.length() - 1e-5);
    delta.normalize().multiplyScalar(offset);
    pos.add(delta);
    if (this.onGround) this.velocity.y = 0;
    else {
      delta.normalize();
      this.velocity.addScaledVector(delta, -delta.dot(this.velocity));
    }
  }
}
