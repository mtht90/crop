// モーションデータ(scripts/retarget_ual.py が作る motions.json)を、VRM ごとの AnimationClip に焼き込む。
// 焼き込み先は「元の骨(raw bone)」なので、VRM を SkeletonUtils.clone した複製でもそのまま再生できる
// (複製は VRM ランタイムを持たないため、何十体出しても軽い)。
import * as THREE from 'three';
import type { VRM } from '@pixiv/three-vrm';

// VRM ヒューマノイドの親子関係(無いボーンは、さらに上の親を使う)
export const MOTION_PARENT: Record<string, string | null> = {
  hips: null, spine: 'hips', chest: 'spine', upperChest: 'chest', neck: 'upperChest', head: 'neck',
  leftShoulder: 'upperChest', leftUpperArm: 'leftShoulder', leftLowerArm: 'leftUpperArm', leftHand: 'leftLowerArm',
  rightShoulder: 'upperChest', rightUpperArm: 'rightShoulder', rightLowerArm: 'rightUpperArm', rightHand: 'rightLowerArm',
  leftUpperLeg: 'hips', leftLowerLeg: 'leftUpperLeg', leftFoot: 'leftLowerLeg', leftToes: 'leftFoot',
  rightUpperLeg: 'hips', rightLowerLeg: 'rightUpperLeg', rightFoot: 'rightLowerLeg', rightToes: 'rightFoot',
};
export const MOTION_BONES = Object.keys(MOTION_PARENT);

export type ClipName =
  | 'idle' | 'walk' | 'jog' | 'sprint' | 'zombieWalk' | 'walkFormal' | 'crouchWalk'
  | 'swordIdle' | 'shieldIdle' | 'spellIdle'
  | 'swordAttack' | 'slashA' | 'slashB' | 'slashC' | 'heavyCombo' | 'swordDash' | 'jab' | 'cross' | 'hook'
  | 'spell' | 'shoot' | 'throw' | 'shieldDash' | 'shieldBash' | 'scratch'
  | 'hitChest' | 'hitHead' | 'knockback' | 'death' | 'dance' | 'yes' | 'no' | 'foldArms'
  | 'jumpStart' | 'jumpLoop' | 'jumpLand' | 'roll' | 'bigJumpStart' | 'bigJumpLoop' | 'bigJumpLand' | 'interact' | 'getUp';

interface RawClip { frames: number; dur: number; bones: Record<string, number[]>; hipsY: number[] }
let raw: Record<string, RawClip> | null = null;
let fps = 30;

export async function loadMotions(url: string): Promise<void> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`motions ${r.status}`);
  const j = (await r.json()) as { fps: number; clips: Record<string, RawClip> };
  raw = j.clips;
  fps = j.fps;
}

const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const qc = new THREE.Quaternion();
const ry = new THREE.Quaternion(0, 1, 0, 0); // Y軸まわり180°

/**
 * VRM 1 体ぶんのクリップを全部作る。返すクリップのトラック名は raw bone の名前(先に一意な名前に付け替える)。
 * height: このモデルの身長(m、スケール前)。腰の上下をこの身長に合わせる。
 */
export function bakeClips(vrm: VRM, height: number): Map<ClipName, THREE.AnimationClip> {
  const out = new Map<ClipName, THREE.AnimationClip>();
  if (!raw) return out;
  const h = vrm.humanoid;
  const vrm0 = vrm.meta.metaVersion === '0';
  // 有るボーンと、親(無いボーンは飛ばす)
  const present = MOTION_BONES.filter((b) => !!h.getNormalizedBoneNode(b as never));
  const chainParent = (b: string) => {
    let p = MOTION_PARENT[b];
    while (p && !present.includes(p)) p = MOTION_PARENT[p];
    return p;
  };
  // raw bone の名前を一意にしておく(トラックの対象を名前で探すため)
  const rawNodes = new Map<string, THREE.Object3D>();
  for (const b of present) {
    const n = h.getRawBoneNode(b as never);
    if (!n) continue;
    n.name = `vrmb_${b}`;
    rawNodes.set(b, n);
  }
  const norm = new Map(present.map((b) => [b, h.getNormalizedBoneNode(b as never)!] as const));
  const hipsN = norm.get('hips')!;
  const hipsRestN = hipsN.position.clone();
  const hipsRaw = rawNodes.get('hips')!;
  // 元の状態を覚えておく(焼き込み後に戻す)
  const saveQ = new Map([...norm].map(([b, n]) => [b, n.quaternion.clone()] as const));
  const world = new Map<string, THREE.Quaternion>();
  for (const b of present) world.set(b, new THREE.Quaternion());

  for (const [name, c] of Object.entries(raw)) {
    const n = c.frames;
    const times = new Float32Array(n);
    for (let f = 0; f < n; f++) times[f] = Math.min(c.dur, f / fps);
    const qtracks = new Map<string, Float32Array>();
    for (const b of present) if (rawNodes.has(b)) qtracks.set(b, new Float32Array(n * 4));
    const ptrack = new Float32Array(n * 3);
    for (let f = 0; f < n; f++) {
      // ワールド差分 → ローカル
      for (const b of present) {
        const arr = c.bones[b];
        const w = world.get(b)!;
        if (arr) w.set(arr[f * 4], arr[f * 4 + 1], arr[f * 4 + 2], arr[f * 4 + 3]);
        else w.identity();
      }
      for (const b of present) {
        const p = chainParent(b);
        const local = qa.copy(world.get(b)!);
        if (p) local.premultiply(qb.copy(world.get(p)!).invert());
        if (vrm0) { local.x = -local.x; local.z = -local.z; }
        norm.get(b)!.quaternion.copy(local);
      }
      hipsN.position.set(hipsRestN.x, hipsRestN.y + c.hipsY[f] * height, hipsRestN.z);
      h.update();
      for (const [b, arr] of qtracks) {
        const q = rawNodes.get(b)!.quaternion;
        // 隣のフレームと符号をそろえる(補間で一回転しないように)
        if (f > 0) {
          qc.set(arr[(f - 1) * 4], arr[(f - 1) * 4 + 1], arr[(f - 1) * 4 + 2], arr[(f - 1) * 4 + 3]);
          if (qc.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
        }
        arr.set([q.x, q.y, q.z, q.w], f * 4);
      }
      ptrack.set([hipsRaw.position.x, hipsRaw.position.y, hipsRaw.position.z], f * 3);
    }
    const tracks: THREE.KeyframeTrack[] = [];
    for (const [b, arr] of qtracks) tracks.push(new THREE.QuaternionKeyframeTrack(`${rawNodes.get(b)!.name}.quaternion`, times, arr));
    tracks.push(new THREE.VectorKeyframeTrack(`${hipsRaw.name}.position`, times, ptrack));
    out.set(name as ClipName, new THREE.AnimationClip(name, c.dur, tracks));
  }
  // 元の姿勢へ戻す
  for (const [b, q] of saveQ) norm.get(b)!.quaternion.copy(q);
  hipsN.position.copy(hipsRestN);
  h.update();
  void ry;
  return out;
}
