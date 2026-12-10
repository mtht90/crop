// 3D モデル(glb)の読み込みと複製
import { res } from './res';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const cache = new Map<string, THREE.Object3D>();
const pending = new Map<string, Promise<THREE.Object3D>>();

export async function loadModel(name: string): Promise<THREE.Object3D> {
  const c = cache.get(name);
  if (c) return c;
  let p = pending.get(name);
  if (!p) {
    p = loader.loadAsync(res(`assets/models/${name}.glb`)).then((g) => {
      const root = g.scene;
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = true;
        m.receiveShadow = true;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mt of mats) {
          const s = mt as THREE.MeshStandardMaterial;
          // サイコロ(Blender で作った物)は金属の質感をそのまま使う
          if (!name.startsWith('die_')) s.metalness = Math.min(s.metalness ?? 0, 0.35);
          // 葉っぱ(透明テクスチャ)は切り抜きにして両面描画
          if (s.map && (s.transparent || s.alphaTest > 0 || /leaf|Material\.001/i.test(s.name))) {
            s.transparent = false; s.alphaTest = 0.5; s.side = THREE.DoubleSide;
          }
        }
      });
      cache.set(name, root);
      return root;
    });
    pending.set(name, p);
  }
  return p;
}

export async function preload(names: string[], onProgress?: (k: number) => void) {
  let done = 0;
  await Promise.all(names.map(async (n) => {
    try { await loadModel(n); } catch (e) { console.warn('model', n, e); }
    onProgress?.(++done / names.length);
  }));
}

// 読み込み済みのモデルを複製(ジオメトリ・マテリアルは共有)
export function model(name: string): THREE.Object3D {
  const c = cache.get(name);
  if (!c) {
    const g = new THREE.Group();
    g.name = 'missing:' + name;
    return g;
  }
  return c.clone(true);
}
// マテリアルも複製(色を変えたいとき)
export function modelOwn(name: string): THREE.Object3D {
  const o = model(name);
  o.traverse((x) => {
    const m = x as THREE.Mesh;
    if (m.isMesh) m.material = Array.isArray(m.material) ? m.material.map((t) => t.clone()) : m.material.clone();
  });
  return o;
}
export function firstMesh(o: THREE.Object3D): THREE.Mesh | null {
  let r: THREE.Mesh | null = null;
  o.traverse((x) => { if (!r && (x as THREE.Mesh).isMesh) r = x as THREE.Mesh; });
  return r;
}

export const MODEL_NAMES = [
  'bakery', 'wizardshop', 'windmill', 'blacksmith', 'statue', 'fence1', 'fence2', 'cauldron', 'anvil', 'cake', 'pie', 'terrain',
  'tree1', 'tree2', 'tree3', 'sakura', 'rock1', 'rock2', 'rock3', 'rock4', 'rock5', 'rock6', 'trunk1', 'trunk2',
  'grass', 'plant', 'daisy', 'rose', 'bellflower', 'anthurium',
  'coin_gold', 'coin_silver', 'chest', 'chest_open', 'chest2', 'potion_red', 'potion_green', 'potion_blue', 'necklace',
  'bones', 'scroll', 'scroll_open', 'goldbar', 'book2', 'jewel1', 'jewel2', 'jewel3', 'jewel4', 'jewel5',
  'barrel', 'crate', 'crate2', 'table', 'jar', 'candles', 'teapot',
  'd4', 'd6', 'd8', 'd12', 'd20', 'star',
];
