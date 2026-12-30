import * as THREE from 'three';

// 長さの単位は cm。鍵盤の表面が y=0、鍵盤の手前の端が z=0、手前が +z
export const WHITE_W = 2.35;
export const KEY_BACK = -15; // 鍵盤が蓋の下に隠れるところ
export const PIVOT = -26;
export const DIP = 1.0;
export const BLACK_TOP = 1.2;
export const HALF = (52 * WHITE_W) / 2;

const WHITE_INDEX = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
const IS_BLACK = [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0];
/** 黒鍵は白鍵の境目から少しずれて並んでいる */
const BLACK_SHIFT: Record<number, number> = { 1: -0.17, 3: 0.17, 6: -0.22, 8: 0, 10: 0.22 };

export interface KeyInfo { pitch: number; black: boolean; x: number; touch: number }

export function keyInfo(pitch: number): KeyInfo {
  const pc = pitch % 12;
  const oct = Math.floor(pitch / 12) - 1;
  const white = oct * 7 + WHITE_INDEX[pc] - 5; // A0 が 0
  const black = IS_BLACK[pc] === 1;
  const x = black ? (white + 1) * WHITE_W - HALF + BLACK_SHIFT[pc] : (white + 0.5) * WHITE_W - HALF;
  return { pitch, black, x, touch: black ? -7.6 : -2.7 };
}

export const KEYS: KeyInfo[] = Array.from({ length: 88 }, (_, i) => keyInfo(i + 21));
export const keyOf = (pitch: number) => KEYS[pitch - 21];

/** 押し込み具合 press(0〜1)のときの、リボンが触れるところの高さ */
export function surfaceY(k: KeyInfo, press: number): number {
  const a = Math.atan(DIP / -PIVOT) * press;
  return (k.black ? BLACK_TOP : 0) - (k.touch - PIVOT) * Math.tan(a);
}

export const rand = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
export const smooth = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

/** パートごとの色 */
const PART_COLORS = ['#d23b45', '#2f8f86', '#e0a02c', '#7d5bb0', '#5f8f35', '#d36a94'];
export const partColor = (p: number) => PART_COLORS[p % PART_COLORS.length];

export const color = (hex: string) => new THREE.Color(hex);
