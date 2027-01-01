// ゲームの表紙: タイトル、ポーズ、農場えらび、設定、クレジット
import { tr } from './lang';
import { fmt, usd } from './data';
import { credits } from './credits';
import { FEATS, type Feats, type Figure } from './feats';
import { ACTS, allowed, bind, key as cap, type Act } from './keys';
import { headPlate } from './plate';
import { Game, OPT, SLOT, SLOTS, TRY } from './state';
import { trials } from './trial';
import { ico } from './ui';

const $ = <T extends HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T;
/** PC版(アプリ)で動いているか */
const APP = /\bElectron\//.test(navigator.userAgent);
export type FrontHooks = { start(): void; opt(keys: unknown): void; wipe(): void; open(n: number): void; quit(): void; /** テストモード: 段階を選んで始める / お金をもらう / 一日を終えて小屋へ */ trial(n: number): void; cash(): void; home(): void; /** 言葉を変えて、開きなおす */ lang(): void; feats: Feats; trophy(f: Figure): string; sfx(k: 'hover' | 'click' | 'error'): void; crops: string[] };
type Opt = keyof typeof OPT; type Row = [Opt, string, 'bar', number, number, number, (v: number) => string] | [Opt, string, 'pick', [number, string][]];
const pct = (v: number) => `${Math.round(v * 100)}`, onOff: [number, string][] = [[0, tr('オフ')], [1, tr('オン')]];
const TABS: [string, Row[]][] = [
  [tr('画面'), [['lang', 'Language / 言語', 'pick', [[0, '日本語'], [1, 'English']]], ['quality', tr('画質'), 'pick', [[0.7, tr('軽い')], [1, tr('ふつう')], [1.5, tr('きれい')]]], ['fov', tr('視野の広さ'), 'bar', 60, 95, 1, String], ['bright', tr('明るさ'), 'bar', 0.7, 1.4, 0.05, pct], ['bob', tr('歩くときのゆれ'), 'pick', onOff], ['gore', tr('流血'), 'pick', onOff], ['fps', tr('フレーム数の表示'), 'pick', onOff]]],
  [tr('音'), [['all', tr('全体'), 'bar', 0, 1, 0.05, pct], ['se', tr('効果音'), 'bar', 0, 1, 0.05, pct], ['bgm', tr('音楽'), 'bar', 0, 1, 0.05, pct]]],
  [tr('操作'), [['sens', tr('マウスの感度'), 'bar', 0.3, 2.5, 0.1, (v) => v.toFixed(1)], ['flip', tr('上下を逆にする'), 'pick', onOff], ['duck', tr('しゃがみ'), 'pick', [[0, tr('押しているあいだ')], [1, tr('押して切りかえ')]]]]],
];

export class Front {
  readonly el = document.createElement('section'); /** title: タイトル / pause: とちゅう / '': 遊んでいる */ mode: 'title' | 'pause' | '' = 'title'; private g: Game; private h: FrontHooks; private sheet = ''; private tab = 0; private wait: Act | '' = ''; private sure = -1;
  constructor(g: Game, h: FrontHooks) {
    this.g = g; this.h = h; this.el.id = 'menu';
    this.el.innerHTML = `<div class="root"><h1><img src="./logo.svg" alt="Crop 'Til You Drop"></h1><nav></nav></div><div class="sheet" hidden></div><small class="ver">Ver. ${__VER__}</small>`;
    this.el.addEventListener('mouseover', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('nav button, .slot-c'); if (b && !b.classList.contains('on')) this.light(b); });
    this.el.addEventListener('focusin', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('.root nav button'); if (b) this.light(b); });
  }
  private light(b: HTMLElement) { for (const o of b.parentElement!.children) o.classList.toggle('on', o === b); this.h.sfx('hover'); }
  show(mode: 'title' | 'pause' | '', first = false) {
    this.mode = mode; this.el.hidden = !mode; this.el.className = mode; this.close(); if (!mode) return; const saved = Array.from({ length: SLOTS }, (_, n) => Game.peek(n)), me = mode === 'title' && !first ? this.g : null, b: [string, string, string?][] = mode === 'pause' ? [['go', tr('再開')], ...(TRY >= 0 ? [['try', tr('段階をえらぶ'), trials()[TRY]?.name], ['cash', tr('お金をもらう'), usd(this.g.coins)], ...(this.g.phase === 'hut' ? [] : [['home', tr('一日を終える')]])] as [string, string, string?][] : []), ['set', tr('設定')], ['ach', tr('実績')], ['quit', tr('タイトルへ')]] : [['go', first ? tr('はじめる') : tr('つづける'), me ? tr`${me.past + me.day}日目　${usd(me.coins)}` : ''], ...(saved.some(Boolean) || !first ? [['farms', tr('農場をえらぶ')] as [string, string]] : []), ...(__SITE__ ? [] : [['try', tr('テストモード')] as [string, string]]), ['set', tr('設定')], ['ach', tr('実績')], ['cr', tr('クレジット')], ...(APP ? [['bye', tr('ゲームを終える')] as [string, string]] : [])];
    $('nav', this.el).innerHTML = b.map(([c, t, s], i) => `<button class="${c}${i ? '' : ' on'}"><span>${t}</span>${s ? `<em>${s}</em>` : ''}</button>`).join('');
    const on = (c: string, f: () => void) => { const e = $('nav .' + c, this.el); if (e) e.onclick = () => { this.h.sfx('click'); f(); }; };
    $('nav .go', this.el).onclick = () => this.h.start(); on('set', () => this.open('set')); on('farms', () => this.open('farms')); on('cr', () => this.open('cr')); on('ach', () => this.open('ach')); on('quit', () => this.h.quit()); on('bye', () => window.close()); on('try', () => this.open('try')); on('home', () => this.h.home()); on('cash', () => { this.h.cash(); $('nav .cash em', this.el).textContent = usd(this.g.coins); });
  }
  close() { this.sheet = ''; this.wait = ''; this.sure = -1; $('.sheet', this.el).hidden = true; this.el.classList.remove('deep'); }
  open(k: 'set' | 'farms' | 'cr' | 'ach' | 'try') {
    this.sheet = k; const e = $('.sheet', this.el); e.hidden = false; this.el.classList.add('deep'); e.className = 'sheet s-' + k;
    e.innerHTML = tr`<header>${headPlate({ set: tr('設定'), farms: tr('農場をえらぶ'), cr: tr('クレジット'), ach: tr('実績'), try: tr('テストモード') }[k])}</header><div class="body"></div><button class="back"><kbd>Esc</kbd>もどる</button>`;
    $('.back', e).onclick = () => { this.h.sfx('click'); this.close(); }; if (k === 'set') this.settings(); else if (k === 'farms') this.farms(); else if (k === 'ach') this.shelf(); else if (k === 'try') this.trial(); else this.staff();
  }
  private get body() { return $('.sheet .body', this.el); }

  // ---- 設定
  private settings() {
    const [, rows] = TABS[this.tab], o = this.g.opt, full = this.tab === 0 && document.fullscreenEnabled;
    this.body.innerHTML = tr`<nav class="tabs">${TABS.map(([t], i) => `<button class="${i === this.tab ? 'on' : ''}">${t}</button>`).join('')}</nav><div class="rows-o">${full ? this.pick('full', tr('全画面'), onOff, document.fullscreenElement ? 1 : 0) : ''}${rows.map((r) => (r[2] === 'bar' ? `<label class="r"><span>${r[1]}</span><i class="bar"><input id="o-${r[0]}" type="range" min="${r[3]}" max="${r[4]}" step="${r[5]}" value="${o[r[0]]}"></i><b></b></label>` : this.pick(r[0], r[1], r[3], o[r[0]]))).join('')}</div>${this.tab === 2 ? `<div class="keys-o">${(Object.keys(ACTS) as Act[]).map((a) => `<button data-a="${a}"><span>${ACTS[a][0]}</span>${cap(a)}</button>`).join('')}</div>` : ''}<button class="reset">はじめの設定にもどす</button>`;
    this.body.querySelectorAll<HTMLElement>('.tabs button').forEach((b, i) => { b.onclick = () => { this.tab = i; this.wait = ''; this.h.sfx('click'); this.settings(); }; });
    for (const r of rows) if (r[2] === 'bar') { const e = $<HTMLInputElement>('#o-' + r[0], this.body), out = e.closest('label')!.querySelector('b')!, draw = () => { out.textContent = r[6](+e.value); e.style.setProperty('--k', String((+e.value - r[3]) / (r[4] - r[3]))); }; draw(); e.oninput = () => { o[r[0]] = +e.value; draw(); this.h.opt(this.binds); }; e.onchange = () => this.h.sfx('click'); }
    for (const e of this.body.querySelectorAll<HTMLElement>('.pick')) { const id = e.dataset.o!, l = id === 'full' ? onOff : (rows.find((r) => r[0] === id) as Extract<Row, { 2: 'pick' }>)[3], go = (d: number) => { const now = id === 'full' ? (document.fullscreenElement ? 1 : 0) : o[id as Opt], n = l.findIndex(([v]) => v === now), v = l[(n + d + l.length) % l.length][0]; this.h.sfx('click'); if (id === 'full') { void (v ? this.fill() : document.exitFullscreen()).then(() => this.sheet === 'set' && this.settings()).catch(() => this.h.sfx('error')); return; } o[id as Opt] = v; this.h.opt(this.binds); if (id === 'lang') return this.h.lang(); this.settings(); }; const [a, b] = e.querySelectorAll('button'); a.onclick = () => go(-1); b.onclick = () => go(1); }
    for (const e of this.body.querySelectorAll<HTMLElement>('.keys-o button')) e.onclick = () => { this.h.sfx('click'); this.settings(); this.wait = e.dataset.a as Act; const n = $(`[data-a="${this.wait}"]`, this.body); n.classList.add('wait'); n.querySelector('kbd')!.textContent = tr('キーを押す'); };
    $('.reset', this.body).onclick = () => { this.h.sfx('click'); Object.assign(o, OPT); this.binds = undefined; this.h.opt(null); this.settings(); };
  }
  /** 変えたキーだけ */
  binds: unknown;
  private pick(id: string, t: string, l: [number, string][], v: number) { const n = Math.max(0, l.findIndex(([k]) => k === v)); return tr`<div class="r pick" data-o="${id}"><span>${t}</span><i><button aria-label="前">◀</button><u>${l[n][1]}</u><button aria-label="次">▶</button></i></div>`; }
  /** 全画面。Ctrl+W などをブラウザにとられないようにする(使えるブラウザだけ) */
  private async fill() { await document.documentElement.requestFullscreen(); try { await (navigator as unknown as { keyboard?: { lock(k?: string[]): Promise<void> } }).keyboard?.lock(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyQ', 'KeyF', 'KeyR', 'ControlLeft', 'Space']); } catch { /* なくてもよい */ } }

  // ---- 農場
  private farms() {
    this.body.innerHTML = `<div class="slots">${Array.from({ length: SLOTS }, (_, n) => { const p = Game.peek(n); return tr`<div class="slot-c${n === SLOT ? ' on' : ''}${p ? '' : ' none'}"><div class="fr"><button class="in"><h3>農場 ${n + 1}</h3>${p ? tr`<div class="im">${p.own.map((c) => `<img src="${this.h.crops[c]}" alt="">`).join('')}</div><strong>${p.day}日目</strong><b>${usd(p.coins)}</b>${p.paid ? tr('<em>完済</em>') : ''}` : tr`<div class="im"><img src="${this.h.crops[0]}" alt=""></div><strong>あたらしく始める</strong>`}</button></div>${p ? `<button class="del">${this.sure === n ? tr('本当に消す') : tr('消す')}</button>` : ''}</div>`; }).join('')}</div>`;
    this.body.querySelectorAll<HTMLElement>('.slot-c').forEach((e, n) => { $('.in', e).onclick = () => { this.h.sfx('click'); if (n === SLOT) this.h.start(); else this.h.open(n); }; const d = $('.del', e); if (d) { d.classList.toggle('sure', this.sure === n); d.onclick = () => { this.h.sfx('click'); if (this.sure !== n) { this.sure = n; this.farms(); return; } this.sure = -1; if (n === SLOT) this.h.wipe(); else { Game.wipe(n); this.farms(); } }; } });
  }

  // ---- テストモード。その目標を買った次の朝から始まる
  private trial() {
    this.body.innerHTML = `<div class="tries">${trials().map((q, i) => `<button${i === TRY ? ' class="on"' : ''}>${ico(q.icon)}<span>${q.name}</span></button>`).join('')}</div><p class="note">${tr('保存している農場は変わりません')}</p>`;
    this.body.querySelectorAll<HTMLElement>('.tries button').forEach((e, n) => { e.onpointerenter = () => this.h.sfx('hover'); e.onclick = () => { this.h.sfx('click'); this.h.trial(n); }; });
  }

  // ---- 実績。飾りにカーソルを合わせると、下に名前と条件が出る
  private shelf() {
    const got = this.h.feats.got, row = 9, card = (i: number) => {
      const f = FEATS[i], e = $('.plate', this.body); if (!f) { e.innerHTML = `<strong>${got.size}<small> / ${FEATS.length}</small></strong>`; return; }
      const on = got.has(f.id), hide = f.secret && !on, t = !on && !hide && f.to && f.to(this.g); e.innerHTML = `<div><h3>${hide ? '？？？' : f.name}</h3><p>${hide ? '' : f.desc}</p></div>${t ? `<u><s style="width:${Math.min(100, (t[0] / t[1]) * 100)}%"></s></u><b>${fmt(Math.min(t[0], t[1]))} / ${fmt(t[1])}</b>` : ''}`;
    };
    this.body.innerHTML = `<div class="case">${Array.from({ length: Math.ceil(FEATS.length / row) }, (_, r) => `<div>${FEATS.slice(r * row, r * row + row).map((f, i) => `<button class="${got.has(f.id) ? 'on' : ''}" data-f="${r * row + i}" aria-label="${f.secret && !got.has(f.id) ? '？？？' : f.name}"><img src="${this.h.trophy(f.fig)}" alt=""></button>`).join('')}</div>`).join('')}</div><div class="plate"></div>`; card(-1);
    for (const b of this.body.querySelectorAll<HTMLElement>('.case button')) { b.onpointerenter = () => { card(+b.dataset.f!); this.h.sfx('hover'); }; b.onfocus = () => card(+b.dataset.f!); } $('.case', this.body).onpointerleave = () => card(-1);
  }

  // ---- クレジット
  private staff() { this.body.innerHTML = tr`<div class="credits">${credits.map(([t, l]) => `<h3>${t}</h3>` + l.map((c) => `<p><a href="${c[2]}" target="_blank" rel="noopener">${c[0]}</a><span>${c[1]}</span><small>${c[3]}</small></p>`).join('')).join('')}<p class="end">どの素材も、色・大きさ・組み合わせを変えて使っています。</p></div>`; }

  /** メニューが出ているときのキー。使ったら true */
  press(e: KeyboardEvent) {
    if (this.wait) { e.preventDefault(); const a = this.wait; if (e.code !== 'Escape') { if (!allowed(e.code)) { this.h.sfx('error'); return true; } this.binds = bind(a, e.code); this.h.opt(this.binds); } this.wait = ''; this.h.sfx('click'); this.settings(); return true; }
    if (e.code === 'Escape' && !e.repeat) { if (this.sheet) { this.h.sfx('click'); this.close(); } else if (this.mode === 'pause') this.h.start(); return true; }
    if (this.sheet) return true; const l = [...this.el.querySelectorAll<HTMLElement>('.root nav button')], n = l.findIndex((b) => b.classList.contains('on')), d = e.code === 'ArrowDown' || e.code === 'KeyS' ? 1 : e.code === 'ArrowUp' || e.code === 'KeyW' ? -1 : 0;
    if (d) { e.preventDefault(); this.light(l[(n + d + l.length) % l.length]); } else if ((e.code === 'Enter' || e.code === 'Space') && !e.repeat) { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); l[Math.max(0, n)].click(); }
    return true;
  }
}
