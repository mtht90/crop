// モーションキャプチャのクリップ(scripts/build-motions.mjs で作ったもの)を再生する。
// 元データ: Bandai Namco Research Motion Dataset (CC BY-NC 4.0)
import * as THREE from 'three';
import DATA from './motions.json';

export const MOTIONS = DATA;
export const duration = (clip) => clip.frames / clip.fps;

const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();

function frameAt(clip, time) {
  const n = clip.frames;
  let f = time * clip.fps;
  if (clip.loop) f = ((f % n) + n) % n;
  else f = Math.max(0, Math.min(n - 1, f));
  const i = Math.floor(f);
  const next = (k) => (clip.loop ? (k + n) % n : Math.max(0, Math.min(n - 1, k)));
  return { i1: i, i2: next(i + 1), t: f - i };
}

export function sampleBone(clip, bone, time, out) {
  const arr = clip.bones[bone];
  if (!arr) return null;
  const { i1, i2, t } = frameAt(clip, time);
  qa.fromArray(arr, i1 * 4);
  qb.fromArray(arr, i2 * 4);
  return out.slerpQuaternions(qa, qb, t);
}

export function sampleValue(clip, key, time) {
  const arr = clip[key];
  const { i1, i2, t } = frameAt(clip, time);
  return arr[i1] + (arr[i2] - arr[i1]) * t;
}
