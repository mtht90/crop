// コインの絵柄をアニメ調(セル塗り・主線・描き込みハイライト)で一から描く。
// スキル付きコインは本体をその色で塗り、中央の模様を彫り込みで表現する。
import { COINS, type CoinDef, type CoinId, type Metal } from '../sim/coins.ts';

/** [主線, 影, 基本, 明, ハイライト] */
const PAL: Record<Metal, string[]> = {
  bronze: ['#4a1e08', '#b5602a', '#e0893f', '#f7b46c', '#fff0d0'],
  silver: ['#2a3040', '#8c97ab', '#c3ccda', '#e8eef7', '#ffffff'],
  gold: ['#5a3200', '#d08a00', '#f5b81c', '#ffd95a', '#fff8c8'],
  iron: ['#15181d', '#4a5059', '#6c737d', '#959ca6', '#d0d6de'],
  enamel: ['#5a3200', '#d08a00', '#f5b81c', '#ffd95a', '#fff8c8'],
  glass: ['#2a6a8a', '#8fd0ea', '#bfeaff', '#e2f7ff', '#ffffff'],
  black: ['#050508', '#1f1f26', '#34343e', '#55555f', '#9a9aa8'],
};

export const DISPLAY_NUM = '"Lilita One", "Arial Black", sans-serif';

function rimMetal(id: CoinId): Metal {
  const m = COINS[id].art.metal;
  if (m === 'enamel') return id === 'chain' || id === 'clone' ? 'silver' : 'gold';
  return m;
}

function isSkill(def: CoinDef) {
  const m = def.art.metal;
  return m === 'enamel' || m === 'black' || def.id === 'chain' || def.id === 'clone';
}

export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt))));
  const r = f((n >> 16) & 255), g = f((n >> 8) & 255), b = f(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

function fieldPal(def: CoinDef): string[] {
  if (!isSkill(def)) return PAL[def.art.metal];
  const c = def.art.color;
  return [shade(c, -0.75), shade(c, -0.28), c, shade(c, 0.3), shade(c, 0.75)];
}

function cv(w: number, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** 模様の形(半径 1 基準・中心 0,0)を描く */
function emblem(x: CanvasRenderingContext2D, def: CoinDef) {
  const e = def.art.emblem;
  const text = (t: string, size: number) => {
    x.font = `${size}px ${DISPLAY_NUM}`;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(t, 0, 0.07);
  };
  x.beginPath();
  switch (e) {
    case 'num': return text(String(def.baseValue), 1.25);
    case 'giant': return text('20', 1.0);
    case 'x2': return text('×2', 0.95);
    case 'dollar': return text('$', 1.25);
    case 'star':
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 ? 0.27 : 0.62;
        x.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      break;
    case 'anvil':
      x.moveTo(-0.62, -0.28); x.lineTo(0.56, -0.28); x.quadraticCurveTo(0.66, -0.1, 0.22, 0.04);
      x.lineTo(0.2, 0.24); x.lineTo(0.44, 0.46); x.lineTo(-0.44, 0.46); x.lineTo(-0.2, 0.24);
      x.lineTo(-0.2, 0.04); x.quadraticCurveTo(-0.5, -0.02, -0.62, -0.28);
      break;
    case 'split':
      for (const [cx, cy] of [[0, -0.3], [-0.33, 0.26], [0.33, 0.26]]) {
        x.moveTo(cx + 0.24, cy);
        x.arc(cx, cy, 0.24, 0, Math.PI * 2);
      }
      break;
    case 'magnet':
      x.moveTo(-0.52, -0.5); x.lineTo(-0.2, -0.5); x.lineTo(-0.2, 0.05);
      x.arc(0, 0.05, 0.2, Math.PI, 0, true);
      x.lineTo(0.2, -0.5); x.lineTo(0.52, -0.5); x.lineTo(0.52, 0.05);
      x.arc(0, 0.05, 0.52, 0, Math.PI, false);
      x.closePath();
      break;
    case 'bomb':
      x.moveTo(0.42, 0.14);
      x.arc(-0.04, 0.14, 0.46, 0, Math.PI * 2);
      x.moveTo(0.16, -0.34); x.lineTo(0.32, -0.5); x.lineTo(0.44, -0.38); x.lineTo(0.28, -0.22); x.closePath();
      break;
    case 'snow':
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3, c = Math.cos(a), s = Math.sin(a), w = 0.07;
        x.moveTo(-s * w, c * w); x.lineTo(c * 0.62 - s * w, s * 0.62 + c * w);
        x.lineTo(c * 0.62 + s * w, s * 0.62 - c * w); x.lineTo(s * w, -c * w); x.closePath();
        x.moveTo(c * 0.42 + 0.1 * c, s * 0.42 + 0.1 * s);
        x.arc(c * 0.42, s * 0.42, 0.1, 0, Math.PI * 2);
      }
      break;
    case 'clover':
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + Math.PI / 4, cx = Math.cos(a) * 0.26, cy = Math.sin(a) * 0.26 - 0.06;
        x.moveTo(cx + 0.25, cy);
        x.arc(cx, cy, 0.25, 0, Math.PI * 2);
      }
      x.moveTo(0.02, 0.12); x.quadraticCurveTo(0.08, 0.45, 0.22, 0.66); x.lineTo(0.12, 0.68); x.quadraticCurveTo(-0.02, 0.45, -0.05, 0.12); x.closePath();
      break;
    case 'chain':
      x.lineWidth = 0.13;
      x.ellipse(-0.2, -0.12, 0.34, 0.2, -0.6, 0, Math.PI * 2);
      x.moveTo(0.56, 0.12);
      x.ellipse(0.2, 0.12, 0.34, 0.2, -0.6, 0, Math.PI * 2);
      x.stroke();
      return;
    case 'prism':
      x.moveTo(0, -0.6); x.lineTo(0.56, 0.42); x.lineTo(-0.56, 0.42); x.closePath();
      break;
    case 'crown':
      x.moveTo(-0.6, 0.4); x.lineTo(-0.64, -0.3); x.lineTo(-0.3, 0); x.lineTo(0, -0.5);
      x.lineTo(0.3, 0); x.lineTo(0.64, -0.3); x.lineTo(0.6, 0.4); x.closePath();
      break;
    case 'clone':
      x.lineWidth = 0.13;
      x.arc(-0.15, -0.1, 0.32, 0, Math.PI * 2);
      x.moveTo(0.49, 0.15);
      x.arc(0.17, 0.15, 0.32, 0, Math.PI * 2);
      x.stroke();
      return;
    case 'diamond':
      x.moveTo(-0.52, -0.18); x.lineTo(-0.28, -0.48); x.lineTo(0.28, -0.48); x.lineTo(0.52, -0.18); x.lineTo(0, 0.56); x.closePath();
      break;
    case 'skull':
      x.moveTo(0.46, -0.04);
      x.arc(0, -0.04, 0.46, 0, Math.PI, true);
      x.lineTo(-0.3, 0.3); x.lineTo(-0.2, 0.54); x.lineTo(0.2, 0.54); x.lineTo(0.3, 0.3); x.closePath();
      x.moveTo(-0.05, -0.02); x.arc(-0.17, -0.02, 0.12, 0, Math.PI * 2, true);
      x.moveTo(0.29, -0.02); x.arc(0.17, -0.02, 0.12, 0, Math.PI * 2, true);
      break;
  }
  x.fill('evenodd');
}

function emblemMask(def: CoinDef, size: number, r: number): HTMLCanvasElement {
  const c = cv(size);
  const x = c.getContext('2d')!;
  x.translate(size / 2, size / 2);
  x.scale(r, r);
  x.fillStyle = '#fff';
  x.strokeStyle = '#fff';
  emblem(x, def);
  return c;
}

function tint(mask: HTMLCanvasElement, color: string, dx = 0, dy = 0): HTMLCanvasElement {
  const c = cv(mask.width);
  const x = c.getContext('2d')!;
  x.drawImage(mask, dx, dy);
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = color;
  x.fillRect(0, 0, c.width, c.height);
  return c;
}

/** 4 方向に尖ったキラキラ */
export function sparkle(x: CanvasRenderingContext2D, cx: number, cy: number, r: number, color = '#fff') {
  x.save();
  x.fillStyle = color;
  x.beginPath();
  x.moveTo(cx, cy - r);
  x.quadraticCurveTo(cx, cy, cx + r, cy);
  x.quadraticCurveTo(cx, cy, cx, cy + r);
  x.quadraticCurveTo(cx, cy, cx - r, cy);
  x.quadraticCurveTo(cx, cy, cx, cy - r);
  x.fill();
  x.restore();
}

/** コインの表面(直径 size)を描く */
function drawFace(id: CoinId, size: number): HTMLCanvasElement {
  const def = COINS[id];
  const rim = PAL[rimMetal(id)];
  const fp = fieldPal(def);
  const c = cv(size);
  const x = c.getContext('2d')!;
  const C = size / 2, R = size / 2 - size * 0.02;
  const fieldR = R * 0.76;
  const circle = (r: number, ox = 0, oy = 0) => {
    x.beginPath();
    x.arc(C + ox, C + oy, r, 0, Math.PI * 2);
  };
  // リム(左上に光、右下にセル影)
  circle(R); x.fillStyle = rim[1]; x.fill();
  circle(R * 0.97, -R * 0.05, -R * 0.05); x.fillStyle = rim[2]; x.fill();
  x.save(); circle(R); x.clip();
  circle(R * 0.9, -R * 0.14, -R * 0.14); x.lineWidth = R * 0.05; x.strokeStyle = rim[3]; x.stroke();
  x.restore();
  // リムの刻み点
  x.fillStyle = rim[1];
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    x.beginPath();
    x.arc(C + Math.cos(a) * R * 0.875, C + Math.sin(a) * R * 0.875, R * 0.028, 0, Math.PI * 2);
    x.fill();
  }
  // フィールド(凹み:左上の内側に影)
  circle(fieldR); x.fillStyle = fp[1]; x.fill();
  circle(fieldR * 0.97, R * 0.05, R * 0.05); x.fillStyle = fp[2]; x.fill();
  circle(fieldR); x.lineWidth = R * 0.03; x.strokeStyle = rim[0]; x.stroke();
  // 模様(彫り込み)
  const mask = emblemMask(def, size, fieldR * 0.92);
  const d = Math.max(2, R * 0.045);
  const groove = def.art.metal === 'black' ? [shade(def.art.accent, -0.35), def.art.accent] : [fp[0], fp[1]];
  x.drawImage(tint(mask, fp[4], d * 0.8, d * 0.8), 0, 0);
  x.drawImage(tint(mask, groove[0]), 0, 0);
  const inner = tint(mask, groove[1], d, d);
  const ix = inner.getContext('2d')!;
  ix.globalCompositeOperation = 'destination-in';
  ix.drawImage(mask, 0, 0);
  x.drawImage(inner, 0, 0);
  // アニメ調のツヤ(斜めの帯 2 本)
  x.save();
  circle(R); x.clip();
  x.translate(C, C);
  x.rotate(-Math.PI / 4);
  x.globalAlpha = def.art.metal === 'black' ? 0.22 : 0.42;
  x.fillStyle = '#ffffff';
  x.beginPath(); x.roundRect(-R * 1.1, -R * 0.62, R * 2.2, R * 0.16, R * 0.08); x.fill();
  x.globalAlpha *= 0.6;
  x.beginPath(); x.roundRect(-R * 1.1, -R * 0.38, R * 2.2, R * 0.06, R * 0.03); x.fill();
  x.restore();
  sparkle(x, C - R * 0.5, C - R * 0.55, R * 0.17);
  // 主線
  circle(R); x.lineWidth = R * 0.05; x.strokeStyle = rim[0]; x.stroke();
  return c;
}

export interface FaceUv { u: number; v: number; r: number }

/** 素材パックのコインメッシュの UV 配置に合わせたアトラス */
export function makeCoinAtlas(id: CoinId, top: FaceUv, bottom: FaceUv): HTMLCanvasElement {
  const S = 512;
  const rim = PAL[rimMetal(id)];
  const a = cv(S);
  const x = a.getContext('2d')!;
  // 側面:ベタ塗り+ギザの線
  x.fillStyle = rim[2];
  x.fillRect(0, 0, S, S);
  x.fillStyle = rim[1];
  for (let i = 0; i < S; i += 10) x.fillRect(i, 0, 3, S);
  const face = drawFace(id, Math.round(top.r * 2 * S));
  for (const f of [top, bottom]) {
    x.save();
    x.translate(f.u * S, f.v * S);
    x.scale(-1, 1); // UV が左右反転している
    x.drawImage(face, -face.width / 2, -face.height / 2);
    x.restore();
  }
  return a;
}

/** UI 用のサムネイル(透明背景の PNG) */
export function coinThumb(id: CoinId, size = 128): string {
  return drawFace(id, size).toDataURL('image/png');
}

/** 主線の色(アウトライン用) */
export function inkColor(id: CoinId): string {
  return PAL[rimMetal(id)][0];
}
