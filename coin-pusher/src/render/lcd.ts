// 筐体上部の液晶(スロット・JPゲージ・ストック)。低解像度のドット画面として描く。
import * as THREE from 'three';
import type { SlotSpin, SlotSymbol } from '../sim/game.ts';

const SYMS: SlotSymbol[] = ['seven', 'bell', 'cherry', 'bar', 'star', 'blank'];

/** 16×16 のドット絵。文字 → 色 */
const SYM_PAL: Record<string, string> = {
  K: '#14101c', R: '#e8283c', r: '#8a0a1a', Y: '#ffd84a', y: '#c08a10', W: '#ffffff', G: '#3aa83a', g: '#1e6a1e',
  B: '#3a8aff', b: '#c8eeff', P: '#ff9ab0', O: '#ff9a2a',
};
const SYM_BMP: Record<Exclude<SlotSymbol, 'blank'>, string[]> = {
  seven: [
    '................', '.YYYYYYYYYYYYY..', '.YRRRRRRRRRRRY..', '.YRRRRRRRRRRRY..', '.YYYYYYYYRRRrY..', '........YRRrY...',
    '.......YRRrY....', '......YRRrY.....', '......YRRrY.....', '.....YRRrY......', '.....YRRrY......', '....YRRrY.......',
    '....YRRrY.......', '....YYYYY.......', '................', '................',
  ],
  bar: [
    '................', '................', '................', 'KKKKKKKKKKKKKKKK', 'KWWWKKWWKKWWWKKK', 'KWKKWKWKWKWKKWKK',
    'KWWWKKWWWKWWWKKK', 'KWKKWKWKWKWKWKKK', 'KWWWKKWKWKWKKWKK', 'KKKKKKKKKKKKKKKK', '................', 'KKKKKKKKKKKKKKKK',
    'KWWWWWWWWWWWWWWK', 'KKKKKKKKKKKKKKKK', '................', '................',
  ],
  bell: [
    '.......yy.......', '......yYYy......', '.....yYYYYy.....', '....yYWYYYYy....', '....yYWYYYYy....', '...yYYWYYYYYy...',
    '...yYYYYYYYYy...', '...yYYYYYYYYy...', '..yYYYYYYYYYYy..', '..yYYYYYYYYYYy..', '.yYYYYYYYYYYYYy.', '.yyyyyyyyyyyyyy.',
    '.......yy.......', '......yYYy......', '.......yy.......', '................',
  ],
  cherry: [
    '..........gg....', '.........gG.....', '........gG......', '.......gGg......', '......gG.g......', '.....gG...g.....',
    '....gG....g.....', '..rRRr....g.....', '.rRWRRr.rRRr....', '.rRRRRrrRWRRr...', '.rRRRRrrRRRRr...', '.rrRRrr.rRRRr...',
    '..rrrr..rrRrr...', '.........rrr....', '................', '................',
  ],
  star: [
    '.......BB.......', '.......BB.......', '......BbbB......', '......BbbB......', 'BBBBBBBbbBBBBBBB', '.BbbbbbbbbbbbbB.',
    '..BbbbbWbbbbB...', '...BbbbbbbbB....', '...BbbbbbbbB....', '..BbbbBBBbbbB...', '..BbbB...BbbB...', '.BbB.......BbB..',
    '.BB.........BB..', '................', '................', '................',
  ],
};

function drawSym(x: CanvasRenderingContext2D, s: SlotSymbol, cx: number, cy: number, scale: number) {
  if (s === 'blank') {
    x.fillStyle = '#c8c8c0';
    x.fillRect(Math.round(cx - scale), Math.round(cy - scale), scale * 2, scale * 2);
    return;
  }
  const bmp = SYM_BMP[s];
  const ox = Math.round(cx - 8 * scale), oy = Math.round(cy - 8 * scale);
  for (let j = 0; j < 16; j++) {
    for (let i = 0; i < 16; i++) {
      const ch = bmp[j][i];
      if (ch === '.') continue;
      x.fillStyle = SYM_PAL[ch];
      x.fillRect(ox + i * scale, oy + j * scale, scale, scale);
    }
  }
}

/** UI からも使えるようにスロット絵柄の data URL を作る */
export function symbolDataUrl(s: SlotSymbol, scale = 4) {
  const c = document.createElement('canvas');
  c.width = c.height = 16 * scale;
  drawSym(c.getContext('2d')!, s, 8 * scale, 8 * scale, scale);
  return c.toDataURL();
}

const W = 256, H = 105;

export class Lcd {
  readonly canvas: HTMLCanvasElement;
  readonly tex: THREE.CanvasTexture;
  private x: CanvasRenderingContext2D;
  private spin: SlotSpin | null = null;
  private spinT = 0;
  private stops: number[] = [0, 0, 0];
  private offsets = [0, 0, 0];
  private result: SlotSpin | null = null;
  private resultT = 0;
  private lastDraw = 0;
  message = '';
  messageT = 0;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = W;
    this.canvas.height = H;
    this.x = this.canvas.getContext('2d')!;
    this.x.imageSmoothingEnabled = false;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.magFilter = THREE.NearestFilter;
    this.tex.minFilter = THREE.LinearFilter;
    this.tex.generateMipmaps = false;
  }

  start(s: SlotSpin) {
    this.spin = s;
    this.spinT = 0;
    this.result = null;
    this.stops = [0.8, 1.35, s.duration];
  }

  end(s: SlotSpin) {
    this.spin = null;
    this.result = s;
    this.resultT = 0;
  }

  get inReach() {
    return !!this.spin && this.spin.reach && this.spinT > this.stops[1] && this.spinT < this.stops[2];
  }

  update(dt: number, now: number, info: { stock: number; jp: number; fever: number; checker: boolean }) {
    if (this.spin) this.spinT += dt;
    if (this.result) this.resultT += dt;
    if (this.messageT > 0) this.messageT -= dt;
    for (let i = 0; i < 3; i++) {
      if (this.spin && this.spinT < this.stops[i]) this.offsets[i] += dt * (this.inReach && i === 2 ? 5 : 14);
    }
    if (now - this.lastDraw < 1 / 20) return;
    this.lastDraw = now;
    this.draw(now, info);
    this.tex.needsUpdate = true;
  }

  private draw(now: number, info: { stock: number; jp: number; fever: number; checker: boolean }) {
    const x = this.x;
    x.fillStyle = '#0a0b16';
    x.fillRect(0, 0, W, H);
    if (info.fever > 0) {
      const hue = Math.floor((now * 4) % 6) * 60;
      x.fillStyle = `hsl(${hue},80%,${Math.floor(now * 8) % 2 ? 22 : 14}%)`;
      x.fillRect(0, 0, W, H);
    }
    const rw = 54, rh = 62, top = 8;
    const reach = this.inReach;
    for (let i = 0; i < 3; i++) {
      const rx = W / 2 - rw * 1.5 - 4 + i * (rw + 4);
      x.fillStyle = '#e8e6da';
      x.fillRect(rx, top, rw, rh);
      x.fillStyle = '#b8b6aa';
      x.fillRect(rx, top, rw, 4);
      x.fillRect(rx, top + rh - 4, rw, 4);
      x.save();
      x.beginPath();
      x.rect(rx, top, rw, rh);
      x.clip();
      const spinning = this.spin && this.spinT < this.stops[i];
      if (spinning) {
        const o = this.offsets[i];
        const idx = Math.floor(o);
        // 速いときはコマ送り(ドットらしく 8px 単位)
        const frac = Math.floor((o - idx) * 5) / 5;
        for (let k = -1; k <= 1; k++) {
          const s = SYMS[(((idx + k + i * 2) % SYMS.length) + SYMS.length) % SYMS.length];
          drawSym(x, s, rx + rw / 2, top + rh / 2 + Math.round((k + frac - 0.5) * 36), 2);
        }
      } else {
        const sp = this.spin ?? this.result;
        drawSym(x, sp ? sp.reels[i] : SYMS[i], rx + rw / 2, top + rh / 2, 2);
      }
      x.restore();
      const blink = reach && i === 2;
      x.fillStyle = blink ? `hsl(${Math.floor(now * 12) % 6 * 60},100%,60%)` : '#c9a44a';
      const bw = blink ? 3 : 2;
      x.fillRect(rx - bw, top - bw, rw + bw * 2, bw);
      x.fillRect(rx - bw, top + rh, rw + bw * 2, bw);
      x.fillRect(rx - bw, top, bw, rh);
      x.fillRect(rx + rw, top, bw, rh);
    }
    // ストックランプ
    for (let i = 0; i < 5; i++) {
      x.fillStyle = i < info.stock ? (Math.floor(now * 6) % 2 ? '#ff4d8d' : '#ff86b2') : '#2a2030';
      x.fillRect(10, 10 + i * 12, 8, 8);
    }
    // JP ゲージ
    const gx = W - 22, gy = 8, gh = 62;
    x.fillStyle = '#1b1022';
    x.fillRect(gx, gy, 10, gh);
    const jh = Math.round((gh * Math.min(1, info.jp)) / 2) * 2;
    for (let yy = 0; yy < jh; yy += 2) {
      x.fillStyle = yy / gh > 0.7 ? '#fff07a' : yy / gh > 0.35 ? '#ffc23a' : '#ff8a00';
      x.fillRect(gx + 1, gy + gh - yy - 2, 8, 1);
    }
    x.fillStyle = '#c9a44a';
    x.fillRect(gx - 1, gy - 1, 12, 1);
    x.fillRect(gx - 1, gy + gh, 12, 1);
    // メッセージ
    let msg: string;
    let col = '#9fe8ff';
    if (reach) {
      msg = 'リーチ!';
      col = `hsl(${Math.floor(now * 10) % 6 * 60},100%,65%)`;
    } else if (this.result && this.resultT < 2.5) {
      msg = this.result.win ? WIN_LABEL[this.result.win] : 'ざんねん…';
      col = this.result.win ? '#ffe14a' : '#8890a0';
    } else if (this.messageT > 0) {
      msg = this.message;
      col = '#ffe14a';
    } else if (!info.checker) {
      msg = 'チェッカー封印中';
      col = '#a070ff';
    } else if (info.fever > 0) {
      msg = `FEVER ${info.fever.toFixed(1)}`;
      col = '#ff7ad0';
    } else msg = 'チェッカーを狙え!';
    x.font = '16px "DotGothic16", monospace';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillStyle = '#000';
    x.fillText(msg, W / 2 + 1, top + rh + 18);
    x.fillStyle = col;
    x.fillText(msg, W / 2, top + rh + 17);
    // 2値化してドット感を保つ(文字のアンチエイリアス除去)
    const img = x.getImageData(0, top + rh + 6, W, 24);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = d[i] + d[i + 1] + d[i + 2];
      if (lum < 90) {
        d[i] = 10; d[i + 1] = 11; d[i + 2] = 22;
      }
    }
    x.putImageData(img, 0, top + rh + 6);
    // 走査線
    x.fillStyle = 'rgba(0,0,0,0.18)';
    for (let y = 0; y < H; y += 2) x.fillRect(0, y, W, 1);
  }
}

const WIN_LABEL: Record<SlotSymbol, string> = {
  seven: '777 BIG BONUS!!',
  bar: 'BAR FEVER!',
  bell: 'ベル コインレイン!',
  cherry: 'チェリー レイン',
  star: 'JPゲージ大UP!',
  blank: '',
};
