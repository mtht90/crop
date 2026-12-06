// 3D の舞台: 卓・盤・城・小物・光・カメラ・マスの強調表示・パーティクル。
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { COLS, ROWS } from "./rules.ts";
import * as TX from "./textures.ts";
import { onFrame, tween, ease } from "./tween.ts";

export const CELL = 1.08;
const TILE = 0.97;
export const TILE_TOP = 0.07;
const BOARD_W = COLS * CELL;
const BOARD_D = ROWS * CELL;
const SLAB_W = BOARD_W + 1.9;
const SLAB_D = BOARD_D + 4.1;

export type Projectile = "arrow" | "bolt" | "spear" | "stone" | "magic" | "dark" | "holy" | "fire" | "cold" | "poison" | "lightning" | "water";
const ORB: Record<string, number> = { magic: 0x8fd3ff, dark: 0xa45cff, holy: 0xfff2b0, fire: 0xff7a2a, cold: 0xbfeaff, poison: 0x9be070, water: 0x5fb6ff };
export type HL = "move" | "attack" | "ranged" | "deploy" | "select" | "last" | "hover" | "threat" | "reach";

const HL_STYLE: Record<HL, { color: number; tex: "glow" | "ring" | "cross"; opacity: number; add: boolean; pulse: number }> = {
  move: { color: 0x4fb0ff, tex: "glow", opacity: 0.85, add: true, pulse: 0.25 },
  deploy: { color: 0xffc94a, tex: "glow", opacity: 0.8, add: true, pulse: 0.25 },
  attack: { color: 0xffffff, tex: "cross", opacity: 1, add: false, pulse: 0.12 },
  ranged: { color: 0xffd0a0, tex: "cross", opacity: 1, add: false, pulse: 0.12 },
  select: { color: 0xffd76a, tex: "ring", opacity: 1, add: true, pulse: 0.3 },
  last: { color: 0xffb347, tex: "glow", opacity: 0.32, add: true, pulse: 0 },
  hover: { color: 0xffffff, tex: "glow", opacity: 0.35, add: true, pulse: 0 },
  threat: { color: 0xff4a3d, tex: "glow", opacity: 0.38, add: true, pulse: 0.15 },
  reach: { color: 0x7fc8ff, tex: "glow", opacity: 0.3, add: true, pulse: 0 },
};

interface Particle {
  s: THREE.Sprite;
  v: THREE.Vector3;
  life: number;
  max: number;
  g: number;
  size: number;
  grow: number;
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
  private hlTex: Record<string, THREE.Texture>;
  private particles: Particle[] = [];
  private sparkTex = TX.sparkTexture();
  private shakeAmt = 0;
  private camBase = new THREE.Vector3();
  private camTarget = new THREE.Vector3(0, 0, 0.2);
  private candleLight!: THREE.PointLight;
  private flame!: THREE.Mesh;
  private flameGlow!: THREE.Sprite;
  insets = { top: 70, bottom: 200, left: 0, right: 0 };
  /** タイトル画面ではカメラをゆっくり回す。 */
  orbit = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene.background = new THREE.Color(0x0d0805);
    this.scene.fog = new THREE.Fog(0x0d0805, 22, 46);

    this.hlTex = { glow: TX.squareGlowTexture(), ring: TX.ringTexture(), cross: TX.crossTexture() };
    this.buildLights();
    this.buildTable();
    this.buildBoard();
    this.buildCastles();
    this.buildProps();
    this.scene.add(this.pieceLayer, this.fxLayer);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.5, 0.86);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    onFrame((dt, t) => this.update(dt, t));
    window.addEventListener("resize", () => this.resize());
    this.resize();
  }

  cellPos(x: number, y: number, h = TILE_TOP): THREE.Vector3 {
    return new THREE.Vector3((x - (COLS - 1) / 2) * CELL, h, -(y - (ROWS - 1) / 2) * CELL);
  }

  // ───────── 構築 ─────────
  private buildLights() {
    this.scene.add(new THREE.HemisphereLight(0xffe7c4, 0x2b1a10, 0.75));
    const key = new THREE.DirectionalLight(0xffe2bd, 2.1);
    key.position.set(-5, 12, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const sc = key.shadow.camera;
    sc.left = -9;
    sc.right = 9;
    sc.top = 9;
    sc.bottom = -9;
    sc.near = 1;
    sc.far = 40;
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 4;
    this.scene.add(key);
    const rim = new THREE.DirectionalLight(0x8fb2ff, 0.55);
    rim.position.set(4, 6, -10);
    this.scene.add(rim);
  }

  private buildTable() {
    const wood = TX.woodTexture();
    const table = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ map: wood, roughness: 0.82, color: 0x9a7a62 }));
    table.rotation.x = -Math.PI / 2;
    table.position.y = -0.34;
    table.receiveShadow = true;
    this.scene.add(table);
  }

  private buildBoard() {
    // 赤い革表紙の本(盤の台座)
    const cover = new THREE.Mesh(
      new RoundedBoxGeometry(SLAB_W + 0.7, 0.26, SLAB_D + 0.7, 3, 0.08),
      new THREE.MeshStandardMaterial({ map: TX.leatherTexture("#6e1a17"), roughness: 0.6, metalness: 0.05 }),
    );
    cover.position.y = -0.2;
    cover.castShadow = cover.receiveShadow = true;
    this.scene.add(cover);
    // 金の角金具
    const gold = new THREE.MeshStandardMaterial({ color: 0xc8a24a, metalness: 0.85, roughness: 0.32 });
    for (const sx of [-1, 1])
      for (const sz of [-1, 1]) {
        const c = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.3, 0.7), gold);
        c.position.set(sx * (SLAB_W / 2 + 0.2), -0.19, sz * (SLAB_D / 2 + 0.2));
        c.castShadow = true;
        this.scene.add(c);
      }
    // 羊皮紙の盤面
    const ppu = 120;
    const inner = { x: (SLAB_W - BOARD_W) / 2, y: (SLAB_D - BOARD_D) / 2, w: BOARD_W, h: BOARD_D };
    const parch = new THREE.Mesh(
      new THREE.BoxGeometry(SLAB_W, 0.12, SLAB_D),
      [
        new THREE.MeshStandardMaterial({ color: 0xd9c49a, roughness: 0.95 }),
        new THREE.MeshStandardMaterial({ color: 0xd9c49a, roughness: 0.95 }),
        new THREE.MeshStandardMaterial({ map: TX.parchmentTexture(SLAB_W, SLAB_D, ppu, inner), roughness: 0.92 }),
        new THREE.MeshStandardMaterial({ color: 0xd9c49a }),
        new THREE.MeshStandardMaterial({ color: 0xd9c49a, roughness: 0.95 }),
        new THREE.MeshStandardMaterial({ color: 0xd9c49a, roughness: 0.95 }),
      ],
    );
    parch.position.y = -0.06;
    parch.receiveShadow = true;
    this.scene.add(parch);
    // マス
    const enemyTex = [TX.tileTexture("#e9cdc6", 3), TX.tileTexture("#e4c4bd", 8)];
    const mineTex = [TX.tileTexture("#cfd8e8", 5), TX.tileTexture("#c6d0e3", 9)];
    const geo = new RoundedBoxGeometry(TILE, 0.08, TILE, 2, 0.035);
    const ovGeo = new THREE.PlaneGeometry(TILE, TILE);
    ovGeo.rotateX(-Math.PI / 2);
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const tex = (y < ROWS / 2 ? mineTex : enemyTex)[(x + y) % 2];
        const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.88 }));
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
    // 中央の境界線(自陣と敵陣)
    const line = new THREE.Mesh(new THREE.BoxGeometry(BOARD_W + 0.2, 0.02, 0.04), new THREE.MeshStandardMaterial({ color: 0x9a7438, metalness: 0.5, roughness: 0.4 }));
    line.position.set(0, TILE_TOP - 0.035, 0);
    this.scene.add(line);
  }

  private buildCastles() {
    const zTop = -(BOARD_D / 2 + 0.95);
    const zBot = BOARD_D / 2 + 0.95;
    this.scene.add(this.castle(0xc8463a, 0xd23c33, zTop, 1, true));
    this.scene.add(this.castle(0x3c6fd0, 0x3a6fd8, zBot, -1, false));
    // 生け垣と木
    const hedgeMat = new THREE.MeshStandardMaterial({ map: TX.paperTexture("#5c9a46", 4), roughness: 0.9 });
    const treeMat = new THREE.MeshStandardMaterial({ map: TX.paperTexture("#4f8c3f", 6), roughness: 0.9, flatShading: true });
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x7a5232, roughness: 0.9 });
    for (const z of [zTop + 0.62]) {
      for (let i = -2; i <= 2; i++) {
        const h = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), hedgeMat);
        h.scale.set(1.25, 0.75, 0.9);
        h.position.set(i * 1.05 + 0.5 * Math.sign(i || 1) * 0.2, 0.08, z);
        h.castShadow = true;
        this.scene.add(h);
      }
    }
    const tree = (x: number, z: number, s: number) => {
      const g = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.4, 6), trunkMat);
      trunk.position.y = 0.2;
      g.add(trunk);
      for (let i = 0; i < 3; i++) {
        const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28 - i * 0.04, 0), treeMat);
        b.position.set((i - 1) * 0.12, 0.5 + i * 0.16, (i % 2) * 0.08);
        b.castShadow = true;
        g.add(b);
      }
      g.scale.setScalar(s);
      g.position.set(x, -0.02, z);
      g.traverse((o) => (o.castShadow = true));
      return g;
    };
    this.scene.add(tree(-SLAB_W / 2 - 0.9, -2.5, 1.5), tree(SLAB_W / 2 + 0.8, -4.6, 1.2), tree(-SLAB_W / 2 - 1.2, 3.2, 1.1));
  }

  private castle(roof: number, banner: number, z: number, dir: number, tall: boolean): THREE.Group {
    const g = new THREE.Group();
    const brick = TX.brickTexture(tall ? "#d9b9a4" : "#aab6c8");
    brick.repeat.set(4, 1);
    const wallMat = new THREE.MeshStandardMaterial({ map: brick, roughness: 0.85 });
    const capMat = new THREE.MeshStandardMaterial({ color: tall ? 0xe8d2bf : 0xc5cfdd, roughness: 0.85 });
    const roofMat = new THREE.MeshStandardMaterial({ map: TX.paperTexture(`#${roof.toString(16).padStart(6, "0")}`, 12), roughness: 0.7 });
    const wallH = tall ? 0.75 : 0.32;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(BOARD_W + 0.6, wallH, 0.32), wallMat);
    wall.position.set(0, wallH / 2 - 0.02, z + dir * -0.05);
    wall.castShadow = wall.receiveShadow = true;
    g.add(wall);
    // 狭間(のこぎり状の上端)
    for (let i = 0; i < 13; i++) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.34), capMat);
      c.position.set(-BOARD_W / 2 - 0.1 + i * ((BOARD_W + 0.2) / 12), wallH + 0.06, wall.position.z);
      c.castShadow = true;
      g.add(c);
    }
    if (tall) {
      // 門
      const gate = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.36, 20, 1, false, 0, Math.PI), new THREE.MeshStandardMaterial({ color: 0x3a2416 }));
      gate.rotation.z = Math.PI / 2;
      gate.rotation.y = Math.PI / 2;
      gate.position.set(0, 0.24, wall.position.z + 0.01);
      g.add(gate);
    }
    const towerH = tall ? 1.35 : 0.7;
    const towerXs = tall ? [-BOARD_W / 2 - 0.25, BOARD_W / 2 + 0.25] : [];
    for (const x of towerXs) {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.46, towerH, 20), wallMat);
      t.position.set(x, towerH / 2 - 0.02, wall.position.z);
      t.castShadow = t.receiveShadow = true;
      g.add(t);
      const r = new THREE.Mesh(new THREE.ConeGeometry(0.56, tall ? 0.9 : 0.55, 20), roofMat);
      r.position.set(x, towerH + (tall ? 0.43 : 0.26), wall.position.z);
      r.castShadow = true;
      g.add(r);
      // 盾の旗
      const shape = new THREE.Shape();
      shape.moveTo(-0.18, 0.2);
      shape.lineTo(0.18, 0.2);
      shape.lineTo(0.18, 0);
      shape.quadraticCurveTo(0.16, -0.18, 0, -0.26);
      shape.quadraticCurveTo(-0.16, -0.18, -0.18, 0);
      shape.closePath();
      const sh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: true, bevelSize: 0.015, bevelThickness: 0.015, bevelSegments: 2 }), [
        new THREE.MeshStandardMaterial({ color: banner, roughness: 0.5 }),
        new THREE.MeshStandardMaterial({ color: 0xd8b55a, metalness: 0.8, roughness: 0.3 }),
      ]);
      sh.position.set(x + (x > 0 ? -0.05 : 0.05), towerH * 0.62, wall.position.z + dir * 0.44);
      if (dir < 0) sh.rotation.y = Math.PI;
      g.add(sh);
      // 窓
      const win = new THREE.Mesh(new THREE.CircleGeometry(0.07, 12, 0, Math.PI), new THREE.MeshStandardMaterial({ color: 0x2b3a6a, emissive: tall ? 0x000000 : 0x000000 }));
      win.position.set(x, towerH * 0.82, wall.position.z + dir * 0.465);
      if (dir < 0) win.rotation.y = Math.PI;
      g.add(win);
    }
    return g;
  }

  private buildProps() {
    const L = -SLAB_W / 2 - 1.75;
    const R = SLAB_W / 2 + 1.75;
    // ろうそく
    const candle = new THREE.Group();
    const saucer = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 0.08, 28), new THREE.MeshStandardMaterial({ color: 0xc9a046, metalness: 0.85, roughness: 0.3 }));
    const wax = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.17, 1.3, 20), new THREE.MeshStandardMaterial({ color: 0xf3e9d4, roughness: 0.55, emissive: 0x3a2008, emissiveIntensity: 0.3 }));
    wax.position.y = 0.69;
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.035, 8, 20), saucer.material);
    handle.position.set(0.58, 0.08, 0);
    handle.rotation.x = Math.PI / 2;
    this.flame = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffe2a0 }));
    this.flame.scale.set(1, 2.2, 1);
    this.flame.position.y = 1.47;
    this.flameGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.sparkTex, color: 0xffa040, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9 }));
    this.flameGlow.scale.setScalar(1.3);
    this.flameGlow.position.y = 1.48;
    candle.add(saucer, wax, handle, this.flame, this.flameGlow);
    candle.position.set(L - 0.2, -0.3, -3.2);
    candle.traverse((o) => (o.castShadow = o !== this.flame && o !== this.flameGlow));
    this.scene.add(candle);
    this.candleLight = new THREE.PointLight(0xffa452, 14, 16, 1.6);
    this.candleLight.position.set(L - 0.2, 1.4, -3.2);
    this.scene.add(this.candleLight);
    // 本の山
    const book = (w: number, h: number, d: number, col: string) => {
      const pages = new THREE.MeshStandardMaterial({ color: 0xeee2c4, roughness: 0.9 });
      const coverM = new THREE.MeshStandardMaterial({ map: TX.leatherTexture(col), roughness: 0.6 });
      const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.03), [pages, coverM, coverM, coverM, pages, coverM]);
      m.castShadow = m.receiveShadow = true;
      return m;
    };
    const stack = new THREE.Group();
    [["#2f4f3a", 0.22], ["#6b2424", 0.18], ["#2d3b63", 0.2]].forEach(([c, h], i) => {
      const b = book(1.5 - i * 0.12, h as number, 2.0 - i * 0.15, c as string);
      b.position.y = 0.11 + i * 0.21;
      b.rotation.y = (i - 1) * 0.12;
      stack.add(b);
    });
    stack.position.set(L - 0.1, -0.33, -0.4);
    stack.rotation.y = 0.2;
    this.scene.add(stack);
    // インク壺と羽ペン
    const ink = new THREE.Group();
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.36, 24), new THREE.MeshStandardMaterial({ color: 0x141a30, roughness: 0.15, metalness: 0.2 }));
    pot.position.y = 0.18;
    const neck = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.05, 10, 24), new THREE.MeshStandardMaterial({ color: 0xc9a046, metalness: 0.8, roughness: 0.3 }));
    neck.rotation.x = Math.PI / 2;
    neck.position.y = 0.37;
    const fShape = new THREE.Shape();
    fShape.moveTo(0, 0);
    fShape.quadraticCurveTo(0.2, 0.6, 0.06, 1.6);
    fShape.quadraticCurveTo(-0.14, 0.7, 0, 0);
    const feather = new THREE.Mesh(new THREE.ShapeGeometry(fShape, 12), new THREE.MeshStandardMaterial({ color: 0xf6f1e6, side: THREE.DoubleSide, roughness: 0.8 }));
    feather.position.set(0.05, 0.3, 0);
    feather.rotation.set(-0.15, 0.4, -0.42);
    ink.add(pot, neck, feather);
    ink.position.set(L + 0.1, -0.33, 2.3);
    ink.traverse((o) => (o.castShadow = true));
    this.scene.add(ink);
    // 砂時計
    const hg = new THREE.Group();
    const woodM = new THREE.MeshStandardMaterial({ color: 0x6a4224, roughness: 0.6 });
    const glass = new THREE.MeshPhysicalMaterial({ color: 0xdfeeff, transparent: true, opacity: 0.28, roughness: 0.05, transmission: 0, depthWrite: false });
    for (const y of [0, 1.15]) {
      const d = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.1, 24), woodM);
      d.position.y = y + 0.05;
      hg.add(d);
    }
    for (let i = 0; i < 3; i++) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.1, 8), woodM);
      const a = (i / 3) * Math.PI * 2;
      p.position.set(Math.cos(a) * 0.34, 0.6, Math.sin(a) * 0.34);
      hg.add(p);
    }
    const top = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.5, 20, 1, true), glass);
    top.position.y = 0.85;
    top.rotation.x = Math.PI;
    const bot = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.5, 20, 1, true), glass);
    bot.position.y = 0.35;
    const sand = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.2, 20), new THREE.MeshStandardMaterial({ color: 0xd9a95a, roughness: 0.9 }));
    sand.position.y = 0.2;
    hg.add(top, bot, sand);
    hg.position.set(R + 0.1, -0.3, 1.0);
    hg.traverse((o) => (o.castShadow = o !== top && o !== bot));
    this.scene.add(hg);
    // 閉じた本と手紙
    const closed = book(1.6, 0.26, 2.1, "#5a3a22");
    closed.position.set(R, -0.2, -2.8);
    closed.rotation.y = -0.25;
    this.scene.add(closed);
    const letterM = new THREE.MeshStandardMaterial({ map: TX.paperTexture("#f1e8d6", 41), roughness: 0.95 });
    for (let i = 0; i < 3; i++) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.015, 0.75), letterM);
      l.position.set(R - 0.2 + i * 0.15, -0.325 + i * 0.016, 3.6 + i * 0.12);
      l.rotation.y = 0.4 - i * 0.35;
      l.receiveShadow = l.castShadow = true;
      this.scene.add(l);
    }
    const seal = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.03, 16), new THREE.MeshStandardMaterial({ color: 0x9e1b1b, roughness: 0.4 }));
    seal.position.set(R + 0.05, -0.27, 3.85);
    this.scene.add(seal);
    // 巻物
    const scroll = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.5, 16), new THREE.MeshStandardMaterial({ map: TX.paperTexture("#eadbb8", 44), roughness: 0.9 }));
    scroll.rotation.z = Math.PI / 2;
    scroll.rotation.y = 0.5;
    scroll.position.set(L + 0.2, -0.22, 4.4);
    scroll.castShadow = true;
    this.scene.add(scroll);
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
    m.map = this.hlTex[st.tex];
    m.color.setHex(st.color);
    m.blending = st.add ? THREE.AdditiveBlending : THREE.NormalBlending;
    m.needsUpdate = true;
    o.userData.kind = kind;
    o.userData.base = st.opacity;
    o.userData.pulse = st.pulse;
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

  burst(pos: THREE.Vector3, color: number, n: number, opt: { speed?: number; up?: number; g?: number; size?: number; life?: number; spread?: number; grow?: number } = {}) {
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.sparkTex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      const size = (opt.size ?? 0.14) * (0.6 + Math.random() * 0.8);
      s.scale.setScalar(size);
      const sp = opt.spread ?? 0.15;
      s.position.copy(pos).add(new THREE.Vector3((Math.random() - 0.5) * sp, (Math.random() - 0.5) * sp, (Math.random() - 0.5) * sp));
      const a = Math.random() * Math.PI * 2;
      const spd = (opt.speed ?? 1.6) * (0.4 + Math.random() * 0.8);
      const v = new THREE.Vector3(Math.cos(a) * spd, (opt.up ?? 1.5) * (0.5 + Math.random()), Math.sin(a) * spd);
      const life = (opt.life ?? 0.8) * (0.6 + Math.random() * 0.6);
      this.fxLayer.add(s);
      this.particles.push({ s, v, life, max: life, g: opt.g ?? 3, size, grow: opt.grow ?? 0 });
    }
  }

  /** 上昇する光の柱(昇格・出陣)。 */
  async pillar(pos: THREE.Vector3, color: number, dur = 900) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 3, 24, 1, true), mat);
    m.position.copy(pos).add(new THREE.Vector3(0, 1.5, 0));
    this.fxLayer.add(m);
    await tween(dur, (k) => {
      mat.opacity = Math.sin(k * Math.PI) * 0.55;
      m.scale.set(1 + k * 0.3, 0.3 + k * 0.9, 1 + k * 0.3);
    });
    this.fxLayer.remove(m);
    m.geometry.dispose();
    mat.dispose();
  }

  /** 地面に広がる輪(着地の土ぼこり・衝撃)。 */
  async ringWave(pos: THREE.Vector3, color: number, size = 1.4, dur = 500) {
    const mat = new THREE.MeshBasicMaterial({ map: this.hlTex.ring, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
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

  /** 矢・投げ槍・石・魔法弾を飛ばす。 */
  async projectile(from: THREE.Vector3, to: THREE.Vector3, kind: Projectile) {
    if (kind === "lightning") return this.lightning(from, to);
    const g = new THREE.Group();
    let light: THREE.PointLight | null = null;
    const solid = kind === "arrow" || kind === "bolt" || kind === "spear" || kind === "stone";
    if (kind === "arrow" || kind === "bolt" || kind === "spear") {
      const len = kind === "spear" ? 0.75 : kind === "bolt" ? 0.36 : 0.5;
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(kind === "spear" ? 0.018 : 0.012, kind === "spear" ? 0.018 : 0.012, len, 6), new THREE.MeshStandardMaterial({ color: 0x8a6239 }));
      shaft.rotation.x = Math.PI / 2;
      const head = new THREE.Mesh(new THREE.ConeGeometry(kind === "spear" ? 0.05 : 0.035, kind === "spear" ? 0.16 : 0.1, 8), new THREE.MeshStandardMaterial({ color: 0xcfd6de, metalness: 0.8, roughness: 0.3 }));
      head.rotation.x = Math.PI / 2;
      head.position.z = len / 2 + 0.05;
      g.add(shaft, head);
      if (kind !== "spear") {
        const fl = new THREE.Mesh(new THREE.PlaneGeometry(0.08, 0.12), new THREE.MeshStandardMaterial({ color: 0xf2efe6, side: THREE.DoubleSide }));
        fl.position.z = -len / 2 + 0.03;
        g.add(fl);
      }
    } else if (kind === "stone") {
      g.add(new THREE.Mesh(new THREE.DodecahedronGeometry(0.06), new THREE.MeshStandardMaterial({ color: 0x8d8478, roughness: 0.9 })));
    } else {
      const col = ORB[kind];
      const big = kind === "fire" ? 0.85 : 0.65;
      const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.sparkTex, color: col, blending: THREE.AdditiveBlending, depthWrite: false }));
      core.scale.setScalar(big);
      const inner = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.sparkTex, color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false }));
      inner.scale.setScalar(0.25);
      g.add(core, inner);
      light = new THREE.PointLight(col, 4, 4, 2);
      g.add(light);
      g.userData.trail = col;
    }
    this.fxLayer.add(g);
    const dist = from.distanceTo(to);
    const arc = kind === "arrow" ? 0.25 + dist * 0.12 : kind === "stone" || kind === "spear" ? 0.3 + dist * 0.15 : kind === "bolt" ? 0.1 : 0.35;
    const dur = 260 + dist * 70;
    const prev = from.clone();
    let t = 0;
    await tween(dur, (k) => {
      const p = from.clone().lerp(to, k);
      p.y += Math.sin(k * Math.PI) * arc;
      g.position.copy(p);
      if (solid && kind !== "stone") g.lookAt(p.clone().add(p.clone().sub(prev)));
      if (kind === "stone") g.rotation.x += 0.3;
      if (g.userData.trail && t++ % 2 === 0) this.burst(p, g.userData.trail, kind === "fire" ? 2 : 1, { speed: 0.15, up: kind === "fire" ? 0.5 : 0.1, g: kind === "fire" ? -0.6 : 0, size: kind === "fire" ? 0.28 : 0.2, life: 0.35 });
      prev.copy(p);
    }, solid ? ease.linear : ease.inOutCubic);
    this.fxLayer.remove(g);
    if (light) light.dispose();
  }

  /** 稲妻: ジグザグの光が一瞬走る。 */
  async lightning(from: THREE.Vector3, to: THREE.Vector3) {
    const pts: THREE.Vector3[] = [];
    const n = 9;
    for (let i = 0; i <= n; i++) {
      const p = from.clone().lerp(to, i / n);
      if (i > 0 && i < n) p.add(new THREE.Vector3((Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.25, (Math.random() - 0.5) * 0.25));
      pts.push(p);
    }
    const mats: THREE.LineBasicMaterial[] = [];
    const lines: THREE.Line[] = [];
    for (const [col, op] of [[0x9fd8ff, 0.9], [0xffffff, 1]] as const) {
      const m = new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false });
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), m);
      mats.push(m);
      lines.push(l);
      this.fxLayer.add(l);
    }
    const light = new THREE.PointLight(0x9fd8ff, 12, 6, 2);
    light.position.copy(to);
    this.fxLayer.add(light);
    for (const p of pts) this.burst(p, 0x9fd8ff, 1, { speed: 0.2, up: 0.2, g: 0, size: 0.22, life: 0.3 });
    await tween(260, (k) => {
      for (const m of mats) m.opacity = (1 - k) * (Math.random() > 0.3 ? 1 : 0.3);
      light.intensity = 12 * (1 - k);
    });
    for (const l of lines) {
      this.fxLayer.remove(l);
      l.geometry.dispose();
    }
    for (const m of mats) m.dispose();
    this.fxLayer.remove(light);
    light.dispose();
  }

  /** 炎の息: 直線上に火の粉を吹き出す。 */
  async breath(from: THREE.Vector3, to: THREE.Vector3, color = 0xff7a2a) {
    const light = new THREE.PointLight(color, 0, 6, 2);
    this.fxLayer.add(light);
    const dir = to.clone().sub(from);
    await tween(620, (k) => {
      for (let i = 0; i < 4; i++) {
        const f = Math.min(1, k * 1.4) * Math.random();
        const p = from.clone().addScaledVector(dir, f);
        this.burst(p, Math.random() > 0.3 ? color : 0xffd36b, 1, { speed: 0.25, up: 0.5, g: -0.8, size: 0.32 + f * 0.25, life: 0.45, grow: 1.2 });
      }
      light.position.copy(from.clone().addScaledVector(dir, Math.min(1, k * 1.4) * 0.7));
      light.intensity = Math.sin(k * Math.PI) * 14;
    });
    this.fxLayer.remove(light);
    light.dispose();
  }

  /** 地面から突き出す/降ってくる光の印(範囲攻撃・状態異常)。 */
  async glyph(pos: THREE.Vector3, color: number, dur = 600) {
    const mat = new THREE.MeshBasicMaterial({ map: this.hlTex.ring, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.copy(pos).setY(TILE_TOP + 0.03);
    this.fxLayer.add(m);
    await tween(dur, (k) => {
      m.scale.setScalar(0.9 - k * 0.5);
      m.rotation.z = k * 2;
      mat.opacity = Math.sin(k * Math.PI);
    });
    this.fxLayer.remove(m);
    m.geometry.dispose();
    mat.dispose();
  }

  // ───────── 毎フレーム ─────────
  private update(dt: number, t: number) {
    // ろうそくのゆらぎ
    const fl = 0.85 + Math.sin(t * 9.1) * 0.06 + Math.sin(t * 23.3) * 0.04 + Math.sin(t * 3.7) * 0.05;
    this.candleLight.intensity = 14 * fl;
    this.flame.scale.set(1, 2.2 * (0.9 + fl * 0.12), 1);
    this.flameGlow.material.opacity = 0.75 * fl;
    // 強調表示のゆらぎ
    for (const row of this.overlays)
      for (const o of row) {
        if (!o.visible) continue;
        const m = o.material as THREE.MeshBasicMaterial;
        m.opacity = o.userData.base * (1 - o.userData.pulse + o.userData.pulse * (0.5 + 0.5 * Math.sin(t * 4 + o.userData.phase)));
      }
    // パーティクル
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      p.v.y -= p.g * dt;
      p.s.position.addScaledVector(p.v, dt);
      const k = Math.max(0, p.life / p.max);
      p.s.material.opacity = k;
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
    this.composer.render();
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
    const dir = new THREE.Vector3(0, 1.12, 0.98).normalize();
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
