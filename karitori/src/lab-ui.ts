import { tr } from './lang';
import { key as keyCap } from './keys';
import { CROPS, fmt } from './data';
import { LAST, QUICK, ROLES, pure, type Gene, type Look, type Plant } from './genes';
import { LINES, type Game } from './state';

type Hooks = { shot: (c: number, l: Look) => string; slide: (g: Gene, seed: number) => string; crops: string[]; close: () => void; tick: () => void; chalk: () => void; good: () => void; bad: () => void; redraw: () => void };
/** ひも3組の色 */
const CORD = ['#a884dd', '#5f9fe0', '#e06aa2'], GRAIN = '#ff9a1f', W = 1600, H = 1000;
/** 黒板の中の、粒の場所と、役目の行 */
const SPOT = (i: number): [number, number] => [250, 118 + (i >> 1) * 300 + (i & 1) * 158], ROW = (k: number): [number, number] => [900, 92 + k * 163];

/** 粒の小さな絵。わからなければ、うすい丸 */
export function strands(g: Gene | null) {
  let s = ''; for (let p = 0; p < 3; p++) for (let k = 0; k < 2; k++) { const x = 11 + p * 48 + k * 21; s += `<path d="M${x} 4Q${x + (k ? 5 : -5)} 22 ${x} 40" stroke="${CORD[p]}" stroke-width="5" fill="none" stroke-linecap="round"/>`; for (let l = 0; l < 2; l++) { const on = g !== null && (g >> (k * 6 + p * 2 + l)) & 1; s += `<circle cx="${x + (k ? 1.6 : -1.6)}" cy="${12 + l * 20}" r="${on ? 7.4 : 5.4}" fill="${on ? GRAIN : g === null ? '#7d8f84' : '#f2f0dc'}" stroke="#14100a" stroke-width="1.6"/>`; } }
  return `<svg class="str" viewBox="0 0 140 44" aria-hidden="true">${s}</svg>`;
}
const pips = (n: number | null, c: string) => `<i class="pip" style="--c:${c}">${n === null ? '<em>?</em>' : [0, 1, 2, 3, 4].map((k) => `<s class="${k < n ? 'on' : ''}"></s>`).join('')}</i>`;
export const marks = (r: [number, number] | null) => tr`<p class="mk"><b>早さ</b>${pips(r && r[0], '#c8f06a')}<b>長もち</b>${pips(r && r[1], '#7fe6cc')}</p>`;

/** 顕微鏡と黒板の画面。1280×720 で組んで、画面に合わせて拡大する */
export class LabUI {
  readonly scope = document.createElement('div'); readonly board = document.createElement('div'); /** 黒板に出している作物 */ crop = 0;
  private g: Game; private h: Hooks; private chalk: HTMLCanvasElement; private pick = -1; private at: [number, number] | null = null; private moved = false; private focus = 0; private sharp = 0.5; private on: Plant[] = []; private shown: 'scope' | 'board' | '' = ''; private mark = -1; private naming = 0;
  constructor(g: Game, h: Hooks, chalk: HTMLCanvasElement) {
    this.g = g; this.h = h; this.chalk = chalk; this.scope.className = 'stand scope'; this.board.className = 'stand blk';
    this.scope.innerHTML = tr`<button class="x" aria-label="閉じる">${keyCap('use')}</button><div class="lens"></div><div class="knob"><input type="range" min="0" max="1" step="0.005" aria-label="ピント"></div><div class="tray"></div>`;
    this.board.innerHTML = tr`<button class="x" aria-label="閉じる">${keyCap('use')}</button><nav></nav><div class="wood"></div><aside><header></header><div class="cards"></div></aside>`;
    this.scope.querySelector<HTMLElement>('.x')!.onclick = this.board.querySelector<HTMLElement>('.x')!.onclick = h.close;
    const r = this.scope.querySelector('input')!; r.oninput = () => { this.focus = +r.value; this.blur(); }; addEventListener('wheel', (e) => { if (this.shown !== 'scope') return; e.preventDefault(); this.focus = Math.max(0, Math.min(1, this.focus + Math.sign(e.deltaY) * 0.035)); r.value = String(this.focus); this.blur(); }, { passive: false });
    this.scope.querySelector('.tray')!.addEventListener('click', (e) => { const b = (e.target as Element).closest<HTMLElement>('[data-id]'); if (!b) return; const i = this.g.plants.findIndex((q) => q.id === +b.dataset.id!); if (i >= 0) { h.tick(); this.load(i); } });
    this.board.querySelector('nav')!.addEventListener('click', (e) => { const b = (e.target as Element).closest<HTMLElement>('[data-c]'); if (b) { this.crop = +b.dataset.c!; this.pick = -1; this.naming = 0; h.tick(); this.draw(); } });
    this.board.querySelector('.cards')!.addEventListener('click', (e) => { const b = (e.target as Element).closest<HTMLElement>('button[data-id]'); if (!b) return; const q = this.g.plants.find((p) => p.id === +b.dataset.id!); if (!q) return; const l = this.g.fruit(q.c, q.g); if (l[0] >= 5 && l[1] >= 5 && this.naming !== q.id) { this.naming = q.id; this.cards(); this.board.querySelector<HTMLInputElement>('.cards input')?.focus(); return; } this.g.choose(q, this.board.querySelector<HTMLInputElement>('.cards input')?.value.trim() ?? ''); this.naming = 0; h.good(); this.draw(); });
    this.board.addEventListener('keydown', (e) => { if (e.target instanceof HTMLInputElement) { e.stopPropagation(); if (e.key === 'Enter') this.board.querySelector<HTMLElement>(`button[data-id="${this.naming}"]`)?.click(); else if (e.key === 'Escape') { this.naming = 0; this.cards(); } } });
    // チョークで線を引く
    const box = this.board.querySelector<HTMLElement>('.wood')!, xy = (e: PointerEvent): [number, number] => { const b = this.chalk.getBoundingClientRect(); return [((e.clientX - b.left) / b.width) * W, ((e.clientY - b.top) / b.height) * H]; }, spot = ([x, y]: [number, number]) => { for (let i = 0; i < 6; i++) { const [a, b] = SPOT(i); if (Math.abs(x - a) < 170 && Math.abs(y - b) < 74) return i; } return -1; }, row = ([x, y]: [number, number]) => { for (let k = 0; k < 6; k++) { const [a, b] = ROW(k); if (x > a - 90 && Math.abs(y - b) < 80) return k; } return -1; };
    box.addEventListener('pointerdown', (e) => { const p = xy(e), i = spot(p); if (i >= 0) { if (this.g.lab.mark[this.crop][i] === 2) return; const again = this.pick === i; this.pick = i; this.at = p; this.moved = false; if (again) this.pick = -1; box.setPointerCapture(e.pointerId); h.tick(); this.paint(); return; } const k = row(p); if (k >= 0 && this.pick >= 0) this.link(this.pick, k); });
    box.addEventListener('pointermove', (e) => { const p = xy(e); if (this.at && this.pick >= 0) { this.moved ||= Math.hypot(p[0] - this.at[0], p[1] - this.at[1]) > 40; this.at = p; if (this.moved) this.paint(); } else { const i = spot(p); box.style.cursor = i >= 0 || (this.pick >= 0 && row(p) >= 0) ? 'pointer' : ''; if (i !== this.mark) { this.mark = i; this.dim(); } } });
    box.addEventListener('pointerup', (e) => { if (!this.at) return; const p = xy(e), i = this.pick; this.at = null; if (this.moved && i >= 0) { const k = row(p); this.pick = -1; if (k >= 0) this.link(i, k); else { this.link(i, -1); } } this.paint(); });
    addEventListener('resize', () => this.fit());
  }
  private fit() { const k = Math.min(innerWidth / 1280, innerHeight / 720); for (const e of [this.scope, this.board]) e.style.transform = `translate(-50%, -50%) scale(${k})`; }
  private link(i: number, k: number) { const L = this.g.lab; if (k < 0 && L.guess[this.crop][i] < 0) return; if (this.g.line(this.crop, i, k)) this.h.chalk(); else { this.h.bad(); const w = this.board.querySelector('header')!; w.classList.remove('no'); void (w as HTMLElement).offsetWidth; w.classList.add('no'); } this.pick = -1; this.draw(); }
  open(k: 'scope' | 'board' | '') {
    this.shown = k; this.scope.hidden = k !== 'scope'; this.board.hidden = k !== 'board'; this.fit(); this.pick = -1; this.naming = 0; if (k === 'scope') { const i = this.g.plants.findIndex((q) => !q.seen); this.load(Math.max(0, i)); } else if (k === 'board') { if (!this.g.has(this.crop)) this.crop = 0; const l = this.g.plants; if (!l.some((q) => q.c === this.crop) && l[0]) this.crop = l[0].c; this.board.querySelector('.wood')!.append(this.chalk); this.draw(); } else this.paint();
  }
  // ---- 顕微鏡 ----
  /** i 番目の株から、見られる枚数だけのせる */
  private load(i: number) {
    const l = this.g.plants, n = this.g.st.labS, first = l[i]; this.on = first ? (n > 1 ? [first, ...l.filter((q) => q !== first && !q.seen), ...l.filter((q) => q !== first && q.seen)].slice(0, n) : [first]) : [];
    if (this.on.some((q) => !q.seen)) { do this.sharp = 0.12 + Math.random() * 0.76; while (Math.abs(this.sharp - this.focus) < 0.25); }
    const e = this.scope.querySelector<HTMLElement>('.lens')!; e.dataset.n = String(Math.min(6, Math.max(1, this.on.length))); e.innerHTML = this.on.map((q) => `<div><img src="${this.h.slide(q.g, q.id)}" alt=""></div>`).join('') || '<div></div>'; const r = this.scope.querySelector('input')!; if (this.on.every((q) => q.seen)) { this.focus = this.sharp; } r.value = String(this.focus); this.blur();
  }
  private blur() {
    const d = Math.abs(this.focus - this.sharp), v = Math.max(0, d - 0.02); for (const i of this.scope.querySelectorAll<HTMLElement>('.lens img')) i.style.filter = v ? `blur(${(v * 62).toFixed(1)}px) brightness(${(1 + v * 0.25).toFixed(2)})` : '';
    if (d < 0.035 && this.on.some((q) => !q.seen)) { for (const q of this.on) q.seen = true; this.g.study(); this.h.good(); } this.tray();
  }
  private tray() { const t = this.scope.querySelector('.tray')!, s = this.g.plants.map((q) => `<button data-id="${q.id}" class="${this.on.includes(q) ? 'on' : ''}"><img src="${this.h.shot(q.c, this.g.lookOf(q.c, q.g))}" alt="${CROPS[q.c].name}">${strands(q.seen ? q.g : null)}</button>`).join(''); if (t.innerHTML !== s && this.last !== s) { this.last = s; t.innerHTML = s; } }
  private last = '';
  // ---- 黒板 ----
  draw() {
    const { g } = this, L = g.lab, c = this.crop; this.board.querySelector('nav')!.innerHTML = CROPS.map((q, i) => (g.has(i) ? `<button data-c="${i}" class="${i === c ? 'on' : ''}"><img src="${this.h.crops[i]}" alt="${q.name}"></button>` : '')).join('');
    const b = L.breed[c], n = L.next[c], r = b && g.fruit(c, b.g); this.board.querySelector('header')!.innerHTML = tr`<p>${[...Array(LINES)].map((_, i) => `<i class="ck${i < LINES - L.drawn ? '' : ' off'}"></i>`).join('')}<span>答え合わせは明日の朝</span></p><div class="now"><img src="${b ? this.h.shot(c, g.lookOf(c, b.g)) : this.h.crops[c]}" alt=""><div><h4>${b?.name ? esc(b.name) : tr('まいている種')}</h4>${marks(r ?? [0, 0])}${n ? tr('<em>明日から変わる</em>') : ''}</div></div>`; this.cards(); this.paint();
  }
  private cards() {
    const { g } = this, L = g.lab, c = this.crop, now = g.plants.filter((q) => q.c === c), old = [...new Set(L.log[c])].filter((v) => !now.some((q) => q.g === v && q.seen && g.known(q))).reverse().slice(0, 60), pic = (v: Gene) => this.h.shot(c, g.lookOf(c, v));
    this.board.querySelector('.cards')!.innerHTML = now.map((q) => { const k = g.known(q), same = L.next[c]?.g === q.g || (!L.next[c] && L.breed[c]?.g === q.g); return `<div class="cd" data-g="${q.seen ? q.g : ''}"><img src="${pic(q.g)}" alt=""><div>${strands(q.seen ? q.g : null)}${marks(k ? g.fruit(c, q.g) : null)}</div>${this.naming === q.id ? tr`<input maxlength="12" placeholder="品種の名前" aria-label="品種の名前">` : ''}${k ? `<button class="btn${same ? ' dim' : ''}" data-id="${q.id}">${same ? tr('決まり') : tr('種にする')}</button>` : ''}${q.seen && pure(q.g) ? tr('<u>そろい</u>') : ''}</div>`; }).join('') + old.map((v) => `<div class="cd old" data-g="${v}"><img src="${pic(v)}" alt=""><div>${strands(v)}${marks(g.fruit(c, v))}</div></div>`).join(''); this.dim();
  }
  /** 粒にカーソルを合わせると、その粒を持っている株だけ明るくなる */
  private dim() { const i = this.pick >= 0 ? this.pick : this.mark; for (const e of this.board.querySelectorAll<HTMLElement>('.cd')) e.classList.toggle('no', i >= 0 && !(e.dataset.g !== '' && ((+e.dataset.g! >> i) & 1) + ((+e.dataset.g! >> (i + 6)) & 1))); }
  /** 黒板の絵。3D の黒板にも、同じ絵が出る */
  paint() {
    const g = this.chalk.getContext('2d')!, L = this.g.lab, c = this.crop; let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; g.clearRect(0, 0, W, H); g.lineCap = g.lineJoin = 'round';
    const ch = (f: (j: (v: number) => number) => void, w: number, co: string, a = 0.5) => { g.strokeStyle = co; for (let k = 0; k < 3; k++) { g.globalAlpha = a; g.lineWidth = w * (1 - 0.25 * k); g.beginPath(); f((v) => v + (rnd() - 0.5) * 3); g.stroke(); } g.globalAlpha = 1; }, tx = (t: string, x: number, y: number, s: number, co: string, a = 1) => { g.globalAlpha = a; g.fillStyle = co; g.font = `800 ${s}px seed, sans-serif`; g.textBaseline = 'middle'; g.fillText(t, x, y); g.globalAlpha = 1; };
    for (let p = 0; p < 3; p++) for (const d of [-38, 38]) { const y0 = SPOT(p * 2)[1] - 62, y1 = SPOT(p * 2 + 1)[1] + 62, x = 250 + d; ch((j) => { g.moveTo(j(x), y0); g.bezierCurveTo(x + 26, y0 + 90, x - 26, y1 - 90, x, y1); }, 17, CORD[p]); }
    for (let i = 0; i < 6; i++) { const [x, y] = SPOT(i), hot = this.pick === i; for (const d of [-38, 38]) { g.beginPath(); g.arc(x + d, y, hot ? 34 : 28, 0, 7); g.fillStyle = L.mark[c][i] === 2 ? GRAIN : '#24382f'; g.fill(); ch(() => g.arc(x + d, y, hot ? 34 : 28, 0, 7), hot ? 9 : 6, hot ? '#fff' : '#ffc88a'); } }
    ROLES.forEach(([n, s, co], k) => { const [x, y] = ROW(k); tx(n, x, y - 22, 58, co); tx(s, x, y + 36, 32, '#f8f1de', 0.86); });
    const line = (i: number, x1: number, y1: number, co: string, m: number) => { const [a, b] = SPOT(i), x0 = a + 92, at = (t: number): [number, number] => { const q = 1 - t, mx = (x0 + x1) / 2; return [q * q * q * x0 + 3 * q * q * t * mx + 3 * q * t * t * mx + t * t * t * x1, q * q * q * b + 3 * q * q * t * b + 3 * q * t * t * y1 + t * t * t * y1]; }, seg = (u: number, v: number, w: number, al: number, droop = 0) => ch((j) => { for (let n = 0; n <= 24; n++) { const t = u + ((v - u) * n) / 24, [x, y] = at(t), e = droop * (droop > 0 && u === 0 ? n / 24 : 1 - n / 24) ** 2; g[n ? 'lineTo' : 'moveTo'](j(x), j(y + e)); } }, w, co, al);
      if (m === 3) { seg(0, 0.4, 9, 0.4, 70); seg(0.6, 1, 9, 0.4, 70); const [x, y] = at(0.5); ch(() => { g.moveTo(x - 24, y - 24); g.lineTo(x + 24, y + 24); g.moveTo(x + 24, y - 24); g.lineTo(x - 24, y + 24); }, 11, '#ff8a75'); } else if (m === 2) { seg(0, 1, 13, 0.6); const [x, y] = at(0.5); g.beginPath(); g.arc(x, y, 40, 0, 7); g.fillStyle = '#24382f'; g.fill(); ch(() => { g.moveTo(x - 24, y); g.lineTo(x - 6, y + 20); g.lineTo(x + 28, y - 24); }, 13, co); } else { g.setLineDash([26, 24]); seg(0, 1, 9, 0.5); g.setLineDash([]); if (m === 4) { const [x, y] = at(0.5); g.fillStyle = '#24382f'; g.fillRect(x - 118, y - 28, 236, 56); tx(tr('株が足りない'), x - 104, y, 34, '#ffd9a8'); } } };
    for (let i = 0; i < 6; i++) { const r = L.guess[c][i]; if (r < 0 || (this.pick === i && this.at && this.moved)) continue; const [x, y] = ROW(r); line(i, x - 34, y - 8, ROLES[r][2], L.mark[c][i]); } if (this.pick >= 0 && this.at && this.moved) line(this.pick, this.at[0], this.at[1], '#ffffff', 1);
    if (this.shown !== 'board') { const im = this.icon(c); if (im) { g.globalAlpha = 0.95; g.drawImage(im, 22, 20, 120, 120); g.globalAlpha = 1; } } this.h.redraw();
  }
  private icons: HTMLImageElement[] = [];
  private icon(c: number) { let i = this.icons[c]; if (!i) { i = this.icons[c] = new Image(); i.onload = () => { if (this.shown !== 'board' && this.crop === c) this.paint(); }; i.src = this.h.crops[c]; } return i.complete && i.naturalWidth ? i : null; }
}
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
/** 見ている株の札(画面のまんなかの下) */
export const tag = (g: Game, q: Plant) => `${strands(q.seen ? q.g : null)}${marks(g.known(q) ? g.fruit(q.c, q.g) : null)}`;
/** 種の説明(育つ時間と、もち) */
export const gain = (r: [number, number]) => tr`育つ時間 ×${QUICK[r[0]]}　もち ×${fmt(LAST[r[1]])}`;
