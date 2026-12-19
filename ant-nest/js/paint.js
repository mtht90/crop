// 絵の具箱:ノイズ・質感・小物の絵をプログラムで作る(一度だけ作ってキャッシュ)
import { rng } from './nest.js';

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export function hash(n) {
  n = (n ^ 61) ^ (n >>> 16); n = (n + (n << 3)) | 0; n ^= n >>> 4; n = Math.imul(n, 0x27d4eb2d); n ^= n >>> 15;
  return (n >>> 0) / 4294967296;
}
export function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
  return c;
}
export function hex(c) {
  return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
}
export function mix(c1, c2, t) {
  const a = typeof c1 === 'string' ? hex(c1) : c1, b = typeof c2 === 'string' ? hex(c2) : c2;
  return `rgb(${a.map((v, i) => Math.round(lerp(v, b[i], t))).join(',')})`;
}

// つなぎ目のない値ノイズ(fBm)。0..1 の Float32Array
export function tileNoise(size, cells, octaves, seed, gain = 0.5) {
  const out = new Float32Array(size * size);
  let amp = 1, total = 0;
  const R = rng(seed);
  for (let o = 0; o < octaves; o++) {
    const n = cells << o;
    const g = new Float32Array(n * n);
    for (let i = 0; i < g.length; i++) g[i] = R();
    const step = size / n;
    for (let y = 0; y < size; y++) {
      const fy = y / step, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
      const r0 = (y0 % n) * n, r1 = ((y0 + 1) % n) * n;
      for (let x = 0; x < size; x++) {
        const fx = x / step, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
        const c0 = x0 % n, c1 = (x0 + 1) % n;
        const a = g[r0 + c0] + (g[r0 + c1] - g[r0 + c0]) * sx;
        const b = g[r1 + c0] + (g[r1 + c1] - g[r1 + c0]) * sx;
        out[y * size + x] += (a + (b - a) * sy) * amp;
      }
    }
    total += amp; amp *= gain;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

// ノイズを色にしたタイル
export function noiseTile(size, cells, octaves, seed, colorFn) {
  const n = tileNoise(size, cells, octaves, seed);
  const c = canvas(size, size), g = c.getContext('2d');
  const img = g.createImageData(size, size);
  for (let i = 0; i < n.length; i++) {
    const [r, gg, b, a] = colorFn(n[i], i % size, Math.floor(i / size));
    img.data[i * 4] = r; img.data[i * 4 + 1] = gg; img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = a;
  }
  g.putImageData(img, 0, 0);
  return c;
}

// 土の粒々(明暗の点)。重ねると写真のようなざらつきになる
export function specksTile(size, seed, count, light, dark) {
  const c = canvas(size, size), g = c.getContext('2d');
  const R = rng(seed);
  for (let i = 0; i < count; i++) {
    const x = R() * size, y = R() * size, r = 0.4 + R() ** 3 * 2.2;
    const L = R() < 0.5;
    g.fillStyle = L ? `rgba(${light},${0.08 + R() * 0.25})` : `rgba(${dark},${0.1 + R() * 0.3})`;
    g.beginPath();
    g.ellipse(x, y, r, r * (0.6 + R() * 0.4), R() * 3, 0, 7);
    g.fill();
    // つなぎ目
    if (x < 3 || y < 3) { g.beginPath(); g.ellipse(x + (x < 3 ? size : 0), y + (y < 3 ? size : 0), r, r, 0, 0, 7); g.fill(); }
  }
  return c;
}

// ---- 小石 ----
export function pebble(ctx, x, y, r, seed, tone = [128, 112, 96]) {
  const R = rng(seed);
  const n = 9, pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, rr = r * (0.8 + R() * 0.3);
    pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr * (0.62 + R() * 0.15)]);
  }
  const path = new Path2D();
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % n];
    const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
    if (i === 0) path.moveTo(mx, my); else path.quadraticCurveTo(p[0], p[1], mx, my);
  });
  path.quadraticCurveTo(pts[0][0], pts[0][1], (pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2);
  ctx.save();
  ctx.fillStyle = 'rgba(10,5,2,0.45)';
  ctx.translate(r * 0.15, r * 0.25);
  ctx.fill(path);
  ctx.restore();
  const v = (d) => tone.map((t) => clamp(t + d, 0, 255)).join(',');
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r * 1.15);
  g.addColorStop(0, `rgb(${v(70)})`); g.addColorStop(0.45, `rgb(${v(10)})`); g.addColorStop(1, `rgb(${v(-55)})`);
  ctx.fillStyle = g;
  ctx.fill(path);
  // 斑点
  for (let i = 0; i < 4 + r / 2; i++) {
    ctx.fillStyle = `rgba(${R() < 0.5 ? '255,255,255' : '0,0,0'},${0.08 + R() * 0.12})`;
    const a = R() * 6.28, d = R() * r * 0.7;
    ctx.fillRect(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.6, 0.8 + R(), 0.8 + R());
  }
}

// ---- 餌の絵(128px でキャッシュ) ----
const foodCache = new Map();
export function foodSprite(kind) {
  if (foodCache.has(kind)) return foodCache.get(kind);
  const S = 160, c = canvas(S, S), g = c.getContext('2d');
  g.translate(S / 2, S * 0.78);
  const R = rng(kind.length * 977 + kind.charCodeAt(0));
  const shadow = (w) => {
    const sg = g.createRadialGradient(0, 4, 2, 0, 4, w);
    sg.addColorStop(0, 'rgba(0,0,0,0.45)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = sg; g.beginPath(); g.ellipse(0, 4, w, w * 0.22, 0, 0, 7); g.fill();
  };
  const gloss = (x, y, rx, ry, a = 0.7) => {
    const hg = g.createRadialGradient(x, y, 0, x, y, rx);
    hg.addColorStop(0, `rgba(255,255,255,${a})`); hg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = hg; g.beginPath(); g.ellipse(x, y, rx, ry, -0.5, 0, 7); g.fill();
  };
  switch (kind) {
    case 'crumb': { // パンくず
      shadow(30);
      for (let k = 0; k < 3; k++) {
        const ox = (k - 1) * 18 + R() * 6, s = 0.6 + R() * 0.5;
        g.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * 6.28, r = (14 + R() * 8) * s;
          g.lineTo(ox + Math.cos(a) * r, -12 * s + Math.sin(a) * r * 0.75);
        }
        g.closePath();
        const bg = g.createLinearGradient(ox - 14, -26, ox + 14, 4);
        bg.addColorStop(0, '#f7e3b5'); bg.addColorStop(0.5, '#e3bd7c'); bg.addColorStop(1, '#a8743c');
        g.fillStyle = bg; g.fill();
        g.strokeStyle = 'rgba(140,80,30,0.6)'; g.lineWidth = 1.5; g.stroke();
        for (let i = 0; i < 6; i++) { g.fillStyle = 'rgba(150,100,50,0.4)'; g.beginPath(); g.arc(ox + (R() - 0.5) * 18 * s, -12 * s + (R() - 0.5) * 12 * s, 1.5 + R() * 1.5, 0, 7); g.fill(); }
      }
      break;
    }
    case 'seed': { // ひまわりの種
      shadow(34);
      for (let k = 0; k < 3; k++) {
        g.save(); g.translate((k - 1) * 20, -10 - (k === 1 ? 6 : 0)); g.rotate((k - 1) * 0.5 + 0.2);
        g.beginPath(); g.moveTo(0, -24); g.bezierCurveTo(13, -16, 11, 14, 0, 20); g.bezierCurveTo(-11, 14, -13, -16, 0, -24); g.closePath();
        const sg = g.createLinearGradient(-12, 0, 12, 0);
        sg.addColorStop(0, '#1f1a17'); sg.addColorStop(0.5, '#4a403a'); sg.addColorStop(1, '#141110');
        g.fillStyle = sg; g.fill();
        g.save(); g.clip();
        g.strokeStyle = 'rgba(230,225,210,0.75)'; g.lineWidth = 2.2;
        for (const x of [-6, 0, 6]) { g.beginPath(); g.moveTo(x * 0.4, -22); g.quadraticCurveTo(x, 0, x * 0.5, 20); g.stroke(); }
        g.restore();
        gloss(-3, -8, 5, 10, 0.35);
        g.restore();
      }
      break;
    }
    case 'berry': { // 野いちごの実
      shadow(26);
      for (let k = 0; k < 2; k++) {
        const x = k ? 16 : -10, y = k ? -12 : -20, r = k ? 14 : 18;
        const bg = g.createRadialGradient(x - r * 0.4, y - r * 0.4, 1, x, y, r);
        bg.addColorStop(0, '#ff7a8a'); bg.addColorStop(0.5, '#c4142c'); bg.addColorStop(1, '#5a0410');
        g.fillStyle = bg; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
        gloss(x - r * 0.35, y - r * 0.4, r * 0.35, r * 0.22);
        g.fillStyle = '#3d6a1e';
        for (let i = 0; i < 5; i++) { g.save(); g.translate(x, y - r + 1); g.rotate(i * 1.25); g.beginPath(); g.ellipse(4, 0, 5, 1.8, 0, 0, 7); g.fill(); g.restore(); }
      }
      break;
    }
    case 'honeydew': { // 甘露のしずく
      shadow(20);
      g.beginPath(); g.moveTo(0, -46); g.bezierCurveTo(10, -26, 22, -16, 22, -2); g.arc(0, -2, 22, 0, Math.PI); g.bezierCurveTo(-22, -16, -10, -26, 0, -46);
      const hg = g.createRadialGradient(-6, -14, 2, 0, -8, 28);
      hg.addColorStop(0, 'rgba(255,240,170,0.95)'); hg.addColorStop(0.6, 'rgba(240,170,40,0.9)'); hg.addColorStop(1, 'rgba(160,90,10,0.95)');
      g.fillStyle = hg; g.fill();
      gloss(-8, -16, 6, 10, 0.9);
      break;
    }
    case 'leaf': { // 葉のかけら
      shadow(40);
      g.save(); g.rotate(-0.2);
      g.beginPath(); g.moveTo(-42, -6); g.bezierCurveTo(-20, -34, 24, -30, 42, -10); g.bezierCurveTo(28, 6, -18, 10, -42, -6); g.closePath();
      const lg = g.createLinearGradient(0, -30, 0, 8);
      lg.addColorStop(0, '#9cc94a'); lg.addColorStop(1, '#4d7f22');
      g.fillStyle = lg; g.fill();
      g.strokeStyle = 'rgba(230,255,190,0.6)'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(-40, -6); g.quadraticCurveTo(0, -16, 40, -10); g.stroke();
      g.lineWidth = 1;
      for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(i * 10, -12 + Math.abs(i)); g.lineTo(i * 10 + 8, -24 + Math.abs(i) * 2); g.moveTo(i * 10, -11 + Math.abs(i)); g.lineTo(i * 10 + 7, 0); g.stroke(); }
      g.restore();
      break;
    }
    case 'fly': { // 死んだハエ
      shadow(34);
      g.save(); g.translate(0, -14);
      g.fillStyle = 'rgba(200,220,240,0.45)'; g.strokeStyle = 'rgba(80,90,100,0.6)'; g.lineWidth = 1;
      for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * 4, -14, 9, 22, s * 0.9, 0, 7); g.fill(); g.stroke(); }
      const bg = g.createLinearGradient(0, -12, 0, 12);
      bg.addColorStop(0, '#3a4a3a'); bg.addColorStop(1, '#0e1210');
      g.fillStyle = bg; g.beginPath(); g.ellipse(6, 0, 16, 10, 0, 0, 7); g.fill();
      g.fillStyle = '#1a1a1a'; g.beginPath(); g.arc(-14, -2, 9, 0, 7); g.fill();
      g.fillStyle = '#8a1a10'; g.beginPath(); g.arc(-18, -4, 5, 0, 7); g.fill();
      gloss(4, -4, 8, 4, 0.4);
      g.strokeStyle = '#111'; g.lineWidth = 1.6;
      for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(-4 + i * 7, 8); g.lineTo(-8 + i * 9, 16); g.lineTo(-12 + i * 10, 14); g.stroke(); }
      g.restore();
      break;
    }
    case 'apple': { // りんごのかけら
      shadow(46);
      g.beginPath(); g.moveTo(-44, 0); g.quadraticCurveTo(-40, -50, 0, -54); g.quadraticCurveTo(40, -50, 44, 0); g.closePath();
      const ag = g.createLinearGradient(0, -54, 0, 0);
      ag.addColorStop(0, '#fff6dc'); ag.addColorStop(1, '#e8d49a');
      g.fillStyle = ag; g.fill();
      g.strokeStyle = '#b4141e'; g.lineWidth = 6; g.beginPath(); g.moveTo(-44, 0); g.quadraticCurveTo(-40, -50, 0, -54); g.quadraticCurveTo(40, -50, 44, 0); g.stroke();
      g.fillStyle = 'rgba(150,110,40,0.35)'; g.beginPath(); g.ellipse(0, -22, 9, 13, 0, 0, 7); g.fill();
      g.fillStyle = '#3a2210';
      for (const s of [-1, 1]) { g.beginPath(); g.ellipse(s * 5, -22, 2.5, 5, s * 0.3, 0, 7); g.fill(); }
      gloss(-18, -36, 12, 6, 0.5);
      break;
    }
    case 'grape': {
      shadow(40);
      const pos = [[-16, -16], [12, -14], [-2, -34], [24, -32], [-22, -40]];
      for (const [x, y] of pos) {
        const r = 15;
        const gg = g.createRadialGradient(x - 5, y - 6, 1, x, y, r);
        gg.addColorStop(0, '#c7a3e8'); gg.addColorStop(0.5, '#6a2f9a'); gg.addColorStop(1, '#2a0c40');
        g.fillStyle = gg; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
        gloss(x - 5, y - 6, 5, 3, 0.6);
      }
      break;
    }
    case 'cookie': {
      shadow(54);
      g.beginPath();
      for (let i = 0; i < 14; i++) { const a = Math.PI + (i / 13) * Math.PI, r = 50 + (R() - 0.5) * 8; g.lineTo(Math.cos(a) * r, Math.sin(a) * r * 0.55 - 4); }
      g.lineTo(46, 0); g.lineTo(-46, 0); g.closePath();
      const cg = g.createLinearGradient(0, -34, 0, 0);
      cg.addColorStop(0, '#e9b86a'); cg.addColorStop(1, '#a4672c');
      g.fillStyle = cg; g.fill();
      for (let i = 0; i < 7; i++) {
        const x = (R() - 0.5) * 70, y = -6 - R() * 22;
        g.fillStyle = '#3b2010'; g.beginPath(); g.ellipse(x, y, 4 + R() * 3, 3 + R() * 2, R() * 3, 0, 7); g.fill();
      }
      for (let i = 0; i < 20; i++) { g.fillStyle = 'rgba(255,230,170,0.35)'; g.fillRect((R() - 0.5) * 80, -R() * 28, 1.6, 1.6); }
      break;
    }
    case 'strawberry': {
      shadow(42);
      g.beginPath(); g.moveTo(0, 2); g.bezierCurveTo(-46, -10, -40, -66, 0, -60); g.bezierCurveTo(40, -66, 46, -10, 0, 2);
      const sg = g.createRadialGradient(-12, -40, 4, 0, -30, 50);
      sg.addColorStop(0, '#ff6a6a'); sg.addColorStop(0.6, '#d0142a'); sg.addColorStop(1, '#6a0010');
      g.fillStyle = sg; g.fill();
      for (let i = 0; i < 26; i++) {
        const x = (R() - 0.5) * 60, y = -8 - R() * 48;
        g.fillStyle = '#f7e08a'; g.beginPath(); g.ellipse(x, y, 1.6, 2.6, 0, 0, 7); g.fill();
      }
      g.fillStyle = '#3f7a20';
      for (let i = 0; i < 6; i++) { g.save(); g.translate(0, -60); g.rotate(-1.2 + i * 0.5); g.beginPath(); g.ellipse(0, -10, 4, 12, 0, 0, 7); g.fill(); g.restore(); }
      gloss(-16, -42, 10, 6, 0.55);
      break;
    }
    case 'beetle': { // 死んだ甲虫
      shadow(52);
      g.save(); g.translate(0, -24);
      g.strokeStyle = '#120d08'; g.lineWidth = 3;
      for (let i = 0; i < 3; i++) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(-12 + i * 12, 8 * s); g.lineTo(-18 + i * 14, 22 * s); g.lineTo(-22 + i * 16, 26 * s); g.stroke(); }
      const bg = g.createLinearGradient(0, -20, 0, 20);
      bg.addColorStop(0, '#5a8a6a'); bg.addColorStop(0.5, '#1e3a2c'); bg.addColorStop(1, '#08140e');
      g.fillStyle = bg; g.beginPath(); g.ellipse(8, 0, 30, 20, 0, 0, 7); g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(-20, 0); g.lineTo(36, 0); g.stroke();
      g.fillStyle = '#10140f'; g.beginPath(); g.ellipse(-26, 0, 10, 9, 0, 0, 7); g.fill();
      gloss(4, -9, 16, 5, 0.55);
      g.restore();
      break;
    }
    case 'cicada': { // 大きなセミ
      shadow(70);
      g.save(); g.translate(0, -26);
      g.fillStyle = 'rgba(210,230,240,0.35)'; g.strokeStyle = 'rgba(60,70,60,0.7)'; g.lineWidth = 1.2;
      g.beginPath(); g.ellipse(18, -12, 46, 14, -0.18, 0, 7); g.fill(); g.stroke();
      for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(-20, -6); g.lineTo(60, -24 + i * 6); g.stroke(); }
      const bg = g.createLinearGradient(0, -14, 0, 16);
      bg.addColorStop(0, '#6a5a32'); bg.addColorStop(1, '#1a140a');
      g.fillStyle = bg; g.beginPath(); g.ellipse(2, 2, 34, 15, 0, 0, 7); g.fill();
      g.fillStyle = '#2a2414'; g.beginPath(); g.ellipse(-36, 0, 12, 12, 0, 0, 7); g.fill();
      g.fillStyle = '#9a8a5a'; g.beginPath(); g.arc(-42, -6, 4, 0, 7); g.fill();
      gloss(-4, -6, 14, 4, 0.35);
      g.restore();
      break;
    }
    case 'cake': { // ケーキのかけら(人の落とし物)
      shadow(70);
      g.beginPath(); g.moveTo(-60, 0); g.lineTo(60, 0); g.lineTo(60, -40); g.lineTo(-20, -70); g.lineTo(-60, -50); g.closePath();
      const cg = g.createLinearGradient(0, -70, 0, 0);
      cg.addColorStop(0, '#fff4ea'); cg.addColorStop(0.3, '#f6dcc0'); cg.addColorStop(1, '#d8a878');
      g.fillStyle = cg; g.fill();
      g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(-60, -50); g.lineTo(-20, -70); g.lineTo(60, -40); g.lineTo(60, -34); g.lineTo(-20, -62); g.lineTo(-60, -44); g.fill();
      g.fillStyle = '#e8506a'; g.fillRect(-60, -28, 120, 7);
      g.fillStyle = '#c2183a'; g.beginPath(); g.arc(14, -64, 11, 0, 7); g.fill();
      gloss(10, -68, 4, 3, 0.8);
      break;
    }
    default: {
      shadow(20); g.fillStyle = '#c8a060'; g.beginPath(); g.arc(0, -16, 16, 0, 7); g.fill();
    }
  }
  foodCache.set(kind, c);
  return c;
}

// ---- 獲物(動くので毎回描く) ----
export function drawPrey(g, kind, x, y, size, t, flip, struggle) {
  g.save();
  g.translate(x, y);
  if (flip) g.scale(-1, 1);
  const s = size / 60;
  g.scale(s, s);
  const sh = g.createRadialGradient(0, 2, 2, 0, 2, 46);
  sh.addColorStop(0, 'rgba(0,0,0,0.45)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = sh; g.beginPath(); g.ellipse(0, 2, 48, 8, 0, 0, 7); g.fill();
  const wig = Math.sin(t * 8) * struggle;
  if (kind === 'caterpillar' || kind === 'worm' || kind === 'grub') {
    const segs = kind === 'grub' ? 9 : 12;
    const col = kind === 'caterpillar' ? ['#b6e05a', '#5f9a22'] : kind === 'worm' ? ['#f0a0a0', '#a8505a'] : ['#fff2d6', '#d9b884'];
    const pts = [];
    for (let i = 0; i < segs; i++) {
      const u = i / (segs - 1);
      let px = -40 + u * 80, py = -10 - Math.sin(u * Math.PI) * (kind === 'grub' ? 16 : 4) + Math.sin(t * 6 + u * 7) * 3 * struggle;
      if (kind === 'grub') { const a = Math.PI * (0.15 + u * 1.1); px = Math.cos(a) * 28; py = -22 - Math.sin(a) * 18 + wig * 2; }
      pts.push([px, py]);
    }
    for (let i = segs - 1; i >= 0; i--) {
      const [px, py] = pts[i];
      const r = (kind === 'worm' ? 7 : 10) * (i === 0 ? 1.05 : 1 - (i / segs) * 0.2);
      const gg = g.createRadialGradient(px - r * 0.3, py - r * 0.4, 1, px, py, r);
      gg.addColorStop(0, col[0]); gg.addColorStop(1, col[1]);
      g.fillStyle = gg; g.beginPath(); g.arc(px, py, r, 0, 7); g.fill();
      if (kind === 'caterpillar') { g.fillStyle = '#2a3a10'; g.beginPath(); g.arc(px, py - r * 0.6, 1.6, 0, 7); g.fill(); g.fillStyle = '#f4d040'; g.fillRect(px - 1, py + r * 0.2, 2, 2); }
    }
    const [hx, hy] = pts[0];
    g.fillStyle = kind === 'grub' ? '#8a4a1a' : kind === 'worm' ? '#c06a70' : '#3a5a12';
    g.beginPath(); g.arc(hx - (kind === 'grub' ? 0 : 6), hy, kind === 'worm' ? 6 : 9, 0, 7); g.fill();
    if (kind !== 'worm') { g.fillStyle = '#111'; g.beginPath(); g.arc(hx - 10, hy - 3, 1.8, 0, 7); g.fill(); }
  } else { // grasshopper
    g.translate(0, -16);
    g.strokeStyle = '#4a6a1a'; g.lineWidth = 3.5; g.lineCap = 'round';
    g.beginPath(); g.moveTo(10, 0); g.lineTo(26 + wig * 3, -22); g.lineTo(44, 12); g.stroke();
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(-14, 6); g.lineTo(-20, 16 + wig * 2); g.moveTo(-4, 6); g.lineTo(-2, 16); g.stroke();
    const bg = g.createLinearGradient(0, -12, 0, 10);
    bg.addColorStop(0, '#a8d050'); bg.addColorStop(1, '#3e6a14');
    g.fillStyle = bg; g.beginPath(); g.ellipse(10, 0, 32, 9, -0.05, 0, 7); g.fill();
    g.fillStyle = 'rgba(150,180,80,0.7)'; g.beginPath(); g.ellipse(18, -6, 26, 5, -0.12, 0, 7); g.fill();
    g.fillStyle = '#6a9a2a'; g.beginPath(); g.ellipse(-24, -2, 10, 10, 0, 0, 7); g.fill();
    g.fillStyle = '#2a1a0a'; g.beginPath(); g.arc(-28, -5, 2.6, 0, 7); g.fill();
    g.strokeStyle = '#4a6a1a'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-30, -9); g.quadraticCurveTo(-50, -30 + wig * 4, -62, -26); g.stroke();
  }
  g.restore();
}
