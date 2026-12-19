// 地表の絵:空、ぼけた遠景、地面、草、アリ塚、植物、木
import { canvas, noiseTile, specksTile, pebble, hash, clamp, lerp, mix } from './paint.js';
import { rng } from './nest.js';

// ---- 空と遠景(画面座標) ----
let CLOUDS = null, BOKEH = null;
function makeClouds() {
  const out = [];
  for (let v = 0; v < 5; v++) {
    const W = 520, H = 200, c = canvas(W, H), g = c.getContext('2d');
    const R = rng(300 + v);
    const puffs = [];
    const n = 14 + Math.floor(R() * 10);
    for (let i = 0; i < n; i++) {
      const u = R();
      const x = 70 + u * (W - 140), r = (30 + R() * 45) * (1 - Math.abs(u - 0.5) * 0.9);
      puffs.push([x, H - 50 - r * 0.6 - R() * 25, r]);
    }
    // 影の側(下)→ 明るい側(上)の順で重ねる
    for (const [x, y, r] of puffs) {
      const gg = g.createRadialGradient(x, y + r * 0.35, r * 0.2, x, y + r * 0.2, r * 1.05);
      gg.addColorStop(0, 'rgba(190,200,220,0.85)'); gg.addColorStop(1, 'rgba(190,200,220,0)');
      g.fillStyle = gg; g.beginPath(); g.arc(x, y + r * 0.2, r * 1.05, 0, 7); g.fill();
    }
    for (const [x, y, r] of puffs) {
      const gg = g.createRadialGradient(x - r * 0.2, y - r * 0.35, r * 0.1, x, y, r);
      gg.addColorStop(0, 'rgba(255,255,255,0.98)'); gg.addColorStop(0.7, 'rgba(250,252,255,0.75)'); gg.addColorStop(1, 'rgba(240,244,250,0)');
      g.fillStyle = gg; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
    out.push(c);
  }
  return out;
}
// ぼけた草むら(低い解像度で描いて引き伸ばす=自然にぼける)
function makeBokeh() {
  const layers = [];
  const specs = [
    { w: 256, h: 70, seed: 5, blades: 90, cols: ['#8fb58a', '#a3c49a', '#7ea67c', '#b5cfae'], leaf: 10, tall: 0.9 },
    { w: 384, h: 110, seed: 9, blades: 70, cols: ['#4f7d3a', '#5f8f42', '#3f6a30', '#6e9a4a'], leaf: 14, tall: 1 },
  ];
  for (const sp of specs) {
    const c = canvas(sp.w, sp.h), g = c.getContext('2d');
    const R = rng(sp.seed);
    for (let i = 0; i < sp.blades; i++) {
      const x = R() * sp.w, h = sp.h * (0.25 + R() ** 1.5 * 0.75) * sp.tall, lean = (R() - 0.5) * h * 0.5, w = 1 + R() * 2.5;
      g.fillStyle = sp.cols[Math.floor(R() * sp.cols.length)];
      for (const dx of [0, -sp.w, sp.w]) {
        g.beginPath(); g.moveTo(x + dx - w, sp.h); g.quadraticCurveTo(x + dx + lean * 0.3, sp.h - h * 0.6, x + dx + lean, sp.h - h);
        g.quadraticCurveTo(x + dx + lean * 0.3 + w * 0.5, sp.h - h * 0.55, x + dx + w, sp.h); g.fill();
      }
    }
    for (let i = 0; i < sp.leaf; i++) {
      const x = R() * sp.w, y = sp.h * (0.3 + R() * 0.6), r = 4 + R() * 8;
      g.fillStyle = sp.cols[Math.floor(R() * sp.cols.length)];
      for (const dx of [0, -sp.w, sp.w]) { g.beginPath(); g.ellipse(x + dx, y, r * 1.6, r * 0.7, R() - 0.5, 0, 7); g.fill(); }
    }
    layers.push(c);
  }
  return layers;
}

export function drawSky(ctx, W, gy, day, time, camX, z) {
  CLOUDS ??= makeClouds();
  BOKEH ??= makeBokeh();
  const top = mix('#0a1430', '#3f8fd8', day), mid = mix('#1d2a55', '#8cc4ee', day), bot = mix('#3a3a5a', '#e6f2ee', day);
  const sky = ctx.createLinearGradient(0, 0, 0, gy);
  sky.addColorStop(0, top); sky.addColorStop(0.6, mid); sky.addColorStop(1, bot);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, gy);
  const dusk = Math.max(0, 1 - Math.abs(day - 0.42) * 4.5);
  if (dusk > 0) {
    const g = ctx.createLinearGradient(0, gy * 0.3, 0, gy);
    g.addColorStop(0, 'rgba(255,150,90,0)'); g.addColorStop(1, `rgba(255,140,80,${dusk * 0.5})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, gy);
  }
  if (day < 0.45) {
    for (let i = 0; i < 120; i++) {
      const tw = 0.6 + 0.4 * Math.sin(time * 2 + i * 7);
      ctx.fillStyle = `rgba(255,255,255,${(0.45 - day) * 1.9 * tw})`;
      const r = hash(i * 3) < 0.12 ? 1.7 : 1;
      ctx.fillRect(hash(i * 7 + 1) * W, hash(i * 13 + 5) * Math.max(0, gy - 40), r, r);
    }
  }
  const ang = (time / 360) * Math.PI * 2;
  const sx = W / 2 + Math.cos(ang - Math.PI / 2) * W * 0.42, sy = gy - Math.sin(ang) * gy * 0.85;
  if (sy < gy + 30) {
    const glow = ctx.createRadialGradient(sx, sy, 4, sx, sy, 220);
    glow.addColorStop(0, 'rgba(255,250,225,1)'); glow.addColorStop(0.08, 'rgba(255,244,200,0.95)');
    glow.addColorStop(0.2, 'rgba(255,230,170,0.35)'); glow.addColorStop(1, 'rgba(255,230,170,0)');
    ctx.fillStyle = glow; ctx.fillRect(sx - 220, sy - 220, 440, 440);
  }
  const mx = W / 2 - Math.cos(ang - Math.PI / 2) * W * 0.42, my = gy + Math.sin(ang) * gy * 0.85;
  if (my < gy) {
    const mg = ctx.createRadialGradient(mx, my, 2, mx, my, 70);
    mg.addColorStop(0, 'rgba(240,245,255,0.95)'); mg.addColorStop(0.2, 'rgba(220,230,255,0.85)'); mg.addColorStop(0.24, 'rgba(200,215,255,0.18)'); mg.addColorStop(1, 'rgba(200,215,255,0)');
    ctx.fillStyle = mg; ctx.fillRect(mx - 70, my - 70, 140, 140);
  }
  // 雲
  for (let i = 0; i < 7; i++) {
    const c = CLOUDS[i % CLOUDS.length];
    const h = 70 + hash(i + 7) * 90, w = h * (c.width / c.height);
    const span = W + w * 2;
    const x = (((hash(i + 40) * span + time * (3 + hash(i + 3) * 7) - camX * z * 0.04) % span) + span) % span - w;
    const y = 10 + hash(i + 90) * Math.max(10, gy * 0.5);
    ctx.globalAlpha = (0.5 + day * 0.5) * (0.7 + hash(i) * 0.3);
    ctx.drawImage(c, x, y, w, h);
  }
  ctx.globalAlpha = 1;
  // 雲・空の夜の暗さ
  if (day < 0.5) { ctx.fillStyle = `rgba(8,14,36,${(0.5 - day) * 0.9})`; ctx.fillRect(0, 0, W, gy); }
  // ぼけた遠くの草むら(2層)
  const layers = [[BOKEH[0], 0.12, 0.55, 0.75], [BOKEH[1], 0.3, 0.42, 0.95]];
  for (const [im, par, hk, a] of layers) {
    const h = clamp(gy * hk, 30, 420), w = (im.width / im.height) * h;
    const off = ((camX * z * par) % w + w) % w;
    ctx.globalAlpha = a;
    for (let x = -off - w; x < W + w; x += w) ctx.drawImage(im, x, gy - h + 2, w + 1, h);
    ctx.globalAlpha = 1;
  }
  // ぼけた光の玉
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 14; i++) {
    const x = ((hash(i * 9) * W * 1.5 - camX * z * 0.2) % (W * 1.5) + W * 1.5) % (W * 1.5) - W * 0.25;
    const y = gy - hash(i * 5 + 2) * Math.min(gy * 0.5, 200) - 10;
    const r = 6 + hash(i * 3 + 1) * 18;
    const bg = ctx.createRadialGradient(x, y, 0, x, y, r);
    bg.addColorStop(0, `rgba(255,250,210,${0.12 * day})`); bg.addColorStop(0.8, `rgba(255,250,210,${0.08 * day})`); bg.addColorStop(1, 'rgba(255,250,210,0)');
    ctx.fillStyle = bg; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  // 地面近くのもや
  const haze = ctx.createLinearGradient(0, gy - 60, 0, gy);
  haze.addColorStop(0, 'rgba(230,240,225,0)'); haze.addColorStop(1, `rgba(${day > 0.5 ? '230,240,220' : '60,70,100'},0.35)`);
  ctx.fillStyle = haze; ctx.fillRect(0, gy - 60, W, 60);
}

// ---- 地面(ワールド座標、512 幅ごとに作り置き) ----
const CHUNK = 512, CK = 2, CTOP = -70, CBOT = 26;
const chunks = new Map();
let GTEX = null;
function groundTex() {
  if (GTEX) return GTEX;
  GTEX = {
    humus: noiseTile(128, 6, 4, 77, (v) => { const k = clamp((v - 0.3) * 1.6, 0, 1); return [Math.round(lerp(38, 78, k)), Math.round(lerp(24, 52, k)), Math.round(lerp(14, 30, k)), 255]; }),
    grain: specksTile(128, 78, 700, '230,200,160', '10,5,0'),
  };
  return GTEX;
}
export function surfaceY(x) {
  return Math.sin(x * 0.021) * 1.4 + Math.sin(x * 0.057 + 1) * 0.8 + Math.sin(x * 0.13) * 0.4;
}
function leafPath(g, len, wid) {
  g.beginPath(); g.moveTo(0, 0);
  g.bezierCurveTo(len * 0.25, -wid, len * 0.75, -wid, len, 0);
  g.bezierCurveTo(len * 0.75, wid, len * 0.25, wid, 0, 0);
  g.closePath();
}
export function drawLeaf(g, x, y, len, rot, col1, col2, vein = true) {
  g.save(); g.translate(x, y); g.rotate(rot);
  leafPath(g, len, len * 0.32);
  const lg = g.createLinearGradient(0, -len * 0.3, 0, len * 0.3);
  lg.addColorStop(0, col1); lg.addColorStop(1, col2);
  g.fillStyle = lg; g.fill();
  if (vein) {
    g.strokeStyle = 'rgba(255,240,200,0.35)'; g.lineWidth = Math.max(0.4, len * 0.025);
    g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.95, 0);
    for (let i = 1; i < 5; i++) { const u = (i / 5) * len; g.moveTo(u, 0); g.lineTo(u + len * 0.12, -len * 0.14); g.moveTo(u, 0); g.lineTo(u + len * 0.12, len * 0.14); }
    g.stroke();
  }
  g.restore();
}
function buildChunk(ci) {
  const T = groundTex();
  const x0 = ci * CHUNK;
  const c = canvas(CHUNK * CK, (CBOT - CTOP) * CK), g = c.getContext('2d');
  g.setTransform(CK, 0, 0, CK, -x0 * CK, -CTOP * CK);
  const R = rng(ci * 7717 + 3);
  // 地面の帯
  g.beginPath();
  g.moveTo(x0 - 2, CBOT);
  for (let x = x0 - 2; x <= x0 + CHUNK + 2; x += 4) g.lineTo(x, surfaceY(x));
  g.lineTo(x0 + CHUNK + 2, CBOT); g.closePath();
  const hp = g.createPattern(T.humus, 'repeat'); hp.setTransform(new DOMMatrix().scale(0.7));
  g.fillStyle = hp; g.fill();
  const gp = g.createPattern(T.grain, 'repeat'); gp.setTransform(new DOMMatrix().scale(0.5));
  g.fillStyle = gp; g.fill();
  // 下へ向かって土の地色へ溶かす
  const fade = g.createLinearGradient(0, 3, 0, CBOT);
  fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(1, 'rgba(0,0,0,1)');
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = fade; g.fillRect(x0 - 2, 3, CHUNK + 4, CBOT - 3);
  g.globalCompositeOperation = 'source-over';
  // 苔
  for (let i = 0; i < 10; i++) {
    const x = x0 + R() * CHUNK, w = 10 + R() * 30;
    for (let k = 0; k < w * 1.5; k++) {
      const px = x + (R() - 0.5) * w, py = surfaceY(px) - R() * 2.5;
      g.fillStyle = `rgba(${90 + R() * 50},${130 + R() * 50},${40 + R() * 30},0.8)`;
      g.beginPath(); g.arc(px, py, 0.6 + R() * 1.2, 0, 7); g.fill();
    }
  }
  // 小枝
  for (let i = 0; i < 3; i++) {
    const x = x0 + R() * CHUNK, len = 20 + R() * 50, a = (R() - 0.5) * 0.25;
    g.save(); g.translate(x, surfaceY(x) - 1.5); g.rotate(a);
    const tg = g.createLinearGradient(0, -2, 0, 2);
    tg.addColorStop(0, '#9a7650'); tg.addColorStop(1, '#3e2814');
    g.fillStyle = tg; g.beginPath(); g.roundRect(0, -1.6, len, 3.2, 1.6); g.fill();
    if (R() < 0.6) { g.beginPath(); g.moveTo(len * 0.6, -1); g.lineTo(len * 0.75, -8); g.lineWidth = 1.4; g.strokeStyle = '#6a4a2a'; g.stroke(); }
    g.restore();
  }
  // 枯れ葉
  const dead = [['#c9a15a', '#8a5a26'], ['#b87a3a', '#6e3e16'], ['#d8b870', '#9a7036'], ['#a46a3a', '#5a3214']];
  for (let i = 0; i < 7; i++) {
    const x = x0 + R() * CHUNK, [a, b] = dead[Math.floor(R() * dead.length)];
    drawLeaf(g, x, surfaceY(x) - 1, 10 + R() * 16, -0.15 + (R() - 0.5) * 0.4 + (R() < 0.5 ? Math.PI : 0), a, b);
  }
  // 小石
  for (let i = 0; i < 9; i++) {
    const x = x0 + R() * CHUNK, r = 1.5 + R() ** 2 * 6;
    pebble(g, x, surfaceY(x) - r * 0.45, r, ci * 100 + i, [150 + R() * 30, 135 + R() * 20, 115]);
  }
  // 短い草(止まっている奥のもの)
  for (let i = 0; i < 70; i++) {
    const x = x0 + R() * CHUNK, h = 4 + R() ** 2 * 14, lean = (R() - 0.5) * h * 0.6;
    const col = mix('#4a7a2a', '#9cc860', R());
    g.fillStyle = col;
    g.beginPath(); g.moveTo(x - 0.9, surfaceY(x) + 1); g.quadraticCurveTo(x + lean * 0.3, surfaceY(x) - h * 0.6, x + lean, surfaceY(x) - h);
    g.quadraticCurveTo(x + lean * 0.3 + 0.5, surfaceY(x) - h * 0.55, x + 0.9, surfaceY(x) + 1); g.fill();
  }
  return c;
}
export function drawGround(ctx, view) {
  const i0 = Math.floor((view.x0 - 10) / CHUNK), i1 = Math.floor((view.x1 + 10) / CHUNK);
  if (i1 - i0 > 40) { // 遠すぎるときは単色の帯
    ctx.fillStyle = '#3e2a16'; ctx.fillRect(view.x0, -2, view.x1 - view.x0, 26);
    return;
  }
  for (let i = i0; i <= i1; i++) {
    let c = chunks.get(i);
    if (!c) { c = buildChunk(i); chunks.set(i, c); if (chunks.size > 80) chunks.delete(chunks.keys().next().value); }
    ctx.drawImage(c, i * CHUNK, CTOP, CHUNK + 0.5, CBOT - CTOP);
  }
}

// 揺れる長い草(手前)
const bladeCache = new Map();
function bladesFor(ci) {
  if (bladeCache.has(ci)) return bladeCache.get(ci);
  const R = rng(ci * 3301 + 9);
  const out = [];
  for (let i = 0; i < 34; i++) {
    const x = ci * CHUNK + R() * CHUNK;
    out.push({ x, h: 14 + R() ** 1.6 * 46, w: 1.2 + R() * 1.8, lean: (R() - 0.5) * 0.6, col: mix('#3f7224', '#a6d062', R() * 0.9), ph: R() * 6.28 });
  }
  bladeCache.set(ci, out);
  return out;
}
export function drawBlades(ctx, view, time, avoidR, z) {
  if (z < 0.3) return;
  const i0 = Math.floor(view.x0 / CHUNK), i1 = Math.floor(view.x1 / CHUNK);
  for (let i = i0; i <= i1; i++) {
    for (const b of bladesFor(i)) {
      if (Math.abs(b.x) < avoidR || b.x < view.x0 - 40 || b.x > view.x1 + 40) continue;
      const sw = Math.sin(time * 1.7 + b.ph + b.x * 0.01) * 0.12 + b.lean;
      const base = surfaceY(b.x) + 1;
      const tx = b.x + Math.sin(sw) * b.h, ty = base - Math.cos(sw) * b.h;
      ctx.fillStyle = b.col;
      ctx.beginPath();
      ctx.moveTo(b.x - b.w, base);
      ctx.quadraticCurveTo(b.x + (tx - b.x) * 0.2 - b.w * 0.5, base - b.h * 0.55, tx, ty);
      ctx.quadraticCurveTo(b.x + (tx - b.x) * 0.2 + b.w * 0.5, base - b.h * 0.5, b.x + b.w, base);
      ctx.fill();
    }
  }
}

// ---- アリ塚 ----
let moundCache = null;
export function moundProfile(R, x) {
  const d = Math.abs(x) / R;
  return d >= 1 ? 0 : R * 0.32 * (1 - d * d) ** 1.2;
}
export function drawMound(ctx, R) {
  const key = Math.round(R / 4) * 4;
  if (!moundCache || moundCache.key !== key) moundCache = buildMound(key);
  const m = moundCache;
  ctx.drawImage(m.cv, -m.R - 30, -m.R * 0.32 - 30, m.R * 2 + 60, m.R * 0.32 + 30 + 12);
}
function buildMound(R) {
  const k = clamp(1400 / (R * 2 + 60), 0.6, 2.2);
  const W = R * 2 + 60, H = R * 0.32 + 42;
  const c = canvas(W * k, H * k), g = c.getContext('2d');
  g.setTransform(k, 0, 0, k, (R + 30) * k, (R * 0.32 + 30) * k);
  const prof = (x) => moundProfile(R, x);
  const path = new Path2D();
  path.moveTo(-R - 20, 9);
  for (let x = -R - 20; x <= R + 20; x += 2) path.lineTo(x, -prof(x) + Math.sin(x * 0.7) * 0.6 + (Math.abs(x) > R ? 0 : 0));
  path.lineTo(R + 20, 9); path.closePath();
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.4)'; g.shadowBlur = 10 * k;
  const bg = g.createLinearGradient(-R * 0.6, -R * 0.32, R * 0.5, 6);
  bg.addColorStop(0, '#b48a5c'); bg.addColorStop(0.5, '#8a623c'); bg.addColorStop(1, '#4a301a');
  g.fillStyle = bg; g.fill(path);
  g.restore();
  g.save(); g.clip(path);
  const gp = g.createPattern(groundTex().grain, 'repeat'); gp.setTransform(new DOMMatrix().scale(0.35));
  g.fillStyle = gp; g.fillRect(-R - 30, -R, R * 2 + 60, R + 20);
  g.restore();
  // 運び出された土の粒(一粒ずつ)
  const Rn = rng(R);
  const n = Math.min(2600, Math.floor(R * R * 0.09));
  for (let i = 0; i < n; i++) {
    const x = (Rn() * 2 - 1) * R;
    const top = -prof(x);
    if (top > -1) continue;
    const y = top + Rn() ** 0.7 * (-top) * 0.95 + 1;
    const r = 0.7 + Rn() ** 2 * 2.2;
    const light = 0.5 + (-x / R) * 0.25 + (1 - (y - top) / Math.max(1, -top)) * 0.25;
    const base = [lerp(70, 200, light), lerp(45, 150, light), lerp(25, 100, light)];
    g.fillStyle = `rgb(${base.map(Math.round).join(',')})`;
    g.beginPath(); g.ellipse(x, y, r, r * 0.8, Rn() * 3, 0, 7); g.fill();
    if (r > 1.5) { g.fillStyle = 'rgba(255,240,210,0.35)'; g.fillRect(x - r * 0.4, y - r * 0.5, r * 0.5, r * 0.3); }
  }
  // 山のすそは地面に溶かす
  g.save();
  const bf = g.createLinearGradient(0, -1, 0, 9);
  bf.addColorStop(0, 'rgba(0,0,0,0)'); bf.addColorStop(1, 'rgba(0,0,0,1)');
  g.globalCompositeOperation = 'destination-out';
  g.fillStyle = bf; g.fillRect(-R - 30, -1, R * 2 + 60, 12);
  g.restore();
  // 入口の穴と、山の中を地面まで続く縦穴(断面)
  const hy = -prof(0) + 3;
  const sg = g.createLinearGradient(-12, 0, 12, 0);
  sg.addColorStop(0, 'rgba(20,10,4,0)'); sg.addColorStop(0.2, '#1c0f06'); sg.addColorStop(0.5, '#2e1a0c'); sg.addColorStop(0.8, '#1c0f06'); sg.addColorStop(1, 'rgba(20,10,4,0)');
  g.fillStyle = sg;
  g.beginPath(); g.moveTo(-9, hy); g.bezierCurveTo(-11, hy * 0.5, -13, hy * 0.2, -14, 3); g.lineTo(14, 3); g.bezierCurveTo(13, hy * 0.2, 11, hy * 0.5, 9, hy); g.closePath(); g.fill();
  const hg = g.createRadialGradient(0, hy, 1, 0, hy, 14);
  hg.addColorStop(0, '#000'); hg.addColorStop(0.6, '#140a04'); hg.addColorStop(1, 'rgba(20,10,4,0)');
  g.fillStyle = hg; g.beginPath(); g.ellipse(0, hy, 15, 7, 0, 0, 7); g.fill();
  g.strokeStyle = 'rgba(220,180,130,0.5)'; g.lineWidth = 1.2;
  g.beginPath(); g.ellipse(0, hy + 0.5, 11, 5, 0, 0.2, Math.PI - 0.2); g.stroke();
  return { cv: c, R, key: R };
}

// ---- 植物(揺らすので絵だけ作り置き) ----
const plantCache = new Map();
function cached(key, w, h, ox, oy, draw) {
  if (plantCache.has(key)) return plantCache.get(key);
  const k = 2;
  const c = canvas(w * k, h * k), g = c.getContext('2d');
  g.setTransform(k, 0, 0, k, ox * k, oy * k);
  draw(g);
  const o = { c, w, h, ox, oy };
  plantCache.set(key, o);
  return o;
}
export function drawCached(ctx, o, x, y, rot = 0, flip = false, scale = 1) {
  ctx.save(); ctx.translate(x, y); if (rot) ctx.rotate(rot); if (flip) ctx.scale(-1, 1); if (scale !== 1) ctx.scale(scale, scale);
  ctx.drawImage(o.c, -o.ox, -o.oy, o.w, o.h);
  ctx.restore();
}
// アブラムシのいる草
export function aphidPlant(v) {
  return cached('aphid' + v, 160, 230, 80, 220, (g) => {
    const R = rng(v * 31 + 1);
    const H = 160 + R() * 50;
    const bend = (R() - 0.5) * 40;
    const stem = (t) => [bend * t * t, -H * t];
    // 茎
    g.lineCap = 'round';
    for (const [w, col] of [[6, '#3c6a1e'], [3.5, '#6aa63a'], [1.2, 'rgba(220,255,180,0.5)']]) {
      g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(0, 0);
      g.quadraticCurveTo(bend * 0.25, -H * 0.5, ...stem(1)); g.stroke();
    }
    // 葉
    for (let i = 0; i < 6; i++) {
      const t = 0.18 + i * 0.13, [x, y] = stem(t), side = i % 2 ? 1 : -1;
      drawLeaf(g, x, y, 40 + R() * 25 - i * 3, side > 0 ? -0.5 - R() * 0.3 : Math.PI + 0.5 + R() * 0.3, '#8cc84a', '#3e7a1e');
    }
    // 先の小さな花の房
    const [tx, ty] = stem(1);
    for (let i = 0; i < 9; i++) {
      const a = -Math.PI / 2 + (R() - 0.5) * 2.2, d = 3 + R() * 7;
      const fx = tx + Math.cos(a) * d, fy = ty - 2 + Math.sin(a) * d;
      g.strokeStyle = '#5a8a2a'; g.lineWidth = 0.8;
      g.beginPath(); g.moveTo(tx, ty); g.lineTo(fx, fy); g.stroke();
      for (let k = 0; k < 5; k++) {
        const pa = k / 5 * Math.PI * 2 + i;
        g.fillStyle = k % 2 ? '#f4c6dc' : '#e7a2c4';
        g.beginPath(); g.ellipse(fx + Math.cos(pa) * 1.6, fy + Math.sin(pa) * 1.6, 1.5, 1, pa, 0, 7); g.fill();
      }
      g.fillStyle = '#ffe680'; g.beginPath(); g.arc(fx, fy, 0.8, 0, 7); g.fill();
    }
    // アブラムシの群れ
    for (let i = 0; i < 26; i++) {
      const t = 0.45 + R() * 0.5, [x, y] = stem(t);
      const ax = x + (R() - 0.5) * 5, ay = y;
      const ag = g.createRadialGradient(ax - 1, ay - 1, 0.2, ax, ay, 3.2);
      ag.addColorStop(0, '#e8ffb0'); ag.addColorStop(1, '#6aa020');
      g.fillStyle = ag; g.beginPath(); g.ellipse(ax, ay, 2.2 + R(), 3, R() - 0.5, 0, 7); g.fill();
    }
  });
}
// 種をつけた草
export function seedGrass(v) {
  return cached('seed' + v, 120, 200, 60, 195, (g) => {
    const R = rng(v * 17 + 5);
    const H = 140 + R() * 50, bend = (R() - 0.5) * 50;
    g.lineCap = 'round';
    g.strokeStyle = '#7a9a3a'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(bend * 0.2, -H * 0.5, bend, -H); g.stroke();
    g.strokeStyle = '#b8d070'; g.lineWidth = 1; g.stroke();
    // 細い葉
    for (let i = 0; i < 3; i++) {
      const s = i % 2 ? 1 : -1, h = H * (0.4 + R() * 0.3);
      g.fillStyle = '#6a9a34';
      g.beginPath(); g.moveTo(-1.5, 0); g.quadraticCurveTo(s * 10, -h * 0.5, s * (20 + R() * 20), -h); g.quadraticCurveTo(s * 8, -h * 0.45, 1.5, 0); g.fill();
    }
    // 穂
    for (let i = 0; i < 16; i++) {
      const t = 0.72 + (i / 16) * 0.28;
      const x = bend * t * t, y = -H * t;
      const s = i % 2 ? 1 : -1;
      const sg = g.createLinearGradient(x, y - 5, x + s * 6, y + 4);
      sg.addColorStop(0, '#f2dc98'); sg.addColorStop(1, '#a8823c');
      g.fillStyle = sg;
      g.beginPath(); g.ellipse(x + s * 4, y, 3, 6, s * 0.5, 0, 7); g.fill();
    }
  });
}
// 落ち葉(大きい)
export function fallenLeaf(v) {
  const cols = [['#e0a84a', '#9a5a1c'], ['#c8642a', '#6e2a10'], ['#e8c860', '#a47a24'], ['#a8502a', '#4e1e0c']];
  return cached('leaf' + v, 110, 40, 55, 30, (g) => {
    const [a, b] = cols[v % cols.length];
    g.save(); g.scale(1, 0.55);
    drawLeaf(g, -48, 0, 96, -0.05, a, b);
    g.restore();
    g.fillStyle = 'rgba(80,40,10,0.25)';
    const R = rng(v + 3);
    for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(-30 + R() * 60, (R() - 0.5) * 8, 1.5 + R() * 3, 0, 7); g.fill(); }
  });
}
// 大きな木の幹(根元だけ見える接写)
let trunkCache = null;
export function drawTrunk(ctx, x, top, flip) {
  if (!trunkCache) {
    const W = 300, H = 1400, k = 0.8;
    const c = canvas(W * k, H * k), g = c.getContext('2d');
    g.setTransform(k, 0, 0, k, (W / 2) * k, H * k);
    const shape = new Path2D();
    shape.moveTo(-150, 0); shape.quadraticCurveTo(-80, -20, -70, -160); shape.lineTo(-62, -H); shape.lineTo(62, -H); shape.lineTo(70, -160); shape.quadraticCurveTo(80, -20, 150, 0); shape.closePath();
    const bg = g.createLinearGradient(-90, 0, 90, 0);
    bg.addColorStop(0, '#2a1a10'); bg.addColorStop(0.3, '#6a4a30'); bg.addColorStop(0.55, '#8a6a48'); bg.addColorStop(1, '#2a1a10');
    g.fillStyle = bg; g.fill(shape);
    g.save(); g.clip(shape);
    const R = rng(77);
    for (let i = 0; i < 90; i++) {
      const x0 = -90 + R() * 180, len = 80 + R() * 300, y0 = -R() * H;
      g.strokeStyle = R() < 0.5 ? 'rgba(20,10,5,0.45)' : 'rgba(200,170,130,0.18)';
      g.lineWidth = 1 + R() * 4;
      g.beginPath(); g.moveTo(x0, y0);
      for (let s = 0; s < len; s += 20) g.lineTo(x0 + Math.sin((y0 - s) * 0.03 + i) * 3, y0 - s);
      g.stroke();
    }
    // 苔
    for (let i = 0; i < 300; i++) {
      const x = -100 + R() * 200, y = -R() * 260;
      g.fillStyle = `rgba(${80 + R() * 40},${120 + R() * 40},${40},${0.5})`;
      g.beginPath(); g.arc(x, y, 1 + R() * 2.5, 0, 7); g.fill();
    }
    // 樹液
    for (let i = 0; i < 3; i++) {
      const x = -30 + R() * 60, y = -120 - R() * 300;
      const sg = g.createRadialGradient(x - 2, y - 4, 1, x, y, 12);
      sg.addColorStop(0, 'rgba(255,230,140,0.95)'); sg.addColorStop(0.6, 'rgba(220,140,30,0.9)'); sg.addColorStop(1, 'rgba(140,70,10,0.9)');
      g.fillStyle = sg; g.beginPath(); g.ellipse(x, y, 7, 14, 0, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.ellipse(x - 2.5, y - 5, 1.5, 3, 0, 0, 7); g.fill();
    }
    g.restore();
    trunkCache = { c, W, H };
  }
  const t = trunkCache;
  ctx.save(); ctx.translate(x, 2); if (flip) ctx.scale(-1, 1);
  const h = Math.max(t.H, -top + 50);
  ctx.drawImage(t.c, -t.W / 2, -h, t.W, h);
  ctx.restore();
}
