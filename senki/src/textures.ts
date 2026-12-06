// 手続き的に描くテクスチャ(羊皮紙・木目・革・紙のマス)。画像ファイルを増やさずに質感を出す。
import * as THREE from "three";

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

function grain(g: CanvasRenderingContext2D, w: number, h: number, amount: number, seed: number) {
  const img = g.getImageData(0, 0, w, h);
  const r = rng(seed);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (r() - 0.5) * amount;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
}

function blotches(g: CanvasRenderingContext2D, w: number, h: number, color: string, n: number, seed: number, maxR = 0.25) {
  const r = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, rad = (0.05 + r() * maxR) * Math.max(w, h);
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, color);
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
  }
}

function tex(c: HTMLCanvasElement, repeat = 1): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat !== 1) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
  }
  return t;
}

/** 卓の木目。 */
export function woodTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(1024, 1024);
  g.fillStyle = "#3a2416";
  g.fillRect(0, 0, 1024, 1024);
  const r = rng(7);
  for (let i = 0; i < 260; i++) {
    const y = r() * 1024;
    g.strokeStyle = `rgba(${20 + r() * 40},${10 + r() * 20},${5 + r() * 10},${0.15 + r() * 0.35})`;
    g.lineWidth = 1 + r() * 4;
    g.beginPath();
    g.moveTo(0, y);
    for (let x = 0; x <= 1024; x += 32) g.lineTo(x, y + Math.sin(x * 0.006 + i) * 6 + (r() - 0.5) * 2);
    g.stroke();
  }
  // 板の継ぎ目
  for (let i = 1; i < 4; i++) {
    g.fillStyle = "rgba(10,5,2,0.55)";
    g.fillRect(0, i * 256 - 2, 1024, 3);
  }
  blotches(g, 1024, 1024, "rgba(120,70,30,0.12)", 14, 3);
  grain(g, 1024, 1024, 18, 11);
  return tex(c, 3);
}

/** 盤の羊皮紙。縁取り・蔓草・羅針盤の飾りを描き込む。 */
export function parchmentTexture(w: number, h: number, ppu: number, inner: { x: number; y: number; w: number; h: number }): THREE.CanvasTexture {
  const W = Math.round(w * ppu), H = Math.round(h * ppu);
  const [c, g] = canvas(W, H);
  g.fillStyle = "#efe1c2";
  g.fillRect(0, 0, W, H);
  blotches(g, W, H, "rgba(170,120,60,0.10)", 26, 5);
  blotches(g, W, H, "rgba(255,250,235,0.18)", 10, 9);
  const ix = inner.x * ppu, iy = inner.y * ppu, iw = inner.w * ppu, ih = inner.h * ppu;
  // 盤面のくぼみ(マスの下地)
  g.fillStyle = "#4a3426";
  g.fillRect(ix - 6, iy - 6, iw + 12, ih + 12);
  // 二重の飾り枠
  g.strokeStyle = "#a27a3f";
  g.lineWidth = 3;
  g.strokeRect(ix - 22, iy - 22, iw + 44, ih + 44);
  g.lineWidth = 1.5;
  g.strokeRect(ix - 30, iy - 30, iw + 60, ih + 60);
  g.strokeRect(18, 18, W - 36, H - 36);
  g.lineWidth = 4;
  g.strokeRect(28, 28, W - 56, H - 56);
  // 蔓草
  const r = rng(21);
  const vine = (x0: number, y0: number, x1: number, y1: number) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const nx = (x1 - x0) / len, ny = (y1 - y0) / len;
    g.strokeStyle = "rgba(120,86,40,0.75)";
    g.lineWidth = 2.2;
    g.beginPath();
    for (let s = 0; s <= len; s += 6) {
      const off = Math.sin(s * 0.045) * 9;
      const x = x0 + nx * s - ny * off, y = y0 + ny * s + nx * off;
      s === 0 ? g.moveTo(x, y) : g.lineTo(x, y);
    }
    g.stroke();
    for (let s = 30; s < len; s += 70) {
      const off = Math.sin(s * 0.045) * 9;
      const x = x0 + nx * s - ny * off, y = y0 + ny * s + nx * off;
      const side = Math.sin(s * 0.045 + 1.6) > 0 ? 1 : -1;
      g.fillStyle = r() > 0.5 ? "rgba(150,110,45,0.8)" : "rgba(110,120,50,0.7)";
      g.beginPath();
      g.ellipse(x - ny * side * 10, y + nx * side * 10, 9, 4.5, Math.atan2(ny, nx) + side * 0.8, 0, Math.PI * 2);
      g.fill();
      if (r() > 0.6) {
        g.fillStyle = "rgba(190,60,50,0.8)";
        g.beginPath();
        g.arc(x + ny * side * 8, y - nx * side * 8, 3.5, 0, Math.PI * 2);
        g.fill();
      }
    }
  };
  const m = 52;
  vine(m, ix - 40, m, iy + ih + 40);
  vine(W - m, ix - 40, W - m, iy + ih + 40);
  // 羅針盤(左右)
  const compass = (cx: number, cy: number, s: number) => {
    g.save();
    g.translate(cx, cy);
    g.strokeStyle = "#8a6430";
    g.lineWidth = 2;
    g.beginPath();
    g.arc(0, 0, s * 0.55, 0, Math.PI * 2);
    g.stroke();
    for (let i = 0; i < 8; i++) {
      const L = i % 2 ? s * 0.6 : s;
      g.rotate(Math.PI / 4);
      g.fillStyle = i % 2 ? "#b8955a" : "#9a7234";
      g.beginPath();
      g.moveTo(0, -L);
      g.lineTo(s * 0.13, 0);
      g.lineTo(0, s * 0.13);
      g.lineTo(-s * 0.13, 0);
      g.closePath();
      g.fill();
    }
    g.restore();
  };
  compass(m, iy + ih * 0.5, 34);
  compass(W - m, iy + ih * 0.5, 34);
  // 縁の焼け
  const edge = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.72);
  edge.addColorStop(0, "rgba(0,0,0,0)");
  edge.addColorStop(1, "rgba(110,60,20,0.35)");
  g.fillStyle = edge;
  g.fillRect(0, 0, W, H);
  grain(g, W, H, 14, 4);
  return tex(c);
}

/** 盤のマス(紙)。tint は陣地の色。 */
export function tileTexture(tint: string, seed: number): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  g.fillStyle = tint;
  g.fillRect(0, 0, 256, 256);
  blotches(g, 256, 256, "rgba(255,255,255,0.18)", 6, seed, 0.4);
  blotches(g, 256, 256, "rgba(90,60,40,0.08)", 6, seed + 3, 0.3);
  g.strokeStyle = "rgba(90,60,50,0.28)";
  g.lineWidth = 3;
  g.strokeRect(20, 20, 216, 216);
  // 四隅の飾り
  g.lineWidth = 2;
  for (const [x, y, sx, sy] of [[30, 30, 1, 1], [226, 30, -1, 1], [30, 226, 1, -1], [226, 226, -1, -1]]) {
    g.beginPath();
    g.moveTo(x, y + sy * 18);
    g.lineTo(x, y);
    g.lineTo(x + sx * 18, y);
    g.stroke();
  }
  grain(g, 256, 256, 16, seed);
  return tex(c);
}

/** 本の表紙の革。 */
export function leatherTexture(color: string): THREE.CanvasTexture {
  const [c, g] = canvas(512, 512);
  g.fillStyle = color;
  g.fillRect(0, 0, 512, 512);
  blotches(g, 512, 512, "rgba(0,0,0,0.18)", 20, 13);
  blotches(g, 512, 512, "rgba(255,255,255,0.05)", 10, 17);
  grain(g, 512, 512, 22, 19);
  return tex(c, 2);
}

/** 汎用の紙(ペーパークラフト小物用)。 */
export function paperTexture(color: string, seed = 1): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  g.fillStyle = color;
  g.fillRect(0, 0, 256, 256);
  blotches(g, 256, 256, "rgba(255,255,255,0.12)", 5, seed, 0.4);
  grain(g, 256, 256, 20, seed + 1);
  return tex(c, 1);
}

/** レンガ風の石壁。 */
export function brickTexture(base: string): THREE.CanvasTexture {
  const [c, g] = canvas(256, 128);
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 128);
  const r = rng(31);
  for (let row = 0; row < 8; row++) {
    for (let col = -1; col < 9; col++) {
      const x = col * 32 + (row % 2) * 16, y = row * 16;
      g.fillStyle = `rgba(${r() > 0.5 ? 255 : 0},${r() > 0.5 ? 230 : 0},${200},${0.04 + r() * 0.08})`;
      g.fillRect(x + 1, y + 1, 30, 14);
    }
    g.fillStyle = "rgba(60,40,30,0.35)";
    g.fillRect(0, row * 16, 256, 1.5);
    for (let col = 0; col < 9; col++) g.fillRect(col * 32 + (row % 2) * 16, row * 16, 1.5, 16);
  }
  grain(g, 256, 128, 14, 33);
  const t = tex(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** 光の輪(マスの強調表示)。 */
export function ringTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  const gr = g.createRadialGradient(128, 128, 40, 128, 128, 128);
  gr.addColorStop(0, "rgba(255,255,255,0.10)");
  gr.addColorStop(0.75, "rgba(255,255,255,0.45)");
  gr.addColorStop(0.92, "rgba(255,255,255,1)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 256);
  return tex(c);
}

/** マス全体を覆う光(四角)。 */
export function squareGlowTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  g.fillStyle = "rgba(255,255,255,0.32)";
  g.fillRect(14, 14, 228, 228);
  g.strokeStyle = "rgba(255,255,255,1)";
  g.lineWidth = 10;
  g.shadowColor = "white";
  g.shadowBlur = 18;
  g.beginPath();
  g.roundRect(16, 16, 224, 224, 26);
  g.stroke();
  return tex(c);
}

/** 攻撃目標の ✕ 印(参考画像のような赤いバツ)。 */
export function crossTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 256);
  g.fillStyle = "rgba(200,30,30,0.28)";
  g.beginPath();
  g.roundRect(14, 14, 228, 228, 26);
  g.fill();
  g.strokeStyle = "rgba(255,80,70,1)";
  g.lineWidth = 9;
  g.stroke();
  g.lineCap = "round";
  g.strokeStyle = "#8a0f0f";
  g.lineWidth = 30;
  for (const [a, b, cc, d] of [[78, 78, 178, 178], [178, 78, 78, 178]]) {
    g.beginPath();
    g.moveTo(a, b);
    g.lineTo(cc, d);
    g.stroke();
  }
  g.strokeStyle = "#ff4a3d";
  g.lineWidth = 18;
  for (const [a, b, cc, d] of [[78, 78, 178, 178], [178, 78, 78, 178]]) {
    g.beginPath();
    g.moveTo(a, b);
    g.lineTo(cc, d);
    g.stroke();
  }
  return tex(c);
}

/** 柔らかい光の粒(パーティクル用)。 */
export function sparkTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(64, 64);
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(0.25, "rgba(255,255,255,0.8)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  return tex(c);
}

/** 丸い影。 */
export function blobShadowTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(128, 128);
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, "rgba(0,0,0,0.55)");
  gr.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return tex(c);
}

/** 数字入りのバッジ(攻撃=赤丸、体力=緑のハート)。 */
export function badgeCanvas(kind: "atk" | "hp", value: number, state: "normal" | "hurt" | "poison" | "buff" | "slow" = "normal"): HTMLCanvasElement {
  const [c, g] = canvas(128, 128);
  g.save();
  g.translate(64, 64);
  if (kind === "atk") {
    g.fillStyle = "#fff8ea";
    g.beginPath();
    g.arc(0, 0, 56, 0, Math.PI * 2);
    g.fill();
    const gr = g.createLinearGradient(0, -50, 0, 50);
    gr.addColorStop(0, state === "buff" ? "#ff9b3d" : "#e2483c");
    gr.addColorStop(1, state === "buff" ? "#c2410c" : "#a3201b");
    g.fillStyle = gr;
    g.beginPath();
    g.arc(0, 0, 47, 0, Math.PI * 2);
    g.fill();
  } else {
    const heart = (s: number) => {
      g.beginPath();
      g.moveTo(0, 46 * s);
      g.bezierCurveTo(-70 * s, -4 * s, -46 * s, -62 * s, 0, -30 * s);
      g.bezierCurveTo(46 * s, -62 * s, 70 * s, -4 * s, 0, 46 * s);
      g.closePath();
    };
    g.translate(0, 6);
    g.fillStyle = "#fff8ea";
    heart(1.16);
    g.fill();
    const top = state === "poison" ? "#9b5bd6" : state === "slow" ? "#7fd3f0" : state === "hurt" ? "#e0a12e" : "#4fbf5f";
    const bot = state === "poison" ? "#5b2a8a" : state === "slow" ? "#2b6f9e" : state === "hurt" ? "#a86a12" : "#23803a";
    const gr = g.createLinearGradient(0, -50, 0, 50);
    gr.addColorStop(0, top);
    gr.addColorStop(1, bot);
    g.fillStyle = gr;
    heart(0.98);
    g.fill();
    g.translate(0, -6);
  }
  g.fillStyle = "#fff";
  g.strokeStyle = "rgba(60,20,10,0.55)";
  g.lineWidth = 8;
  g.font = `900 ${value >= 10 ? 54 : 64}px "Zen Maru Gothic", sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.strokeText(String(value), 0, 4);
  g.fillText(String(value), 0, 4);
  g.restore();
  return c;
}

/** 浮かび上がる数字(ダメージ・回復)。 */
export function popupCanvas(text: string, color: string): HTMLCanvasElement {
  const [c, g] = canvas(256, 128);
  g.font = `900 84px "Zen Maru Gothic", sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineWidth = 14;
  g.strokeStyle = "rgba(30,10,5,0.85)";
  g.strokeText(text, 128, 66);
  g.fillStyle = color;
  g.fillText(text, 128, 66);
  return c;
}

/** 昇格済みの印(金の星)。 */
export function starCanvas(): HTMLCanvasElement {
  const [c, g] = canvas(96, 96);
  g.translate(48, 50);
  const star = (r1: number, r2: number) => {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const r = i % 2 ? r2 : r1;
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath();
  };
  g.fillStyle = "#fff8ea";
  star(46, 22);
  g.fill();
  const gr = g.createLinearGradient(0, -40, 0, 40);
  gr.addColorStop(0, "#ffe27a");
  gr.addColorStop(1, "#c88a12");
  g.fillStyle = gr;
  star(37, 17);
  g.fill();
  return c;
}

/** 将の印(金の冠)。 */
export function crownCanvas(): HTMLCanvasElement {
  const [c, g] = canvas(128, 96);
  g.translate(64, 52);
  const crown = (s: number) => {
    g.beginPath();
    g.moveTo(-50 * s, 30 * s);
    g.lineTo(-56 * s, -26 * s);
    g.lineTo(-26 * s, 0);
    g.lineTo(0, -38 * s);
    g.lineTo(26 * s, 0);
    g.lineTo(56 * s, -26 * s);
    g.lineTo(50 * s, 30 * s);
    g.closePath();
  };
  g.fillStyle = "#fff8ea";
  g.lineJoin = "round";
  g.lineWidth = 12;
  g.strokeStyle = "#fff8ea";
  crown(1);
  g.fill();
  g.stroke();
  const gr = g.createLinearGradient(0, -36, 0, 30);
  gr.addColorStop(0, "#ffe27a");
  gr.addColorStop(1, "#c88a12");
  g.fillStyle = gr;
  crown(0.86);
  g.fill();
  g.fillStyle = "#d63a3a";
  for (const [x, y] of [[0, 4], [-30, 12], [30, 12]]) {
    g.beginPath();
    g.arc(x, y, 6, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}
