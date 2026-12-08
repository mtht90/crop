// 外部素材(Poly Haven・Kenney・Wesnoth)の読み込み。盤・小物・演出・UI の絵はすべてここから取る。
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { asset } from "./assets.ts";

const W = "assets/world/";
const E = "assets/ext/";

export const MODELS = [
  "treasure_chest", "wooden_candlestick", "book_encyclopedia_set_01", "seadogs_compass", "brass_goblets", "kite_shield",
  "modular_fort_01", "shrub_02", "magnifying_glass_01", "ornate_medieval_dagger", "Lantern_01",
  "tree_small_02", "boulder_01", "rock_moss_set_01", "tree_stump_01", "wooden_barrels_01", "fern_02", "dead_tree_trunk",
  "grass_medium_01", "shrub_04",
  // 地形
  "tree_small_02__lod", "namaqualand_cliff_01", "namaqualand_boulder_02", "rock_07", "stone_01",
  "dandelion_01", "stone_fire_pit",
] as const;
/** 地形の地面に塗る Poly Haven の絵: 草地・道・森・丘・岩山・川底・村(色の絵だけ。草地は凹凸も、水面のさざ波は砂の波紋の凹凸)。 */
export const GROUND_TEX = ["rocky_terrain_02", "dry_ground_rocks", "brown_mud_leaves_01", "aerial_grass_rock", "aerial_rocks_02", "river_small_rocks", "grassy_cobblestone"] as const;
export type ModelName = (typeof MODELS)[number];

/** 演出で使う Kenney の粒子(白・明るさ=不透明度)。 */
export const FX = [
  "circle_01", "circle_02", "circle_03", "circle_04", "circle_05", "light_01", "light_03", "magic_01", "magic_02", "magic_03", "magic_04", "magic_05",
  "star_04", "star_05", "star_06", "star_07", "star_08", "star_09", "flare_01", "spark_05", "spark_06", "trace_06", "trace_07",
  "flame_05", "fire_01", "smoke_04", "smoke_07", "slash_02", "slash_03", "symbol_01", "symbol_02", "twirl_02", "scorch_02", "dirt_02",
] as const;
export type FxName = (typeof FX)[number];

const models = new Map<string, THREE.Group>();
const textures = new Map<string, THREE.Texture>();
const images = new Map<string, HTMLImageElement>();
let env: THREE.Texture | null = null;
let hdrTex: THREE.DataTexture | null = null;
/** HDRI の元データ(別のレンダラーで環境光を作り直すとき用)。 */
export const hdri = () => hdrTex;

export const extUrl = (p: string) => asset(E + p);

function loadImg(path: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => rej(new Error("画像が読めない: " + path));
    im.src = asset(path);
  });
}

/** 読み込み済みの画像(Kenney/Wesnoth)。キャンバスへ描くとき用。 */
export function img(p: string): HTMLImageElement {
  const im = images.get(E + p);
  if (!im) throw new Error("未読込の画像: " + p);
  return im;
}

/** 画像をテクスチャに(同じものは使い回す)。 */
export function tex(p: string, opt: { srgb?: boolean; repeat?: number; pixel?: boolean } = {}): THREE.Texture {
  const key = `${p}|${opt.repeat ?? 1}|${opt.pixel ? 1 : 0}`;
  let t = textures.get(key);
  if (!t) {
    const im = images.get(p) ?? images.get(E + p);
    if (!im) throw new Error("未読込の画像: " + p);
    t = new THREE.Texture(im);
    if (opt.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
    if (opt.repeat && opt.repeat !== 1) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(opt.repeat, opt.repeat);
    }
    if (opt.pixel) {
      t.magFilter = THREE.NearestFilter;
      t.minFilter = THREE.LinearMipmapLinearFilter;
    }
    t.anisotropy = 8;
    t.needsUpdate = true;
    textures.set(key, t);
  }
  return t;
}

export const fxTex = (n: FxName) => tex(`fx/${n}.png`);

/** モデルの複製(材質は共有)。 */
export function model(n: ModelName): THREE.Group {
  const m = models.get(n);
  if (!m) throw new Error("未読込のモデル: " + n);
  return m.clone(true);
}

/** モデルの中の名前付き部品だけを複製して、足元を原点に置く。 */
export function part(n: ModelName, name: string): THREE.Object3D {
  const m = models.get(n)!;
  const src = m.getObjectByName(name);
  if (!src) throw new Error(`部品がない: ${n}/${name}`);
  const o = src.clone(true);
  o.position.set(0, 0, 0);
  o.rotation.set(0, 0, 0);
  o.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(o);
  const c = box.getCenter(new THREE.Vector3());
  const g = new THREE.Group();
  o.position.set(-c.x, -box.min.y, -c.z);
  g.add(o);
  return g;
}

export const envMap = () => env;

/** 3D の素材(モデル・PBR・HDRI)と、演出・UI 用の画像をまとめて読む。 */
export async function loadExt(renderer: THREE.WebGLRenderer, imagesToLoad: string[], onProgress?: (k: number) => void) {
  const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let done = 0;
  const jobs: Promise<unknown>[] = [];
  const total = MODELS.length + imagesToLoad.length + 1;
  const tick = () => onProgress?.(++done / total);
  for (const n of MODELS)
    jobs.push(
      gltf.loadAsync(asset(`${W}models/${n}.glb`)).then((g) => {
        g.scene.traverse((o) => {
          const m = o as THREE.Mesh;
          if (m.isMesh) m.castShadow = m.receiveShadow = true;
        });
        models.set(n, g.scene);
        tick();
      }),
    );
  for (const p of imagesToLoad)
    jobs.push(
      loadImg(p).then((im) => {
        images.set(p, im);
        tick();
      }),
    );
  jobs.push(
    new HDRLoader().loadAsync(asset(`${W}hdri/reading_room.hdr`)).then((hdr) => {
      const pm = new THREE.PMREMGenerator(renderer);
      env = pm.fromEquirectangular(hdr).texture;
      hdrTex = hdr;
      pm.dispose();
      tick();
    }),
  );
  await Promise.all(jobs);
}

/** 3D 用の画像の一覧(PBR・地形・切り絵・粒子・投射物・光輪)。 */
export function worldImages(): string[] {
  const l: string[] = [];
  for (const t of ["dark_wood", "brown_leather", "fabric_leather_02", "leafy_grass", "brown_mud_dry", "cobblestone_floor_01"]) for (const k of ["diff", "nor", "arm"]) l.push(`${W}tex/${t}_${k}.jpg`);
  for (const f of FX) l.push(`${E}fx/${f}.png`);
  for (const t of GROUND_TEX) l.push(`${W}tex/${t}_diff.jpg`);
  l.push(`${W}tex/rocky_terrain_02_nor.jpg`, `${W}tex/coast_sand_01_nor.jpg`);
  for (const s of ["terrain/village/human-city", "terrain/village/human", "terrain/village/elven", "terrain/forest/great-tree", "scenery/pine1", "scenery/pine2", "scenery/well", "scenery/signpost", "scenery/tent-fancy-red", "scenery/monolith1", "scenery/oak-leaning"])
    l.push(`${E}w/${s}.png`);
  l.push(`${E}art/wesnoth.webp`, `${E}w/misc/leader-crown.png`, `${E}ui/buttonRound_beige.png`, `${E}ui/buttonRound_brown.png`);
  for (const p of ["missile-n", "spear-n", "stone", "fireball-n", "whitemissile-n", "darkmissile-n", "mud-glob", "water-spray", "thorns", ...[1, 2, 3, 4, 5, 6, 7].map((i) => `icemissile-n-${i}`)])
    l.push(`${E}w/projectiles/${p}.png`);
  for (let i = 1; i <= 16; i++) l.push(`${E}w/projectiles/fireball-impact-${i}.png`);
  for (let i = 1; i <= 7; i++) l.push(`${E}w/halo/holy/light-beam-${i}.png`);
  for (let i = 1; i <= 9; i++) l.push(`${E}w/halo/teleport-${i}.png`);
  for (let i = 1; i <= 8; i++) l.push(`${E}w/halo/flame-burst-${i}.png`);
  for (let i = 1; i <= 6; i++) l.push(`${E}w/halo/undead/dark-magic-${i}.png`);
  for (let i = 1; i <= 9; i++) l.push(`${E}w/halo/elven/ice-halo${i}.png`);
  for (let i = 1; i <= 8; i++) l.push(`${E}w/halo/elven/druid-healing${i}.png`);
  for (let i = 1; i <= 7; i++) l.push(`${E}w/halo/elven/faerie-fire-halo${i}.png`);
  for (let i = 1; i <= 4; i++) l.push(`${E}w/halo/lightning-bolt-1-${i}.png`);
  return l;
}
