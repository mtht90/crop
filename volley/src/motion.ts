// モーションデータ(scripts/retarget_ual.py が作る motions.json)を VRM の正規化ボーンに当てる
import * as THREE from 'three';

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
  | 'idle' | 'crouch' | 'walk' | 'jog' | 'sprint'
  | 'jumpStart' | 'jumpLoop' | 'jumpLand' | 'bigJumpStart' | 'bigJumpLoop' | 'bigJumpLand'
  | 'roll' | 'slideStart' | 'slideLoop' | 'slideExit'
  | 'throw' | 'dance' | 'yes' | 'no' | 'hitChest' | 'knockback' | 'foldArms' | 'push' | 'interact';

interface RawClip { frames: number; dur: number; bones: Record<string, number[]>; hipsY: number[] }
export interface Clip { name: ClipName; frames: number; dur: number; bones: Map<string, Float32Array>; hipsY: Float32Array }

let clips: Map<ClipName, Clip> | null = null;
export async function loadMotions(url: string): Promise<void> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`motions ${r.status}`);
  const j = (await r.json()) as { clips: Record<string, RawClip> };
  clips = new Map();
  for (const [name, c] of Object.entries(j.clips)) {
    const bones = new Map<string, Float32Array>();
    for (const [b, arr] of Object.entries(c.bones)) bones.set(b, Float32Array.from(arr));
    clips.set(name as ClipName, { name: name as ClipName, frames: c.frames, dur: c.dur, bones, hipsY: Float32Array.from(c.hipsY) });
  }
}
export function getClip(n: ClipName): Clip | null {
  return clips?.get(n) ?? null;
}
export function hasMotions() { return !!clips; }

const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
// 時刻 t(秒)の、ボーンの「Tポーズからのワールド回転」
export function sampleWorld(c: Clip, bone: string, t: number, loop: boolean, out: THREE.Quaternion): boolean {
  const arr = c.bones.get(bone);
  if (!arr) return false;
  const f = sampleFrame(c, t, loop);
  const i0 = f.i * 4, i1 = f.j * 4;
  qa.set(arr[i0], arr[i0 + 1], arr[i0 + 2], arr[i0 + 3]);
  qb.set(arr[i1], arr[i1 + 1], arr[i1 + 2], arr[i1 + 3]);
  out.slerpQuaternions(qa, qb, f.f);
  return true;
}
export function sampleHips(c: Clip, t: number, loop: boolean) {
  const f = sampleFrame(c, t, loop);
  return c.hipsY[f.i] + (c.hipsY[f.j] - c.hipsY[f.i]) * f.f;
}
function sampleFrame(c: Clip, t: number, loop: boolean) {
  const n = c.frames;
  let x = (t / c.dur) * (n - 1);
  if (loop) {
    x %= n - 1;
    if (x < 0) x += n - 1;
  } else x = THREE.MathUtils.clamp(x, 0, n - 1);
  const i = Math.floor(x);
  const j = Math.min(n - 1, i + 1);
  return { i, j, f: x - i };
}
