import { CROPS, HOLES, fmt } from './data';
import ICONS from './icons.json';
import { credits } from './credits';
import { PURSES, clockPlate, smallPlate } from './plate';
import type { Game } from './state';
import { Tree, type TreeHooks } from './tree';

const path = (k: string) => (ICONS as Record<string, string>)[k];
export const ico = (k: string) => `<svg viewBox="0 0 512 512" aria-hidden="true"><path d="${path(k)}"/></svg>`;
const $ = <T extends HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T;
export type Hooks = { start(): void; sleep(): void; opt(): void; hole(): void; wipe(): void } & Pick<TreeHooks, 'buy' | 'hover'>;
const clock = (s: number) => { s = Math.max(0, Math.ceil(s)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

export class UI {
  shop = false; paused = true; /** 小屋の画面 */ inHut = false; readonly tree: Tree; private g: Game; private icons: string[]; private shown = 0; private gain = 0; private gainT = 0; private toastT = 0; private goalText = '';
  constructor(g: Game, h: Hooks, icons: string[]) {
    this.g = g; this.icons = icons; this.shown = g.coins;
    $('#ui').innerHTML = `
    <div id="hud">
      <div id="money"><div class="money"></div><div class="chips"></div></div>
      <div id="goal" hidden></div>
      <div id="cross"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="17" class="t"/><circle cx="24" cy="24" r="17" class="p" pathLength="100"/><circle cx="24" cy="24" r="2.6" class="d"/></svg><p></p></div>
      <div id="clock">${clockPlate(ico('sun') + ico('moon'))}</div>
      <div id="tools"></div><div id="seeds"></div>
      <div id="pitbox" hidden>${ico('hole')}<span>つづけて</span><b></b></div>
      <div id="bagbox">${smallPlate(330)}<img alt=""><span></span><b></b><u><s></s></u></div>
      <div id="toast"></div><div id="way"><b></b><i></i></div>
    </div>
    <section id="shop" hidden></section>
    <section id="report" hidden><div class="paper"><h2></h2><div class="rows"></div><div class="sum"></div><div class="notes"></div><button class="next">スキルツリーを開く</button></div></section>
    <div id="fade"></div>
    <section id="menu"><div class="card"><h1>かりとり日和</h1><p class="lead">引っこ抜いて、穴へ運んで、小屋で強くなろう。</p><button class="go">はじめる</button>
      <ul class="keys"><li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>歩く</li><li><kbd>Shift</kbd>走る</li><li><kbd>左クリック</kbd>抜く / 押したまま運ぶ</li><li><kbd>Space</kbd>とぶ</li><li><kbd>右クリック</kbd>種をまく</li><li><kbd>ホイール</kbd>種をえらぶ</li><li><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd>道具</li><li><kbd>Esc</kbd>休む</li></ul>
      <div class="opts"><label>見回す速さ<input id="o-sens" type="range" min="0.3" max="2.5" step="0.1"></label><label>効果音<input id="o-se" type="range" min="0" max="1" step="0.05"></label><label>音楽<input id="o-bgm" type="range" min="0" max="1" step="0.05"></label><label>画質<select id="o-quality"><option value="1.5">きれい</option><option value="1">ふつう</option><option value="0.7">軽い</option></select></label></div>
      <div class="draft"><h2>デザイン案</h2><div><span>穴</span>${HOLES.map((h, i) => `<button data-hole="${i}">${h.name}</button>`).join('')}</div><div><span>お金の札</span>${PURSES.map((h, i) => `<button data-purse="${i}">${h.name}</button>`).join('')}</div><div class="demo"><div class="money"></div></div></div>
      <div class="foot"><button class="cr">素材とライセンス</button><button class="wipe">最初からやり直す</button></div><div class="credits" hidden></div></div></section>`;
    $('.go').onclick = () => h.start(); $('#report .next').onclick = () => { $('#report').hidden = true; this.openTree(true); };
    this.tree = new Tree(g, { buy: h.buy, hover: h.hover, next: h.sleep, log: () => this.report(), ico, path }); $('#shop').append(this.tree.el);
    $('.cr').onclick = () => { const c = $('.credits'); c.hidden = !c.hidden; };
    $('.credits').innerHTML = credits.map(([t, l]) => `<h3>${t}</h3>` + l.map((c) => `<p><a href="${c[2]}" target="_blank" rel="noopener">${c[0]}</a> ${c[1]}(${c[3]})</p>`).join('')).join('') + '<p>どの素材も、色・大きさ・組み合わせを変えて使っています。</p>';
    const w = $<HTMLButtonElement>('.wipe'); w.onclick = () => { if (w.dataset.sure) h.wipe(); else { w.dataset.sure = '1'; w.textContent = '本当に消す(もう一度押す)'; setTimeout(() => { delete w.dataset.sure; w.textContent = '最初からやり直す'; }, 3500); } };
    for (const k of ['sens', 'se', 'bgm', 'quality'] as const) { const e = $<HTMLInputElement>('#o-' + k); e.value = String(g.opt[k]); e.oninput = () => { g.opt[k] = +e.value; h.opt(); }; }
    for (const e of document.querySelectorAll<HTMLElement>('.draft button')) e.onclick = () => { if (e.dataset.hole) { g.opt.hole = +e.dataset.hole; h.hole(); } else g.opt.purse = +e.dataset.purse!; h.opt(); this.skin(); };
    this.skin(); this.bars();
  }
  /** えらんだデザイン案を反映する */
  skin() {
    const o = this.g.opt, P = PURSES[o.purse] ?? PURSES[0]; for (const e of document.querySelectorAll<HTMLElement>('.money')) { e.className = 'money p-' + P.id; e.innerHTML = P.html(`<path d="${path('carrot')}"/>`); } $('#money').className = 'm-' + P.id; this.slip = []; this.tree.money(this.g.coins); $('.demo b').textContent = '1,234';
    for (const e of document.querySelectorAll<HTMLElement>('.draft button')) e.classList.toggle('on', e.dataset.hole ? +e.dataset.hole === o.hole : +e.dataset.purse! === o.purse);
  }
  private slip: number[] = [];
  menu(on: boolean, first = false) { this.paused = on; $('#menu').hidden = !on; for (const k of ['#shop', '#report']) $(k).style.visibility = on ? 'hidden' : ''; $('.go').textContent = first ? 'はじめる' : 'つづける'; document.body.classList.toggle('play', !on && !this.inHut); }
  openTree(on: boolean) { this.shop = on; $('#shop').hidden = !on; if (on) { this.tree.open(); this.tree.money(this.g.coins); } }
  hut(on: boolean) { this.inHut = on; document.body.classList.toggle('play', !on && !this.paused); if (!on) { this.openTree(false); $('#report').hidden = true; } }
  /** 一日の終わりの記録 */
  report(top = false) {
    const g = this.g, r = g.rec, n = r.sold.reduce((a, b) => a + b, 0), left = this.left(); this.openTree(false); $('#report').hidden = false; $('#report h2').textContent = `${g.day}日目のおわり`;
    $('#report .rows').innerHTML = CROPS.map((c, i) => (r.sold[i] || r.got[i] ? `<div><img src="${this.icons[i]}" alt=""><span>${c.name}</span><b>${fmt(r.sold[i])}<small>個</small></b></div>` : '')).join('') || '<p>今日は何も売らなかった。</p>';
    $('#report .sum').innerHTML = `<span>今日の売り上げ</span><b>${ico('coin')}${fmt(r.coins)}</b>${top ? '<em>最高記録</em>' : ''}`;
    $('#report .notes').innerHTML = [r.sold.filter(Boolean).length > 1 ? `あわせて${fmt(n)}個を売った` : '', r.gold ? `金の作物 ${r.gold}個` : '', left ? (g.st.line ? `のこった${fmt(left)}個は、寝ているあいだに穴へ入る` : `畑に${fmt(left)}個のこっている。明日も運べる`) : '', g.later >= 1 ? `後払いの${fmt(g.later)}コインが、明日の朝に届く` : ''].filter(Boolean).map((t) => `<p>${t}</p>`).join('');
  }
  fade(on: boolean) { $('#fade').classList.toggle('on', on); }
  bars() {
    const g = this.g;
    $('#tools').innerHTML = [['hand', '手', 1], ['fork', 'フォーク', g.st.fork], ['vacuum', '吸引機', g.st.vac]].map(([i, n, on], k) => (on ? `<div class="slot${g.tool === k ? ' on' : ''}"><kbd>${k + 1}</kbd>${ico(i as string)}<span>${n}</span></div>` : '')).join('');
    $('#seeds').innerHTML = !g.has(1) ? '' : '<em>まく種</em>' + CROPS.map((c, i) => (g.has(i) ? `<div class="slot${g.seed === i ? ' on' : ''}"><img src="${this.icons[i]}" alt="${c.name}">${g.seed === i ? `<span>${c.name}</span>` : ''}</div>` : '')).join('');
  }
  /** 穴に入っていない数(main が入れる) */
  left = () => 0;
  /** 右下の札。つかんでいる数か、箱(吸引機)の中身 */
  carry(n: number, max: number, box: number[] | undefined, tank: boolean) {
    const b = $('#bagbox'), has = box && !n, v = has ? box.reduce((a, c) => a + c, 0) : n, cap = has ? this.g.st.bag : max; $('span', b).textContent = has ? (tank ? '吸引機' : '木箱') : '手'; $('b', b).textContent = `${fmt(v)} / ${fmt(cap)}`; $('s', b).style.width = Math.min(100, (v / cap) * 100) + '%'; b.classList.toggle('full', !!has && v >= cap);
    const top = has && v ? box.indexOf(Math.max(...box)) : this.g.seed, im = $<HTMLImageElement>('img', b), src = this.icons[top]; if (im.src !== src) im.src = src;
  }
  earn(v: number) { this.gain += v; }
  /** お金の札の下に、入った額を少しずつ出す */
  private chip() { if (PURSES[this.g.opt.purse]?.id === 'slip') { this.slip.unshift(this.gain); this.slip.length = Math.min(4, this.slip.length); this.gain = 0; const u = document.querySelector('#money .roll u'); if (u) { u.innerHTML = this.slip.map((v) => `<span>${this.g.rec.sold.filter(Boolean).length > 1 ? 'さくもつ' : 'にんじん'}<em>+${fmt(v)}</em></span>`).join(''); const r = $('#money .roll'); r.classList.remove('feed'); void r.offsetWidth; r.classList.add('feed'); } return; } const c = $('#money .chips'), d = document.createElement('div'); d.textContent = '+' + fmt(this.gain); this.gain = 0; c.prepend(d); while (c.children.length > 4) c.lastChild!.remove(); setTimeout(() => d.remove(), 1500); }
  toast(s: string) { const t = $('#toast'); if (this.toastT > 1.2 && t.textContent === s) return; t.textContent = s; t.classList.remove('on'); void t.offsetWidth; t.classList.add('on'); this.toastT = 2.2; }
  goal(s: string) { if (s !== this.goalText) { const n = s.split('</b>')[0] !== this.goalText.split('</b>')[0] && !/[\d]/.test(s.split('</b>')[0]); this.goalText = s; const g = $('#goal'); g.innerHTML = s; g.hidden = !s; if (n) { g.classList.remove('in'); void g.offsetWidth; g.classList.add('in'); } } }
  /** 行き先の方向。画面の外なら端に出す */
  way(name: string, x = 0, y = 0, m = 0) { const w = $('#way'); w.classList.toggle('on', !!name); if (name) { w.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`; $('b', w).textContent = name; $('i', w).textContent = Math.round(m) + 'm'; } }
  aim(progress: number, text: string) { const c = $('#cross'); c.style.setProperty('--p', String(Math.round(progress * 100))); c.classList.toggle('busy', progress > 0); const p = $('#cross p'); if (p.innerHTML !== text) p.innerHTML = text; }
  update(dt: number) {
    const g = this.g; this.shown += (g.coins - this.shown) * Math.min(1, dt * 12); if (Math.abs(g.coins - this.shown) < 0.6) this.shown = g.coins; if (this.shop) this.tree.money(this.shown); else { const t = fmt(this.shown), e = $('#money b'); if (e.textContent !== t) e.textContent = t; }
    this.gainT -= dt; if (this.gain >= 1 && this.gainT <= 0) { this.gainT = 0.28; this.chip(); }
    this.toastT -= dt; if (this.toastT < 0) $('#toast').classList.remove('on');
    const k = g.combo, pb = $('#pitbox'); pb.hidden = k < 0.01; $('b', pb).textContent = '+' + Math.round(k * 100) + '%';
    // 一日の進み
    const c = $('#clock'), dusk = g.phase === 'dusk', o = g.st.day + g.st.over - g.clock, soon = !dusk && g.left <= 20; $('b', c).textContent = dusk ? clock(o) : clock(g.left); $('em', c).textContent = dusk ? (o > 0 ? '残業できる' : '日が暮れた') : g.day + '日目'; $('s', c).style.width = Math.min(1, g.clock / g.st.day) * 100 + '%'; c.classList.toggle('soon', soon); c.classList.toggle('dusk', dusk);
  }
}
