import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { parseGlb } from './assets';
import { VRMLoaderPlugin, VRMUtils, type VRM, type VRMHumanBoneName } from '@pixiv/three-vrm';

/**
 * VRoid (VRM) characters. The game keeps animating its own Quaternius
 * skeleton (all clips, overlays and procedural poses stay as they are); a
 * VrmDriver copies that pose onto the VRM's normalized humanoid every frame.
 */

/** Quaternius UE-style bone -> VRM humanoid bone. */
export const BONE_MAP: Record<string, VRMHumanBoneName> = {
  pelvis: 'hips',
  spine_01: 'spine',
  spine_02: 'chest',
  spine_03: 'upperChest',
  neck_01: 'neck',
  Head: 'head',
};
for (const [s, S] of [['l', 'left'], ['r', 'right']] as const) {
  const m: Record<string, string> = {
    [`clavicle_${s}`]: `${S}Shoulder`,
    [`upperarm_${s}`]: `${S}UpperArm`,
    [`lowerarm_${s}`]: `${S}LowerArm`,
    [`hand_${s}`]: `${S}Hand`,
    [`thigh_${s}`]: `${S}UpperLeg`,
    [`calf_${s}`]: `${S}LowerLeg`,
    [`foot_${s}`]: `${S}Foot`,
    [`ball_${s}`]: `${S}Toes`,
    [`thumb_01_${s}`]: `${S}ThumbMetacarpal`,
    [`thumb_02_${s}`]: `${S}ThumbProximal`,
    [`thumb_03_${s}`]: `${S}ThumbDistal`,
  };
  for (const [f, F] of [['index', 'Index'], ['middle', 'Middle'], ['ring', 'Ring'], ['pinky', 'Little']]) {
    m[`${f}_01_${s}`] = `${S}${F}Proximal`;
    m[`${f}_02_${s}`] = `${S}${F}Intermediate`;
    m[`${f}_03_${s}`] = `${S}${F}Distal`;
  }
  Object.assign(BONE_MAP, m);
}

const loader = new GLTFLoader();
loader.register((parser) => new VRMLoaderPlugin(parser));

/** Loads a VRM from a URL (dev page) or from bytes already fetched (game). */
export async function loadVrm(src: string | ArrayBuffer): Promise<VRM> {
  const gltf = typeof src === 'string' ? await loader.loadAsync(src) : await parseGlb(loader, src);
  const vrm = gltf.userData.vrm as VRM;
  VRMUtils.removeUnnecessaryVertices(gltf.scene);
  VRMUtils.combineSkeletons(gltf.scene);
  // VRM 0.x faces +Z; turn it so all VRMs face the same way as VRM 1.0.
  VRMUtils.rotateVRM0(vrm);
  vrm.scene.traverse((o) => {
    o.frustumCulled = false;
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  return vrm;
}

interface Link {
  src: THREE.Object3D;
  dst: THREE.Object3D;
  /** Proxy parent's rest world rotation and the inverse of the bone's own. */
  parentRest: THREE.Quaternion;
  restInv: THREE.Quaternion;
}

const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();

/** Copies the proxy skeleton's pose onto a VRM every frame. */
export class VrmDriver {
  private links: Link[] = [];
  private hipsSrc: THREE.Object3D;
  private hipsRest = new THREE.Vector3();
  private hipsDstRest = new THREE.Vector3();
  /** VRM hips height / proxy hips height. */
  readonly scale: number;
  private v0: boolean;

  private blinkT = 2;
  /** Wanted expression weights (set by the animator each frame), eased toward. */
  readonly mood: Record<'angry' | 'sad' | 'happy' | 'relaxed' | 'aa', number> = { angry: 0, sad: 0, happy: 0, relaxed: 0, aa: 0 };
  private moodNow: Record<string, number> = {};
  /** Eyes follow this world position when set (the opponent's face). */
  readonly lookTarget = new THREE.Object3D();
  lookAtOn = false;

  /**
   * `proxy` is the animated Quaternius model root; `rest` is an untouched copy of
   * it in its bind (rest) pose (defaults to `proxy`, which must then be at rest).
   */
  constructor(
    private proxy: THREE.Object3D,
    readonly vrm: VRM,
    rest: THREE.Object3D = proxy,
  ) {
    this.v0 = vrm.meta.metaVersion === '0';
    rest.updateMatrixWorld(true);
    const bonesOf = (root: THREE.Object3D) => {
      const out: Record<string, THREE.Object3D> = {};
      root.traverse((o) => {
        if ((o as THREE.Bone).isBone) out[o.name] = o;
      });
      return out;
    };
    const bones = bonesOf(proxy);
    const restBones = rest === proxy ? bones : bonesOf(rest);
    for (const [name, hb] of Object.entries(BONE_MAP)) {
      const src = bones[name];
      const r = restBones[name];
      const dst = vrm.humanoid.getNormalizedBoneNode(hb);
      if (!src || !r || !dst) continue;
      const parentRest = r.parent ? r.parent.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion();
      const restInv = r.getWorldQuaternion(new THREE.Quaternion()).invert();
      this.links.push({ src, dst, parentRest, restInv });
    }
    this.hipsSrc = bones.pelvis;
    rest.worldToLocal(restBones.pelvis.getWorldPosition(this.hipsRest));
    const dstHips = vrm.humanoid.getNormalizedBoneNode('hips')!;
    this.hipsDstRest.copy(dstHips.position);
    vrm.scene.updateMatrixWorld(true);
    const hipsH = vrm.scene.worldToLocal(dstHips.getWorldPosition(new THREE.Vector3())).y;
    this.scale = hipsH / Math.max(0.01, this.hipsRest.y);
  }

  /** Call after the proxy's mixer/overlays have posed it for this frame. */
  update(dt: number) {
    for (const l of this.links) {
      // World-space rotation relative to the rest pose, as the normalized rig expects.
      _q.copy(l.src.quaternion).premultiply(l.parentRest).multiply(l.restInv);
      // VRM 0.x rigs face the other way (rotateVRM0 turns the whole scene): mirror X/Z.
      if (this.v0) _q.set(-_q.x, _q.y, -_q.z, _q.w);
      l.dst.quaternion.copy(_q);
    }
    // Hips translation (crouches, hops baked into clips), scaled to the VRM's size.
    this.proxy.updateMatrixWorld(true);
    this.proxy.worldToLocal(this.hipsSrc.getWorldPosition(_v)).sub(this.hipsRest).multiplyScalar(this.scale);
    if (this.v0) _v.set(-_v.x, _v.y, -_v.z);
    this.vrm.humanoid.getNormalizedBoneNode('hips')!.position.copy(this.hipsDstRest).add(_v);
    // Expressions: mood eased in/out, idle blinking (less while smiling or angry).
    const em = this.vrm.expressionManager;
    if (em && dt > 0) {
      let busy = 0;
      for (const [k, want] of Object.entries(this.mood)) {
        const now = (this.moodNow[k] ?? 0) + (want - (this.moodNow[k] ?? 0)) * Math.min(1, dt * 12);
        this.moodNow[k] = now;
        em.setValue(k, now);
        if (k !== 'aa') busy = Math.max(busy, now);
      }
      this.blinkT -= dt;
      if (this.blinkT < -0.14) this.blinkT = 2 + Math.random() * 3;
      em.setValue('blink', (this.blinkT < 0 ? Math.sin((-this.blinkT / 0.14) * Math.PI) : 0) * (1 - busy));
    }
    if (this.vrm.lookAt) {
      this.vrm.lookAt.target = this.lookAtOn ? this.lookTarget : undefined;
      this.vrm.lookAt.autoUpdate = this.lookAtOn;
      if (!this.lookAtOn) this.vrm.lookAt.reset();
    }
    this.vrm.update(dt);
  }
}
