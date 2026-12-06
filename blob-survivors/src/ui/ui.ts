import * as THREE from 'three';
import { icons } from './icons';
import { G } from '../game/state';
import { ui, startRun, applyChoice, resumeAfterChoice, genChoices, giveUp, type Choice, type ChestResult } from '../game/game';
import { W, PS, WEAPONS, META, metaCost, RUN_TIME, WEAPON_MAX, PASSIVE_MAX, BOSS_JP, type WeaponId } from '../game/data';
import { enemies } from '../game/enemies';
import { meta, settings, save } from '../core/save';
import { sfx, music, musicDuck, applyVolumes, unlock, resumeMusic } from '../core/audio';
import { camera, applyQuality, isTouch } from '../core/render';
import { input, clearSticks } from '../core/input';
import { initFx } from '../fx/fx';
import { setWorldMode } from '../world/world';

/** DOM overlay UI: title, start select, HUD, level-up, chest, pause, results, shop, settings, credits. */
const app = document.getElementById('app')!;
const h = (html: string) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild as HTMLElement; };
const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
const img = (k: string, cls = '') => `<img class="${cls}" src="${icons[k] ?? ''}" alt="" draggable="false">`;
const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const screens: Record<string, HTMLElement> = {};
let onTitle = true;
function show(id: string) { for (const [k, el] of Object.entries(screens)) el.classList.toggle('show', k === id); }
function hideAll() { show(''); }
function bindHover(root: HTMLElement) { root.querySelectorAll('button, .card, .wcard').forEach((b) => b.addEventListener('pointerenter', () => sfx('hover', { vol: 0.25, gap: 0.03 }))); }
const click = () => sfx('click', { vol: 0.5 });

// ------------------------------------------------------------------ title
function buildTitle() {
  const el = h(`<div id="title" class="screen">
    <div class="top"><span class="chip">${img('coin')}<span id="tcoins">0</span></span></div>
    <div class="main"><div class="menu">
      <div class="logo-wrap"><div class="logo"><span class="l1">ぷにぷに</span><span class="l2">サバイバー</span><span class="sub">5 MINUTES ・ SURVIVE</span></div></div>
      <button class="btn primary" data-a="start">${img('w_star', 'ico')}スタート</button>
      <button class="btn" data-a="shop">${img('m_Ring1', 'ico')}パワーアップ</button>
      <button class="btn" data-a="settings">${img('m_kk_spellbook_open', 'ico')}せってい</button>
      <button class="btn ghost small" data-a="credits">クレジット</button>
      <div class="best" id="tbest"></div>
    </div></div>
    <div class="foot">${isTouch ? 'ドラッグで移動・たおすと地面がピンクにぬれる！ゲージがたまったらバースト' : 'WASDで移動・たおすと地面がピンクにぬれる！ゲージMAXで Space＝ぬりバースト'}</div>
  </div>`);
  el.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest('button')?.dataset.a; if (!a) return; click(); unlock(); resumeMusic();
    if (a === 'start') openStart(); if (a === 'shop') openShop(); if (a === 'settings') openSettings('title'); if (a === 'credits') openCredits();
  });
  bindHover(el); app.appendChild(el); screens.title = el;
}
export function showTitle() {
  onTitle = true; G.state = 'title'; input.enabled = false; clearSticks(); $('#hud').classList.remove('show'); $('#sticks')?.classList.remove('on');
  $('#tcoins').textContent = String(meta.coins);
  const b = meta.best; $('#tbest').innerHTML = b.time > 0 ? `ベスト ${fmt(b.time)} ・ Lv${b.level} ・ ${b.kills}体${b.cleared ? ` ・ クリア ${b.cleared}回` : ''}` : '';
  show('title'); music('bgm_game'); musicDuck(1); setWorldMode(false);
}
export const isOnTitle = () => onTitle;

// ------------------------------------------------------------------ start weapon select
const STARTERS: WeaponId[] = ['star', 'heart', 'slash', 'knife', 'bow', 'potion'];
function buildStart() {
  const el = h(`<div id="start" class="screen veil"><div class="panel"><button class="close" data-a="back">×</button>
    <h2>さいしょの武器をえらぼう</h2><div class="wgrid"></div><div class="howto">${isTouch ? 'ドラッグ：移動　ピンクの陣地の上は有利！　満タンでバーストボタン' : 'WASD：移動　攻撃は自動　ピンクの陣地の上は有利！　Space：ぬりバースト'}</div></div></div>`);
  const grid = $('.wgrid', el);
  for (const id of STARTERS) { const d = W[id]; const c = h(`<button class="wcard" data-w="${id}">${img('w_' + id)}<b>${d.name}</b><small>${d.desc}</small></button>`); grid.appendChild(c); }
  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement; if (t.closest('[data-a=back]')) { sfx('back', { vol: 0.5 }); show('title'); return; }
    const w = t.closest<HTMLElement>('[data-w]')?.dataset.w as WeaponId | undefined; if (!w) return;
    sfx('select', { vol: 0.5 }); beginRun(w);
  });
  bindHover(el); app.appendChild(el); screens.start = el;
}
function openStart() { show('start'); }
function beginRun(w: WeaponId) {
  onTitle = false; hideAll(); $('#hud').classList.add('show'); if (isTouch) { $('#sticks')?.classList.add('on'); touchHint(); }
  startRun(w); renderSlots();
}
function touchHint() {
  const el = h(`<div class="touchhint"><span>ドラッグで移動 — たおすと地面がぬれる！</span></div>`); document.body.appendChild(el);
  setTimeout(() => (el.style.opacity = '0'), 4000); setTimeout(() => el.remove(), 5200);
}

// ------------------------------------------------------------------ HUD
let hud: HTMLElement; let lastSlots = '';
function buildHud() {
  hud = h(`<div id="hud">
    <div class="xp"><div class="f"></div><div class="lv">Lv 1</div></div>
    <div class="time">00:00</div>
    <div class="left"><div class="hpbar"><div class="d"></div><div class="f"></div><span></span></div><div class="slots w"></div><div class="slots p"></div></div>
    <div class="stats"><div class="stat">${img('skull')}<span class="k">0</span></div><div class="stat">${img('coin')}<span class="c">0</span></div></div>
    <button class="pause">II</button>
    <button class="burst"><svg viewBox="0 0 100 100"><circle class="bg" cx="50" cy="50" r="44"/><circle class="fg" cx="50" cy="50" r="44"/></svg><b>ぬり<br>バースト</b><small>${isTouch ? 'タップ' : 'Space'}</small></button>
    <div class="terr"><span class="sd"></span><span class="cv">じんち 0%</span></div>
    <div class="boss"><div class="n"></div><div class="b"><div class="f"></div></div></div>
    <div class="phpbar"><div class="f"></div></div>
  </div>`);
  $('.pause', hud).addEventListener('click', () => { if (G.state === 'play') openPause(); });
  const bb = $('.burst', hud); const fire = (e: Event) => { e.preventDefault(); e.stopPropagation(); input.burstPressed = true; };
  bb.addEventListener('pointerdown', fire); bb.addEventListener('touchstart', fire, { passive: false });
  app.appendChild(hud);
}
let bossName: string | null = null;
const _pv = new THREE.Vector3();
function updateHud() {
  if (!hud || onTitle) return;
  $('.xp .f', hud).style.width = `${Math.min(100, (G.xp / G.xpNext) * 100)}%`;
  $('.xp .lv', hud).textContent = `Lv ${G.level}`;
  const tm = $('.time', hud); const tt = Math.min(G.t, RUN_TIME); tm.textContent = G.t >= RUN_TIME ? 'BOSS' : fmt(tt); tm.classList.toggle('final', G.t >= RUN_TIME - 30);
  const hp = Math.max(0, G.hp) / G.stats.maxHp * 100;
  $('.hpbar .f', hud).style.width = `${hp}%`; $('.hpbar .d', hud).style.width = `${hp}%`; $('.hpbar span', hud).textContent = `${Math.ceil(Math.max(0, G.hp))} / ${G.stats.maxHp}`;
  {
    const g = G.paintGauge, full = g >= 100; const b = $('.burst', hud);
    ($('.fg', b) as unknown as SVGCircleElement).style.strokeDashoffset = String(276.5 * (1 - g / 100));
    b.classList.toggle('ready', full);
    const t = $('.terr', hud); t.className = 'terr ' + (G.paintSide === 1 ? 'mine' : G.paintSide === -1 ? 'theirs' : '');
    $('.sd', t).textContent = G.paintSide === 1 ? 'じんち！ はやい' : G.paintSide === -1 ? 'どろどろ… おそい' : '';
    $('.cv', t).textContent = `じんち ${Math.round(G.paintCov * 100)}%`;
  }
  $('.stat .k', hud).textContent = String(G.kills); $('.stat .c', hud).textContent = String(G.coins);
  // player HP bar under the feet
  _pv.set(G.player.pos.x, -0.05, G.player.pos.z).project(camera);
  const ph = $('.phpbar', hud); ph.style.left = `${(_pv.x * 0.5 + 0.5) * innerWidth}px`; ph.style.top = `${(-_pv.y * 0.5 + 0.5) * innerHeight + 6}px`;
  ph.style.display = G.state === 'play' || G.state === 'intro' ? 'block' : 'none'; $('.f', ph).style.width = `${hp}%`;
  if (bossName) {
    let hpSum = 0, maxSum = 0; for (let i = 0; i < enemies.n; i++) if (enemies.alive[i] && enemies.boss[i]) { hpSum += Math.max(0, enemies.hp[i]); maxSum += enemies.maxHp[i]; }
    $('.boss .f', hud).style.width = `${maxSum ? (hpSum / maxSum) * 100 : 0}%`;
  }
  const sig = G.weapons.map((w) => w.id + w.lv + w.evo).join() + '|' + G.passives.map((p) => p.id + p.lv).join();
  if (sig !== lastSlots) renderSlots();
}
function renderSlots() {
  lastSlots = G.weapons.map((w) => w.id + w.lv + w.evo).join() + '|' + G.passives.map((p) => p.id + p.lv).join();
  const ws = $('.slots.w', hud), ps = $('.slots.p', hud); ws.innerHTML = ''; ps.innerHTML = '';
  for (let k = 0; k < 6; k++) { const w = G.weapons[k]; ws.appendChild(h(w ? `<div class="slot ${w.evo ? 'evo' : ''}">${img('w_' + w.id)}<span class="lvp">${w.evo ? '★' : w.lv}</span></div>` : `<div class="slot empty"></div>`)); }
  for (let k = 0; k < 6; k++) { const p = G.passives[k]; ps.appendChild(h(p ? `<div class="slot p">${img('p_' + p.id)}<span class="lvp">${p.lv}</span></div>` : `<div class="slot p empty"></div>`)); }
}

// ------------------------------------------------------------------ level up
function buildLevel() {
  const el = h(`<div id="levelup" class="screen veil"><div class="panel"><h2>レベルアップ！</h2><div class="cards"></div>
    <div class="row"><button class="btn small ghost" data-a="reroll">🎲 えらびなおす <span class="n"></span></button><button class="btn small ghost" data-a="skip">スキップ <span class="n"></span></button></div></div></div>`);
  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const a = t.closest<HTMLElement>('[data-a]')?.dataset.a;
    if (a === 'reroll' && G.rerolls > 0) { G.rerolls--; sfx('toggle', { vol: 0.5 }); renderCards(genChoices()); return; }
    if (a === 'skip' && G.skips > 0) { G.skips--; sfx('back', { vol: 0.5 }); G.coins += 10; closeLevel(); return; }
    const c = t.closest<HTMLElement>('.card'); if (c) pickCard(+c.dataset.i!);
  });
  app.appendChild(el); screens.levelup = el;
}
let curChoices: Choice[] = []; let lvOpenedAt = 0;
function pips(lv: number, max: number) { let s = '<div class="pips">'; for (let k = 1; k <= max; k++) s += `<i class="${k < lv ? 'on' : k === lv ? 'nx' : ''}"></i>`; return s + '</div>'; }
function renderCards(cs: Choice[]) {
  curChoices = cs; const box = $('.cards', screens.levelup); box.innerHTML = '';
  cs.forEach((c, i) => {
    const max = c.kind === 'weapon' ? WEAPON_MAX : c.kind === 'passive' ? PASSIVE_MAX : 0;
    const tag = c.isNew ? `<span class="tag new">NEW!</span>` : c.kind === 'passive' ? `<span class="tag pas">Lv.${c.lv}</span>` : c.kind === 'weapon' ? `<span class="tag">Lv.${c.lv}</span>` : '';
    let evh = '';
    if (c.kind === 'weapon') { const d = W[c.id as WeaponId]; evh = `<div class="evh">進化：${PS[d.with].name}と最大Lvで「${d.evo}」</div>`; }
    if (c.kind === 'passive') { const ws = WEAPONS.filter((w) => w.with === c.id).map((w) => w.name); if (ws.length) evh = `<div class="evh">${ws.join('・')}の進化に必要</div>`; }
    box.appendChild(h(`<button class="card" data-i="${i}">${tag}<span class="key">${i + 1}</span><div class="ic">${img(c.icon)}</div><div class="body"><div class="nm">${c.name}</div><div class="ds">${c.desc}</div>${max ? pips(c.lv, max) : ''}${evh}</div></button>`));
  });
  bindHover(box);
  $('[data-a=reroll] .n', screens.levelup).textContent = `×${G.rerolls}`; ($('[data-a=reroll]', screens.levelup) as HTMLButtonElement).disabled = G.rerolls <= 0;
  $('[data-a=skip] .n', screens.levelup).textContent = `×${G.skips}`; ($('[data-a=skip]', screens.levelup) as HTMLButtonElement).disabled = G.skips <= 0;
}
function pickCard(i: number) {
  if (performance.now() - lvOpenedAt < 350) return; // avoid accidental taps
  const c = curChoices[i]; if (!c) return; sfx('select', { vol: 0.55 }); applyChoice(c); closeLevel();
}
function closeLevel() { show(''); resumeAfterChoice(); renderSlots(); }
ui.levelUp = (cs) => { renderCards(cs); lvOpenedAt = performance.now(); show('levelup'); clearSticks(); };

// ------------------------------------------------------------------ chest
function buildChest() {
  const el = h(`<div id="chest" class="screen veil"><div class="panel"><h2>たからばこ！</h2><div class="stage"><div class="box"><div class="rays"></div>${img('chest')}</div><div class="items"></div><div class="coins"></div><button class="btn primary" data-a="ok" style="display:none">OK</button></div></div></div>`);
  el.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('[data-a=ok]')) { click(); show(''); resumeAfterChoice(); renderSlots(); } });
  app.appendChild(el); screens.chest = el;
}
ui.chest = (r: ChestResult) => {
  const el = screens.chest; show('chest'); clearSticks();
  const box = $('.box', el), items = $('.items', el), coins = $('.coins', el), ok = $('[data-a=ok]', el), rays = $('.rays', el);
  items.innerHTML = ''; coins.innerHTML = ''; ok.style.display = 'none'; rays.classList.remove('on'); box.classList.add('shake');
  $('h2', el).textContent = r.evo ? 'しんか！' : 'たからばこ！';
  setTimeout(() => {
    box.classList.remove('shake'); rays.classList.add('on'); sfx(r.evo ? 'evolve' : 'magic2', { vol: 0.6 });
    r.items.forEach((c, k) => setTimeout(() => {
      items.appendChild(h(c.evo ? `<div class="it evo"><span class="tag">EVOLUTION</span>${img(c.icon)}<b>${c.name}</b><small>${c.desc}</small></div>` : `<div class="it">${img(c.icon)}<b>${c.name}</b><small>${c.isNew ? 'NEW' : 'Lv.' + c.lv}　${c.desc}</small></div>`));
      sfx('bell', { vol: 0.3, rate: 1 + k * 0.12 });
    }, k * 380));
    setTimeout(() => { coins.innerHTML = `${img('coin')} +${r.coins}`; sfx('coinbit', { vol: 0.4 }); ok.style.display = ''; }, r.items.length * 380 + 200);
  }, 1000);
};

// ------------------------------------------------------------------ pause
function buildPause() {
  const el = h(`<div id="pause" class="screen veil"><div class="panel"><h2>ポーズ</h2><div class="build"><div><h3>ぶき</h3><div class="blist w"></div></div><div><h3>アイテム</h3><div class="blist p"></div></div></div>
    <div class="stat-list"></div>
    <div class="row"><button class="btn primary" data-a="resume">つづける</button><button class="btn" data-a="settings">せってい</button><button class="btn ghost" data-a="quit">あきらめる</button></div></div></div>`);
  el.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')?.dataset.a; if (!a) return; click();
    if (a === 'resume') closePause(); if (a === 'settings') openSettings('pause');
    if (a === 'quit') { show(''); musicDuck(1); giveUp(); }
  });
  bindHover(el); app.appendChild(el); screens.pause = el;
}
export function openPause() {
  if (G.state !== 'play') return; G.state = 'pause'; musicDuck(0.35); clearSticks(); sfx('toggle', { vol: 0.4 });
  const el = screens.pause; const wl = $('.blist.w', el), pl = $('.blist.p', el); wl.innerHTML = ''; pl.innerHTML = '';
  const maxD = Math.max(1, ...G.weapons.map((w) => w.dmgDone));
  for (const w of G.weapons) wl.appendChild(h(`<div class="bitem">${img('w_' + w.id)}<div class="grow">${w.evo ? W[w.id].evo : W[w.id].name} <small>${w.evo ? '★' : 'Lv.' + w.lv}</small><div class="bar" style="width:${(w.dmgDone / maxD) * 100}%"></div></div><span class="dmg">${Math.round(w.dmgDone)}</span></div>`));
  for (const p of G.passives) pl.appendChild(h(`<div class="bitem">${img('p_' + p.id)}<div class="grow">${PS[p.id].name} <small>Lv.${p.lv}</small></div><span class="dmg">${PS[p.id].desc}</span></div>`));
  const s = G.stats; const pct = (v: number) => `${v >= 1 ? '+' : ''}${Math.round((v - 1) * 100)}%`;
  $('.stat-list', el).innerHTML = [['最大HP', s.maxHp], ['攻撃力', pct(s.might)], ['範囲', pct(s.area)], ['クールダウン', `${Math.round((s.cd - 1) * 100)}%`], ['攻撃速度', pct(s.speed)], ['回復', `${s.regen.toFixed(2)}/秒`], ['防御', s.armor], ['回収範囲', `${s.magnet.toFixed(1)}m`], ['経験値', pct(s.xp)], ['幸運', `${Math.round(s.luck * 100)}%`], ['コイン', pct(s.coin)], ['移動速度', pct(s.move)]].map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
  show('pause');
}
function closePause() { show(''); G.state = 'play'; musicDuck(1); }

// ------------------------------------------------------------------ results
function buildResults() {
  const el = h(`<div id="results" class="screen veil"><div class="panel"><h2></h2><div class="kv"></div><div class="build" style="margin-top:14px"><div><h3>ぶきのダメージ</h3><div class="blist w"></div></div><div><h3>アイテム</h3><div class="blist p"></div></div></div>
    <div class="row"><button class="btn primary" data-a="again">もういちど</button><button class="btn" data-a="shop">パワーアップ</button><button class="btn ghost" data-a="title">タイトルへ</button></div></div></div>`);
  el.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')?.dataset.a; if (!a) return; click();
    if (a === 'again') { showTitle(); openStart(); }
    if (a === 'title') showTitle();
    if (a === 'shop') { showTitle(); openShop(); }
  });
  bindHover(el); app.appendChild(el); screens.results = el;
}
ui.results = (win) => {
  const el = screens.results; const t = $('h2', el); t.textContent = win ? 'ステージクリア！' : 'ゲームオーバー'; t.className = win ? 'win' : 'lose';
  const earned = (G as any).earned ?? 0;
  $('.kv', el).innerHTML = `<div><b>${fmt(Math.min(G.t, RUN_TIME))}</b><small>生きのびた時間</small></div><div><b>${G.level}</b><small>レベル</small></div><div><b>${G.kills}</b><small>たおした数</small></div><div><b>${Math.round((G as any).paintArea ?? 0)}㎡</b><small>ぬった面積</small></div><div><b>+${earned}</b><small>獲得コイン</small></div>`;
  const wl = $('.blist.w', el), pl = $('.blist.p', el); wl.innerHTML = ''; pl.innerHTML = '';
  const maxD = Math.max(1, ...G.weapons.map((w) => w.dmgDone));
  for (const w of [...G.weapons].sort((a, b) => b.dmgDone - a.dmgDone)) wl.appendChild(h(`<div class="bitem">${img('w_' + w.id)}<div class="grow">${w.evo ? W[w.id].evo : W[w.id].name} <small>${w.evo ? '★' : 'Lv.' + w.lv}</small><div class="bar" style="width:${(w.dmgDone / maxD) * 100}%"></div></div><span class="dmg">${Math.round(w.dmgDone).toLocaleString()}</span></div>`));
  for (const p of G.passives) pl.appendChild(h(`<div class="bitem">${img('p_' + p.id)}<div class="grow">${PS[p.id].name}</div><span class="dmg">Lv.${p.lv}</span></div>`));
  $('#hud').classList.remove('show'); $('#sticks')?.classList.remove('on');
  show('results'); sfx(win ? 'evolve' : 'back', { vol: 0.5 });
};

// ------------------------------------------------------------------ shop
function buildShop() {
  const el = h(`<div id="shop" class="screen veil"><div class="panel"><button class="close" data-a="back">×</button><h2>パワーアップ</h2><div class="shophead"><span class="chip">${img('coin')}<span class="cn"></span></span></div><div class="shop"></div>
    <div class="row"><button class="btn small ghost" data-a="refund">ぜんぶ払い戻す</button></div></div></div>`);
  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement; const a = t.closest<HTMLElement>('[data-a]')?.dataset.a;
    if (a === 'back') { sfx('back', { vol: 0.5 }); showTitle(); return; }
    if (a === 'refund') {
      let back = 0; for (const d of META) for (let r = 0; r < (meta.ranks[d.id] ?? 0); r++) back += metaCost(d, r);
      meta.coins += back; meta.ranks = {}; save(); sfx('coin2', { vol: 0.5 }); renderShop(); return;
    }
    const id = t.closest<HTMLElement>('[data-buy]')?.dataset.buy; if (!id) return;
    const d = META.find((m) => m.id === id)!; const r = meta.ranks[id] ?? 0; const c = metaCost(d, r);
    if (r >= d.max || meta.coins < c) { sfx('back', { vol: 0.4 }); return; }
    meta.coins -= c; meta.ranks[id] = r + 1; save(); sfx('levelup', { vol: 0.4, rate: 1.3 }); renderShop();
  });
  app.appendChild(el); screens.shop = el;
}
function renderShop() {
  const el = screens.shop; $('.cn', el).textContent = String(meta.coins); const box = $('.shop', el); box.innerHTML = '';
  for (const d of META) {
    const r = meta.ranks[d.id] ?? 0; const c = metaCost(d, r); const maxed = r >= d.max;
    let p = '<div class="pips">'; for (let k = 0; k < d.max; k++) p += `<i class="${k < r ? 'on' : ''}"></i>`; p += '</div>';
    box.appendChild(h(`<div class="sitem">${img('m_' + d.icon)}<b>${d.name}</b><small>${d.per}</small>${p}<button class="btn small ${maxed ? '' : 'primary'}" data-buy="${d.id}" ${maxed || meta.coins < c ? 'disabled' : ''}>${maxed ? 'MAX' : `${img('coin')} ${c}`}</button></div>`));
  }
  bindHover(box);
}
function openShop() { renderShop(); show('shop'); }

// ------------------------------------------------------------------ settings
let settingsFrom = 'title';
function buildSettings() {
  const el = h(`<div id="settings" class="screen veil"><div class="panel"><button class="close" data-a="back">×</button><h2>せってい</h2><div class="set">
    <label>BGM<input type="range" min="0" max="1" step="0.05" data-k="bgm"></label>
    <label>効果音<input type="range" min="0" max="1" step="0.05" data-k="sfx"></label>
    <label>画質<div class="seg" data-k="quality"><button data-v="0">ひくい</button><button data-v="1">ふつう</button><button data-v="2">きれい</button></div></label>
    <label>画面のゆれ<button class="tog" data-k="shake"></button></label>
    <label>ダメージ数字<button class="tog" data-k="dmgNum"></button></label>
  </div></div></div>`);
  const sync = () => {
    el.querySelectorAll<HTMLInputElement>('input[type=range]').forEach((r) => (r.value = String((settings as any)[r.dataset.k!])));
    el.querySelectorAll<HTMLElement>('.seg button').forEach((b) => b.classList.toggle('on', +b.dataset.v! === settings.quality));
    el.querySelectorAll<HTMLElement>('.tog').forEach((b) => b.classList.toggle('on', !!(settings as any)[b.dataset.k!]));
  };
  el.addEventListener('input', (e) => { const r = e.target as HTMLInputElement; if (r.dataset.k) { (settings as any)[r.dataset.k] = +r.value; applyVolumes(); save(); } });
  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-a=back]')) { sfx('back', { vol: 0.5 }); if (settingsFrom === 'pause') show('pause'); else show('title'); return; }
    const sb = t.closest<HTMLElement>('.seg button'); if (sb) { settings.quality = +sb.dataset.v!; applyQuality(); save(); sync(); sfx('toggle', { vol: 0.5 }); return; }
    const tg = t.closest<HTMLElement>('.tog'); if (tg) { (settings as any)[tg.dataset.k!] = !(settings as any)[tg.dataset.k!]; save(); sync(); sfx('toggle', { vol: 0.5 }); }
  });
  (el as any).sync = sync; app.appendChild(el); screens.settings = el;
}
function openSettings(from: string) { settingsFrom = from; (screens.settings as any).sync(); show('settings'); }

// ------------------------------------------------------------------ credits
const CREDITS: [string, string, string][] = [
  ['キャラクター AvatarSample_E', 'VRoid Project（pixiv）', 'CC0'],
  ['アニメーション Universal Animation Library', 'Quaternius', 'CC0'],
  ['モンスター Cute Animated Monsters / Animated Monster Pack', 'Quaternius', 'CC0'],
  ['自然 Stylized Nature MegaKit', 'Quaternius', 'CC0'],
  ['アイテム Ultimate RPG Items Pack', 'Quaternius', 'CC0'],
  ['武器 KayKit Adventurers', 'Kay Lousberg', 'CC0'],
  ['クリスタル Large Crystal', 'AnyRPG（OpenGameArt）', 'CC0'],
  ['ポーション Potion_1', 'OwlishMedia（OpenGameArt）', 'CC0'],
  ['本 Book Encyclopedia Set 01', 'Poly Haven', 'CC0'],
  ['氷の質感 Ice003', 'ambientCG', 'CC0'],
  ['炎・爆発・けむり VFX Image Sequences', 'Unity Technologies', 'CC0'],
  ['パーティクル Particle Pack', 'Kenney', 'CC0'],
  ['ぬりスプラット Splat Pack', 'Kenney', 'CC0'],
  ['パーティクル Particle textures', 'Picster', 'CC0'],
  ['電気の輪 VFX Free Pack', 'CodeManu', 'CC0'],
  ['光・キラキラ Lens-Flares and Particles', 'hc（hackcraft.de）', 'CC0'],
  ['効果音 RPG / 100 CC0 SFX / Breaking & Falling / Water Splash', 'rubberduck（OpenGameArt）', 'CC0'],
  ['効果音 RPG Audio / UI Audio', 'Kenney', 'CC0'],
  ['効果音 Sound Pack 01', 'wobbleboxx', 'CC0'],
  ['効果音 Magical sounds', 'JaggedStone', 'CC0'],
  ['BGM Happy Adventure', 'TinyWorlds', 'CC0'],
  ['BGM Apple Cider', 'Zane Little Music', 'CC0'],
  ['BGM Happy Lullaby / Battle Theme A', 'cynicmusic', 'CC0'],
  ['フォント M PLUS Rounded 1c', 'M+ FONTS Project', 'SIL OFL 1.1'],
  ['three.js / three-vrm', 'three.js authors / pixiv', 'MIT'],
];
function buildCredits() {
  const el = h(`<div id="credits" class="screen veil"><div class="panel"><button class="close" data-a="back">×</button><h2>クレジット</h2><div class="credits"><table>${CREDITS.map(([a, b, c]) => `<tr><td>${a}</td><td>${b}</td><td>${c}</td></tr>`).join('')}</table>
    <p style="text-align:center">すべての素材は外部の配布物です。ゲーム内で色や質感を調整しています。</p></div></div></div>`);
  el.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('[data-a=back]')) { sfx('back', { vol: 0.5 }); show('title'); } });
  app.appendChild(el); screens.credits = el;
}
function openCredits() { show('credits'); }

// ------------------------------------------------------------------ banners & misc
let bannerQ: { t: string; s?: string; c?: string }[] = []; let bannerBusy = false;
function nextBanner() {
  const b = bannerQ.shift(); if (!b) { bannerBusy = false; return; } bannerBusy = true;
  const el = h(`<div class="banner ${b.c ?? ''}"><div class="t">${b.t}</div>${b.s ? `<div class="s">${b.s}</div>` : ''}</div>`); document.body.appendChild(el);
  setTimeout(() => { el.remove(); nextBanner(); }, 2300);
}
ui.banner = (t, s, c) => { bannerQ.push({ t, s, c }); if (bannerQ.length > 3) bannerQ.shift(); if (!bannerBusy) nextBanner(); };
ui.bossBar = (name) => { bossName = name; const b = $('.boss', hud); b.classList.toggle('show', !!name); if (name) $('.n', b).textContent = BOSS_JP[name] ?? name; };
ui.hud = updateHud;
ui.flashLevel = () => { const x = $('.xp', hud); x.classList.add('flash'); setTimeout(() => x.classList.remove('flash'), 300); };
ui.revive = () => {};

// keyboard shortcuts
window.addEventListener('keydown', (e) => {
  if (screens.levelup?.classList.contains('show')) { const n = parseInt(e.key); if (n >= 1 && n <= curChoices.length) pickCard(n - 1); if (e.key === 'r' || e.key === 'R') ($('[data-a=reroll]', screens.levelup) as HTMLButtonElement).click(); }
  if (screens.chest?.classList.contains('show') && (e.key === 'Enter' || e.key === ' ')) { const ok = $('[data-a=ok]', screens.chest); if (ok.style.display !== 'none') ok.click(); }
});
export function pollPause() {
  if (!input.pausePressed) return; input.pausePressed = false;
  if (G.state === 'play') openPause(); else if (G.state === 'pause' && screens.pause.classList.contains('show')) closePause();
}

export function buildUI() {
  buildTitle(); buildStart(); buildHud(); buildLevel(); buildChest(); buildPause(); buildResults(); buildShop(); buildSettings(); buildCredits();
  void initFx;
}
