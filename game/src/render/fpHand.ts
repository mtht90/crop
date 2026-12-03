import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { CharacterDef } from '../combat/types';
import { assets, type ModelKey } from './assets';
import { skinnedOutline } from './charModel';
import { skinTint } from './face';
import { keepTriangles } from './skinUtil';
import { toon } from './toon';
import type { VRM, VRMHumanBoneName } from '@pixiv/three-vrm';

const FINGERS = ['index', 'middle', 'ring', 'pinky'] as const;

/**
 * First-person hand cut out of the character's own skinned body model: only
 * the triangles of the forearm, hand and fingers are kept, the fingers are
 * curled by `grip` (0 = open, 1 = fist), and the model is placed so the wrist
 * sits at the origin with the fingers pointing along -Z and the thumb up.
 */
export function buildFpHand(def: CharacterDef, side: 'L' | 'R', grip: number) {
  const s = side === 'L' ? 'l' : 'r';
  const outer = new THREE.Group();
  const model = clone(assets.models[def.look.body as ModelKey].scene);
  model.matrixAutoUpdate = true;
  const bones: Record<string, THREE.Bone> = {};
  model.traverse((o) => {
    if ((o as THREE.Bone).isBone) bones[o.name] = o as THREE.Bone;
  });
  const keep = new Set([`lowerarm_${s}`, `hand_${s}`]);
  for (const f of [...FINGERS, 'thumb']) for (let i = 1; i <= 4; i++) keep.add(i === 4 ? `${f}_04_leaf_${s}` : `${f}_0${i}_${s}`);

  const skinned: THREE.SkinnedMesh[] = [];
  model.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) skinned.push(o as THREE.SkinnedMesh);
  });
  for (const m of skinned) {
    if (/face|eye|brow/i.test(m.name)) {
      m.visible = false;
      continue;
    }
    // Keep only triangles driven mostly by the forearm / hand / finger bones.
    keepTriangles(m, (n) => keep.has(n));
    const src = m.material as THREE.MeshStandardMaterial;
    const mat = toon(0xffffff, { map: src.map ?? undefined, rim: 0.3, soft: true }).clone();
    mat.color.copy(skinTint(def.look.skin));
    m.material = mat;
    m.frustumCulled = false;
    m.renderOrder = 1;
  }

  outer.add(model);
  model.updateMatrixWorld(true);
  const P = (n: string) => bones[n].getWorldPosition(new THREE.Vector3());
  const ha = P(`hand_${s}`);
  const fwd = P(`middle_01_${s}`).sub(ha).normalize();
  // Across the knuckles (index -> pinky) and the palm normal (the thumb sits on the palm side).
  const across = P(`pinky_01_${s}`).sub(P(`index_01_${s}`));
  across.sub(fwd.clone().multiplyScalar(across.dot(fwd))).normalize();
  const palm = new THREE.Vector3().crossVectors(fwd, across);
  if (palm.dot(P(`thumb_02_${s}`).sub(ha)) < 0) palm.negate();

  // Curl: rotate each finger joint so it swings from `fwd` toward the palm.
  const rot = (bone: THREE.Bone, axisWorld: THREE.Vector3, angle: number) => {
    const parentQ = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
    const axis = axisWorld.clone().applyQuaternion(parentQ.invert());
    bone.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, angle));
    bone.updateMatrixWorld(true);
  };
  const curlAxis = new THREE.Vector3().crossVectors(fwd, palm).normalize();
  for (const f of FINGERS) {
    for (let i = 1; i <= 3; i++) rot(bones[`${f}_0${i}_${s}`], curlAxis, grip * (i === 1 ? 1.2 : 1.35));
  }
  // Thumb folds across toward the palm.
  const tdir = P(`thumb_03_${s}`).sub(P(`thumb_01_${s}`)).normalize();
  const thumbAxis = new THREE.Vector3().crossVectors(tdir, palm).normalize();
  rot(bones[`thumb_02_${s}`], thumbAxis, grip * 0.55);
  rot(bones[`thumb_03_${s}`], thumbAxis, grip * 0.7);

  // Grip frame: knuckle line pointing down so the thumb ends up on top (pistol / sword grip).
  const up = across.clone().negate();
  const right = new THREE.Vector3().crossVectors(up, fwd).normalize();
  // Wrist at the origin, fingers along -Z, thumb up.
  const handFrame = new THREE.Matrix4().makeBasis(right, up, fwd).setPosition(ha);
  const want = new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1));
  want.multiply(handFrame.invert());
  want.decompose(model.position, model.quaternion, model.scale);
  model.updateMatrixWorld(true);
  for (const m of skinned) if (m.visible) skinnedOutline(m, 0.004);
  return outer;
}

/**
 * First-person arms cut from the character's own VRoid body (skin, sleeves,
 * gloves and all): the upper arm, forearm, hand and fingers of one side, in
 * the same frame as buildFpHand (wrist at the origin, fingers along -Z, thumb
 * up) and at the in-game size. `src` is a parsed VRM scene that is cloned per
 * call, so one parse serves both hands.
 */
export function buildVrmFpHand(vrm: VRM, side: 'L' | 'R', grip: number) {
  const S = side === 'L' ? 'left' : 'right';
  const raw = (n: string) => vrm.humanoid.getRawBoneNode(`${S}${n}` as VRMHumanBoneName);
  const rawName = (n: string) => raw(n)?.name;
  const outer = new THREE.Group();
  const model = clone(vrm.scene);
  model.position.set(0, 0, 0);
  model.quaternion.identity();
  model.scale.setScalar(1);
  const byName: Record<string, THREE.Object3D> = {};
  model.traverse((o) => (byName[o.name] = o));
  const B = (n: string) => byName[rawName(n) ?? ''];
  const upper = B('UpperArm');
  if (!upper || !B('Hand') || !B('MiddleProximal')) return null;
  // Everything hanging off the upper arm: twist/sleeve bones, hand, fingers.
  const keep = new Set<string>();
  upper.traverse((o) => keep.add(o.name));
  model.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    keepTriangles(m, (n) => keep.has(n));
    m.visible = (m.geometry.index?.count ?? 0) > 0;
    m.frustumCulled = false;
    m.renderOrder = 1;
  });
  outer.add(model);
  model.updateMatrixWorld(true);
  const P = (n: string) => B(n).getWorldPosition(new THREE.Vector3());
  // Baggy sleeves would fill the screen: drop cloth triangles far from the arm's bone line
  // (measured in the rest pose, where the mesh sits as authored).
  const segs = [
    [P('UpperArm'), P('LowerArm')],
    [P('LowerArm'), P('Hand')],
  ];
  const near = (v: THREE.Vector3) =>
    Math.min(...segs.map(([a, b]) => {
      const ab = b.clone().sub(a);
      const t = THREE.MathUtils.clamp(v.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1);
      return v.distanceTo(a.clone().addScaledVector(ab, t));
    }));
  model.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    const mats = m.isSkinnedMesh ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
    if (!mats.some((x) => /CLOTH/i.test(x.name))) return;
    const g = m.geometry;
    const idx = g.index!;
    const v = new THREE.Vector3();
    const far = new Uint8Array(g.attributes.position.count);
    for (let i = 0; i < far.length; i++) {
      m.getVertexPosition(i, v);
      far[i] = near(m.localToWorld(v)) > 0.065 ? 1 : 0;
    }
    const keepIdx: number[] = [];
    const ng = new THREE.BufferGeometry();
    for (const gr of g.groups.length ? g.groups : [{ start: 0, count: idx.count, materialIndex: 0 }]) {
      const st = keepIdx.length;
      for (let t = gr.start; t < gr.start + gr.count; t += 3) {
        const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2);
        if (!(far[a] && far[b] && far[c])) keepIdx.push(a, b, c);
      }
      if (g.groups.length) ng.addGroup(st, keepIdx.length - st, gr.materialIndex);
    }
    for (const [k, a] of Object.entries(g.attributes)) ng.setAttribute(k, a);
    ng.setIndex(keepIdx);
    m.geometry = ng;
  });
  const ha = P('Hand');
  const fwd = P('MiddleProximal').sub(ha).normalize();
  const across = P('LittleProximal').sub(P('IndexProximal'));
  across.sub(fwd.clone().multiplyScalar(across.dot(fwd))).normalize();
  const palm = new THREE.Vector3().crossVectors(fwd, across);
  if (palm.dot(P('ThumbProximal').sub(ha)) < 0) palm.negate();
  const rot = (bone: THREE.Object3D | undefined, axisWorld: THREE.Vector3, angle: number) => {
    if (!bone?.parent) return;
    const parentQ = bone.parent.getWorldQuaternion(new THREE.Quaternion());
    const axis = axisWorld.clone().applyQuaternion(parentQ.invert());
    bone.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, angle));
    bone.updateMatrixWorld(true);
  };
  const curlAxis = new THREE.Vector3().crossVectors(fwd, palm).normalize();
  for (const f of ['Index', 'Middle', 'Ring', 'Little']) {
    rot(B(`${f}Proximal`), curlAxis, grip * 1.2);
    rot(B(`${f}Intermediate`), curlAxis, grip * 1.35);
    rot(B(`${f}Distal`), curlAxis, grip * 1.35);
  }
  // Thumb: swing it from where it points toward the curled middle finger.
  for (const [n, k] of [['ThumbMetacarpal', 0.45], ['ThumbProximal', 0.6], ['ThumbDistal', 0.5]] as const) {
    const b = B(n);
    if (!b) continue;
    const tip = B('ThumbDistal').children[0] ?? B('ThumbDistal');
    const from = tip.getWorldPosition(new THREE.Vector3()).sub(b.getWorldPosition(new THREE.Vector3()));
    const to = P('MiddleIntermediate').sub(b.getWorldPosition(new THREE.Vector3()));
    const axis = new THREE.Vector3().crossVectors(from, to);
    if (axis.lengthSq() < 1e-10) continue;
    rot(b, axis.normalize(), grip * k * from.angleTo(to));
  }

  // Bend the arm: the forearm rises from the lower screen corner to the wrist and the upper
  // arm runs off-screen, instead of the T-pose arm sticking out sideways. Directions are in
  // the final (camera-like) frame and mapped back into the model's rest space.
  const up0 = across.clone().negate();
  const right0 = new THREE.Vector3().crossVectors(up0, fwd).normalize();
  const toModel = new THREE.Matrix4().makeBasis(right0, up0, fwd).multiply(new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1)).invert());
  const out = side === 'L' ? -1 : 1;
  const dirForearm = new THREE.Vector3(out * 0.32, -0.5, 0.8).normalize().transformDirection(toModel); // wrist -> elbow
  const dirUpper = new THREE.Vector3(out * 0.55, -0.55, 0.62).normalize().transformDirection(toModel); // elbow -> shoulder
  const handQ = B('Hand').getWorldQuaternion(new THREE.Quaternion());
  const aim = (bone: THREE.Object3D, child: THREE.Object3D, want: THREE.Vector3) => {
    const from = child.getWorldPosition(new THREE.Vector3()).sub(bone.getWorldPosition(new THREE.Vector3())).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(from, want);
    const parentQ = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
    const worldQ = bone.getWorldQuaternion(new THREE.Quaternion()).premultiply(q);
    bone.quaternion.copy(parentQ.invert().multiply(worldQ));
    bone.updateMatrixWorld(true);
  };
  aim(B('UpperArm'), B('LowerArm'), dirUpper.clone().negate());
  aim(B('LowerArm'), B('Hand'), dirForearm.clone().negate());
  // Hand keeps its original orientation (fingers already curled relative to it).
  const hand = B('Hand');
  hand.quaternion.copy(hand.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(handQ));
  hand.updateMatrixWorld(true);
  ha.copy(P('Hand'));

  // Same size as in game: the VRM is scaled to the stock body's hip height.
  const proxy = assets.models.female.scene;
  proxy.updateMatrixWorld(true);
  let pelvisY = 0.95;
  proxy.traverse((o) => {
    if (o.name === 'pelvis') pelvisY = o.getWorldPosition(new THREE.Vector3()).y;
  });
  const hips = vrm.humanoid.getRawBoneNode('hips')!;
  model.updateMatrixWorld(true);
  const hipsY = byName[hips.name].getWorldPosition(new THREE.Vector3()).y;
  const k = pelvisY / Math.max(0.01, hipsY);
  const up = across.clone().negate();
  const right = new THREE.Vector3().crossVectors(up, fwd).normalize();
  const handFrame = new THREE.Matrix4().makeBasis(right, up, fwd).setPosition(ha);
  const want = new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1));
  want.multiply(new THREE.Matrix4().makeScale(k, k, k)).multiply(handFrame.invert());
  want.decompose(model.position, model.quaternion, model.scale);
  model.updateMatrixWorld(true);
  return outer;
}
