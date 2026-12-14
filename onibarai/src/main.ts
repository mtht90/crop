import './style.css';
import { CARDS, TYPE_NAME, type Fmt } from './cards';
import { Combat, STATUS_INFO, type EnemyInst, type Fighter, type StatusKey } from './combat';
import { ENCOUNTERS } from './enemies';
import { EVENTS, type EventDef } from './events';
import { RELICS, RELIC_LIST } from './relics';
import {
  addCard, addRelic, cardChoices, cardPrice, genMap, loadBest, loadRun, MAP_COLS, MAP_ROWS, newRun,
  NODE_INFO, randomRelic, reachable, recordEnd, saveRun, type Best, type CardInst, type MapNode, type NodeType, type Run,
} from './run';
import { pick, randInt, shuffle } from './rng';
import { sfx } from './sfx';

// ================= 画面の状態 =================
type Screen =
  | { k: 'title' }
  | { k: 'help' }
  | { k: 'map' }
  | { k: 'combat'; c: Combat; node: NodeType }
  | { k: 'reward'; gold: number; cards: CardInst[] | null; relic: string | null; boss: boolean }
  | { k: 'bossRelic'; choices: string[] }
  | { k: 'rest'; done: string | null }
  | { k: 'shop'; cards: { c: CardInst; price: number; sold: boolean }[]; relics: { id: string; price: number; sold: boolean }[]; removed: boolean }
  | { k: 'event'; ev: EventDef; result: string | null }
  | { k: 'treasure'; relic: string | null; opened: boolean }
  | { k: 'end'; won: boolean; best: Best };

interface Picker {
  title: string;
  cards: CardInst[];
  mode: 'upgrade' | 'remove' | 'view';
  sel: number | null;
  cb: (c: CardInst | null) => void;
}

let run: Run | null = null;
let scr: Screen = { k: 'title' };
let picker: Picker | null = null;
let info: string | null = null;
let sel: number | null = null; // 戦闘で選んでいるカード
let busy = false;
let acting: number | null = null; // 行動中の敵
let lastSeenRun = loadRun();

const root = document.getElementById('app')!;
const fxLayer = document.getElementById('fx')!;
const toastEl = document.getElementById('toast')!;

// ================= 小物 =================
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);
const nl = (s: string) => esc(s).replace(/\n/g, '<br>');

const actions = new Map<string, () => void>();
let actSeq = 0;
/** クリックで fn を呼ぶための属性を返す */
function on(fn: () => void) {
  const id = 'a' + actSeq++;
  actions.set(id, fn);
  return `data-a="${id}"`;
}
root.addEventListener('click', (ev) => {
  const el = (ev.target as HTMLElement).closest<HTMLElement>('[data-a]');
  if (el && !el.hasAttribute('disabled')) {
    ev.stopPropagation();
    actions.get(el.dataset.a!)?.();
    return;
  }
  // 戦闘で空いたところを押すと選択を外す
  if (scr.k === 'combat' && sel !== null) { sel = null; render(); }
});

let toastTimer = 0;
function toast(msg: string) {
  toastEl.innerHTML = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 2600);
}

// ================= 部品 =================
const plainFmt: Fmt = { d: (n) => String(n), b: (n) => String(n) };
function combatFmt(c: Combat): Fmt {
  const mark = (v: number, n: number) => (v > n ? `<b class="nup">${v}</b>` : v < n ? `<b class="ndown">${v}</b>` : String(v));
  return { d: (n) => mark(c.playerAtk(n, null), n), b: (n) => mark(c.blockAmt(n), n) };
}

function cardCost(ci: CardInst) {
  const d = CARDS[ci.id];
  return ci.up && d.upCost !== undefined ? d.upCost : d.cost;
}

function cardHtml(ci: CardInst, o: { c?: Combat; attrs?: string; cls?: string; price?: number } = {}) {
  const d = CARDS[ci.id];
  const f = o.c ? combatFmt(o.c) : plainFmt;
  const cost = cardCost(ci);
  const costCls = ci.up && d.upCost !== undefined && d.upCost < d.cost ? ' cheaper' : '';
  return `<div class="card t-${d.type} r-${d.rarity}${ci.up ? ' up' : ''} ${o.cls ?? ''}" ${o.attrs ?? ''}>
    <div class="cost${costCls}">${cost}</div>
    <div class="cname">${esc(d.name)}${ci.up ? '+' : ''}</div>
    <div class="cart">${d.icon}</div>
    <div class="ctype">${TYPE_NAME[d.type]}</div>
    <div class="cdesc ${descSize(d.desc(ci.up, plainFmt))}">${d.desc(ci.up, f).split('\n').join('<br>')}</div>
    ${o.price !== undefined ? `<div class="price">💰${o.price}</div>` : ''}
  </div>`;
}

function descSize(t: string) {
  const n = t.replace(/\s/g, '').length;
  return n > 26 ? 'vlong' : n > 17 ? 'long' : '';
}

function statusRow(f: Fighter) {
  return `<div class="sts">${(Object.entries(f.st) as [StatusKey, number][])
    .filter(([, n]) => n)
    .map(([k, n]) => `<span class="st${STATUS_INFO[k].debuff ? ' debuff' : ''}">${STATUS_INFO[k].icon}<i>${k === 'keepBlock' ? '' : n}</i></span>`)
    .join('')}</div>`;
}

function statusText(f: Fighter) {
  const s = (Object.entries(f.st) as [StatusKey, number][]).filter(([, n]) => n);
  if (!s.length) return '';
  return s.map(([k, n]) => `${STATUS_INFO[k].icon}<b>${STATUS_INFO[k].name}</b>:${STATUS_INFO[k].desc(n)}`).join('<br>');
}

function hpBar(f: Fighter) {
  const pct = Math.max(0, (f.hp / f.maxHp) * 100);
  return `<div class="hpbar${f.block ? ' blocked' : ''}"><div class="fill" style="width:${pct}%"></div>
    <span>${f.hp} / ${f.maxHp}</span>${f.block ? `<div class="blk">🛡${f.block}</div>` : ''}</div>`;
}

function topBar() {
  if (!run) return '';
  const r = run;
  return `<header class="top">
    <div class="tstat hp">❤️ ${r.hp}/${r.maxHp}</div>
    <div class="tstat">💰 ${r.gold}</div>
    <div class="tstat">⛰️ ${r.act}幕 ${r.stats.floors}階</div>
    <button class="tbtn" ${on(() => openDeck())}>🎴 ${r.deck.length}</button>
    <button class="tbtn snd" ${on(() => { sfx.toggle(); render(); })}>${sfx.muted ? '🔇' : '🔊'}</button>
  </header>
  <div class="relics">${r.relics.map((id) => `<button class="relic" ${on(() => toast(`${RELICS[id].icon} <b>${RELICS[id].name}</b><br>${RELICS[id].desc}`))}>${RELICS[id].icon}</button>`).join('')}</div>`;
}

function openDeck() {
  if (!run) return;
  picker = { title: `デッキ(${run.deck.length} 枚)`, cards: sortDeck(run.deck), mode: 'view', sel: null, cb: () => {} };
  render();
}

function sortDeck(cs: CardInst[]) {
  const order = { attack: 0, skill: 1, power: 2 };
  return cs.slice().sort((a, b) => order[CARDS[a.id].type] - order[CARDS[b.id].type] || CARDS[a.id].cost - CARDS[b.id].cost || a.id.localeCompare(b.id) || Number(b.up) - Number(a.up));
}

function pickCard(title: string, filter: (c: CardInst) => boolean, mode: 'upgrade' | 'remove', cb: (c: CardInst | null) => void) {
  if (!run) return;
  picker = { title, cards: sortDeck(run.deck.filter(filter)), mode, sel: null, cb };
  render();
}

function pickerHtml() {
  if (!picker) return '';
  const p = picker;
  const close = () => { const cb = p.cb; picker = null; cb(null); render(); };
  const selCard = p.sel !== null ? p.cards.find((c) => c.uid === p.sel) : null;
  let footer = '';
  if (selCard && p.mode !== 'view') {
    const preview = p.mode === 'upgrade'
      ? `<div class="preview">${cardHtml(selCard)}<span class="arrow">➜</span>${cardHtml({ ...selCard, up: true })}</div>`
      : `<div class="preview">${cardHtml(selCard)}</div>`;
    footer = `${preview}<button class="btn primary" ${on(() => { const cb = p.cb; picker = null; cb(selCard); render(); })}>${p.mode === 'upgrade' ? '強化する' : '取りのぞく'}</button>`;
  }
  return `<div class="modal" ${on(() => { if (p.mode === 'view') close(); })}>
    <div class="modal-in" ${on(() => {})}>
      <div class="mhead"><h2>${esc(p.title)}</h2><button class="btn small" ${on(close)}>${p.mode === 'view' ? '閉じる' : 'やめる'}</button></div>
      <div class="grid">${p.cards.map((c) => cardHtml(c, { cls: p.sel === c.uid ? 'picked' : '', attrs: p.mode === 'view' ? '' : on(() => { p.sel = c.uid; render(); }) })).join('') || '<p class="muted">カードがありません</p>'}</div>
      ${footer ? `<div class="mfoot">${footer}</div>` : ''}
    </div>
  </div>`;
}

// ================= 画面ごとの描画 =================
function render() {
  actions.clear();
  actSeq = 0;
  let html = '';
  switch (scr.k) {
    case 'title': html = titleHtml(); break;
    case 'help': html = helpHtml(); break;
    case 'map': html = topBar() + mapHtml(); break;
    case 'combat': html = topBar() + combatHtml(scr.c); break;
    case 'reward': html = topBar() + rewardHtml(scr); break;
    case 'bossRelic': html = topBar() + bossRelicHtml(scr); break;
    case 'rest': html = topBar() + restHtml(scr); break;
    case 'shop': html = topBar() + shopHtml(scr); break;
    case 'event': html = topBar() + eventHtml(scr); break;
    case 'treasure': html = topBar() + treasureHtml(scr); break;
    case 'end': html = endHtml(scr); break;
  }
  if (info) html += `<div class="modal" ${on(() => { info = null; render(); })}><div class="infobox">${info}<p class="muted small">タップで閉じる</p></div></div>`;
  html += pickerHtml();
  root.innerHTML = html;
  root.dataset.screen = scr.k;
  if (scr.k === 'combat') flushFx(scr.c);
  if (scr.k === 'map') {
    const cur = root.querySelector('.mnode.avail') ?? root.querySelector('.mnode.here');
    const box = root.querySelector('.mapscroll');
    if (cur && box && !mapScrolled) {
      mapScrolled = true;
      cur.scrollIntoView({ block: 'center' });
    }
  }
}
let mapScrolled = false;

// ---- タイトル ----
function titleHtml() {
  const best = loadBest();
  return `<div class="title-screen">
    <div class="moon"></div>
    <div class="title-logo"><span class="sub">ローグライク・カードバトル</span><h1>鬼祓いの札</h1><span class="en">ONIBARAI</span></div>
    <p class="lead">札を集め、妖怪の山を登れ。<br>山頂に棲む九尾の狐を祓うまで。</p>
    <div class="menu">
      ${lastSeenRun ? `<button class="btn primary" ${on(() => { run = lastSeenRun; mapScrolled = false; scr = { k: 'map' }; render(); })}>つづきから<small>${lastSeenRun.act}幕 ${lastSeenRun.stats.floors}階 ❤️${lastSeenRun.hp}</small></button>` : ''}
      <button class="btn ${lastSeenRun ? '' : 'primary'}" ${on(() => startNew())}>はじめから</button>
      <button class="btn" ${on(() => { scr = { k: 'help' }; render(); })}>遊び方</button>
    </div>
    ${best.runs ? `<p class="best">挑戦 ${best.runs} 回 ・ 踏破 ${best.wins} 回 ・ 最高 ${best.floors} 階</p>` : ''}
  </div>`;
}

let confirmNew = false;
function startNew() {
  // セーブがあるときは 2 回押してもらう(confirm はブラウザによって使えないため)
  if (lastSeenRun && !confirmNew) {
    confirmNew = true;
    toast('いまの冒険は消えます。<br>もう一度押すと、はじめからになります');
    setTimeout(() => (confirmNew = false), 4000);
    return;
  }
  confirmNew = false;
  run = newRun();
  lastSeenRun = null;
  mapScrolled = false;
  scr = { k: 'map' };
  saveRun(run);
  sfx.click();
  render();
}

function helpHtml() {
  return `<div class="page help">
    <h2>遊び方</h2>
    <ul>
      <li><b>地図</b>:下から上へ進みます。光っているマスから次の行き先を選びます。幕の最後にいる「ぬし」を倒すと次の幕へ。2 幕目のぬしを倒せば踏破です。</li>
      <li><b>戦闘</b>:毎ターン エネルギー ⚡3 と手札 5 枚。カードを<b>タップで選び、もう一度タップ</b>(敵が複数なら狙う敵をタップ)で使います。</li>
      <li><b>敵の頭上</b>には次の行動が出ています。🗡は攻撃(数字はダメージ)、🛡は防御、⬆は強化、🌀は弱体化です。</li>
      <li><b>ブロック</b>🛡はそのターンだけダメージを防ぎます。次の自分のターンのはじめに消えます。</li>
      <li><b>灯(ともしび)</b>🏮:たまると「炎上斬り」「業火」などが強くなる、このゲームの切り札です。戦闘が終わると消えます。</li>
      <li><b>廃棄</b>:その戦闘のあいだ、もう使えなくなります。<b>パワー</b>は使うと戦闘の終わりまで効き続けます。</li>
      <li><b>休み処</b>♨️で休むか、カードを強化できます。<b>行商人</b>🏪ではカードやお守りを買ったり、カードを取りのぞいたりできます。</li>
      <li>敵やアイコンをタップすると説明が出ます。冒険は自動で保存されます。</li>
    </ul>
    <button class="btn primary" ${on(() => { scr = { k: 'title' }; render(); })}>もどる</button>
  </div>`;
}

// ---- 地図 ----
function mapHtml() {
  const r = run!;
  const avail = new Set(reachable(r).map((n) => `${n.row}-${n.col}`));
  const visited = new Set(r.visited.map((v) => `${v.row}-${v.col}`));
  const rowH = 74;
  const H = (MAP_ROWS + 1) * rowH + 60;
  const W = 340;
  const colW = W / MAP_COLS;
  const pos = (n: MapNode) => ({ x: colW * (n.col + 0.5) + n.dx, y: H - 40 - n.row * rowH - rowH / 2 + n.dy });
  const bossY = 70;
  let lines = '';
  let nodes = '';
  for (const row of r.map.rows) for (const n of row) {
    if (!n) continue;
    const p = pos(n);
    for (const c of n.next) {
      const m = r.map.rows[n.row + 1][c]!;
      const q = pos(m);
      const walked = visited.has(`${n.row}-${n.col}`) && visited.has(`${m.row}-${m.col}`);
      lines += `<line x1="${p.x}" y1="${p.y}" x2="${q.x}" y2="${q.y}" class="${walked ? 'walked' : ''}"/>`;
    }
    if (n.row === MAP_ROWS - 1) lines += `<line x1="${p.x}" y1="${p.y}" x2="${W / 2}" y2="${bossY}" class="${visited.has(`${n.row}-${n.col}`) ? 'walked' : ''}"/>`;
    const key = `${n.row}-${n.col}`;
    const cls = [avail.has(key) ? 'avail' : '', visited.has(key) ? 'visited' : '', r.pos && r.pos.row === n.row && r.pos.col === n.col ? 'here' : '', `n-${n.type}`].join(' ');
    nodes += `<button class="mnode ${cls}" style="left:${p.x}px;top:${p.y}px" ${avail.has(key) ? on(() => enterNode(n)) : on(() => toast(`${NODE_INFO[n.type].icon} ${NODE_INFO[n.type].name}`))}>${NODE_INFO[n.type].icon}</button>`;
  }
  const bossAvail = r.pos?.row === MAP_ROWS - 1;
  const bossName = r.act === 1 ? '大天狗' : '九尾の狐';
  nodes += `<button class="mnode boss ${bossAvail ? 'avail' : ''}" style="left:${W / 2}px;top:${bossY}px" ${bossAvail ? on(() => enterBoss()) : on(() => toast(`ぬし:${bossName}`))}>${r.act === 1 ? '👺' : '🦊'}</button>`;
  return `<div class="mapscroll"><div class="map" style="width:${W}px;height:${H}px">
    <div class="maplabel" style="top:${bossY + 34}px">ぬし・${bossName}</div>
    <svg width="${W}" height="${H}">${lines}</svg>${nodes}
  </div></div>
  <div class="maphint">${r.pos ? '次の行き先を選ぼう' : `${r.act === 1 ? '第一幕・山のふもと' : '第二幕・鬼の棲む山奥'} — 最初のマスを選ぼう`}</div>`;
}

function enterNode(n: MapNode) {
  const r = run!;
  r.pos = { row: n.row, col: n.col };
  r.visited.push({ row: n.row, col: n.col });
  r.stats.floors++;
  sfx.click();
  switch (n.type) {
    case 'battle': {
      const pool = r.battles < 3 ? ENCOUNTERS[r.act].easy : ENCOUNTERS[r.act].normal;
      startCombat([...pick(pool)], 'battle');
      break;
    }
    case 'elite': startCombat([...pick(ENCOUNTERS[r.act].elite)], 'elite'); break;
    case 'rest': scr = { k: 'rest', done: null }; break;
    case 'shop': scr = makeShop(); break;
    case 'event': scr = { k: 'event', ev: pick(EVENTS), result: null }; break;
    case 'treasure': scr = { k: 'treasure', relic: randomRelic(r), opened: false }; break;
    default: break;
  }
  render();
}

function enterBoss() {
  const r = run!;
  r.stats.floors++;
  r.pos = null;
  startCombat([...ENCOUNTERS[r.act].boss[0]], 'boss');
  render();
}

// ---- 戦闘 ----
function startCombat(ids: string[], node: NodeType) {
  const r = run!;
  r.battles++;
  sel = null;
  busy = false;
  const c = new Combat(r, ids, node === 'boss' ? 'boss' : node === 'elite' ? 'elite' : 'normal');
  scr = { k: 'combat', c, node };
  sfx.start();
}

function intentHtml(c: Combat, e: EnemyInst) {
  const it = e.intent;
  if (!it) return '';
  const icons: Record<string, string> = { atk: '🗡️', def: '🛡️', buff: '⬆️', debuff: '🌀', special: '‼️' };
  let txt = '';
  if (it.dmg !== undefined) {
    const d = c.enemyAtk(e, it.dmg);
    txt = `${d}${it.times && it.times > 1 ? `×${it.times}` : ''}`;
  }
  return `<div class="intent ${it.tags.includes('atk') ? 'atk' : ''}">${it.tags.map((t) => icons[t]).join('')}${txt ? `<b>${txt}</b>` : ''}</div>`;
}

function combatHtml(c: Combat) {
  const selCard = sel !== null ? c.hand.find((h) => h.uid === sel) : null;
  const needTarget = selCard && CARDS[selCard.id].target === 'enemy';
  const enemies = c.enemies.map((e) => {
    const cls = ['enemy', e.dead ? 'dead' : '', acting === e.uid ? 'acting' : '', needTarget && !e.dead ? 'targetable' : '', c.enemies.length >= 3 ? 'small' : ''].join(' ');
    return `<div class="${cls}" data-fx="${e.uid}" ${e.dead ? '' : on(() => onEnemy(c, e))}>
      ${e.dead ? '' : intentHtml(c, e)}
      <div class="eart">${e.art}</div>
      <div class="ename">${esc(e.name)}</div>
      ${hpBar(e)}
      ${statusRow(e)}
    </div>`;
  }).join('');
  const n = c.hand.length;
  const spread = Math.min(10, 50 / Math.max(1, n));
  // 画面の幅に収まるように重ねる量を決める
  const cardW = window.innerWidth <= 380 ? 90 : 100;
  const avail = Math.min(window.innerWidth, 520) - 44;
  const ov = n > 1 ? Math.max(12, (n * cardW - avail) / (n - 1)) : 0;
  const hand = c.hand.map((h, i) => {
    const off = i - (n - 1) / 2;
    const playable = c.canPlay(h);
    const isSel = sel === h.uid;
    const style = `--rot:${off * spread * 0.3}deg;--lift:${Math.abs(off) * Math.abs(off) * 1.2}px;z-index:${isSel ? 50 : i + 1}`;
    return cardHtml(h, { c, cls: `hcard ${playable ? 'playable' : 'unplayable'} ${isSel ? 'sel' : ''}`, attrs: `style="${style}" ${on(() => onCard(c, h))}` });
  }).join('');
  const p = c.p;
  return `<div class="battle ${scr.k === 'combat' && scr.node === 'boss' ? 'bossfight' : ''}">
    <div class="enemies">${enemies}</div>
    <div class="player" data-fx="p" ${on(() => { info = `<h3>🥷 あなた</h3>HP ${p.hp}/${p.maxHp}${p.block ? ` ・ ブロック ${p.block}` : ''}<br>${statusText(p) || '<span class="muted">状態変化なし</span>'}`; render(); })}>
      <div class="pav">🥷</div>
      <div class="pinfo">${hpBar(p)}${statusRow(p)}</div>
      <div class="flame ${c.flame ? 'lit' : ''}" title="灯">🏮<b>${c.flame}</b></div>
    </div>
    <div class="hint">${c.result ? '' : busy ? '敵のターン…' : selCard ? (needTarget && c.alive.length > 1 ? '狙う敵をタップ' : 'もう一度タップで使う') : ''}</div>
    <div class="hand" style="--ov:${ov}px">${hand}</div>
    <div class="controls">
      <div class="energy ${p.energy ? '' : 'empty'}">⚡<b>${p.energy}</b><small>/${p.maxEnergy}</small></div>
      <button class="pile" ${on(() => showPile('山札(順番はわかりません)', c.draw))}>山札 ${c.draw.length}</button>
      <button class="pile" ${on(() => showPile('捨て札', c.discard))}>捨て札 ${c.discard.length}</button>
      ${c.exhausted.length ? `<button class="pile" ${on(() => showPile('廃棄', c.exhausted))}>廃棄 ${c.exhausted.length}</button>` : ''}
      <button class="btn endturn" ${busy || c.result ? 'disabled' : ''} ${on(() => endTurn(c))}>ターン終了</button>
    </div>
  </div>`;
}

function showPile(title: string, cs: CardInst[]) {
  picker = { title: `${title}(${cs.length} 枚)`, cards: sortDeck(cs), mode: 'view', sel: null, cb: () => {} };
  render();
}

function onCard(c: Combat, h: CardInst) {
  if (busy || c.result) return;
  const d = CARDS[h.id];
  if (sel !== h.uid) {
    sel = h.uid;
    sfx.click();
    render();
    return;
  }
  if (!c.canPlay(h)) {
    toast(d.unplayable ? 'このカードは使えない' : 'エネルギーが足りない');
    return;
  }
  if (d.target === 'enemy' && c.alive.length > 1) {
    toast('狙う敵をタップしてね');
    return;
  }
  playCard(c, h, d.target === 'enemy' ? c.alive[0] : null);
}

function onEnemy(c: Combat, e: EnemyInst) {
  const h = sel !== null ? c.hand.find((x) => x.uid === sel) : null;
  if (h && CARDS[h.id].target === 'enemy' && !busy) {
    if (!c.canPlay(h)) { toast('エネルギーが足りない'); return; }
    playCard(c, h, e);
    return;
  }
  const it = e.intent;
  info = `<h3>${e.art} ${esc(e.name)}</h3>HP ${e.hp}/${e.maxHp}${e.block ? ` ・ ブロック ${e.block}` : ''}
    ${it ? `<p>次の行動:<b>${esc(it.label)}</b>${it.dmg !== undefined ? `(${c.enemyAtk(e, it.dmg)} ダメージ${it.times && it.times > 1 ? ` × ${it.times}` : ''})` : ''}</p>` : ''}
    ${statusText(e)}`;
  render();
}

function playCard(c: Combat, h: CardInst, t: EnemyInst | null) {
  const d = CARDS[h.id];
  const hpBefore = c.enemies.map((e) => e.hp);
  if (!c.play(h.uid, t)) return;
  sel = null;
  if (d.type === 'attack') sfx.hit(); else if (d.type === 'power') sfx.power(); else sfx.skill();
  c.enemies.forEach((e, i) => { if (e.hp < hpBefore[i]) shakeLater(e.uid); });
  render();
  afterAction(c);
}

const shakeQueue: (number | 'p')[] = [];
function shakeLater(t: number | 'p') { shakeQueue.push(t); }

async function endTurn(c: Combat) {
  if (busy || c.result) return;
  busy = true;
  sel = null;
  c.endPlayerTurn();
  render();
  await sleep(300);
  for (const e of c.enemies) {
    if (e.dead || c.result) continue;
    acting = e.uid;
    render();
    await sleep(320);
    const hp = c.p.hp;
    const blk = c.p.block;
    c.enemyAct(e);
    acting = null;
    if (c.p.hp < hp) { sfx.hurt(); shakeLater('p'); } else if (c.p.block < blk) sfx.block();
    render();
    await sleep(380);
  }
  if (!c.result) c.startPlayerTurn();
  busy = false;
  render();
  afterAction(c);
}

async function afterAction(c: Combat) {
  if (!c.result) return;
  const r = run!;
  busy = true;
  await sleep(700);
  if (c.result === 'lose') {
    r.hp = 0;
    sfx.lose();
    scr = { k: 'end', won: false, best: recordEnd(r, false) };
    lastSeenRun = null;
    busy = false;
    render();
    return;
  }
  r.hp = c.p.hp;
  sfx.win();
  const kind = c.kind;
  if (kind === 'elite') r.stats.elites++;
  let gold = kind === 'boss' ? randInt(90, 110) : kind === 'elite' ? randInt(28, 38) : randInt(12, 20);
  if (r.relics.includes('maneki')) gold = Math.floor(gold * 1.5);
  const relic = kind === 'elite' ? randomRelic(r) : null;
  busy = false;
  scr = { k: 'reward', gold, cards: cardChoices(r, kind), relic, boss: kind === 'boss' };
  render();
}

function flushFx(c: Combat) {
  // ダメージなどの数字を浮かべる
  const groups = new Map<string, number>();
  for (const f of c.fx) {
    const key = String(f.target);
    const el = root.querySelector<HTMLElement>(`[data-fx="${key}"]`);
    if (!el) continue;
    const rect = el.getBoundingClientRect();
    const k = groups.get(key) ?? 0;
    groups.set(key, k + 1);
    const d = document.createElement('div');
    d.className = `float f-${f.kind}`;
    d.textContent = f.text;
    d.style.left = `${rect.left + rect.width / 2 + (k % 2 ? 18 : -18) * Math.min(k, 1)}px`;
    d.style.top = `${rect.top + rect.height * 0.35 - k * 22}px`;
    d.style.animationDelay = `${k * 90}ms`;
    fxLayer.appendChild(d);
    setTimeout(() => d.remove(), 1500 + k * 90);
  }
  c.fx = [];
  while (shakeQueue.length) {
    const t = shakeQueue.shift()!;
    const el = root.querySelector<HTMLElement>(`[data-fx="${t}"]`);
    if (el) { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); }
    if (t === 'p') { document.body.classList.remove('hurt'); void document.body.offsetWidth; document.body.classList.add('hurt'); }
  }
}

// ---- 報酬 ----
function rewardHtml(s: Extract<Screen, { k: 'reward' }>) {
  const r = run!;
  const items: string[] = [];
  if (s.gold) items.push(`<button class="ritem" ${on(() => { r.gold += s.gold; s.gold = 0; sfx.coin(); render(); })}>💰 金 ${s.gold}</button>`);
  if (s.relic) {
    const rl = RELICS[s.relic];
    items.push(`<button class="ritem" ${on(() => { addRelic(r, s.relic!); toast(`${rl.icon} ${rl.name} を手に入れた`); s.relic = null; sfx.coin(); render(); })}>${rl.icon} ${rl.name}<small>${rl.desc}</small></button>`);
  }
  const cards = s.cards
    ? `<h3>カードを 1 枚えらぶ</h3><div class="choices">${s.cards.map((ci) => cardHtml(ci, { attrs: on(() => { addCard(r, ci.id, ci.up); s.cards = null; sfx.card(); render(); }) })).join('')}</div>
       <button class="btn small ghost" ${on(() => { s.cards = null; render(); })}>カードをもらわない</button>`
    : '';
  return `<div class="page reward">
    <h2>${s.boss ? 'ぬしを祓った!' : '勝利!'}</h2>
    <div class="ritems">${items.join('')}</div>
    ${cards}
    <button class="btn primary" ${on(() => leaveReward(s))}>${s.cards || s.gold || s.relic ? '残りを置いて進む' : '先へ進む'}</button>
  </div>`;
}

function leaveReward(s: Extract<Screen, { k: 'reward' }>) {
  const r = run!;
  if (s.boss) {
    if (r.act === 1) {
      const choices = shuffle(RELIC_LIST.filter((x) => x.pool === 'boss' && !r.relics.includes(x.id)).map((x) => x.id)).slice(0, 3);
      scr = { k: 'bossRelic', choices };
    } else {
      scr = { k: 'end', won: true, best: recordEnd(r, true) };
      lastSeenRun = null;
      sfx.win();
    }
  } else toMap();
  render();
}

function toMap() {
  scr = { k: 'map' };
  mapScrolled = false;
  saveRun(run!);
}

function bossRelicHtml(s: Extract<Screen, { k: 'bossRelic' }>) {
  const r = run!;
  return `<div class="page reward">
    <h2>ぬしの宝</h2>
    <p>大天狗の住処に、強い力を秘めた品が残っている。1 つだけ持っていける。</p>
    <div class="ritems">${s.choices.map((id) => `<button class="ritem big" ${on(() => {
      addRelic(r, id);
      r.act = 2;
      r.map = genMap();
      r.pos = null;
      r.visited = [];
      r.battles = 0;
      r.hp = r.maxHp;
      toast('HP が全回復した。いよいよ山奥へ……');
      toMap();
      render();
    })}>${RELICS[id].icon} ${RELICS[id].name}<small>${RELICS[id].desc}</small></button>`).join('')}</div>
  </div>`;
}

// ---- 休み処 ----
function restHtml(s: Extract<Screen, { k: 'rest' }>) {
  const r = run!;
  const heal = Math.floor(r.maxHp * 0.3) + (r.relics.includes('kusuri') ? 15 : 0);
  return `<div class="page rest">
    <div class="bigart">♨️</div>
    <h2>休み処</h2>
    ${s.done ? `<p>${nl(s.done)}</p><button class="btn primary" ${on(() => { toMap(); render(); })}>先へ進む</button>` : `
    <p>湯けむりの向こうに小さな宿がある。</p>
    <div class="ritems">
      <button class="ritem big" ${on(() => { const h = Math.min(heal, r.maxHp - r.hp); r.hp += h; s.done = `ゆっくり湯につかった。HP を ${h} 回復した。`; sfx.heal(); render(); })}>😴 休む<small>HP を ${heal} 回復</small></button>
      <button class="ritem big" ${r.deck.some((c) => !c.up) ? '' : 'disabled'} ${on(() => pickCard('強化するカードを選ぶ', (c) => !c.up, 'upgrade', (c) => { if (c) { c.up = true; s.done = `「${CARDS[c.id].name}」を鍛えなおした。`; sfx.power(); } }))}>🔨 鍛える<small>カードを 1 枚強化</small></button>
    </div>`}
  </div>`;
}

// ---- 行商人 ----
function makeShop(): Screen {
  const r = run!;
  const cards = cardChoices(r, 'normal', 5).map((c) => ({ c, price: cardPrice(c.id), sold: false }));
  const rel: { id: string; price: number; sold: boolean }[] = [];
  for (let i = 0; i < 2; i++) {
    const id = randomRelic({ ...r, relics: [...r.relics, ...rel.map((x) => x.id)] }, ['common', 'shop']);
    if (id) rel.push({ id, price: randInt(140, 180), sold: false });
  }
  return { k: 'shop', cards, relics: rel, removed: false };
}

function shopHtml(s: Extract<Screen, { k: 'shop' }>) {
  const r = run!;
  const buyable = (p: number) => r.gold >= p;
  return `<div class="page shop">
    <div class="shophead"><span class="bigart">🏪</span><p>「へい、らっしゃい。山越えの品、なんでもござれ」</p></div>
    <h3>札</h3>
    <div class="choices wrap">${s.cards.map((it) => it.sold ? `<div class="card sold">売り切れ</div>` : cardHtml(it.c, {
      price: it.price, cls: buyable(it.price) ? '' : 'cant',
      attrs: on(() => { if (!buyable(it.price)) return toast('お金が足りない'); r.gold -= it.price; addCard(r, it.c.id, it.c.up); it.sold = true; sfx.coin(); render(); }),
    })).join('')}</div>
    <h3>お守り・その他</h3>
    <div class="ritems">
      ${s.relics.map((it) => it.sold ? '' : `<button class="ritem ${buyable(it.price) ? '' : 'cant'}" ${on(() => { if (!buyable(it.price)) return toast('お金が足りない'); r.gold -= it.price; addRelic(r, it.id); it.sold = true; sfx.coin(); render(); })}>${RELICS[it.id].icon} ${RELICS[it.id].name} <b>💰${it.price}</b><small>${RELICS[it.id].desc}</small></button>`).join('')}
      ${s.removed ? '' : `<button class="ritem ${buyable(r.removeCost) ? '' : 'cant'}" ${on(() => {
        if (!buyable(r.removeCost)) return toast('お金が足りない');
        pickCard('取りのぞくカードを選ぶ', () => true, 'remove', (c) => {
          if (!c) return;
          r.gold -= r.removeCost;
          r.removeCost += 25;
          r.deck = r.deck.filter((x) => x.uid !== c.uid);
          s.removed = true;
          sfx.coin();
        });
      })}>🗑️ 札を処分する <b>💰${r.removeCost}</b><small>デッキからカードを 1 枚取りのぞく</small></button>`}
    </div>
    <button class="btn primary" ${on(() => { toMap(); render(); })}>店を出る</button>
  </div>`;
}

// ---- できごと ----
function eventHtml(s: Extract<Screen, { k: 'event' }>) {
  const r = run!;
  const api = {
    run: r,
    pickCard,
    done: (text: string) => { s.result = text; r.hp = Math.max(1, r.hp); render(); },
  };
  return `<div class="page event">
    <div class="bigart">${s.ev.art}</div>
    <h2>${esc(s.ev.title)}</h2>
    <p class="story">${nl(s.result ?? s.ev.text)}</p>
    ${s.result ? `<button class="btn primary" ${on(() => { toMap(); render(); })}>先へ進む</button>`
      : `<div class="ritems">${s.ev.options.map((o) => {
        const ok = !o.can || o.can(r);
        return `<button class="ritem big" ${ok ? '' : 'disabled'} ${on(() => { if (ok) { sfx.click(); o.go(api); } })}>${esc(o.label)}<small>${esc(o.sub)}</small></button>`;
      }).join('')}</div>`}
  </div>`;
}

// ---- 宝箱 ----
function treasureHtml(s: Extract<Screen, { k: 'treasure' }>) {
  const r = run!;
  if (!s.opened) {
    return `<div class="page treasure"><button class="chest" ${on(() => {
      s.opened = true;
      if (s.relic) addRelic(r, s.relic); else r.gold += 60;
      sfx.coin();
      render();
    })}>🎁</button><p>宝箱がある。タップして開けよう。</p></div>`;
  }
  const rl = s.relic ? RELICS[s.relic] : null;
  return `<div class="page treasure">
    <div class="bigart">${rl ? rl.icon : '💰'}</div>
    <h2>${rl ? rl.name : '金 60'}</h2>
    ${rl ? `<p>${esc(rl.desc)}</p>` : ''}
    <button class="btn primary" ${on(() => { toMap(); render(); })}>先へ進む</button>
  </div>`;
}

// ---- おわり ----
function endHtml(s: Extract<Screen, { k: 'end' }>) {
  const r = run!;
  return `<div class="page endpage ${s.won ? 'won' : 'lost'}">
    <div class="bigart">${s.won ? '🌅' : '🕯️'}</div>
    <h2>${s.won ? '踏破! 山に朝が来た' : '力尽きた……'}</h2>
    <p>${s.won ? '九尾の狐は祓われ、山に静けさが戻った。' : `${r.act}幕 ${r.stats.floors}階で倒れた。`}</p>
    <div class="stats">
      <div>登った階<b>${r.stats.floors}</b></div>
      <div>祓った妖怪<b>${r.stats.kills}</b></div>
      <div>倒した強敵<b>${r.stats.elites}</b></div>
      <div>デッキ<b>${r.deck.length} 枚</b></div>
    </div>
    <p class="best">挑戦 ${s.best.runs} 回 ・ 踏破 ${s.best.wins} 回 ・ 最高 ${s.best.floors} 階</p>
    <button class="btn primary" ${on(() => { run = null; lastSeenRun = null; startNew(); })}>もう一度</button>
    <button class="btn" ${on(() => { run = null; scr = { k: 'title' }; render(); })}>タイトルへ</button>
  </div>`;
}

// ================= はじまり =================
window.addEventListener('keydown', (e) => {
  if (scr.k !== 'combat') return;
  const c = scr.c;
  if (e.key === 'e' || e.key === 'Enter') endTurn(c);
  const n = Number(e.key);
  if (n >= 1 && n <= 9 && c.hand[n - 1]) onCard(c, c.hand[n - 1]);
  if (e.key === 'Escape') { sel = null; render(); }
});
window.addEventListener('resize', () => render());
if (location.search.includes('debug')) Object.assign(window, { __dbg: () => ({ scr, run }) });
render();
