// 見た目のドラフト:同じ巣の形を、外部素材だけで3つの画風に描き分ける
// ?t=pixel|flat|photo&x=&y=&z=&save=
import { buildRoutes, chamberOutline, chamberFloor, TUN_W, rng } from '../js/nest.js';

const P = new URLSearchParams(location.search);
const THEME = P.get('t') || 'pixel';
const cam = { x: +(P.get('x') ?? 0), y: +(P.get('y') ?? 140), z: +(P.get('z') ?? 2) };
const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
const W = innerWidth, H = innerHeight, dpr = 1;
cv.width = W * dpr; cv.height = H * dpr;

const img = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
const hash = (n) => { n = (n ^ 61) ^ (n >>> 16); n = (n + (n << 3)) | 0; n ^= n >>> 4; n = Math.imul(n, 0x27d4eb2d); n ^= n >>> 15; return (n >>> 0) / 4294967296; };

const save = await (await fetch(P.get('save') || 'save25m.json')).json();
const chambers = save.chambers;
const { tunnels, walks } = buildRoutes(chambers);
const outlines = chambers.map((c, i) => chamberOutline(c, i));
const byType = {};
chambers.forEach((c, i) => (byType[c.t] ??= []).push(i));

const view = { x0: cam.x - W / 2 / cam.z, x1: cam.x + W / 2 / cam.z, y0: cam.y - H / 2 / cam.z, y1: cam.y + H / 2 / cam.z };
const setWorld = () => ctx.setTransform(cam.z * dpr, 0, 0, cam.z * dpr, (W / 2 - cam.x * cam.z) * dpr, (H / 2 - cam.y * cam.z) * dpr);
const setScreen = () => ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

// ---- 形の判定 ----
function inPoly(pts, x, y) {
  let ins = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}
function distLine(t, x, y) {
  let best = 1e9;
  for (let k = 1; k < t.length; k++) {
    const [ax, ay] = t[k - 1], [bx, by] = t[k];
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1;
    const u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L));
    best = Math.min(best, Math.hypot(x - ax - u * dx, y - ay - u * dy));
  }
  return best;
}
function isCave(x, y, pad = 0) {
  if (y < -2) return false;
  for (const o of outlines) if (inPoly(o, x, y)) return true;
  for (const t of tunnels) if (distLine(t, x, y) < TUN_W + pad) return true;
  return false;
}
// 穴の形を画面サイズのマスクに塗る(重なっても抜けない)
function caveMask(color = '#000') {
  const m = document.createElement('canvas'); m.width = cv.width; m.height = cv.height;
  const g = m.getContext('2d');
  g.setTransform(cam.z * dpr, 0, 0, cam.z * dpr, (W / 2 - cam.x * cam.z) * dpr, (H / 2 - cam.y * cam.z) * dpr);
  g.fillStyle = color; g.strokeStyle = color; g.lineCap = 'round'; g.lineJoin = 'round';
  for (const o of outlines) { g.beginPath(); o.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); }
  g.lineWidth = TUN_W * 2;
  for (const t of tunnels) { g.beginPath(); t.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); }
  return m;
}

// ---- アリの配置(どの画風でも同じ) ----
const R = rng(7);
const antsList = [];
walks.forEach((w, wi) => {
  let acc = R() * 40;
  for (let k = 1; k < w.length; k++) {
    const [ax, ay] = w[k - 1], [bx, by] = w[k];
    const L = Math.hypot(bx - ax, by - ay);
    while (acc < L) {
      const u = acc / L;
      if (R() < 0.75) {
        const dir = R() < 0.5;
        const ang = Math.atan2(by - ay, bx - ax);
        antsList.push({ x: ax + (bx - ax) * u, y: ay + (by - ay) * u, ang, dir, f: Math.floor(R() * 3), carry: R() < 0.45 });
      }
      acc += 34 + R() * 30;
    }
    acc -= L;
  }
});
for (let i = 0; i < 26; i++) {
  const x = (R() < 0.5 ? -1 : 1) * (60 + R() * 420);
  antsList.push({ x, y: 0, ang: 0, dir: x < 0, f: Math.floor(R() * 3), carry: R() < 0.5, surf: true });
}
chambers.forEach((c, i) => {
  if (c.t === 'store' || c.t === 'queen') return;
  for (let k = 0; k < 2; k++) {
    const x = c.x + (R() - 0.5) * c.rx * 1.2;
    antsList.push({ x, y: chamberFloor(c, x), ang: 0, dir: R() < 0.5, f: Math.floor(R() * 3) });
  }
});
function antPose(a) {
  // 右向きなら角度そのまま、左向きなら反転
  let rot = a.ang;
  if (!a.dir) rot = rot - Math.PI;
  rot = Math.atan2(Math.sin(rot), Math.cos(rot));
  if (Math.abs(rot) > 1.25) rot = Math.sign(rot) * 1.25;
  return rot;
}

// ---- 画風ごと ----
const themes = {};

// ========== ピクセル(Kenney Pixel Platformer + Dan Norder のアリ) ==========
themes.pixel = async () => {
  const [tiles, bg, food, farm, worm, antR, antB, antQ] = await Promise.all([
    img('a/pixel/tiles.png'), img('a/pixel/bg.png'), img('a/pixel/food.png'), img('a/pixel/farm.png'), img('a/pixel/worm.png'),
    img('a/ants/brown.png'), img('a/ants/darkred.png'), img('a/ants/red.png')]);
  ctx.imageSmoothingEnabled = false;
  const T = 18;
  const tile = (sheet, idx, x, y, s = 1, cols = 20, flip = false) => {
    const sx = (idx % cols) * 18, sy = Math.floor(idx / cols) * 18;
    if (flip) { ctx.save(); ctx.translate(x + 9 * s, 0); ctx.scale(-1, 1); ctx.drawImage(sheet, sx, sy, 18, 18, -9 * s, y, 18 * s, 18 * s); ctx.restore(); }
    else ctx.drawImage(sheet, sx, sy, 18, 18, x, y, 18 * s, 18 * s);
  };
  setWorld();
  // 空:背景タイル(緑の丘のパネル)を2倍で
  const BS = 2;
  const gx0 = Math.floor(view.x0 / (48 * BS)) - 1, gx1 = Math.ceil(view.x1 / (48 * BS)) + 1;
  for (let i = gx0; i <= gx1; i++) {
    for (let yy = -24 * BS * 2; yy > view.y0 - 48 * BS; yy -= 24 * BS) ctx.drawImage(bg, 144, 0, 48, 24, i * 48 * BS, yy, 48 * BS, 24 * BS);
    ctx.drawImage(bg, 144, 0, 48, 24, i * 48 * BS, -24 * BS * 2, 48 * BS, 24 * BS);
    ctx.drawImage(bg, 144, 24, 48, 24, i * 48 * BS, -24 * BS - 8, 48 * BS, 24 * BS);
  }
  // 地面と地中のタイル
  const top = -10;
  const ix0 = Math.floor(view.x0 / T) - 1, ix1 = Math.ceil(view.x1 / T) + 1;
  const jy1 = Math.ceil((view.y1 - top) / T) + 1;
  const plain = [4];
  const cave = (i, j) => j >= 1 ? isCave(i * T + T / 2, top + j * T + T / 2, 2) : Math.abs(i * T + T / 2) < 12;
  for (let i = ix0; i <= ix1; i++) {
    for (let j = 0; j <= jy1; j++) {
      const x = i * T, y = top + j * T;
      if (j === 0) { tile(tiles, Math.abs(i * T + 9) < 12 ? 4 : 2, x, y); continue; }
      tile(tiles, plain[Math.floor(hash(i * 977 + j * 131) * plain.length)], x, y);
    }
  }
  // 穴:暗くして、縁に1ドットの線
  for (let i = ix0; i <= ix1; i++) {
    for (let j = 0; j <= jy1; j++) {
      if (!cave(i, j)) continue;
      const x = i * T, y = top + j * T;
      ctx.fillStyle = 'rgba(30,14,22,0.62)'; ctx.fillRect(x, y, T, T);
      ctx.fillStyle = '#3f2832';
      if (!cave(i, j - 1) && j > 0) ctx.fillRect(x, y, T, 2);
      if (!cave(i, j + 1)) ctx.fillRect(x, y + T - 2, T, 2);
      if (!cave(i - 1, j)) ctx.fillRect(x, y, 2, T);
      if (!cave(i + 1, j)) ctx.fillRect(x + T - 2, y, 2, T);
      if (!cave(i, j + 1)) { ctx.fillStyle = 'rgba(255,200,150,0.18)'; ctx.fillRect(x, y + T - 5, T, 3); }
    }
  }
  // 地表:アリ塚(畑の土の山)、草、作物、食べ物
  tile(farm, 24, -18, top - 18, 1, 16); tile(farm, 25, 0, top - 18, 1, 16);
  const plants = [[124, tiles, 20], [125, tiles, 20], [126, tiles, 20], [128, tiles, 20], [20, farm, 16], [58, farm, 16], [59, farm, 16], [73, farm, 16], [74, farm, 16], [57, farm, 16], [89, farm, 16], [105, farm, 16]];
  for (let i = 0; i < 40; i++) {
    const x = Math.round(((hash(i * 7 + 1) - 0.5) * 1100) / 2) * 2;
    if (Math.abs(x) < 40) continue;
    const [id, sh, cols] = plants[Math.floor(hash(i * 13) * plants.length)];
    tile(sh, id, x, top - 18, 1, cols);
  }
  const foods = [[13, food, 16], [58, food, 16], [105, food, 16], [106, food, 16], [4, farm, 16], [9, food, 16]];
  for (let i = 0; i < 6; i++) {
    const x = (i % 2 ? 1 : -1) * (90 + i * 55);
    const [id, sh, cols] = foods[i];
    tile(sh, id, x, top - 18, 1, cols);
  }
  // 獲物:ミミズ(Small Monsters)
  ctx.drawImage(worm, 0, 0, 24, 24, 300, top - 22, 24, 24);
  // 貯蔵庫:食べ物を小さく積む
  for (const ci of byType.store ?? []) {
    const c = chambers[ci];
    const items = [10, 58, 13, 105, 90, 9, 107, 87];
    let n = 0;
    for (let row = 0; row < 4; row++) {
      const w = 9 - row * 2;
      for (let k = 0; k < w; k++) {
        const x = Math.round(c.x - (w * 9) / 2 + k * 9), y = Math.round(chamberFloor(c, c.x) - 9 - row * 8);
        tile(food, items[(n++ * 7 + row) % items.length], x, y, 0.5, 16);
      }
    }
  }
  // 育児室:白い粒(クリーム)を卵や幼虫に見立てる
  for (const ci of byType.nursery ?? []) {
    const c = chambers[ci];
    for (let k = 0; k < 6; k++) tile(food, k % 2 ? 107 : 25, Math.round(c.x - 27 + k * 9), Math.round(chamberFloor(c, c.x) - 9), 0.5, 16);
  }
  // アリ
  const drawDan = (sheet, a, s) => {
    const fw = 55, fh = 42;
    const fr = 1 + a.f;
    ctx.save(); ctx.translate(Math.round(a.x), Math.round(a.y)); ctx.rotate(a.surf ? 0 : antPose(a));
    if (a.dir) ctx.scale(-1, 1);
    ctx.drawImage(sheet, fr * fw, 0, fw, fh, -fw * s / 2, -fh * s + 2, fw * s, fh * s);
    ctx.restore();
  };
  for (const a of antsList) drawDan(a.surf ? antB : antB, a.surf ? { ...a, y: top + 2 } : a, 0.5);
  const q = chambers[byType.queen[0]];
  drawDan(antQ, { x: q.x, y: chamberFloor(q, q.x), dir: false, f: 0, surf: true }, 0.75);
  return 'ドラフトA:ピクセル(Kenney Pixel Platformer + 拡張 CC0 / アリ: Dan Norder OGA-BY 3.0 / ミミズ: Small Monsters CC-BY 3.0)';
};

// ========== フラット(Kenney New Platformer Pack + Dan Norder のアリ) ==========
themes.flat = async () => {
  const L = async (n) => img(`a/flat/${n}.png`);
  const [hills, dirt, clouds, sky, gtop, bush, grass, mr, mb, rock, lady, worm, snail, gy, gr, gg, antB, antQ, f1, f2, f3, f4] = await Promise.all([
    L('background_color_hills'), L('background_solid_dirt'), L('background_clouds'), L('background_solid_sky'), L('terrain_grass_block_top'),
    L('bush'), L('grass'), L('mushroom_red'), L('mushroom_brown'), L('rock'), L('ladybug_walk_a'), L('worm_normal_move_a'), L('snail_walk_a'),
    L('gem_yellow'), L('gem_red'), L('gem_green'), img('a/ants/brown.png'), img('a/ants/red.png'),
    img('a/photo/food_strawberry.png'), img('a/photo/food_cookie.png'), img('a/photo/food_apple.png'), img('a/photo/food_grapes.png')]);
  ctx.imageSmoothingEnabled = true;
  setWorld();
  const B = 128; // 背景タイルの大きさ
  const bx0 = Math.floor(view.x0 / B) - 1, bx1 = Math.ceil(view.x1 / B) + 1;
  ctx.fillStyle = 'rgb(195,227,255)'; ctx.fillRect(view.x0, view.y0, view.x1 - view.x0, -view.y0 + 10);
  for (let i = bx0; i <= bx1; i++) {
    for (let y = -B * 2; y > view.y0 - B; y -= B) ctx.drawImage(sky, i * B, y - B, B, B);

    ctx.drawImage(hills, i * B, -B + 6, B, B);
  }
  // 土
  const T = 32;
  const dp = ctx.createPattern(dirt, 'repeat'); dp.setTransform(new DOMMatrix().scale(0.5));
  ctx.fillStyle = dp; ctx.fillRect(view.x0, 0, view.x1 - view.x0, view.y1);
  // 深いほど暗く
  const dg = ctx.createLinearGradient(0, 0, 0, 700);
  dg.addColorStop(0, 'rgba(60,20,40,0)'); dg.addColorStop(1, 'rgba(60,20,40,0.45)');
  ctx.fillStyle = dg; ctx.fillRect(view.x0, 0, view.x1 - view.x0, view.y1);
  // 穴(マスクで重なりを合わせて、暗い土+太いふち線)
  const mask = caveMask('#000');
  const edge = caveMask('#3b2b3f');
  setScreen();
  ctx.save(); ctx.filter = `drop-shadow(0 0 ${3 * cam.z}px #3b2b3f) drop-shadow(0 0 ${1.5 * cam.z}px #3b2b3f)`; ctx.drawImage(edge, 0, 0); ctx.restore();
  const inner = document.createElement('canvas'); inner.width = cv.width; inner.height = cv.height;
  const ig = inner.getContext('2d');
  ig.setTransform(cam.z, 0, 0, cam.z, W / 2 - cam.x * cam.z, H / 2 - cam.y * cam.z);
  const ip = ig.createPattern(dirt, 'repeat'); ip.setTransform(new DOMMatrix().scale(0.5));
  ig.fillStyle = ip; ig.fillRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
  ig.fillStyle = 'rgba(70,30,50,0.62)'; ig.fillRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
  ig.setTransform(1, 0, 0, 1, 0, 0);
  ig.globalCompositeOperation = 'destination-in'; ig.drawImage(mask, 0, 0);
  // 天井側に平たい影(フラットな段差)
  ig.globalCompositeOperation = 'source-atop';
  ig.fillStyle = 'rgba(40,15,35,0.45)';
  ig.save(); ig.translate(0, -6 * cam.z); ig.globalCompositeOperation = 'destination-over'; ig.restore();
  const sh = document.createElement('canvas'); sh.width = cv.width; sh.height = cv.height;
  const sg = sh.getContext('2d'); sg.fillStyle = 'rgba(40,15,35,0.5)'; sg.fillRect(0, 0, sh.width, sh.height);
  sg.globalCompositeOperation = 'destination-out'; sg.drawImage(mask, 0, 7 * cam.z);
  ig.drawImage(sh, 0, 0);
  ctx.drawImage(inner, 0, 0);
  setWorld();
  // 地表のブロック(草の帯)
  for (let x = Math.floor(view.x0 / T) * T; x < view.x1; x += T) if (Math.abs(x + T / 2) > 14) ctx.drawImage(gtop, x, -14, T, T);
  // アリ塚:土の丘
  ctx.save();
  ctx.beginPath(); ctx.moveTo(-70, 2); ctx.quadraticCurveTo(0, -60, 70, 2); ctx.closePath();
  ctx.fillStyle = dp; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = '#3b2b3f'; ctx.stroke();
  ctx.fillStyle = '#3b2b3f'; ctx.beginPath(); ctx.ellipse(0, -26, 9, 5, 0, 0, 7); ctx.fill();
  ctx.restore();
  // 植物・食べ物・獲物
  const deco = [bush, grass, grass, mr, mb, rock, grass, bush];
  for (let i = 0; i < 30; i++) {
    const x = (hash(i * 7 + 1) - 0.5) * 1100;
    if (Math.abs(x) < 90) continue;
    const im = deco[Math.floor(hash(i * 13) * deco.length)];
    ctx.drawImage(im, x - 16, -44, 32, 32);
  }
  const foods = [f1, f2, f3, f4];
  for (let i = 0; i < 4; i++) ctx.drawImage(foods[i], (i % 2 ? 1 : -1) * (130 + i * 60) - 12, -36, 24, 24);
  ctx.drawImage(lady, 280, -42, 30, 30); ctx.drawImage(snail, -330, -42, 30, 30); ctx.drawImage(worm, 400, -40, 30, 30);
  // 貯蔵庫:宝石を蜜や種に見立てて積む
  for (const ci of byType.store ?? []) {
    const c = chambers[ci];
    const gs = [gy, gr, gg, gy];
    for (let row = 0; row < 4; row++) for (let k = 0; k < 8 - row * 2; k++) ctx.drawImage(gs[(k + row) % 4], c.x - (8 - row * 2) * 6 + k * 12, chamberFloor(c, c.x) - 14 - row * 9, 14, 14);
  }
  const drawDan = (sheet, a, s) => {
    ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(a.surf ? 0 : antPose(a));
    if (a.dir) ctx.scale(-1, 1);
    ctx.drawImage(sheet, (1 + a.f) * 55, 0, 55, 42, -55 * s / 2, -42 * s + 2, 55 * s, 42 * s);
    ctx.restore();
  };
  for (const a of antsList) drawDan(antB, a.surf ? { ...a, y: -12 } : a, 0.5);
  const q = chambers[byType.queen[0]];
  drawDan(antQ, { x: q.x, y: chamberFloor(q, q.x), dir: false, f: 0, surf: true }, 0.75);
  return 'ドラフトB:フラット(Kenney New Platformer Pack CC0 / アリ: Dan Norder OGA-BY 3.0 / 食べ物: Kenney Food Kit CC0)';
};

// ========== 写真風(Poly Haven の空 + ambientCG の土 + Kenney Foliage + 「a ant」) ==========
themes.photo = async () => {
  const L = (n) => img(`a/photo/${n}`);
  const [sky, soil, tun, g18, g19, g20, g21, fl1, fl2, fl3, b49, b50, r56, f1, f2, f3, f4, f5, ant] = await Promise.all([
    L('sky.jpg'), L('soil.jpg'), L('tunnel.jpg'), L('grass18.png'), L('grass19.png'), L('grass20.png'), L('grass21.png'),
    L('flower1.png'), L('flower2.png'), L('flower3.png'), L('bush49.png'), L('bush50.png'), L('rock56.png'),
    L('food_strawberry.png'), L('food_cookie.png'), L('food_apple.png'), L('food_cherries.png'), L('food_bread.png'), img('a/ants/aant.png')]);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  // 空の写真(画面に固定、少しだけ横にずらす)
  setScreen();
  const gy = (0 - cam.y) * cam.z + H / 2;
  if (gy > 0) { const sw = sky.width * (gy / sky.height); ctx.drawImage(sky, -((cam.x * 0.2) % sw) - sw * 0.3, 0, Math.max(W * 1.6, sw), gy + 2); }
  setWorld();
  // 土の写真
  const sp = ctx.createPattern(soil, 'repeat'); sp.setTransform(new DOMMatrix().scale(0.45));
  ctx.fillStyle = sp; ctx.fillRect(view.x0, 0, view.x1 - view.x0, view.y1);
  const dg = ctx.createLinearGradient(0, 0, 0, 800);
  dg.addColorStop(0, 'rgba(20,10,4,0.15)'); dg.addColorStop(1, 'rgba(10,5,2,0.6)');
  ctx.fillStyle = dg; ctx.fillRect(view.x0, 0, view.x1 - view.x0, view.y1);
  // 穴
  const mask = caveMask('#000');
  setScreen();
  ctx.save(); ctx.filter = `blur(${8 * cam.z}px)`; ctx.globalAlpha = 0.85; ctx.drawImage(mask, 0, 3 * cam.z); ctx.restore();
  const inner = document.createElement('canvas'); inner.width = cv.width; inner.height = cv.height;
  const ig = inner.getContext('2d');
  ig.setTransform(cam.z, 0, 0, cam.z, W / 2 - cam.x * cam.z, H / 2 - cam.y * cam.z);
  const tp = ig.createPattern(tun, 'repeat'); tp.setTransform(new DOMMatrix().scale(0.35));
  ig.fillStyle = tp; ig.fillRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
  ig.fillStyle = 'rgba(25,12,5,0.55)'; ig.fillRect(view.x0, view.y0, view.x1 - view.x0, view.y1 - view.y0);
  ig.setTransform(1, 0, 0, 1, 0, 0);
  ig.globalCompositeOperation = 'destination-in'; ig.drawImage(mask, 0, 0);
  const out = document.createElement('canvas'); out.width = cv.width; out.height = cv.height;
  const og = out.getContext('2d'); og.fillRect(0, 0, out.width, out.height); og.globalCompositeOperation = 'destination-out'; og.drawImage(mask, 0, 0);
  ig.globalCompositeOperation = 'source-atop';
  ig.shadowColor = 'rgba(0,0,0,0.9)'; ig.shadowBlur = 14 * cam.z; ig.shadowOffsetY = 8 * cam.z; ig.drawImage(out, 0, 0);
  ig.shadowColor = 'rgba(255,220,170,0.25)'; ig.shadowBlur = 4 * cam.z; ig.shadowOffsetY = -3 * cam.z; ig.drawImage(out, 0, 0);
  ctx.drawImage(inner, 0, 0);
  setWorld();
  // アリ塚
  ctx.save();
  ctx.beginPath(); ctx.moveTo(-90, 4); ctx.bezierCurveTo(-50, -34, 50, -34, 90, 4); ctx.closePath();
  ctx.fillStyle = sp; ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 10; ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = 'rgba(255,225,180,0.18)'; ctx.fill();
  ctx.fillStyle = '#120a04'; ctx.beginPath(); ctx.ellipse(0, -24, 10, 4, 0, 0, 7); ctx.fill();
  ctx.restore();
  // 草花(Kenney Foliage)
  const gr = [g18, g19, g20, g21];
  for (let i = 0; i < 70; i++) {
    const x = (hash(i * 7 + 3) - 0.5) * 1200;
    if (Math.abs(x) < 95) continue;
    const im = gr[Math.floor(hash(i * 13 + 5) * gr.length)];
    const h = 22 + hash(i) * 26, w = h * im.width / im.height;
    ctx.save(); ctx.filter = 'saturate(0.7) brightness(0.8) contrast(1.1)'; ctx.drawImage(im, x - w / 2, 3 - h, w, h); ctx.restore();
  }
  const foods = [f1, f2, f3, f4, f5];
  for (let i = 0; i < 5; i++) ctx.drawImage(foods[i], (i % 2 ? 1 : -1) * (130 + i * 55) - 11, -16, 22, 22);
  // 貯蔵庫:食べ物を小さく積む
  for (const ci of byType.store ?? []) {
    const c = chambers[ci];
    for (let row = 0; row < 4; row++) for (let k = 0; k < 8 - row * 2; k++) ctx.drawImage(foods[(k * 3 + row) % 5], c.x - (8 - row * 2) * 6 + k * 12, chamberFloor(c, c.x) - 14 - row * 9, 14, 14);
  }
  // アリ(a ant, 8コマ)
  const drawA = (a, s) => {
    const f = (a.f * 3 + 1) % 8, sx = (f % 5) * 170, sy = Math.floor(f / 5) * 72;
    ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(a.surf ? 0 : antPose(a));
    if (a.dir) ctx.scale(-1, 1);
    ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 3; ctx.shadowOffsetY = 1;
    ctx.drawImage(ant, sx, sy, 170, 72, -170 * s / 2, -72 * s + 2, 170 * s, 72 * s);
    ctx.restore();
  };
  for (const a of antsList) drawA(a.surf ? { ...a, y: 2 } : a, 0.17);
  const q = chambers[byType.queen[0]];
  drawA({ x: q.x, y: chamberFloor(q, q.x), dir: false, f: 0, surf: true }, 0.3);
  return 'ドラフトC:写真風(空: Poly Haven CC0 / 土: ambientCG CC0 / 草花・食べ物: Kenney CC0 / アリ: 「a ant」 CC-BY 4.0)';
};

const label = await themes[THEME]();
document.getElementById('label').textContent = label;
document.body.dataset.ready = '1';
