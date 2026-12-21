import * as THREE from 'three';
import { BACK } from './oldmaid';
import { track } from './stage';

// トランプ1枚の3D表示。表と裏の2枚の板(角の丸みは画像の透明部分)

/** カードは実物より大きめに見せる */
export const CARD_SCALE = 1.6;
export const CARD_W = 0.063 * CARD_SCALE;
export const CARD_H = 0.088 * CARD_SCALE;
const COLS = 9;
const ROWS = 6;

let material: THREE.MeshStandardMaterial | null = null;
/** 照明の影響を受けない(卓の上で見やすくする)カードの材質 */
let flatMaterial: THREE.MeshBasicMaterial | null = null;
const geoms = new Map<number, THREE.PlaneGeometry>();

export async function loadCardTexture(renderer: THREE.WebGLRenderer) {
  // スマホ・タブレットはメモリが少ないので、小さい絵を使う
  const small = matchMedia('(pointer: coarse)').matches;
  const tex = await track('トランプの絵', new THREE.TextureLoader().loadAsync(small ? 'assets/cards_sm.webp' : 'assets/cards.webp'));
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  tex.generateMipmaps = true;
  // 紙は暗い部屋でも読めるよう、少しだけ自ら光らせる
  flatMaterial = new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.5, toneMapped: false });
  material = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, roughness: 0.6, metalness: 0, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35 });
}

function geom(index: number) {
  let g = geoms.get(index);
  if (g) return g;
  g = new THREE.PlaneGeometry(CARD_W, CARD_H);
  const c = index % COLS;
  const r = Math.floor(index / COLS);
  const u0 = c / COLS + 0.0004, u1 = (c + 1) / COLS - 0.0004;
  const v1 = 1 - r / ROWS - 0.0004, v0 = 1 - (r + 1) / ROWS + 0.0004;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  // PlaneGeometry の頂点順: 左上, 右上, 左下, 右下
  uv.setXY(0, u0, v1);
  uv.setXY(1, u1, v1);
  uv.setXY(2, u0, v0);
  uv.setXY(3, u1, v0);
  uv.needsUpdate = true;
  geoms.set(index, g);
  return g;
}

export class CardView {
  readonly obj = new THREE.Group();
  readonly front: THREE.Mesh;
  /** 照明・影を受けない見た目にする(卓の上の場札など) */
  setFlat(on: boolean) {
    for (const m of this.obj.children as THREE.Mesh[]) m.material = on && flatMaterial ? flatMaterial : material!;
  }
  constructor(readonly id: number) {
    if (!material) throw new Error('card texture not loaded');
    this.front = new THREE.Mesh(geom(id), material);
    const back = new THREE.Mesh(geom(BACK), material);
    back.rotation.y = Math.PI;
    for (const m of [this.front, back]) {
      m.castShadow = true;
      m.receiveShadow = true;
      m.userData.card = this;
      this.obj.add(m);
    }
  }
}

// ---------- 並べ方 ----------

export interface Slot {
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
}

/**
 * 扇形に広げた手札の位置。frame の +Z を向いた人から見て、0番が左。
 * lifted の番号のカードは少し上に出す。
 */
export function fanSlots(n: number, frame: THREE.Object3D, opts: { radius?: number; step?: number; max?: number; lifted?: number; liftBy?: number } = {}): Slot[] {
  const R = opts.radius ?? 0.16;
  const step = opts.step ?? 0.13;
  const span = Math.min(opts.max ?? 1.5, step * (n - 1));
  frame.updateMatrixWorld();
  const out: Slot[] = [];
  for (let i = 0; i < n; i++) {
    const a = n > 1 ? -span / 2 + (span * i) / (n - 1) : 0;
    const lift = i === opts.lifted ? opts.liftBy ?? 0.022 : 0;
    const local = new THREE.Vector3(Math.sin(a) * (R + lift), Math.cos(a) * (R + lift) - R, i * 0.0007);
    const pos = local.applyMatrix4(frame.matrixWorld);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -a);
    out.push({ pos, quat: frame.getWorldQuaternion(new THREE.Quaternion()).multiply(q) });
  }
  return out;
}

/** 卓に表向きに置く向き(上から見て角度 yaw) */
export function faceUpQuat(yaw: number) {
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, yaw, 0, 'YXZ'));
}
/** 卓に表向きに置き、手前(あなたの方)へ tilt だけ起こす向き */
export function faceUpTilted(tilt: number) {
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2 + tilt, 0, 0, 'YXZ'));
}
/** 卓に裏向きに置く向き */
export function faceDownQuat(yaw: number) {
  return new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, yaw, 0, 'YXZ'));
}
