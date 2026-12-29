import icons from './icons.json';
import { CROPS, FIELDS } from '../sim/fields.ts';
import { NODE, NODES, computeStats, costOf, type Node } from '../sim/tree.ts';
import { buy, canBuy, fmt, isOpen, levelOf, statsOf, type State } from '../sim/state.ts';
import type { Run } from '../sim/run.ts';
import * as credits from '../credits.ts';
import type { Sound } from '../audio.ts';

const ICON = icons as Record<string, string>;
export const icon = (n: string) => `<svg class="ic" viewBox="0 0 512 512" aria-hidden="true"><path d="${ICON[n]}"/></svg>`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const STEP = 112, SY = 100; // ノードの間かく(横・縦)

export interface Settings { se: number; bgm: number; low: boolean }
export interface Hooks { begin(): void; nextDay(): void; reset(): void; settings(s: Settings): void; pause(v: boolean): void; bought(): void }

export class UI {
  private root: HTMLElement; private $ = <T extends HTMLElement = HTMLElement>(q: string) => this.root.querySelector(q) as T;
  private s: State; private set: Settings; private h: Hooks; private snd: Sound;
  private view = { x: 0, y: 0, k: 1 }; private hold = 0; private nodeEl = new Map<string, HTMLButtonElement>(); private tip: string | null = null;
  private shownCoin = 0; private toastT = 0; screen: 'title' | 'run' | 'night' | 'end' = 'title'; modal = false;

  constructor(s: State, set: Settings, h: Hooks, snd: Sound) {
    this.s = s; this.set = set; this.h = h; this.snd = snd; this.shownCoin = s.coins;
    this.root = document.getElementById('ui')!;
    this.root.innerHTML = `
      <div id="load"><b>かりとり日和</b><div class="bar"><i></i></div></div>
      <section id="title" hidden>
        <h1><span>かりとり</span><span>日和</span></h1>
        <p>鎌1本からはじめて、見わたすかぎりの畑を刈りつくす。</p>
        <button class="big" id="go"></button>
        <button class="plain" id="toCredits">使っている素材</button>
      </section>
      <div id="purse" hidden><div class="chip coin">${icon('delapouite/two-coins')}<b id="coins">0</b></div><div class="chip seed" id="seedChip">${icon('delapouite/plant-seed')}<b id="seeds">0</b></div></div>
      <button id="gear" class="round" aria-label="設定" hidden>${icon('lorc/cog')}</button>
      <div id="hud" hidden>
        <div id="sun"><i class="fill"></i><span class="orb">${icon('lorc/sun')}</span><b id="left"></b></div>
        <div id="combo"><b></b><span>れんぞく</span></div>
        <div id="boss"><div class="name"></div><div class="bar"><i></i></div></div>
        <div id="hint"></div>
      </div>
      <div id="banner"></div>
      <section id="night" hidden>
        <div id="tree"><div id="pan"><svg id="lines"></svg><div id="nodes"></div></div></div>
        <aside id="today"></aside>
        <nav id="fields" aria-label="畑をえらぶ"></nav>
        <button class="big" id="next">${icon('lorc/sunrise')}<span>あしたの朝へ</span><kbd>Space</kbd></button>
        <div id="tipbox" hidden></div>
      </section>
      <section id="end" hidden></section>
      <div id="toast" role="status"></div>
      <div id="modal" hidden><div class="card" role="dialog" aria-modal="true"></div></div>`;
    this.$('#go').onclick = () => { snd.sfx('click'); h.begin(); };
    this.$('#toCredits').onclick = () => this.credits();
    this.$('#gear').onclick = () => { snd.sfx('click'); this.settings(); };
    this.$('#next').onclick = () => { snd.sfx('click'); h.nextDay(); };
    this.$('#modal').addEventListener('pointerdown', (e) => { if (e.target === this.$('#modal')) this.closeModal(); });
    this.buildTree();
    addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { if (this.modal) this.closeModal(); else if (this.screen === 'run' || this.screen === 'night') this.settings(); }
      else if (e.code === 'Space' && !this.modal && !e.repeat) { if (this.screen === 'night') { e.preventDefault(); h.nextDay(); } else if (this.screen === 'title' && !this.$('#title').hidden) { e.preventDefault(); h.begin(); } }
    });
    addEventListener('resize', () => this.center());
  }

  progress(v: number) { (this.$('#load .bar i') as HTMLElement).style.width = v * 100 + '%'; }
  title() {
    this.$('#load').remove(); this.$('#title').hidden = false;
    this.$('#go').textContent = this.s.days ? `つづきから(${this.s.days}日目まで)` : 'はじめる';
  }
  coinSpot(): [number, number] { const r = this.$('#purse .coin .ic').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }

  show(sc: UI['screen']) {
    this.screen = sc;
    this.$('#title').hidden = sc !== 'title'; this.$('#hud').hidden = sc !== 'run'; this.$('#night').hidden = sc !== 'night'; this.$('#end').hidden = sc !== 'end';
    this.$('#purse').hidden = sc === 'title' || sc === 'end'; this.$('#gear').hidden = sc === 'title' || sc === 'end';
    this.hideTip(); this.money(true);
  }

  money(now = false) {
    const s = this.s; this.shownCoin = now || Math.abs(s.coins - this.shownCoin) < 1 ? s.coins : this.shownCoin + (s.coins - this.shownCoin) * 0.25;
    this.$('#coins').textContent = fmt(this.shownCoin); this.$('#seeds').textContent = fmt(s.seeds); this.$('#seedChip').hidden = !s.seeds && !s.kills[0];
  }
  bump() { const c = this.$('#purse .coin'); c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump'); }

  banner(big: string, small: string, ms = 1600) {
    const b = this.$('#banner'); b.innerHTML = `<b>${esc(big)}</b><span>${esc(small)}</span>`; b.className = ''; void b.offsetWidth; b.className = 'on'; b.style.animationDuration = ms + 'ms';
  }
  toast(t: string) { const e = this.$('#toast'); e.textContent = t; e.className = 'on'; clearTimeout(this.toastT); this.toastT = window.setTimeout(() => (e.className = ''), 3600); }

  hud(run: Run) {
    this.money();
    const k = run.time / run.st.day;
    (this.$('#sun .fill') as HTMLElement).style.width = k * 100 + '%'; (this.$('#sun .orb') as HTMLElement).style.left = k * 100 + '%';
    this.$('#sun').classList.toggle('dusk', run.dusk); this.$('#left').textContent = run.left > 0 ? String(Math.ceil(run.left)) : '日ぐれ';
    const c = this.$('#combo'); c.classList.toggle('on', run.combo >= 10); if (run.combo >= 10) { c.firstElementChild!.textContent = String(run.combo); c.style.setProperty('--k', String(1 + Math.min(0.7, run.combo / 300))); }
    const b = this.$('#boss'), f = run.field, bar = this.$('#boss .bar i') as HTMLElement, name = this.$('#boss .name');
    if (run.boss) { b.className = 'fight'; name.textContent = run.bossDead ? `${f.boss.name}を かりとった!` : f.boss.name; bar.style.width = Math.max(0, run.bossHp / f.boss.hp) * 100 + '%'; }
    else { const g = this.s.gauge[this.s.field]; b.className = ''; name.textContent = `ぬしの気配 ${fmt(g)} / ${fmt(f.gauge)}`; bar.style.width = (g / f.gauge) * 100 + '%'; }
    const hint = !this.s.days && run.cutCount < 12 ? 'マウスを動かして、草を刈ろう' : run.dusk && run.st.sunset > 1 ? `夕やけ市 売り値 ×${run.st.sunset}` : '';
    if (this.$('#hint').textContent !== hint) this.$('#hint').textContent = hint;
  }

  // ---- 夜(スキルツリー)
  night(run: Run | null) {
    this.show('night');
    const t = this.$('#today');
    if (run) {
      const rows = run.dayCounts.map((n, i) => (n ? `<li><span>${CROPS[i].name}</span><b>${fmt(n)}</b></li>` : '')).join('');
      t.innerHTML = `<h2>${this.s.days}日目の収穫</h2><ul>${rows || '<li><span>なにも刈れなかった</span></li>'}</ul><div class="sum">${icon('delapouite/two-coins')}<b>+${fmt(run.coins)}</b>${run.seeds ? `<em>金の種 +${run.seeds}</em>` : ''}</div>`;
    } else t.innerHTML = `<h2>${this.s.days}日目の夜</h2><p>したくをして、朝を待とう。</p>`;
    this.drawFields(); this.drawTree(); if (!this.placed) { this.center(); this.placed = true; }
  }
  private placed = false;

  private drawFields() {
    const s = this.s, n = this.$('#fields'); n.innerHTML = '';
    FIELDS.forEach((f, i) => {
      if (i > s.unlocked) return;
      const open = i < s.unlocked, b = document.createElement('button'); b.disabled = !open; b.className = (i === s.field ? 'on ' : '') + (s.kills[i] ? 'done' : '');
      const pct = Math.floor(Math.min(1, s.gauge[i] / f.gauge) * 100);
      b.innerHTML = open ? `<b>${f.name}</b><small>${s.kills[i] ? icon('lorc/crown') : ''}${pct >= 100 ? 'ぬしがいる!' : '気配 ' + pct + '%'}</small>` : `${icon('lorc/padlock')}<small>${FIELDS[i - 1].boss.name}を<br>かりとると開く</small>`;
      b.setAttribute('aria-pressed', String(i === s.field)); b.onclick = () => { s.field = i; this.snd.sfx('click'); this.drawFields(); };
      n.append(b);
    });
  }

  private buildTree() {
    const box = this.$('#nodes');
    for (const n of NODES) {
      const b = document.createElement('button'); b.className = 'node' + (n.seed ? ' s' : ''); b.style.left = n.x * STEP + 'px'; b.style.top = n.y * SY + 'px';
      b.innerHTML = icon(n.icon) + icon('lorc/padlock').replace('class="ic"', 'class="ic lock"') + '<i></i>'; b.dataset.id = n.id;
      b.onpointerenter = () => { this.showTip(n.id); if (!b.classList.contains('lockd')) this.snd.sfx('hover', 0.35); }; b.onpointerleave = () => { this.hideTip(); this.stop(); }; b.onfocus = () => this.showTip(n.id); b.onblur = () => this.hideTip();
      b.onpointerdown = (e) => { if (e.button) return; e.stopPropagation(); this.showTip(n.id); this.tryBuy(n.id, true); const rep = () => { if (this.tryBuy(n.id, false)) this.hold = window.setTimeout(rep, 110); }; this.hold = window.setTimeout(rep, 380); };
      b.onpointerup = b.onpointercancel = () => this.stop();
      b.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); this.tryBuy(n.id, true); } };
      box.append(b); this.nodeEl.set(n.id, b);
    }
    // 移動と拡大
    const t = this.$('#tree'); let drag: { x: number; y: number; vx: number; vy: number } | null = null;
    t.onpointerdown = (e) => { if (e.button > 1) return; drag = { x: e.clientX, y: e.clientY, vx: this.view.x, vy: this.view.y }; t.setPointerCapture(e.pointerId); t.classList.add('drag'); };
    t.onpointermove = (e) => { if (!drag) return; this.view.x = drag.vx + e.clientX - drag.x; this.view.y = drag.vy + e.clientY - drag.y; this.apply(); };
    t.onpointerup = t.onpointercancel = () => { drag = null; t.classList.remove('drag'); };
    t.addEventListener('wheel', (e) => { e.preventDefault(); const k = Math.max(0.45, Math.min(1.5, this.view.k * Math.exp(-e.deltaY * 0.0012))), r = k / this.view.k; this.view.x = e.clientX - (e.clientX - this.view.x) * r; this.view.y = e.clientY - (e.clientY - this.view.y) * r; this.view.k = k; this.apply(); }, { passive: false });
  }
  private stop() { clearTimeout(this.hold); this.hold = 0; }
  private apply() { this.$('#pan').style.transform = `translate(${this.view.x}px,${this.view.y}px) scale(${this.view.k})`; if (this.tip) this.placeTip(); }
  /** 見えているノードが収まるように置く */
  private center() {
    const v = NODES.filter((n) => this.vis(n)); const xs = v.map((n) => n.x), ys = v.map((n) => n.y);
    const x0 = Math.min(...xs) - 0.6, x1 = Math.max(...xs) + 0.6, y0 = Math.min(...ys) - 0.6, y1 = Math.max(...ys) + 0.7, W = innerWidth, H = innerHeight - 170;
    this.view.k = Math.max(0.45, Math.min(1.15, W * 0.9 / ((x1 - x0) * STEP), H / ((y1 - y0) * SY)));
    this.view.x = W / 2 - (x0 + x1) / 2 * STEP * this.view.k; this.view.y = 62 + H / 2 - (y0 + y1) / 2 * SY * this.view.k; this.apply();
  }
  private vis(n: Node): boolean { if (isOpen(this.s, n)) return true; const p = NODE.get(n.parent!)!; return isOpen(this.s, p); }

  private drawTree() {
    const s = this.s; let L = '';
    for (const n of NODES) {
      const b = this.nodeEl.get(n.id)!, lv = levelOf(s, n.id), c = canBuy(s, n), v = this.vis(n);
      b.hidden = !v; if (!v) continue;
      b.className = `node${n.seed ? ' s' : ''} ${c === 'locked' ? 'lockd' : c}${lv ? ' has' : ''}`;
      b.querySelector('i')!.textContent = c === 'locked' ? '' : n.id === 'root' ? '' : c === 'max' ? 'MAX' : `${lv}/${n.max}`;
      b.setAttribute('aria-label', c === 'locked' ? 'まだ見えない強化' : `${n.name} ${lv}/${n.max}`);
      if (n.parent) { const p = NODE.get(n.parent)!; L += `<line x1="${p.x * STEP}" y1="${p.y * SY}" x2="${n.x * STEP}" y2="${n.y * SY}" class="${lv ? 'has' : c === 'locked' ? 'lockd' : ''}"/>`; }
    }
    this.$('#lines').innerHTML = L;
  }

  private tryBuy(id: string, first: boolean): boolean {
    const n = NODE.get(id)!, had = this.s.levels[id] ?? 0, open = NODES.filter((m) => this.vis(m)).length;
    if (!buy(this.s, id)) { if (first && canBuy(this.s, n) !== 'max') { this.snd.sfx('error', 0.5); const e = this.nodeEl.get(id)!; e.classList.remove('no'); void e.offsetWidth; e.classList.add('no'); } return false; }
    if (id === 'cat' || id === 'cats') this.snd.sfx('meow', 0.8, 1 + Math.random() * 0.2); this.snd.sfx('buy', 0.7, 1 + Math.min(0.5, had * 0.06));
    this.drawTree(); this.money(true); this.h.bought(); this.showTip(id);
    const e = this.nodeEl.get(id)!; e.classList.remove('got'); void e.offsetWidth; e.classList.add('got');
    if (NODES.filter((m) => this.vis(m)).length !== open) { this.$('#pan').classList.add('ease'); this.center(); setTimeout(() => { this.$('#pan').classList.remove('ease'); if (this.tip) this.placeTip(); }, 380); }
    return true;
  }

  private showTip(id: string) {
    const s = this.s, n = NODE.get(id)!, lv = levelOf(s, id), c = canBuy(s, n), box = this.$('#tipbox'); this.tip = id;
    if (c === 'locked') box.innerHTML = `<h3>?</h3><p>「${NODE.get(n.parent!)!.name}」を買うと見える</p>`;
    else {
      const now = n.show(statsOf(s)), next = c === 'max' ? '' : n.show(computeStats({ ...s.levels, [id]: lv + 1 }));
      box.innerHTML = `<h3>${n.name}</h3><p>${n.desc}</p><div class="val">${now}${next ? `<span>→</span><b>${next}</b>` : ''}</div>` +
        (c === 'max' ? '' : `<div class="cost ${c}">${icon(n.seed ? 'delapouite/plant-seed' : 'delapouite/two-coins')}${fmt(costOf(n, lv))}${n.seed ? ' <small>金の種</small>' : ''}</div>`);
    }
    box.hidden = false; this.placeTip();
  }
  private placeTip() {
    const r = this.nodeEl.get(this.tip!)!.getBoundingClientRect(), b = this.$('#tipbox'), w = b.offsetWidth, h = b.offsetHeight;
    const x = r.right + 14 + w > innerWidth ? r.left - w - 14 : r.right + 14; b.style.left = Math.max(8, x) + 'px'; b.style.top = Math.max(8, Math.min(innerHeight - h - 8, r.top + r.height / 2 - h / 2)) + 'px';
  }
  private hideTip() { this.tip = null; const b = this.$('#tipbox'); if (b) b.hidden = true; }

  // ---- 小窓
  private open(html: string) { this.modal = true; this.h.pause(true); this.$('#modal .card').innerHTML = html; this.$('#modal').hidden = false; this.$('#modal .close').onclick = () => { this.snd.sfx('click'); this.closeModal(); }; this.$('#modal .close').focus(); }
  closeModal() { this.modal = false; this.$('#modal').hidden = true; this.h.pause(false); }
  settings() {
    const s = this.s, v = this.set, m = Math.floor(s.playSec / 60);
    this.open(`<h2>設定</h2>
      <label class="row"><span>効果音</span><input type="range" min="0" max="1" step="0.05" id="se" value="${v.se}"></label>
      <label class="row"><span>音楽</span><input type="range" min="0" max="1" step="0.05" id="bgm" value="${v.bgm}"></label>
      <label class="row"><span>軽い表示(動きが重いとき)</span><input type="checkbox" id="low" ${v.low ? 'checked' : ''}></label>
      <h3>記録</h3><dl><dt>遊んだ時間</dt><dd>${m >= 60 ? Math.floor(m / 60) + '時間' : ''}${m % 60}分</dd><dt>日数</dt><dd>${s.days}日</dd><dt>刈った数</dt><dd>${fmt(s.counts.reduce((a, b) => a + b, 0))}</dd><dt>1日の最高額</dt><dd>${fmt(s.bestDay)}</dd></dl>
      <div class="foot"><button class="plain" id="cr">使っている素材</button><button class="plain warn" id="wipe">はじめからやり直す</button><button class="mid close">もどる</button></div>`);
    const up = () => { v.se = +this.$<HTMLInputElement>('#se').value; v.bgm = +this.$<HTMLInputElement>('#bgm').value; v.low = this.$<HTMLInputElement>('#low').checked; this.h.settings(v); };
    for (const q of ['#se', '#bgm', '#low']) this.$(q).oninput = up;
    this.$('#cr').onclick = () => this.credits();
    let sure = false; this.$('#wipe').onclick = () => { if (sure) this.h.reset(); else { sure = true; this.$('#wipe').textContent = '本当に消す?もう一度押すと消えます'; } };
  }
  private creditList() {
    const g = (t: string, l: credits.Credit[]) => `<h3>${t}</h3><ul class="cr">${l.map(([a, b, u, c]) => `<li><a href="${u}" target="_blank" rel="noopener">${esc(a)}</a> ${esc(b)} <small>${c}</small></li>`).join('')}</ul>`;
    return g('3Dモデル', credits.models) + g('音楽', credits.music) + g('効果音', credits.sounds) + g('アイコンとフォント', credits.others) + '<p class="note">モデルは必要な部分の抜き出し・縮小・色の調整、音は長さと音量の調整をして使っています。</p>';
  }
  credits() { this.open(`<h2>使っている素材</h2><div class="scroll">${this.creditList()}</div><div class="foot"><button class="mid close">もどる</button></div>`); }

  ending(go: () => void) {
    const s = this.s, m = Math.floor(s.playSec / 60); this.show('end');
    this.$('#end').innerHTML = `<div class="inner"><h1>黄金の大かぼちゃを<br>かりとった!</h1><p>鎌1本からはじまった畑は、見わたすかぎりの実りになった。</p>
      <dl><dt>かかった日数</dt><dd>${s.days}日</dd><dt>遊んだ時間</dt><dd>${m >= 60 ? Math.floor(m / 60) + '時間' : ''}${m % 60}分</dd><dt>刈った数</dt><dd>${fmt(s.counts.reduce((a, b) => a + b, 0))}</dd><dt>かせいだコイン</dt><dd>${fmt(s.earned)}</dd></dl>
      <button class="big" id="more">まだまだ刈る</button><div class="staff">${this.creditList()}</div></div>`;
    this.$('#more').onclick = () => { this.snd.sfx('click'); go(); };
  }
}
