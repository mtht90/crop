// 地形の見た目: 高さのある地面(Poly Haven の 7 種の地面の絵を混ぜて塗る)、浅瀬の水面、森の木、岩山の崖、
// 丘の石、草むら、村、野の草花。形はすべて terrain.ts のマップから作るので、見た目とルールが一致する。
// 森の木は、中にいる兵のまわりだけ透けて兵が見える。
import * as THREE from "three";
import { HALF_W, HALF_D, Terrain } from "./terrain.ts";
import { FORTS, FORT_R } from "./td.ts";
import { fxTex, model, part, tex, type ModelName } from "./ext.ts";

const WP = "assets/world/tex/";

/** モデルを指定の大きさに合わせる(axis の長さが size になる)。足元を y=0、中心を原点へ。 */
export function fitModel(o: THREE.Object3D, size: number, axis: "x" | "y" | "z" | "max" = "y") {
  const b = new THREE.Box3().setFromObject(o);
  const s = b.getSize(new THREE.Vector3());
  const L = axis === "max" ? Math.max(s.x, s.y, s.z) : s[axis];
  o.scale.multiplyScalar(size / L);
  const b2 = new THREE.Box3().setFromObject(o);
  const c = b2.getCenter(new THREE.Vector3());
  const g = new THREE.Group();
  o.position.sub(new THREE.Vector3(c.x, b2.min.y, c.z));
  g.add(o);
  return g;
}

/** 小さな乱数(並びを毎回同じにする)。 */
function rng(seed: number) {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

interface Inst { x: number; z: number; y?: number; s: number; ry: number; tilt?: number; col?: THREE.Color }

/** 透ける木のための、兵の位置の配列(シェーダーへ渡す)。 */
const MAX_SEE = 48;

export class TerrainView {
  readonly group = new THREE.Group();
  ground!: THREE.Mesh;
  private water: THREE.Mesh | null = null;
  private waterTex: THREE.Texture[] = [];
  private own: { ring: THREE.Mesh; glow: THREE.Sprite; light: THREE.PointLight; flame: THREE.Sprite } | null = null;
  private ownCol = new THREE.Color(0xd8c8a0);
  private disposables: { dispose(): void }[] = [];
  private zoneOn = { value: 0 };
  private zones = { value: Array.from({ length: 6 }, () => new THREE.Vector4(9, -9, 9, -9)) };
  private time = { value: 0 };
  /** 木のシェーダーに渡す兵の位置(xz と高さ)。 */
  private see = { value: Array.from({ length: MAX_SEE }, () => new THREE.Vector3(0, -99, 0)) };
  private seeN = { value: 0 };
  private rnd: () => number;
  /** 置いた物の場所(重ならないように)。 */
  private taken: [number, number, number][] = [];

  constructor(readonly ter: Terrain, readonly W: number, readonly D: number, readonly top: number) {
    this.rnd = rng(ter.def.id.length * 7919 + 13);
    this.buildGround();
    this.buildWater();
    this.buildForest();
    this.buildRocks();
    this.buildHills();
    this.buildBushes();
    this.buildVillage();
    this.buildMeadow();
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh) m.receiveShadow = true;
    });
  }

  /** 地面の高さ(台の縁に向かって平らに戻す)。 */
  heightAt(x: number, z: number) {
    const e = Math.min(this.W / 2 - Math.abs(x), this.D / 2 - Math.abs(z));
    const k = Math.max(0, Math.min(1, e / 0.45));
    return this.top + this.ter.heightAt(x, z) * k * k * (3 - 2 * k);
  }
  private heightExact(x: number, z: number) {
    const e = Math.min(this.W / 2 - Math.abs(x), this.D / 2 - Math.abs(z));
    const k = Math.max(0, Math.min(1, e / 0.45));
    return this.top + this.ter.height(x, z) * k * k * (3 - 2 * k);
  }
  /** 地形の重み(戦場の外も形の続きで評価する)。 */
  private w = new Float32Array(8);
  private weight(x: number, z: number, i: number, soft = 0.12) {
    return this.ter.weights(x, z, this.w, soft)[i];
  }
  private nearFort(x: number, z: number, m: number) {
    for (const s of [0, 1]) for (let i = 0; i < 3; i++) if (Math.hypot(FORTS[s][i][0] - x, FORTS[s][i][1] - z) < FORT_R[i] + m) return true;
    return false;
  }
  private free(x: number, z: number, r: number) {
    return this.taken.every(([a, b, q]) => Math.hypot(a - x, b - z) > q + r);
  }

  // ───────── 地面 ─────────
  private buildGround() {
    const { W, D } = this;
    const nx = Math.round(W / 0.065), nz = Math.round(D / 0.065);
    const geo = new THREE.PlaneGeometry(W, D, nx, nz).rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) pos.setY(i, this.heightExact(pos.getX(i), pos.getZ(i)));
    geo.computeVertexNormals();
    this.disposables.push(geo);
    // 混ぜ具合の絵: A = 道・森・丘・岩山、B = 浅瀬(川底)・村・草むら
    const tw = Math.round(W / 0.035), td = Math.round(D / 0.035);
    const A = new Uint8Array(tw * td * 4), B = new Uint8Array(tw * td * 4);
    const w = new Float32Array(8);
    for (let j = 0; j < td; j++)
      for (let i = 0; i < tw; i++) {
        const x = ((i + 0.5) / tw - 0.5) * W, z = (0.5 - (j + 0.5) / td) * D;
        this.ter.weights(x, z, w, 0.16);
        const o = (j * tw + i) * 4;
        A[o] = w[1] * 255;
        A[o + 1] = w[2] * 255;
        A[o + 2] = w[3] * 255;
        A[o + 3] = w[5] * 255;
        B[o] = w[4] * 255;
        B[o + 1] = w[7] * 255;
        B[o + 2] = w[6] * 255;
        B[o + 3] = 255;
      }
    const mk = (d: Uint8Array) => {
      const t = new THREE.DataTexture(d, tw, td, THREE.RGBAFormat);
      t.magFilter = t.minFilter = THREE.LinearFilter;
      t.needsUpdate = true;
      this.disposables.push(t);
      return t;
    };
    const splatA = mk(A), splatB = mk(B);
    const rep = (name: string) => {
      const t = tex(`${WP}${name}_diff.jpg`);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.needsUpdate = true;
      return t;
    };
    const grass = rep("rocky_terrain_02");
    const nor = tex(`${WP}rocky_terrain_02_nor.jpg`, { srgb: false, repeat: 6 });
    const mat = new THREE.MeshStandardMaterial({ map: grass, normalMap: nor, normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.95, metalness: 0 });
    const U = {
      tRoad: { value: rep("dry_ground_rocks") },
      tForest: { value: rep("brown_mud_leaves_01") },
      tHill: { value: rep("aerial_grass_rock") },
      tRock: { value: rep("aerial_rocks_02") },
      tBed: { value: rep("river_small_rocks") },
      tVil: { value: rep("grassy_cobblestone") },
      splatA: { value: splatA },
      splatB: { value: splatB },
      uSize: { value: new THREE.Vector2(W, D) },
      uZoneOn: this.zoneOn,
      uZones: this.zones,
      uField: { value: new THREE.Vector2(HALF_W, HALF_D) },
      uTime: this.time,
    };
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.fragmentShader = sh.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
uniform sampler2D tRoad, tForest, tHill, tRock, tBed, tVil, splatA, splatB;
uniform vec2 uSize, uField;
uniform float uZoneOn, uTime;
uniform vec4 uZones[6];
float gWet;
float lum(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }`,
        )
        .replace(
          "#include <map_fragment>",
          `{
  vec2 wp = vMapUv * uSize;
  vec4 sa = texture2D(splatA, vMapUv);
  vec4 sb = texture2D(splatB, vMapUv);
  // 草はタイルの繰り返しが目立たないよう、大きさの違う 2 枚を重ねる
  // 草はタイルの繰り返しが目立たないよう、大きさの違う 2 枚を重ねる。重みのない地面の絵は読まない
  vec3 cG = mix(texture2D(map, wp / 1.9).rgb, texture2D(map, wp / 4.7 + 0.37).rgb, 0.4);
  vec3 cBush = cG * vec3(0.62, 0.78, 0.5);
  vec3 cRoad = vec3(0.0), cFor = vec3(0.0), cHill = vec3(0.0), cRock = vec3(0.0), cBed = vec3(0.0), cVil = vec3(0.0);
  if (sa.r > 0.004) cRoad = texture2D(tRoad, wp / 1.4).rgb * 1.05;
  if (sa.g > 0.004) cFor = texture2D(tForest, wp / 1.3).rgb * 0.8;
  if (sa.b > 0.004) cHill = texture2D(tHill, wp / 1.8).rgb * vec3(1.12, 1.05, 0.8);
  if (sa.a > 0.004) cRock = texture2D(tRock, wp / 2.2).rgb;
  if (sb.r > 0.004) cBed = texture2D(tBed, wp / 0.85).rgb * 0.8;
  if (sb.g > 0.004) cVil = texture2D(tVil, wp / 0.9).rgb;
  float wG = max(0.0, 1.0 - sa.r - sa.g - sa.b - sa.a - sb.r - sb.g - sb.b);
  // 絵の明るさを高さに見立てて、境目をくっきり混ぜる
  float s0 = wG * (0.55 + lum(cG)), s1 = sa.r * (0.55 + lum(cRoad)), s2 = sa.g * (0.55 + lum(cFor)), s3 = sa.b * (0.55 + lum(cHill));
  float s4 = sa.a * (0.55 + lum(cRock)), s5 = sb.r * (0.55 + lum(cBed)), s6 = sb.g * (0.55 + lum(cVil)), s7 = sb.b * (0.55 + lum(cBush));
  float m = max(max(max(s0, s1), max(s2, s3)), max(max(s4, s5), max(s6, s7))) - 0.22;
  vec4 k0 = max(vec4(s0, s1, s2, s3) - m, 0.0), k1 = max(vec4(s4, s5, s6, s7) - m, 0.0);
  float sum = dot(k0, vec4(1.0)) + dot(k1, vec4(1.0)) + 1e-4;
  vec3 col = (cG * k0.x + cRoad * k0.y + cFor * k0.z + cHill * k0.w + cRock * k1.x + cBed * k1.y + cVil * k1.z + cBush * k1.w) / sum;
  gWet = k1.y / sum;
  diffuseColor.rgb *= col;
  // 出陣の案内: 置ける所を金色に、戦場のそれ以外を赤く(地面にじかに塗る)
  if (uZoneOn > 0.5) {
    vec2 q = vec2(wp.x - uSize.x * 0.5, uSize.y * 0.5 - wp.y);
    if (abs(q.x) <= uField.x && abs(q.y) <= uField.y) {
      bool ok = false;
      for (int i = 0; i < 6; i++) {
        vec4 z = uZones[i];
        if (q.x >= z.x && q.x <= z.y && q.y >= z.z && q.y <= z.w) ok = true;
      }
      if (ok) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.85, 0.4), 0.16 + 0.06 * sin(uTime * 4.0));
      else diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.45, 0.06, 0.03), 0.42);
    }
  }
}`,
        )
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.32, gWet);");
    };
    this.disposables.push(mat);
    this.ground = new THREE.Mesh(geo, mat);
    this.ground.receiveShadow = true;
    this.group.add(this.ground);
  }

  // ───────── 浅瀬の水面 ─────────
  private buildWater() {
    const { W, D } = this;
    if (!this.ter.def.shapes.some((s) => s.t === "water")) return;
    // 水の重みを透明度に(縁ほど薄く、岸の土が透ける)
    const tw = Math.round(W / 0.05), td = Math.round(D / 0.05);
    const d = new Uint8Array(tw * td * 4);
    for (let j = 0; j < td; j++)
      for (let i = 0; i < tw; i++) {
        const x = ((i + 0.5) / tw - 0.5) * W, z = (0.5 - (j + 0.5) / td) * D;
        const a = this.weight(x, z, 4, 0.3);
        const o = (j * tw + i) * 4;
        d[o] = d[o + 1] = d[o + 2] = Math.min(255, a * 1.3 * 255);
        d[o + 3] = 255;
      }
    const am = new THREE.DataTexture(d, tw, td, THREE.RGBAFormat);
    am.magFilter = am.minFilter = THREE.LinearFilter;
    am.needsUpdate = true;
    const n1 = tex(`${WP}coast_sand_01_nor.jpg`, { srgb: false }).clone();
    n1.wrapS = n1.wrapT = THREE.RepeatWrapping;
    n1.repeat.set(W / 1.6, D / 1.6);
    n1.needsUpdate = true;
    this.waterTex.push(n1);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x1d4a55, roughness: 0.14, metalness: 0, transparent: true, opacity: 0.66, alphaMap: am, depthWrite: false,
      normalMap: n1, normalScale: new THREE.Vector2(0.22, 0.22), envMapIntensity: 0.9,
    });
    const geo = new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2);
    this.water = new THREE.Mesh(geo, mat);
    this.water.position.y = this.top - 0.045;
    this.water.renderOrder = 1;
    this.group.add(this.water);
    this.disposables.push(geo, mat, am, n1);
    // 岸の石
    this.scatter(["stone_01", "rock_07"], 0.06, 4, (x, z) => {
      const a = this.weight(x, z, 4);
      return a > 0.25 && a < 0.6 ? 1 : 0;
    }, 0.09, 0.2, "max", { sink: 0.03, shadow: true });
  }

  // ───────── 森 ─────────
  private buildForest() {
    const trees: Inst[] = [];
    const ferns: Inst[] = [];
    const R = this.rnd;
    const list: [number, number][] = [];
    for (let k = 0; k < 9000; k++) {
      const x = (R() - 0.5) * (this.W - 0.3), z = (R() - 0.5) * (this.D - 0.3);
      if (this.weight(x, z, 2) < 0.55 || this.nearFort(x, z, 0.45)) continue;
      const r = 0.42 + R() * 0.12;
      if (list.some(([a, b]) => Math.hypot(a - x, b - z) < r)) continue;
      list.push([x, z]);
      const s = 0.95 + R() * 0.4;
      trees.push({ x, z, s, ry: R() * Math.PI * 2, tilt: (R() - 0.5) * 0.12, col: new THREE.Color().setHSL(0.25 + (R() - 0.5) * 0.06, 0.25, 0.42 + R() * 0.12).multiplyScalar(2.1) });
    }
    if (trees.length) this.instanced("tree_small_02__lod", trees, "y", { shadow: true, see: true });
    for (let k = 0; k < 2600; k++) {
      const x = (R() - 0.5) * (this.W - 0.3), z = (R() - 0.5) * (this.D - 0.3);
      if (this.weight(x, z, 2) < 0.5 || list.some(([a, b]) => Math.hypot(a - x, b - z) < 0.16)) continue;
      ferns.push({ x, z, s: 0.16 + R() * 0.14, ry: R() * Math.PI * 2 });
      if (ferns.length > 48) break;
    }
    if (ferns.length) this.instanced("fern_02", ferns, "max", { see: true });
    for (const [x, z] of list) this.taken.push([x, z, 0.2]);
  }

  // ───────── 岩山 ─────────
  private buildRocks() {
    const R = this.rnd;
    const cliffs: Inst[] = [], boulders: Inst[] = [];
    const pts: [number, number][] = [];
    for (let k = 0; k < 6000; k++) {
      const x = (R() - 0.5) * (this.W - 0.3), z = (R() - 0.5) * (this.D - 0.3);
      const a = this.weight(x, z, 5);
      if (a < 0.55 || pts.some(([p, q]) => Math.hypot(p - x, q - z) < 0.2)) continue;
      pts.push([x, z]);
      cliffs.push({ x, z, s: 0.48 + R() * 0.36, ry: R() * Math.PI * 2, tilt: (R() - 0.5) * 0.3, y: this.heightAt(x, z) - 0.16 - R() * 0.06, col: new THREE.Color().setScalar(0.85 + R() * 0.25) });
    }
    for (let k = 0; k < 4000; k++) {
      const x = (R() - 0.5) * (this.W - 0.3), z = (R() - 0.5) * (this.D - 0.3);
      const a = this.weight(x, z, 5);
      if (a < 0.15 || a > 0.7 || pts.some(([p, q]) => Math.hypot(p - x, q - z) < 0.22)) continue;
      pts.push([x, z]);
      boulders.push({ x, z, s: 0.16 + R() * 0.14, ry: R() * Math.PI * 2, y: this.heightAt(x, z) - 0.04 });
    }
    if (cliffs.length) this.instanced("namaqualand_cliff_01", cliffs, "max", { shadow: true });
    if (boulders.length) this.instanced("namaqualand_boulder_02", boulders, "max", { shadow: true });
    for (const [x, z] of pts) this.taken.push([x, z, 0.15]);
  }

  // ───────── 丘 ─────────
  private buildHills() {
    this.scatter(["stone_01", "rock_07"], 0.11, 3.5, (x, z) => (this.weight(x, z, 3) > 0.5 ? 1 : 0), 0.08, 0.2, "max", { sink: 0.02, shadow: true });
    this.scatter(["grass_medium_01"], 0.16, 5, (x, z) => (this.weight(x, z, 3) > 0.35 ? 1 : 0), 0.12, 0.2, "y", { tint: [1.15, 1.05, 0.55] });
  }

  // ───────── 草むら ─────────
  private buildBushes() {
    this.scatter(["grass_medium_01"], 0.09, 46, (x, z) => (this.weight(x, z, 6) > 0.45 ? 1 : 0), 0.3, 0.46, "y", { tint: [0.8, 1, 0.75] });
    this.scatter(["shrub_04"], 0.2, 4, (x, z) => (this.weight(x, z, 6) > 0.6 ? 1 : 0), 0.34, 0.5, "x", { shadow: true });
  }

  // ───────── 村 ─────────
  private buildVillage() {
    const v = this.ter.vil;
    if (!v) return;
    const y = this.heightAt(v.x, v.z);
    const pit = fitModel(model("stone_fire_pit"), 0.42, "x");
    pit.position.set(v.x, y - 0.01, v.z);
    this.group.add(pit);
    // 低い石垣(左右だけ。上下は通り道)
    for (const sx of [-1, 1]) {
      const w = part("modular_fort_01", "modular_fort_01_wall_thin_straight_01");
      const b = new THREE.Box3().setFromObject(w).getSize(new THREE.Vector3());
      const g = new THREE.Group();
      w.scale.set(0.16 / b.y, 0.16 / b.y, 0.16 / b.y);
      w.rotation.y = Math.PI / 2;
      g.add(w);
      const len = new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3()).z;
      g.scale.z = (v.r * 1.1) / len;
      g.position.set(v.x + sx * (v.r + 0.08), this.heightAt(v.x + sx * v.r, v.z) - 0.01, v.z);
      this.group.add(g);
    }
    const barrels = fitModel(model("wooden_barrels_01"), 0.22, "max");
    barrels.position.set(v.x + v.r * 0.75, y, v.z - v.r * 0.55);
    barrels.rotation.y = 0.7;
    const barrels2 = barrels.clone();
    barrels2.position.set(v.x - v.r * 0.75, y, v.z + v.r * 0.55);
    barrels2.rotation.y = 0.7 + Math.PI;
    this.group.add(barrels, barrels2);
    // 持ち主の色の輪と、たき火の炎・灯り
    const ringMat = new THREE.MeshBasicMaterial({ map: fxTex("circle_03"), color: this.ownCol, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.PlaneGeometry((v.r + 0.12) * 2, (v.r + 0.12) * 2).rotateX(-Math.PI / 2), ringMat);
    ring.position.set(v.x, y + 0.03, v.z);
    ring.renderOrder = 2;
    const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: fxTex("flame_05"), color: 0xffd890, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    flame.center.set(0.5, 0.1);
    flame.scale.set(0.16, 0.32, 1);
    flame.position.set(v.x, y + 0.08, v.z);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: fxTex("light_01"), color: this.ownCol, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 }));
    glow.scale.setScalar(1.1);
    glow.position.set(v.x, y + 0.25, v.z);
    const light = new THREE.PointLight(0xffa452, 3, 3.5, 1.8);
    light.position.set(v.x, y + 0.35, v.z);
    this.group.add(ring, flame, glow, light);
    this.own = { ring, glow, light, flame };
    this.taken.push([v.x, v.z, v.r + 0.2]);
  }
  /** 村の持ち主を色で示す(-1 は誰のものでもない)。 */
  setOwner(s: -1 | 0 | 1, mine: 0 | 1) {
    this.ownCol.setHex(s === -1 ? 0xd8c8a0 : s === mine ? 0x6fa8ff : 0xff6f5f);
    if (!this.own) return;
    (this.own.ring.material as THREE.MeshBasicMaterial).color.copy(this.ownCol);
    this.own.glow.material.color.copy(this.ownCol);
  }

  // ───────── 野の草花(平地と台の余白) ─────────
  private buildMeadow() {
    const plain = (x: number, z: number) => {
      this.ter.weights(x, z, this.w, 0.12);
      return this.w[0] > 0.85 && !this.nearFort(x, z, 0.35) ? 1 : 0;
    };
    this.scatter(["dandelion_01"], 0.2, 0.25, plain, 0.12, 0.2, "y");
    // 台の余白: 木・岩・切り株(戦場の外だけ、点対称)
    const R = this.rnd;
    const kinds: [ModelName, number, "x" | "y" | "max", number][] = [
      ["tree_small_02__lod", 1.4, "y", 5], ["boulder_01", 0.42, "max", 3], ["rock_moss_set_01", 0.5, "max", 2], ["tree_stump_01", 0.36, "max", 2],
      ["fern_02", 0.42, "max", 4], ["shrub_02", 0.55, "x", 3],
    ];
    for (const [name, size, axis, n] of kinds)
      for (let i = 0; i < n; i++)
        for (let tries = 0; tries < 60; tries++) {
          const x = (R() < 0.5 ? -1 : 1) * (HALF_W + 0.2 + R() * (this.W / 2 - HALF_W - 0.5)), z = (R() - 0.5) * (this.D - 2.6);
          const r = Math.min(size * 0.3, 0.3);
          const ok = (px: number, pz: number) => this.free(px, pz, r) && this.weight(px, pz, 4) < 0.1 && this.weight(px, pz, 5) < 0.1;
          if (!ok(x, z) || !ok(-x, -z)) continue;
          for (const sg of [1, -1]) {
            const o = fitModel(model(name), size * (0.85 + R() * 0.3), axis);
            o.position.set(x * sg, this.heightAt(x * sg, z * sg) - 0.01, z * sg);
            o.rotation.y = R() * Math.PI * 2;
            o.traverse((c) => {
              const m = c as THREE.Mesh;
              if (m.isMesh) m.castShadow = m.receiveShadow = true;
            });
            this.group.add(o);
            this.taken.push([x * sg, z * sg, r]);
          }
          break;
        }
  }

  // ───────── 並べる道具 ─────────
  /** 条件を満たす所に、密度(1 平方あたりの数)で散らす。 */
  private scatter(names: ModelName[], minGap: number, density: number, where: (x: number, z: number) => number, s0: number, s1: number, axis: "x" | "y" | "max", opt: { sink?: number; shadow?: boolean; tint?: [number, number, number] } = {}) {
    const R = this.rnd;
    const n = Math.round(this.W * this.D * density);
    const out: Record<string, Inst[]> = {};
    const pts: [number, number][] = [];
    const cell = new Map<number, [number, number][]>();
    const key = (x: number, z: number) => Math.floor(x / 0.5) * 1000 + Math.floor(z / 0.5);
    for (let k = 0; k < n * 2; k++) {
      const x = (R() - 0.5) * (this.W - 0.2), z = (R() - 0.5) * (this.D - 0.2);
      if (!where(x, z)) continue;
      let close = false;
      for (let a = -1; a <= 1 && !close; a++)
        for (let b = -1; b <= 1 && !close; b++) for (const [p, q] of cell.get(key(x + a * 0.5, z + b * 0.5)) ?? []) if (Math.hypot(p - x, q - z) < minGap) close = true;
      if (close) continue;
      pts.push([x, z]);
      const kk = key(x, z);
      if (!cell.has(kk)) cell.set(kk, []);
      cell.get(kk)!.push([x, z]);
      const nm = names[Math.floor(R() * names.length)];
      const t = opt.tint;
      const v = 0.85 + R() * 0.3;
      (out[nm] ??= []).push({ x, z, s: s0 + R() * (s1 - s0), ry: R() * Math.PI * 2, y: this.heightAt(x, z) - (opt.sink ?? 0.005), col: t ? new THREE.Color(t[0] * v, t[1] * v, t[2] * v) : new THREE.Color(v, v, v) });
      if (pts.length >= n) break;
    }
    for (const [nm, l] of Object.entries(out)) this.instanced(nm as ModelName, l, axis, { shadow: opt.shadow });
  }

  /** モデルを大量に並べる(InstancedMesh)。see なら兵のまわりで透ける。 */
  private instanced(name: ModelName, list: Inst[], axis: "x" | "y" | "max", opt: { shadow?: boolean; see?: boolean } = {}) {
    const proto = fitModel(model(name), 1, axis);
    proto.updateMatrixWorld(true);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    proto.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      let mat = mesh.material as THREE.MeshStandardMaterial;
      if (opt.see) mat = this.seeThrough(mat);
      const im = new THREE.InstancedMesh(mesh.geometry, mat, list.length);
      list.forEach((it, i) => {
        e.set(it.tilt ?? 0, it.ry, (it.tilt ?? 0) * 0.6);
        q.setFromEuler(e);
        m4.compose(new THREE.Vector3(it.x, it.y ?? this.heightAt(it.x, it.z) - 0.01, it.z), q, new THREE.Vector3(it.s, it.s, it.s)).multiply(mesh.matrixWorld);
        im.setMatrixAt(i, m4);
        if (it.col) im.setColorAt(i, it.col);
      });
      im.castShadow = !!opt.shadow;
      im.receiveShadow = true;
      im.computeBoundingSphere();
      this.group.add(im);
    });
  }

  /** 兵のまわりだけ網目状に抜けて、木の向こうの兵が見える材質。 */
  private seeThrough(src: THREE.MeshStandardMaterial) {
    const mat = src.clone();
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uSee = this.see;
      sh.uniforms.uSeeN = this.seeN;
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vSeeW;")
        .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\n  vSeeW = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", `#include <common>\nvarying vec3 vSeeW;\nuniform vec3 uSee[${MAX_SEE}];\nuniform int uSeeN;`)
        .replace(
          "#include <clipping_planes_fragment>",
          `#include <clipping_planes_fragment>
  {
    float f = 0.0;
    for (int i = 0; i < ${MAX_SEE}; i++) {
      if (i >= uSeeN) break;
      vec2 d = vSeeW.xz - uSee[i].xz;
      // 兵の手前(カメラ側)に広く、高さは兵の背丈あたりまで
      d.y = d.y > 0.0 ? d.y * 0.55 : d.y * 1.3;
      float r = length(d);
      f = max(f, smoothstep(0.55, 0.22, r) * step(uSee[i].y - 0.05, vSeeW.y));
    }
    vec2 p = floor(gl_FragCoord.xy);
    float dith = fract(dot(p, vec2(0.5, 0.25)) + 0.125 * mod(p.y, 2.0)) ;
    if (f * 0.8 > dith + 0.08) discard;
  }`,
        );
    };
    mat.customProgramCacheKey = () => "see" + MAX_SEE;
    this.disposables.push(mat);
    return mat;
  }
  /** 透かす兵の位置を渡す。 */
  setSeers(pts: { x: number; z: number }[]) {
    const n = Math.min(MAX_SEE, pts.length);
    for (let i = 0; i < n; i++) this.see.value[i].set(pts[i].x, this.heightAt(pts[i].x, pts[i].z) + 0.12, pts[i].z);
    this.seeN.value = n;
  }

  /** 出陣の案内(置ける範囲 [x0, x1, z0, z1] の一覧、null で消す)。 */
  setZones(zs: [number, number, number, number][] | null) {
    this.zoneOn.value = zs ? 1 : 0;
    this.zones.value.forEach((v, i) => (zs && zs[i] ? v.set(zs[i][0], zs[i][1], zs[i][2], zs[i][3]) : v.set(9, -9, 9, -9)));
  }

  update(t: number) {
    this.time.value = t;
    for (const w of this.waterTex) w.offset.set(Math.sin(t * 0.21) * 0.08 + t * 0.012, t * 0.03);
    if (this.own) {
      const fl = 0.85 + Math.sin(t * 9.1) * 0.06 + Math.sin(t * 23.3) * 0.04;
      this.own.light.intensity = 3 * fl;
      this.own.flame.scale.y = 0.32 * (0.9 + fl * 0.15);
      (this.own.ring.material as THREE.MeshBasicMaterial).opacity = 0.45 + 0.15 * Math.sin(t * 3);
    }
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.InstancedMesh;
      if (m.isInstancedMesh) m.dispose();
    });
    for (const d of this.disposables) d.dispose();
  }
}
