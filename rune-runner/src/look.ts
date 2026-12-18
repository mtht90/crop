// 見た目の系統: リアル(PBR) / ポップ(トゥーン)。タイトル画面で切り替え、端末に覚える
import * as THREE from 'three';

export type Look = 'real' | 'pop';
function read(): Look {
  try {
    return localStorage.getItem('rr_look') === 'pop' ? 'pop' : 'real';
  } catch {
    return 'real';
  }
}
export const LOOK: Look = read();
export const POP = LOOK === 'pop';
export function saveLook(l: Look) {
  try {
    localStorage.setItem('rr_look', l);
  } catch {
    /* 保存できなくても動く */
  }
}

let ramp: THREE.DataTexture | null = null;
/** トゥーンの陰影: 3段階 */
export function toonRamp() {
  if (ramp) return ramp;
  const d = new Uint8Array([90, 90, 90, 255, 175, 175, 175, 255, 255, 255, 255, 255]);
  ramp = new THREE.DataTexture(d, 3, 1, THREE.RGBAFormat);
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
    map: s.map, color: s.color.clone(), normalMap: s.normalMap, normalScale: s.normalScale?.clone().multiplyScalar(0.5),
    emissive: s.emissive.clone(), emissiveMap: s.emissiveMap, emissiveIntensity: s.emissiveIntensity,
    alphaTest: s.alphaTest, transparent: s.transparent, side: s.side, gradientMap: toonRamp(), name: s.name,
  });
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
