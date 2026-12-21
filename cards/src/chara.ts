import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils, type VRM, type VRMHumanBoneName } from '@pixiv/three-vrm';
import { loadGltf } from './stage';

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
      const gltf = await loadGltf(`gen/vrm/${this.key}.json`, vrmLoader);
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
      this.bones.leftHand?.add(this.handL);
      this.bones.rightHand?.add(this.handR);
      this.bones.head?.add(this.headObj);
    } catch (e) {
      console.warn('VRMを読めなかったので仮の人形にします', e);
      this.mannequin();
    }
    this.headObj.position.set(0, 0.06, 0);
  }

  /** 座り姿勢と、胸の前で手札を持つ腕 */
  pose(arm = ARM) {
    const q = (axis: THREE.Vector3, a: number) => new THREE.Quaternion().setFromAxisAngle(axis, a);
    const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
    // VRM0 の正規化ボーンは向きが逆(-Z 正面)なので、X・Z 軸まわりの回転を反転する
    const v0 = this.vrm?.meta?.metaVersion === '0';
    const set = (b: VRMHumanBoneName, quat: THREE.Quaternion) => {
      if (v0) quat.set(-quat.x, quat.y, -quat.z, quat.w);
      const n = this.bones[b];
      if (n) {
        n.quaternion.copy(quat);
        this.base.set(n, quat.clone());
      }
    };
    set('leftUpperLeg', q(X, -1.45).multiply(q(Z, 0.06)));
    set('rightUpperLeg', q(X, -1.45).multiply(q(Z, -0.06)));
    set('leftLowerLeg', q(X, 1.5));
    set('rightLowerLeg', q(X, 1.5));
    set('spine', q(X, 0.08));
    set('chest', q(X, 0.06));
    // 腕: 下ろして前へ、ひじを曲げて胸の前に(VRMは +Z が正面、左腕は +X 側)
    // 上腕と前腕の向きを「体から見た方向」で決める(左腕。右腕は左右反転)
    const dir = (v: number[], mirror: boolean) => new THREE.Vector3(mirror ? -v[0] : v[0], v[1], v[2]).normalize();
    for (const side of ['left', 'right'] as const) {
      const m = side === 'right';
      const rest = new THREE.Vector3(m ? -1 : 1, 0, 0);
      const upQ = new THREE.Quaternion().setFromUnitVectors(rest, dir(arm.up, m));
      const foreWorld = dir(arm.fore, m).applyQuaternion(upQ.clone().invert());
      const foreQ = new THREE.Quaternion().setFromUnitVectors(rest, foreWorld);
      set(`${side}UpperArm`, upQ);
      set(`${side}LowerArm`, foreQ);
      set(`${side}Hand`, q(Z, m ? arm.hz : -arm.hz).multiply(q(X, arm.hx)));
    }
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

  /** 手札を持つ位置(両手の間)と、その手札が向く先(顔) */
  handFrame(frame: THREE.Object3D) {
    this.root.updateMatrixWorld(true);
    const a = this.handL.getWorldPosition(new THREE.Vector3());
    const b = this.handR.getWorldPosition(new THREE.Vector3());
    const mid = a.add(b).multiplyScalar(0.5);
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(this.root.quaternion);
    mid.addScaledVector(fwd, 0.03);
    mid.y += 0.07;
    frame.position.copy(mid);
    frame.lookAt(this.eye());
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
    // 呼吸と、少しの揺れ
    const sp = this.bones.spine, ch = this.bones.chest;
    if (sp && this.base.get(sp)) {
      sp.quaternion.copy(this.base.get(sp)!).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(this.t * 1.3) * 0.015, Math.sin(this.t * 0.4) * 0.03, 0)));
    }
    if (ch && this.base.get(ch)) {
      ch.quaternion.copy(this.base.get(ch)!).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(this.t * 1.3 + 0.6) * 0.012, 0, 0)));
    }
    vrm.update(dt);
  }
}
