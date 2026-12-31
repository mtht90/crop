import { tr } from './lang';
import { DEBT, NODE, SHOW, fmt, usd, type Node, type StatId } from './data';
import { frame, headPlate, smallPlate } from './plate';
import type { Game, View } from './state';

const U = 113, $ = <T extends Element>(s: string, r: ParentNode) => r.querySelector(s) as T;
export type TreeHooks = { buy(n: Node): boolean; hover(): void; next(): void; log(): void; sell(): void; pay(): void; all(): void; ico(k: string): string; path(k: string): string };

/** 左上の札に金額を書く。桁が増えたら字を小さくして、札からはみ出さないようにする */
export function purse(e: HTMLElement, v: number, pt = false) { const s = pt ? fmt(v) + ' pt' : usd(v); if (e.textContent === s) return; e.textContent = s; let w = 0; for (const c of s) w += c === ',' ? 0.32 : c === ' ' ? 0.3 : 0.69; e.style.setProperty('--k', String(Math.min(1, 5.6 / w))); }
/** 小屋で開くスキルツリー。ます目に並び、買うと隣が見える。ドラッグで動かし、ホイールで拡大縮小する */
export class Tree {
  readonly el = document.createElement('div'); private box: HTMLElement; private pan: HTMLElement; private tip: HTMLElement; private g: Game; private h: TreeHooks; private x = 0; private y = 0; private k = 1; private u = 1; private moved = 0; private hot = ''; private seen = new Set<string>(); private btn = new Map<string, HTMLButtonElement>(); private raf = 0; private bg = 0;
  private nodes: Node[]; private pt: boolean;
  /** nodes: ならべるアップグレード。ポイントで買う物なら、次の農場へ行く画面になる */
  constructor(g: Game, h: TreeHooks, nodes: Node[]) {
    this.g = g; this.h = h; this.nodes = nodes; const pt = this.pt = !!nodes[0].pt; this.el.className = 'tree' + (pt ? ' pts' : ''); const R = 9 * U, NODES = nodes;
    const line = (a: Node, b: Node) => `<path data-l="${a.id}>${b.id}" class="b-${b.b}" pathLength="1" d="M${a.x * U} ${a.y * U}L${b.x * U} ${b.y * U}"/>`;
    this.el.innerHTML = `<div class="frame"></div><div class="field"><div class="pan"><svg class="lines" viewBox="${-R} ${-R} ${2 * R} ${2 * R}" style="left:${-R}px;top:${-R}px;width:${2 * R}px;height:${2 * R}px">${NODES.flatMap((n) => n.need.map((q) => line(NODE.get(q)!, n))).join('')}</svg>${NODES.map((n) => `<button class="nd b-${n.b}${n.big ? ' big' : ''}" data-id="${n.id}" style="left:${n.x * U}px;top:${n.y * U}px"><i></i>${h.ico(n.icon)}</button>`).join('')}</div></div>
      <div class="head">${headPlate(pt ? tr('消えない強化') : tr('スキルツリー'))}</div><div class="money"></div>
      <button class="nextday">${smallPlate(330)}<span>${pt ? tr('新しい農場') : tr('次の日')}<kbd>Space</kbd></span></button>${pt ? '' : tr`<button class="logs">${smallPlate(210)}<span>記録</span></button><button class="debt"><small>借金</small><b>${usd(DEBT)}</b><em>借金を返す</em></button><button class="all">${smallPlate(300)}<span>まとめて買う</span></button><button class="sell">${smallPlate(300)}<span>農場を売る</span></button>`}<div class="tip" hidden></div>`;
    this.box = $('.field', this.el); this.pan = $('.pan', this.el); this.tip = $('.tip', this.el); for (const b of this.el.querySelectorAll<HTMLButtonElement>('.nd')) this.btn.set(b.dataset.id!, b);
    $<HTMLElement>('.nextday', this.el).onclick = () => h.next(); if (!pt) for (const [k, f] of [['.logs', h.log], ['.debt', h.pay], ['.all', () => { h.all(); this.draw(); this.showTip(); }], ['.sell', h.sell]] as const) $<HTMLElement>(k, this.el).onclick = f;
    let drag: { x: number; y: number } | null = null;
    this.box.addEventListener('pointerdown', (e) => { this.moved = 0; if (e.button === 0) drag = { x: e.clientX, y: e.clientY }; });
    addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; this.moved += Math.abs(dx) + Math.abs(dy); drag = { x: e.clientX, y: e.clientY }; cancelAnimationFrame(this.raf); this.x += dx; this.y += dy; this.el.classList.toggle('grab', this.moved > 5); this.place(); });
    addEventListener('pointerup', () => { drag = null; this.el.classList.remove('grab'); });
    this.box.addEventListener('wheel', (e) => { e.preventDefault(); cancelAnimationFrame(this.raf); const r = this.box.getBoundingClientRect(), px = e.clientX - r.left - r.width / 2, py = e.clientY - r.top - r.height / 2, k = Math.max(0.42 * this.u, Math.min(1.7 * this.u, this.k * Math.exp(-e.deltaY * 0.0013))); this.x = px - ((px - this.x) / this.k) * k; this.y = py - ((py - this.y) / this.k) * k; this.k = k; this.place(); }, { passive: false });
    const at = (e: Event) => (e.target as Element).closest<HTMLElement>('.nd')?.dataset.id ?? '';
    this.el.addEventListener('pointerover', (e) => { const id = at(e); if (id !== this.hot) { this.hot = id; if (id) h.hover(); this.showTip(); } });
    this.el.addEventListener('focusin', (e) => { const id = at(e); if (id && (e.target as Element).matches(':focus-visible')) { this.hot = id; const n = NODE.get(id)!; this.glide(-n.x * U * this.k, -n.y * U * this.k, this.k); this.showTip(); } });
    this.box.addEventListener('click', (e) => {
      const id = at(e); if (!id || (e.detail && this.moved > 5)) return; const n = NODE.get(id)!, el = this.btn.get(id)!;
      if (this.g.own.has(id)) return; if (!h.buy(n)) { el.classList.remove('no'); void el.offsetWidth; el.classList.add('no'); return; }
      el.classList.add('got'); setTimeout(() => el.classList.remove('got'), 700); this.draw(); this.showTip();
    });
    addEventListener('resize', () => { if (this.el.offsetParent) { this.dress(); this.place(); } });
  }
  /** 枠を、いまの画面の大きさに合わせて描く */
  private dress() {
    const W = innerWidth, H = innerHeight, art = (x: number, y: number, s: number, r: number, k: number) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s / 512}) translate(-256 -256)"><path d="${this.h.path(['pumpkin', 'potato', 'carrot', 'tomato', 'sprout', 'corn'][k])}"/></g>`;
    const f = frame(W, H, art); this.u = f.u; $('.frame', this.el).innerHTML = f.svg; this.el.style.setProperty('--u', String(f.u)); this.bg = W;
  }
  open() { this.hot = ''; this.seen = new Set(this.nodes.filter((n) => this.g.view(n) !== 'none').map((n) => n.id)); if (this.bg !== innerWidth || !this.bg) this.dress(); else this.dress(); this.draw(); this.showTip(); this.focus(); }
  money(v: number) { const b = this.el.querySelector<HTMLElement>('.money b'); if (b) purse(b, this.pt ? this.g.points : v, this.pt); }
  private place() { this.pan.style.transform = `translate(${this.x}px, ${this.y}px) scale(${this.k})`; this.putTip(); }
  private glide(x: number, y: number, k: number) {
    cancelAnimationFrame(this.raf); const a = [this.x, this.y, this.k], t0 = performance.now(), T = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 420;
    const go = (now: number) => { const t = Math.max(0, Math.min(1, (now - t0) / T)), e = 1 - (1 - t) ** 3; this.x = a[0] + (x - a[0]) * e; this.y = a[1] + (y - a[1]) * e; this.k = a[2] + (k - a[2]) * e; this.place(); if (t < 1) this.raf = requestAnimationFrame(go); }; this.raf = requestAnimationFrame(go);
  }
  /** 見えている所が、ちょうど画面に入るように寄せる。小さくなりすぎるときは、まんなかを見せる */
  private focus() {
    const l = this.nodes.filter((n) => this.g.view(n) !== 'none'), xs = l.map((n) => n.x * U), ys = l.map((n) => n.y * U), W = this.box.clientWidth, H = this.box.clientHeight;
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), fit = Math.min(W / (x1 - x0 + 190), (H - 110 * this.u) / (y1 - y0 + 170)), k = Math.max(0.8 * this.u, Math.min(1.12 * this.u, fit));
    cancelAnimationFrame(this.raf); const z = fit >= k ? 1 : 0.35; this.k = k; this.x = -((x0 + x1) / 2) * k * z; this.y = -((y0 + y1) / 2) * k * z + 45 * this.u; this.place();
  }
  draw() {
    const g = this.g, NODES = this.nodes, cash = this.pt ? g.points : g.coins, view = new Map<string, View>(NODES.map((n) => [n.id, g.view(n)]));
    if (!this.pt) { $<HTMLElement>('.all', this.el).hidden = g.farm < 2 || !NODES.some((n) => g.canBuy(n)); $<HTMLElement>('.sell', this.el).hidden = !g.canSell; const d = $<HTMLButtonElement>('.debt', this.el); d.hidden = g.paid; d.disabled = !g.canPay; }
    for (const n of NODES) {
      const v = view.get(n.id)!, b = this.btn.get(n.id)!, can = v === 'open' && cash >= n.cost; if (v !== 'none' && !this.seen.has(n.id)) { this.seen.add(n.id); b.classList.add('new'); setTimeout(() => b.classList.remove('new'), 700); }
      b.className = b.className.replace(/ ?v-\w+| ?can| ?goal/g, '') + ` v-${v}${can ? ' can' : ''}${!this.pt && n === g.goal ? ' goal' : ''}`; b.tabIndex = v === 'none' ? -1 : 0; b.setAttribute('aria-label', `${n.name}。${n.desc}${v === 'own' ? tr('取得ずみ') : this.cost(n)}`);
    }
    for (const l of this.el.querySelectorAll<SVGPathElement>('[data-l]')) { const [a, b] = l.dataset.l!.split('>').map((k) => view.get(k)!); l.setAttribute('class', l.getAttribute('class')!.replace(/ s-\w+/g, '') + ' s-' + (a === 'none' || b === 'none' ? 'none' : a === 'own' && b === 'own' ? 'on' : 'dim')); }
  }
  private cost(n: Node) { return n.pt ? n.cost + ' pt' : usd(n.cost); }
  private showTip() {
    const n = NODE.get(this.hot), g = this.g, v = n ? g.view(n) : 'none'; this.tip.hidden = !n || v === 'none'; if (!n || this.tip.hidden) return; this.tip.className = 'tip b-' + n.b;
    const own = v === 'own', a = g.calc(n.id), z = g.calc('', n.id);
    const rows = (Object.keys(n.fx) as StatId[]).filter((k) => SHOW[k]).map((k) => { const [t, f] = SHOW[k]!; return `<li>${t}<span>${f(a[k])}<i></i><b>${f(z[k])}</b></span></li>`; }).join('');
    const lack = v === 'half', short = !own && (n.pt ? g.points : g.coins) < n.cost;
    this.tip.innerHTML = `<u></u><u></u><u></u><u></u><h4>${n.name}</h4><div class="in">${rows ? `<ul>${rows}</ul>` : `<p>${n.desc}</p>`}</div><div class="ft"><i></i><b class="${own ? 'ok' : short || lack ? 'no' : ''}">${own ? '<svg viewBox="0 0 24 24"><path d="M3 13l6 6L21 5" fill="none" stroke="currentColor" stroke-width="4"/></svg>' : (lack ? this.h.ico('lock') : '') + this.cost(n)}</b></div>`; this.putTip();
  }
  private putTip() {
    const n = NODE.get(this.hot); if (!n || this.tip.hidden) return; const r0 = this.box.getBoundingClientRect(), w = this.tip.offsetWidth * this.u, h = this.tip.offsetHeight * this.u, x = r0.left + r0.width / 2 + this.x + n.x * U * this.k, y = r0.top + r0.height / 2 + this.y + n.y * U * this.k, r = 56 * this.k + 10;
    const left = x + r + w > innerWidth - 14; this.tip.style.transform = `translate(${Math.round(left ? Math.max(10, x - r - w) : x + r)}px, ${Math.round(Math.max(12, Math.min(innerHeight - h - 12, y - h / 2)))}px) scale(${this.u})`;
  }
}
