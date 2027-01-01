import * as THREE from 'three';
import type { Assets } from './assets';
import { codeOf, label } from './keys';
import { tr } from './lang';
import { MAIL, NAMES, type From } from './mail';
import type { Game } from './state';

const W = 512, H = 732, PAD = 30, FONT = 'seed, sans-serif';
/** 画面の四角(携帯の中の座標) */
const X = 0.0187, Y0 = 0.0135, Y1 = 0.0667;
const INK: Record<From, string> = { bank: '#22365e', mother: '#d5631b', shop: '#1f6b47', hand: '#a3271f' };
/** 二つ折りの携帯。朝、左下から出てきて開き、読みおわるころに閉じてしまう。手に取ると、大きく見えて前のメールも読める */
export class Phone {
  readonly group = new THREE.Group(); private top: THREE.Object3D; private c = document.createElement('canvas'); private tex: THREE.CanvasTexture;
  /** 手に取っている */ near = false; /** 出しておく残りの秒 */ private stay = 0; private at = 0; private queue: number[] = []; private rise = 0; private fold = 0; private zoom = 0; private buzz = 0; private drawn = ''; private opened = false;
  sfx: (n: 'buzz' | 'flip' | 'hover', vol: number, rate?: number) => void = () => {};
  constructor(a: Assets) {
    this.top = a.rig('phoneTop'); this.group.add(this.top, a.rig('phoneBase')); this.c.width = W; this.c.height = H; this.tex = new THREE.CanvasTexture(this.c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
    const s = new THREE.Mesh(new THREE.PlaneGeometry(X * 2, Y1 - Y0), new THREE.MeshBasicMaterial({ map: this.tex, fog: false, toneMapped: false })); s.position.set(0, (Y0 + Y1) / 2, 0.0012); this.top.add(s);
    this.group.traverse((o) => { o.castShadow = o.receiveShadow = false; o.frustumCulled = false; }); this.group.visible = false;
  }
  get out() { return this.near || this.stay > 0 || this.queue.length > 0; }
  /** 画面に見えている度合い(0〜1) */
  get shown() { return this.rise; }
  /** 新しいメールが n 通届いた */
  ring(g: Game, n: number) { const l = g.mail!.length; for (let i = l - n; i < l; i++) this.queue.push(i); if (n && !this.stay) this.next(g); }
  private next(g: Game) { const i = this.queue.shift(); if (i === undefined) return; this.at = i; this.stay = this.long(g, i); this.buzz = 0.75; this.sfx('buzz', 0.55); }
  private long(g: Game, i: number) { const t = MAIL.get(g.mail![i][0])!.text(); return 3.6 + t.length * (/[ぁ-ん]/.test(t) ? 0.13 : 0.062); }
  /** 手に取る、しまう */
  toggle(g: Game) { if (this.near) return this.close(); if (!g.mail?.length) return; if (!this.out) this.at = g.mail.length - 1; this.near = true; this.queue = []; }
  close() { this.near = false; this.stay = 0; this.queue = []; }
  /** 前(-1)や次(1)のメール */
  turn(g: Game, d: number) { const n = Math.max(0, Math.min(g.mail!.length - 1, this.at + d)); if (n !== this.at) { this.at = n; this.sfx('hover', 0.5, 1.2); } }
  update(dt: number, g: Game, cam: THREE.PerspectiveCamera, sway: number) {
    const on = this.out, ease = (v: number, to: number, k: number) => { const e = v + (to - v) * (1 - Math.exp(-dt * k)); return Math.abs(e - to) < 0.002 ? to : e; };
    if (!this.near && this.stay > 0 && (this.stay -= dt) <= 0) { this.stay = 0; this.next(g); }
    this.buzz = Math.max(0, this.buzz - dt); const open = on && (this.near || this.buzz < 0.25);
    if (open && !this.opened && this.rise > 0.5) { this.opened = true; this.sfx('flip', 0.7); } else if (!on && this.opened) { this.opened = false; this.sfx('flip', 0.5, 0.8); }
    this.rise = ease(this.rise, on || this.fold > 0.35 ? 1 : 0, on ? 9 : 7); this.fold = ease(this.fold, this.opened ? 1 : 0, 13); this.zoom = ease(this.zoom, this.near ? 1 : 0, 12); this.group.visible = this.rise > 0.01; if (!this.group.visible) return;
    this.paint(g);
    // 画面の高さに対する割合で置くので、視野の広さが変わっても大きさは同じ
    const z = 0.2, half = z * Math.tan((cam.fov * Math.PI) / 360), part = 0.43 + this.zoom * 0.2, s = (part * 2 * half) / (Y1 - Y0), mid = ((Y0 + Y1) / 2) * s, lx = -half * cam.aspect + (0.058 / 2) * s, r = this.rise * this.rise * (3 - 2 * this.rise), jig = this.buzz > 0 && !this.opened ? Math.sin(this.buzz * 190) * 0.012 : 0;
    this.group.scale.setScalar(s); this.group.position.set(lx * (1 - this.zoom) + half * 0.02, half * (-0.19 + this.zoom * 0.14) - mid - (1 - r) * half * 1.7 + Math.sin(sway * 2) * half * 0.006, -z); this.group.rotation.set(-0.06 * (1 - this.zoom), 0.1 * (1 - this.zoom), -0.03 * (1 - this.zoom) + jig);
    const f = 1 - this.fold; this.top.rotation.x = f * (Math.PI - 0.02); this.top.position.z = f * 0.0105;
  }
  /** 画面をかく。同じ中身なら、なにもしない */
  private paint(g: Game) {
    const q = g.mail![this.at]; if (!q) return; const k = [q, this.near, g.mail!.length, label(codeOf('mail'))].join(); if (k === this.drawn) return; this.drawn = k;
    const c = this.c.getContext('2d')!, e = MAIL.get(q[0])!, n = g.mail!.length; c.textBaseline = 'alphabetic'; c.fillStyle = '#f4f7ee'; c.fillRect(0, 0, W, H);
    c.fillStyle = '#10151f'; c.fillRect(0, 0, W, 52); c.fillStyle = '#dfe8ee'; for (let i = 0; i < 4; i++) c.fillRect(PAD + i * 12, 38 - 7 * (i + 1) + 2, 8, 7 * (i + 1)); c.strokeStyle = '#dfe8ee'; c.lineWidth = 3; c.strokeRect(W - PAD - 46, 16, 40, 21); c.fillRect(W - PAD - 5, 22, 5, 9); for (let i = 0; i < 3; i++) c.fillRect(W - PAD - 41 + i * 11, 21, 8, 11); c.font = `700 27px ${FONT}`; c.textAlign = 'center'; c.fillText(tr`${q[1]}日目`, W / 2, 36);
    c.fillStyle = INK[e.from]; c.fillRect(0, 52, W, 92); c.textAlign = 'left'; c.fillStyle = '#fff'; c.font = `800 50px ${FONT}`; c.fillText(NAMES[e.from], PAD, 116);
    c.fillStyle = '#1a1712'; let size = 41, l = this.wrap(c, e.text(), size); while (l.length * size * 1.42 > H - 250 && size > 26) l = this.wrap(c, e.text(), --size); let y = 144 + 34 + size; for (const t of l) { c.font = `700 ${size}px ${FONT}`; const w = c.measureText(t).width; if (w > W - PAD * 2) c.font = `700 ${Math.floor((size * (W - PAD * 2)) / w)}px ${FONT}`; c.fillText(t, PAD, y); y += size * 1.42; }
    // 下の帯。手に持っているときは、めくる・閉じる
    c.fillStyle = '#10151f'; c.fillRect(0, H - 64, W, 64); c.font = `700 27px ${FONT}`; const cap = (t: string, x: number) => { const w = Math.max(38, c.measureText(t).width + 20); c.fillStyle = '#f6ead2'; c.beginPath(); c.roundRect(x - w, H - 51, w, 38, 7); c.fill(); c.fillStyle = '#10151f'; c.textAlign = 'center'; c.fillText(t, x - w / 2, H - 22); c.textAlign = 'left'; return w; };
    c.fillStyle = '#dfe8ee'; c.fillText(`${this.at + 1} / ${n}`, PAD, H - 22); if (this.near && n > 1) { const x = PAD + c.measureText(`${n} / ${n}`).width + 30; c.strokeStyle = '#f6ead2'; c.lineWidth = 4; c.beginPath(); c.roundRect(x, H - 52, 26, 40, 13); c.stroke(); c.fillStyle = '#ff9a1f'; c.beginPath(); c.roundRect(x + 9, H - 45, 8, 15, 4); c.fill(); }
    c.textAlign = 'right'; c.fillStyle = '#dfe8ee'; const t = this.near ? tr('とじる') : tr('手に取る'), w = c.measureText(t).width; c.fillText(t, W - PAD, H - 22); cap(label(codeOf('mail')), W - PAD - w - 12); this.tex.needsUpdate = true;
  }
  /** 言葉の途中で切れないように折り返す。ひらがなは前の言葉につなげ、句読点のあとで切る */
  private wrap(c: CanvasRenderingContext2D, s: string, size: number) {
    c.font = `700 ${size}px ${FONT}`; const max = W - PAD * 2, wide = (t: string) => c.measureText(t.trimEnd()).width, parts = Intl.Segmenter ? [...new Intl.Segmenter(document.documentElement.lang || 'ja', { granularity: 'word' }).segment(s)].map((q) => q.segment) : [...s], join: string[] = [], l: string[] = [''];
    for (const p of parts) { const q = join[join.length - 1]; if (q && (/^[、。」！？・,.!?%]/.test(p) || (/[$\d,]$/.test(q) && /^[\d,]/.test(p)) || /^(お|ご|左|右|かけ|\d+の?)$/.test(q) || (/[ァ-ヶー]$/.test(q) && /^[ァ-ヶ]/.test(p)) || (/^[ぁ-んー]+$/.test(p) && !/[、。？！ ]$/.test(q) && wide(q + p) < max * 0.96))) join[join.length - 1] += p; else join.push(p); }
    for (const p of join) { const q = l[l.length - 1]; if (q.trim() && wide(q + p) > max) l.push(p.trimStart()); else l[l.length - 1] = q + p; } return l;
  }
}
