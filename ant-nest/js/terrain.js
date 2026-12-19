// 地中の絵:土の地色(毎フレーム、パターンで)と、掘った穴(部屋が増えたときだけ描き直す)
import { chamberOutline, tunnelOutline, FLOOR_K, TUN_W } from './nest.js';
import { canvas, noiseTile, specksTile, pebble, hash, clamp } from './paint.js';
import { rng } from './nest.js';

let TEX = null;
export function soilTextures() {
  if (TEX) return TEX;
  // 大きなムラ(明暗)
  const mottle = noiseTile(256, 6, 5, 11, (v) => {
    const k = clamp((v - 0.5) * 2.6, -1, 1);
    return k > 0 ? [255, 236, 200, k * 70] : [10, 4, 0, -k * 110];
  });
  // 細かい粒
  const grain = specksTile(256, 23, 2600, '255,230,190', '20,10,4');
  const grain2 = specksTile(256, 29, 900, '200,170,130', '0,0,0');
  // 部屋の奥の壁(暗い、湿った土)
  const wall = noiseTile(256, 6, 5, 31, (v) => {
    const k = clamp((v - 0.5) * 2, -1, 1);
    return [lerpI(34, 62, (k + 1) / 2), lerpI(20, 38, (k + 1) / 2), lerpI(11, 22, (k + 1) / 2), 255];
  });
  // 床の、ほぐれた土
  const loose = noiseTile(128, 8, 3, 41, (v) => {
    const k = clamp((v - 0.45) * 3, 0, 1);
    return [lerpI(92, 150, k), lerpI(62, 108, k), lerpI(36, 70, k), 255];
  });
  TEX = { mottle, grain, grain2, wall, loose };
  return TEX;
}
const lerpI = (a, b, t) => Math.round(a + (b - a) * t);

export const SOIL_STOPS = [
  [0, '#3b2414'], [0.04, '#4a2e19'], [0.25, '#5b3a22'], [0.5, '#5e3a26'], [0.75, '#4e3426'], [1, '#2f2420'],
];

// 毎フレーム:土の地色(見えている範囲だけ)
export function drawSoilBase(ctx, view, maxY, photo) {
  const T = soilTextures();
  const x0 = view.x0 - 20, w = view.x1 - view.x0 + 40;
  const y0 = Math.max(0, view.y0 - 20), h = Math.max(0, view.y1 + 20 - y0);
  if (h <= 0) return;
  const g = ctx.createLinearGradient(0, 0, 0, maxY);
  for (const [t, c] of SOIL_STOPS) g.addColorStop(t, c);
  ctx.fillStyle = g;
  ctx.fillRect(x0, y0, w, h);
  const pat = (img, sc) => { const p = ctx.createPattern(img, 'repeat'); p.setTransform(new DOMMatrix().scale(sc)); return p; };
  // 大小2つの縮尺で重ね、くり返しを目立たなくする
  ctx.globalAlpha = 0.7;
  ctx.fillStyle = pat(T.mottle, 3.3); ctx.fillRect(x0, y0, w, h);
  const p2 = ctx.createPattern(T.mottle, 'repeat'); p2.setTransform(new DOMMatrix().translate(137, 53).rotate(90).scale(1.45));
  ctx.globalAlpha = 0.55;
  ctx.fillStyle = p2; ctx.fillRect(x0, y0, w, h);
  ctx.globalAlpha = 1;
  if (photo) {
    ctx.globalCompositeOperation = 'soft-light';
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = pat(photo, 0.45); ctx.fillRect(x0, y0, w, h);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.fillStyle = pat(T.grain, 0.5); ctx.fillRect(x0, y0, w, h);
  ctx.fillStyle = pat(T.grain2, 1.1); ctx.fillRect(x0, y0, w, h);
  // 地層(ゆるい波の帯)
  const bands = [[0.22, 'rgba(120,70,40,0.16)', 70], [0.47, 'rgba(150,120,90,0.12)', 50], [0.7, 'rgba(90,60,50,0.18)', 90]];
  for (const [t, col, th] of bands) {
    const yy = maxY * t;
    if (yy + th + 40 < y0 || yy - 40 > y0 + h) continue;
    ctx.fillStyle = col;
    ctx.beginPath();
    const step = 30, xs = Math.floor(x0 / step) * step;
    for (let x = xs; x <= x0 + w + step; x += step) ctx.lineTo(x, yy + Math.sin(x * 0.004 + t * 9) * 22 + Math.sin(x * 0.013) * 7);
    for (let x = x0 + w + step; x >= xs; x -= step) ctx.lineTo(x, yy + th + Math.sin(x * 0.005 + t * 5) * 18);
    ctx.fill();
  }
  // 小石(格子ごとに決まった場所)
  const G = 70;
  const gx0 = Math.floor(x0 / G), gx1 = Math.ceil((x0 + w) / G);
  const gy0 = Math.max(0, Math.floor(y0 / G)), gy1 = Math.ceil((y0 + h) / G);
  if ((gx1 - gx0) * (gy1 - gy0) < 3000) {
    for (let gx = gx0; gx <= gx1; gx++) {
      for (let gy = gy0; gy <= gy1; gy++) {
        const hh = hash(gx * 7919 + gy * 104729);
        if (hh > 0.42) continue;
        const x = gx * G + hash(gx * 31 + gy * 17) * G, y = gy * G + hash(gx * 13 + gy * 37) * G + 14;
        const r = 1.6 + hash(gx + gy * 3) ** 2.2 * 13;
        const tone = hh < 0.12 ? [150, 140, 128] : hh < 0.25 ? [120, 96, 74] : [138, 112, 90];
        pebble(ctx, x, y, r, gx * 131 + gy, tone);
      }
    }
  }
}

// 掘った穴の層(部屋が変わったときだけ)
export function buildCavityLayer(chambers, tunnels, bounds, extra) {
  const T = soilTextures();
  const pad = 80;
  const x0 = bounds.minX - pad, y0 = -40;
  const W = bounds.maxX - bounds.minX + pad * 2, H = bounds.maxY + pad - y0;
  const k = Math.min(1.8, 3800 / W, 3800 / H);
  const cv = canvas(W * k, H * k);
  const g = cv.getContext('2d');
  g.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);

  // 穴の形(部屋 + トンネル)。重なりで穴が抜けないよう、1つずつ塗って合わせる
  const polys = [];
  const outlines = chambers.map((c, i) => chamberOutline(c, i));
  outlines.forEach((o) => polys.push(o));
  const caps = [];
  tunnels.forEach((t, i) => {
    polys.push(tunnelOutline(t, i, TUN_W));
    for (const p of [t[0], t[t.length - 1]]) caps.push(p);
  });
  for (const [a, b] of extra) {
    const t = [];
    const ph = a[0] * 0.013 + b[1] * 0.007;
    for (let i = 0; i <= 28; i++) {
      const u = i / 28, env = Math.sin(u * Math.PI);
      t.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u + env * (Math.sin(u * 7 + ph) * 22 + Math.sin(u * 17 + ph * 2) * 6)]);
    }
    polys.push(tunnelOutline(t, 999 + t.length, TUN_W - 1));
  }
  const layer = () => { const c = canvas(cv.width, cv.height); const x = c.getContext('2d'); x.setTransform(k, 0, 0, k, -x0 * k, -y0 * k); return [c, x]; };
  const paintShape = (x, col) => {
    x.fillStyle = col;
    for (const pts of polys) {
      x.beginPath(); x.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) x.lineTo(pts[i][0], pts[i][1]);
      x.closePath(); x.fill();
    }
    for (const p of caps) { x.beginPath(); x.arc(p[0], p[1], TUN_W + 1, 0, Math.PI * 2); x.fill(); }
  };
  const [mask, mx] = layer();
  paintShape(mx, '#2a170b');
  const draw = (img) => { g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(img, 0, 0); g.restore(); };
  const drawShadow = (img, col, blur, oy = 0) => {
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    g.shadowColor = col; g.shadowBlur = blur * k; g.shadowOffsetY = oy * k;
    g.drawImage(img, 0, 0); g.restore();
  };

  // 1. 穴のまわり:奥行きの影、掘ったときに締まった土(少し明るい輪)、ふちの線
  drawShadow(mask, 'rgba(0,0,0,0.8)', 26, 5);
  drawShadow(mask, 'rgba(170,125,82,0.75)', 7);
  drawShadow(mask, 'rgba(20,10,4,0.95)', 2.2);

  // 2. 穴の中:奥の壁
  const [inner, ix] = layer();
  const wp = ix.createPattern(T.wall, 'repeat'); wp.setTransform(new DOMMatrix().scale(0.9));
  ix.fillStyle = wp; ix.fillRect(x0, y0, W, H);
  const gp = ix.createPattern(T.grain, 'repeat'); gp.setTransform(new DOMMatrix().scale(0.5));
  ix.fillStyle = gp; ix.fillRect(x0, y0, W, H);
  // 部屋ごとの明かり(真ん中ほど明るい)
  chambers.forEach((c) => {
    const lg = ix.createRadialGradient(c.x, c.y + c.ry * 0.2, 2, c.x, c.y, c.rx * 1.1);
    const warm = c.t === 'queen' ? 'rgba(255,170,90,0.30)' : c.t === 'palace' ? 'rgba(255,200,100,0.38)'
      : c.t === 'fungus' ? 'rgba(220,230,200,0.12)' : 'rgba(255,200,140,0.16)';
    lg.addColorStop(0, warm); lg.addColorStop(1, 'rgba(255,200,140,0)');
    ix.fillStyle = lg;
    ix.fillRect(c.x - c.rx * 1.2, c.y - c.ry * 1.6, c.rx * 2.4, c.ry * 3.2);
  });
  // 3. 床のほぐれた土(部屋の下側とトンネルの下側)
  const lp = ix.createPattern(T.loose, 'repeat'); lp.setTransform(new DOMMatrix().scale(0.6));
  ix.fillStyle = lp;
  chambers.forEach((c, i) => {
    const fl = c.y + c.ry * (FLOOR_K - 0.05);
    ix.save();
    const ol = outlines[i];
    ix.beginPath(); ix.moveTo(ol[0][0], ol[0][1]);
    for (const q of ol) ix.lineTo(q[0], q[1]);
    ix.closePath(); ix.clip();
    ix.beginPath();
    ix.moveTo(c.x - c.rx * 1.2, fl + Math.sin(i) * 1.5);
    for (let s = -1; s <= 1.0001; s += 0.1) ix.lineTo(c.x + s * c.rx * 1.2, fl - Math.cos(s * 1.4) * 2.5 + hash(i * 40 + Math.round(s * 10)) * 1.6);
    ix.lineTo(c.x + c.rx * 1.2, c.y + c.ry * 1.5);
    ix.lineTo(c.x - c.rx * 1.2, c.y + c.ry * 1.5);
    ix.closePath();
    ix.fill();
    ix.restore();
  });
  ix.lineCap = 'round'; ix.lineJoin = 'round';
  ix.strokeStyle = lp; ix.lineWidth = 9;
  // 部屋の中を斜めに横切らないよう、部屋の外だけに描く
  ix.save();
  const outer = new Path2D();
  outer.rect(x0 - 50, y0 - 50, W + 100, H + 100);
  for (const ol of outlines) { outer.moveTo(ol[0][0], ol[0][1]); for (const q of ol) outer.lineTo(q[0], q[1]); outer.closePath(); }
  ix.clip(outer, 'evenodd');
  ix.beginPath();
  for (const t of tunnels) {
    for (let k2 = 0; k2 < t.length; k2++) {
      const a = t[Math.max(0, k2 - 1)], b = t[Math.min(t.length - 1, k2 + 1)];
      const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1;
      let nx = -dy / d, ny = dx / d;
      if (ny < 0) { nx = -nx; ny = -ny; }
      // 垂直に近いトンネルは床がない(壁ぞいの土だけ)
      const o = TUN_W * 0.8 * Math.min(1, Math.abs(dx / d) * 1.6 + 0.25);
      const px = t[k2][0] + nx * o, py = t[k2][1] + ny * o;
      k2 ? ix.lineTo(px, py) : ix.moveTo(px, py);
    }
  }
  ix.stroke();
  ix.restore();
  // 穴の形で切り抜く
  ix.save(); ix.setTransform(1, 0, 0, 1, 0, 0);
  ix.globalCompositeOperation = 'destination-in'; ix.drawImage(mask, 0, 0);
  ix.restore();
  // 4. 内側の影:天井から落ちる影と、ふちの暗がり、床側のふちの光
  const [outside, ox] = layer();
  ox.fillStyle = '#000'; ox.fillRect(x0 - 50, y0 - 50, W + 100, H + 100);
  ox.save(); ox.setTransform(1, 0, 0, 1, 0, 0); ox.globalCompositeOperation = 'destination-out'; ox.drawImage(mask, 0, 0); ox.restore();
  ix.save(); ix.setTransform(1, 0, 0, 1, 0, 0);
  ix.globalCompositeOperation = 'source-atop';
  for (const [col, blur, oy] of [['rgba(0,0,0,0.85)', 16, 9], ['rgba(0,0,0,0.6)', 6, 0], ['rgba(255,215,160,0.25)', 4, -3]]) {
    ix.shadowColor = col; ix.shadowBlur = blur * k; ix.shadowOffsetY = oy * k;
    ix.drawImage(outside, 0, 0);
  }
  ix.restore();
  draw(inner);

  // 5. 穴のすぐ外のこぼれた粒
  const R = rng(chambers.length * 13 + 5);
  g.fillStyle = 'rgba(160,120,80,0.5)';
  for (const c of chambers) {
    for (let i = 0; i < 14; i++) {
      const a = R() * 6.28;
      const x = c.x + Math.cos(a) * (c.rx + 4 + R() * 8), y = c.y + Math.sin(a) * (c.ry + 3 + R() * 6);
      g.fillRect(x, y, 1 + R() * 1.5, 1 + R() * 1.5);
    }
  }
  return { cv, x0, y0, k, W, H, outlines };
}
