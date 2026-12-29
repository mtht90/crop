import { CROPS, GROUPS, UPS, fmt, type Up } from './data';
import ICONS from './icons.json';
import { credits } from './credits';
import type { Game } from './state';

export const ico = (k: string) => `<svg viewBox="0 0 512 512" aria-hidden="true"><path d="${(ICONS as Record<string, string>)[k]}"/></svg>`;
const $ = <T extends HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T;
export type Hooks = { start(): void; close(): void; buy(u: Up): boolean; buySeed(c: number): boolean; pick(c: number): void; tool(t: 0 | 1): void; opt(): void; wipe(): void; hover(): void };

export class UI {
  shop = false; paused = true; private g: Game; private icons: string[]; private shown = 0; private gain = 0; private gainT = 0; private toastT = 0; private sig = ''; private goalText = '';
  constructor(g: Game, h: Hooks, icons: string[]) {
    this.g = g; this.icons = icons; this.shown = g.coins;
    $('#ui').innerHTML = `
    <div id="hud">
      <div id="money">${ico('coin')}<b></b><i></i></div>
      <div id="goal" hidden></div>
      <div id="cross"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="17" class="t"/><circle cx="24" cy="24" r="17" class="p" pathLength="100"/><circle cx="24" cy="24" r="2.6" class="d"/></svg><p></p></div>
      <div id="bagbox"><img alt=""><div><span>かご</span><b></b><u><s></s></u></div></div>
      <div id="tools"></div><div id="seeds"></div>
      <div id="shopbtn"><kbd>Tab</kbd>強化</div><div id="toast"></div><div id="way"><b>売り場</b><i></i></div>
    </div>
    <section id="shop" hidden><header><h2>強化</h2><div class="wallet">${ico('coin')}<b></b></div><button class="x"><kbd>Tab</kbd>畑にもどる</button></header><div class="cols"></div></section>
    <section id="menu"><div class="card"><h1>かりとり日和</h1><p class="lead">1本ずつ引っこ抜いて、売って、畑を広げよう。</p><button class="go">はじめる</button>
      <ul class="keys"><li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>歩く</li><li><kbd>Shift</kbd>走る</li><li><kbd>Space</kbd>とぶ</li><li><kbd>左クリック</kbd>抜く・掘る</li><li><kbd>右クリック</kbd>種をまく</li><li><kbd>ホイール</kbd>種をえらぶ</li><li><kbd>1</kbd><kbd>2</kbd>道具</li><li><kbd>Tab</kbd>強化</li></ul>
      <div class="opts"><label>見回す速さ<input id="o-sens" type="range" min="0.3" max="2.5" step="0.1"></label><label>効果音<input id="o-se" type="range" min="0" max="1" step="0.05"></label><label>音楽<input id="o-bgm" type="range" min="0" max="1" step="0.05"></label><label>画質<select id="o-quality"><option value="1.5">きれい</option><option value="1">ふつう</option><option value="0.7">軽い</option></select></label></div>
      <div class="foot"><button class="cr">素材とライセンス</button><button class="wipe">最初からやり直す</button></div><div class="credits" hidden></div></div></section>`;
    $('.go').onclick = () => h.start(); $('#shop .x').onclick = () => h.close();
    $('.cr').onclick = () => { const c = $('.credits'); c.hidden = !c.hidden; };
    $('.credits').innerHTML = credits.map(([t, l]) => `<h3>${t}</h3>` + l.map((c) => `<p><a href="${c[2]}" target="_blank" rel="noopener">${c[0]}</a> ${c[1]}(${c[3]})</p>`).join('')).join('') + '<p>どの素材も、色・大きさ・組み合わせを変えて使っています。</p>';
    const w = $<HTMLButtonElement>('.wipe'); w.onclick = () => { if (w.dataset.sure) h.wipe(); else { w.dataset.sure = '1'; w.textContent = '本当に消す(もう一度押す)'; setTimeout(() => { delete w.dataset.sure; w.textContent = '最初からやり直す'; }, 3500); } };
    for (const k of ['sens', 'se', 'bgm', 'quality'] as const) { const e = $<HTMLInputElement>('#o-' + k); e.value = String(g.opt[k]); e.oninput = () => { g.opt[k] = +e.value; h.opt(); }; }
    $('#shop .cols').onclick = (e) => { const b = (e.target as HTMLElement).closest('button'); if (!b) return; const s = b.dataset.seed; if (s !== undefined) { if (g.seeds[+s]) h.pick(+s); else h.buySeed(+s); } else h.buy(UPS.find((u) => u.id === b.dataset.up)!); this.sig = ''; this.drawShop(); };
    $('#shop .cols').addEventListener('pointerover', (e) => { if ((e.target as HTMLElement).closest('button') && !(e.relatedTarget as HTMLElement | null)?.closest?.('button')) h.hover(); });
    this.bars();
  }
  menu(on: boolean, first = false) { this.paused = on; $('#menu').hidden = !on; $('.go').textContent = first ? 'はじめる' : 'つづける'; document.body.classList.toggle('play', !on && !this.shop); }
  openShop(on: boolean) { this.shop = on; $('#shop').hidden = !on; document.body.classList.toggle('play', !on && !this.paused); this.sig = ''; if (on) this.drawShop(); }
  bars() {
    const g = this.g;
    $('#tools').innerHTML = [['hold', '手'], ['fork', 'フォーク']].map(([i, n], k) => (k && !g.st.fork ? '' : `<div class="slot${g.tool === k ? ' on' : ''}"><kbd>${k + 1}</kbd>${ico(i)}<span>${n}</span></div>`)).join('');
    $('#seeds').innerHTML = g.seeds.filter(Boolean).length < 2 ? '' : '<em>まく種</em>' + CROPS.map((c, i) => (g.seeds[i] ? `<div class="slot${g.seed === i ? ' on' : ''}"><img src="${this.icons[i]}" alt="${c.name}">${g.seed === i ? `<span>${c.name}</span>` : ''}</div>` : '')).join('');
  }
  earn(v: number) { this.gain += v; this.gainT = 1.1; }
  toast(s: string) { const t = $('#toast'); if (this.toastT > 1.2 && t.textContent === s) return; t.textContent = s; t.classList.remove('on'); void t.offsetWidth; t.classList.add('on'); this.toastT = 2.2; }
  goal(s: string) { if (s !== this.goalText) { this.goalText = s; const g = $('#goal'); g.innerHTML = s; g.hidden = !s; g.classList.remove('in'); void g.offsetWidth; g.classList.add('in'); } }
  /** 売り場の方向。画面の外なら端に出す */
  way(x: number, y: number, m: number) { const w = $('#way'); w.classList.toggle('on', m > 0); if (m > 0) { w.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`; $('i', w).textContent = Math.round(m) + 'm'; } }
  aim(progress: number, text: string) { const c = $('#cross'); c.style.setProperty('--p', String(Math.round(progress * 100))); c.classList.toggle('busy', progress > 0); const p = $('#cross p'); if (p.innerHTML !== text) p.innerHTML = text; }
  update(dt: number) {
    const g = this.g; this.shown += (g.coins - this.shown) * Math.min(1, dt * 12); if (Math.abs(g.coins - this.shown) < 0.6) this.shown = g.coins; $('#money b').textContent = fmt(this.shown);
    this.gainT -= dt; const i = $('#money i'); if (this.gainT > 0) { i.textContent = '+' + fmt(this.gain); i.style.opacity = '1'; } else { i.style.opacity = '0'; this.gain = 0; }
    this.toastT -= dt; if (this.toastT < 0) $('#toast').classList.remove('on');
    const n = g.bagCount, b = $('#bagbox'); $('b', b).textContent = `${n} / ${g.st.bag}`; $('s', b).style.width = Math.min(100, (n / g.st.bag) * 100) + '%'; b.classList.toggle('full', n >= g.st.bag);
    const top = g.bag.indexOf(Math.max(...g.bag)), im = $<HTMLImageElement>('img', b), src = this.icons[n ? top : g.seed]; if (im.src !== src) im.src = src;
    const can = UPS.some((u) => g.lv[u.id] < u.max && g.open(u) && g.coins >= g.cost(u)) || CROPS.some((c, k) => !g.seeds[k] && g.coins >= c.unlock); $('#shopbtn').classList.toggle('can', can);
    if (this.shop) this.drawShop();
  }
  drawShop() {
    const g = this.g, sig = JSON.stringify([g.lv, g.seeds, g.seed, UPS.map((u) => g.coins >= g.cost(u)), CROPS.map((c) => g.coins >= c.unlock)]); $('#shop .wallet b').textContent = fmt(g.coins); if (sig === this.sig) return; this.sig = sig;
    const card = (u: Up) => {
      const l = g.lv[u.id], max = l >= u.max, open = g.open(u), c = g.cost(u), can = !max && open && g.coins >= c;
      return `<button data-up="${u.id}" class="up${max ? ' max' : ''}${can ? ' can' : ''}${open ? '' : ' shut'}"${can ? '' : ' aria-disabled="true"'}><span class="ic">${ico(open ? u.icon : 'lock')}</span><span class="tx"><b>${u.name}</b></span><span class="pr">${max ? '最大' : ico('coin') + fmt(c)}</span><span class="ds"><small>${open ? u.desc : '先にフォークを買う'}</small><em>${u.show(l)}${max ? '' : ` <i>→ ${u.show(l + 1)}</i>`}</em></span>${u.max > 1 ? `<span class="pips">${Array.from({ length: u.max }, (_, i) => `<i${i < l ? ' class="on"' : ''}></i>`).join('')}</span>` : ''}</button>`;
    };
    const seed = CROPS.map((c, i) => { const own = g.seeds[i], can = !own && g.coins >= c.unlock; return `<button data-seed="${i}" class="up seed${own ? ' own' : ''}${can ? ' can' : ''}${g.seed === i ? ' sel' : ''}"${own || can ? '' : ' aria-disabled="true"'}><span class="ic"><img src="${this.icons[i]}" alt=""></span><span class="tx"><b>${c.name}</b><small>1個 ${fmt(g.value(i))}コイン・${Math.round(c.grow * g.st.grow)}秒</small></span><span class="pr">${own ? (g.seed === i ? 'まく種' : 'えらぶ') : ico('coin') + fmt(c.unlock)}</span></button>`; });
    $('#shop .cols').innerHTML = GROUPS.map((n, k) => `<div><h3>${n}</h3>${UPS.filter((u) => u.group === k).map(card).join('')}</div>`).join('') + `<div><h3>種</h3>${seed.join('')}</div>`;
  }
}
