import { CROPS, NODES, fmt } from './data';
import ICONS from './icons.json';
import { credits } from './credits';
import type { Game } from './state';
import { Tree, type TreeHooks } from './tree';

export const ico = (k: string) => `<svg viewBox="0 0 512 512" aria-hidden="true"><path d="${(ICONS as Record<string, string>)[k]}"/></svg>`;
const $ = <T extends HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T;
export type Hooks = { start(): void; close(): void; sleep(): void; opt(): void; wipe(): void } & Pick<TreeHooks, 'buy' | 'hover'>;

export class UI {
  shop = false; paused = true; /** 小屋の画面 */ inHut = false; readonly tree: Tree; private g: Game; private icons: string[]; private shown = 0; private gain = 0; private gainT = 0; private toastT = 0; private goalText = '';
  constructor(g: Game, h: Hooks, icons: string[]) {
    this.g = g; this.icons = icons; this.shown = g.coins;
    $('#ui').innerHTML = `
    <div id="hud">
      <div id="money">${ico('coin')}<b></b><i></i></div>
      <div id="goal" hidden></div>
      <div id="cross"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="17" class="t"/><circle cx="24" cy="24" r="17" class="p" pathLength="100"/><circle cx="24" cy="24" r="2.6" class="d"/></svg><p></p></div>
      <div id="bagbox"><img alt=""><div><span>かご</span><b></b><u><s></s></u></div></div>
      <div id="tools"></div><div id="seeds"></div>
      <div id="shopbtn"><kbd>Tab</kbd>ツリーを見る</div><div id="clock"><b></b><u><s></s><i></i></u><em></em></div><div id="toast"></div><div id="way"><b></b><i></i></div>
    </div>
    <section id="shop" hidden><header><h2></h2><div class="wallet">${ico('coin')}<b></b></div><button class="log">今日の記録</button><button class="x"></button></header></section>
    <section id="report" hidden><div class="paper"><h2></h2><div class="rows"></div><div class="sum"></div><div class="notes"></div><button class="next">スキルツリーを開く</button></div></section>
    <div id="fade"></div>
    <section id="menu"><div class="card"><h1>かりとり日和</h1><p class="lead">引っこ抜いて、売って、日が暮れたら小屋で強くなろう。</p><button class="go">はじめる</button>
      <ul class="keys"><li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>歩く</li><li><kbd>Shift</kbd>走る</li><li><kbd>Space</kbd>とぶ</li><li><kbd>左クリック</kbd>抜く・掘る</li><li><kbd>右クリック</kbd>種をまく</li><li><kbd>ホイール</kbd>種をえらぶ</li><li><kbd>1</kbd><kbd>2</kbd><kbd>3</kbd>道具</li><li><kbd>Tab</kbd>ツリーを見る</li></ul>
      <div class="opts"><label>見回す速さ<input id="o-sens" type="range" min="0.3" max="2.5" step="0.1"></label><label>効果音<input id="o-se" type="range" min="0" max="1" step="0.05"></label><label>音楽<input id="o-bgm" type="range" min="0" max="1" step="0.05"></label><label>画質<select id="o-quality"><option value="1.5">きれい</option><option value="1">ふつう</option><option value="0.7">軽い</option></select></label></div>
      <div class="foot"><button class="cr">素材とライセンス</button><button class="wipe">最初からやり直す</button></div><div class="credits" hidden></div></div></section>`;
    $('.go').onclick = () => h.start(); $('#shop .x').onclick = () => (this.inHut ? h.sleep() : h.close()); $('#shop .log').onclick = () => this.report(); $('#report .next').onclick = () => { $('#report').hidden = true; this.openTree(true); };
    this.tree = new Tree(g, { buy: h.buy, hover: h.hover, ico: (k) => (k[0] === '@' ? `<img src="${icons[+k[1]]}" alt="" draggable="false">` : ico(k)) }); $('#shop').append(this.tree.el);
    $('.cr').onclick = () => { const c = $('.credits'); c.hidden = !c.hidden; };
    $('.credits').innerHTML = credits.map(([t, l]) => `<h3>${t}</h3>` + l.map((c) => `<p><a href="${c[2]}" target="_blank" rel="noopener">${c[0]}</a> ${c[1]}(${c[3]})</p>`).join('')).join('') + '<p>どの素材も、色・大きさ・組み合わせを変えて使っています。</p>';
    const w = $<HTMLButtonElement>('.wipe'); w.onclick = () => { if (w.dataset.sure) h.wipe(); else { w.dataset.sure = '1'; w.textContent = '本当に消す(もう一度押す)'; setTimeout(() => { delete w.dataset.sure; w.textContent = '最初からやり直す'; }, 3500); } };
    for (const k of ['sens', 'se', 'bgm', 'quality'] as const) { const e = $<HTMLInputElement>('#o-' + k); e.value = String(g.opt[k]); e.oninput = () => { g.opt[k] = +e.value; h.opt(); }; }
    this.bars();
  }
  menu(on: boolean, first = false) { this.paused = on; $('#menu').hidden = !on; for (const k of ['#shop', '#report']) $(k).style.visibility = on ? 'hidden' : ''; $('.go').textContent = first ? 'はじめる' : 'つづける'; document.body.classList.toggle('play', !on && !this.shop && !this.inHut); }
  openTree(on: boolean) {
    const g = this.g; this.shop = on; $('#shop').hidden = !on; document.body.classList.toggle('play', !on && !this.paused && !this.inHut); if (!on) return;
    $('#shop').classList.toggle('night', this.inHut); $('#shop h2').textContent = this.inHut ? `${g.day}日目の夜` : 'スキルツリー'; $('#shop .log').hidden = !this.inHut; $('#shop .x').innerHTML = this.inHut ? ico('bed') + '寝て次の日へ' : '<kbd>Tab</kbd>畑にもどる'; this.tree.open(this.inHut); $('#shop .wallet b').textContent = fmt(g.coins);
  }
  hut(on: boolean) { this.inHut = on; document.body.classList.toggle('play', !on && !this.paused && !this.shop); if (!on) { this.openTree(false); $('#report').hidden = true; } }
  /** 一日の終わりの記録 */
  report(top = false) {
    const g = this.g, r = g.rec, n = r.sold.reduce((a, b) => a + b, 0), left = g.bagCount; this.openTree(false); $('#report').hidden = false; $('#report h2').textContent = `${g.day}日目のおわり`;
    $('#report .rows').innerHTML = CROPS.map((c, i) => (r.sold[i] || r.got[i] ? `<div><img src="${this.icons[i]}" alt=""><span>${c.name}</span><b>${fmt(r.sold[i])}<small>個</small></b></div>` : '')).join('') || '<p>今日は何も売らなかった。</p>';
    $('#report .sum').innerHTML = `<span>今日の売り上げ</span><b>${ico('coin')}${fmt(r.coins)}</b>${top ? '<em>最高記録</em>' : ''}`;
    $('#report .notes').innerHTML = [r.sold.filter(Boolean).length > 1 ? `あわせて${fmt(n)}個を売った` : '', r.gold ? `金の作物 ${r.gold}個` : '', left ? `かごに${fmt(left)}個のこっている。明日売れる` : '', g.later >= 1 ? `後払いの${fmt(g.later)}コインが、明日の朝に届く` : ''].filter(Boolean).map((t) => `<p>${t}</p>`).join('');
  }
  fade(on: boolean) { $('#fade').classList.toggle('on', on); }
  bars() {
    const g = this.g;
    $('#tools').innerHTML = [['hand', '手', 1], ['fork', 'フォーク', g.st.fork], ['vacuum', '吸引機', g.st.vac]].map(([i, n, on], k) => (on ? `<div class="slot${g.tool === k ? ' on' : ''}"><kbd>${k + 1}</kbd>${ico(i as string)}<span>${n}</span></div>` : '')).join('');
    $('#seeds').innerHTML = !g.has(1) ? '' : '<em>まく種</em>' + CROPS.map((c, i) => (g.has(i) ? `<div class="slot${g.seed === i ? ' on' : ''}"><img src="${this.icons[i]}" alt="${c.name}">${g.seed === i ? `<span>${c.name}</span>` : ''}</div>` : '')).join('');
  }
  earn(v: number) { this.gain += v; this.gainT = 1.1; }
  toast(s: string) { const t = $('#toast'); if (this.toastT > 1.2 && t.textContent === s) return; t.textContent = s; t.classList.remove('on'); void t.offsetWidth; t.classList.add('on'); this.toastT = 2.2; }
  goal(s: string) { if (s !== this.goalText) { this.goalText = s; const g = $('#goal'); g.innerHTML = s; g.hidden = !s; g.classList.remove('in'); void g.offsetWidth; g.classList.add('in'); } }
  /** 行き先の方向。画面の外なら端に出す */
  way(name: string, x = 0, y = 0, m = 0) { const w = $('#way'); w.classList.toggle('on', !!name); if (name) { w.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`; $('b', w).textContent = name; $('i', w).textContent = Math.round(m) + 'm'; } }
  aim(progress: number, text: string) { const c = $('#cross'); c.style.setProperty('--p', String(Math.round(progress * 100))); c.classList.toggle('busy', progress > 0); const p = $('#cross p'); if (p.innerHTML !== text) p.innerHTML = text; }
  update(dt: number) {
    const g = this.g; this.shown += (g.coins - this.shown) * Math.min(1, dt * 12); if (Math.abs(g.coins - this.shown) < 0.6) this.shown = g.coins; $('#money b').textContent = fmt(this.shown);
    this.gainT -= dt; const i = $('#money i'); if (this.gainT > 0) { i.textContent = '+' + fmt(this.gain); i.style.opacity = '1'; } else { i.style.opacity = '0'; this.gain = 0; }
    this.toastT -= dt; if (this.toastT < 0) $('#toast').classList.remove('on');
    const n = g.bagCount, b = $('#bagbox'); $('b', b).textContent = `${n} / ${g.st.bag}`; $('s', b).style.width = Math.min(100, (n / g.st.bag) * 100) + '%'; b.classList.toggle('full', n >= g.st.bag);
    const top = g.bag.indexOf(Math.max(...g.bag)), im = $<HTMLImageElement>('img', b), src = this.icons[n ? top : g.seed]; if (im.src !== src) im.src = src;
    $('#shopbtn').classList.toggle('can', NODES.some((q) => g.canBuy(q)));
    // 一日の進み
    const c = $('#clock'), left = g.left, dusk = g.phase === 'dusk', o = g.st.day + g.st.over - g.clock, t = dusk ? (o > 0 ? `残業 あと${Math.ceil(o)}秒` : '日が暮れた') : left <= 20 ? `あと${Math.ceil(left)}秒` : ''; $('b', c).textContent = g.day + '日目'; c.style.setProperty('--t', String(Math.min(1, g.clock / g.st.day))); c.classList.toggle('soon', !dusk && left <= 20); c.classList.toggle('dusk', dusk); if ($('em', c).textContent !== t) $('em', c).textContent = t;
    if (this.shop) $('#shop .wallet b').textContent = fmt(this.shown);
  }
}
