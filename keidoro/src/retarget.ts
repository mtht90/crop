// Quaternius「Universal Animation Library」のアニメーションを VRM の骨格に移す。
// 元の骨格をTポーズにしたときの向きを基準に、各関節の回転を「Tポーズからの差分」として
// VRMの正規化ボーン(Tポーズが無回転)に当てはめる。
import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { VRM, VRMHumanBoneName } from '@pixiv/three-vrm';

const BONE_MAP: Record<string, VRMHumanBoneName> = {
  pelvis: 'hips',
  spine_01: 'spine',
  spine_02: 'chest',
  spine_03: 'upperChest',
  neck_01: 'neck',
  Head: 'head',
  clavicle_l: 'leftShoulder',
  upperarm_l: 'leftUpperArm',
  lowerarm_l: 'leftLowerArm',
  hand_l: 'leftHand',
  clavicle_r: 'rightShoulder',
  upperarm_r: 'rightUpperArm',
  lowerarm_r: 'rightLowerArm',
  hand_r: 'rightHand',
  thigh_l: 'leftUpperLeg',
  calf_l: 'leftLowerLeg',
  foot_l: 'leftFoot',
  ball_l: 'leftToes',
  thigh_r: 'rightUpperLeg',
  calf_r: 'rightLowerLeg',
  foot_r: 'rightFoot',
  ball_r: 'rightToes',
  thumb_01_l: 'leftThumbMetacarpal',
  thumb_02_l: 'leftThumbProximal',
  thumb_03_l: 'leftThumbDistal',
  index_01_l: 'leftIndexProximal',
  index_02_l: 'leftIndexIntermediate',
  index_03_l: 'leftIndexDistal',
  middle_01_l: 'leftMiddleProximal',
  middle_02_l: 'leftMiddleIntermediate',
  middle_03_l: 'leftMiddleDistal',
  ring_01_l: 'leftRingProximal',
  ring_02_l: 'leftRingIntermediate',
  ring_03_l: 'leftRingDistal',
  pinky_01_l: 'leftLittleProximal',
  pinky_02_l: 'leftLittleIntermediate',
  pinky_03_l: 'leftLittleDistal',
  thumb_01_r: 'rightThumbMetacarpal',
  thumb_02_r: 'rightThumbProximal',
  thumb_03_r: 'rightThumbDistal',
  index_01_r: 'rightIndexProximal',
  index_02_r: 'rightIndexIntermediate',
  index_03_r: 'rightIndexDistal',
  middle_01_r: 'rightMiddleProximal',
  middle_02_r: 'rightMiddleIntermediate',
  middle_03_r: 'rightMiddleDistal',
  ring_01_r: 'rightRingProximal',
  ring_02_r: 'rightRingIntermediate',
  ring_03_r: 'rightRingDistal',
  pinky_01_r: 'rightLittleProximal',
  pinky_02_r: 'rightLittleIntermediate',
  pinky_03_r: 'rightLittleDistal',
};

interface BoneRest {
  worldInv: THREE.Quaternion;
  parentWorld: THREE.Quaternion;
  parentMatrix: THREE.Matrix4;
}

export interface SourceAnimations {
  clips: Map<string, THREE.AnimationClip>;
  rest: Map<string, BoneRest>;
  hipsHeight: number;
  facesMinusZ: boolean;
}

export function prepareSource(gltf: GLTF): SourceAnimations {
  const scene = gltf.scene;
  const tpose = gltf.animations.find((c) => /t.?pose/i.test(c.name));
  if (tpose) {
    const mixer = new THREE.AnimationMixer(scene);
    mixer.clipAction(tpose).play();
    mixer.setTime(tpose.duration);
  }
  scene.updateMatrixWorld(true);

  const rest = new Map<string, BoneRest>();
  for (const name of Object.keys(BONE_MAP)) {
    const node = scene.getObjectByName(name);
    if (!node || !node.parent) continue;
    rest.set(name, {
      worldInv: node.getWorldQuaternion(new THREE.Quaternion()).invert(),
      parentWorld: node.parent.getWorldQuaternion(new THREE.Quaternion()),
      parentMatrix: node.parent.matrixWorld.clone(),
    });
  }
  const pos = (n: string) => scene.getObjectByName(n)?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3();
  const root = scene.getWorldPosition(new THREE.Vector3());
  const hipsHeight = Math.abs(pos('pelvis').y - root.y);
  // 正面が +Z なら、キャラの左手は +X 側にある
  const facesMinusZ = pos('hand_l').x < pos('hand_r').x;

  const clips = new Map<string, THREE.AnimationClip>();
  for (const c of gltf.animations) clips.set(c.name, c);
  return { clips, rest, hipsHeight, facesMinusZ };
}

/** VRMごとの変換結果キャッシュ(同じファイルから作ったVRMはノード名が同じなので共有できる) */
const cache = new WeakMap<SourceAnimations, Map<string, THREE.AnimationClip>>();

export function retargetClip(src: SourceAnimations, clipName: string, vrm: VRM, cacheKey: string): THREE.AnimationClip | null {
  let perSrc = cache.get(src);
  if (!perSrc) cache.set(src, (perSrc = new Map()));
  const key = `${cacheKey}::${clipName}`;
  const hit = perSrc.get(key);
  if (hit) return hit;

  const clip = src.clips.get(clipName);
  if (!clip) return null;

  const isVRM0 = vrm.meta?.metaVersion === '0';
  const flip = src.facesMinusZ !== isVRM0;
  const hipsNode = vrm.humanoid.getNormalizedBoneNode('hips');
  const vrmHips = hipsNode?.getWorldPosition(new THREE.Vector3()).y ?? 1;
  const vrmRoot = vrm.scene.getWorldPosition(new THREE.Vector3()).y;
  const scale = Math.abs(vrmHips - vrmRoot) / (src.hipsHeight || 1);

  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const tracks: THREE.KeyframeTrack[] = [];

  for (const track of clip.tracks) {
    const [nodeName, prop] = track.name.split('.');
    const bone = BONE_MAP[nodeName];
    const r = src.rest.get(nodeName);
    if (!bone || !r) continue;
    const target = vrm.humanoid.getNormalizedBoneNode(bone);
    if (!target) continue;

    if (track instanceof THREE.QuaternionKeyframeTrack) {
      const values = new Float32Array(track.values.length);
      for (let i = 0; i < values.length; i += 4) {
        q.fromArray(track.values, i).premultiply(r.parentWorld).multiply(r.worldInv);
        if (flip) {
          q.x = -q.x;
          q.z = -q.z;
        }
        q.toArray(values, i);
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(`${target.name}.quaternion`, track.times, values));
    } else if (prop === 'position' && bone === 'hips') {
      const values = new Float32Array(track.values.length);
      for (let i = 0; i < values.length; i += 3) {
        v.fromArray(track.values, i).applyMatrix4(r.parentMatrix).multiplyScalar(scale);
        if (flip) {
          v.x = -v.x;
          v.z = -v.z;
        }
        v.toArray(values, i);
      }
      tracks.push(new THREE.VectorKeyframeTrack(`${target.name}.position`, track.times, values));
    }
  }
  const out = new THREE.AnimationClip(clipName, clip.duration, tracks);
  perSrc.set(key, out);
  return out;
}
