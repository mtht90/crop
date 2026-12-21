import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, type VRM, type VRMHumanBoneName } from '@pixiv/three-vrm';
import { loadGltf, track } from './stage';

// 卓に座るCPUキャラ(VRM)。座り姿勢・手札を持つ腕・表情・まばたき・視線

export const NAMES: Record<string, string> = {
  free5: 'クロハ',
  kitsune: 'コン',
  ki: 'キイ',
  'neon-neko': 'ネオン',
};

export type Expr = 'happy' | 'sad' | 'surprised' | 'angry' | 'relaxed';
const EXPRS: Expr[] = ['happy', 'sad', 'surprised', 'angry', 'relaxed'];

const vrmLoader = new GLTFLoader();
vrmLoader.register((p) => new VRMLoaderPlugin(p));

const HEIGHT = 1.62;
/** 手札を持つ腕の角度(上腕・前腕・手首) */
const ARM = { up: [0.12, -0.7, 0.55], fore: [-0.3, 0.65, 0.7], hz: 0.25, hx: 0.3 };
const SEAT_Y = 0.58; // 腰(股関節)の高さ

export class Cpu {
  readonly root = new THREE.Group();
  vrm: VRM | null = null;
  /** 視線の先 */
  readonly lookTarget = new THREE.Object3D();
  /** 視線を向けたい先(なめらかに追う) */
  readonly lookGoal = new THREE.Vector3(0, 1.1, 1.3);
  private readonly weights = new Map<Expr, { now: number; goal: number; until: number }>();
  private blinkT = 2 + Math.random() * 3;
  private blinkPhase = -1;
  private t = Math.random() * 10;
  private bones: Partial<Record<VRMHumanBoneName, THREE.Object3D>> = {};
  private base = new Map<THREE.Object3D, THREE.Quaternion>();
  /** 腕を伸ばす先(手札を差し出す相手)。null なら胸の前で持つ */
  private reachGoal: THREE.Vector3 | null = null;
  private reachLast = new THREE.Vector3();
  private reach = 0;
  private v0 = false;
  /** 手札の傾き(人ごとの癖) */
  private readonly tilt = (Math.random() - 0.5) * 0.25;
  private handL = new THREE.Object3D();
  private handR = new THREE.Object3D();
  private headObj = new THREE.Object3D();

  constructor(readonly key: string, readonly name: string) {
    for (const e of EXPRS) this.weights.set(e, { now: 0, goal: 0, until: 0 });
  }

  /** 席に着かせる。pos は椅子の位置、yaw は向き */
  async load(seat: { pos: THREE.Vector3; yaw: number }) {
    this.root.position.copy(seat.pos);
    this.root.rotation.y = seat.yaw;
    try {
      const gltf = await track(this.name, loadGltf(`gen/vrm/${this.key}.json`, vrmLoader));
      const vrm = gltf.userData.vrm as VRM;
      VRMUtils.removeUnnecessaryVertices(vrm.scene);
      VRMUtils.combineSkeletons(vrm.scene);
      VRMUtils.rotateVRM0(vrm);
      vrm.scene.traverse((o) => {
        o.frustumCulled = false;
        if ((o as THREE.Mesh).isMesh) o.castShadow = true;
      });
      this.vrm = vrm;
      this.root.add(vrm.scene);
      vrm.scene.updateMatrixWorld(true);
      const head = vrm.humanoid.getNormalizedBoneNode('head');
      const hy = head ? head.getWorldPosition(new THREE.Vector3()).y - this.root.position.y + 0.1 : 1.6;
      vrm.scene.scale.setScalar(THREE.MathUtils.clamp(HEIGHT / hy, 0.6, 1.6));
      for (const b of ['hips', 'spine', 'chest', 'upperChest', 'neck', 'head', 'leftUpperLeg', 'rightUpperLeg', 'leftLowerLeg', 'rightLowerLeg', 'leftFoot', 'rightFoot', 'leftUpperArm', 'rightUpperArm', 'leftLowerArm', 'rightLowerArm', 'leftHand', 'rightHand', 'leftShoulder', 'rightShoulder'] as VRMHumanBoneName[]) {
        const n = vrm.humanoid.getNormalizedBoneNode(b);
        if (n) this.bones[b] = n;
      }
      this.pose();
      if (vrm.lookAt) vrm.lookAt.target = this.lookTarget;
      // 手札は手首ではなく指のあたりで持つ(指は左手が +X、右手が -X 方向。VRM0 は逆)
      const fx = this.v0 ? -0.075 : 0.075;
      this.handL.position.set(fx, 0, 0);
      this.handR.position.set(-fx, 0, 0);
      this.bones.leftHand?.add(this.handL);
      this.bones.rightHand?.add(this.handR);
      this.bones.head?.add(this.headObj);
    } catch (e) {
      console.warn('VRMを読めなかったので仮の人形にします', e);
      this.mannequin();
    }
    this.headObj.position.set(0, 0.06, 0);
  }

  /** 席を移る(卓を替えたとき) */
  setSeat(seat: { pos: THREE.Vector3; yaw: number }) {
    this.root.position.copy(seat.pos);
    this.root.rotation.y = seat.yaw;
    this.root.updateMatrixWorld(true);
  }

  /** VRM0 の正規化ボーンは向きが逆(-Z 正面)なので、X・Z 軸まわりの回転を反転する */
  private fix(quat: THREE.Quaternion) {
    if (this.v0) quat.set(-quat.x, quat.y, -quat.z, quat.w);
    return quat;
  }

  /** 上腕・前腕の向き(体から見た方向。左腕は +X 側、正面は +Z)から、腕のボーンの回転を作る */
  private armQuats(upL: THREE.Vector3, foreL: THREE.Vector3, upR: THREE.Vector3, foreR: THREE.Vector3) {
    const q = (axis: THREE.Vector3, a: number) => new THREE.Quaternion().setFromAxisAngle(axis, a);
    const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
    const out: [VRMHumanBoneName, THREE.Quaternion][] = [];
    for (const [side, up, fore] of [['left', upL, foreL], ['right', upR, foreR]] as const) {
      const m = side === 'right';
      const rest = new THREE.Vector3(m ? -1 : 1, 0, 0);
      const upQ = new THREE.Quaternion().setFromUnitVectors(rest, up.clone().normalize());
      const foreLocal = fore.clone().normalize().applyQuaternion(upQ.clone().invert());
      const foreQ = new THREE.Quaternion().setFromUnitVectors(rest, foreLocal);
      out.push([`${side}UpperArm`, this.fix(upQ)], [`${side}LowerArm`, this.fix(foreQ)]);
      out.push([`${side}Hand`, this.fix(q(Z, m ? ARM.hz : -ARM.hz).multiply(q(X, ARM.hx)))]);
    }
    return out;
  }

  /** 座り姿勢と、胸の前で手札を持つ腕 */
  pose(arm = ARM) {
    const q = (axis: THREE.Vector3, a: number) => new THREE.Quaternion().setFromAxisAngle(axis, a);
    const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
    this.v0 = this.vrm?.meta?.metaVersion === '0';
    const set = (b: VRMHumanBoneName, quat: THREE.Quaternion) => {
      const n = this.bones[b];
      if (n) {
        n.quaternion.copy(quat);
        this.base.set(n, quat.clone());
      }
    };
    set('leftUpperLeg', this.fix(q(X, -1.45).multiply(q(Z, 0.06))));
    set('rightUpperLeg', this.fix(q(X, -1.45).multiply(q(Z, -0.06))));
    set('leftLowerLeg', this.fix(q(X, 1.5)));
    set('rightLowerLeg', this.fix(q(X, 1.5)));
    set('spine', this.fix(q(X, 0.08)));
    set('chest', this.fix(q(X, 0.06)));
    const v = (a: number[], mirror = false) => new THREE.Vector3(mirror ? -a[0] : a[0], a[1], a[2]);
    for (const [b, quat] of this.armQuats(v(arm.up), v(arm.fore), v(arm.up, true), v(arm.fore, true))) set(b, quat);
    // 腰を椅子の高さへ
    const vrm = this.vrm!;
    vrm.scene.updateMatrixWorld(true);
    const hips = this.bones.hips!;
    const hp = hips.getWorldPosition(new THREE.Vector3());
    vrm.scene.position.y += SEAT_Y - hp.y;
    vrm.scene.position.z = 0.06;
  }

  /** VRMが無いときの人形 */
  private mannequin() {
    const mat = new THREE.MeshStandardMaterial({ color: 0x6b2f3a, roughness: 0.6 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xf1c7a5, roughness: 0.7 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.42, 6, 12), mat);
    body.position.set(0, SEAT_Y + 0.35, 0);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 20, 16), skin);
    head.position.set(0, SEAT_Y + 0.82, 0.02);
    head.add(this.headObj);
    this.headObj.position.set(0, 0, 0);
    body.castShadow = head.castShadow = true;
    this.root.add(body, head);
    this.handL.position.set(0.1, SEAT_Y + 0.42, 0.32);
    this.handR.position.set(-0.1, SEAT_Y + 0.42, 0.32);
    this.root.add(this.handL, this.handR);
  }

  /** 目の位置(世界座標) */
  eye(out = new THREE.Vector3()) {
    this.root.updateMatrixWorld(true);
    return this.headObj.getWorldPosition(out);
  }

  /** 手札を差し出す(相手の顔の位置)。null で胸の前に戻す */
  reachTo(p: THREE.Vector3 | null) {
    this.reachGoal = p ? p.clone() : null;
    if (p) this.reachLast.copy(p);
  }

  /** 手札を持つ位置(両手の間)と向き。カードの表は本人の顔へ向ける */
  handFrame(frame: THREE.Object3D) {
    this.root.updateMatrixWorld(true);
    const a = this.handL.getWorldPosition(new THREE.Vector3());
    const b = this.handR.getWorldPosition(new THREE.Vector3());
    const mid = a.add(b).multiplyScalar(0.5);
    if (!this.vrm && this.reach > 0) mid.lerp(this.reachLast, 0.25 * this.reach); // 仮の人形
    frame.position.copy(mid);
    frame.lookAt(this.eye());
    frame.rotateZ(this.tilt);
    frame.translateY(0.03); // 札の下側を指でつまむ
  }

  /** 表情を出す(秒数のあいだ) */
  express(e: Expr, w = 0.8, secs = 2) {
    for (const [k, v] of this.weights) if (k !== e) v.goal = 0;
    const s = this.weights.get(e)!;
    s.goal = w;
    s.until = this.t + secs;
  }
  clearExpr() {
    for (const v of this.weights.values()) v.goal = 0;
  }

  update(dt: number) {
    this.t += dt;
    this.lookTarget.position.lerp(this.lookGoal, Math.min(1, dt * 4));
    const vrm = this.vrm;
    if (!vrm) return;
    const em = vrm.expressionManager;
    if (em) {
      for (const [k, v] of this.weights) {
        if (v.goal > 0 && this.t > v.until) v.goal = 0;
        v.now += (v.goal - v.now) * Math.min(1, dt * 6);
        em.setValue(k, v.now);
      }
      // まばたき
      this.blinkT -= dt;
      if (this.blinkT <= 0 && this.blinkPhase < 0) {
        this.blinkPhase = 0;
        this.blinkT = 2.5 + Math.random() * 3.5;
      }
      let blink = 0;
      if (this.blinkPhase >= 0) {
        this.blinkPhase += dt / 0.16;
        blink = Math.sin(Math.min(1, this.blinkPhase) * Math.PI);
        if (this.blinkPhase >= 1) this.blinkPhase = -1;
      }
      const happy = this.weights.get('happy')!.now;
      em.setValue('blink', happy > 0.6 ? 0 : blink);
    }
    // 手札を差し出す腕
    this.reach += ((this.reachGoal ? 1 : 0) - this.reach) * Math.min(1, dt * 3.5);
    const k = this.reach * this.reach * (3 - 2 * this.reach);
    if (this.reach > 0.002) {
      const lt = this.root.worldToLocal(this.reachLast.clone()).sub(new THREE.Vector3(0, SEAT_Y + 0.5, 0.06));
      lt.y = 0;
      lt.normalize();
      if (lt.z < 0.6) lt.set(Math.sign(lt.x) * 0.8, 0, 0.6).normalize();
      const down = new THREE.Vector3(0, -0.28, 0), lift = new THREE.Vector3(0, 0.62, 0);
      const out = new THREE.Vector3(0.12, 0, 0), inw = new THREE.Vector3(-0.22, 0, 0);
      const quats = this.armQuats(
        lt.clone().multiplyScalar(0.8).add(down).add(out),
        lt.clone().add(lift).add(inw),
        lt.clone().multiplyScalar(0.8).add(down).sub(out),
        lt.clone().add(lift).sub(inw),
      );
      for (const [bn, quat] of quats) {
        const n = this.bones[bn];
        if (n && this.base.get(n)) n.quaternion.slerpQuaternions(this.base.get(n)!, quat, k);
      }
    } else {
      for (const bn of ['leftUpperArm', 'leftLowerArm', 'leftHand', 'rightUpperArm', 'rightLowerArm', 'rightHand'] as VRMHumanBoneName[]) {
        const n = this.bones[bn];
        if (n && this.base.get(n)) n.quaternion.copy(this.base.get(n)!);
      }
    }
    // 呼吸と、少しの揺れ(差し出すときは少し前かがみ)
    const sp = this.bones.spine, ch = this.bones.chest;
    if (sp && this.base.get(sp)) {
      sp.quaternion.copy(this.base.get(sp)!).multiply(this.fix(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(this.t * 1.3) * 0.015 + 0.08 * k, Math.sin(this.t * 0.4) * 0.03, 0))));
    }
    if (ch && this.base.get(ch)) {
      ch.quaternion.copy(this.base.get(ch)!).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(this.t * 1.3 + 0.6) * 0.012, 0, 0)));
    }
    vrm.update(dt);
  }
}
