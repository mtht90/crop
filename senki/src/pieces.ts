// 盤上の駒: Wesnoth のユニット画像を切り抜いた「紙の立ち絵」+ 陣営色の台座 + 攻撃/体力バッジ。
import * as THREE from "three";
import { asset } from "./assets.ts";
import { DEFS, mainAtk, type Side, type Sprite, type Unit } from "./rules.ts";
import { badgeCanvas, crownCanvas, starCanvas } from "./textures.ts";
import { fxTex, tex as extTex } from "./ext.ts";
import { type World } from "./scene.ts";
import { ease, tween, wait } from "./tween.ts";

export { mainAtk };
const SCALE = 3; // 1x のシートを実行時に 3 倍(最近傍)へ拡大
const PX = 1 / (38 * SCALE); // 拡大後シート 1px あたりの世界サイズ
const GLOW = 0.14; // ピクセル絵が暗く沈まないよう常に少し自発光させる
export const BASE_COLOR: Record<Side, number> = { 0: 0x2f62c9, 1: 0xb92f2f };

// Wesnoth の color_range (中間色, 明るい側, 暗い側)
const TEAM: Record<Side, [number[], number[], number[]]> = {
  0: [[0x2e, 0x41, 0x9b], [0xff, 0xff, 0xff], [0x0f, 0x0f, 0x0f]],
  1: [[0xff, 0x00, 0x00], [0xff, 0xff, 0xff], [0x00, 0x00, 0x00]],
};
const REF_AVG = (0xec + 0x00 + 0x8c) / 3;

interface Processed {
  tex: THREE.Texture;
  canvas: HTMLCanvasElement;
  alpha: Uint8ClampedArray;
  w: number;
  h: number;
}
const cache = new Map<string, Processed>();
const pending = new Map<string, Promise<HTMLImageElement>>();

/** 大型ユニット(竜など)は盤からはみ出さないよう少し縮める。 */
export function spriteScale(sp: Sprite) {
  const lim = 78;
  const m = Math.max(sp.fh, sp.fw * 0.8);
  return m <= lim ? 1 : (lim + (m - lim) * 0.2) / m;
}

export const sheetUrl = (t: string) => asset(`assets/units/${t}.png`);

function loadImage(url: string): Promise<HTMLImageElement> {
  let p = pending.get(url);
  if (!p) {
    p = new Promise((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => rej(new Error("画像が読めない: " + url));
      im.src = url;
    });
    pending.set(url, p);
  }
  return p;
}

/** 陣営色に塗り替え(マゼンタ部分を Wesnoth と同じ式で置換)。 */
export function recolor(data: Uint8ClampedArray, side: Side) {
  const [mid, hi, lo] = TEAM[side];
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
    if (a === 0 || !(r - g > 40 && g < b && r * 0.28 < b && b < r * 0.9)) continue;
    const avg = (r + g + b) / 3;
    for (let k = 0; k < 3; k++) {
      let v: number;
      if (avg <= REF_AVG) {
        const t = avg / REF_AVG;
        v = t * mid[k] + (1 - t) * lo[k];
      } else {
        const t = (255 - avg) / (255 - REF_AVG);
        v = t * mid[k] + (1 - t) * hi[k];
      }
      data[i + k] = v;
    }
  }
}

/** 1x シート → 陣営色 + 3 倍 + 白い切り抜き縁(紙の立ち絵)。縁は距離変換で一度に求める。 */
export function processSheet(img: HTMLImageElement | HTMLCanvasElement, side: Side | null, scale = SCALE): HTMLCanvasElement {
  const w = img.width, h = img.height;
  const raw = document.createElement("canvas");
  raw.width = w;
  raw.height = h;
  const rg = raw.getContext("2d", { willReadFrequently: true })!;
  rg.drawImage(img, 0, 0);
  const src = rg.getImageData(0, 0, w, h).data;
  // 半透明の縁は二値化(縁取りが濁らないように)
  for (let i = 3; i < src.length; i += 4) if (src[i] < 40) src[i] = 0;
  if (side !== null) recolor(src, side);
  const W = w * scale, H = h * scale;
  const out = new ImageData(W, H);
  const d = out.data;
  const INF = 1e9;
  const dist = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const sy = (y / scale) | 0;
    for (let x = 0; x < W; x++) {
      const si = (sy * w + ((x / scale) | 0)) * 4;
      const i = y * W + x;
      if (src[si + 3]) {
        dist[i] = 0;
        d[i * 4] = src[si];
        d[i * 4 + 1] = src[si + 1];
        d[i * 4 + 2] = src[si + 2];
        d[i * 4 + 3] = src[si + 3];
      } else dist[i] = INF;
    }
  }
  // 2 パスの面取り距離(ほぼユークリッド距離)
  const A = 1, B = Math.SQRT2;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      let v = dist[i];
      if (!v) continue;
      if (x > 0) v = Math.min(v, dist[i - 1] + A);
      if (y > 0) {
        v = Math.min(v, dist[i - W] + A);
        if (x > 0) v = Math.min(v, dist[i - W - 1] + B);
        if (x < W - 1) v = Math.min(v, dist[i - W + 1] + B);
      }
      dist[i] = v;
    }
  for (let y = H - 1; y >= 0; y--)
    for (let x = W - 1; x >= 0; x--) {
      const i = y * W + x;
      let v = dist[i];
      if (!v) continue;
      if (x < W - 1) v = Math.min(v, dist[i + 1] + A);
      if (y < H - 1) {
        v = Math.min(v, dist[i + W] + A);
        if (x < W - 1) v = Math.min(v, dist[i + W + 1] + B);
        if (x > 0) v = Math.min(v, dist[i + W - 1] + B);
      }
      dist[i] = v;
    }
  const o = scale * 1.7;
  const ring = o + 2.2;
  for (let i = 0; i < W * H; i++) {
    const v = dist[i];
    if (v === 0 || v > ring + 1) continue;
    const k = i * 4;
    if (v <= o + 0.5) {
      d[k] = 250;
      d[k + 1] = 246;
      d[k + 2] = 236;
      d[k + 3] = 255;
    } else if (v <= o + 1.5) {
      // 白から影色へなめらかに
      const t = v - (o + 0.5);
      d[k] = 250 + (60 - 250) * t;
      d[k + 1] = 246 + (42 - 246) * t;
      d[k + 2] = 236 + (30 - 236) * t;
      d[k + 3] = 255 - 25 * t;
    } else {
      d[k] = 60;
      d[k + 1] = 42;
      d[k + 2] = 30;
      d[k + 3] = 230 * Math.max(0, Math.min(1, ring + 1 - v));
    }
  }
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  c.getContext("2d")!.putImageData(out, 0, 0);
  return c;
}

/** 1 兵種 × 1 陣営のシートを用意(済んでいれば何もしない)。 */
export async function ensureSheet(t: string, side: Side) {
  const key = t + ":" + side;
  if (cache.has(key)) return;
  const img = await loadImage(sheetUrl(t));
  if (cache.has(key)) return;
  const canvas = processSheet(img, side);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  // 当たり判定用に 1/4 の解像度でアルファを保持
  const c = document.createElement("canvas");
  const sw = Math.max(1, Math.floor(canvas.width / 4)), sh = Math.max(1, Math.floor(canvas.height / 4));
  c.width = sw;
  c.height = sh;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(canvas, 0, 0, sw, sh);
  cache.set(key, { tex, canvas, alpha: g.getImageData(0, 0, sw, sh).data, w: sw, h: sh });
}

/** 対局で必要になり得る兵種(部隊・昇格先・捕獲時の元の姿・屍兵)を両陣営ぶん読み込む。 */
export async function preloadSheets(types: Iterable<string>, onProgress?: (k: number) => void, deep = true) {
  const all = new Set<string>(deep ? ["walking_corpse"] : []);
  const first = new Set<string>(types);
  const add = (t: string, depth: number) => {
    if (!DEFS[t] || (all.has(t) && depth > 0)) return;
    all.add(t);
    add(DEFS[t].base, depth + 1);
    if (deep && depth < 3) for (const p of DEFS[t].promo) add(p, depth + 1);
  };
  for (const t of types) add(t, 0);
  // 盤に最初から並ぶ駒だけ待ち、昇格先などは裏で続けて読み込む
  const keys: [string, Side][] = [];
  const later: [string, Side][] = [];
  for (const t of all) for (const s of [0, 1] as Side[]) (first.has(t) ? keys : later).push([t, s]);
  if (later.length)
    setTimeout(async () => {
      for (const [t, s] of later) {
        await ensureSheet(t, s).catch(() => {});
        await new Promise((r) => setTimeout(r, 30));
      }
    }, 400);
  let done = 0;
  // 少しずつ処理して UI を固めない
  const queue = keys.slice();
  const worker = async () => {
    while (queue.length) {
      const [t, s] = queue.shift()!;
      await ensureSheet(t, s);
      onProgress?.(++done / keys.length);
      await new Promise((r) => setTimeout(r, 0));
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
}

/** 図鑑などの 2D 表示用: 立ちフレームを切り出した canvas(陣営色つき)。 */
export async function standCanvas(t: string, side: Side = 0, scale = 2): Promise<HTMLCanvasElement> {
  const img = await loadImage(sheetUrl(t));
  const sp = DEFS[t].sprite;
  const f = sp.frames.stand[0];
  const one = document.createElement("canvas");
  one.width = sp.fw;
  one.height = sp.fh;
  one.getContext("2d")!.drawImage(img, f * sp.fw, 0, sp.fw, sp.fh, 0, 0, sp.fw, sp.fh);
  return processSheet(one, side, scale);
}

/** 置く前の下見に使う、半透明の立ち絵(シートは読込済みであること)。 */
export function ghostSprite(t: string, side: Side): THREE.Sprite | null {
  const c = cache.get(t + ":" + side);
  if (!c) return null;
  const sp = DEFS[t].sprite;
  const tex = c.tex.clone();
  tex.needsUpdate = true;
  tex.repeat.set(1 / sp.n, 1);
  tex.offset.x = sp.frames.stand[0] / sp.n;
  const k = spriteScale(sp) * SCALE * PX;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.6, depthWrite: false, alphaTest: 0.2 }));
  s.center.set(0.5, sp.foot);
  s.scale.set(sp.fw * k, sp.fh * k, 1);
  s.renderOrder = 6;
  return s;
}

const badgeTexCache = new Map<string, THREE.Texture>();
function badgeTex(kind: "atk" | "hp", v: number, state: Parameters<typeof badgeCanvas>[2]) {
  const key = `${kind}${v}${state}`;
  let t = badgeTexCache.get(key);
  if (!t) {
    t = new THREE.CanvasTexture(badgeCanvas(kind, v, state));
    t.colorSpace = THREE.SRGBColorSpace;
    badgeTexCache.set(key, t);
  }
  return t;
}
let starTex: THREE.Texture | null = null;
let crownTex: THREE.Texture | null = null;

export class Piece {
  group = new THREE.Group();
  /** 立ち絵の向きをカメラに合わせるための軸。 */
  private yaw = new THREE.Group();
  private bob = new THREE.Group();
  standee!: THREE.Mesh;
  private mat!: THREE.MeshStandardMaterial;
  private depthMat!: THREE.MeshDepthMaterial;
  private tex!: THREE.Texture;
  private base: THREE.Mesh;
  private ring: THREE.Mesh;
  private atkBadge: THREE.Sprite;
  private hpBadge: THREE.Sprite;
  private star: THREE.Sprite;
  private crown: THREE.Sprite;
  private sheet!: Sprite;
  leader = false;
  max = 1;
  atkBonus = 0;
  private k = SCALE * PX;
  slow = false;
  t: string;
  side: Side;
  x: number;
  y: number;
  hp: number;
  poison = false;
  buff = false;
  flip = 1;
  private idlePhase = Math.random() * 10;
  private frameOverride: number | null = null;

  constructor(private world: World, u: Unit) {
    this.t = u.t;
    this.side = u.s;
    this.x = u.x;
    this.y = u.y;
    this.hp = u.hp;
    this.poison = u.poison;
    this.max = u.mhp;
    this.atkBonus = u.atk;
    this.slow = !!u.slow;
    this.group.userData.uid = u.uid;
    this.group.userData.cellRef = () => [this.x, this.y];
    // 台座: Poly Haven の革を陣営色に染め、上面に Kenney の輪を金色で重ねる
    const leather = (c: THREE.ColorRepresentation) =>
      new THREE.MeshStandardMaterial({
        map: extTex("assets/world/tex/fabric_leather_02_diff.jpg"),
        normalMap: extTex("assets/world/tex/fabric_leather_02_nor.jpg", { srgb: false }),
        roughnessMap: extTex("assets/world/tex/fabric_leather_02_arm.jpg", { srgb: false }),
        color: c,
        roughness: 1,
      });
    const team = new THREE.Color(BASE_COLOR[u.s]).multiplyScalar(1.6);
    this.base = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.41, 0.09, 40), leather(team));
    this.base.position.y = 0.045;
    this.base.castShadow = this.base.receiveShadow = true;
    const top = new THREE.Mesh(new THREE.CircleGeometry(0.38, 40), leather(team.clone().multiplyScalar(1.2)));
    top.rotation.x = -Math.PI / 2;
    top.position.y = 0.0905;
    this.ring = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.84), new THREE.MeshBasicMaterial({ map: fxTex("circle_03"), color: u.s === 0 ? 0x6fc0ff : 0xff5a48, transparent: true, depthWrite: false }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.092;
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.15), new THREE.MeshBasicMaterial({ map: fxTex("circle_05"), color: 0x000000, transparent: true, opacity: 0.7, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.002;
    this.group.add(blob, this.base, top, this.ring, this.yaw);
    this.yaw.add(this.bob);
    // バッジ
    const mk = () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true }));
      s.scale.setScalar(0.3);
      s.renderOrder = 10;
      return s;
    };
    this.atkBadge = mk();
    this.hpBadge = mk();
    this.atkBadge.position.set(-0.3, 0.17, 0.3);
    this.hpBadge.position.set(0.3, 0.17, 0.3);
    starTex ??= new THREE.CanvasTexture(starCanvas());
    this.star = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTex, depthTest: false, transparent: true }));
    this.star.scale.setScalar(0.24);
    this.star.renderOrder = 11;
    crownTex ??= new THREE.CanvasTexture(crownCanvas());
    this.crown = new THREE.Sprite(new THREE.SpriteMaterial({ map: crownTex, depthTest: false, transparent: true }));
    const ci = crownTex.image as HTMLCanvasElement;
    this.crown.scale.set(0.3, (0.3 * ci.height) / ci.width, 1);
    this.crown.renderOrder = 11;
    this.crown.visible = this.leader;
    this.yaw.add(this.atkBadge, this.hpBadge, this.star, this.crown);
    this.setType(u.t, true);
    this.group.position.copy(world.cellPos(u.x, u.y));
    world.pieceLayer.add(this.group);
  }

  setType(t: string, first = false) {
    this.t = t;
    this.sheet = DEFS[t].sprite;
    const c = cache.get(t + ":" + this.side);
    if (!c) throw new Error("シート未読込: " + t);
    if (!first) {
      this.bob.remove(this.standee);
      this.standee.geometry.dispose();
      this.mat.dispose();
      this.tex.dispose();
    }
    this.tex = c.tex.clone();
    this.tex.needsUpdate = true;
    this.tex.repeat.set(1 / this.sheet.n, 1);
    this.mat = new THREE.MeshStandardMaterial({ map: this.tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9, emissive: 0xffffff, emissiveIntensity: GLOW, emissiveMap: this.tex, envMapIntensity: 0.35 });
    this.depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: this.tex, alphaTest: 0.5 });
    this.k = spriteScale(this.sheet) * SCALE * PX;
    const w = this.sheet.fw * this.k, h = this.sheet.fh * this.k;
    const geo = new THREE.PlaneGeometry(w, h);
    geo.translate(0, h / 2 - this.sheet.foot * h, 0);
    this.standee = new THREE.Mesh(geo, this.mat);
    this.standee.customDepthMaterial = this.depthMat;
    this.standee.castShadow = true;
    this.standee.position.set(0, 0.09, 0.02);
    // 当たり判定: 立ち絵の透明部分ではクリックを素通りさせる
    this.standee.userData.alphaTest = (uv: THREE.Vector2) => {
      const f = this.currentFrame();
      let u = uv.x;
      if (this.flip < 0) u = 1 - u;
      const px = Math.floor(((f + u) / this.sheet.n) * c.w);
      const py = Math.floor((1 - uv.y) * c.h);
      return (c.alpha?.[(py * c.w + px) * 4 + 3] ?? 255) > 60;
    };
    this.bob.add(this.standee);
    this.flip = this.side === 1 ? -1 : 1;
    this.standee.scale.x = this.flip;
    this.star.visible = DEFS[t].base !== t && DEFS[t].level >= 2;
    this.star.position.set(-0.3, 0.17 + 0.27, 0.3);
    this.crown.position.set(0, 0.09 + this.sheet.fh * this.k * (1 - this.sheet.foot) + 0.12, 0.05);
    this.setFrame(this.sheet.frames.stand[0]);
    this.placeBar();
    this.refreshBadges();
  }

  private currentFrame() {
    return this.frameOverride ?? this.sheet.frames.stand[0];
  }

  setFrame(i: number) {
    this.tex.offset.x = i / this.sheet.n;
  }

  private bar: { bg: THREE.Sprite; fill: THREE.Sprite; w: number } | null = null;
  /** リアルタイムの戦い用: 数字のバッジの代わりに体力の棒を頭の上に出す。 */
  useBar() {
    if (this.bar) return;
    this.atkBadge.visible = this.hpBadge.visible = false;
    const w = 0.62;
    const mk = (color: number, o = 1) => {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ color, depthTest: false, transparent: true, opacity: o }));
      sp.renderOrder = 12;
      sp.center.set(0, 0.5);
      return sp;
    };
    const bg = mk(0x120c08, 0.75), fill = mk(this.side === 0 ? 0x5fb0ff : 0xff5a48);
    bg.scale.set(w + 0.04, 0.085, 1);
    fill.scale.set(w, 0.055, 1);
    this.yaw.add(bg, fill);
    this.bar = { bg, fill, w };
    this.placeBar();
    this.refreshBadges();
  }
  private placeBar() {
    if (!this.bar) return;
    const y = 0.09 + this.sheet.fh * this.k * (1 - this.sheet.foot) + 0.1;
    this.bar.bg.position.set(-this.bar.w / 2 - 0.02, y, 0.06);
    this.bar.fill.position.set(-this.bar.w / 2, y, 0.07);
    this.crown.position.y = y + 0.14;
  }

  refreshBadges() {
    const max = this.max;
    if (this.bar) {
      const k = Math.max(0, Math.min(1, this.hp / max));
      this.bar.fill.scale.x = Math.max(0.001, this.bar.w * k);
      (this.bar.fill.material as THREE.SpriteMaterial).color.setHex(this.poison ? 0xb070ff : this.side === 0 ? (k > 0.35 ? 0x5fb0ff : 0xffc040) : k > 0.35 ? 0xff5a48 : 0xffc040);
      return;
    }
    const up = this.atkBonus + (this.buff ? 1 : 0);
    (this.atkBadge.material as THREE.SpriteMaterial).map = badgeTex("atk", mainAtk(this.t) + up, up > 0 ? "buff" : "normal");
    (this.hpBadge.material as THREE.SpriteMaterial).map = badgeTex("hp", Math.max(0, this.hp), this.poison ? "poison" : this.slow ? "slow" : this.hp < max ? "hurt" : "normal");
    this.atkBadge.material.needsUpdate = this.hpBadge.material.needsUpdate = true;
  }

  /** 毎フレーム: カメラの方を向き、少し揺れる。 */
  update(t: number, camPos: THREE.Vector3) {
    const p = this.group.position;
    this.yaw.rotation.y = Math.atan2(camPos.x - p.x, camPos.z - p.z);
    const k = Math.sin(t * 2.2 + this.idlePhase);
    this.bob.scale.y = 1 + k * 0.012;
    this.bob.rotation.z = Math.sin(t * 1.3 + this.idlePhase) * 0.012;
  }

  get worldTop(): THREE.Vector3 {
    return this.group.position.clone().add(new THREE.Vector3(0, 0.09 + this.sheet.fh * this.k * (1 - this.sheet.foot) * 0.6, 0));
  }

  get chest(): THREE.Vector3 {
    return this.group.position.clone().add(new THREE.Vector3(0, 0.09 + this.sheet.fh * this.k * (1 - this.sheet.foot) * 0.45, 0));
  }

  setHp(hp: number, poison = this.poison) {
    this.hp = hp;
    this.poison = poison;
    this.refreshBadges();
  }

  setSlow(on: boolean) {
    if (on === this.slow) return;
    this.slow = on;
    this.refreshBadges();
  }

  /** 体力の上限・技で上がった攻撃・将の印を状態に合わせる。 */
  setStats(max: number, atk: number, leader: boolean) {
    this.crown.visible = this.leader = leader;
    if (max === this.max && atk === this.atkBonus) return;
    this.max = max;
    this.atkBonus = atk;
    this.refreshBadges();
  }
  setBuff(on: boolean) {
    if (on === this.buff) return;
    this.buff = on;
    this.refreshBadges();
  }

  /** 攻撃モーション(Wesnoth のフレームを再生)。 */
  async playFrames(kind: "melee" | "ranged", dur = 420) {
    const list = this.sheet.frames[kind].length ? this.sheet.frames[kind] : this.sheet.frames.melee.length ? this.sheet.frames.melee : this.sheet.frames.stand;
    await tween(dur, (k) => {
      const i = list[Math.min(list.length - 1, Math.floor(k * list.length))];
      this.frameOverride = i;
      this.setFrame(i);
    });
    this.frameOverride = null;
    this.setFrame(this.sheet.frames.stand[0]);
  }

  /** 立ち絵の左右の向き(敵の方を向く)。 */
  face(targetX: number) {
    const cam = this.world.camera.position;
    const p = this.group.position;
    // カメラから見た右方向
    const right = new THREE.Vector3(cam.z - p.z, 0, -(cam.x - p.x)).normalize();
    const want = Math.sign(right.dot(new THREE.Vector3(targetX - p.x, 0, 0))) || this.flip;
    this.flip = want >= 0 ? 1 : -1;
    this.standee.scale.x = this.flip;
  }

  faceDefault() {
    this.flip = this.side === 1 ? -1 : 1;
    this.standee.scale.x = this.flip;
  }

  async flash(color = 0xffffff, dur = 260) {
    this.mat.emissive.setHex(color);
    await tween(dur, (k) => (this.mat.emissiveIntensity = GLOW + (1 - k) * 0.8));
  }

  /** 攻撃の構え・ふんばり(つぶし・伸ばし・前のめり)。 */
  pose(sx: number, sy: number, lean = 0) {
    this.bob.scale.set(sx, sy, 1);
    this.bob.rotation.z = -lean * this.flip;
  }

  async hitShake() {
    const base = this.bob.position.clone();
    await tween(280, (k) => {
      this.bob.position.x = base.x + Math.sin(k * 40) * 0.06 * (1 - k);
    });
    this.bob.position.copy(base);
  }

  async hop(to: THREE.Vector3, dur: number, height: number) {
    const from = this.group.position.clone();
    await tween(dur, (k) => {
      this.group.position.lerpVectors(from, to, k);
      this.group.position.y = from.y + (to.y - from.y) * k + Math.sin(k * Math.PI) * height;
      this.bob.scale.y = 1 + Math.sin(k * Math.PI) * 0.06;
    }, ease.inOutCubic);
    this.group.position.copy(to);
  }

  async lunge(to: THREE.Vector3, amount = 0.38) {
    const from = this.group.position.clone();
    const target = from.clone().lerp(to, amount);
    await tween(150, (k) => this.group.position.lerpVectors(from, target, k), ease.inCubic);
  }

  async returnTo(pos: THREE.Vector3) {
    const from = this.group.position.clone();
    await tween(220, (k) => this.group.position.lerpVectors(from, pos, k), ease.outCubic);
  }

  /** 草むらに隠れている時の見え方(1 = ふつう、0 = 見えない)。 */
  veil = 1;
  setVeil(a: number) {
    if (Math.abs(a - this.veil) < 0.01) return;
    this.veil = a;
    this.group.visible = a > 0.02;
    this.mat.transparent = true;
    this.mat.opacity = a;
  }

  async die() {
    const pivot = this.bob;
    await tween(520, (k) => {
      pivot.rotation.x = -k * 1.45;
      this.mat.opacity = 1 - Math.max(0, (k - 0.5) * 2);
      this.mat.transparent = true;
    }, ease.inCubic);
    const y0 = this.group.position.y;
    await tween(260, (k) => {
      this.group.scale.setScalar(1 - k);
      this.group.position.y = y0 - k * 0.1;
    });
    this.dispose();
  }

  async dropIn() {
    const to = this.group.position.clone();
    this.group.position.y = to.y + 2.6;
    this.group.scale.setScalar(0.85);
    await tween(420, (k) => {
      this.group.position.y = to.y + 2.6 * (1 - k);
    }, ease.inCubic);
    this.world.shake(0.06);
    await tween(320, (k) => {
      const s = 1 + Math.sin(k * Math.PI) * 0.12 * (1 - k);
      this.group.scale.set(0.85 + 0.15 * k * s, 0.85 + 0.15 * k / s, 0.85 + 0.15 * k * s);
    }, ease.outElastic);
    this.group.scale.setScalar(1);
    this.group.position.copy(to);
  }

  async promoteTo(t: string) {
    await tween(260, (k) => this.bob.scale.set(1 - k * 0.9, 1 + k * 0.3, 1));
    this.setType(t);
    this.hp = this.max = DEFS[t].hp;
    this.poison = false;
    this.slow = false;
    this.refreshBadges();
    await tween(420, (k) => this.bob.scale.set(0.1 + k * 0.9, 1.3 - k * 0.3, 1), ease.outBack);
    this.bob.scale.set(1, 1, 1);
    await wait(60);
  }

  dispose() {
    this.world.pieceLayer.remove(this.group);
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
    });
    this.tex.dispose();
    this.mat.dispose();
  }
}
