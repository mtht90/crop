import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { GroundedSkybox } from 'three/addons/objects/GroundedSkybox.js';

// 卓・部屋・照明・カメラ

export const TABLE_Y = 0.76; // フェルトの高さ

/** 卓の種類: ババ抜きは楕円、ポーカーは長円、ブラックジャックは半月形(どれも Blender で作ったもの) */
export type TableKind = 'oval' | 'stadium' | 'halfmoon';
export interface SeatPos {
  pos: THREE.Vector3;
  yaw: number;
}
const me = { pos: new THREE.Vector3(0, 0, 1.2), yaw: Math.PI };
/** 席: 0 = あなた(手前)、1 = 左、2 = 正面、3 = 右。卓の縁から椅子まで 0.35m ほど */
export const SEATS: Record<TableKind, SeatPos[]> = {
  oval: [me, { pos: new THREE.Vector3(-1.32, 0, 0), yaw: Math.PI / 2 }, { pos: new THREE.Vector3(0, 0, -1.11), yaw: 0 }, { pos: new THREE.Vector3(1.32, 0, 0), yaw: -Math.PI / 2 }],
  // 半月形: 正面(2)がディーラー。左右の客は弧に沿って少し手前に、卓の中心を向いて座る
  halfmoon: [me, { pos: new THREE.Vector3(-1.3, 0, -0.12), yaw: 1.68 }, { pos: new THREE.Vector3(0, 0, -1.08), yaw: 0 }, { pos: new THREE.Vector3(1.3, 0, -0.12), yaw: -1.68 }],
  stadium: [me, { pos: new THREE.Vector3(-1.38, 0, 0), yaw: Math.PI / 2 }, { pos: new THREE.Vector3(0, 0, -1.05), yaw: 0 }, { pos: new THREE.Vector3(1.38, 0, 0), yaw: -Math.PI / 2 }],
};

/** 読み込んだバイト数(画面の進み具合に使う) */
export const progress = { loaded: new Map<string, number>(), total: 0 };
export function loadedMB() {
  let s = 0;
  for (const v of progress.loaded.values()) s += v;
  return s / 1e6;
}

/** いま読み込み中のもの(固まったときに画面へ出す) */
export const pending = new Set<string>();
export async function track<T>(name: string, p: Promise<T>): Promise<T> {
  pending.add(name);
  try {
    return await p;
  } finally {
    pending.delete(name);
  }
}

/** base64 の文字列をバイト列に戻す */
function fromBase64(b64: string): Uint8Array {
  const f = (Uint8Array as unknown as { fromBase64?: (s: string) => Uint8Array }).fromBase64;
  if (f) return f(b64);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** glTF の JSON とバイナリから、メモリ上で GLB を組み立てる */
function makeGlb(json: unknown, bin: Uint8Array): ArrayBuffer {
  const enc = new TextEncoder().encode(JSON.stringify(json));
  const jlen = Math.ceil(enc.length / 4) * 4;
  const blen = Math.ceil(bin.length / 4) * 4;
  const total = 12 + 8 + jlen + 8 + blen;
  const buf = new ArrayBuffer(total);
  const dv = new DataView(buf);
  const u8 = new Uint8Array(buf);
  dv.setUint32(0, 0x46546c67, true);
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jlen, true);
  dv.setUint32(16, 0x4e4f534a, true);
  u8.set(enc, 20);
  u8.fill(0x20, 20 + enc.length, 20 + jlen);
  dv.setUint32(20 + jlen, blen, true);
  dv.setUint32(24 + jlen, 0x004e4942, true);
  u8.set(bin, 28 + jlen);
  return buf;
}

/**
 * gen/ の .json(glTF。バイナリは base64 で中に入っている)を読む。
 * data: の URL は Safari で読めないことがあるので、ここで自分で戻して GLB にしてから渡す。
 * 画像は gen/img/ のふつうのファイル。
 */
export async function loadGltf(url: string, loader = new GLTFLoader()): Promise<GLTF> {
  const text = await new Promise<string>((resolve, reject) => {
    const fl = new THREE.FileLoader();
    fl.load(url, (d) => resolve(d as string), (e) => progress.loaded.set(url, e.loaded), reject);
  });
  const js = JSON.parse(text);
  const b = js.buffers?.[0];
  let bin: Uint8Array = new Uint8Array(0);
  if (b?.uri?.startsWith('data:')) {
    bin = fromBase64(b.uri.slice(b.uri.indexOf(',') + 1));
    delete b.uri;
    b.byteLength = bin.length;
  }
  return loader.parseAsync(makeGlb(js, bin), 'gen/');
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly eye = new THREE.Vector3(0, 1.2, 1.0);
  yaw = 0;
  pitch = -0.36;
  private readonly mobile = matchMedia('(pointer: coarse)').matches;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.mobile ? 1.5 : 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.02, 60);
    this.camera.position.copy(this.eye);
    this.applyLook();
  }

  resize() {
    const c = this.renderer.domElement;
    const w = c.clientWidth, h = c.clientHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // 縦長の画面では横が狭くなるので、視野を広げる
    this.baseFov = w / h < 1 ? 78 : 62;
    this.camera.fov = this.baseFov * this.zoom;
    this.camera.updateProjectionMatrix();
  }

  private baseFov = 62;
  private zoom = 1;
  /** 少し寄って見る(1 = ふつう)。なめらかに変える */
  setZoom(z: number, dt: number) {
    if (Math.abs(z - this.zoom) < 0.001) return;
    this.zoom += (z - this.zoom) * Math.min(1, dt * 2.5);
    this.camera.fov = this.baseFov * this.zoom;
    this.camera.updateProjectionMatrix();
  }

  applyLook() {
    this.pitch = THREE.MathUtils.clamp(this.pitch, -1.15, 0.45);
    this.yaw = THREE.MathUtils.clamp(this.yaw, -1.75, 1.75);
    this.camera.quaternion.setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
  }

  async build() {
    const s = this.scene;
    // 部屋の360°写真(背景と映り込み)
    const room = await track('部屋の写真', new THREE.TextureLoader().loadAsync('assets/room.jpg'));
    room.mapping = THREE.EquirectangularReflectionMapping;
    room.colorSpace = THREE.SRGBColorSpace;
    // 写真を床に投影したドーム(足元が黒く抜けないように)
    const blur = await track('背景', new THREE.TextureLoader().loadAsync('assets/room_blur.jpg'));
    blur.mapping = THREE.EquirectangularReflectionMapping;
    blur.colorSpace = THREE.SRGBColorSpace;
    const sky = new GroundedSkybox(blur, 1.7, 14, 64);
    sky.position.y = 1.7 - 0.001;
    sky.rotation.y = Math.PI / 3;
    const skyMat = sky.material as THREE.MeshBasicMaterial;
    skyMat.color.setScalar(0.42);
    s.add(sky);
    s.background = new THREE.Color(0x000000);
    s.environment = room;
    s.environmentIntensity = 0.55;
    s.environmentRotation.y = Math.PI / 3;

    // 床: 影だけを受ける透明な板
    const floor = new THREE.Mesh(new THREE.CircleGeometry(4, 48), new THREE.ShadowMaterial({ opacity: 0.45 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.002;
    floor.receiveShadow = true;
    s.add(floor);

    // 照明: シャンデリアからの暖かい光
    const spot = new THREE.SpotLight(0xffe2b8, 38, 6, 0.75, 0.55, 1.6);
    spot.position.set(0, 2.25, 0.05);
    spot.target.position.set(0, TABLE_Y, 0);
    spot.castShadow = true;
    spot.shadow.mapSize.set(this.mobile ? 1024 : 2048, this.mobile ? 1024 : 2048);
    spot.shadow.bias = -0.0004;
    spot.shadow.normalBias = 0.01;
    s.add(spot, spot.target);
    const bulbs = new THREE.PointLight(0xffc98a, 3.5, 5, 1.8);
    bulbs.position.set(0, 1.85, 0);
    s.add(bulbs);
    s.add(new THREE.HemisphereLight(0xfff1dc, 0x2a1210, 0.35));

    for (const kind of ['oval', 'stadium', 'halfmoon'] as TableKind[]) {
      const table = await track('卓', loadGltf(`gen/table_${kind}.json`));
      table.scene.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      table.scene.visible = kind === this.table;
      this.tables[kind] = table.scene;
      s.add(table.scene);
    }
    const chand = await track('シャンデリア', loadGltf('gen/Chandelier_02.json'));
    chand.scene.position.set(0, 2.0, 0);
    chand.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        // 笠を内側から光らせる
        const mat = m.material as THREE.MeshStandardMaterial;
        if (mat && 'emissive' in mat) {
          mat.emissive = new THREE.Color(0xffd7a0);
          mat.emissiveIntensity = 0.35;
        }
      }
    });
    s.add(chand.scene);
  }

  table: TableKind = 'oval';
  private tables: Partial<Record<TableKind, THREE.Object3D>> = {};
  private chairs: THREE.Object3D[] = [];

  /** 卓を替え、椅子を並べ直す */
  useTable(kind: TableKind) {
    this.table = kind;
    for (const [k, o] of Object.entries(this.tables)) o.visible = k === kind;
    SEATS[kind].slice(1).forEach((st, i) => {
      const c = this.chairs[i];
      if (!c) return;
      c.position.copy(st.pos);
      c.rotation.y = st.yaw;
    });
  }

  async addChairs() {
    const chair = await track('椅子', loadGltf('gen/GreenChair_01.json'));
    chair.scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    for (let i = 0; i < 3; i++) {
      const c = chair.scene.clone();
      this.chairs.push(c);
      this.scene.add(c);
    }
    this.useTable(this.table);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
