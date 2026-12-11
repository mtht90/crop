// 3D の舞台(カウンター・ベルト・ゴミ箱・お客さん)と、モデルの読み込み
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { NETA } from './neta';

// 舞台(scripts/build_stage.py)と合わせる値。カウンターの天板が y=0、床が y=-1
export const BELT_START = -11.9; // 寿司が出てくる位置(奥ののれんの向こう)
export const BELT_END = 2.25; // レーンの手前の端
export const BELT_Y = 0.04; // ベルトの上面
export const SEAT_X = 2.05; // お客さんの座る位置(左右)
export const SEAT_Y = -0.3; // 椅子の座面
export const SEAT_Z = -0.3;
export const SEATS_BACK = [-2.9, -5.6, -8.4]; // 奥の席(にぎやかし)
export const SERVE_X = 1.25; // お客さんの前のカウンター
// さばける範囲: 席の少し奥から、レーンのいちばん手前まで
export const JUDGE_FAR = SEAT_Z - 0.55;
export const JUDGE_NEAR = BELT_END - 0.05;
export const JUDGE_Z = (JUDGE_FAR + JUDGE_NEAR) / 2;
export const JUDGE_W = (JUDGE_NEAR - JUDGE_FAR) / 2;
export const TRASH_POS = new THREE.Vector3(0, 0.2, 2.95); // 手前の桶

export const PETS = ['cat', 'dog', 'bunny', 'panda', 'penguin', 'fox', 'koala', 'pig', 'chick', 'polar', 'monkey', 'tiger'];

export interface Assets {
  neta: Map<string, THREE.Object3D>;
  pets: Map<string, GLTF>;
  plate: THREE.Object3D;
  stage: THREE.Object3D;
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

// 巻物は具(きゅうり・たくあん・サーモン)やのりの色が明るい店内だと飛んで見えにくいので、色を濃くする
const MAKI = new Set(['kappa', 'oshinko', 'salmonmaki', 'salmonroll', 'hanaroll', 'kyuriroll', 'temaki']);

function makiMaterial(root: THREE.Object3D): THREE.Material | null {
  let base: THREE.MeshStandardMaterial | null = null;
  root.traverse((m) => {
    const mesh = m as THREE.Mesh;
    if (mesh.isMesh && !base) base = mesh.material as THREE.MeshStandardMaterial;
  });
  if (!base) return null;
  const mat = (base as THREE.MeshStandardMaterial).clone();
  mat.emissive.setRGB(0, 0, 0);
  mat.emissiveMap = null;
  mat.envMapIntensity = 0.4;
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      {
        float l = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        // 彩度を上げる
        diffuseColor.rgb = clamp(mix(vec3(l), diffuseColor.rgb, 2.0), 0.0, 1.0);
        // 暗い色(のり)はもっと暗く、白(しゃり)は少しだけ落とす
        diffuseColor.rgb *= mix(0.5, 0.9, smoothstep(0.08, 0.5, l));
      }`,
    );
  };
  mat.customProgramCacheKey = () => 'maki';
  return mat;
}

export async function loadAssets(base: string, onProgress: (p: number) => void): Promise<Assets> {
  const files = [
    'models/neta.glb',
    'models/kenney/food/plate.glb',
    'models/stage.glb',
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
  const makiMat = makiMaterial(netaRoot);
  for (const n of NETA) {
    const src = netaRoot.getObjectByName(n.key);
    if (!src) throw new Error('ネタが見つかりません: ' + n.key);
    const o = src.clone();
    o.position.set(0, 0, 0);
    // 握りは縦長なので、ベルトの流れに対して横向きに置く
    const box = new THREE.Box3().setFromObject(o);
    const s = box.getSize(new THREE.Vector3());
    if (s.z > s.x * 1.3) o.rotation.y = Math.PI / 2;
    if (n.key === 'temaki') {
      // 手巻きは立てると後ろの皿が隠れるので、横に寝かせて、口を少し手前に向ける
      o.rotation.set(0, -0.6, -1.3, 'YXZ');
    }
    fitWidth(o, n.key === 'temaki' ? 0.8 : 0.74);
    o.traverse((m) => {
      const mesh = m as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      if (MAKI.has(n.key) && makiMat) mesh.material = makiMat;
    });
    neta.set(n.key, grounded(o));
  }

  const plate = grounded(get('models/kenney/food/plate.glb').scene);
  fitWidth(plate, 1.05);
  const stage = get('models/stage.glb').scene;

  const pets = new Map<string, GLTF>();
  for (const p of PETS) pets.set(p, get(`models/kenney/pets/animal-${p}.glb`));

  const star = await new THREE.TextureLoader().loadAsync(base + 'img/star.png');
  star.colorSpace = THREE.SRGBColorSpace;

  return { neta, pets, plate, stage, icons: makeIcons(neta), star };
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

export interface Stage {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  belt: THREE.Texture | null;
  ring: THREE.Mesh;
  zone: THREE.Mesh;
  extras: THREE.AnimationMixer[];
}

export function buildStage(canvas: HTMLCanvasElement, a: Assets): Stage {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xf1e3c8);
  // 金属や器に映り込む、明るい部屋の光
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;

  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 60);
  camera.position.set(0, 2.6, 3.2);
  camera.lookAt(0, -1.0, -3.2);

  scene.add(new THREE.HemisphereLight(0xfff6e6, 0x8a6a4a, 1.3));
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.0);
  sun.position.set(2.5, 7, 3);
  sun.target.position.set(0, 0, -2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0005;
  const sc = sun.shadow.camera;
  sc.left = -4;
  sc.right = 4;
  sc.top = 8;
  sc.bottom = -6;
  sc.far = 30;
  scene.add(sun, sun.target);
  // ちょうちんのあたりを少し暖かく
  const warm = new THREE.PointLight(0xffb070, 6, 9, 1.6);
  warm.position.set(0, 2.2, -8.5);
  scene.add(warm);

  // Blender で作った店
  const stage = a.stage;
  let belt: THREE.Texture | null = null;
  stage.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.receiveShadow = true;
    const name = (m.material as THREE.Material).name;
    if (!/floor|ceiling|plaster|shoji|noren|sign|menu|kitchen/.test(name)) m.castShadow = true;
    if (o.name === 'BeltTop' || o.parent?.name === 'BeltTop') {
      const mat = m.material as THREE.MeshStandardMaterial;
      belt = mat.map;
      m.castShadow = false;
    }
  });
  scene.add(stage);

  // 奥の席にもお客さん(にぎやかし)
  const extras: THREE.AnimationMixer[] = [];
  let k = 0;
  for (const z of SEATS_BACK) {
    for (const side of [-1, 1]) {
      const pet = PETS[(k * 5 + 3) % PETS.length];
      k++;
      const { root, mixer, clips } = clonePet(a.pets.get(pet)!);
      root.position.set(side * SEAT_X, SEAT_Y, z);
      root.rotation.y = side < 0 ? 0.6 : -0.6;
      const clip = clips.get(k % 3 === 0 ? 'eat' : 'idle');
      if (clip) {
        const act = mixer.clipAction(clip);
        act.play();
        act.time = Math.random() * clip.duration;
      }
      scene.add(root);
      extras.push(mixer);
    }
  }

  // さばく位置の目印(ベルトの上)
  const zone = new THREE.Mesh(
    new THREE.PlaneGeometry(1.72, JUDGE_W * 2),
    new THREE.MeshBasicMaterial({ color: 0xffc02e, transparent: true, opacity: 0.4, depthWrite: false }),
  );
  zone.rotation.x = -Math.PI / 2;
  zone.position.set(0, BELT_Y + 0.006, JUDGE_Z);
  zone.renderOrder = 1;
  scene.add(zone);

  // いま操作する皿の下に出す輪
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.58, 0.7, 40),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.visible = false;
  ring.renderOrder = 2;
  scene.add(ring);

  return { scene, camera, renderer, belt, ring, zone, extras };
}

// 縦長の画面でも左右のお客さんが入るように視野の広さを決める。横長(PC)では縦の見え方をスマホとそろえる
export function fitCamera(st: Stage, w: number, h: number): void {
  const aspect = w / h;
  st.camera.aspect = aspect;
  // 縦長(スマホ)は視野を広くして遠近を強く、手前を大きく。横長(PC)ほど狭める
  st.camera.fov = THREE.MathUtils.clamp(96 - (aspect - 0.46) * 40, 68, 96);
  st.camera.updateProjectionMatrix();
  st.renderer.setSize(w, h, false);
}
