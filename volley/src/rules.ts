// コートの寸法と、ボールの物理計算の道具
import * as THREE from 'three';

export const COURT = { halfLen: 9, halfWid: 4.5, attack: 3 };
export const NET_H = 2.24; // 女子の高さ(キャラの体格に合わせて)
export const BALL_R = 0.11;
export const G = 8.6; // ボールの重力(少しふんわり)
export const PG = 15; // 選手のジャンプ用の重力(きびきび)
export const JUMP_H = 0.85;
export const JUMP_V = Math.sqrt(2 * PG * JUMP_H);
export const JUMP_APEX_T = JUMP_V / PG;
export const REACH = 2.15; // 立った状態で手が届く高さ
export const WIN_POINTS = 15;

export const side = (team: number) => (team === 0 ? -1 : 1); // チームのいる側(xの符号)

// y0 から h まで落ちてくるまでの時間(下りの解)。届かないなら null
export function timeToHeight(y0: number, vy: number, h: number): number | null {
  const disc = vy * vy + 2 * G * (y0 - h);
  if (disc < 0) return null;
  const t = (vy + Math.sqrt(disc)) / G;
  return t >= 0 ? t : null;
}

export function posAt(p: THREE.Vector3, v: THREE.Vector3, t: number, out = new THREE.Vector3()) {
  return out.set(p.x + v.x * t, p.y + v.y * t - 0.5 * G * t * t, p.z + v.z * t);
}

// 頂点の高さ apex を通って (tx, ty, tz) に届く速度
export function arcTo(from: THREE.Vector3, tx: number, ty: number, tz: number, apex: number, out = new THREE.Vector3()) {
  const a = Math.max(apex, from.y + 0.3, ty + 0.3);
  const vy = Math.sqrt(2 * G * (a - from.y));
  const T = (vy + Math.sqrt(vy * vy + 2 * G * (from.y - ty))) / G;
  return out.set((tx - from.x) / T, vy, (tz - from.z) / T);
}

// 水平方向の速さ vh で (tx, ty, tz) に届く速度
export function shotTo(from: THREE.Vector3, tx: number, ty: number, tz: number, vh: number, out = new THREE.Vector3()) {
  const dx = tx - from.x, dz = tz - from.z;
  const d = Math.hypot(dx, dz);
  const T = d / vh;
  const vy = (ty - from.y + 0.5 * G * T * T) / T;
  return out.set(dx / T, vy, dz / T);
}

// x=0 (ネット)を通るときの高さ
export function heightAtNet(from: THREE.Vector3, v: THREE.Vector3): number | null {
  if (Math.abs(v.x) < 1e-4 || Math.sign(-from.x) !== Math.sign(v.x)) return null;
  const t = -from.x / v.x;
  return from.y + v.y * t - 0.5 * G * t * t;
}

export const rand = (a: number, b: number) => a + Math.random() * (b - a);
export const clamp = THREE.MathUtils.clamp;
