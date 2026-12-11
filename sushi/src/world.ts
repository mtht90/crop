// 3D の舞台(カウンター・ベルト・ゴミ箱・お客さん)と、モデルの読み込み
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { NETA } from './neta';

export const BELT_START = -15; // 寿司が出てくる奥の位置
export const BELT_END = 1.5; // ここを越えたら「流した」
export const SEAT_X = 1.5; // お客さんの座る位置(左右)
export const SEAT_Z = 0.35;
export const TRASH_POS = new THREE.Vector3(0, 0, 2.05);

export const PETS = ['cat', 'dog', 'bunny', 'panda', 'penguin', 'fox', 'koala', 'pig', 'chick', 'polar', 'monkey', 'tiger'];

export interface Assets {
  neta: Map<string, THREE.Object3D>;
  pets: Map<string, GLTF>;
  plate: THREE.Object3D;
  trash: THREE.Object3D;
  stool: THREE.Object3D;
  conveyor: THREE.Object3D;
  soy: THREE.Object3D;
  icons: Map<string, string>;
  star: THREE.Texture;
}

const loader = new GLTFLoader();

// .gltf.json(scripts/glb-to-json.mjs で作る、データ埋め込みの glTF)を読む。
// data: URI を fetch できない置き場所があるので、自分で GLB に組み直してから渡す
async function loadModel(url: string): Promise<GLTF> {
  if (!url.endsWith('.gltf.json')) return loader.loadAsync(url);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const json = await res.json();
  let bin = new Uint8Array(0);
  const uri: string | undefined = json.buffers?.[0]?.uri;
  if (uri?.startsWith('data:')) {
    const b64 = atob(uri.slice(uri.indexOf(',') + 1));
    bin = new Uint8Array(b64.length);
    for (let i = 0; i < b64.length; i++) bin[i] = b64.charCodeAt(i);
    delete json.buffers[0].uri;
  }
  const jsonBytes = new TextEncoder().encode(JSON.stringify(json));
  const jsonLen = (jsonBytes.length + 3) & ~3;
  const binLen = (bin.length + 3) & ~3;
  const total = 12 + 8 + jsonLen + (bin.length ? 8 + binLen : 0);
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jsonLen, true);
  dv.setUint32(16, 0x4e4f534a, true);
  out.fill(0x20, 20, 20 + jsonLen);
  out.set(jsonBytes, 20);
  if (bin.length) {
    const o = 20 + jsonLen;
    dv.setUint32(o, binLen, true);
    dv.setUint32(o + 4, 0x004e4942, true);
    out.set(bin, o + 8);
  }
  return loader.parseAsync(out.buffer, url.slice(0, url.lastIndexOf('/') + 1));
}

function fitHeight(obj: THREE.Object3D, h: number): void {
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  obj.scale.multiplyScalar(h / Math.max(size.y, 1e-6));
}

function fitWidth(obj: THREE.Object3D, w: number): void {
  const box = new THREE.Box3().setFromObject(obj);
  const size = box.getSize(new THREE.Vector3());
  obj.scale.multiplyScalar(w / Math.max(size.x, size.z, 1e-6));
}

// 原点を底面の中心にそろえた入れ物で包む
function grounded(obj: THREE.Object3D): THREE.Group {
  const g = new THREE.Group();
  const box = new THREE.Box3().setFromObject(obj);
  const c = box.getCenter(new THREE.Vector3());
  obj.position.sub(new THREE.Vector3(c.x, box.min.y, c.z));
  g.add(obj);
  return g;
}

export async function loadAssets(base: string, onProgress: (p: number) => void): Promise<Assets> {
  const files = [
    'models/neta.glb',
    'models/kenney/food/plate.glb',
    'models/kenney/food/soy.glb',
    'models/kenney/furniture/trashcan.glb',
    'models/kenney/furniture/stoolBar.glb',
    'models/kenney/factory/conveyor-stripe.glb',
    ...PETS.map((p) => `models/kenney/pets/animal-${p}.glb`),
  ];
  let done = 0;
  const loaded = await Promise.all(
    files.map(async (f) => {
      const g = await loadModel(base + f);
      done++;
      onProgress(done / files.length);
      return [f, g] as const;
    }),
  );
  const byFile = new Map(loaded);
  const get = (f: string) => byFile.get(f)!;

  // ネタ: 皿に乗る大きさ(横幅 0.62)にそろえる
  const neta = new Map<string, THREE.Object3D>();
  const netaRoot = get('models/neta.glb').scene;
  for (const n of NETA) {
    const src = netaRoot.getObjectByName(n.key);
    if (!src) throw new Error('ネタが見つかりません: ' + n.key);
    const o = src.clone();
    o.position.set(0, 0, 0);
    // 握りは縦長なので、ベルトの流れに対して横向きに置く
    const box = new THREE.Box3().setFromObject(o);
    const s = box.getSize(new THREE.Vector3());
    if (s.z > s.x * 1.3) o.rotation.y = Math.PI / 2;
    fitWidth(o, n.key === 'temaki' ? 0.56 : 0.74);
    o.traverse((m) => {
      if ((m as THREE.Mesh).isMesh) m.castShadow = true;
    });
    neta.set(n.key, grounded(o));
  }

  const plate = grounded(get('models/kenney/food/plate.glb').scene);
  fitWidth(plate, 1.05);
  const soy = grounded(get('models/kenney/food/soy.glb').scene);
  fitWidth(soy, 0.42);
  const trash = grounded(get('models/kenney/furniture/trashcan.glb').scene);
  fitHeight(trash, 0.95);
  const stool = grounded(get('models/kenney/furniture/stoolBar.glb').scene);
  fitHeight(stool, 0.75);
  const conveyor = grounded(get('models/kenney/factory/conveyor-stripe.glb').scene);

  const pets = new Map<string, GLTF>();
  for (const p of PETS) pets.set(p, get(`models/kenney/pets/animal-${p}.glb`));

  const star = await new THREE.TextureLoader().loadAsync(base + 'img/star.png');
  star.colorSpace = THREE.SRGBColorSpace;

  return { neta, pets, plate, trash, stool, conveyor, soy, icons: makeIcons(neta), star };
}

// 吹き出し用のネタ画像を、実際のモデルから描いて作る
function makeIcons(neta: Map<string, THREE.Object3D>): Map<string, string> {
  const size = 160;
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(size, size);
  r.outputColorSpace = THREE.SRGBColorSpace;
  const icons = new Map<string, string>();
  for (const [key, obj] of neta) {
    const s = new THREE.Scene();
    s.add(new THREE.HemisphereLight(0xffffff, 0x8a7060, 2.4));
    const d = new THREE.DirectionalLight(0xffffff, 2.2);
    d.position.set(2, 5, 4);
    s.add(d);
    const o = obj.clone();
    s.add(o);
    const box = new THREE.Box3().setFromObject(o);
    const c = box.getCenter(new THREE.Vector3());
    const len = box.getSize(new THREE.Vector3()).length();
    const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 100);
    cam.position.copy(c).add(new THREE.Vector3(0, 0.75, 1).normalize().multiplyScalar(len * 1.75));
    cam.lookAt(c);
    r.render(s, cam);
    icons.set(key, r.domElement.toDataURL('image/png'));
  }
  r.dispose();
  return icons;
}

export function clonePet(gltf: GLTF): { root: THREE.Object3D; mixer: THREE.AnimationMixer; clips: Map<string, THREE.AnimationClip> } {
  const root = skeletonClone(gltf.scene);
  root.traverse((m) => {
    if ((m as THREE.Mesh).isMesh) m.castShadow = true;
  });
  const holder = grounded(root);
  fitHeight(holder, 1.15);
  const mixer = new THREE.AnimationMixer(root);
  const clips = new Map(gltf.animations.map((a) => [a.name, a]));
  return { root: holder, mixer, clips };
}

// 床の板目をキャンバスで描く
function woodTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 8; i++) {
    const l = 52 + ((i * 37) % 9);
    g.fillStyle = `hsl(28 45% ${l}%)`;
    g.fillRect(0, i * 32, 256, 32);
    g.fillStyle = 'rgba(70,40,20,.35)';
    g.fillRect(0, i * 32 + 31, 256, 1);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 6);
  return t;
}

export interface Stage {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  beltTiles: THREE.Object3D[];
  trash: THREE.Object3D;
  ring: THREE.Mesh;
}

export function buildStage(canvas: HTMLCanvasElement, a: Assets): Stage {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x3a2418);
  scene.fog = new THREE.Fog(0x3a2418, 11, 21);

  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 60);
  camera.position.set(0, 5.6, 4.3);
  camera.lookAt(0, 0, -2.4);

  scene.add(new THREE.HemisphereLight(0xfff3e0, 0x5a3b28, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(3, 8, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera;
  sc.left = -4;
  sc.right = 4;
  sc.top = 6;
  sc.bottom = -10;
  sc.far = 30;
  scene.add(sun);

  // 床とカウンター
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 30, 14, 30), new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.85 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, -0.02, -6);
  floor.receiveShadow = true;
  scene.add(floor);

  // ベルト: Kenney のコンベアを縦に並べる
  const tileBox = new THREE.Box3().setFromObject(a.conveyor);
  const ts = tileBox.getSize(new THREE.Vector3());
  const along = Math.max(ts.x, ts.z);
  const scale = 1.35 / Math.min(ts.x, ts.z);
  const step = along * scale;
  const beltTiles: THREE.Object3D[] = [];
  for (let z = BELT_END + 0.6; z > BELT_START - 3; z -= step) {
    const t = a.conveyor.clone();
    t.scale.setScalar(scale);
    if (ts.x > ts.z) t.rotation.y = Math.PI / 2;
    t.position.set(0, 0, z);
    t.traverse((m) => {
      if ((m as THREE.Mesh).isMesh) m.receiveShadow = true;
    });
    scene.add(t);
    beltTiles.push(t);
  }
  const beltTop = new THREE.Box3().setFromObject(beltTiles[0]).max.y;
  scene.userData.beltTop = beltTop;

  // 左右の椅子、手前のゴミ箱、しょうゆ差し
  for (const side of [-1, 1]) {
    const s = a.stool.clone();
    s.position.set(side * (SEAT_X + 0.1), 0, SEAT_Z);
    scene.add(s);
    const soy = a.soy.clone();
    soy.position.set(side * 1.0, 0, -0.9);
    scene.add(soy);
  }
  const trash = a.trash.clone();
  trash.position.copy(TRASH_POS);
  trash.traverse((m) => {
    if ((m as THREE.Mesh).isMesh) m.castShadow = true;
  });
  scene.add(trash);

  // いま操作する皿の下に出す輪
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.58, 0.7, 40),
    new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: 0.9, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.visible = false;
  scene.add(ring);

  return { scene, camera, renderer, beltTiles, trash, ring };
}

// 縦長の画面でも左右のお客さんが入るように、視野の広さを決める
export function fitCamera(st: Stage, w: number, h: number): void {
  const aspect = w / h;
  st.camera.aspect = aspect;
  const dist = st.camera.position.distanceTo(new THREE.Vector3(0, 0.6, SEAT_Z));
  const halfW = SEAT_X + 0.8;
  const vFov = 2 * Math.atan(halfW / dist / aspect);
  st.camera.fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(vFov), 50, 82);
  st.camera.updateProjectionMatrix();
  st.renderer.setSize(w, h, false);
}
