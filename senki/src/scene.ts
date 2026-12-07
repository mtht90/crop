// 3D の舞台: 卓・戦場(草地・砦・木や岩)・城壁・小物・光(昼夜)・カメラ・演出。
// 絵と形はすべて外部素材: Poly Haven(モデル・PBR・HDRI)、Wesnoth(地形・地図・投射物・光輪)、Kenney(粒子)。
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { FORTS, FORT_R, HALF_W, HALF_D, RECTS, BUSHES } from "./td.ts";
import { envMap, fxTex, model, part, tex, type FxName, type ModelName } from "./ext.ts";
import { onFrame, tween, ease } from "./tween.ts";

export const TILE_TOP = 0.07;
/** 台の広さ(戦場は td.ts の座標そのまま。左右の余白に木や岩を置く)。 */
const BOARD_W = HALF_W * 2 + 1.5;
const BOARD_D = HALF_D * 2 + 0.2;
const SLAB_W = BOARD_W + 0.8;
const SLAB_D = BOARD_D + 1.6;
const WP = "assets/world/tex/";

export type Projectile = "arrow" | "bolt" | "spear" | "stone" | "magic" | "dark" | "holy" | "fire" | "cold" | "poison" | "lightning" | "water";
const ORB: Record<string, number> = { magic: 0x8fd3ff, dark: 0xa45cff, holy: 0xfff2b0, fire: 0xff7a2a, cold: 0xbfeaff, poison: 0x9be070, water: 0x5fb6ff };
/** 投射物の絵(Wesnoth の projectiles、北向き)。 */
const SHOT: Record<string, { img: string; size: number; tint?: number; spin?: boolean; frames?: number }> = {
  arrow: { img: "missile-n", size: 0.62 },
  bolt: { img: "missile-n", size: 0.5 },
  spear: { img: "spear-n", size: 0.85 },
  stone: { img: "stone", size: 0.42, spin: true },
  magic: { img: "whitemissile-n", size: 0.75, tint: 0xbfe6ff },
  holy: { img: "whitemissile-n", size: 0.8, tint: 0xfff0b0 },
  dark: { img: "darkmissile-n", size: 0.8 },
  fire: { img: "fireball-n", size: 0.95 },
  cold: { img: "icemissile-n-", size: 0.8, frames: 7 },
  poison: { img: "mud-glob", size: 0.5, tint: 0xa8ff70, spin: true },
  water: { img: "water-spray", size: 0.75 },
};
interface Particle {
  s: THREE.Sprite;
  v: THREE.Vector3;
  life: number;
  max: number;
  g: number;
  size: number;
  grow: number;
  spin: number;
}

/** PBR 材質(Poly Haven の diff/nor/arm)。 */
function pbr(name: string, repeat: number, extra: THREE.MeshStandardMaterialParameters = {}) {
  const map = tex(`${WP}${name}_diff.jpg`, { repeat });
  const normalMap = tex(`${WP}${name}_nor.jpg`, { repeat, srgb: false });
  const arm = tex(`${WP}${name}_arm.jpg`, { repeat, srgb: false });
  return new THREE.MeshStandardMaterial({ map, normalMap, aoMap: arm, roughnessMap: arm, metalnessMap: arm, ...extra });
}

/** モデルを指定の大きさに合わせる(axis の長さが size になる)。 */
function fitModel(o: THREE.Object3D, size: number, axis: "x" | "y" | "z" | "max" = "y") {
  const b = new THREE.Box3().setFromObject(o);
  const s = b.getSize(new THREE.Vector3());
  const L = axis === "max" ? Math.max(s.x, s.y, s.z) : s[axis];
  o.scale.multiplyScalar(size / L);
  // 足元を y=0、中心を原点へ
  const b2 = new THREE.Box3().setFromObject(o);
  const c = b2.getCenter(new THREE.Vector3());
  const g = new THREE.Group();
  o.position.sub(new THREE.Vector3(c.x, b2.min.y, c.z));
  g.add(o);
  return g;
}

export class World {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(36, 1, 0.1, 200);
  composer: EffectComposer;
  bloom: UnrealBloomPass;
  pieceLayer = new THREE.Group();
  fxLayer = new THREE.Group();
  private ray = new THREE.Raycaster();
  private particles: Particle[] = [];
  private shakeAmt = 0;
  private camBase = new THREE.Vector3();
  private camTarget = new THREE.Vector3(0, 0, 0.2);
  private flames: { light: THREE.PointLight; flame: THREE.Sprite; glow: THREE.Sprite; base: number; seed: number }[] = [];
  private built = false;
  insets = { top: 70, bottom: 200, left: 0, right: 0 };
  /** タイトル画面ではカメラをゆっくり回す。 */
  orbit = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.background = new THREE.Color(0x0b0705);
    this.scene.fog = new THREE.Fog(0x0b0705, 20, 44);
    this.scene.add(this.pieceLayer, this.fxLayer);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.4, 0.45, 1.02);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    onFrame((dt, t) => this.update(dt, t));
    window.addEventListener("resize", () => this.resize());
    this.resize();
  }

  /** 外部素材を読み込んだあとに舞台を組む。 */
  build() {
    const env = envMap();
    if (env) {
      this.scene.environment = env;
      this.scene.environmentIntensity = 0.55;
    }
    this.buildLights();
    this.buildTable();
    this.buildBoard();
    this.buildCastles();
    this.buildProps();
    this.built = true;
  }

  /** 戦場の座標 (x, z) の地面の点。 */
  cellPos(x: number, z: number, h = TILE_TOP): THREE.Vector3 {
    return new THREE.Vector3(x, h, z);
  }

  // ───────── 構築 ─────────
  private hemi!: THREE.HemisphereLight;
  private key!: THREE.DirectionalLight;
  private rim!: THREE.DirectionalLight;
  private sky = { cur: 1, want: 1 };
  /** 時間帯ごとの光(Wesnoth の時間帯の色合いに寄せた): 主光の色・強さ、空の色・強さ、環境光、露出。 */
  private static readonly SKY = [
    { key: 0xffc8a8, k: 1.6, hemi: 0xffd8c0, h: 0.32, env: 0.45, exp: 0.95, rim: 0x9fb8ff },
    { key: 0xfff0d8, k: 2.9, hemi: 0xfff0d8, h: 0.5, env: 0.7, exp: 1.15, rim: 0x8fb2ff },
    { key: 0xffe2bd, k: 2.8, hemi: 0xffe7c4, h: 0.46, env: 0.66, exp: 1.12, rim: 0x8fb2ff },
    { key: 0xff9a60, k: 1.5, hemi: 0xffb890, h: 0.3, env: 0.4, exp: 0.92, rim: 0x7f90ff },
    { key: 0x8fa8ff, k: 0.95, hemi: 0x4a5a9a, h: 0.34, env: 0.28, exp: 0.88, rim: 0x5a6aff },
    { key: 0x7a90f0, k: 0.8, hemi: 0x3a4480, h: 0.3, env: 0.24, exp: 0.85, rim: 0x4a5aee },
  ];
  /** 時間帯(td.ts の TOD の番号)を切り替える。光は数秒かけて移る。 */
  setDaylight(i: number, instant = false) {
    this.sky.want = i;
    if (instant) this.sky.cur = i;
  }
  private updateDaylight(dt: number) {
    if (!this.key) return;
    const n = World.SKY.length;
    // cur を want へ、円環上の近い向きに少しずつ動かす
    let diff = ((this.sky.want - this.sky.cur) % n + n) % n;
    if (diff > n / 2) diff -= n;
    if (Math.abs(diff) > 0.001) this.sky.cur = (((this.sky.cur + Math.sign(diff) * Math.min(Math.abs(diff), dt * 0.4)) % n) + n) % n;
    const i = Math.floor(this.sky.cur), k = this.sky.cur - i;
    const A = World.SKY[i % n], B = World.SKY[(i + 1) % n];
    const mix = (a: number, b: number) => new THREE.Color(a).lerp(new THREE.Color(b), k);
    this.key.color.copy(mix(A.key, B.key));
    this.key.intensity = A.k + (B.k - A.k) * k;
    this.hemi.color.copy(mix(A.hemi, B.hemi));
    this.hemi.intensity = A.h + (B.h - A.h) * k;
    this.rim.color.copy(mix(A.rim, B.rim));
    this.scene.environmentIntensity = A.env + (B.env - A.env) * k;
    this.renderer.toneMappingExposure = A.exp + (B.exp - A.exp) * k;
  }

  private buildLights() {
    this.hemi = new THREE.HemisphereLight(0xffe7c4, 0x2b1a10, 0.35);
    this.scene.add(this.hemi);
    const key = new THREE.DirectionalLight(0xffe2bd, 2.2);
    this.key = key;
    key.position.set(-5, 12, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const sc = key.shadow.camera;
    sc.left = -11;
    sc.right = 11;
    sc.top = 11;
    sc.bottom = -11;
    sc.near = 1;
    sc.far = 40;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 4;
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x8fb2ff, 0.5);
    this.rim = rim;
    rim.position.set(4, 6, -10);
    this.scene.add(rim);
  }

  private buildTable() {
    const table = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), pbr("dark_wood", 9, { color: 0xb59a86 }));
    table.rotation.x = -Math.PI / 2;
    table.position.y = -0.34;
    table.receiveShadow = true;
    this.scene.add(table);
  }

  private buildBoard() {
    // 革張りの台座(卓の上のジオラマ)
    const leather = pbr("brown_leather", 2.2, { color: 0x9a4a3a });
    const cover = new THREE.Mesh(new RoundedBoxGeometry(SLAB_W + 0.7, 0.26, SLAB_D + 0.7, 3, 0.08), leather);
    cover.position.y = -0.2;
    cover.castShadow = cover.receiveShadow = true;
    this.scene.add(cover);
    // 草地(Poly Haven の leafy_grass)
    const edge = pbr("brown_leather", 0.6, { color: 0x6a3a2a });
    const grass = pbr("leafy_grass", 3.2, { color: 0xd8e0c8 });
    const ground = new THREE.Mesh(new THREE.BoxGeometry(SLAB_W, 0.12, SLAB_D), [edge, edge, grass, edge, edge, edge]);
    ground.position.y = TILE_TOP - 0.06;
    ground.receiveShadow = true;
    this.scene.add(ground);
    this.buildField();
    this.buildTerrain();
    this.buildForts();
    this.buildScenery();
  }

  /** 戦場の線: 真ん中の境目(土の細い帯)と、戦場の縁。 */
  private buildField() {
    const mud = pbr("brown_mud_dry", 1, { color: 0xb8a890, polygonOffset: true, polygonOffsetFactor: -2 });
    for (const m of [mud.map, mud.normalMap, mud.aoMap, mud.roughnessMap]) if (m) m.repeat.set(4, 0.15);
    const mid = new THREE.Mesh(new THREE.PlaneGeometry(HALF_W * 2, 0.14).rotateX(-Math.PI / 2), mud);
    mid.position.y = TILE_TOP + 0.006;
    mid.receiveShadow = true;
    this.scene.add(mid);
    // 縁取り(戦場と余白の境の暗い線)
    const edgeMat = new THREE.MeshStandardMaterial({ color: 0x3a2a18, roughness: 1, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
    for (const sx of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.PlaneGeometry(0.08, HALF_D * 2).rotateX(-Math.PI / 2), edgeMat);
      e.position.set(sx * HALF_W, TILE_TOP + 0.005, 0);
      this.scene.add(e);
    }
  }

  /** 地形: 木箱の壁(Poly Haven の木箱)、池(Wesnoth の浅瀬の絵と苔むした岩)、草むら(Poly Haven の草と低木)。 */
  private buildTerrain() {
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const shadow = (o: THREE.Object3D) =>
      o.traverse((c) => {
        const m = c as THREE.Mesh;
        if (m.isMesh) m.castShadow = m.receiveShadow = true;
      });
    for (const r of RECTS) {
      if (r.kind === "wall") {
        // 長い辺に沿って木箱を並べ、ところどころ 2 段に積む
        const along = r.w >= r.d ? "x" : "z";
        const len = Math.max(r.w, r.d), thick = Math.min(r.w, r.d);
        const n = Math.max(1, Math.round(len / thick));
        const size = len / n;
        for (let i = 0; i < n; i++) {
          const off = -len / 2 + size * (i + 0.5);
          for (let h = 0; h < (i % 2 === 0 ? 2 : 1); h++) {
            const o = fitModel(model("wooden_crate_02"), size * (h ? 0.86 : 0.98), "x");
            o.position.set(r.x + (along === "x" ? off : 0), TILE_TOP - 0.01 + h * size * 0.96, r.z + (along === "z" ? off : 0));
            o.rotation.y = (rnd() - 0.5) * 0.25 + (h ? 0.4 : 0);
            shadow(o);
            this.scene.add(o);
          }
        }
      } else {
        // 池: 岸の土、水面(Wesnoth の浅瀬)、縁の岩
        const mud = pbr("brown_mud_dry", 1, { color: 0x8a7a60, polygonOffset: true, polygonOffsetFactor: -2 });
        const shore = new THREE.Mesh(new THREE.PlaneGeometry(r.w + 0.3, r.d + 0.3).rotateX(-Math.PI / 2), mud);
        shore.position.set(r.x, TILE_TOP + 0.008, r.z);
        shore.receiveShadow = true;
        const wt = tex("w/tile/water1.png", { repeat: 1 }).clone();
        wt.wrapS = wt.wrapT = THREE.RepeatWrapping;
        wt.repeat.set(r.w / 0.5, r.d / 0.5);
        wt.needsUpdate = true;
        const water = new THREE.Mesh(new THREE.PlaneGeometry(r.w, r.d).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: wt, color: 0xb8e8ff }));
        water.position.set(r.x, TILE_TOP + 0.02, r.z);
        this.waters.push(wt);
        this.scene.add(shore, water);
        for (const [cx, cz] of [[-1, -1], [1, 1], [1, -1]] as const) {
          const o = fitModel(model("rock_moss_set_01"), 0.38 + rnd() * 0.15, "max");
          o.position.set(r.x + (cx * r.w) / 2, TILE_TOP - 0.02, r.z + (cz * r.d) / 2);
          o.rotation.y = rnd() * Math.PI * 2;
          shadow(o);
          this.scene.add(o);
        }
      }
    }
    // 草むら: 円の中に草の株と低木を詰める
    for (const b of BUSHES) {
      const under = new THREE.Mesh(new THREE.CircleGeometry(b.r + 0.05, 32).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2f4a1c, roughness: 1, transparent: true, opacity: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      under.position.set(b.x, TILE_TOP + 0.005, b.z);
      this.scene.add(under);
      const n = Math.round(b.r * b.r * 26);
      for (let i = 0; i < n; i++) {
        const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * b.r * 0.92;
        const kind: ModelName = rnd() < 0.7 ? "grass_medium_01" : "shrub_04";
        const o = fitModel(model(kind), kind === "shrub_04" ? 0.42 + rnd() * 0.12 : 0.36 + rnd() * 0.14, kind === "shrub_04" ? "x" : "y");
        o.position.set(b.x + Math.cos(a) * d, TILE_TOP - 0.01, b.z + Math.sin(a) * d);
        o.rotation.y = rnd() * Math.PI * 2;
        shadow(o);
        this.scene.add(o);
      }
    }
  }
  private waters: THREE.Texture[] = [];

  /** 砦: 石畳の台に Poly Haven の丸い塔。上に射手(本陣は将)が立つ。 */
  fortTop: number[] = [0.62, 0.62, 0.8];
  private fortObj: THREE.Object3D[][] = [[], []];
  private buildForts() {
    const stone = pbr("cobblestone_floor_01", 0.6, { color: 0xd8d0c4 });
    for (const s of [0, 1] as const) {
      FORTS[s].forEach(([x, z], i) => {
        const r = FORT_R[i];
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(r + 0.32, r + 0.4, 0.08, 40), stone);
        pad.position.set(x, TILE_TOP + 0.01, z);
        pad.receiveShadow = true;
        this.scene.add(pad);
        const rim = new THREE.Mesh(new THREE.PlaneGeometry((r + 0.5) * 2, (r + 0.5) * 2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: fxTex("circle_03"), color: s === 0 ? 0x6fa8ff : 0xff6f5f, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
        rim.position.set(x, TILE_TOP + 0.06, z);
        this.scene.add(rim);
        const t = part("modular_fort_01", "modular_fort_01_tower_round");
        const g = new THREE.Group();
        const b = new THREE.Box3().setFromObject(t);
        const sz = b.getSize(new THREE.Vector3());
        const k = (r * 2) / Math.max(sz.x, sz.z);
        t.scale.set(k, this.fortTop[i] / sz.y, k);
        const b2 = new THREE.Box3().setFromObject(t);
        const c = b2.getCenter(new THREE.Vector3());
        t.position.sub(new THREE.Vector3(c.x, b2.min.y, c.z));
        g.add(t);
        g.position.set(x, TILE_TOP + 0.04, z);
        g.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) m.castShadow = m.receiveShadow = true;
        });
        // 陣営の色の旗(Kenney の粒子の光を上にのせる)
        const flag = new THREE.Sprite(new THREE.SpriteMaterial({ map: fxTex("light_01"), color: s === 0 ? 0x6fa8ff : 0xff6f5f, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
        flag.scale.setScalar(r * 2.4);
        flag.position.y = this.fortTop[i] + 0.05;
        g.add(flag);
        this.scene.add(g);
        this.fortObj[s][i] = g;
      });
    }
  }
  /** 砦が落ちる: 沈みながら崩れ、土煙と石が散る。 */
  fortFall(s: 0 | 1, i: number) {
    const g = this.fortObj[s][i];
    if (!g) return;
    const at = g.position.clone().add(new THREE.Vector3(0, 0.4, 0));
    this.burst(at, 0x9a8a70, 46, { speed: 2.2, up: 2.6, size: 0.2, life: 1.3, tex: "smoke_04" });
    this.burst(at, 0x6a5a48, 30, { speed: 3, up: 3, size: 0.1, life: 1.0 });
    this.shake(0.25);
    const y0 = g.position.y;
    void tween(900, (k) => {
      g.position.y = y0 - k * this.fortTop[i] * 0.75;
      g.rotation.z = Math.sin(k * 9) * 0.04 * (1 - k);
    }, ease.inCubic);
  }

  private zoneMeshes: THREE.Mesh[] = [];
  private hintOn = false;

  /** 木・岩・切り株・樽を、道と陣地をよけて置く(並びは毎回同じ)。 */
  private buildScenery() {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const kinds: [ModelName, number, "x" | "y" | "max", number][] = [
      ["tree_small_02", 1.5, "y", 4], ["boulder_01", 0.45, "max", 3], ["rock_moss_set_01", 0.55, "max", 2], ["tree_stump_01", 0.4, "max", 2],
      ["fern_02", 0.45, "max", 4], ["wooden_barrels_01", 0.45, "max", 1], ["shrub_02", 0.6, "x", 3],
    ];
    const taken: [number, number, number][] = [];
    // 戦場の外(左右の余白)だけに置く
    const free = (x: number, z: number, r: number) =>
      Math.abs(x) - r > HALF_W + 0.05 && Math.abs(x) < BOARD_W / 2 - 0.15 && Math.abs(z) < BOARD_D / 2 - 1.2 && taken.every(([a, b, q]) => Math.hypot(a - x, b - z) > q + r);
    for (const [name, size, axis, n] of kinds) {
      // 点対称に置くと、どちらの陣地も同じ条件になる
      for (let i = 0; i < n; i++) {
        let tries = 0;
        while (tries++ < 60) {
          const x = (rnd() < 0.5 ? -1 : 1) * (HALF_W + 0.1 + rnd() * (BOARD_W / 2 - HALF_W - 0.2)), z = (rnd() - 0.5) * (BOARD_D - 2.4);
          const r = Math.min(size * 0.3, 0.3);
          if (!free(x, z, r) || !free(-x, -z, r)) continue;
          for (const sg of [1, -1]) {
            const o = fitModel(model(name), size * (0.85 + rnd() * 0.3), axis);
            o.position.set(x * sg, TILE_TOP - 0.01, z * sg);
            o.rotation.y = rnd() * Math.PI * 2;
            o.traverse((c) => {
              const m = c as THREE.Mesh;
              if (m.isMesh) m.castShadow = m.receiveShadow = true;
            });
            this.scene.add(o);
            taken.push([x * sg, z * sg, r]);
          }
          break;
        }
      }
    }
  }

  /** Poly Haven の石の砦(modular_fort_01)の部品で城壁を組む。 */
  private buildCastles() {
    const F: ModelName = "modular_fort_01";
    const P = "modular_fort_01_";
    const wall = (z: number, k: number, thick: boolean, flip: boolean) => {
      const g = new THREE.Group();
      const seg = thick ? "wall_thick_straight_01" : "wall_thin_straight_01";
      const span = BOARD_W - 0.6;
      const pieces = [seg, "wall_thin_gate_01", seg];
      const objs = pieces.map((n) => {
        const o = part(F, P + n);
        o.rotation.y = Math.PI / 2;
        o.scale.setScalar(k);
        return o;
      });
      const lens = objs.map((o) => new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3()).x);
      const total = lens.reduce((a, b) => a + b, 0);
      const stretch = span / total;
      let x = -span / 2;
      objs.forEach((o, i) => {
        o.scale.z *= stretch;
        const L = lens[i] * stretch;
        o.position.set(x + L / 2, 0, 0);
        x += L;
        g.add(o);
      });
      for (const sx of [-1, 1]) {
        const t = part(F, P + "tower_round");
        t.scale.setScalar(k * 0.62);
        t.position.set(sx * (span / 2 + 0.15), 0, 0);
        g.add(t);
      }
      if (flip) g.rotation.y = Math.PI;
      g.position.set(0, -0.02, z);
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.castShadow = m.receiveShadow = true;
      });
      this.scene.add(g);
    };
    wall(-(BOARD_D / 2 + 0.15), 0.1, true, false);
    wall(BOARD_D / 2 + 0.25, 0.045, false, true);
    // 城壁の外の茂み
    const shrub = (x: number, z: number, s: number, r: number) => {
      const o = fitModel(model("shrub_02"), s, "x");
      o.position.set(x, -0.05, z);
      o.rotation.y = r;
      this.scene.add(o);
    };
    shrub(-SLAB_W / 2 + 0.6, -SLAB_D / 2 + 0.35, 1.4, 0.3);
    shrub(SLAB_W / 2 - 0.7, -SLAB_D / 2 + 0.3, 1.2, 2.2);
    shrub(-SLAB_W / 2 + 0.5, SLAB_D / 2 - 0.3, 1.0, 1.4);
    shrub(SLAB_W / 2 - 0.5, SLAB_D / 2 - 0.35, 1.1, 4);
  }

  private buildProps() {
    const L = -SLAB_W / 2 - 1.75;
    const R = SLAB_W / 2 + 1.75;
    const Y = -0.34;
    const put = (n: ModelName, size: number, axis: "x" | "y" | "z" | "max", x: number, z: number, ry: number, rx = 0) => {
      const inner = model(n);
      inner.rotation.x = rx;
      const o = fitModel(inner, size, axis);
      o.position.set(x, Y, z);
      o.rotation.y = ry;
      this.scene.add(o);
      return o;
    };
    // ろうそく(燭台)と、ランタン: Kenney の炎の粒子 + 灯り
    const candle = put("wooden_candlestick", 1.9, "y", L - 0.2, -3.2, 0.4);
    this.addFlame(new THREE.Vector3(L - 0.2, Y + 1.98, -3.2), 0xffa452, 13, 0.45);
    candle.userData.prop = true;
    put("Lantern_01", 1.5, "y", R + 0.3, -4.2, -0.5);
    this.addFlame(new THREE.Vector3(R + 0.3, Y + 0.62, -4.2), 0xffb060, 6, 0.3);
    // 百科事典の山・宝箱・羅針盤・杯・盾・虫眼鏡・短剣
    put("book_encyclopedia_set_01", 2.2, "x", L + 0.1, -0.6, 0.12);
    put("treasure_chest", 2.0, "x", R + 0.2, -1.4, -Math.PI / 2 + 0.25);
    put("brass_goblets", 1.4, "x", R + 0.1, 1.6, -0.3);
    put("seadogs_compass", 0.9, "max", L + 0.3, 2.4, 0.6);
    put("kite_shield", 2.6, "z", L - 0.4, 4.3, 0.35, -Math.PI / 2);
    put("magnifying_glass_01", 1.5, "z", R + 0.2, 3.9, -0.7, -Math.PI / 2);
    put("ornate_medieval_dagger", 1.8, "z", R - 0.2, -3.0, 2.6, -Math.PI / 2);
  }

  private addFlame(pos: THREE.Vector3, color: number, intensity: number, size: number) {
    const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: fxTex("flame_05"), color: 0xffd890, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    flame.center.set(0.5, 0.15);
    flame.scale.set(size * 0.45, size, 1);
    flame.position.copy(pos);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: fxTex("light_01"), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.5 }));
    glow.scale.setScalar(size * 3);
    glow.position.copy(pos).add(new THREE.Vector3(0, size * 0.3, 0));
    const light = new THREE.PointLight(color, intensity, 16, 1.6);
    light.position.copy(pos).add(new THREE.Vector3(0, 0.15, 0));
    this.scene.add(flame, glow, light);
    this.flames.push({ light, flame, glow, base: intensity, seed: Math.random() * 10 });
  }

  // ───────── 出陣の案内 ─────────
  /** 手札を持っている間: 兵を置ける範囲を金色に、それ以外の戦場を赤く塗る。zones は [x0, x1, z0, z1]。 */
  showDeployHint(zones: [number, number, number, number][] | null) {
    for (const m of this.zoneMeshes) {
      this.scene.remove(m);
      m.geometry.dispose();
    }
    this.zoneMeshes = [];
    this.hintOn = !!zones;
    if (!zones) return;
    const ok = new THREE.MeshBasicMaterial({ color: 0xffd86a, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false });
    const ng = new THREE.MeshBasicMaterial({ color: 0x8a1a10, transparent: true, opacity: 0.28, depthWrite: false });
    const add = (x0: number, x1: number, z0: number, z1: number, mat: THREE.Material, y: number) => {
      if (x1 - x0 < 0.01 || z1 - z0 < 0.01) return;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), mat);
      m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
      m.renderOrder = 2;
      this.scene.add(m);
      this.zoneMeshes.push(m);
    };
    for (const [x0, x1, z0, z1] of zones) add(x0, x1, z0, z1, ok, TILE_TOP + 0.03);
    // 置けない所: 戦場を細かい帯に切って、どの帯にも入らない所を赤く
    const xs = [-HALF_W, HALF_W, ...zones.flatMap((q) => [q[0], q[1]])].sort((a, b) => a - b);
    const zs = [-HALF_D, HALF_D, ...zones.flatMap((q) => [q[2], q[3]])].sort((a, b) => a - b);
    for (let i = 0; i < xs.length - 1; i++)
      for (let j = 0; j < zs.length - 1; j++) {
        const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2;
        if (Math.abs(cx) > HALF_W || Math.abs(cz) > HALF_D) continue;
        if (zones.some(([x0, x1, z0, z1]) => cx >= x0 && cx <= x1 && cz >= z0 && cz <= z1)) continue;
        add(Math.max(-HALF_W, xs[i]), Math.min(HALF_W, xs[i + 1]), Math.max(-HALF_D, zs[j]), Math.min(HALF_D, zs[j + 1]), ng, TILE_TOP + 0.028);
      }
  }

  // ───────── 入力 ─────────
  /** 画面上の点が指す駒(立ち絵の透明部分は無視)。 */
  pickUnit(clientX: number, clientY: number): number | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera);
    const hits = this.ray.intersectObjects(this.pieceLayer.children, true);
    for (const h of hits) {
      let o: THREE.Object3D | null = h.object;
      while (o && o.userData.uid === undefined) o = o.parent;
      if (!o) continue;
      if (h.uv && h.object.userData.alphaTest && !h.object.userData.alphaTest(h.uv)) continue;
      return o.userData.uid;
    }
    return null;
  }

  /** 画面上の点の真下にある地面の点。 */
  groundPoint(clientX: number, clientY: number, h = TILE_TOP): THREE.Vector3 | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera);
    return this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -h), new THREE.Vector3());
  }

  /** 盤上の座標から画面座標へ(UI の吹き出し配置用)。 */
  toScreen(v: THREE.Vector3): { x: number; y: number } {
    const p = v.clone().project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height };
  }

  // ───────── 演出 ─────────
  shake(amount: number) {
    this.shakeAmt = Math.max(this.shakeAmt, amount);
  }

  burst(pos: THREE.Vector3, color: number, n: number, opt: { speed?: number; up?: number; g?: number; size?: number; life?: number; spread?: number; grow?: number; tex?: FxName } = {}) {
    const kinds: FxName[] = opt.tex ? [opt.tex] : ["circle_05", "star_04", "circle_05", "star_06"];
    for (let i = 0; i < n; i++) {
      const k = kinds[i % kinds.length];
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: fxTex(k), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      const size = (opt.size ?? 0.14) * (0.6 + Math.random() * 0.8) * (k.startsWith("star") ? 2.2 : 1.6);
      s.scale.setScalar(size);
      s.material.rotation = Math.random() * Math.PI;
      const sp = opt.spread ?? 0.15;
      s.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * sp, (Math.random() - 0.5) * sp, (Math.random() - 0.5) * sp));
      const a = Math.random() * Math.PI * 2;
      const spd = (opt.speed ?? 1.6) * (0.4 + Math.random() * 0.8);
      const v = new THREE.Vector3(Math.cos(a) * spd, (opt.up ?? 1.5) * (0.5 + Math.random()), Math.sin(a) * spd);
      const life = (opt.life ?? 0.8) * (0.6 + Math.random() * 0.6);
      this.fxLayer.add(s);
      this.particles.push({ s, v, life, max: life, g: opt.g ?? 3, size, grow: opt.grow ?? 0, spin: (Math.random() - 0.5) * 4 });
    }
  }

  /** 光の柱(昇格・出陣): Wesnoth の聖なる光の帯を連番で流す。 */
  async pillar(pos: THREE.Vector3, color: number, dur = 900) {
    const frames = [1, 2, 3, 4, 5, 6, 7].map((i) => tex(`assets/ext/w/halo/holy/light-beam-${i}.png`));
    const mat = new THREE.SpriteMaterial({ map: frames[0], color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const s = new THREE.Sprite(mat);
    s.center.set(0.5, 0.04);
    s.position.copy(pos).setY(TILE_TOP);
    this.fxLayer.add(s);
    await tween(dur, (k) => {
      mat.map = frames[Math.min(frames.length - 1, Math.floor(k * frames.length * 1.6) % frames.length)];
      mat.opacity = Math.sin(k * Math.PI) * 1.1;
      s.scale.set(0.95 + k * 0.2, (0.6 + k * 2.6) * 1.0, 1);
    });
    this.fxLayer.remove(s);
    mat.dispose();
  }

  /** 地面に広がる輪(着地の土ぼこり・衝撃)。 */
  async ringWave(pos: THREE.Vector3, color: number, size = 1.4, dur = 500) {
    const mat = new THREE.MeshBasicMaterial({ map: fxTex("circle_04"), color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.copy(pos).setY(TILE_TOP + 0.02);
    this.fxLayer.add(m);
    await tween(dur, (k) => {
      m.scale.setScalar(0.3 + k * size);
      mat.opacity = 1 - k;
    }, ease.outCubic);
    this.fxLayer.remove(m);
    m.geometry.dispose();
    mat.dispose();
  }

  /** 画面上で from→to の向き(ラジアン、上向きが 0)。 */
  private screenAngle(from: THREE.Vector3, to: THREE.Vector3) {
    const a = from.clone().project(this.camera);
    const b = to.clone().project(this.camera);
    const aspect = this.camera.aspect;
    return Math.atan2(b.y - a.y, (b.x - a.x) * aspect) - Math.PI / 2;
  }

  /** Wesnoth の連番の絵を一度だけ再生する(着弾・爆発)。 */
  async flipbook(pos: THREE.Vector3, prefix: string, n: number, size: number, dur: number, color = 0xffffff) {
    const frames = Array.from({ length: n }, (_, i) => tex(`assets/ext/w/${prefix}${i + 1}.png`));
    const mat = new THREE.SpriteMaterial({ map: frames[0], color, transparent: true, depthWrite: false, depthTest: false });
    const s = new THREE.Sprite(mat);
    const im = frames[0].image as HTMLImageElement;
    s.scale.set(size * (im.width / Math.max(im.width, im.height)), size * (im.height / Math.max(im.width, im.height)), 1);
    s.position.copy(pos);
    s.renderOrder = 5;
    this.fxLayer.add(s);
    await tween(dur, (k) => {
      mat.map = frames[Math.min(n - 1, Math.floor(k * n))];
    });
    this.fxLayer.remove(s);
    mat.dispose();
  }

  /** 矢・投げ槍・石・魔法弾を飛ばす(Wesnoth の投射物の絵)。 */
  async projectile(from: THREE.Vector3, to: THREE.Vector3, kind: Projectile) {
    if (kind === "lightning") return this.lightning(from, to);
    const spec = SHOT[kind];
    const frames = spec.frames ? Array.from({ length: spec.frames }, (_, i) => tex(`assets/ext/w/projectiles/${spec.img}${i + 1}.png`)) : [tex(`assets/ext/w/projectiles/${spec.img}.png`)];
    const mat = new THREE.SpriteMaterial({ map: frames[0], color: spec.tint ?? 0xffffff, transparent: true, depthWrite: false });
    const s = new THREE.Sprite(mat);
    s.scale.setScalar(spec.size);
    s.renderOrder = 4;
    const g = new THREE.Group();
    g.add(s);
    let light: THREE.PointLight | null = null;
    const col = ORB[kind];
    if (col !== undefined) {
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: fxTex("light_01"), color: col, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 }));
      glow.scale.setScalar(spec.size * 1.3);
      g.add(glow);
      light = new THREE.PointLight(col, 4, 4, 2);
      g.add(light);
    }
    this.fxLayer.add(g);
    const dist = from.distanceTo(to);
    const arc = kind === "arrow" ? 0.25 + dist * 0.12 : kind === "stone" || kind === "spear" || kind === "poison" ? 0.3 + dist * 0.15 : kind === "bolt" ? 0.1 : 0.35;
    const dur = 260 + dist * 70;
    const prev = from.clone();
    let t = 0;
    const solid = kind === "arrow" || kind === "bolt" || kind === "spear" || kind === "stone";
    await tween(dur, (k) => {
      const p = from.clone().lerp(to, k);
      p.y += Math.sin(k * Math.PI) * arc;
      g.position.copy(p);
      if (spec.spin) mat.rotation += 0.35;
      else if (k > 0) mat.rotation = this.screenAngle(prev, p);
      if (frames.length > 1) mat.map = frames[Math.floor(k * frames.length * 2) % frames.length];
      if (col !== undefined && t++ % 2 === 0)
        this.burst(p, col, kind === "fire" ? 2 : 1, { speed: 0.15, up: kind === "fire" ? 0.5 : 0.1, g: kind === "fire" ? -0.6 : 0, size: kind === "fire" ? 0.22 : 0.14, life: 0.35, tex: kind === "fire" ? "fire_01" : "circle_05" });
      prev.copy(p);
    }, solid ? ease.linear : ease.inOutCubic);
    this.fxLayer.remove(g);
    mat.dispose();
    if (light) light.dispose();
    if (kind === "fire") void this.flipbook(to, "projectiles/fireball-impact-", 16, 1.1, 520);
    else if (col !== undefined) void this.flipbook(to, "halo/teleport-", 9, 0.9, 360, col);
  }

  /** 稲妻: Kenney の稲光を from→to に引き伸ばして一瞬光らせる。 */
  async lightning(from: THREE.Vector3, to: THREE.Vector3) {
    const mid = from.clone().lerp(to, 0.5);
    const a = from.clone().project(this.camera), b = to.clone().project(this.camera);
    const len = from.distanceTo(to);
    const mats: THREE.SpriteMaterial[] = [];
    for (const [n, col, w] of [["spark_05", 0x9fd8ff, 0.9], ["spark_06", 0xffffff, 0.55]] as const) {
      const m = new THREE.SpriteMaterial({ map: fxTex(n), color: col, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
      m.rotation = Math.atan2(b.y - a.y, (b.x - a.x) * this.camera.aspect) - Math.PI / 2;
      const s = new THREE.Sprite(m);
      s.scale.set(w, len * 1.15, 1);
      s.position.copy(mid);
      s.renderOrder = 5;
      this.fxLayer.add(s);
      mats.push(m);
    }
    const light = new THREE.PointLight(0x9fd8ff, 12, 6, 2);
    light.position.copy(to);
    this.fxLayer.add(light);
    this.burst(to, 0x9fd8ff, 8, { speed: 0.6, up: 0.4, g: 0, size: 0.18, life: 0.35, tex: "star_06" });
    await tween(300, (k) => {
      for (const m of mats) m.opacity = (1 - k) * (Math.random() > 0.3 ? 1 : 0.3);
      light.intensity = 12 * (1 - k);
    });
    for (const m of mats) {
      this.fxLayer.children.filter((c) => (c as THREE.Sprite).material === m).forEach((c) => this.fxLayer.remove(c));
      m.dispose();
    }
    this.fxLayer.remove(light);
    light.dispose();
  }

  /** 炎の息: Kenney の炎の粒を直線上に吹き出す。 */
  async breath(from: THREE.Vector3, to: THREE.Vector3, color = 0xff7a2a) {
    const light = new THREE.PointLight(color, 0, 6, 2);
    this.fxLayer.add(light);
    const dir = to.clone().sub(from);
    await tween(620, (k) => {
      for (let i = 0; i < 4; i++) {
        const f = Math.min(1, k * 1.4) * Math.random();
        const p = from.clone().addScaledVector(dir, f);
        this.burst(p, Math.random() > 0.3 ? color : 0xffd36b, 1, { speed: 0.25, up: 0.5, g: -0.8, size: 0.24 + f * 0.2, life: 0.45, grow: 1.2, tex: i % 2 ? "fire_01" : "flame_05" });
      }
      light.position.copy(from.clone().addScaledVector(dir, Math.min(1, k * 1.4) * 0.7));
      light.intensity = Math.sin(k * Math.PI) * 14;
    });
    this.fxLayer.remove(light);
    light.dispose();
  }

  /** 地面に浮かぶ魔法陣(範囲攻撃・状態異常)。 */
  async glyph(pos: THREE.Vector3, color: number, dur = 600) {
    const mat = new THREE.MeshBasicMaterial({ map: fxTex("magic_02"), color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.copy(pos).setY(TILE_TOP + 0.03);
    this.fxLayer.add(m);
    await tween(dur, (k) => {
      m.scale.setScalar(1.1 - k * 0.4);
      m.rotation.z = k * 2;
      mat.opacity = Math.sin(k * Math.PI);
    });
    this.fxLayer.remove(m);
    m.geometry.dispose();
    mat.dispose();
  }

  // ───────── 毎フレーム ─────────
  private update(dt: number, t: number) {
    // 炎のゆらぎ
    for (const f of this.flames) {
      const tt = t + f.seed;
      const fl = 0.85 + Math.sin(tt * 9.1) * 0.06 + Math.sin(tt * 23.3) * 0.04 + Math.sin(tt * 3.7) * 0.05;
      f.light.intensity = f.base * fl;
      f.flame.material.opacity = 0.8 + fl * 0.2;
      f.flame.scale.y = f.flame.scale.x * 2.2 * (0.9 + fl * 0.12);
      f.glow.material.opacity = 0.45 * fl;
    }
    // 出陣の案内のゆらぎ
    if (this.hintOn && this.zoneMeshes[0]) (this.zoneMeshes[0].material as THREE.MeshBasicMaterial).opacity = 0.14 + 0.06 * Math.sin(t * 4);
    for (const w of this.waters) w.offset.set(Math.sin(t * 0.4) * 0.05, t * 0.04);
    this.updateDaylight(dt);
    // パーティクル
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.v.y -= p.g * dt;
      p.s.position.addScaledVector(p.v, dt);
      const k = Math.max(0, p.life / p.max);
      p.s.material.opacity = k;
      p.s.material.rotation += p.spin * dt;
      p.s.scale.setScalar(p.size * (1 + (1 - k) * p.grow));
      if (p.life <= 0) {
        this.fxLayer.remove(p.s);
        p.s.material.dispose();
        this.particles.splice(i, 1);
      }
    }
    // カメラ
    const cam = this.camera;
    if (this.orbit) {
      const a = t * 0.06;
      const r = this.camBase.length();
      cam.position.set(Math.sin(a) * r * 0.75, this.camBase.y * 0.95, Math.cos(a) * r * 0.75);
    } else {
      cam.position.copy(this.camBase);
      cam.position.x += Math.sin(t * 0.35) * 0.05;
      cam.position.y += Math.sin(t * 0.5) * 0.03;
    }
    if (this.shakeAmt > 0.001) {
      cam.position.x += (Math.random() - 0.5) * this.shakeAmt;
      cam.position.y += (Math.random() - 0.5) * this.shakeAmt;
      this.shakeAmt *= Math.pow(0.02, dt);
    }
    cam.lookAt(this.camTarget);
    if (this.built) this.composer.render();
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloom.resolution.set(w / 2, h / 2);
    this.cam.aspect = w / h;
    // UI に隠れない帯の中に盤が収まる距離を求める
    const band = Math.max(0.35, (h - this.insets.top - this.insets.bottom) / h);
    const offY = (this.insets.bottom - this.insets.top) / 2;
    this.cam.setViewOffset(w, h, 0, offY, w, h);
    this.cam.fov = w / h < 0.8 ? 42 : 34;
    const dir = (w / h < 0.8 ? new THREE.Vector3(0, 1.5, 0.92) : new THREE.Vector3(0, 1.05, 1.0)).normalize();
    const corners: THREE.Vector3[] = [];
    const hw = BOARD_W / 2 + 0.1, hd = BOARD_D / 2 + (w / h < 0.8 ? 0.2 : 0.6);
    for (const x of [-hw, hw]) for (const z of [-hd, hd]) for (const y of [0, z < 0 ? 1.1 : 0.4]) corners.push(new THREE.Vector3(x, y, z));
    const fits = (d: number) => {
      this.cam.position.copy(dir).multiplyScalar(d).add(this.camTarget);
      this.cam.lookAt(this.camTarget);
      this.cam.updateProjectionMatrix();
      this.cam.updateMatrixWorld();
      // setViewOffset を無視した素の投影で判定する
      const m = new THREE.Matrix4().makePerspective(
        -Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)) * this.cam.aspect * 0.1,
        Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)) * this.cam.aspect * 0.1,
        Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)) * 0.1,
        -Math.tan(THREE.MathUtils.degToRad(this.cam.fov / 2)) * 0.1,
        0.1,
        200,
      );
      return corners.every((c) => {
        const p = c.clone().applyMatrix4(this.cam.matrixWorldInverse).applyMatrix4(m);
        return Math.abs(p.x) <= 0.97 && Math.abs(p.y) <= band * 0.97;
      });
    };
    let lo = 4, hi = 60;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    this.camBase.copy(dir).multiplyScalar(hi).add(this.camTarget);
    this.cam.position.copy(this.camBase);
    this.cam.updateProjectionMatrix();
  }

  private get cam() {
    return this.camera;
  }
}
