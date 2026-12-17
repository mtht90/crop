// 空の旅の本体:名所を 1 つずつ読み込み、決められた道を滑空しながら眺める。

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { Water } from 'three/examples/jsm/objects/Water.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { type FacadeStyle, loadTex, patchDetail, patchTerrain, makeWaterNormals, setAnisotropy, mulberry } from './materials';
import { buildForest, type Forest } from './trees';
import { buildClouds, CloudCfg } from './clouds';

export type Key = { p: number[]; l: number[]; v: number };
export type SceneMeta = {
  id: string;
  name: string;
  place: string;
  caption: string;
  year: string;
  height: string;
  time: string;
  sun: number[];
  sky: { turbidity: number; rayleigh: number; mie: number; mieG: number };
  exposure: number;
  fog: { color: string; density: number };
  glow: number;
  focus: number[][];
  water: { center: number[]; size: number[]; color: string; reflect?: boolean; sea?: boolean }[];
  path: Key[];
  clouds?: CloudCfg;
  trees: Record<string, number[]>;
  far?: number;
  facade?: FacadeStyle;
  music: string;
  model: string;
  thumb: string;
};

export const ORDER = ['fuji', 'greatwall', 'taj', 'giza', 'colosseum', 'goldengate', 'eiffel'];

// ---------------------------------------------------------------- テクスチャの割り当て

type T = [string, number, number?]; // [テクスチャ, 1 枚の大きさ m, 色の残し具合]
const BASE: Record<string, T | null> = {
  stone: ['large_sandstone_blocks', 3.2, 0.3],
  plaster: ['beige_wall_001', 3.5, 0.1],
  facade: ['beige_wall_001', 3.5, 0.1],
  marble: ['marble_01', 3.6, 0.2],
  iron: ['rust_coarse_01', 2.4, 0.12],
  glow_warm: ['rust_coarse_01', 2.4, 0.12],
  paint: ['rust_coarse_01', 3.5, 0.08],
  cable: ['rust_coarse_01', 2, 0.1],
  roof: ['roof_slates_02', 3.5, 0.3],
  foliage: ['forest_leaves_02', 2.2, 0.15],
  sand: ['aerial_sand', 25, 0.2],
  snow: ['snow_02', 8, 0],
  glass: null,
  gold: null,
  glow_lamp: null,
  water_bed: null,
};
type Ground = { grass: T; rock: T; sand: T; snow: T; near: T };
const GROUND: Ground = {
  grass: ['aerial_grass_rock', 40],
  rock: ['rock_face', 16],
  sand: ['aerial_sand', 30],
  snow: ['snow_02', 14],
  near: ['leafy_grass', 3],
};
const PER_SCENE: Record<string, { mat?: Record<string, T>; ground?: Partial<Ground> }> = {
  fuji: { mat: { roof: ['grey_roof_tiles', 2.5, 0.2], stone: ['beige_wall_001', 3, 0.2] }, ground: { sand: ['dry_ground_01', 20] } },
  greatwall: {
    mat: { stone: ['castle_brick_07', 1.6, 0.0], roof: ['grey_roof_tiles', 2.5, 0.2] },
    ground: { grass: ['forest_leaves_02', 9], sand: ['forest_leaves_02', 7], near: ['forest_leaves_02', 2.5], rock: ['rock_face', 14] },
  },
  taj: {
    mat: { stone: ['red_sandstone_wall', 2.6, 0.25] },
    ground: { sand: ['dry_ground_01', 18], rock: ['asphalt_02', 8] },
  },
  giza: {
    mat: { stone: ['large_sandstone_blocks', 2.6, 0.35] },
    ground: { grass: ['dry_ground_01', 20], rock: ['aerial_sand', 30], near: ['aerial_sand', 5] },
  },
  colosseum: {
    mat: { roof: ['clay_roof_tiles_02', 2.6, 0.35], stone: ['white_sandstone_blocks_02', 2.4, 0.1] },
    ground: { rock: ['asphalt_02', 8], near: ['dry_ground_01', 4], sand: ['dry_ground_01', 18] },
  },
  goldengate: {
    mat: { stone: ['beige_wall_001', 4, 0.15] },
    ground: { rock: ['aerial_rocks_02', 30], sand: ['dry_ground_01', 25], near: ['dry_ground_01', 4] },
  },
  eiffel: {
    mat: { roof: ['roof_slates_02', 3.5, 0.3], plaster: ['large_sandstone_blocks', 2.4, 0.15], facade: ['beige_wall_001', 3.0, 0.05] },
    ground: { rock: ['asphalt_02', 8] },
  },
};

// ---------------------------------------------------------------- 飛ぶ道

class Flight {
  curve: THREE.CatmullRomCurve3;
  look: THREE.CatmullRomCurve3;
  total: number;
  duration: number;
  private table: { t: number; s: number }[] = [];

  constructor(keys: Key[]) {
    const P = keys.map((k) => new THREE.Vector3(...k.p));
    const L = keys.map((k) => new THREE.Vector3(...k.l));
    this.curve = new THREE.CatmullRomCurve3(P, false, 'centripetal');
    this.look = new THREE.CatmullRomCurve3(L, false, 'catmullrom', 0.5);
    const N = 3000;
    const lengths = this.curve.getLengths(N);
    this.total = lengths[N];
    const keyS = keys.map((_, i) => lengths[Math.round((i / (keys.length - 1)) * N)]);
    const speedAt = (s: number) => {
      for (let i = 0; i < keyS.length - 1; i++) {
        if (s <= keyS[i + 1]) {
          const f = (s - keyS[i]) / Math.max(1e-6, keyS[i + 1] - keyS[i]);
          const e = f * f * (3 - 2 * f);
          return keys[i].v + (keys[i + 1].v - keys[i].v) * e;
        }
      }
      return keys[keys.length - 1].v;
    };
    // 長さ方向に少しずつ進めて、時刻と道のりの表を作る
    let t = 0;
    const ds = Math.max(0.5, this.total / 6000);
    for (let s = 0; s <= this.total; s += ds) {
      this.table.push({ t, s });
      t += ds / Math.max(4, speedAt(s));
    }
    this.table.push({ t, s: this.total });
    this.duration = t;
  }

  /** 時刻 → 道のり */
  sAt(time: number) {
    const tb = this.table;
    if (time <= 0) return 0;
    if (time >= this.duration) return this.total;
    let lo = 0, hi = tb.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (tb[m].t < time) lo = m;
      else hi = m;
    }
    const f = (time - tb[lo].t) / Math.max(1e-9, tb[hi].t - tb[lo].t);
    return tb[lo].s + (tb[hi].s - tb[lo].s) * f;
  }

  sample(time: number, pos: THREE.Vector3, look: THREE.Vector3) {
    const s = this.sAt(time);
    const u = Math.min(1, s / this.total);
    const t = this.curve.getUtoTmapping(u, 0);
    this.curve.getPoint(t, pos);
    this.look.getPoint(t, look);
    return t;
  }
}

// ---------------------------------------------------------------- 本体

export type Quality = 'low' | 'mid' | 'high';

export class Ride {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  composer: EffectComposer;
  bloom: UnrealBloomPass;
  sky = new Sky();
  sun = new THREE.DirectionalLight(0xffffff, 3);
  hemi = new THREE.HemisphereLight(0xbfd4ff, 0x6b5a45, 0.35);
  pmrem: THREE.PMREMGenerator;
  envRT: THREE.WebGLRenderTarget | null = null;
  world: THREE.Group | null = null;
  meta: SceneMeta | null = null;
  flight: Flight | null = null;
  time = 0;
  waters: { m: THREE.Mesh; water?: Water; std?: THREE.MeshStandardMaterial }[] = [];
  sparkle: THREE.Points | null = null;
  beacon: THREE.Group | null = null;
  waterNormals = makeWaterNormals();
  // 見回し(マウス・指)
  headYaw = 0;
  headPitch = 0;
  wantYaw = 0;
  wantPitch = 0;
  roll = 0;
  lastYaw = 0;
  speed = 0;
  quality: Quality;
  private gltf = new GLTFLoader();
  private pos = new THREE.Vector3();
  private lookAt = new THREE.Vector3();
  private prevPos = new THREE.Vector3();
  private capture: ((url: string) => void) | null = null;

  constructor(canvas: HTMLCanvasElement, quality: Quality) {
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, quality === 'high' ? 2 : quality === 'mid' ? 1.5 : 1));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = quality !== 'low';
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    setAnisotropy(Math.min(16, this.renderer.capabilities.getMaxAnisotropy()));
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.5, 40000);
    this.gltf.setMeshoptDecoder(MeshoptDecoder);
    this.pmrem = new THREE.PMREMGenerator(this.renderer);

    this.sky.scale.setScalar(30000);
    this.scene.add(this.sky);
    this.scene.add(this.sun, this.sun.target, this.hemi);
    const sm = quality === 'high' ? 4096 : 2048;
    this.sun.castShadow = quality !== 'low';
    this.sun.shadow.mapSize.set(sm, sm);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -320;
    sc.right = sc.top = 320;
    sc.near = 10;
    sc.far = 5000;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.6;

    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: quality === 'low' ? 0 : 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.28, 0.6, 0.92);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    // 縦長の画面でも横の広がりを保つ
    this.camera.fov = w / h < 1 ? 78 : 62;
    this.camera.updateProjectionMatrix();
  }

  async load(id: string, onProgress?: (f: number) => void): Promise<SceneMeta> {
    const meta: SceneMeta = await (await fetch(`scenes/${id}.json`)).json();
    const gltf = await this.gltf.loadAsync(meta.model, (e) => {
      if (e.total) onProgress?.(e.loaded / e.total);
    });
    const world = new THREE.Group();
    world.add(gltf.scene);
    // 材質を差し替える(テクスチャを貼る)
    const cfg = PER_SCENE[id] ?? {};
    const mats = { ...BASE, ...(cfg.mat ?? {}) };
    const ground = { ...GROUND, ...(cfg.ground ?? {}) };
    const made = new Map<string, THREE.MeshStandardMaterial>();
    const jobs: Promise<void>[] = [];
    const getMat = (src: THREE.MeshStandardMaterial) => {
      const name = src.name || 'stone';
      let m = made.get(name);
      if (m) return m;
      m = new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: src.roughness,
        metalness: src.metalness,
        emissive: src.emissive,
        emissiveIntensity: src.emissiveIntensity,
      });
      m.name = name;
      // Blender で作った面は向きがそろっていないことがあるので、建物は両面とも描く
      if (name !== 'ground') m.side = THREE.DoubleSide;
      if (name === 'glow_warm') m.emissiveIntensity = meta.glow * 1.1;
      if (name === 'glow_lamp') m.emissiveIntensity = meta.glow > 0 ? 6 : meta.time === 'sunset' ? 2.5 : 0.6;
      if (name === 'glass') {
        m.roughness = 0.05;
        m.metalness = 0.6;
        m.envMapIntensity = 1.4;
      }
      if (name === 'gold') m.envMapIntensity = 1.6;
      const mm = m;
      if (name === 'ground') {
        jobs.push(
          Promise.all([ground.grass, ground.rock, ground.sand, ground.snow, ground.near].map((t) => loadTex(t[0]))).then(
            ([g, r, s, w, n]) =>
              patchTerrain(mm, {
                grass: g, grassScale: ground.grass[1], rock: r, rockScale: ground.rock[1],
                sand: s, sandScale: ground.sand[1], snow: w, snowScale: ground.snow[1],
                near: n, nearScale: ground.near[1],
              }),
          ),
        );
      } else {
        const t = mats[name];
        if (t) {
          jobs.push(
            loadTex(t[0]).then((tex) =>
              patchDetail(mm, {
                tex, scale: t[1], chroma: t[2] ?? 0.3, normal: name === 'foliage' ? 1.2 : 0.8, glow: name === 'glow_warm',
                facade: name === 'facade' && meta.facade
                  ? { ...meta.facade, night: meta.glow > 0 ? 1 : meta.time === 'sunset' ? 0.35 : 0 }
                  : undefined,
              }),
            ),
          );
        }
      }
      made.set(name, m);
      return m;
    };
    gltf.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const src = mesh.material as THREE.MeshStandardMaterial;
      mesh.material = getMat(src);
      src.dispose();
      const big = mesh.geometry.boundingSphere?.radius ?? 0;
      mesh.castShadow = this.quality !== 'low' && big < 8000;
      mesh.receiveShadow = this.quality !== 'low';
    });
    // 森
    this.forest = null;
    if (meta.trees && Object.keys(meta.trees).length) {
      const fm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
      const t = mats.foliage!;
      jobs.push(loadTex(t[0]).then((tex) => patchDetail(fm, { tex, scale: t[1], chroma: 0.1, normal: 1.3 })));
      const dens = this.quality === 'low' ? 0.35 : this.quality === 'mid' ? 0.7 : 1;
      this.forest = buildForest(meta.trees, fm, dens, this.quality !== 'low');
      world.add(this.forest);
    }
    await Promise.all(jobs);
    // 空・光・霧
    this.setupSky(meta);
    // 水
    this.waters = [];
    for (const w of meta.water ?? []) world.add(this.makeWater(w, meta));
    // 雲
    if (meta.clouds) {
      const sunDir = new THREE.Vector3(...meta.sun).normalize();
      world.add(buildClouds(meta.clouds, sunDir, this.sun.color.clone(), new THREE.Color(meta.fog.color)));
    }
    // エッフェル塔のきらめき
    this.sparkle = null;
    this.beacon = null;
    if (id === 'eiffel') this.makeEiffelLights(world);
    this.meta = meta;
    this.flight = new Flight(meta.path);
    if (this.world) this.disposeWorld(this.world);
    this.world = world;
    this.scene.add(world);
    this.time = 0;
    this.flight.sample(0, this.pos, this.lookAt);
    this.prevPos.copy(this.pos);
    this.renderer.compile(this.scene, this.camera);
    return meta;
  }

  private disposeWorld(w: THREE.Group) {
    this.scene.remove(w);
    w.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
  }

  private setupSky(meta: SceneMeta) {
    const sunDir = new THREE.Vector3(...meta.sun).normalize();
    const u = this.sky.material.uniforms;
    u.turbidity.value = meta.sky.turbidity;
    u.rayleigh.value = meta.sky.rayleigh;
    u.mieCoefficient.value = meta.sky.mie;
    u.mieDirectionalG.value = meta.sky.mieG;
    u.sunPosition.value.copy(sunDir);
    this.renderer.toneMappingExposure = meta.exposure;
    const far = meta.far ?? 40000;
    this.camera.far = far;
    this.camera.updateProjectionMatrix();
    this.sky.scale.setScalar(far * 0.8);
    // 太陽の色:低いほど橙色
    const elev = Math.asin(sunDir.y);
    const k = THREE.MathUtils.smoothstep(elev, 0.02, 0.45);
    this.sun.color.setRGB(1, 0.5 + 0.47 * k, 0.28 + 0.62 * k);
    this.sun.intensity = 1.1 + 1.5 * THREE.MathUtils.smoothstep(elev, 0.0, 0.35);
    this.hemi.intensity = 0.18 + 0.12 * k + (meta.glow > 0 ? 0.25 : 0);
    this.hemi.color.set(meta.fog.color).lerp(new THREE.Color(0x9ab8e8), 0.5);
    this.scene.fog = new THREE.FogExp2(new THREE.Color(meta.fog.color), meta.fog.density);
    // 空を映した環境光(金属やガラスの映り込み)
    const envScene = new THREE.Scene();
    const s2 = new Sky();
    s2.scale.setScalar(50);
    Object.assign(s2.material.uniforms.turbidity, { value: meta.sky.turbidity });
    s2.material.uniforms.rayleigh.value = meta.sky.rayleigh;
    s2.material.uniforms.mieCoefficient.value = meta.sky.mie;
    s2.material.uniforms.mieDirectionalG.value = meta.sky.mieG;
    s2.material.uniforms.sunPosition.value.copy(sunDir);
    envScene.add(s2);
    this.envRT?.dispose();
    this.envRT = this.pmrem.fromScene(envScene, 0.02, 0.1, 100);
    this.scene.environment = this.envRT.texture;
    // 夕暮れは空の光が弱いので、日の当たらない壁が真っ黒にならないよう環境光を足す
    this.scene.environmentIntensity = meta.glow > 0 ? 0.85 : meta.time === 'sunset' ? 0.6 : 0.65;
    s2.geometry.dispose();
    s2.material.dispose();
    // 空の明るさ(露出をかける前の値)はとても大きいので、夜景のときだけ光のにじみを使う
    this.bloom.enabled = meta.glow > 0;
    this.bloom.strength = 0.5;
    this.bloom.threshold = 2.5;
  }

  private makeWater(w: SceneMeta['water'][0], meta: SceneMeta) {
    const geo = new THREE.PlaneGeometry(w.size[0], w.size[1]);
    geo.rotateX(-Math.PI / 2);
    const sunDir = new THREE.Vector3(...meta.sun).normalize();
    const col = new THREE.Color(w.color);
    if (w.reflect && this.quality !== 'low') {
      geo.dispose();
      const water = new Water(new THREE.PlaneGeometry(w.size[0], w.size[1]), {
        textureWidth: this.quality === 'high' ? 1024 : 512,
        textureHeight: this.quality === 'high' ? 1024 : 512,
        waterNormals: this.waterNormals,
        sunDirection: sunDir,
        sunColor: this.sun.color,
        waterColor: col,
        distortionScale: w.sea ? 2.6 : 0.4,
        fog: true,
      });
      water.material.uniforms.size.value = w.sea ? 0.6 : 4.0;
      water.position.set(w.center[0], w.center[1], w.center[2]);
      water.rotation.x = -Math.PI / 2;
      this.waters.push({ m: water, water });
      return water;
    }
    const nm = this.waterNormals.clone();
    nm.needsUpdate = true;
    nm.repeat.set(w.size[0] / 40, w.size[1] / 40);
    const m = new THREE.MeshStandardMaterial({
      color: col,
      roughness: 0.06,
      metalness: 0.1,
      normalMap: nm,
      normalScale: new THREE.Vector2(0.35, 0.35),
      envMapIntensity: 1.3,
    });
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(w.center[0], w.center[1], w.center[2]);
    mesh.receiveShadow = true;
    this.waters.push({ m: mesh, std: m });
    return mesh;
  }

  /** エッフェル塔:毎正時のきらめき(2 万個の電球の代わりに点の群れ)と、頂上の回る灯台 */
  private makeEiffelLights(world: THREE.Group) {
    const W = (z: number) => 5 + 57.5 * Math.exp(-z / 85);
    const r = mulberry(7);
    const n = this.quality === 'low' ? 2500 : 6000;
    const pos = new Float32Array(n * 3);
    const ph = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const z = Math.pow(r(), 0.8) * 290;
      const w = W(z) + 0.6;
      const side = Math.floor(r() * 4);
      const u = (r() * 2 - 1) * w;
      // 足もとは 4 本の脚の外側の面だけ
      let x = u, y = w;
      if (z < 116) {
        const s = 26 - 5.5 * Math.pow(Math.min(1, z / 115.7), 1.4);
        const legOff = w - s;
        if (Math.abs(u) < legOff) x = Math.sign(u || 1) * (legOff + r() * s);
      }
      const [X, Y] = side === 0 ? [x, y] : side === 1 ? [-y, x] : side === 2 ? [-x, -y] : [y, -x];
      // Blender(Z 上)→ three(Y 上)
      pos.set([X, z, -Y], i * 3);
      ph[i] = r() * 100;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('phase', new THREE.BufferAttribute(ph, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOn: { value: 0 }, uScale: { value: innerHeight } },
      vertexShader: /* glsl */ `
        attribute float phase; uniform float uTime; uniform float uOn; uniform float uScale; varying float vA;
        #include <common>
        #include <logdepthbuf_pars_vertex>
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float f = fract(sin(floor(uTime * 9.0 + phase) * 12.9898 + phase) * 43758.5453);
          vA = uOn * step(0.72, f);
          gl_PointSize = clamp(uScale * 1.6 / -mv.z, 1.5, 9.0) * vA;
          gl_Position = projectionMatrix * mv;
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        #include <logdepthbuf_pars_fragment>
        void main() {
          #include <logdepthbuf_fragment>
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.0, d) * vA;
          if (a < 0.01) discard;
          gl_FragColor = vec4(vec3(1.0, 0.97, 0.88) * 6.0 * a, a);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.sparkle = new THREE.Points(g, mat);
    this.sparkle.frustumCulled = false;
    world.add(this.sparkle);
    // 灯台:2 本の光の筋が回る
    const beam = new THREE.Group();
    const cone = new THREE.ConeGeometry(28, 1800, 24, 1, true);
    cone.translate(0, -900, 0);
    cone.rotateZ(Math.PI / 2);
    const bm = new THREE.MeshBasicMaterial({
      color: 0xfff0c8, transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    });
    for (const s of [0, Math.PI]) {
      const c = new THREE.Mesh(cone, bm);
      c.rotation.y = s;
      c.rotation.z = -0.04;
      beam.add(c);
    }
    beam.position.set(0, 297.5, 0);
    world.add(beam);
    this.beacon = beam;
  }

  /** 見回しの入力(-1〜1) */
  setHead(x: number, y: number) {
    this.wantYaw = -x * 0.55;
    this.wantPitch = -y * 0.32;
  }

  snap(cb: (url: string) => void) {
    this.capture = cb;
  }

  /** 写真の点数:名所が画面の中央に、ほどよい大きさで写っているか */
  photoScore(): number {
    if (!this.meta) return 0;
    let best = 0;
    const v = new THREE.Vector3();
    for (const f of this.meta.focus) {
      v.set(f[0], f[1], f[2]);
      const dist = v.distanceTo(this.camera.position);
      v.project(this.camera);
      if (v.z > 1 || Math.abs(v.x) > 1 || Math.abs(v.y) > 1) continue;
      const c = Math.hypot(v.x, v.y * 1.2);
      let s = c < 0.25 ? 3 : c < 0.5 ? 2 : 1;
      if (dist > 6000 && this.meta.id !== 'fuji') s = Math.min(s, 1);
      best = Math.max(best, s);
    }
    return best;
  }

  get duration() {
    return this.flight?.duration ?? 0;
  }

  debugCam: number[] | null = null;
  forest: Forest | null = null;

  update(dt: number) {
    if (!this.flight || !this.meta) return;
    this.time += dt;
    const t = Math.min(this.time, this.flight.duration);
    this.flight.sample(t, this.pos, this.lookAt);
    // 速さ(風の音に使う)
    const sp = this.pos.distanceTo(this.prevPos) / Math.max(1e-3, dt);
    this.speed += (sp - this.speed) * Math.min(1, dt * 2);
    // 進む向きの変化から、ハンググライダーのような傾き(バンク)をつける
    const dx = this.pos.x - this.prevPos.x, dz = this.pos.z - this.prevPos.z;
    if (dx * dx + dz * dz > 1e-6) {
      const yaw = Math.atan2(dx, dz);
      let dy = yaw - this.lastYaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      const want = THREE.MathUtils.clamp(dy / Math.max(1e-3, dt) * 0.45, -0.2, 0.2);
      this.roll += (want - this.roll) * Math.min(1, dt * 1.6);
      this.lastYaw = yaw;
    }
    this.prevPos.copy(this.pos);
    // ゆらぎ(空気の小さな揺れ)
    const T = this.time;
    const bob = new THREE.Vector3(Math.sin(T * 0.7) * 0.25, Math.sin(T * 1.1) * 0.3 + Math.sin(T * 2.3) * 0.08, 0);
    this.camera.position.copy(this.pos).add(bob);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.lookAt);
    this.headYaw += (this.wantYaw - this.headYaw) * Math.min(1, dt * 3);
    this.headPitch += (this.wantPitch - this.headPitch) * Math.min(1, dt * 3);
    this.camera.rotateY(this.headYaw);
    this.camera.rotateX(this.headPitch);
    this.camera.rotateZ(this.roll + Math.sin(T * 0.53) * 0.012);
    this.forest?.updateLod(this.camera.position);
    if (this.debugCam) {
      // 開発用:?cam=x,y,z,lx,ly,lz(Blender の座標)で固定のカメラから見る
      const c = this.debugCam;
      this.camera.position.set(c[0], c[2], -c[1]);
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(c[3], c[5], -c[4]);
    }
    // 空は常にカメラを中心に
    this.sky.position.copy(this.camera.position);
    // 影を作る範囲をカメラの前方に
    const fwd = new THREE.Vector3();
    this.camera.getWorldDirection(fwd);
    const tgt = this.camera.position.clone().addScaledVector(fwd, 180);
    this.sun.target.position.copy(tgt);
    this.sun.position.copy(tgt).addScaledVector(new THREE.Vector3(...this.meta.sun).normalize(), 2500);
    // 水と光
    for (const w of this.waters) {
      if (w.water) w.water.material.uniforms.time.value += dt * (this.meta.id === 'goldengate' ? 0.6 : 0.25);
      if (w.std?.normalMap) w.std.normalMap.offset.set(T * 0.004, T * 0.006);
    }
    if (this.sparkle) {
      const u = (this.sparkle.material as THREE.ShaderMaterial).uniforms;
      u.uTime.value = T;
      u.uScale.value = innerHeight;
      // 塔のまわりを回り始めたらきらめく
      u.uOn.value = THREE.MathUtils.smoothstep(this.time, 14, 17);
    }
    if (this.beacon) this.beacon.rotation.y = T * 0.6;
    this.composer.render();
    if (this.capture) {
      const cb = this.capture;
      this.capture = null;
      cb(this.renderer.domElement.toDataURL('image/jpeg', 0.9));
    }
  }

  /** メニューの背景などで、止まった絵を描く */
  renderStill() {
    this.composer.render();
  }
}
