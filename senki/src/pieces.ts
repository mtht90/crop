// 盤上の駒: Wesnoth のユニット画像を切り抜いた「紙の立ち絵」+ 陣営色の台座 + 攻撃/体力バッジ。
import * as THREE from "three";
import manifest from "./assets.json";
import { DEFS, type Side, type Unit } from "./rules.ts";
import { badgeCanvas, blobShadowTexture, starCanvas } from "./textures.ts";
import { TILE_TOP, type World } from "./scene.ts";
import { ease, tween, wait } from "./tween.ts";

type Sheet = { fw: number; fh: number; n: number; frames: { stand: number[]; melee: number[]; ranged: number[] }; foot: number };
const SHEETS = manifest.units as Record<string, Sheet>;
const PX = 1 / (38 * 3); // シート 1px あたりの世界サイズ
const GLOW = 0.28; // ピクセル絵が暗く沈まないよう常に少し自発光させる
const TEAM: Record<Side, "blue" | "red"> = { 0: "blue", 1: "red" };
export const BASE_COLOR: Record<Side, number> = { 0: 0x2f62c9, 1: 0xb92f2f };

const loader = new THREE.TextureLoader();
const cache = new Map<string, { tex: THREE.Texture; img: HTMLImageElement | null; alpha: Uint8ClampedArray | null; w: number; h: number }>();

export function sheetUrl(t: string, side: Side) {
  return `assets/units/${t}_${TEAM[side]}.png`;
}

/** シートを事前に読み込み、当たり判定用にアルファ値も取っておく。 */
export async function preloadSheets(onProgress?: (k: number) => void) {
  const keys: [string, Side][] = [];
  for (const t of Object.keys(SHEETS)) for (const s of [0, 1] as Side[]) keys.push([t, s]);
  let done = 0;
  await Promise.all(
    keys.map(async ([t, s]) => {
      const url = sheetUrl(t, s);
      const tex = await loader.loadAsync(url);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.magFilter = THREE.LinearFilter;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.anisotropy = 4;
      const img = tex.image as HTMLImageElement;
      const c = document.createElement("canvas");
      const sw = Math.max(1, Math.floor(img.width / 4)), sh = Math.max(1, Math.floor(img.height / 4));
      c.width = sw;
      c.height = sh;
      const g = c.getContext("2d", { willReadFrequently: true })!;
      g.drawImage(img, 0, 0, sw, sh);
      cache.set(url, { tex, img, alpha: g.getImageData(0, 0, sw, sh).data, w: sw, h: sh });
      onProgress?.(++done / keys.length);
    }),
  );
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
let shadowTex: THREE.Texture | null = null;

export function mainAtk(t: string) {
  const d = DEFS[t];
  return Math.max(d.melee, d.ranged?.dmg ?? 0);
}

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
  private sheet!: Sheet;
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
    this.group.userData.uid = u.uid;
    this.group.userData.cellRef = () => [this.x, this.y];
    // 台座
    const baseMat = new THREE.MeshStandardMaterial({ color: BASE_COLOR[u.s], roughness: 0.35, metalness: 0.25 });
    this.base = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.41, 0.09, 40), baseMat);
    this.base.position.y = 0.045;
    this.base.castShadow = this.base.receiveShadow = true;
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(0.385, 0.022, 8, 48), new THREE.MeshStandardMaterial({ color: 0xe0b85a, metalness: 0.9, roughness: 0.25 }));
    this.ring.rotation.x = Math.PI / 2;
    this.ring.position.y = 0.09;
    const top = new THREE.Mesh(
      new THREE.CircleGeometry(0.36, 40),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(BASE_COLOR[u.s]).multiplyScalar(1.25), roughness: 0.5, metalness: 0.1 }),
    );
    top.rotation.x = -Math.PI / 2;
    top.position.y = 0.0905;
    shadowTex ??= blobShadowTexture();
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.0), new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.002;
    this.group.add(blob, this.base, this.ring, top, this.yaw);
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
    this.yaw.add(this.atkBadge, this.hpBadge, this.star);
    this.setType(u.t, true);
    this.group.position.copy(world.cellPos(u.x, u.y));
    world.pieceLayer.add(this.group);
  }

  setType(t: string, first = false) {
    this.t = t;
    this.sheet = SHEETS[t];
    const url = sheetUrl(t, this.side);
    const c = cache.get(url)!;
    if (!first) {
      this.bob.remove(this.standee);
      this.standee.geometry.dispose();
      this.mat.dispose();
      this.tex.dispose();
    }
    this.tex = c.tex.clone();
    this.tex.needsUpdate = true;
    this.tex.repeat.set(1 / this.sheet.n, 1);
    this.mat = new THREE.MeshStandardMaterial({ map: this.tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9, emissive: 0xffffff, emissiveIntensity: GLOW, emissiveMap: this.tex });
    this.depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: this.tex, alphaTest: 0.5 });
    const w = this.sheet.fw * PX, h = this.sheet.fh * PX;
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
    this.star.visible = !!DEFS[t].base;
    this.star.position.set(-0.26, 0.17 + 0.32, 0.3);
    this.setFrame(this.sheet.frames.stand[0]);
    this.refreshBadges();
  }

  private currentFrame() {
    return this.frameOverride ?? this.sheet.frames.stand[0];
  }

  setFrame(i: number) {
    this.tex.offset.x = i / this.sheet.n;
  }

  refreshBadges() {
    const max = DEFS[this.t].hp;
    (this.atkBadge.material as THREE.SpriteMaterial).map = badgeTex("atk", mainAtk(this.t) + (this.buff ? 1 : 0), this.buff ? "buff" : "normal");
    (this.hpBadge.material as THREE.SpriteMaterial).map = badgeTex("hp", Math.max(0, this.hp), this.poison ? "poison" : this.hp < max ? "hurt" : "normal");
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
    return this.group.position.clone().add(new THREE.Vector3(0, 0.09 + this.sheet.fh * PX * (1 - this.sheet.foot) * 0.6, 0));
  }

  get chest(): THREE.Vector3 {
    return this.group.position.clone().add(new THREE.Vector3(0, 0.09 + this.sheet.fh * PX * (1 - this.sheet.foot) * 0.45, 0));
  }

  setHp(hp: number, poison = this.poison) {
    this.hp = hp;
    this.poison = poison;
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

  async die() {
    const pivot = this.bob;
    await tween(520, (k) => {
      pivot.rotation.x = -k * 1.45;
      this.mat.opacity = 1 - Math.max(0, (k - 0.5) * 2);
      this.mat.transparent = true;
    }, ease.inCubic);
    await tween(260, (k) => {
      this.group.scale.setScalar(1 - k);
      this.group.position.y = TILE_TOP - k * 0.1;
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
    this.hp = DEFS[t].hp;
    this.poison = false;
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
