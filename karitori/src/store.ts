import { CROPS, FIELD, PACK, TRACKS, fmt, usd, type Node } from './data';
import type { Game } from './state';

type Hooks = { ico: (k: string) => string; icons: string[]; seeds: (c: number, n: number) => boolean; buy: (n: Node) => boolean; close: () => void; hover: () => void };
const pct = (v: number) => Math.round(v * 100) + '%';

/** 店の画面。左に種、右に畑の強化 */
export class Store {
  readonly el = document.createElement('div'); private g: Game; private h: Hooks;
  constructor(g: Game, h: Hooks) {
    this.g = g; this.h = h; this.el.className = 'stand';
    this.el.innerHTML = '<div class="awn"></div><button class="x" aria-label="閉じる"><kbd>E</kbd></button><div class="cols"><div class="bags"></div><div class="farm"></div></div>';
    this.el.querySelector<HTMLElement>('.x')!.onclick = h.close;
    this.el.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('button[data-c], button[data-t]'); if (!b) return; let ok = false;
      if (b.dataset.c) ok = h.seeds(+b.dataset.c, +b.dataset.n!); else { const n = TRACKS.find((t) => t.id === b.dataset.t)!.nodes.find((q) => !g.own.has(q.id)); if (n) ok = h.buy(n); }
      const key = b.dataset.k; this.draw(); const now = this.el.querySelector<HTMLElement>(`button[data-k="${key}"]`); now?.closest('.row')?.classList.add(ok ? 'got' : 'no'); now?.focus({ preventScroll: true });
    });
    this.el.addEventListener('pointerover', (e) => { if ((e.target as Element).closest('button[data-k]:not(.dim)') && !(e.relatedTarget as Element | null)?.closest?.('button[data-k]')) h.hover(); });
  }
  /** いまの段と、次の段の中身 */
  private step(id: string, lv: number, next: Node | undefined): [string, string] {
    const g = this.g, st = g.st, to = next ? g.calc('', next.id) : st, t = TRACKS.find((q) => q.id === id)!;
    if (id === 'land') return [fmt(FIELD[st.field] ** 2) + '株', next ? fmt(FIELD[to.field] ** 2) + '株' : '']; if (id === 'dung') return ['2個とれる ' + pct(st.dbl), next ? pct(to.dbl) : ''];
    return [t.names![lv], next ? t.names![lv + 1] : ''];
  }
  draw() {
    const { g, h } = this, own = CROPS.map((_, i) => i).filter((i) => g.has(i)), lock = CROPS.findIndex((_, i) => !g.has(i));
    this.el.querySelector('.bags')!.innerHTML = own.map((c) => {
      const all = Math.max(PACK, g.room(c)), lots = [...new Set([PACK, PACK * 10, all])];
      return `<div class="row${g.seed === c ? ' on' : ''}"><img src="${h.icons[c]}" alt="${CROPS[c].name}"><p><b>${CROPS[c].name}</b><small>${usd(CROPS[c].price)} / ${CROPS[c].grow}秒</small></p><em>${fmt(g.seeds[c])}</em><div class="buy">${lots.map((n, i) => { const v = g.seedPrice(c, n); return `<button data-k="s${c}-${i}" data-c="${c}" data-n="${n}"${v > g.coins ? ' class="dim"' : ''}><i>+${fmt(n)}</i>${usd(v)}</button>`; }).join('')}</div></div>`;
    }).join('') + (lock > 0 ? `<div class="row shut"><img src="${h.icons[lock]}" alt="">${h.ico('lock')}</div>` : '');
    this.el.querySelector('.farm')!.innerHTML = TRACKS.map((t) => {
      const lv = t.nodes.filter((n) => g.own.has(n.id)).length, n = t.nodes[lv] as Node | undefined, [now, to] = this.step(t.id, lv, n);
      return `<div class="row">${h.ico(t.icon)}<p><b>${t.name}</b><small>${now}${to ? `<s></s><strong>${to}</strong>` : ''}</small><u>${t.nodes.map((_, i) => `<i${i < lv ? ' class="on"' : ''}></i>`).join('')}</u></p>${n ? `<button data-k="t${t.id}" data-t="${t.id}"${n.cost > g.coins ? ' class="dim"' : ''}>${usd(n.cost)}</button>` : ''}</div>`;
    }).join('');
  }
}
