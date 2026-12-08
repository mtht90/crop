// 戦場の地形: マップの形(3 枚を毎回抽選)と、地形ごとの効き目。
// 効き目は Wesnoth の移動の型(data/core/units.cfg)の「移動コスト」と「攻撃が当たる確率」から決める。
// 描画(scene.ts)とシミュレーション(td.ts)の両方がここを使う。three には依存しない。

/** 戦場の半幅と半奥行き(td.ts と同じ)。 */
export const HALF_W = 4.1;
export const HALF_D = 7.4;

export type Ter = "plain" | "road" | "forest" | "hill" | "water" | "rock" | "bush" | "vil";
export const TERS: Ter[] = ["plain", "road", "forest", "hill", "water", "rock", "bush", "vil"];
export const TER_NAME: Record<Ter, string> = { plain: "平地", road: "道", forest: "森", hill: "丘", water: "浅瀬", rock: "岩山", bush: "草むら", vil: "村" };

// ───────── マップ ─────────
type Pt = [number, number];
/** 地形の形: 折れ線(line と半幅 w)か楕円(at と半径 r)。rough は縁のゆらぎ。mid は真ん中に 1 つだけ(点対称に増やさない)。 */
interface Shape { t: Ter; line?: Pt[]; w?: number; at?: Pt; r?: Pt; rough?: number; mid?: boolean }
export interface MapDef { id: string; name: string; tip: string; shapes: Shape[] }

/** 手前(自陣、z が正)の半分を書き、原点で 180 度回して奥を作る。後に書いた地形が上になる。 */
export const MAPS: MapDef[] = [
  {
    id: "valley",
    name: "三筋の谷",
    tip: "岩山の尾根が戦場を三筋に分ける。真ん中の村を取れば兵糧が増える。左右の道は速いが、丘の射手に狙われる",
    shapes: [
      { t: "forest", at: [-3.62, 2.3], r: [0.5, 1.05] },
      { t: "forest", at: [3.66, 1.1], r: [0.44, 0.7] },
      { t: "hill", at: [-2.05, 0.05], r: [0.62, 0.66] },
      { t: "road", line: [[-2.7, 4.3], [-2.85, 2.9], [-2.95, 1.5], [-3.25, 0.4], [-3.3, 0]], w: 0.3, rough: 0.1 },
      { t: "road", line: [[2.7, 4.3], [2.55, 2.9], [2.7, 1.6], [3.2, 0.5], [3.3, 0]], w: 0.3, rough: 0.1 },
      { t: "rock", line: [[-1.18, 0.95], [-1.3, 2.1], [-1.2, 3.45]], w: 0.3, rough: 0.3 },
      { t: "rock", line: [[1.22, 0.95], [1.16, 2.2], [1.3, 3.4]], w: 0.3, rough: 0.3 },
      { t: "bush", at: [0, 3.05], r: [0.55, 0.4] },
      { t: "vil", at: [0, 0], r: [0.62, 0.62], rough: 0.08, mid: true },
    ],
  },
  {
    id: "ford",
    name: "浅瀬の中洲",
    tip: "橋のない浅瀬が戦場を横切る。中洲の丘は射手の特等席。両端の瀬だけは速く渡れる。人魚と飛ぶ兵が活きる",
    shapes: [
      { t: "forest", at: [-2.15, 2.75], r: [0.85, 0.55] },
      { t: "rock", at: [1.05, 3.25], r: [0.55, 0.28], rough: 0.35 },
      { t: "bush", at: [2.55, 2.1], r: [0.55, 0.45] },
      { t: "road", line: [[-2.7, 4.3], [-3.0, 2.8], [-3.45, 1.6], [-3.6, 1.0]], w: 0.28, rough: 0.1 },
      { t: "water", line: [[-4.6, 0.35], [-3.2, 0.25], [-1.8, -0.15], [-0.6, 0.05], [0, 0]], w: 0.95, rough: 0.18 },
      { t: "road", line: [[-3.6, 1.15], [-3.62, 0.0]], w: 0.36, rough: 0.12 },
      { t: "hill", at: [0, 0], r: [0.95, 0.7], rough: 0.15, mid: true },
    ],
  },
  {
    id: "woods",
    name: "森の回廊",
    tip: "両脇は深い森、真ん中に一本道。道は速いが両側の砦に撃たれる。森の奥の丘と縁の草むらで待ち伏せる",
    shapes: [
      { t: "forest", at: [-2.75, 1.45], r: [1.2, 2.05], rough: 0.2 },
      { t: "forest", at: [2.8, 1.5], r: [1.15, 2.05], rough: 0.2 },
      { t: "plain", at: [3.05, 1.7], r: [0.42, 0.38], rough: 0.2 },
      { t: "hill", at: [-3.15, 0.75], r: [0.5, 0.5] },
      { t: "road", line: [[0, 5.6], [0.18, 3.8], [-0.12, 2.2], [0.1, 0.9], [0, 0]], w: 0.34, rough: 0.08 },
      { t: "bush", at: [-1.42, 1.05], r: [0.4, 0.55] },
      { t: "bush", at: [1.45, 2.45], r: [0.38, 0.5] },
    ],
  },
];
/** 地形のない平原(試験で地形の影響を比べる用。抽選には入らない)。 */
const OPEN: MapDef = { id: "open", name: "平原", tip: "", shapes: [] };
export const mapById = (id: string) => MAPS.find((m) => m.id === id) ?? (id === "open" ? OPEN : MAPS[0]);

// ───────── 形の評価(縁のゆらぎは点対称のノイズ) ─────────
function hash(i: number, j: number) {
  let h = (i * 374761393 + j * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function vnoise(x: number, z: number) {
  const i = Math.floor(x), j = Math.floor(z);
  const fx = x - i, fz = z - j;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}
/** -1〜1 のノイズ。(x, z) と (-x, -z) で同じ値になる。 */
export function noise(x: number, z: number) {
  const f = (p: number, q: number) => vnoise(p * 1.9, q * 1.9) * 0.65 + vnoise(p * 4.3 + 7.1, q * 4.3 - 3.7) * 0.35;
  return (f(x, z) + f(-x, -z)) / 2;
}
function segDist(px: number, pz: number, a: Pt, b: Pt) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const L = dx * dx + dz * dz;
  const k = L ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / L)) : 0;
  return Math.hypot(px - a[0] - dx * k, pz - a[1] - dz * k);
}
/** 形の中心からの正規化した距離(1 が縁)。 */
function shapeD(s: Shape, x: number, z: number) {
  if (s.line) {
    let d = Infinity;
    for (let i = 0; i + 1 < s.line.length; i++) d = Math.min(d, segDist(x, z, s.line[i], s.line[i + 1]));
    return d / s.w!;
  }
  return Math.hypot((x - s.at![0]) / s.r![0], (z - s.at![1]) / s.r![1]);
}
const smooth = (a: number, b: number, v: number) => {
  const k = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

/** 1 枚のマップを評価したもの: 地形の格子(0.1 刻み)と高さ。マップごとに 1 度だけ作る。 */
export class Terrain {
  static readonly R = 0.1;
  readonly gw = Math.round((HALF_W * 2) / Terrain.R) + 1;
  readonly gd = Math.round((HALF_D * 2) / Terrain.R) + 1;
  readonly cells: Uint8Array;
  private shapes: Shape[];
  /** 村の中心と半径(なければ null)。 */
  readonly vil: { x: number; z: number; r: number } | null;
  readonly def: MapDef;
  constructor(def: MapDef) {
    this.def = def;
    this.shapes = [];
    for (const s of def.shapes) {
      this.shapes.push(s);
      if (!s.mid) this.shapes.push({ ...s, line: s.line?.map(([x, z]) => [-x, -z] as Pt), at: s.at ? [-s.at[0], -s.at[1]] : undefined });
    }
    const v = def.shapes.find((s) => s.t === "vil");
    this.vil = v ? { x: v.at![0], z: v.at![1], r: v.r![0] } : null;
    this.cells = new Uint8Array(this.gw * this.gd);
    const w = new Float32Array(8);
    for (let j = 0; j < this.gd; j++)
      for (let i = 0; i < this.gw; i++) {
        this.weights(i * Terrain.R - HALF_W, j * Terrain.R - HALF_D, w);
        let b = 0;
        for (let k = 1; k < 8; k++) if (w[k] > w[b]) b = k;
        this.cells[j * this.gw + i] = b;
      }
  }
  /** 形がその点をどれだけ覆うか(0〜1、0.5 が縁)。 */
  private cover(s: Shape, x: number, z: number, soft = 0.07) {
    const d = shapeD(s, x, z) - (s.rough ?? 0.22) * noise(x + (s.t === "rock" ? 3.3 : 0), z);
    return smooth(1 + soft, 1 - soft, d);
  }
  /** 地形ごとの重み(合計 1)。後の形が上に重なる。描画の混ぜ具合にも使う。 */
  weights(x: number, z: number, out = new Float32Array(8), soft = 0.07) {
    out.fill(0);
    out[0] = 1;
    for (const s of this.shapes) {
      const c = this.cover(s, x, z, soft);
      if (c <= 0) continue;
      for (let k = 0; k < 8; k++) out[k] *= 1 - c;
      out[TERS.indexOf(s.t)] += c;
    }
    return out;
  }
  /** その点の地形(戦場の外は平地)。 */
  at(x: number, z: number): Ter {
    if (Math.abs(x) > HALF_W || Math.abs(z) > HALF_D) return "plain";
    const i = Math.round((x + HALF_W) / Terrain.R), j = Math.round((z + HALF_D) / Terrain.R);
    return TERS[this.cells[j * this.gw + i]];
  }
  /** 地上の兵が通れない(岩山)か。m だけ太らせて見る。 */
  rock(x: number, z: number, m = 0) {
    if (this.at(x, z) === "rock") return true;
    if (m <= 0) return false;
    for (let a = 0; a < 8; a++) if (this.at(x + Math.cos((a * Math.PI) / 4) * m, z + Math.sin((a * Math.PI) / 4) * m) === "rock") return true;
    return false;
  }
  /** 地面の高さ(丘と岩山は高く、浅瀬は低い)。描画と兵の足元に使う。 */
  height(x: number, z: number) {
    let up = 0, down = 0;
    for (const s of this.shapes) {
      if (s.t !== "hill" && s.t !== "rock" && s.t !== "water" && s.t !== "road") continue;
      const d = shapeD(s, x, z) - (s.rough ?? 0.22) * noise(x + (s.t === "rock" ? 3.3 : 0), z);
      if (s.t === "hill") up = Math.max(up, 0.42 * smooth(1.5, 0.05, d));
      else if (s.t === "rock") up = Math.max(up, 0.5 * smooth(1.25, 0.35, d) + 0.12 * smooth(1.0, 0.4, d) * noise(x * 3.1, z * 3.1));
      else if (s.t === "water") down = Math.min(down, -0.11 * smooth(1.08, 0.55, d));
      else down = Math.min(down, -0.012 * smooth(1.1, 0.6, d));
    }
    return up + down;
  }
  private hg: Float32Array | null = null;
  /** 高さを格子から補間する(毎フレーム兵の足元を求める用)。 */
  heightAt(x: number, z: number) {
    const R = Terrain.R;
    if (!this.hg) {
      this.hg = new Float32Array(this.gw * this.gd);
      for (let j = 0; j < this.gd; j++) for (let i = 0; i < this.gw; i++) this.hg[j * this.gw + i] = this.height(i * R - HALF_W, j * R - HALF_D);
    }
    const fx = Math.max(0, Math.min(this.gw - 1.001, (x + HALF_W) / R)), fz = Math.max(0, Math.min(this.gd - 1.001, (z + HALF_D) / R));
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const h = this.hg, w = this.gw;
    const a = h[j * w + i], b = h[j * w + i + 1], c = h[(j + 1) * w + i], d = h[(j + 1) * w + i + 1];
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }
}
const cache = new Map<string, Terrain>();
export function terrainOf(id: string) {
  let t = cache.get(id);
  if (!t) cache.set(id, (t = new Terrain(mapById(id))));
  return t;
}

// ───────── 地形の効き目 ─────────
/**
 * Wesnoth の移動の型の値: [移動コスト, 攻撃が当たる確率(%)] を 平地・森・丘・浅瀬・村 の順に。
 * 兵の種類(cards.json の group)ごとに代表の移動の型を選んだ。
 */
const WES: Record<string, [number, number][]> = {
  foot: [[1, 60], [2, 50], [2, 50], [3, 80], [1, 40]], // smallfoot
  heavy: [[1, 70], [2, 60], [3, 60], [4, 90], [1, 60]], // armoredfoot
  agile: [[1, 40], [2, 30], [2, 30], [2, 60], [1, 30]], // elusivefoot
  horse: [[1, 60], [3, 70], [2, 60], [4, 80], [1, 60]], // mounted
  elf: [[1, 60], [1, 30], [2, 50], [3, 80], [1, 40]], // woodland
  dwarf: [[1, 70], [1, 70], [1, 40], [3, 80], [1, 50]], // dwarvishfoot
  big: [[1, 70], [2, 60], [1, 50], [2, 80], [1, 60]], // largefoot
  tree: [[1, 80], [1, 60], [2, 70], [2, 80], [1, 80]], // treefolk
  undead: [[1, 60], [2, 50], [2, 50], [2, 80], [1, 40]], // undeadfoot
  spirit: [[1, 50], [1, 50], [1, 50], [2, 50], [1, 50]], // undeadspirit
  fly: [[1, 50], [1, 50], [1, 50], [1, 50], [1, 50]], // fly
  lizard: [[1, 60], [2, 40], [1, 40], [3, 60], [1, 50]], // lizard
  water: [[2, 70], [4, 70], [4, 70], [1, 40], [1, 60]], // swimmer
  critter: [[1, 60], [2, 50], [3, 50], [3, 70], [1, 40]], // scuttlefoot
};
const COL: Record<Ter, number> = { plain: 0, road: 0, bush: 0, forest: 1, hill: 2, water: 3, vil: 4, rock: 0 };
/** 移動コストを歩く速さの倍率に。 */
const SPEED = [0, 1, 0.66, 0.5, 0.4, 0.34];
/** 道は誰でも速い(騎兵はもっと)。 */
const ROAD = 1.25, ROAD_HORSE = 1.45;
/** 丘の上の射手の射程の伸び。 */
export const HILL_RANGE = 0.8;
/** 村: 中にいる兵の回復(最大体力の割合/秒)と、押さえた側の兵糧の増え方。 */
export const VIL_HEAL = 0.025;
export const VIL_MANA = 1.25;

/** 速さの倍率(水の民は陸の上が基準の 1)。 */
export function speedMul(group: string, ter: Ter, flying: boolean) {
  if (flying) return 1;
  if (ter === "rock") return 0;
  const w = WES[group] ?? WES.foot;
  // 水の民は陸のコスト 2 を基準(1)にする: 浅瀬では速く、森や丘では遅い
  const base = SPEED[w[0][0]];
  let v = SPEED[Math.min(5, w[COL[ter]][0])] / base;
  if (ter === "road") v *= group === "horse" ? ROAD_HORSE : ROAD;
  return v;
}
/** 受けるダメージの倍率: その兵の平地での当たる確率との比(0.65〜1.5。強すぎないよう守りの得は 0.65 まで)。飛ぶ兵は地形の影響を受けない。 */
export function defMul(group: string, ter: Ter, flying: boolean) {
  if (flying) return 1;
  const w = WES[group] ?? WES.foot;
  return Math.max(0.65, Math.min(1.5, w[COL[ter]][1] / w[0][1]));
}
/** 地形に身を隠せるか: 草むらは誰でも、森はエルフと木の民、浅瀬は水の民。 */
export function hides(group: string, ter: Ter, flying: boolean) {
  if (ter === "bush") return !flying;
  if (ter === "forest") return group === "elf" || group === "tree";
  if (ter === "water") return group === "water";
  return false;
}
/** 地形と兵の相性の点数(CPU が出す場所を選ぶのに使う)。 */
export function affinity(group: string, ter: Ter, flying: boolean, ranged: boolean) {
  if (ter === "rock") return -9;
  let v = (1 / defMul(group, ter, flying) - 1) * 1.4 + (speedMul(group, ter, flying) - 1) * 0.6;
  if (ranged && ter === "hill") v += 0.5;
  if (hides(group, ter, flying)) v += 0.3;
  return v;
}
