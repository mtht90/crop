import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { DIP, HALF, KEYS, PIVOT } from './layout.ts';
import parts from './piano.json' with { type: 'json' };

export type Assets = { meshes: Map<string, THREE.Mesh[]>; tex: Record<'big' | 'keys' | 'floorAo' | 'floor' | 'floorRough' | 'floorNor' | 'spruce' | 'hall', THREE.Texture> };

/** 形と模様を読み込む */
export async function loadAssets(progress: (r: number) => void): Promise<Assets> {
  const files = {
    big: 'model/ao_big.jpg', keys: 'model/ao_keys.jpg', floorAo: 'model/ao_floor.jpg',
    floor: 'tex/floor.jpg', floorRough: 'tex/floor_rough.jpg', floorNor: 'tex/floor_nor.jpg', spruce: 'tex/spruce.jpg', hall: 'tex/hall.jpg',
  };
  let done = 0;
  const tick = <T,>(v: T) => { progress(++done / 9); return v; };
  const tl = new THREE.TextureLoader();
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [bytes, ...images] = await Promise.all([
    import('./piano.glb?inline').then((m) => Uint8Array.from(atob(m.default.slice(m.default.indexOf(',') + 1)), (c) => c.charCodeAt(0)).buffer).then(tick),
    ...Object.values(files).map((f) => tl.loadAsync(`./${f}`).then(tick)),
  ]);
  const gltf = await loader.parseAsync(bytes as ArrayBuffer, '');
  const tex = Object.fromEntries(Object.keys(files).map((k, i) => [k, images[i] as THREE.Texture])) as Assets['tex'];
  for (const k of ['big', 'keys', 'floorAo'] as const) { tex[k].flipY = k === 'floorAo'; tex[k].channel = k === 'floorAo' ? 0 : 1; tex[k].colorSpace = THREE.SRGBColorSpace; tex[k].anisotropy = 4; }
  for (const k of ['floor', 'floorRough', 'floorNor', 'spruce'] as const) { tex[k].wrapS = tex[k].wrapT = THREE.RepeatWrapping; tex[k].anisotropy = 8; }
  tex.floor.colorSpace = tex.spruce.colorSpace = THREE.SRGBColorSpace;

  const meshes = new Map<string, THREE.Mesh[]>();
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    // 圧縮のために縮めてある座標を、もとの大きさ(cm)に戻しておく
    const g = o.geometry as THREE.BufferGeometry;
    for (const name of ['position', 'normal']) {
      const a = g.getAttribute(name);
      const f = new Float32Array(a.count * 3);
      for (let i = 0; i < a.count; i++) f.set([a.getX(i), a.getY(i), a.getZ(i)], i * 3);
      g.setAttribute(name, new THREE.BufferAttribute(f, 3));
    }
    const shade = g.getAttribute('color');
    if (shade) { // 細い部品は、焼き込んだ影が強く出すぎるのでやわらげる
      const f = new Float32Array(shade.count * 3);
      for (let i = 0; i < shade.count; i++) f.fill(0.42 + 0.58 * Math.sqrt(shade.getX(i)), i * 3, i * 3 + 3);
      g.setAttribute('color', new THREE.BufferAttribute(f, 3));
    }
    g.applyMatrix4(o.matrixWorld);
    let root: THREE.Object3D = o;
    while (root.parent && root.parent !== gltf.scene) root = root.parent;
    const m = new THREE.Mesh(g, o.material);
    m.name = (o.material as THREE.Material).name;
    (meshes.get(root.name) ?? meshes.set(root.name, []).get(root.name)!).push(m);
  });
  return { meshes, tex };
}

type Mats = Record<string, THREE.Material>;

function materials(a: Assets): (group: 'big' | 'keys' | 'vertex') => Mats {
  // うっすらした塗装のざらつき(鉄骨の金色)
  const grain = (() => {
    const n = 128;
    const d = new Uint8Array(n * n * 4);
    for (let i = 0; i < n * n; i++) { const v = 118 + Math.random() * 20; d.set([v, 118 + Math.random() * 20, 255, 255], i * 4); }
    const t = new THREE.DataTexture(d, n, n);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(26, 26); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
    return t;
  })();
  const wood = a.tex.spruce.clone(); // 響板の木目は、低音側の奥から高音側の手前へ斜めに走る
  wood.repeat.set(1.5, 1.5); wood.rotation = 0.72; wood.needsUpdate = true;
  const maple = a.tex.spruce.clone(); maple.repeat.set(3, 3); maple.needsUpdate = true;
  return (group) => {
    const ao = group === 'vertex' ? {} : { aoMap: a.tex[group], aoMapIntensity: 1 };
    const P = (o: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial({ ...ao, vertexColors: group === 'vertex', ...o });
    const metal = (color: number, roughness: number, o: THREE.MeshPhysicalMaterialParameters = {}) => P({ color, metalness: 1, roughness, ...o });
    return {
      lacquer: P({ color: 0x030303, roughness: 0.045, ior: 1.56, envMapIntensity: 1.25 }),
      ivory: P({ color: 0xefe9dc, roughness: 0.24, clearcoat: 0.5, clearcoatRoughness: 0.08 }),
      ebony: P({ color: 0x080808, roughness: 0.34, clearcoat: 0.25, clearcoatRoughness: 0.22 }),
      keywood: P({ color: 0xc9a877, map: maple, roughness: 0.75 }),
      plate: P({ color: 0xc08c3c, metalness: 0.78, roughness: 0.36, normalMap: group === 'vertex' ? null : grain, normalScale: new THREE.Vector2(0.55, 0.55), clearcoat: 0.35, clearcoatRoughness: 0.2 }),
      brass: metal(0xe2b566, 0.16), gilt: P({ color: 0xe3b65f, metalness: 1, roughness: 0.28, vertexColors: false }),
      copper: metal(0xb8683e, 0.34), steel: metal(0xd9d9da, 0.2),
      spruce: P({ color: 0xdb9443, map: wood, roughness: 0.42, clearcoat: 0.5, clearcoatRoughness: 0.18 }),
      maple: P({ color: 0xc99b62, map: group === 'vertex' ? null : maple, roughness: 0.5 }),
      feltred: P({ color: 0x3d060d, roughness: 1, sheen: 0.15, sheenColor: new THREE.Color(0x6a1a24), sheenRoughness: 0.7 }),
      feltwhite: P({ color: 0xd9d4c6, roughness: 1, sheen: 0.4, sheenColor: new THREE.Color(0xffffff) }),
      leather: P({ color: 0x0b0a0a, roughness: 0.46, clearcoat: 0.12, clearcoatRoughness: 0.45 }),
      dark: P({ color: 0x0d0a08, roughness: 0.95 }), rubber: P({ color: 0x0a0a0a, roughness: 0.8 }),
    };
  };
}

/** 同じ部品をたくさん並べる。材質ごとの面が、1つの位置の表を共有する */
class Copies {
  readonly group = new THREE.Group();
  private meshes: THREE.InstancedMesh[] = [];
  constructor(src: THREE.Mesh[], mats: Mats, count: number, tinted: string[] = [], shadow = true) {
    for (const s of src) {
      const m = new THREE.InstancedMesh(s.geometry, mats[s.name], count);
      if (this.meshes.length) m.instanceMatrix = this.meshes[0].instanceMatrix;
      else m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.castShadow = shadow; m.receiveShadow = true;
      if (tinted.includes(s.name)) for (let i = 0; i < count; i++) m.setColorAt(i, new THREE.Color(1, 1, 1));
      this.meshes.push(m); this.group.add(m);
    }
  }
  set(i: number, m: THREE.Matrix4) { this.meshes[0].setMatrixAt(i, m); }
  tint(i: number, c: THREE.Color) { for (const m of this.meshes) if (m.instanceColor) m.setColorAt(i, c); }
  commit() {
    this.meshes[0].instanceMatrix.needsUpdate = true;
    for (const m of this.meshes) if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }
}

/** 黒い塗装に映り込む像。正面から見ると薄く、斜めから見るほど濃くなる */
const LACQUER = {
  name: 'LacquerMirror',
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, gain: { value: 1 } },
  vertexShader: /* glsl */`
    uniform mat4 textureMatrix;
    varying vec4 vUv; varying vec3 vW; varying vec3 vN;
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vW = (modelMatrix * vec4(position, 1.0)).xyz; vN = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */`
    uniform vec3 color; uniform sampler2D tDiffuse; uniform float gain;
    varying vec4 vUv; varying vec3 vW; varying vec3 vN;
    void main() {
      vec3 r = texture2DProj(tDiffuse, vUv).rgb;
      float c = abs(dot(normalize(cameraPosition - vW), normalize(vN)));
      float f = (0.055 + 0.945 * pow(1.0 - c, 5.0)) * gain;
      gl_FragColor = vec4(color + r * f, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

export interface Motion { press: Float32Array; hammer: Float32Array; pedal: number }

/** コンサートグランドピアノ。鍵盤・ハンマー・ダンパー・ペダルが演奏どおりに動く */
export class Piano {
  readonly group = new THREE.Group();
  readonly motion: Motion = { press: new Float32Array(88), hammer: new Float32Array(88), pedal: 0 };
  readonly tint: THREE.Color[] = Array.from({ length: 88 }, () => new THREE.Color(1, 1, 1));
  private keys: { set: Copies; pitches: number[] }[] = [];
  private dampers: { set: Copies; rows: { x: number; y: number; z: number; a: number; i: number }[] }[] = [];
  private hammers: Copies;
  private pedal = new THREE.Group();

  constructor(a: Assets, quality: { mirror: number; lid: boolean }) {
    const make = materials(a);
    const big = make('big');
    const keyM = make('keys');
    const vert = make('vertex');
    const get = (n: string) => a.meshes.get(n) ?? [];
    const still = (n: string, mats: Mats, cast = true, to: THREE.Object3D = this.group) => {
      for (const s of get(n)) {
        const m = new THREE.Mesh(s.geometry, mats[s.name]);
        m.castShadow = cast; m.receiveShadow = true;
        m.name = n;
        to.add(m);
      }
    };
    for (const n of ['body', 'lid', 'stand', 'bench', 'plate', 'board', 'pedal0', 'pedal1']) still(n, big);
    still('wires', vert, false);
    still('logo', vert, false);
    // 右のペダル(ダンパーペダル)だけは、奥の軸を中心に動かす
    this.pedal.position.set(0, -64.6, -24);
    const inner = new THREE.Group();
    inner.position.set(0, 64.6, 24);
    still('pedal2', big, true, inner);
    this.pedal.add(inner);
    this.group.add(this.pedal);

    for (const [name, pitches] of Object.entries(parts.keys as Record<string, number[]>)) {
      const set = new Copies(get(name), keyM, pitches.length, ['ivory', 'ebony']);
      this.keys.push({ set, pitches }); this.group.add(set.group);
    }
    for (let k = 0; k < 3; k++) {
      const rows = parts.damper.map(([x, y, z, r, type], i) => ({ x, y, z, a: r, i, type })).filter((d) => d.type === k);
      const set = new Copies(get(`damper${k}`), vert, rows.length);
      this.dampers.push({ set, rows }); this.group.add(set.group);
    }
    this.hammers = new Copies(get('hammer'), vert, 88, [], false);
    this.group.add(this.hammers.group);

    // 鍵盤蓋に、鍵盤と落ちてくるリボンが映る
    const h = 10.3;
    const face = new Reflector(new THREE.PlaneGeometry(HALF * 2, h), { textureWidth: quality.mirror, textureHeight: Math.round(quality.mirror / 2), multisample: 4, clipBias: 0.003, shader: LACQUER, color: 0x010101 });
    face.position.set(0, 7.25, -15.5);
    face.rotation.x = -Math.atan(1.05 / 10.3);
    this.group.add(face);
    this.mirrors.push(face);
    // 鏡に映りようのない部分は、鏡の絵を描くときだけ隠して軽くする
    const inside: THREE.Object3D[] = [];
    const outside: THREE.Object3D[] = [];
    const hide = (mirror: THREE.Mesh, list: THREE.Object3D[]) => {
      const draw = mirror.onBeforeRender;
      let count = 0;
      mirror.onBeforeRender = (...args) => {
        if (count++ % this.mirrorEvery) return;
        const was = list.map((o) => o.visible);
        for (const o of list) o.visible = false;
        draw.apply(mirror, args);
        list.forEach((o, i) => { o.visible = was[i]; });
      };
    };
    inside.push(...this.groups('plate', 'wires', 'board', 'lid', 'stand'), ...this.dampers.map((d) => d.set.group), this.hammers.group);
    outside.push(...this.groups('stand', 'bench', 'pedal0', 'pedal1'), this.pedal);
    hide(face, inside);
    if (quality.lid) { // 大屋根の裏に、弦と鉄骨が映る
      const { outline, x, y, angle } = parts.lid;
      const s = new THREE.Shape(outline.map(([u, d]) => new THREE.Vector2(d, u - x)));
      const under = new Reflector(new THREE.ShapeGeometry(s), { textureWidth: quality.mirror, textureHeight: quality.mirror, multisample: 4, clipBias: 0.003, shader: LACQUER, color: 0x010101 });
      // 形の座標 (奥行き, 蝶番からの距離) を、開いた蓋の裏の面に合わせる
      const u = new THREE.Vector3(0, 0, -1);
      const v = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0);
      const w = new THREE.Vector3().crossVectors(u, v);
      under.matrix.makeBasis(u, v, w).setPosition(new THREE.Vector3(x, y, 0).addScaledVector(w, 0.06));
      under.matrixAutoUpdate = false;
      this.group.add(under);
      this.mirrors.push(under);
      hide(under, [...outside, face]);
      hide(face, [under]);
    }
    this.update();
  }

  private mirrorEvery = 1;
  private mirrors: Reflector[] = [];
  get dimmed() { return this.mirrorEvery > 1; }
  /** 重い端末では、映りこみを小さく、描き直す回数も少なくする */
  dimMirrors() {
    this.mirrorEvery = 3;
    for (const m of this.mirrors) { const t = m.getRenderTarget(); t.setSize(Math.round(t.width / 2), Math.round(t.height / 2)); }
  }

  private groups(...names: string[]) { return this.group.children.filter((o) => names.includes(o.name)); }

  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private p = new THREE.Vector3();
  private one = new THREE.Vector3(1, 1, 1);
  private e = new THREE.Euler();

  update() {
    const { press, hammer, pedal } = this.motion;
    const full = Math.atan(DIP / -PIVOT);
    const pivot = new THREE.Matrix4().makeTranslation(0, 0, -PIVOT);
    const put = (set: Copies, i: number, x: number, y: number, z: number, rx: number, ry: number) => {
      this.q.setFromEuler(this.e.set(rx, ry, 0));
      this.m.compose(this.p.set(x, y, z), this.q, this.one);
      if (set !== this.hammers && !ry && z === PIVOT) this.m.multiply(pivot);
      set.set(i, this.m);
    };
    for (const { set, pitches } of this.keys) {
      pitches.forEach((p, i) => {
        const k = p - 21;
        put(set, i, KEYS[k].x, 0, PIVOT, full * press[k], 0);
        set.tint(i, this.tint[k]);
      });
      set.commit();
    }
    for (const { set, rows } of this.dampers) {
      // 鍵盤を半分ほど押したところでダンパーが上がり始める。ペダルは全部をいちどに上げる
      rows.forEach((d, i) => put(set, i, d.x, d.y + 0.62 * Math.max(Math.max(0, press[d.i] * 1.5 - 0.5), pedal), d.z, 0, d.a));
      set.commit();
    }
    parts.hammer.forEach(([x, y, z], i) => put(this.hammers, i, x, y - 2.85 - 4.4 * (1 - hammer[i]), z, 0.25 * (1 - hammer[i]), 0.0001));
    this.hammers.commit();
    this.pedal.rotation.x = 0.1 * pedal;
  }
}
