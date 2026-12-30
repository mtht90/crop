import { CROPS, JOBS, NODES, POINTS, WAGES, WARE, fmt, usd, type WareId } from './data';
import ICONS from './icons.json';
import { credits } from './credits';
import { purseBoard, clockPlate, smallPlate } from './plate';
import type { Game } from './state';
import type { Slice } from './radial';
import { LabUI, tag } from './lab-ui';
import type { Plant } from './genes';
import { Store } from './store';
import type { Pics, Studio } from './studio';
import { Tree, purse, type TreeHooks } from './tree';

const path = (k: string) => (ICONS as Record<string, string>)[k];
export const ico = (k: string) => `<svg viewBox="0 0 512 512" aria-hidden="true"><path d="${path(k)}"/></svg>`;
/** 押すボタンを塗ったマウスの絵 */
export const mouse = (b: 'l' | 'r' | 'm') => `<svg class="ms" viewBox="0 0 24 32" aria-label="${{ l: '左クリック', r: '右クリック', m: 'ホイール' }[b]}"><rect x="2" y="2" width="20" height="28" rx="10" fill="#fff" stroke="#0f192c" stroke-width="2.4"/><path d="${{ l: 'M12 3.2V14H3.2V12A8.8 8.8 0 0 1 12 3.2Z', r: 'M12 3.2V14H20.8V12A8.8 8.8 0 0 0 12 3.2Z', m: 'M9.6 6h4.8v8H9.6z' }[b]}" fill="#ff9a1f"/><path d="M3 14.5H21" stroke="#0f192c" stroke-width="1.8"/></svg>`;
const $ = <T extends HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T;
export type Hooks = { start(): void; sleep(): void; opt(): void; wipe(): void; sell(): void; pay(): void; stay(): void; leave(): void; seeds(c: number, n: number): boolean; bomb(): boolean; ware(k: WareId): boolean; wage(i: number, w: number): boolean; lab: ConstructorParameters<typeof LabUI>[1]; chalk: HTMLCanvasElement; faces(): string[] } & Pick<TreeHooks, 'buy' | 'hover' | 'all'>;
const clock = (s: number) => { s = Math.max(0, Math.ceil(s)); return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

/** 自分で置く物 */
const PLACE = ['belt', 'arm', 'dock', 'spr', 'bin', 'sort'] as const;
export class UI {
  shop = false; /** 店の画面 */ store = false; private stand: Store; paused = true; /** 小屋の画面 */ inHut = false; /** 売る前の確認か、返したあとの画面 */ deal = false; readonly tree: Tree; private farm: Tree; private g: Game; private icons: string[]; private pics: Pics; private shown = 0; private gain = 0; private gainT = 0; private toastT = 0;
  constructor(g: Game, h: Hooks, pics: Pics, studio: Studio) {
    this.g = g; this.pics = pics; this.icons = pics.crops; this.shown = g.coins;
    $('#ui').innerHTML = `
    <div id="hud">
      <div id="money"><div class="money"></div><div class="chips"></div></div>
      <div id="cross"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="17" class="t"/><circle cx="24" cy="24" r="17" class="p" pathLength="100"/><circle cx="24" cy="24" r="2.6" class="d"/></svg><p></p></div>
      <div id="clock">${clockPlate(ico('sun') + ico('sunset') + ico('moon'))}</div>
      <div id="tools"></div><div id="seeds"></div>
      <div id="pitbox" hidden>${ico('hole')}<b></b></div>
      <div id="bagbox">${smallPlate(330)}<img alt=""><b></b><u><s></s></u></div>
      <div id="stam">${smallPlate(280)}${ico('lungs')}<u><s></s></u></div>
      <div id="card" hidden></div><div id="toast"></div><div id="way"><b></b><i></i></div>
    </div>
    <section id="store" hidden></section>
    <section id="wage" hidden></section>
    <section id="lab" hidden></section>
    <section id="shop" hidden></section>
    <section id="report" hidden><div class="paper"><h2></h2><div class="rows"></div><div class="sum"></div><div class="notes"></div><button class="next">スキルツリー</button></div></section>
    <section id="deal" hidden></section><section id="end" hidden></section>
    <div id="fade"></div>
    <section id="menu"><div class="card"><h1><img src="./logo.svg" alt="Crop 'Til You Drop"></h1><button class="go">はじめる</button>
      <ul class="keys"><li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>歩く</li><li><kbd>Shift</kbd>走る</li><li>${mouse('l')}抜く・運ぶ・吸う</li><li>${mouse('r')}まく</li><li><kbd>Q</kbd>道具</li><li><kbd>F</kbd>種</li></ul>
      <div class="opts"><label>感度<input id="o-sens" type="range" min="0.3" max="2.5" step="0.1"></label><label>効果音<input id="o-se" type="range" min="0" max="1" step="0.05"></label><label>音楽<input id="o-bgm" type="range" min="0" max="1" step="0.05"></label><label>画質<select id="o-quality"><option value="1.5">きれい</option><option value="1">ふつう</option><option value="0.7">軽い</option></select></label></div>
      <div class="foot"><button class="cr">素材</button><button class="wipe">最初からやり直す</button></div><div class="credits" hidden></div></div></section>`;
    $('.go').onclick = () => h.start(); $('#report .next').onclick = () => { $('#report').hidden = true; this.openTree(true); };
    this.tree = new Tree(g, { buy: h.buy, hover: h.hover, next: h.sleep, log: () => this.report(), sell: () => this.ask(), pay: h.pay, all: h.all, ico, path }, NODES); $('#shop').append(this.tree.el);
    this.farm = new Tree(g, { buy: h.buy, hover: h.hover, next: h.sleep, log() {}, sell() {}, pay() {}, all() {}, ico, path }, POINTS); $('#shop').append(this.farm.el); this.h = h;
    this.stand = new Store(g, { ico, pics, studio, seeds: h.seeds, buy: h.buy, bomb: h.bomb, ware: h.ware, close: h.leave, hover: h.hover }); $('#store').append(this.stand.el); $('#store').onclick = (e) => { if (e.target === e.currentTarget) h.leave(); };
    this.lab = new LabUI(g, h.lab, h.chalk); $('#lab').append(this.lab.scope, this.lab.board); $('#lab').onclick = (e) => { if (e.target === e.currentTarget) h.leave(); };
    $('.cr').onclick = () => { const c = $('.credits'); c.hidden = !c.hidden; };
    $('.credits').innerHTML = credits.map(([t, l]) => `<h3>${t}</h3>` + l.map((c) => `<p><a href="${c[2]}" target="_blank" rel="noopener">${c[0]}</a> ${c[1]}(${c[3]})</p>`).join('')).join('') + '<p>どの素材も、色・大きさ・組み合わせを変えて使っています。</p>';
    const w = $<HTMLButtonElement>('.wipe'); w.onclick = () => { if (w.dataset.sure) h.wipe(); else { w.dataset.sure = '1'; w.textContent = '本当に消す?'; setTimeout(() => { delete w.dataset.sure; w.textContent = '最初からやり直す'; }, 3500); } };
    for (const k of ['sens', 'se', 'bgm', 'quality'] as const) { const e = $<HTMLInputElement>('#o-' + k); e.value = String(g.opt[k]); e.oninput = () => { g.opt[k] = +e.value; h.opt(); }; }
    this.skin(); this.bars();
  }
  private skin() { for (const e of document.querySelectorAll<HTMLElement>('.money')) { e.className = 'money p-board'; e.innerHTML = purseBoard(`<path d="${path('carrot')}"/>`); } $('#money').className = 'm-board'; this.tree.money(this.g.coins); this.farm.money(0); }
  menu(on: boolean, first = false) { this.paused = on; $('#menu').hidden = !on; $('#end').style.visibility = on ? 'hidden' : ''; for (const k of ['#shop', '#store', '#wage', '#lab', '#report', '#deal']) $(k).style.visibility = on ? 'hidden' : ''; $('.go').textContent = first ? 'はじめる' : 'つづける'; document.body.classList.toggle('play', !on && !this.inHut); }
  openTree(on: boolean) { this.shop = on; $('#shop').hidden = !on; if (!on) { this.ask(false); return; } const m = this.g.moving, t = m ? this.farm : this.tree; this.tree.el.hidden = m; this.farm.el.hidden = !m; t.open(); t.money(this.g.coins); }
  openStore(on: boolean) { this.store = on; $('#store').hidden = !on; document.body.classList.toggle('buying', on); if (on) this.stand.open(); else this.stand.close(); }
  readonly lab: LabUI;
  /** 顕微鏡('scope')か、黒板('board')の画面 */
  openLab(k: 'scope' | 'board' | '') { this.store = !!k; $('#lab').hidden = !k; document.body.classList.toggle('buying', !!k); document.body.classList.toggle('study', !!k); this.lab.open(k); }
  /** 見ている株の札 */
  card(q: Plant | null) { const e = $('#card'), t = q ? tag(this.g, q) : ''; if (e.dataset.t !== t) { e.dataset.t = t; e.innerHTML = t; e.hidden = !q; } }
  private h!: Hooks; private face: string[] | null = null;
  /** 農夫の日当を決める板。つまみを動かすと、仕事の内容と数が変わる */
  openWage(i: number) {
    const on = i >= 0, e = $('#wage'); this.store = on; e.hidden = !on; document.body.classList.toggle('buying', on); if (!on) return; const g = this.g, q = g.hands[i], pic = (this.face ??= this.h.faces()); let w = q.w;
    e.innerHTML = `<div class="wg"><button class="x" aria-label="閉じる"><kbd>E</kbd></button><div class="who">${pic.map((p, k) => `<img src="${p}" alt="" data-j="${k - 1}">`).join('')}</div><div class="set"><h3>日当</h3><output></output><div class="sl"><input type="range" min="0" max="${WAGES.length - 1}" step="1" value="${w}" aria-label="日当"><i>${WAGES.slice(1).map((v, k) => `<s class="${k % 3 ? '' : 'big'}" style="left:${((k + 1) / (WAGES.length - 1)) * 100}%"></s>`).join('')}</i></div><ul>${JOBS.map((t, k) => `<li data-j="${k}">${t}</li>`).join('')}</ul><p></p><button class="btn ok"></button></div></div>`;
    const draw = () => {
      const v = WAGES[w], up = g.extra(i, w), b = $<HTMLButtonElement>('.ok', e); $('output', e).textContent = usd(v.pay); $('p', e).textContent = v.n ? `1日 ${fmt(v.n)}個まで` : '働かない'; e.style.setProperty('--k', String(w / (WAGES.length - 1))); for (const m of e.querySelectorAll<HTMLElement>('[data-j]')) { m.classList.toggle('on', +m.dataset.j! === v.job); m.classList.toggle('in', +m.dataset.j! < v.job); }
      b.textContent = up ? `${usd(up)} はらう` : w === q.w ? '決まり' : '明日から'; b.classList.toggle('dim', up > g.coins);
    }; draw(); const r = $<HTMLInputElement>('input', e); r.oninput = () => { w = +r.value; draw(); this.h.hover(); }; r.focus({ preventScroll: true });
    $('.x', e).onclick = () => this.h.leave(); e.onclick = (k) => { if (k.target === e) this.h.leave(); }; $('.ok', e).onclick = () => { if (w === q.w && !g.extra(i, w)) return this.h.leave(); if (this.h.wage(i, w)) this.h.leave(); else { const c = $('.set', e); c.classList.remove('no'); void c.offsetWidth; c.classList.add('no'); } };
  }
  /** 農場を売る前の確認 */
  ask(on = true) {
    const e = $('#deal'); this.deal = on; e.hidden = !on; if (!on) return;
    e.innerHTML = `<div class="paper"><h2>農場を売る</h2><p class="get">+${fmt(this.g.offer)} pt</p><p>お金、アップグレード、コンベア、ルンバは全部なくなります。ポイントで買った強化だけが残ります。</p><div class="two"><button class="next">売る</button><button class="no">やめる</button></div></div>`;
    $('.next', e).onclick = () => { this.ask(false); this.h.sell(); }; $('.no', e).onclick = () => this.ask(false);
  }
  /** 借金を返したあとの画面 */
  ending(on: boolean) {
    const g = this.g, e = $('#end'); this.deal = on; e.hidden = !on; $('#shop').style.visibility = on ? 'hidden' : ''; if (!on) return;
    e.innerHTML = `<div><h1>完済</h1><dl><div><dt>日数</dt><dd>${fmt(g.past + g.day)}日</dd></div><div><dt>農場</dt><dd>${g.farm}つ</dd></div><div><dt>抜いた作物</dt><dd>${fmt(g.picked)}本</dd></div></dl><button class="go">つづける</button></div>`; $('.go', e).onclick = () => this.h.stay();
  }
  hut(on: boolean) { this.inHut = on; document.body.classList.toggle('play', !on && !this.paused); if (!on) { this.openTree(false); $('#report').hidden = true; } }
  /** 一日の終わりの記録 */
  report(top = false) {
    const g = this.g, r = g.rec; this.openTree(false); $('#report').hidden = false; $('#report h2').textContent = `${g.day}日目`;
    $('#report .rows').innerHTML = CROPS.map((c, i) => (r.sold[i] ? `<div><img src="${this.icons[i]}" alt="${c.name}"><b>×${fmt(r.sold[i])}</b></div>` : '')).join('') + (r.gold ? `<div class="gold">${ico('sparkles')}<b>×${r.gold}</b></div>` : '');
    $('#report .sum').innerHTML = `${top ? '<em>新記録</em>' : ''}<b style="font-size:${Math.min(38, 560 / usd(r.coins).length)}px">${usd(r.coins)}</b>`;
    $('#report .notes').innerHTML = (r.rank ? `<p class="fair">品評会 ${r.rank}位${r.prize ? ` +${usd(r.prize)}` : ''}</p>` : '') + (r.fresh ? `<p>とれたて ×${fmt(r.fresh)}</p>` : '') + (r.lost ? `<p>だめになった ×${fmt(r.lost)}</p>` : '') + (r.pay ? `<p>農夫 ×${fmt(r.hauled)} −${usd(r.pay)}</p>` : '') + (g.later >= 1 ? `<p>翌朝 +${usd(g.later)}</p>` : '');
  }
  fade(on: boolean) { $('#fade').classList.toggle('on', on); }
  bars() {
    const g = this.g;
    const l = this.toolSlices(), t = l[g.tool]; $('#tools').innerHTML = `<div class="slot">${l.filter((q) => !q.off).length > 1 ? '<kbd>Q</kbd>' : ''}<img src="${t.pic}" alt="${t.name}">${t.num !== undefined ? `<b>${t.num}</b>` : ''}</div>`;
    $('#seeds').innerHTML = g.tool === 3 ? (() => { const k = this.gearNow(), n = PLACE.filter((e) => g.stockOf(e)).length; return n ? `<div class="slot">${n > 1 ? '<kbd>F</kbd>' : ''}<img src="${this.pics.tool[k]}" alt="${WARE[k].name}"><b>${fmt(g.stockOf(k))}</b></div>` : ''; })() : `<div class="slot">${g.has(1) || g.dung ? '<kbd>F</kbd>' : ''}<img src="${g.spread ? this.pics.muck : this.icons[g.seed]}" alt="${g.spread ? '堆肥' : CROPS[g.seed].name}"><b data-n="${g.spread ? 'm' : g.seed}"></b></div>`; this.counts();
  }
  /** ラジアルメニューの中身。まだ持っていない物は、場所だけ空けておく */
  toolSlices(): Slice[] {
    const g = this.g, l: [keyof Pics['tool'], string, unknown, string?][] = [['hand', '手', 1], ['fork', 'フォーク', g.st.fork], ['vac', '掃除機', g.st.vac], [this.gearNow(), '設置', g.gear, fmt(PLACE.reduce((a, k) => a + g.stockOf(k), 0))], ['hammer', 'ハンマー', g.st.ham], ['bomb', 'ボマー', g.bombs, String(g.bombs)], g.st.hose ? ['hose', 'ホース', 1] : ['can', 'じょうろ', 1, Math.round((g.can / g.st.can) * 100) + '%']];
    return l.map(([i, name, on, num]) => ({ name, pic: this.pics.tool[i], off: !on, num: on ? num : undefined }));
  }
  /** これから置く物(main が入れる)。null なら、コンベアかアーム */
  gear: () => WareId | null = () => null;
  private gearNow() { const g = this.g; return this.gear() ?? (g.stockA && !g.stock ? 'arm' : 'belt'); }
  /** 設置のときに、F でえらぶ物 */
  gearSlices(): Slice[] { const g = this.g; return PLACE.map((k) => ({ name: WARE[k].name, off: !g.stockOf(k), pic: this.pics.tool[k], num: g.stockOf(k) ? fmt(g.stockOf(k)) : undefined })); }
  seedSlices(): Slice[] { const g = this.g, l: Slice[] = CROPS.map((c, i) => ({ name: g.lab.breed[i]?.name || c.name, off: !g.has(i), pic: this.icons[i], num: g.has(i) ? fmt(g.seeds[i]) : undefined })); if (g.dung) l.push({ name: '堆肥', pic: this.pics.muck, num: fmt(g.muck) }); return l; }
  /** 種の残り */
  private counts() { for (const e of document.querySelectorAll<HTMLElement>('#seeds b')) { if (!e.dataset.n) continue; const n = e.dataset.n === 'm' ? this.g.muck : this.g.seeds[+e.dataset.n], t = fmt(n); if (e.textContent !== t) { e.textContent = t; e.parentElement!.classList.toggle('none', n < 1); } } }
  /** 穴に入っていない数(main が入れる) */
  left = () => 0;
  /** 右下の札。つかんでいる数か、箱(掃除機)の中身 */
  carry(n: number, max: number, box: number[] | undefined, room = this.g.st.bag) {
    const b = $('#bagbox'), has = box && !n, v = has ? box.reduce((a, c) => a + c, 0) : n, cap = has ? room : max; $('b', b).textContent = `${fmt(v)}/${fmt(cap)}`; $('s', b).style.width = Math.min(100, (v / cap) * 100) + '%'; b.classList.toggle('full', !!has && v >= cap);
    const top = has && v ? box.indexOf(Math.max(...box)) : this.g.seed, im = $<HTMLImageElement>('img', b), src = this.icons[top]; if (im.src !== src) im.src = src;
  }
  /** 左下のスタミナ */
  /** 息切れ中に、何かしようとした */
  gasp() { const e = $('#stam'); e.getAnimations().forEach((a) => a.cancel()); e.animate([{ translate: '0' }, { translate: '-7px' }, { translate: '6px' }, { translate: '-4px' }, { translate: '0' }], 260); }
  stamina(k: number, out: boolean) { const e = $('#stam'); $('s', e).style.transform = `scaleX(${Math.max(0, k).toFixed(3)})`; e.classList.toggle('low', k < 0.3); e.classList.toggle('out', out); }
  earn(v: number) { this.gain += v; }
  /** お金の札の下に、入った額を少しずつ出す */
  private chip() { const c = $('#money .chips'), d = document.createElement('div'); d.textContent = '+' + usd(this.gain); this.gain = 0; c.prepend(d); while (c.children.length > 4) c.lastChild!.remove(); setTimeout(() => d.remove(), 1500); }
  toast(s: string) { const t = $('#toast'); if (this.toastT > 1.2 && t.textContent === s) return; t.textContent = s; t.classList.remove('on'); void t.offsetWidth; t.classList.add('on'); this.toastT = 2.2; }
  /** 行き先の方向。画面の外なら端に出す */
  way(icon: string, x = 0, y = 0, m = 0) { const w = $('#way'); w.classList.toggle('on', !!icon); if (icon) { w.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`; if (w.dataset.i !== icon) { w.dataset.i = icon; $('b', w).innerHTML = ico(icon); } $('i', w).textContent = Math.round(m) + 'm'; } }
  aim(progress: number, text: string) { const c = $('#cross'); c.style.setProperty('--p', String(Math.round(progress * 100))); c.classList.toggle('busy', progress > 0); const p = $('#cross p'); if (p.innerHTML !== text) p.innerHTML = text; }
  update(dt: number) {
    const g = this.g; this.shown += (g.coins - this.shown) * Math.min(1, dt * 12); if (Math.abs(g.coins - this.shown) < 0.6) this.shown = g.coins; if (this.shop) (g.moving ? this.farm : this.tree).money(this.shown); else purse($('#money b'), this.shown);
    this.gainT -= dt; if (this.gain >= 1 && this.gainT <= 0) { this.gainT = 0.28; this.chip(); }
    this.toastT -= dt; if (this.toastT < 0) $('#toast').classList.remove('on');
    const k = g.combo, pb = $('#pitbox'); pb.hidden = k < 0.01; $('b', pb).textContent = '+' + Math.round(k * 100) + '%';
    this.counts();
    // 一日の進み
    const c = $('#clock'), dusk = g.phase === 'dusk', o = g.st.day + g.st.over - g.clock, soon = !g.dark && g.left + g.st.over <= 20; $('b', c).textContent = dusk ? clock(o) : clock(g.left); { const e = $('em', c), t = g.day + '日目'; if (e.textContent !== t) { e.textContent = t; e.style.fontSize = t.length > 4 ? (t.length > 5 ? '15px' : '18px') : ''; } } $('s', c).style.width = (g.evening ? Math.max(0, o / g.st.over) : Math.min(1, g.clock / g.st.day)) * 100 + '%'; c.classList.toggle('soon', soon); c.classList.toggle('dusk', g.dark); c.classList.toggle('eve', g.evening); c.classList.toggle('stop', g.tool === 3);
  }
}
