// 素材の読み込みと使い回し(VRM はひな形を 1 回だけ読み、出撃のたびに複製する)
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { VRMLoaderPlugin, VRMSpringBoneCollider, VRMUtils, type VRM } from '@pixiv/three-vrm';
import { bakeClips, type ClipName } from './motion';

export const BASE = import.meta.env.BASE_URL;
// 置き場所の差し替え(assetmap.json があれば、そこに書かれた URL から読む。無ければそのまま)
const remap = new Map<string, string>();
export async function loadAssetMap() {
  try {
    const r = await fetch(`${BASE}assetmap.json`, { cache: 'no-cache' });
    if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) return;
    const m = (await r.json()) as Record<string, string>;
    for (const [k, v] of Object.entries(m)) if (typeof v === 'string' && /^(\/_blob\/|https:\/\/)/.test(v)) remap.set(k, v);
  } catch { /* 無くてよい */ }
}
export const url = (p: string) => remap.get(p) ?? `${BASE}${p}`;

const vrmLoader = new GLTFLoader();
vrmLoader.register((parser) => new VRMLoaderPlugin(parser));
const gltfLoader = new GLTFLoader();
const texLoader = new THREE.TextureLoader();

// 読み込みの進み具合(ロード画面用)
export const progress = { total: 0, done: 0, onChange: null as null | (() => void) };
function track<T>(p: Promise<T>): Promise<T> {
  progress.total++;
  progress.onChange?.();
  return p.finally(() => { progress.done++; progress.onChange?.(); });
}

// ---------- VRM のひな形 ----------
export interface UnitTemplate {
  scene: THREE.Object3D; // 複製の元(身長とスケールは外側で付ける)
  clips: Map<ClipName, THREE.AnimationClip>;
  height: number; // 元の身長(m)
  vrm: VRM;
}
const vrmCache = new Map<string, Promise<UnitTemplate>>();

export function loadUnit(file: string): Promise<UnitTemplate> {
  let p = vrmCache.get(file);
  if (!p) {
    p = track(loadUnitInner(file));
    vrmCache.set(file, p);
  }
  return p;
}

async function loadUnitInner(file: string): Promise<UnitTemplate> {
  const gltf = await vrmLoader.loadAsync(url(`vrm/${file}`));
  const vrm = gltf.userData.vrm as VRM;
  VRMUtils.removeUnnecessaryVertices(vrm.scene);
  VRMUtils.combineSkeletons(vrm.scene);
  // 身長(頭の上まで)を測る(回す前のTポーズ)
  vrm.scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(vrm.scene);
  const height = Math.max(0.5, box.max.y - Math.min(0, box.min.y));
  const clips = bakeClips(vrm, height);
  VRMUtils.rotateVRM0(vrm);
  // 揺れもの用の当たり判定は使わない(複製すると壊れるので外す)
  const junk: THREE.Object3D[] = [];
  vrm.scene.traverse((o) => { if (o instanceof VRMSpringBoneCollider) junk.push(o); });
  for (const o of junk) o.removeFromParent();
  // 光が当たる材質にそろえる(影・リムライトが乗る)。元の色味を残すため、色の一部を自己発光に回す
  vrm.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.castShadow = true;
    m.receiveShadow = false;
    m.frustumCulled = false;
    const conv = (mat: THREE.Material) => {
      const src = mat as THREE.MeshBasicMaterial & { isMToonMaterial?: boolean; shadeColorFactor?: THREE.Color };
      const map = src.map ?? null;
      const n = new THREE.MeshStandardMaterial({
        name: src.name,
        map,
        color: (src.color ?? new THREE.Color(1, 1, 1)).clone(),
        roughness: 0.78,
        metalness: 0.0,
        transparent: src.transparent,
        opacity: src.opacity,
        alphaTest: src.alphaTest,
        side: src.side,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: map,
        emissiveIntensity: 0.18,
        envMapIntensity: 0.6,
      });
      if (src.transparent) n.depthWrite = src.depthWrite;
      return n;
    };
    m.material = Array.isArray(m.material) ? m.material.map(conv) : conv(m.material);
  });
  return { scene: vrm.scene, clips, height, vrm };
}

// ---------- ふつうの glTF(敵・城・小物) ----------
const gltfCache = new Map<string, Promise<GLTF>>();
export function loadModel(file: string): Promise<GLTF> {
  let p = gltfCache.get(file);
  if (!p) {
    p = track(gltfLoader.loadAsync(url(`assets/models/${file}`)).then((g) => {
      g.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = true;
        m.frustumCulled = !(m as THREE.SkinnedMesh).isSkinnedMesh;
        for (const mat of [m.material].flat() as THREE.MeshStandardMaterial[]) {
          if (mat.map) { mat.map.anisotropy = 4; }
          // 葉っぱなど(半透明 PNG)は切り抜きにする
          if (mat.transparent && mat.map) { mat.transparent = false; mat.alphaTest = 0.45; mat.side = THREE.DoubleSide; }
        }
      });
      return g;
    }));
    gltfCache.set(file, p);
  }
  return p;
}

export function cloneSkinned(o: THREE.Object3D) {
  return SkeletonUtils.clone(o);
}

// 1 体ごとに材質を複製する(当たったときに白く光らせるため。テクスチャは共有)
export function ownMaterials(o: THREE.Object3D) {
  const mats: THREE.MeshStandardMaterial[] = [];
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (!m.isMesh) return;
    const cl = (x: THREE.Material) => {
      const n = x.clone() as THREE.MeshStandardMaterial;
      if (!n.emissive) return n;
      n.userData.baseEmissive = n.emissive.clone();
      n.userData.baseEI = n.emissiveIntensity;
      mats.push(n);
      return n;
    };
    m.material = Array.isArray(m.material) ? m.material.map(cl) : cl(m.material);
  });
  return mats;
}

// ---------- テクスチャ ----------
const texCache = new Map<string, Promise<THREE.Texture>>();
export function loadTex(name: string, srgb = true, repeat = false): Promise<THREE.Texture> {
  const key = `${name}|${srgb}|${repeat}`;
  let p = texCache.get(key);
  if (!p) {
    p = track(texLoader.loadAsync(url(`assets/tex/${name}`)).then((t) => {
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
      return t;
    }));
    texCache.set(key, p);
  }
  return p;
}

// ---------- 手作りのテクスチャ(粒子など) ----------
export function canvasTex(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export const softDot = () => canvasTex(64, (g, s) => {
  const r = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.35, 'rgba(255,255,255,0.65)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, s, s);
});
export const starTex = () => canvasTex(128, (g, s) => {
  g.translate(s / 2, s / 2);
  const grd = g.createRadialGradient(0, 0, 0, 0, 0, s / 2);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.2, 'rgba(255,255,255,0.9)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  for (let k = 0; k < 2; k++) {
    g.save();
    g.rotate((k * Math.PI) / 4);
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const r = i % 2 === 0 ? s / 2 : s * (k === 0 ? 0.1 : 0.06);
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath();
    g.globalAlpha = k === 0 ? 1 : 0.6;
    g.fill();
    g.restore();
  }
});
export const ringTex = () => canvasTex(128, (g, s) => {
  const r = g.createRadialGradient(s / 2, s / 2, s * 0.3, s / 2, s / 2, s / 2);
  r.addColorStop(0, 'rgba(255,255,255,0)');
  r.addColorStop(0.7, 'rgba(255,255,255,0.9)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, s, s);
});
export const smokeTex = () => canvasTex(128, (g, s) => {
  for (let i = 0; i < 9; i++) {
    const x = s / 2 + (Math.random() - 0.5) * s * 0.35;
    const y = s / 2 + (Math.random() - 0.5) * s * 0.35;
    const rr = s * (0.18 + Math.random() * 0.16);
    const r = g.createRadialGradient(x, y, 0, x, y, rr);
    r.addColorStop(0, 'rgba(255,255,255,0.55)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, s, s);
  }
});
