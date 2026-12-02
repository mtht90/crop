// 筐体上部の液晶(スロット・JPゲージ・ストック)。アニメ調の絵柄を Canvas に描く。
import * as THREE from 'three';
import type { SlotSpin, SlotSymbol } from '../sim/game.ts';
import { sparkle } from './coinArt.ts';

const SYMS: SlotSymbol[] = ['seven', 'bell', 'cherry', 'bar', 'star', 'blank'];
const INK = '#1d0f33';
const JP_FONT = '"Mochiy Pop One", "Zen Maru Gothic", sans-serif';
const NUM_FONT = '"Lilita One", "Arial Black", sans-serif';

/** 主線つきでパスを塗る */
function inked(x: CanvasRenderingContext2D, fill: string | CanvasGradient, lw: number) {
  x.lineJoin = 'round';
  x.lineWidth = lw;
  x.strokeStyle = INK;
  x.stroke();
  x.fillStyle = fill;
  x.fill();
}

export function drawSymbol(x: CanvasRenderingContext2D, s: SlotSymbol, cx: number, cy: number, size: number) {
  x.save();
  x.translate(cx, cy);
  x.scale(size / 100, size / 100);
  switch (s) {
    case 'seven': {
      x.font = `110px ${NUM_FONT}`;
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.lineJoin = 'round';
      x.lineWidth = 22;
      x.strokeStyle = INK;
      x.strokeText('7', 0, 6);
      x.lineWidth = 10;
      x.strokeStyle = '#ffd84a';
      x.strokeText('7', 0, 6);
      x.fillStyle = '#ff3355';
      x.fillText('7', 0, 6);
      x.save();
      x.beginPath();
      x.rect(-60, 8, 120, 60);
      x.clip();
      x.fillStyle = '#c4002a';
      x.fillText('7', 0, 6);
      x.restore();
      sparkle(x, -22, -30, 12);
      break;
    }
    case 'bar': {
      x.beginPath();
      x.roundRect(-48, -28, 96, 56, 14);
      inked(x, '#2b2b40', 8);
      x.font = `40px ${NUM_FONT}`;
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillStyle = '#ffffff';
      x.fillText('BAR', 0, 3);
      x.fillStyle = 'rgba(255,255,255,0.25)';
      x.beginPath();
      x.roundRect(-40, -22, 80, 12, 6);
      x.fill();
      break;
    }
    case 'bell': {
      x.beginPath();
      x.moveTo(-42, 28);
      x.quadraticCurveTo(-34, 16, -30, -6);
      x.quadraticCurveTo(-26, -46, 0, -46);
      x.quadraticCurveTo(26, -46, 30, -6);
      x.quadraticCurveTo(34, 16, 42, 28);
      x.closePath();
      inked(x, '#ffcf2e', 8);
      x.fillStyle = '#e89a00';
      x.beginPath();
      x.moveTo(8, -44); x.quadraticCurveTo(28, -40, 30, -6); x.quadraticCurveTo(34, 16, 42, 28); x.lineTo(14, 28);
      x.quadraticCurveTo(20, -10, 8, -44);
      x.fill();
      x.beginPath();
      x.arc(0, 36, 11, 0, Math.PI * 2);
      inked(x, '#ffcf2e', 7);
      x.fillStyle = '#fff6c0';
      x.beginPath();
      x.ellipse(-14, -18, 6, 16, 0.3, 0, Math.PI * 2);
      x.fill();
      break;
    }
    case 'cherry': {
      x.lineCap = 'round';
      x.strokeStyle = INK;
      x.lineWidth = 12;
      x.beginPath();
      x.moveTo(-20, 12); x.quadraticCurveTo(-4, -26, 18, -44);
      x.moveTo(22, 16); x.quadraticCurveTo(14, -16, 18, -44);
      x.stroke();
      x.strokeStyle = '#4cc04c';
      x.lineWidth = 6;
      x.stroke();
      for (const [cx2, cy2] of [[-22, 26], [22, 28]]) {
        x.beginPath();
        x.arc(cx2, cy2, 22, 0, Math.PI * 2);
        inked(x, '#ff3355', 7);
        x.fillStyle = '#c4002a';
        x.beginPath();
        x.arc(cx2 + 6, cy2 + 6, 15, 0, Math.PI * 2);
        x.fill();
        x.fillStyle = '#fff';
        x.beginPath();
        x.ellipse(cx2 - 8, cy2 - 8, 5, 8, 0.6, 0, Math.PI * 2);
        x.fill();
      }
      break;
    }
    case 'star': {
      x.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 ? 22 : 50;
        x.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      x.closePath();
      inked(x, '#5fd2ff', 8);
      x.fillStyle = '#2f8cff';
      x.beginPath();
      x.moveTo(0, 4); x.lineTo(29, 40); x.lineTo(0, 22); x.lineTo(-29, 40); x.closePath();
      x.fill();
      sparkle(x, -10, -12, 10);
      break;
    }
    case 'blank':
      x.fillStyle = 'rgba(29,15,51,0.18)';
      x.beginPath();
      x.arc(0, 0, 10, 0, Math.PI * 2);
      x.fill();
      break;
  }
  x.restore();
}

const W = 1024, H = 420;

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
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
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
    if (now - this.lastDraw < 1 / 30) return;
    this.lastDraw = now;
    this.draw(now, info);
    this.tex.needsUpdate = true;
  }

  private draw(now: number, info: { stock: number; jp: number; fever: number; checker: boolean }) {
    const x = this.x;
    // 背景:夜空のグラデと放射線
    const g = x.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#2a1a5e');
    g.addColorStop(1, '#5a2a7e');
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);
    x.save();
    x.translate(W / 2, H * 0.4);
    x.rotate(now * (info.fever > 0 ? 0.8 : 0.15));
    for (let i = 0; i < 16; i++) {
      x.rotate(Math.PI / 8);
      x.fillStyle = info.fever > 0 ? `hsla(${(i * 45 + now * 200) % 360},90%,65%,0.25)` : 'rgba(255,255,255,0.06)';
      x.beginPath();
      x.moveTo(0, 0);
      x.lineTo(-90, -800);
      x.lineTo(90, -800);
      x.closePath();
      x.fill();
    }
    x.restore();
    // リール窓
    const rw = 230, rh = 250, top = 34;
    const reach = this.inReach;
    for (let i = 0; i < 3; i++) {
      const rx = W / 2 - rw * 1.5 - 20 + i * (rw + 20);
      x.fillStyle = INK;
      x.beginPath();
      x.roundRect(rx - 8, top - 8, rw + 16, rh + 16, 26);
      x.fill();
      const blink = reach && i === 2;
      if (blink) {
        x.strokeStyle = `hsl(${(now * 720) % 360},100%,65%)`;
        x.lineWidth = 10;
        x.stroke();
      }
      x.fillStyle = '#fffaf0';
      x.beginPath();
      x.roundRect(rx, top, rw, rh, 20);
      x.fill();
      x.save();
      x.clip();
      const spinning = this.spin && this.spinT < this.stops[i];
      if (spinning) {
        const o = this.offsets[i];
        const idx = Math.floor(o);
        const frac = o - idx;
        for (let k = -1; k <= 1; k++) {
          const s = SYMS[(((idx + k + i * 2) % SYMS.length) + SYMS.length) % SYMS.length];
          drawSymbol(x, s, rx + rw / 2, top + rh / 2 + (k + frac - 0.5) * 150, 120);
        }
        // スピード線
        x.fillStyle = 'rgba(255,250,240,0.55)';
        x.fillRect(rx, top, rw, rh);
        x.strokeStyle = 'rgba(29,15,51,0.18)';
        x.lineWidth = 3;
        for (let k = 0; k < 6; k++) {
          const lx = rx + 20 + ((k * 37 + now * 900) % (rw - 40));
          x.beginPath();
          x.moveTo(lx, top + 10);
          x.lineTo(lx, top + rh - 10);
          x.stroke();
        }
      } else {
        const sp = this.spin ?? this.result;
        const s: SlotSymbol = sp ? sp.reels[i] : SYMS[i];
        const won = !this.spin && this.result?.win && this.resultT < 2.5;
        const bounce = won ? 1 + 0.08 * Math.abs(Math.sin(now * 10)) : 1;
        drawSymbol(x, s, rx + rw / 2, top + rh / 2, 150 * bounce);
      }
      // 窓の上下の影(円筒っぽさ)
      const sg = x.createLinearGradient(0, top, 0, top + rh);
      sg.addColorStop(0, 'rgba(29,15,51,0.35)');
      sg.addColorStop(0.18, 'rgba(29,15,51,0)');
      sg.addColorStop(0.82, 'rgba(29,15,51,0)');
      sg.addColorStop(1, 'rgba(29,15,51,0.35)');
      x.fillStyle = sg;
      x.fillRect(rx, top, rw, rh);
      x.restore();
    }
    // ストック(ハート型ではなく丸いランプ)
    for (let i = 0; i < 5; i++) {
      const on = i < info.stock;
      const cy = 64 + i * 52;
      x.beginPath();
      x.arc(66, cy, 18, 0, Math.PI * 2);
      inked(x, on ? '#ff5fa2' : '#3a2a5a', 6);
      if (on) sparkle(x, 60, cy - 6, 7);
    }
    // JP ゲージ
    const gx = W - 92, gy = 34, gh = 250;
    x.beginPath();
    x.roundRect(gx, gy, 46, gh, 23);
    inked(x, '#24154a', 8);
    const jh = (gh - 10) * Math.min(1, info.jp);
    if (jh > 2) {
      const jg = x.createLinearGradient(0, gy + gh, 0, gy);
      jg.addColorStop(0, '#ff8a00');
      jg.addColorStop(1, '#ffe14a');
      x.fillStyle = jg;
      x.beginPath();
      x.roundRect(gx + 5, gy + gh - 5 - jh, 36, jh, 18);
      x.fill();
    }
    this.outlined(x, 'JP', gx + 23, gy + gh + 40, `38px ${NUM_FONT}`, '#ffd84a', 8);

    // 下段メッセージ
    let msg: string;
    let col = '#ffffff';
    let edge = '#ff5fa2';
    if (reach) {
      msg = 'リーチ!!';
      col = '#ffffff';
      edge = `hsl(${(now * 600) % 360},100%,55%)`;
    } else if (this.result && this.resultT < 2.5) {
      msg = this.result.win ? WIN_LABEL[this.result.win] : 'おしい…!';
      col = this.result.win ? '#ffe14a' : '#ffffff';
      edge = this.result.win ? '#ff3355' : '#6a5a8a';
    } else if (this.messageT > 0) {
      msg = this.message;
    } else if (!info.checker) {
      msg = 'チェッカー封印中';
      edge = '#7a4aff';
    } else if (info.fever > 0) {
      msg = `FEVER ${info.fever.toFixed(1)}`;
      edge = '#ff3355';
    } else {
      msg = 'チェッカーを狙え!';
      edge = '#2f8cff';
    }
    const scale = reach ? 1 + 0.05 * Math.sin(now * 20) : 1;
    x.save();
    x.translate(W / 2, top + rh + 66);
    x.scale(scale, scale);
    this.outlined(x, msg, 0, 0, `58px ${JP_FONT}`, col, 14, edge);
    x.restore();
  }

  private outlined(x: CanvasRenderingContext2D, t: string, cx: number, cy: number, font: string, fill: string, lw: number, edge = INK) {
    x.font = font;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.lineJoin = 'round';
    x.lineWidth = lw + 8;
    x.strokeStyle = INK;
    x.strokeText(t, cx, cy);
    x.lineWidth = lw;
    x.strokeStyle = edge;
    x.strokeText(t, cx, cy);
    x.fillStyle = fill;
    x.fillText(t, cx, cy);
  }
}

const WIN_LABEL: Record<SlotSymbol, string> = {
  seven: '777 ビッグボーナス!!',
  bar: 'BAR フィーバー!',
  bell: 'ベル コインレイン!',
  cherry: 'チェリー レイン!',
  star: 'JPゲージ大UP!',
  blank: '',
};
