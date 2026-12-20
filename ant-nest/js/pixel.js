// ピクセルアートの素材と、それを組み合わせて描く部品
// 素材はすべて外部のもの(assets/CREDITS.md)。ここでは並べ方だけを決める。
// 1 ワールド単位 = タイルの 1 ドット(Kenney のタイルは 18×18)
import { chamberOutline, tunnelOutline, TUN_W } from './nest.js';

export const T = 18;            // タイルの大きさ
export const GRASS_TOP = -4;    // 地表の草タイルの上端(アリは y=0 を歩く)
export const SOIL_TOP = GRASS_TOP + T;
export const CELL = 6;          // 巣穴を掘るマスの大きさ

// ---- 読み込み ----
const SHEETS = {
  tiles: ['assets/pixel/tiles.png', 18, 20],     // Kenney Pixel Platformer
  food: ['assets/pixel/food.png', 18, 16],       // Kenney Pixel Platformer Food Expansion
  farm: ['assets/pixel/farm.png', 18, 16],       // Kenney Pixel Platformer Farm Expansion
  bg: ['assets/pixel/bg.png', 0, 0],             // Kenney Pixel Platformer の背景
  crit: ['assets/pixel/creatures.png', 16, 10],  // Tiny Creatures(Clint Bellanger)
  worm: ['assets/pixel/worm.png', 48, 3],        // Small Monsters(hansolo)のミミズ
};
// アリ:Dan Norder「Ant art」。1枚に 55×42 のこま4つ(0 頭を下げる / 1 頭を上げる / 2・3 歩く)、左向き
export const ANT_FW = 55, ANT_FH = 42;
// 種ごとの色(data.js の SPECIES と同じ順)。黒・灰色は元の色を暗く/灰色にして作る
export const SKINS = [
  ['brown', 'brightness(0.62) saturate(0.55) contrast(1.1)'],
  ['red', ''],
  ['tan', 'grayscale(1) brightness(0.85) contrast(1.1)'],
  ['olive', ''],
  ['lbrown', ''],
  ['green', ''],
  ['gold', ''],
  ['darkred', ''],
  ['brown', 'brightness(0.7) saturate(0.45) contrast(1.15)'],
  ['orange', ''],
];

const load = (src) => new Promise((res) => {
  const im = new Image();
  im.onload = () => res(im);
  im.onerror = () => res(null);
  im.src = src;
});

export async function loadArt() {
  const art = { sheets: {}, ants: [] };
  await Promise.all(Object.entries(SHEETS).map(async ([k, [src, size, cols]]) => {
    const im = await load(src);
    if (im) art.sheets[k] = { im, size, cols };
  }));
  const raw = {};
  await Promise.all([...new Set(SKINS.map((s) => s[0]))].map(async (n) => { raw[n] = await load(`assets/ants/${n}.png`); }));
  SKINS.forEach(([n, filter], i) => {
    const im = raw[n];
    if (!im) return;
    const mk = () => { const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; return c; };
    const body = mk(), bg = body.getContext('2d');
    if (filter) bg.filter = filter;
    bg.drawImage(im, 0, 0);
    // 暗い穴の中でも形が読めるよう、1ドットの淡いふちどりをつける
    const sil = mk(), sg = sil.getContext('2d');
    sg.drawImage(body, 0, 0);
    sg.globalCompositeOperation = 'source-in';
    sg.fillStyle = 'rgba(255,214,170,0.5)'; sg.fillRect(0, 0, sil.width, sil.height);
    const c = mk(), g = c.getContext('2d');
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) g.drawImage(sil, dx, dy);
    g.globalCompositeOperation = 'destination-out';
    g.drawImage(body, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.drawImage(body, 0, 0);
    art.ants[i] = { img: c, fw: ANT_FW, fh: ANT_FH };
  });
  return art;
}

// ---- タイル1枚を描く ----
// ref = [シート名, 番号]。(x, y) は左上、s は倍率
// タイルは1枚ずつ切り出しておく(縮小したときにとなりのタイルの線がにじまないように)
function cut(art, ref) {
  art.cut ??= new Map();
  const key = ref[0] + ':' + ref[1];
  let c = art.cut.get(key);
  if (c !== undefined) return c;
  const sh = art.sheets[ref[0]];
  c = null;
  if (sh) {
    const n = sh.size;
    c = document.createElement('canvas');
    c.width = c.height = n;
    c.getContext('2d').drawImage(sh.im, (ref[1] % sh.cols) * n, Math.floor(ref[1] / sh.cols) * n, n, n, 0, 0, n, n);
  }
  art.cut.set(key, c);
  return c;
}
export function tile(ctx, art, ref, x, y, s = 1, flip = false) {
  const c = cut(art, ref);
  if (!c) return;
  const w = c.width * s;
  if (flip) {
    ctx.save(); ctx.translate(x + w, y); ctx.scale(-1, 1);
    ctx.drawImage(c, 0, 0, w, w);
    ctx.restore();
  } else ctx.drawImage(c, x, y, w, w);
}
// 下の真ん中をそろえて置く
export function tileAt(ctx, art, ref, cx, bottom, s = 1, flip = false) {
  const n = (art.sheets[ref[0]]?.size ?? 18) * s;
  tile(ctx, art, ref, cx - n / 2, bottom - n, s, flip);
}
// 真ん中をそろえて置く
export function tileC(ctx, art, ref, cx, cy, s = 1, flip = false) {
  const n = (art.sheets[ref[0]]?.size ?? 18) * s;
  tile(ctx, art, ref, cx - n / 2, cy - n / 2, s, flip);
}

// ---- 地面の模様(タイルをくり返す) ----
export function tilePattern(ctx, art, ref, ox, oy) {
  const sh = art.sheets[ref[0]];
  if (!sh) return null;
  const c = document.createElement('canvas');
  c.width = c.height = sh.size;
  tile(c.getContext('2d'), art, ref, 0, 0);
  const p = ctx.createPattern(c, 'repeat');
  p.setTransform(new DOMMatrix().translate(ox, oy));
  return p;
}

// ---- 食べ物の絵 ----
// 地表に落ちている餌(world.js の FOODS と同じ名前)。複数タイルのものは横に並べる
export const FOOD_ART = {
  crumb: [['food', 58]], seed: [['farm', 10]], honeydew: [['food', 9]], berry: [['food', 8]],
  leaf: [['farm', 72]], fly: [['crit', 141]], grape: [['food', 14]], apple: [['farm', 4]],
  strawberry: [['food', 106]], cookie: [['food', 10], ['food', 12]], beetle: [['crit', 143]],
  cicada: [['crit', 140]], cake: [['food', 109], ['food', 110], ['food', 111]],
};
// 貯蔵庫に積む粒・アリが運ぶ荷物
export const GRAIN_ART = {
  crumb: [['food', 58], ['food', 105], ['food', 13]],
  seed: [['farm', 9], ['farm', 10], ['farm', 11]],
  leaf: [['farm', 72], ['farm', 88], ['tiles', 124]],
  honey: [['food', 9], ['food', 8], ['food', 43]],
  meat: [['food', 88], ['food', 104], ['food', 87]],
  fungus: [['food', 107], ['food', 25], ['tiles', 129]],
};
export const SOIL_CLOD = ['tiles', 4];
export const EGG = ['food', 25];
export const BROOD_ART = { egg: ['food', 25], larva: ['food', 107], pupa: ['farm', 9] };
// 獲物(game.js の名前 → 絵)
export const PREY_ART = { 'バッタ': ['crit', 141], 'イモムシ': ['crit', 144], 'カブトムシの幼虫': ['crit', 143] };

// ---- 空:Kenney の背景(48×72 の絵。上から空・木・丘) ----
// 昼は緑、朝夕はオレンジの絵を重ねる。画面に対して固定で、横に少しずれる
const BG_GREEN = 144, BG_ORANGE = 96;
export function drawSky(ctx, art, W, gy, day, camX, z) {
  const sh = art.sheets.bg;
  if (!sh) { ctx.fillStyle = '#86e8a6'; ctx.fillRect(0, 0, W, gy); return; }
  const P = Math.max(2, Math.round(3 * Math.min(1.6, Math.max(0.6, z)) * 2) / 2); // 1ドットの大きさ
  const pw = 48 * P;
  const off = -((camX * z * 0.25) % pw) - pw;
  const top = gy - 72 * P + 6 * P;
  const panel = (sx, alpha) => {
    if (alpha <= 0) return;
    ctx.globalAlpha = alpha;
    // いちばん上の色で上をうめる
    const ty = Math.floor(top + 4 * P);
    if (ty > 0) ctx.drawImage(sh.im, sx + 2, 4, 1, 1, 0, 0, W, ty);
    for (let x = off; x < W + pw; x += pw) ctx.drawImage(sh.im, sx, 4, 48, 68, Math.floor(x), ty, pw, 68 * P);
    ctx.globalAlpha = 1;
  };
  ctx.imageSmoothingEnabled = false;
  panel(BG_GREEN, 1);
  // 朝夕(day が 0.3〜0.7 あたり)はオレンジ
  const dusk = Math.max(0, 1 - Math.abs(day - 0.45) / 0.25);
  panel(BG_ORANGE, dusk * 0.85);
  if (day < 0.5) {
    ctx.fillStyle = `rgba(16,20,60,${(0.5 - day) * 1.3})`;
    ctx.fillRect(0, 0, W, gy);
  }
}

// ---- アリ塚:畑の土タイル(半分の大きさ)を段に積む ----
const MS = 0.5, MW = 18 * MS; // 1段・1列の大きさ
export function moundColumns(R) {
  const n = Math.max(2, Math.round(R / MW));
  const H = Math.min(R * 0.2, 60);
  const cols = [];
  for (let i = -n; i < n; i++) {
    const x = (i + 0.5) * MW;
    const d = Math.abs(x) / (n * MW);
    const h = Math.round((H * (1 - d * d) ** 1.1) / MW);
    cols.push({ x0: i * MW, h: Math.max(0, h) });
  }
  return { n, cols };
}
// 地表からの高さ(列の真ん中どうしを直線でつなぐ)
export function moundHeight(R, x) {
  const { n, cols } = moundColumns(R);
  const u = x / MW + n - 0.5;
  const i = Math.floor(u), f = u - i;
  const h = (k) => (k < 0 || k >= cols.length ? 0 : cols[k].h * MW);
  return Math.max(0, h(i) * (1 - f) + h(i + 1) * f);
}
export function moundTop(R) { return moundHeight(R, 0); }
export function drawMound(ctx, art, R) {
  const { cols } = moundColumns(R);
  cols.forEach((c, k) => {
    const L = cols[k - 1]?.h ?? 0, Rr = cols[k + 1]?.h ?? 0;
    for (let j = 0; j < c.h; j++) {
      const top = j === c.h - 1;
      const lo = L <= j, ro = Rr <= j; // 左右がひらいている
      const id = (top ? 0 : 32) + (lo && ro ? 0 : lo ? 1 : ro ? 3 : 2);
      tile(ctx, art, ['farm', id], c.x0, -(j + 1) * MW, MS);
    }
  });
}
// 塚のてっぺんの入口(暗いたて穴)
export function drawMoundHole(ctx, R) {
  const h = moundTop(R);
  if (h < 1) return;
  ctx.fillStyle = 'rgba(34,16,26,0.92)'; ctx.fillRect(-7, -h, 14, h + 2);
  ctx.fillStyle = '#3f2832'; ctx.fillRect(-8, -h, 2, h + 2); ctx.fillRect(6, -h, 2, h + 2);
}

// ---- 巣穴:マスに分けて掘り、暗くして縁取る ----
// 部屋とトンネルの形をマスク(1マス=1ドット)に塗り、半分以上かかったマスを穴にする
export function buildCave(chambers, tunnels, bounds, extra) {
  const x0 = Math.floor(bounds.minX / CELL) * CELL, x1 = Math.ceil(bounds.maxX / CELL) * CELL;
  const y0 = GRASS_TOP, y1 = Math.ceil(bounds.maxY / CELL) * CELL;
  const cw = (x1 - x0) / CELL, ch = Math.ceil((y1 - y0) / CELL);
  const m = document.createElement('canvas');
  m.width = cw; m.height = ch;
  const g = m.getContext('2d');
  g.setTransform(1 / CELL, 0, 0, 1 / CELL, -x0 / CELL, -y0 / CELL);
  g.fillStyle = '#fff'; g.strokeStyle = '#fff';
  const fillPoly = (pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); };
  chambers.forEach((c, i) => fillPoly(chamberOutline(c, i)));
  tunnels.forEach((t, i) => fillPoly(tunnelOutline(t, i, TUN_W - 1)));
  g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = 18;
  for (const e of extra) { g.beginPath(); e.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); }
  // 入口のたて穴(草の帯を抜ける)
  g.fillRect(-8, GRASS_TOP, 16, T + 8);
  const d = g.getImageData(0, 0, cw, ch).data;
  const cave = new Uint8Array(cw * ch);
  for (let i = 0; i < cw * ch; i++) cave[i] = d[i * 4 + 3] > 120 ? 1 : 0;
  const at = (i, j) => (i < 0 || j < 0 || i >= cw || j >= ch ? 0 : cave[j * cw + i]);

  // 1マス=3ドットの絵(1ドット=2単位)
  const K = 3;
  const out = document.createElement('canvas');
  out.width = cw * K; out.height = ch * K;
  const og = out.getContext('2d');
  const img = og.createImageData(out.width, out.height);
  const px = img.data, OW = out.width;
  const put = (x, y, r, gg, b, a) => { const o = (y * OW + x) * 4; px[o] = r; px[o + 1] = gg; px[o + 2] = b; px[o + 3] = a; };
  for (let j = 0; j < ch; j++) {
    for (let i = 0; i < cw; i++) {
      if (!at(i, j)) continue;
      const up = at(i, j - 1), dn = at(i, j + 1), lf = at(i - 1, j), rt = at(i + 1, j);
      const up2 = at(i, j - 2);
      for (let v = 0; v < K; v++) {
        for (let u = 0; u < K; u++) {
          const X = i * K + u, Y = j * K + v;
          let c = [34, 16, 26, 165];                              // 穴の中:土を暗く
          if (!up2 && up && v === 0) c = [24, 10, 18, 200];      // 天井の下の影
          if (!up && v === 0) c = [24, 10, 18, 215];
          if (!dn && v === K - 2) c = [255, 196, 140, 52];       // 床のふち(少し明るい)
          if (!up && v === 0 && j > 0) c = [63, 40, 50, 255];    // 縁取り
          if (!dn && v === K - 1) c = [63, 40, 50, 255];
          if (!lf && u === 0) c = [63, 40, 50, 255];
          if (!rt && u === K - 1) c = [63, 40, 50, 255];
          put(X, Y, ...c);
        }
      }
    }
  }
  og.putImageData(img, 0, 0);
  return { cv: out, x0, y0, W: cw * CELL, H: ch * CELL, cave, cw, ch };
}
// その位置の穴の床(マスの下の端)。穴の外なら null
export function caveFloor(cav, x, y) {
  if (!cav) return null;
  const i = Math.floor((x - cav.x0) / CELL);
  let j = Math.floor((y - cav.y0) / CELL);
  if (i < 0 || i >= cav.cw) return null;
  const at = (jj) => jj >= 0 && jj < cav.ch && cav.cave[jj * cav.cw + i];
  if (!at(j)) { if (at(j - 1)) j--; else return null; }
  for (let k = 0; k < 3 && at(j + 1); k++) j++;
  if (at(j + 1)) return null;
  return cav.y0 + (j + 1) * CELL - CELL / 3;
}
