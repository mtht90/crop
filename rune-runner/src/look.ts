// 見た目の系統。タイトル画面で切り替え、端末に覚える。
// リアル(PBR)と、方向性の違うポップ案をいくつか並べて見比べられるようにしている
import * as THREE from 'three';

type RGB = [number, number, number];
export interface Style {
  id: string;
  name: string;
  /** トゥーンの段階(明るさ 0-255)。空なら PBR のまま */
  ramp: number[];
  /** 面ごとに平らな陰影(ローポリ感) */
  flat: boolean;
  /** 地面に写真の質感を使うか */
  groundTex: boolean;
  sky: { top: RGB; mid: RGB; hor: RGB; step: number; white: number; sun: RGB; disc: number; stars: number };
  fog: [number, number, number];
  hemi: [number, number, number];
  sun: [number, number];
  fill: [number, number];
  env: number;
  road: number;
  grass: number;
  curb: number;
  curbGlow?: number;
  /** 背景物の色ずらし(色相, 彩度, 明度) */
  prop: RGB;
  char: number;
  /** リム光の色を差しかえる(省略なら夕日色のまま) */
  rim?: number;
  rimMul: number;
  torch: number;
  exposure: number;
  bloom: RGB;
  grade: {
    sat: number; contrast: number; lift: number;
    shadow: RGB; hi: RGB;
    vignette: number; grain: number; halftone: number;
  };
  outline: { amt: number; color: RGB; px: number };
}

const base: Omit<Style, 'id' | 'name'> = {
  ramp: [90, 175, 255], flat: false, groundTex: true,
  sky: { top: [0.22, 0.34, 0.95], mid: [0.95, 0.45, 0.62], hor: [1.1, 0.72, 0.38], step: 1, white: 0, sun: [0.9, 0.42, 0.16], disc: 1, stars: 0 },
  fog: [0xf0a888, 55, 150],
  hemi: [0xffe2c8, 0x6a4a8a, 1.5],
  sun: [0xffc49a, 2.6],
  fill: [0xffa77a, 1.15],
  env: 0.25,
  road: 0xffdcc0, grass: 0xb8f070, curb: 0xfff0e0,
  prop: [0, 0.12, 0.04], char: 1.12, rimMul: 1,
  torch: 0xff8a3a,
  exposure: 1.0, bloom: [0.45, 0.4, 0.95],
  grade: { sat: 1.28, contrast: 1.04, lift: 0, shadow: [0.95, 0.9, 1.12], hi: [1.06, 1.0, 0.9], vignette: 0, grain: 0, halftone: 0 },
  outline: { amt: 0, color: [0, 0, 0], px: 1.4 },
};

export const STYLES: Style[] = [
  {
    ...base, id: 'real', name: 'リアル', ramp: [],
    sky: { top: [0.16, 0.11, 0.3], mid: [0.62, 0.27, 0.27], hor: [0.95, 0.5, 0.3], step: 0, white: 0, sun: [0.9, 0.42, 0.16], disc: 1, stars: 0 },
    fog: [0xb8664a, 40, 140], hemi: [0xffc9a0, 0x3a2430, 0.85], sun: [0xffb27a, 3.4], env: 0.55,
    road: 0xc9a690, grass: 0x9c9466, curb: 0xa88a78, prop: [0, 0, 0], char: 1,
    exposure: 0.92, bloom: [0.55, 0.55, 0.92],
    grade: { ...base.grade, sat: 1.08, shadow: [0.92, 0.88, 1.06] },
  },
  // いまのポップ: 夕焼けはそのまま、色を甘く鮮やかに
  { ...base, id: 'candy', name: 'キャンディ' },
  // パステル: 淡く柔らかい。コントラスト低め、影も明るい
  {
    ...base, id: 'pastel', name: 'パステル', ramp: [165, 215, 255],
    sky: { top: [0.55, 0.62, 1.0], mid: [1.0, 0.72, 0.86], hor: [1.15, 0.92, 0.78], step: 1, white: 0.85, sun: [0.7, 0.45, 0.4], disc: 0.4, stars: 0 },
    fog: [0xf0c8dc, 45, 140], hemi: [0xfff0f6, 0xb8a6e0, 1.4], sun: [0xffe4ec, 1.8], fill: [0xffd6e8, 1.0],
    road: 0xffe0ea, grass: 0xa8f0c8, curb: 0xffffff, prop: [0.02, 0.02, 0.1], char: 1.15,
    rim: 0xffffff, rimMul: 0.9, torch: 0xff9ac8,
    exposure: 0.95, bloom: [0.3, 0.6, 1.5],
    grade: { ...base.grade, sat: 1.12, contrast: 0.92, lift: 0.08, shadow: [0.98, 0.94, 1.08], hi: [1.03, 1.0, 1.0], vignette: 0 },
  },
  // コミック: 原色と黒い輪郭線、陰影は2段。影にスクリーントーン
  {
    ...base, id: 'comic', name: 'コミック', ramp: [120, 255],
    sky: { top: [0.12, 0.42, 1.1], mid: [0.45, 0.75, 1.15], hor: [1.15, 0.95, 0.6], step: 1, white: 0.35, sun: [0.8, 0.6, 0.2], disc: 0.6, stars: 0 },
    fog: [0x9ccaf8, 60, 160], hemi: [0xffffff, 0x5a6ab0, 1.2], sun: [0xfff2d8, 2.4], fill: [0xffffff, 0.9],
    road: 0xc4cce0, grass: 0x6edc4a, curb: 0xffffff, prop: [0, 0.25, 0.06], char: 1.1,
    rim: 0xffffff, rimMul: 0.7, torch: 0xffb040,
    exposure: 0.95, bloom: [0.25, 0.3, 1.6],
    grade: { ...base.grade, sat: 1.3, contrast: 1.12, shadow: [0.96, 0.96, 1.04], hi: [1.03, 1.0, 0.96], halftone: 1 },
    outline: { amt: 1, color: [0.06, 0.04, 0.12], px: 2.0 },
  },
  // ネオン: 夜の遺跡。暗い地面に光る縁石、強いブルーム
  {
    ...base, id: 'neon', name: 'ネオン', ramp: [70, 160, 255],
    sky: { top: [0.02, 0.01, 0.08], mid: [0.12, 0.03, 0.22], hor: [0.55, 0.1, 0.5], step: 1, white: 0, sun: [0.6, 0.15, 0.7], disc: 0.5, stars: 1 },
    fog: [0x2a0c3a, 30, 120], hemi: [0x7a6aff, 0x1a0820, 1.1], sun: [0x9ab0ff, 1.5], fill: [0xff5ad0, 1.0], env: 0.2,
    road: 0x504866, grass: 0x283a5a, curb: 0x202030, curbGlow: 0x30f0ff, prop: [0.68, 0.1, -0.08], char: 1.05,
    rim: 0x40f0ff, rimMul: 1.1, torch: 0xff3ad0,
    exposure: 1.05, bloom: [0.85, 0.5, 0.75],
    grade: { ...base.grade, sat: 1.3, contrast: 1.08, shadow: [0.9, 0.85, 1.2], hi: [1.0, 0.95, 1.08], vignette: 0.45 },
  },
  // フラット: 昼の青空、質感なしの単色、面で塗り分けたローポリ
  {
    ...base, id: 'flat', name: 'フラット', ramp: [175, 255], flat: true, groundTex: false,
    sky: { top: [0.18, 0.45, 1.0], mid: [0.45, 0.72, 1.05], hor: [0.8, 0.9, 1.0], step: 1, white: 1, sun: [0.6, 0.5, 0.3], disc: 0.8, stars: 0 },
    fog: [0xb8dcf0, 60, 170], hemi: [0xffffff, 0x8aa0c0, 1.15], sun: [0xfff6e8, 2.2], fill: [0xffffff, 0.6],
    road: 0xe8c890, grass: 0x7ccc5c, curb: 0xfaf4e8, prop: [0, 0.15, 0.06], char: 1.08,
    rim: 0xffffff, rimMul: 0.5, torch: 0xffa040,
    exposure: 0.95, bloom: [0.2, 0.3, 1.6],
    grade: { ...base.grade, sat: 1.18, contrast: 1.02, shadow: [0.96, 0.98, 1.06], hi: [1.02, 1.0, 0.98] },
  },
  // 絵本: 暖かい紙の色、茶色の細い線、ざらっとした紙目
  {
    ...base, id: 'book', name: '絵本', ramp: [130, 200, 255],
    sky: { top: [0.55, 0.62, 0.8], mid: [1.0, 0.78, 0.58], hor: [1.1, 0.88, 0.6], step: 1, white: 0.7, sun: [0.8, 0.5, 0.2], disc: 0.5, stars: 0 },
    fog: [0xe8cca4, 45, 140], hemi: [0xfff0d8, 0x8a6a5a, 1.25], sun: [0xffe0b0, 2.2], fill: [0xffd0a0, 1.0],
    road: 0xf6dcb8, grass: 0xc8d890, curb: 0xfff2e0, prop: [0.01, -0.05, 0.05], char: 1.08,
    rim: 0xffe8c0, rimMul: 0.8, torch: 0xff9a40,
    exposure: 0.95, bloom: [0.3, 0.5, 1.5],
    grade: { ...base.grade, sat: 0.95, contrast: 0.97, lift: 0.04, shadow: [1.0, 0.92, 0.9], hi: [1.05, 1.0, 0.88], vignette: 0.55, grain: 0.07 },
    outline: { amt: 0.7, color: [0.32, 0.18, 0.1], px: 1.2 },
  },
];

function read(): Style {
  let id: string | null = null;
  try {
    id = new URLSearchParams(location.search).get('look') ?? localStorage.getItem('rr_look');
  } catch {
    /* 読めなければ既定 */
  }
  if (id === 'pop') id = 'candy';
  return STYLES.find((s) => s.id === id) ?? STYLES[0];
}
export const STYLE: Style = read();
export const LOOK = STYLE.id;
export const POP = STYLE.ramp.length > 0;
export function saveLook(id: string) {
  store('rr_look', id);
}

let ramp: THREE.DataTexture | null = null;
/** トゥーンの陰影の段 */
export function toonRamp() {
  if (ramp) return ramp;
  const r = STYLE.ramp.length ? STYLE.ramp : [255];
  const d = new Uint8Array(r.length * 4);
  r.forEach((v, i) => d.set([v, v, v, 255], i * 4));
  ramp = new THREE.DataTexture(d, r.length, 1, THREE.RGBAFormat);
  ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
  ramp.generateMipmaps = false;
  ramp.needsUpdate = true;
  return ramp;
}

/** Standard を Toon に置きかえる(テクスチャはそのまま使う) */
export function toToon(src: THREE.Material): THREE.Material {
  const s = src as THREE.MeshStandardMaterial;
  if (!s.isMeshStandardMaterial) return src;
  const t = new THREE.MeshToonMaterial({
    map: s.map, color: s.color.clone(), normalMap: STYLE.flat ? null : s.normalMap, normalScale: s.normalScale?.clone().multiplyScalar(0.5),
    emissive: s.emissive.clone(), emissiveMap: s.emissiveMap, emissiveIntensity: s.emissiveIntensity,
    alphaTest: s.alphaTest, transparent: s.transparent, side: s.side, gradientMap: toonRamp(), name: s.name,
  });
  // 型には無いがシェーダーは flatShading を読む
  (t as unknown as { flatShading: boolean }).flatShading = STYLE.flat;
  t.alphaToCoverage = s.alphaToCoverage;
  return t;
}

/** 端末に保存(使えない環境では何もしない) */
export function store(key: string, value?: string): string | null {
  try {
    if (value === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, value);
  } catch {
    /* 保存できなくても遊べる */
  }
  return null;
}
