// 3D の舞台: 卓・盤・城・小物・光・カメラ・マスの強調表示・演出。
// 絵と形はすべて外部素材: Poly Haven(モデル・PBR・HDRI)、Wesnoth(地形・地図・投射物・光輪)、Kenney(粒子)。
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { COLS, ROWS } from "./rules.ts";
import { envMap, fxTex, model, part, tex, type FxName, type ModelName } from "./ext.ts";
import { onFrame, tween, ease } from "./tween.ts";

export const CELL = 1.08;
const TILE = 0.97;
export const TILE_TOP = 0.07;
const BOARD_W = COLS * CELL;
const BOARD_D = ROWS * CELL;
const SLAB_W = BOARD_W + 1.9;
const SLAB_D = BOARD_D + 4.1;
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
export type HL = "move" | "attack" | "ranged" | "deploy" | "select" | "last" | "hover" | "threat" | "reach";

const HL_STYLE: Record<HL, { color: number; tex: FxName; opacity: number; add: boolean; pulse: number; scale: number; spin?: number }> = {
  move: { color: 0x5cb8ff, tex: "circle_02", opacity: 0.95, add: true, pulse: 0.25, scale: 0.92 },
  deploy: { color: 0xffc94a, tex: "magic_01", opacity: 1, add: true, pulse: 0.25, scale: 1.05, spin: 0.3 },
  attack: { color: 0xff4a3d, tex: "magic_03", opacity: 1, add: true, pulse: 0.15, scale: 1.05, spin: 0.6 },
  ranged: { color: 0xffa060, tex: "magic_04", opacity: 1, add: true, pulse: 0.15, scale: 1.05, spin: 0.6 },
  select: { color: 0xffd76a, tex: "circle_03", opacity: 1, add: true, pulse: 0.3, scale: 1.0 },
  last: { color: 0xffb347, tex: "circle_05", opacity: 0.4, add: true, pulse: 0, scale: 1.1 },
  hover: { color: 0xffffff, tex: "circle_05", opacity: 0.38, add: true, pulse: 0, scale: 1.1 },
  threat: { color: 0xff4a3d, tex: "circle_05", opacity: 0.5, add: true, pulse: 0.15, scale: 1.15 },
  reach: { color: 0x7fc8ff, tex: "circle_05", opacity: 0.4, add: true, pulse: 0, scale: 1.1 },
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
  tiles: THREE.Mesh[] = [];
  overlays: THREE.Mesh[][] = [];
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

  cellPos(x: number, y: number, h = TILE_TOP): THREE.Vector3 {
    return new THREE.Vector3((x - (COLS - 1) / 2) * CELL, h, -(y - (ROWS - 1) / 2) * CELL);
  }

  // ───────── 構築 ─────────
  private buildLights() {
    this.scene.add(new THREE.HemisphereLight(0xffe7c4, 0x2b1a10, 0.35));
    const key = new THREE.DirectionalLight(0xffe2bd, 2.2);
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
    // 革張りの台座
    const leather = pbr("brown_leather", 2.2, { color: 0x9a4a3a });
    const cover = new THREE.Mesh(new RoundedBoxGeometry(SLAB_W + 0.7, 0.26, SLAB_D + 0.7, 3, 0.08), leather);
    cover.position.y = -0.2;
    cover.castShadow = cover.receiveShadow = true;
    this.scene.add(cover);
    // 盤面: Wesnoth の大陸の地図(羊皮紙)
    const mapTex = tex("assets/ext/art/wesnoth.webp").clone();
    mapTex.center.set(0.5, 0.5);
    mapTex.rotation = Math.PI / 2;
    mapTex.needsUpdate = true;
    const edge = pbr("brown_leather", 0.6, { color: 0x6a3a2a });
    const parch = new THREE.Mesh(new THREE.BoxGeometry(SLAB_W, 0.12, SLAB_D), [edge, edge, new THREE.MeshStandardMaterial({ map: mapTex, roughness: 0.92, color: 0xf2e6d0 }), edge, edge, edge]);
    parch.position.y = -0.06;
    parch.receiveShadow = true;
    this.scene.add(parch);
    // マスの下の革のくぼみ
    const well = new THREE.Mesh(new RoundedBoxGeometry(BOARD_W + 0.34, 0.06, BOARD_D + 0.34, 2, 0.03), pbr("fabric_leather_02", 1.5, { color: 0x5a3a2a }));
    well.position.y = 0.01;
    well.receiveShadow = true;
    this.scene.add(well);
    // マス: Wesnoth の地形(自陣=草原、敵陣=荒れ地)
    const mine = ["grass1", "grass2", "grass3"].map((n) => tex(`assets/ext/w/tile/${n}.png`, { pixel: true }));
    const foe = ["dirt1", "dirt2", "dirt3"].map((n) => tex(`assets/ext/w/tile/${n}.png`, { pixel: true }));
    const geo = new RoundedBoxGeometry(TILE, 0.08, TILE, 2, 0.035);
    const ovGeo = new THREE.PlaneGeometry(TILE, TILE);
    ovGeo.rotateX(-Math.PI / 2);
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const t = (y < ROWS / 2 ? mine : foe)[(x * 2 + y) % 3];
        const shade = (x + y) % 2 ? 0.86 : 1;
        const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: t, roughness: 0.92, color: new THREE.Color(shade, shade, shade) }));
        m.position.copy(this.cellPos(x, y, TILE_TOP - 0.04));
        m.receiveShadow = true;
        m.userData.cell = [x, y];
        this.scene.add(m);
        this.tiles.push(m);
      }
    }
    for (let y = 0; y < ROWS; y++) {
      this.overlays[y] = [];
      for (let x = 0; x < COLS; x++) {
        const o = new THREE.Mesh(ovGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0 }));
        o.position.copy(this.cellPos(x, y, TILE_TOP + 0.004));
        o.visible = false;
        o.renderOrder = 2;
        o.userData = { kind: null, phase: Math.random() * 6 };
        this.scene.add(o);
        this.overlays[y][x] = o;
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
      const span = BOARD_W + 0.4;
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
    wall(-(BOARD_D / 2 + 1.05), 0.1, true, false);
    wall(BOARD_D / 2 + 1.0, 0.045, false, true);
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

  // ───────── 強調表示 ─────────
  clearHighlights(kinds?: HL[]) {
    for (const row of this.overlays)
      for (const o of row) {
        if (!kinds || kinds.includes(o.userData.kind)) {
          o.visible = false;
          o.userData.kind = null;
        }
      }
  }

  highlight(x: number, y: number, kind: HL) {
    const o = this.overlays[y]?.[x];
    if (!o) return;
    const st = HL_STYLE[kind];
    const m = o.material as THREE.MeshBasicMaterial;
    m.map = fxTex(st.tex);
    m.color.setHex(st.color);
    m.blending = st.add ? THREE.AdditiveBlending : THREE.NormalBlending;
    m.needsUpdate = true;
    o.scale.setScalar(st.scale);
    o.rotation.y = 0;
    o.userData.kind = kind;
    o.userData.base = st.opacity;
    o.userData.pulse = st.pulse;
    o.userData.spin = st.spin ?? 0;
    o.visible = true;
  }

  kindAt(x: number, y: number): HL | null {
    return this.overlays[y]?.[x]?.userData.kind ?? null;
  }

  // ───────── 入力 ─────────
  /**
   * 画面上の点が指すマスを返す。立ち絵が手前のマスにかぶさるので、
   * cell は「見えている駒(なければマス)」、tile は「立ち絵を無視した床のマス」。
   */
  pick(clientX: number, clientY: number): { cell: [number, number] | null; uid: number | null; tile: [number, number] | null } {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera);
    const tileHit = this.ray.intersectObjects(this.tiles, true)[0];
    let tile: [number, number] | null = null;
    for (let o: THREE.Object3D | null = tileHit?.object ?? null; o; o = o.parent) if (o.userData.cell) { tile = o.userData.cell; break; }
    return { ...this.pickVisible(), tile };
  }

  private pickVisible(): { cell: [number, number] | null; uid: number | null } {
    const hits = this.ray.intersectObjects([...this.pieceLayer.children, ...this.tiles], true);
    for (const h of hits) {
      let o: THREE.Object3D | null = h.object;
      while (o && o.userData.uid === undefined && o.userData.cell === undefined) o = o.parent;
      if (!o) continue;
      if (o.userData.uid !== undefined) {
        // 立ち絵の透明部分は無視する
        if (h.uv && h.object.userData.alphaTest && !h.object.userData.alphaTest(h.uv)) continue;
        return { cell: o.userData.cellRef ? o.userData.cellRef() : null, uid: o.userData.uid };
      }
      return { cell: o.userData.cell, uid: null };
    }
    return { cell: null, uid: null };
  }

  /** 画面上の点の真下にある床の点(ドラッグ中の駒を動かす用)。 */
  groundPoint(clientX: number, clientY: number, h = TILE_TOP): THREE.Vector3 | null {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera);
    return this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -h), new THREE.Vector3());
  }

  /** 画面上の点の下のマス(立ち絵は無視)。 */
  tileAt(clientX: number, clientY: number): [number, number] | null {
    const p = this.groundPoint(clientX, clientY);
    if (!p) return null;
    const x = Math.round(p.x / CELL + (COLS - 1) / 2);
    const y = Math.round(-p.z / CELL + (ROWS - 1) / 2);
    return x >= 0 && x < COLS && y >= 0 && y < ROWS ? [x, y] : null;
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
    // 強調表示のゆらぎ
    for (const row of this.overlays)
      for (const o of row) {
        if (!o.visible) continue;
        const m = o.material as THREE.MeshBasicMaterial;
        m.opacity = o.userData.base * (1 - o.userData.pulse + o.userData.pulse * (0.5 + 0.5 * Math.sin(t * 4 + o.userData.phase)));
        if (o.userData.spin) o.rotation.y += o.userData.spin * dt;
      }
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
    const dir = new THREE.Vector3(0, 1.5, 0.92).normalize();
    const corners: THREE.Vector3[] = [];
    const hw = BOARD_W / 2 + 0.35, hd = BOARD_D / 2 + (w / h < 0.8 ? 0.6 : 1.25);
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
