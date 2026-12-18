// スキン付きキャラの複製・アニメ準備
import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { makeCharMaterial, type CharUniforms } from './materials';

/** 地面に対する自然な移動速度(身長1.8mのとき, m/s)。アニメ速度をこれに合わせて足の滑りを消す */
export const CLIP_SPEED: Record<string, number> = {
  Walk_Loop: 1.45,
  Jog_Fwd_Loop: 3.4,
  Sprint_Loop: 6.2,
};

const UPPER = /^(spine_02|spine_03|neck_01|Head|clavicle_|upperarm_|lowerarm_|hand_|thumb_|index_|middle_|ring_|pinky_)/;

/** アニメのトラックを整理: 回転だけ使い、腰の位置はキャラの体格に合わせて縮める */
function retarget(clip: THREE.AnimationClip, pelvisRatio: number, bones: Set<string>, filter?: (bone: string) => boolean) {
  const tracks: THREE.KeyframeTrack[] = [];
  for (const t of clip.tracks) {
    const dot = t.name.lastIndexOf('.');
    const bone = t.name.slice(0, dot);
    const prop = t.name.slice(dot + 1);
    if (!bones.has(bone) || (filter && !filter(bone))) continue;
    if (prop === 'quaternion') tracks.push(t);
    else if (prop === 'position' && bone === 'pelvis') {
      const c = t.clone();
      for (let i = 0; i < c.values.length; i++) c.values[i] *= pelvisRatio;
      tracks.push(c);
    }
  }
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

export class CharTemplate {
  readonly clips = new Map<string, THREE.AnimationClip>();
  readonly upperClips = new Map<string, THREE.AnimationClip>();
  readonly lowerClips = new Map<string, THREE.AnimationClip>();
  readonly height: number;

  constructor(
    readonly gltf: GLTF,
    anims: Map<string, THREE.AnimationClip>,
  ) {
    const scene = gltf.scene;
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(scene);
    this.height = box.max.y - box.min.y;
    const pelvis = scene.getObjectByName('pelvis');
    // 骨格の比率: アニメ側の腰の位置(最初のキー)とキャラの腰の位置
    const ref = anims.get('Idle_Loop') ?? [...anims.values()][0];
    const pt = ref.tracks.find((t) => t.name === 'pelvis.position');
    let ratio = 1;
    if (pelvis && pt) {
      const a = new THREE.Vector3(pt.values[0], pt.values[1], pt.values[2]).length();
      ratio = pelvis.position.length() / Math.max(a, 1e-4);
    }
    const bones = new Set<string>();
    scene.traverse((o) => bones.add(o.name));
    for (const [name, clip] of anims) {
      this.clips.set(name, retarget(clip, ratio, bones));
      this.upperClips.set(name, retarget(clip, ratio, bones, (b) => UPPER.test(b)));
      this.lowerClips.set(name, retarget(clip, ratio, bones, (b) => !UPPER.test(b)));
    }
  }

  /** 1体ぶん複製する。テクスチャは共有、マテリアルは個別(フラッシュ用) */
  instantiate(opts: { height: number; rim: THREE.Color; map?: THREE.Texture; tint?: THREE.Color; shadow?: boolean }) {
    const root = SkeletonUtils.clone(this.gltf.scene) as THREE.Object3D;
    const uniforms: CharUniforms[] = [];
    const cache = new Map<THREE.Material, THREE.Material>();
    root.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isMesh) return;
      m.castShadow = opts.shadow ?? true;
      m.receiveShadow = false;
      m.frustumCulled = false;
      const src = m.material as THREE.MeshStandardMaterial;
      let mat = cache.get(src);
      if (!mat) {
        const isBody = !!src.map && /MI_(Puglin|Imp|Orc_Male|Elf_Female)$/.test(src.name);
        const base = src.clone();
        if (isBody && opts.map) base.map = opts.map;
        const r = makeCharMaterial(base, opts.rim, isBody ? opts.tint : undefined);
        uniforms.push(r.u);
        mat = r.mat;
        cache.set(src, mat);
      }
      m.material = mat;
    });
    const holder = new THREE.Group();
    const s = opts.height / this.height;
    root.scale.setScalar(s);
    holder.add(root);
    const mixer = new THREE.AnimationMixer(root);
    return { holder, root, mixer, uniforms, scale: s };
  }
}

export function setFlash(us: CharUniforms[], v: number) {
  for (const u of us) u.uFlash.value = v;
}
export function setDissolve(us: CharUniforms[], v: number) {
  for (const u of us) u.uDissolve.value = v;
}
