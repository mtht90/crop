import { tr } from './lang';
import { key as keyCap } from './keys';
import { CROPS, FIELD, PACK, TRACKS, WARES, WARE, fmt, usd, type Node, type WareId } from './data';
import type { Game } from './state';
import type { Pics, Studio } from './studio';

type Hooks = { ico: (k: string) => string; pics: Pics; studio: Studio; seeds: (c: number, n: number) => boolean; buy: (n: Node) => boolean; ware: (k: WareId) => boolean; bomb: () => boolean; close: () => void; hover: () => void };
const pct = (v: number) => Math.round(v * 100) + '%', SX = 14, SY = 62, SW = 790, SH = (SW * 1240) / 1500;

/** 店の画面。左の棚で種をえらび、右の黒板で畑を強化する。1280×720 で組んで、画面に合わせて拡大する */
export class Store {
  readonly el = document.createElement('div'); private g: Game; private h: Hooks; private pick = 0; private hov = -1; /** 黒板のどちらの面か。0 畑 / 1 道具 / 2 機械 */ private side = 0; private html = new Map<Element, string>();
  constructor(g: Game, h: Hooks) {
    this.g = g; this.h = h; const el = this.el; el.className = 'stand';
    el.innerHTML = tr`<div class="sh"></div>${CROPS.map((c, i) => `<button class="hit" data-pick="${i}" aria-label="${c.name}"><span class="tg"></span></button>`).join('')}<div class="pop"></div><div class="bd"><nav>${[tr('畑'), tr('道具'), tr('機械')].map((t, i) => `<button data-side="${i}">${t}</button>`).join('')}</nav><section>${TRACKS.map((t) => `<div data-row="${t.id}"></div>`).join('')}</section>${[1, 2].map((k) => `<section>${WARES.filter((w) => w.side === k).map((w) => `<div data-row="${w.id}"></div>`).join('')}${k === 1 ? '<div data-row="bomb"></div>' : ''}</section>`).join('')}</div><button class="x" aria-label="閉じる">${keyCap('use')}</button>`;
    this.$('.sh').append(h.studio.canvas); this.$('.x').onclick = h.close;
    h.studio.onMove = (l) => l.forEach(([x, y], i) => { this.$(`[data-pick="${i}"]`).style.transform = `translate(${(SX + x * SW).toFixed(1)}px, ${(SY + y * SH + 16).toFixed(1)}px)`; });
    el.addEventListener('click', (e) => {
      const at = (e.target as Element).closest<HTMLElement>('[data-pick]'); if (at) { const c = +at.dataset.pick!; if (g.has(c) && c !== this.pick) { this.pick = c; h.hover(); this.draw(); } return; }
      const tab = (e.target as Element).closest<HTMLElement>('[data-side]'); if (tab) { if (this.side !== +tab.dataset.side!) { this.side = +tab.dataset.side!; h.hover(); this.draw(); } return; }
      const b = (e.target as Element).closest<HTMLElement>('button[data-k]'); if (!b) return; const key = b.dataset.k!, c = b.dataset.c; let ok = false;
      if (c) { ok = h.seeds(+c, +b.dataset.n!); if (ok) h.studio.hop(+c); } else if (b.dataset.t === 'bomb') ok = h.bomb(); else if (b.dataset.t! in WARE) ok = h.ware(b.dataset.t as WareId); else { const n = TRACKS.find((t) => t.id === b.dataset.t)!.nodes.find((q) => !g.own.has(q.id)); if (n) ok = h.buy(n); }
      this.draw(); const now = el.querySelector<HTMLElement>(`button[data-k="${key}"]`); now?.focus({ preventScroll: true }); const box = c ? this.$('.pop') : this.$(`[data-row="${b.dataset.t}"]`); box.classList.remove('got', 'no'); void box.offsetWidth; box.classList.add(ok ? 'got' : 'no');
    });
    el.addEventListener('pointerover', (e) => {
      const at = (e.target as Element).closest<HTMLElement>('[data-pick]'), c = at ? +at.dataset.pick! : -1; if (c !== this.hov) { this.hov = c; this.shelf(); }
      if ((e.target as Element).closest('button[data-k]:not(.dim)') && !(e.relatedTarget as Element | null)?.closest?.('button[data-k]')) h.hover();
    });
    el.addEventListener('pointerleave', () => { this.hov = -1; this.shelf(); }); addEventListener('resize', () => { if (el.isConnected && !el.closest('[hidden]')) this.fit(); });
  }
  private $(s: string) { return this.el.querySelector<HTMLElement>(s)!; }
  private put(s: string, t: string) { const e = this.$(s); if (this.html.get(e) !== t) { this.html.set(e, t); e.innerHTML = t; } return e; }
  private shelf() { this.h.studio.set(CROPS.map((_, i) => this.g.has(i)), this.pick, this.hov); }
  /** 画面の大きさに合わせる */
  private fit() { const k = Math.min(innerWidth / 1280, innerHeight / 720); this.el.style.transform = `translate(-50%, -50%) scale(${k})`; this.h.studio.open(Math.round(SW * k)); }
  open() { this.pick = this.g.seed; this.hov = -1; this.fit(); this.draw(); }
  close() { this.h.studio.close(); }
  /** いまの段と、次の段の中身 */
  private step(id: string, lv: number, next: Node | undefined): [string, string] {
    const g = this.g, st = g.st, to = next ? g.calc('', next.id) : st, t = TRACKS.find((q) => q.id === id)!;
    if (id === 'land') return [tr`${fmt(FIELD[st.field] ** 2)}株`, next ? tr`${fmt(FIELD[to.field] ** 2)}株` : '']; if (id === 'dung') return [tr`2個とれる ${pct(st.dbl)}`, next ? pct(to.dbl) : ''];
    return [t.names![lv], next ? t.names![lv + 1] : ''];
  }
  private draw() {
    const { g, h, pick: c } = this; this.shelf();
    CROPS.forEach((_, i) => { const on = g.has(i), b = this.put(`[data-pick="${i}"] .tg`, on ? tr`${usd(g.seedPrice(i, PACK))}<small>${fmt(g.seeds[i])}粒</small>` : h.ico('lock')).parentElement as HTMLButtonElement; b.classList.toggle('on', i === c); b.disabled = !on; });
    const p = this.put('.pop', tr`<h4>${CROPS[c].name}<small>${fmt(g.seeds[c])}粒</small></h4><div>${[PACK, PACK * 10, g.plot].map((n, i) => { const v = g.seedPrice(c, n); return `<button class="btn${v > g.coins ? ' dim' : ''}" data-k="s${c}-${i}" data-c="${c}" data-n="${n}"><i>+${fmt(n)}</i>${usd(v)}</button>`; }).join('')}</div>`);
    const at = SX + (c < 4 ? [213, 572, 932, 1294][c] : [404, 750, 1096][c - 4]) * (SW / 1500), w = p.offsetWidth / 2, px = Math.max(w + 12, Math.min(SX + SW - w + 14, at)); p.style.left = px + 'px'; p.style.setProperty('--t', at - px + 'px'); p.classList.toggle('far', c > 3);
    this.el.querySelectorAll<HTMLElement>('.bd section').forEach((q, i) => { q.hidden = i !== this.side; }); this.el.querySelectorAll('.bd nav button').forEach((q, i) => q.classList.toggle('on', i === this.side));
    for (const w of WARES) {
      const on = g.sells(w.id), n = g.count(w.id), soon = g.coming(w.id), v = g.price(w.id); this.put(`[data-row="${w.id}"]`, `<img src="${h.pics.tool[w.id]}" alt=""><p><b>${w.name}</b>${on ? `<small>${n - soon}${w.unit}</small>${soon ? tr`<em>朝 +${soon}</em>` : ''}` : ''}</p>${!on ? h.ico('lock') : n < w.max ? `<button class="btn${v > g.coins ? ' dim' : ''}" data-k="t${w.id}" data-t="${w.id}">${usd(v)}</button>` : ''}`).classList.toggle('off', !on);
    }
    this.put('[data-row="bomb"]', tr`<img src="${h.pics.tool.bomb}" alt=""><p><b>ボマー</b><small>${g.bombs}/${g.st.bombN}個</small></p><button class="btn${g.bombs >= g.st.bombN || g.bombPrice > g.coins ? ' dim' : ''}" data-k="tbomb" data-t="bomb">${usd(g.bombPrice)}</button>`);
    for (const t of TRACKS) {
      const lv = t.nodes.filter((n) => g.own.has(n.id)).length, n = t.nodes[lv] as Node | undefined, [now, to] = this.step(t.id, lv, n), l = h.pics.farm[t.id];
      this.put(`[data-row="${t.id}"]`, `<img src="${l[Math.min(l.length - 1, n ? lv + 1 : lv)]}" alt=""><p><b>${t.name}</b><small>${now}</small>${to ? `<em>${to}</em>` : ''}</p>${!n ? '' : g.view(n) !== 'open' ? h.ico('lock') : `<button class="btn${n.cost > g.coins ? ' dim' : ''}" data-k="t${t.id}" data-t="${t.id}">${usd(n.cost)}</button>`}`);
    }
  }
}
