import { BRANCH, NODE, NODES, SHOW, fmt, stats, type Branch, type Node, type StatId } from './data';
import type { Game, View } from './state';

const U = 132, $ = <T extends Element>(s: string, r: ParentNode) => r.querySelector(s) as T;
const LIST = Object.keys(BRANCH).filter((b) => b !== 'O') as Branch[];
export type TreeHooks = { buy(n: Node): boolean; hover(): void; ico(k: string): string };

/** 小屋で開くスキルツリー。ドラッグで動かし、ホイールで拡大縮小する */
export class Tree {
  readonly el = document.createElement('div'); private pan: HTMLElement; private tip: HTMLElement; private g: Game; private h: TreeHooks; private x = 0; private y = 0; private k = 0.8; private moved = 0; private hot = ''; private live = false; private seen = new Set<string>(); private btn = new Map<string, HTMLButtonElement>(); private raf = 0;
  constructor(g: Game, h: TreeHooks) {
    this.g = g; this.h = h; this.el.className = 'tree';
    const line = (a: Node, b: Node) => `<g data-l="${a.id}>${b.id}" class="b-${b.b}"><path class="w" d="M${a.x * U} ${a.y * U}L${b.x * U} ${b.y * U}"/><path class="c" pathLength="1" d="M${a.x * U} ${a.y * U}L${b.x * U} ${b.y * U}"/></g>`;
    this.el.innerHTML = `<div class="pan"><svg class="lines" viewBox="-1200 -1200 2400 2400">${NODES.flatMap((n) => n.need.map((q) => line(NODE.get(q)!, n))).join('')}</svg>${NODES.map((n) => `<button class="nd b-${n.b}" data-id="${n.id}" style="left:${n.x * U}px;top:${n.y * U}px"><span class="ic">${h.ico(n.icon)}</span><u>?</u><em></em></button>`).join('')}</div><div class="legend">${LIST.map((b) => `<button class="b-${b}" data-b="${b}"><i></i>${BRANCH[b].name}<b></b></button>`).join('')}<button class="all" data-b="*">${h.ico('expand')}全体</button></div><div class="tip" hidden></div>`;
    this.pan = $('.pan', this.el); this.tip = $('.tip', this.el); for (const b of this.el.querySelectorAll<HTMLButtonElement>('.nd')) this.btn.set(b.dataset.id!, b);
    let drag: { x: number; y: number } | null = null;
    this.el.addEventListener('pointerdown', (e) => { this.moved = 0; if (e.button === 0 && !(e.target as Element).closest('.legend')) drag = { x: e.clientX, y: e.clientY }; });
    addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; this.moved += Math.abs(dx) + Math.abs(dy); drag = { x: e.clientX, y: e.clientY }; this.x += dx; this.y += dy; this.el.classList.toggle('grab', this.moved > 5); this.place(); });
    addEventListener('pointerup', () => { drag = null; this.el.classList.remove('grab'); });
    this.el.addEventListener('wheel', (e) => { e.preventDefault(); cancelAnimationFrame(this.raf); const r = this.el.getBoundingClientRect(), px = e.clientX - r.left - r.width / 2, py = e.clientY - r.top - r.height / 2, k = Math.max(0.3, Math.min(1.5, this.k * Math.exp(-e.deltaY * 0.0013))); this.x = px - ((px - this.x) / this.k) * k; this.y = py - ((py - this.y) / this.k) * k; this.k = k; this.place(); }, { passive: false });
    const at = (e: Event) => (e.target as Element).closest<HTMLElement>('.nd')?.dataset.id ?? '';
    this.el.addEventListener('pointerover', (e) => { const id = at(e); if (id !== this.hot) { this.hot = id; if (id) h.hover(); this.showTip(); } });
    this.el.addEventListener('focusin', (e) => { const id = at(e); if (id && (e.target as Element).matches(':focus-visible')) { this.hot = id; const n = NODE.get(id)!; this.glide(-n.x * U * this.k, -n.y * U * this.k, this.k); this.showTip(); } });
    this.el.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('.legend button'); if (b) { this.focus(b.dataset.b as Branch | '*'); return; }
      const id = at(e); if (!id || (e.detail && this.moved > 5)) return; const n = NODE.get(id)!, el = this.btn.get(id)!;
      if (this.g.own.has(id)) return; if (!this.live || !h.buy(n)) { el.classList.remove('no'); void el.offsetWidth; el.classList.add('no'); return; }
      el.classList.add('got'); setTimeout(() => el.classList.remove('got'), 800); this.draw(); this.showTip();
    });
  }
  /** live: 買えるか(小屋の中だけ) */
  open(live: boolean) { this.live = live; this.hot = ''; this.seen = new Set(NODES.filter((n) => this.g.view(n) !== 'none').map((n) => n.id)); this.draw(); this.showTip(); this.focus('*', true); }
  private place() { this.pan.style.transform = `translate(${this.x}px, ${this.y}px) scale(${this.k})`; this.el.classList.toggle('far', this.k < 0.62); this.putTip(); }
  private glide(x: number, y: number, k: number) {
    cancelAnimationFrame(this.raf); const a = [this.x, this.y, this.k], t0 = performance.now(), T = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 420;
    const go = (now: number) => { const t = Math.max(0, Math.min(1, (now - t0) / T)), e = 1 - (1 - t) ** 3; this.x = a[0] + (x - a[0]) * e; this.y = a[1] + (y - a[1]) * e; this.k = a[2] + (k - a[2]) * e; this.place(); if (t < 1) this.raf = requestAnimationFrame(go); }; this.raf = requestAnimationFrame(go);
  }
  /** 見えている所が、ちょうど画面に入るように寄せる */
  focus(b: Branch | '*', now = false) {
    const l = NODES.filter((n) => this.g.view(n) !== 'none' && (b === '*' || n.b === b || n.id === 'o')); const xs = l.map((n) => n.x * U), ys = l.map((n) => n.y * U), W = this.el.clientWidth || innerWidth, H = this.el.clientHeight || innerHeight;
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), k = Math.max(0.3, Math.min(1.15, (W - 220) / (x1 - x0 + 120), (H - 170) / (y1 - y0 + 130))), x = -((x0 + x1) / 2) * k, y = -((y0 + y1) / 2) * k - 12;
    if (now) { cancelAnimationFrame(this.raf); this.x = x; this.y = y; this.k = k; this.place(); } else this.glide(x, y, k);
  }
  draw() {
    const g = this.g, view = new Map<string, View>(NODES.map((n) => [n.id, g.view(n)]));
    for (const n of NODES) {
      const v = view.get(n.id)!, b = this.btn.get(n.id)!, can = v === 'open' && g.coins >= n.cost, fresh = v !== 'none' && !this.seen.has(n.id); if (fresh) { this.seen.add(n.id); b.classList.add('new'); setTimeout(() => b.classList.remove('new'), 700); }
      b.className = b.className.replace(/ ?v-\w+| ?can| ?look/g, '') + ` v-${v}${can ? ' can' : ''}${this.live ? '' : ' look'}`; b.tabIndex = v === 'none' ? -1 : 0;
      $('em', b).innerHTML = v === 'open' || v === 'half' ? this.h.ico('coin') + fmt(n.cost) : ''; b.setAttribute('aria-label', v === 'shade' ? 'まだわからない強化' : `${n.name}。${n.desc}${v === 'own' ? '取得ずみ' : fmt(n.cost) + 'コイン'}`);
    }
    for (const l of this.el.querySelectorAll<SVGGElement>('[data-l]')) { const [a, b] = l.dataset.l!.split('>').map((k) => view.get(k)!); l.setAttribute('class', l.getAttribute('class')!.replace(/ s-\w+/g, '') + ' s-' + (b === 'none' || (a !== 'own' && b === 'shade' && a === 'none') ? 'none' : a === 'own' && b === 'own' ? 'on' : a === 'own' ? 'next' : 'dim')); }
    for (const b of LIST) { const l = NODES.filter((n) => n.b === b), e = $<HTMLElement>(`[data-b="${b}"]`, this.el); $('b', e).textContent = `${l.filter((n) => g.own.has(n.id)).length}/${l.length}`; e.classList.toggle('can', this.live && l.some((n) => g.canBuy(n))); e.hidden = l.every((n) => view.get(n.id) === 'none'); }
  }
  private showTip() {
    const n = NODE.get(this.hot), g = this.g, v = n ? g.view(n) : 'none'; this.tip.hidden = !n || v === 'none'; if (!n || this.tip.hidden) return; this.tip.className = 'tip b-' + n.b;
    if (v === 'shade') { this.tip.innerHTML = '<h4>まだわからない</h4><p>手前の強化を買うと、中身が見える。</p>'; this.putTip(); return; }
    const own = v === 'own', a = stats([...g.own].filter((k) => k !== n.id)), z = stats([...g.own, n.id]);
    const rows = (Object.keys(n.fx) as StatId[]).filter((k) => SHOW[k]).map((k) => { const [t, f] = SHOW[k]!; return own ? '' : `<li>${t}<span>${f(a[k])}<i>→</i><b>${f(z[k])}</b></span></li>`; }).join('');
    const miss = n.need.filter((q) => !g.own.has(q)).map((q) => `「${NODE.get(q)!.name}」`);
    this.tip.innerHTML = `<small>${n.b === 'O' ? '' : BRANCH[n.b].name}</small><h4>${n.name}</h4><p>${n.desc}</p>${rows ? `<ul>${rows}</ul>` : ''}${own ? '<div class="ft ok">取得ずみ</div>' : miss.length ? `<div class="ft need">先に${miss.join('と')}が必要</div>` : `<div class="ft${g.coins >= n.cost ? ' can' : ''}">${this.h.ico('coin')}${fmt(n.cost)}${!this.live ? '<span>買えるのは小屋だけ</span>' : g.coins < n.cost ? `<span>あと${fmt(Math.ceil(n.cost - g.coins))}</span>` : '<span>クリックで買う</span>'}</div>`}`; this.putTip();
  }
  private putTip() {
    const n = NODE.get(this.hot); if (!n || this.tip.hidden) return; const W = this.el.clientWidth, H = this.el.clientHeight, w = this.tip.offsetWidth, h = this.tip.offsetHeight, x = W / 2 + this.x + n.x * U * this.k, y = H / 2 + this.y + n.y * U * this.k, r = 46 * this.k + 14;
    const left = x + r + w > W - 10; this.tip.style.transform = `translate(${Math.round(left ? Math.max(10, x - r - w) : x + r)}px, ${Math.round(Math.max(8, Math.min(H - h - 8, y - h / 2)))}px)`;
  }
}
