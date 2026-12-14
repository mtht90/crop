import './style.css';
import { CARDS, type Fmt } from './cards';
import { Combat, STATUS_INFO, type EnemyInst, type Fighter, type StatusKey } from './combat';
import { ENCOUNTERS } from './enemies';
import { EVENTS, type EventDef } from './events';
import { RELICS, RELIC_LIST } from './relics';
import {
  addCard, addRelic, cardChoices, cardPrice, genMap, loadBest, loadRun, MAP_COLS, MAP_ROWS, newRun,
  NODE_INFO, randomRelic, reachable, recordEnd, saveRun, type Best, type CardInst, type MapNode, type NodeType, type Run,
} from './run';
import { pick, randInt, shuffle } from './rng';
import { sfx, type BgmName } from './sfx';
import { vfx, type HitStyle } from './vfx';
import { ic } from './icons';
import { ART } from './artinfo';
import { artUrl, cardBack, cardHtml, esc, tiltable } from './cardview';

// ================= 画面の状態 =================
type Screen =
  | { k: 'title' }
  | { k: 'help' }
  | { k: 'credits' }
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
let inspect: { ci: CardInst; fromHand: boolean } | null = null;
let sel: number | null = null; // 狙う敵を待っているカード
let busy = false;
let flying = false;
let acting: number | null = null; // 行動中の敵
let lastSeenRun = loadRun();

const root = document.getElementById('app')!;
const fxLayer = document.getElementById('fx')!;
const toastEl = document.getElementById('toast')!;
const bgEl = document.getElementById('bgart')!;

// ================= 小物 =================
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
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
  // 戦闘で空いたところを押すと狙いを外す
  if (scr.k === 'combat' && sel !== null) { sel = null; render(); }
});

let toastTimer = 0;
function toast(msg: string) {
  toastEl.innerHTML = msg;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 2600);
}

function banner(text: string) {
  const b = document.createElement('div');
  b.className = 'banner';
  b.textContent = text;
  fxLayer.appendChild(b);
  setTimeout(() => b.remove(), 1150);
}

// ================= アイコンの対応 =================
const STATUS_ICON: Record<StatusKey, string> = {
  str: 'biceps', dex: 'feather', weak: 'fragmented-sword', vuln: 'cracked-shield', poison: 'poison-bottle', thorns: 'thorny-vine',
  metal: 'stone-block', flameGen: 'lantern-flame', ritual: 'oni', energyGen: 'rolling-energy', foxfire: 'fox-tail',
  nextEnergy: 'barrier', keepBlock: 'shield-reflect', drawGen: 'crystal-ball',
};
const NODE_ICON: Record<NodeType, string> = {
  battle: 'crossed-swords', elite: 'oni', rest: 'campfire', shop: 'shop', event: 'scroll-quill', treasure: 'chest', boss: 'fox-head',
};
const RELIC_ICON: Record<string, string> = {
  juzu: 'prayer-beads', tsuba: 'metal-disc', tsuno: 'bull-horns', hiuchiishi: 'flint-spark', kazaguruma: 'whirlwind', magatama: 'fire-gem',
  hebinome: 'snake', kunai: 'flying-dagger', suzu: 'ringing-bell', kusuri: 'round-potion', maneki: 'cat', omamori: 'charm',
  kagami: 'shinto-shrine-mirror', senbazuru: 'paper-crane', uchiwa: 'handheld-fan', houju: 'crystal-ball', oukaku: 'mighty-horn', tourou: 'paper-lantern',
};
const INTENT_ICON: Record<string, string> = { atk: 'broadsword', def: 'checked-shield', buff: 'upgrade', debuff: 'spiral-arrow', special: 'cursed-star' };
const relicIcon = (id: string) => ic(RELIC_ICON[id] ?? 'charm');

// カードごとのエフェクト
const FIRE = ['kitsunebi', 'hiuchi', 'enjou', 'gouka', 'hibashira', 'bakuen', 'kaenheki', 'kago', 'mugen', 'yomeiri'];
const POISON = ['dokubari', 'dokugiri', 'dokuka'];
const WIND = ['nagi', 'shippu', 'kamikaze'];
const HEAVY = ['tettsui', 'tateuchi', 'hyakki', 'kyukon'];
function cardStyle(id: string): HitStyle {
  if (id === 'tenchu') return 'thunder';
  if (FIRE.includes(id)) return 'fire';
  if (POISON.includes(id)) return 'poison';
  if (WIND.includes(id)) return 'wind';
  if (HEAVY.includes(id)) return 'heavy';
  return 'slash';
}
let hitStyle: HitStyle = null;

// イベントの挿絵
const EVENT_ART: Record<string, [kind: 'card' | 'enemy', id: string]> = {
  hokora: ['card', 'kekkai'], kitsune: ['card', 'kago'], izumi: ['card', 'minomi'], bakuchi: ['enemy', 'tanuki'], kaji: ['card', 'guard'], shugyo: ['card', 'shippu'],
};

// ================= 背景・音 =================
let curBg = '';
function scene(bg: string, music: BgmName | null, ambient: 'embers' | 'snow' | null = null, shade?: string) {
  if (bg !== curBg) {
    curBg = bg;
    bgEl.style.backgroundImage = `url(${artUrl('bg', bg)})`;
  }
  bgEl.style.setProperty('--shade', shade ?? 'linear-gradient(180deg, rgba(10,8,22,.62), rgba(10,8,22,.88))');
  sfx.bgm(music);
  vfx.setAmbient(ambient);
}

function sceneFor() {
  switch (scr.k) {
    case 'title': return scene('title', 'map', null, 'linear-gradient(180deg, rgba(10,8,22,.15), rgba(10,8,22,.35) 45%, rgba(10,8,22,.92))');
    case 'help': case 'credits': return scene('title', 'map', null, 'rgba(10,8,22,.9)');
    case 'map': return scene('map', 'map', null, 'linear-gradient(180deg, rgba(10,8,22,.55), rgba(10,8,22,.78))');
    case 'combat': {
      const n = scr.node;
      const bg = n === 'boss' ? 'boss' : run?.act === 2 ? 'battle2' : 'battle1';
      return scene(bg, n === 'boss' ? 'boss' : n === 'elite' ? 'elite' : 'battle', 'embers', 'linear-gradient(180deg, rgba(10,8,22,.45), rgba(10,8,22,.7) 50%, rgba(10,8,22,.95))');
    }
    case 'rest': return scene('rest', 'map', 'snow');
    case 'shop': return scene('shop', 'map');
    case 'event': return scene('event', 'map');
    case 'treasure': return scene('event', 'map', 'embers');
    case 'end': return scene(scr.won ? 'won' : 'lost', null, scr.won ? 'embers' : 'snow');
    default: return scene(curBg || 'map', 'map');
  }
}

// ================= 部品 =================
function combatFmt(c: Combat): Fmt {
  const mark = (v: number, n: number) => (v > n ? `<b class="nup">${v}</b>` : v < n ? `<b class="ndown">${v}</b>` : String(v));
  return { d: (n) => mark(c.playerAtk(n, null), n), b: (n) => mark(c.blockAmt(n), n) };
}

function statusRow(f: Fighter) {
  return `<div class="sts">${(Object.entries(f.st) as [StatusKey, number][])
    .filter(([, n]) => n)
    .map(([k, n]) => `<span class="st${STATUS_INFO[k].debuff ? ' debuff' : ''}">${ic(STATUS_ICON[k])}<i>${k === 'keepBlock' ? '' : n}</i></span>`)
    .join('')}</div>`;
}

function statusText(f: Fighter) {
  const s = (Object.entries(f.st) as [StatusKey, number][]).filter(([, n]) => n);
  if (!s.length) return '';
  return s.map(([k, n]) => `<div class="stl">${ic(STATUS_ICON[k])}<div><b>${STATUS_INFO[k].name}</b> ${STATUS_INFO[k].desc(n)}</div></div>`).join('');
}

/** HP の減り方を見せるため、前回の値を覚えておく */
const lastPct = new Map<string, number>();
function hpBar(f: Fighter, key: string) {
  const pct = Math.max(0, (f.hp / f.maxHp) * 100);
  const prev = lastPct.get(key) ?? pct;
  return `<div class="hpbar${f.block ? ' blocked' : ''}" data-hp="${key}" data-pct="${pct}">
    <div class="lag" style="width:${Math.max(prev, pct)}%"></div><div class="fill" style="width:${prev}%"></div>
    <span>${f.hp} / ${f.maxHp}</span>${f.block ? `<div class="blk">${f.block}</div>` : ''}</div>`;
}
function animateBars() {
  const bars = root.querySelectorAll<HTMLElement>('.hpbar[data-hp]');
  if (!bars.length) return;
  void root.offsetWidth;
  requestAnimationFrame(() => bars.forEach((b) => {
    const pct = Number(b.dataset.pct);
    lastPct.set(b.dataset.hp!, pct);
    (b.querySelector('.fill') as HTMLElement).style.width = `${pct}%`;
    (b.querySelector('.lag') as HTMLElement).style.width = `${pct}%`;
  }));
}

function topBar() {
  if (!run) return '';
  const r = run;
  return `<header class="top">
    <div class="tstat hp">${ic('health-normal')}${r.hp}/${r.maxHp}</div>
    <div class="tstat gold">${ic('two-coins')}${r.gold}</div>
    <div class="tstat floor">${ic('mountain-road')}${r.act}幕 ${r.stats.floors}階</div>
    <button class="tbtn tsp" ${on(() => openDeck())}>${ic('card-pick')}${r.deck.length}</button>
    <button class="tbtn" aria-label="音" ${on(() => { sfx.toggle(); render(); })}>${ic(sfx.muted ? 'speaker-off' : 'speaker')}</button>
  </header>
  <div class="relics">${r.relics.map((id) => `<button class="relic" ${on(() => toast(`<b>${RELICS[id].name}</b><br>${RELICS[id].desc}`))}>${relicIcon(id)}</button>`).join('')}</div>`;
}

function openDeck() {
  if (!run) return;
  sfx.page();
  picker = { title: `デッキ(${run.deck.length} 枚)`, cards: sortDeck(run.deck), mode: 'view', sel: null, cb: () => {} };
  render();
}

function sortDeck(cs: CardInst[]) {
  const order = { attack: 0, skill: 1, power: 2 };
  return cs.slice().sort((a, b) => order[CARDS[a.id].type] - order[CARDS[b.id].type] || CARDS[a.id].cost - CARDS[b.id].cost || a.id.localeCompare(b.id) || Number(b.up) - Number(a.up));
}

function pickCard(title: string, filter: (c: CardInst) => boolean, mode: 'upgrade' | 'remove', cb: (c: CardInst | null) => void) {
  if (!run) return;
  sfx.page();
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
      <div class="grid">${p.cards.map((c) => cardHtml(c, {
        cls: p.sel === c.uid ? 'picked' : '',
        attrs: p.mode === 'view' ? on(() => openInspect(c, false)) : on(() => { p.sel = c.uid; sfx.click(); render(); }),
      })).join('') || '<p class="muted">カードがありません</p>'}</div>
      ${footer ? `<div class="mfoot">${footer}</div>` : ''}
    </div>
  </div>`;
}

// ---- カードを大きく見る ----
function openInspect(ci: CardInst, fromHand: boolean) {
  inspect = { ci, fromHand };
  sfx.page();
  render();
}

function inspectHtml() {
  if (!inspect) return '';
  const { ci, fromHand } = inspect;
  const d = CARDS[ci.id];
  const c = scr.k === 'combat' ? scr.c : null;
  const art = ART.card[d.id];
  const close = () => { inspect = null; render(); };
  let acts = `<button class="btn" ${on(close)}>閉じる</button>`;
  if (fromHand && c) {
    const ok = c.canPlay(ci) && !busy;
    acts = `<button class="btn" ${on(close)}>もどす</button><button class="btn primary" ${ok ? '' : 'disabled'} ${on(() => {
      inspect = null;
      if (d.target === 'enemy' && c.alive.length > 1) { sel = ci.uid; render(); return; }
      const el = root.querySelector<HTMLElement>(`.hcard[data-h="${ci.uid}"]`);
      render();
      const el2 = root.querySelector<HTMLElement>(`.hcard[data-h="${ci.uid}"]`) ?? el;
      if (el2) void flyAndPlay(c, ci, el2, d.target === 'enemy' ? c.alive[0] : null);
    })}>使う</button>`;
  }
  return `<div class="inspect" ${on(close)}>
    ${cardHtml(ci, { big: true, f: c ? combatFmt(c) : undefined, attrs: on(() => {}) })}
    <div class="acts" ${on(() => {})}>${acts}</div>
    <div class="ihint">${fromHand ? '手札のカードは、上へスワイプしても使えます' : 'カードをなぞると傾きます'}</div>
    ${art ? `<div class="credit">${esc(art.a)}(${esc(art.en)})「${esc(art.t)}」<br>${esc(art.src)} ・ ${esc(art.lic)}</div>` : ''}
  </div>`;
}

// ================= 画面ごとの描画 =================
let knownHand = new Set<number>();
function render() {
  if (drag) return; // ドラッグ中は描きなおさない
  actions.clear();
  actSeq = 0;
  let html = '';
  switch (scr.k) {
    case 'title': html = titleHtml(); break;
    case 'help': html = helpHtml(); break;
    case 'credits': html = creditsHtml(); break;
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
  html += inspectHtml();
  root.innerHTML = html;
  if (root.dataset.screen !== scr.k) vfx.clear(); // 画面が変わったら残ったエフェクトを消す
  root.dataset.screen = scr.k;
  sceneFor();
  animateBars();
  const big = root.querySelector<HTMLElement>('.inspect .card.big');
  if (big) tiltable(big);
  if (scr.k === 'combat') flushFx(scr.c);
  else knownHand = new Set();
  if (scr.k === 'map') {
    const cur = root.querySelector('.mnode.avail') ?? root.querySelector('.mnode.here');
    if (cur && !mapScrolled) {
      mapScrolled = true;
      cur.scrollIntoView({ block: 'center' });
    }
  }
}
let mapScrolled = false;

// ---- タイトル ----
function titleHtml() {
  const best = loadBest();
  const fan = [{ id: 'hyakki', r: -14, x: -78 }, { id: 'kamikaze', r: 0, x: 0 }, { id: 'yomeiri', r: 14, x: 78 }]
    .map((o, i) => cardHtml({ uid: -1 - i, id: o.id, up: false }, { attrs: `style="transform: translateX(calc(-50% + ${o.x}px)) rotate(${o.r}deg); z-index:${i === 1 ? 2 : 1}"` }))
    .join('');
  return `<div class="title-screen">
    <div class="title-logo"><span class="seal">鬼祓</span><h1>鬼祓いの札</h1><span class="en">ONIBARAI</span></div>
    <div class="title-fan">${fan}</div>
    <p class="lead">札を集め、妖怪の山を登れ。<br>山頂に棲む九尾の狐を祓うまで。</p>
    <div class="menu">
      ${lastSeenRun ? `<button class="btn primary" ${on(() => { run = lastSeenRun; mapScrolled = false; scr = { k: 'map' }; sfx.start(); render(); })}>つづきから<small>${lastSeenRun.act}幕 ${lastSeenRun.stats.floors}階 ・ HP ${lastSeenRun.hp}</small></button>` : ''}
      <button class="btn ${lastSeenRun ? '' : 'primary'}" ${on(() => startNew())}>はじめから</button>
      <div class="tfoot">
        <button class="btn small" ${on(() => { scr = { k: 'help' }; sfx.page(); render(); })}>遊び方</button>
        <button class="btn small" ${on(() => { scr = { k: 'credits' }; sfx.page(); render(); })}>素材・クレジット</button>
        <button class="btn small" aria-label="音" ${on(() => { sfx.toggle(); render(); })}>${ic(sfx.muted ? 'speaker-off' : 'speaker')}</button>
      </div>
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
  sfx.start();
  render();
}

function helpHtml() {
  return `<div class="page help">
    <h2>遊び方</h2>
    <ul>
      <li><b>地図</b>:下から上へ進みます。光っているマスから次の行き先を選びます。幕の最後にいる「ぬし」を倒すと次の幕へ。2 幕目のぬしを倒せば踏破です。</li>
      <li><b>カードを使う</b>:手札のカードを<b>上へスワイプ</b>して離すと使えます。敵を狙うカードは、<b>狙う敵まで引っぱって</b>離します(敵が 1 体ならどこでも OK)。</li>
      <li><b>カードをタップ</b>すると大きく表示され、説明や絵の作者が見られます。「使う」ボタンでも使えます。</li>
      <li>毎ターン エネルギー 3 と手札 5 枚。左上の数字がカードのコストです。使えるカードは緑に光ります。</li>
      <li><b>敵の頭上</b>には次の行動が出ています。剣は攻撃(数字はダメージ)、盾は防御、矢印は強化、渦は弱体化です。</li>
      <li><b>ブロック</b>はそのターンだけダメージを防ぎます。次の自分のターンのはじめに消えます。</li>
      <li><b>灯(ともしび)</b>:たまると「炎上斬り」「業火」などが強くなる、このゲームの切り札です。戦闘が終わると消えます。</li>
      <li><b>廃棄</b>:その戦闘のあいだ、もう使えなくなります。<b>秘伝札</b>(パワー)は使うと戦闘の終わりまで効き続けます。</li>
      <li><b>休み処</b>で休むか、カードを強化できます。<b>行商人</b>ではカードやお守りを買ったり、カードを取りのぞいたりできます。</li>
      <li>敵やアイコンをタップすると説明が出ます。冒険は自動で保存されます。PC では数字キーでカード、E でターン終了。</li>
    </ul>
    <button class="btn primary" ${on(() => { scr = { k: 'title' }; render(); })}>もどる</button>
  </div>`;
}

function creditsHtml() {
  const seen = new Set<string>();
  const art: string[] = [];
  for (const kind of ['card', 'enemy', 'bg'] as const) {
    for (const a of Object.values(ART[kind])) {
      const key = a.en + a.t;
      if (seen.has(key)) continue;
      seen.add(key);
      art.push(`<li>${esc(a.a)}(${esc(a.en)})「${esc(a.t)}」— ${esc(a.src)}</li>`);
    }
  }
  return `<div class="page credits">
    <h2>素材・クレジット</h2>
    <p class="note">このゲームはオリジナル作品です。絵・音・アイコン・文字は、下の方々の作品を利用規約に沿って使っています。</p>
    <h3>絵(浮世絵・すべてパブリックドメイン)</h3>
    <ul>${art.join('')}</ul>
    <p class="note">所蔵:Art Institute of Chicago(CC0)、The Metropolitan Museum of Art(Open Access, CC0)、Wikimedia Commons(パブリックドメイン)。トリミングと縮小をしています。</p>
    <h3>音楽</h3>
    <ul>
      <li>Kevin MacLeod(incompetech.com)「Ishikari Lore」「Asian Drums」「Crossing the Chasm」「Oppressive Gloom」— Licensed under Creative Commons: By Attribution 4.0 License(creativecommons.org/licenses/by/4.0/)</li>
    </ul>
    <h3>効果音</h3>
    <ul>
      <li>Kenney「RPG Audio」「Casino Audio」(CC0)</li>
      <li>rubberduck「80 CC0 RPG SFX」「100 CC0 SFX」「25 CC0 bang / firework SFX」(CC0)— OpenGameArt.org</li>
      <li>starninjas「Sword sounds」(CC0)— OpenGameArt.org</li>
      <li>artisticdude「RPG Sound Pack」(CC0)— OpenGameArt.org</li>
      <li>listener「Win sound」(CC0)— OpenGameArt.org</li>
      <li>Viktor Kraus(virix)「Magic SFX Preview Pack」(CC BY 3.0:creativecommons.org/licenses/by/3.0/)— OpenGameArt.org</li>
      <li>dokashiteru「3 heal spells」(CC BY 3.0:creativecommons.org/licenses/by/3.0/)— OpenGameArt.org</li>
    </ul>
    <p class="note">効果音は長さをそろえ、音量を調整しています。</p>
    <h3>アイコン</h3>
    <ul><li>game-icons.net(Lorc、Delapouite ほか)— CC BY 3.0(creativecommons.org/licenses/by/3.0/)。色をつけて使っています。</li></ul>
    <h3>文字</h3>
    <ul><li>Dela Gothic One、Shippori Mincho B1、Zen Kaku Gothic New、Yuji Syuku — SIL Open Font License 1.1(Google Fonts)</li></ul>
    <button class="btn primary" ${on(() => { scr = { k: 'title' }; render(); })}>もどる</button>
  </div>`;
}

// ---- 地図 ----
function mapHtml() {
  const r = run!;
  const avail = new Set(reachable(r).map((n) => `${n.row}-${n.col}`));
  const visited = new Set(r.visited.map((v) => `${v.row}-${v.col}`));
  const rowH = 74;
  const H = (MAP_ROWS + 1) * rowH + 80;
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
    nodes += `<button class="mnode ${cls}" style="left:${p.x}px;top:${p.y}px" aria-label="${NODE_INFO[n.type].name}" ${avail.has(key) ? on(() => enterNode(n)) : on(() => toast(NODE_INFO[n.type].name))}>${ic(NODE_ICON[n.type])}</button>`;
  }
  const bossAvail = r.pos?.row === MAP_ROWS - 1;
  const bossId = r.act === 1 ? 'daitengu' : 'kyubi';
  const bossName = r.act === 1 ? '大天狗' : '九尾の狐';
  nodes += `<button class="mnode boss ${bossAvail ? 'avail' : ''}" style="left:${W / 2}px;top:${bossY}px" ${bossAvail ? on(() => enterBoss()) : on(() => toast(`ぬし:${bossName}`))}><img src="${artUrl('enemy', bossId)}" alt="${bossName}"></button>`;
  const legend = (['battle', 'elite', 'event', 'rest', 'shop', 'treasure'] as NodeType[]).map((t) => `<span>${ic(NODE_ICON[t])}${NODE_INFO[t].name}</span>`).join('');
  return `<div class="mapscroll"><div class="map" style="width:${W}px;height:${H}px">
    <div class="maplabel" style="top:${bossY + 50}px">ぬし・${bossName}</div>
    <svg width="${W}" height="${H}">${lines}</svg>${nodes}
  </div></div>
  <div class="maphint">${r.pos ? '次の行き先を選ぼう' : `${r.act === 1 ? '第一幕・山のふもと' : '第二幕・鬼の棲む山奥'} — 最初のマスを選ぼう`}</div>
  <div class="legend">${legend}</div>`;
}

function enterNode(n: MapNode) {
  const r = run!;
  r.pos = { row: n.row, col: n.col };
  r.visited.push({ row: n.row, col: n.col });
  r.stats.floors++;
  sfx.step();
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
  knownHand = new Set();
  lastPct.clear();
  const c = new Combat(r, ids, node === 'boss' ? 'boss' : node === 'elite' ? 'elite' : 'normal');
  scr = { k: 'combat', c, node };
  if (node === 'boss') { sfx.boss(); setTimeout(() => banner(c.enemies[0].name), 150); }
  else { sfx.start(); setTimeout(() => banner(node === 'elite' ? '強敵出現' : '妖怪出現'), 150); }
}

function intentHtml(c: Combat, e: EnemyInst) {
  const it = e.intent;
  if (!it) return '';
  let txt = '';
  if (it.dmg !== undefined) {
    const d = c.enemyAtk(e, it.dmg);
    txt = `${d}${it.times && it.times > 1 ? `×${it.times}` : ''}`;
  }
  const main = it.tags.includes('atk') ? 'atk' : it.tags[0];
  return `<div class="intent ${main}">${it.tags.map((t) => ic(INTENT_ICON[t] ?? 'cursed-star')).join('')}${txt ? `<b>${txt}</b>` : ''}</div>`;
}

function handWidth() {
  const vw = Math.min(window.innerWidth, 520);
  return Math.round(Math.max(92, Math.min(124, vw / 4.1)));
}

function combatHtml(c: Combat) {
  const selCard = sel !== null ? c.hand.find((h) => h.uid === sel) : null;
  const needTarget = selCard && CARDS[selCard.id].target === 'enemy';
  const n0 = c.enemies.length;
  const enemies = c.enemies.map((e) => {
    const cls = ['foe', `n${n0}`, e.dead ? 'dead' : '', acting === e.uid ? 'acting' : '', needTarget && !e.dead ? 'targetable' : '',
      scr.k === 'combat' && scr.node === 'boss' ? 'boss' : '', scr.k === 'combat' && scr.node === 'elite' ? 'elite' : ''].join(' ');
    return `<div class="${cls}" data-fx="${e.uid}" data-foe="${e.uid}" ${e.dead ? '' : on(() => onEnemy(c, e))}>
      ${e.dead ? '' : intentHtml(c, e)}
      <div class="portrait"><img src="${artUrl('enemy', e.id)}" alt="${esc(e.name)}" draggable="false"></div>
      <div class="ename">${esc(e.name)}</div>
      ${hpBar(e, `e${e.uid}`)}
      ${statusRow(e)}
    </div>`;
  }).join('');
  const n = c.hand.length;
  const hw = handWidth();
  const avail = Math.min(window.innerWidth, 520) - 64;
  const ov = n > 1 ? Math.max(hw * 0.14, (n * hw - avail) / (n - 1)) : 0;
  const spread = Math.min(4, 18 / Math.max(1, n));
  let delay = 0;
  const hand = c.hand.map((h, i) => {
    const off = i - (n - 1) / 2;
    const playable = c.canPlay(h) && !busy;
    const isNew = !knownHand.has(h.uid);
    const style = `--rot:${off * spread}deg;--lift:${Math.abs(off) * Math.abs(off) * 1.8}px;z-index:${sel === h.uid ? 50 : i + 1};${isNew ? `animation-delay:${(delay++) * 70}ms` : ''}`;
    return cardHtml(h, { f: combatFmt(c), cls: `hcard ${playable ? 'playable' : 'unplayable'} ${sel === h.uid ? 'sel' : ''} ${isNew ? 'drawing' : ''}`, attrs: `data-h="${h.uid}" style="${style}"` });
  }).join('');
  if (delay) for (let i = 0; i < Math.min(delay, 5); i++) setTimeout(() => sfx.draw(), i * 70);
  knownHand = new Set(c.hand.map((h) => h.uid));
  const p = c.p;
  const anyPlayable = c.hand.some((h) => c.canPlay(h));
  const hint = c.result ? '' : busy ? '敵のターン…' : selCard ? '狙う敵をタップ' : n ? 'カードを上へスワイプして使う' : '';
  return `<div class="battle">
    <div class="playzone"></div>
    <div class="enemies">${enemies}</div>
    <div class="player" data-fx="p" ${on(() => { info = `<h3>${ic('ninja-heroic-stance')} あなた</h3>HP ${p.hp}/${p.maxHp}${p.block ? ` ・ ブロック ${p.block}` : ''}<br>${statusText(p) || '<span class="muted">状態変化なし</span>'}${c.flame ? `<div class="stl">${ic('paper-lantern')}<div><b>灯</b> ${c.flame}</div></div>` : ''}`; render(); })}>
      <div class="pav"><img src="${artUrl('card', 'kiai')}" alt=""></div>
      <div class="pinfo">${hpBar(p, 'p')}${statusRow(p)}</div>
      <div class="flame ${c.flame ? 'lit' : ''}" data-flame title="灯">${ic('paper-lantern')}<b>${c.flame}</b></div>
    </div>
    <div class="hint">${hint}</div>
    <div class="hand" style="--ov:${ov}px;--hw:${hw}px">${hand}</div>
    <div class="controls">
      <div class="energy ${p.energy ? '' : 'empty'}" data-energy><b>${p.energy}</b><small>/${p.maxEnergy}</small></div>
      <button class="pile" ${on(() => showPile('山札(順番はわかりません)', c.draw))}>${cardBack()}<b>${c.draw.length}</b><span>山札</span></button>
      <button class="pile" ${on(() => showPile('捨て札', c.discard))}>${cardBack()}<b>${c.discard.length}</b><span>捨て札</span></button>
      ${c.exhausted.length ? `<button class="pile" ${on(() => showPile('廃棄', c.exhausted))}>${cardBack()}<b>${c.exhausted.length}</b><span>廃棄</span></button>` : ''}
      <button class="btn endturn ${!anyPlayable && !busy && !c.result ? 'ready' : ''}" ${busy || c.result ? 'disabled' : ''} ${on(() => endTurn(c))}>ターン終了</button>
    </div>
  </div>`;
}

function showPile(title: string, cs: CardInst[]) {
  sfx.page();
  picker = { title: `${title}(${cs.length} 枚)`, cards: sortDeck(cs), mode: 'view', sel: null, cb: () => {} };
  render();
}

/** キーボードや「使う」ボタンから使うとき */
function tryPlay(c: Combat, h: CardInst) {
  if (busy || flying || c.result) return;
  const d = CARDS[h.id];
  if (!c.canPlay(h)) { toast(d.unplayable ? 'このカードは使えない' : 'エネルギーが足りない'); return; }
  if (d.target === 'enemy' && c.alive.length > 1) { sel = h.uid; render(); return; }
  const el = root.querySelector<HTMLElement>(`.hcard[data-h="${h.uid}"]`);
  if (el) void flyAndPlay(c, h, el, d.target === 'enemy' ? c.alive[0] : null);
}

function onEnemy(c: Combat, e: EnemyInst) {
  const h = sel !== null ? c.hand.find((x) => x.uid === sel) : null;
  if (h && CARDS[h.id].target === 'enemy' && !busy) {
    if (!c.canPlay(h)) { toast('エネルギーが足りない'); return; }
    sel = null;
    const el = root.querySelector<HTMLElement>(`.hcard[data-h="${h.uid}"]`);
    if (el) void flyAndPlay(c, h, el, e);
    return;
  }
  const it = e.intent;
  const a = ART.enemy[e.id];
  info = `<img class="art" src="${artUrl('enemy', e.id)}" alt=""><h3>${esc(e.name)}</h3>HP ${e.hp}/${e.maxHp}${e.block ? ` ・ ブロック ${e.block}` : ''}
    ${it ? `<p>次の行動:<b>${esc(it.label)}</b>${it.dmg !== undefined ? `(${c.enemyAtk(e, it.dmg)} ダメージ${it.times && it.times > 1 ? ` × ${it.times}` : ''})` : ''}</p>` : ''}
    ${statusText(e)}
    ${a ? `<p><small>絵:${esc(a.a)}「${esc(a.t)}」</small></p>` : ''}`;
  sfx.page();
  render();
}

/** カードを飛ばしてから効果を出す */
async function flyAndPlay(c: Combat, h: CardInst, el: HTMLElement, t: EnemyInst | null) {
  if (flying || busy || c.result || !c.canPlay(h)) return;
  flying = true;
  const d = CARDS[h.id];
  const r = el.getBoundingClientRect();
  const clone = el.cloneNode(true) as HTMLElement;
  clone.classList.remove('hcard', 'dragging', 'armed', 'aiming', 'sel', 'drawing');
  clone.classList.add('flycard');
  clone.removeAttribute('data-h');
  clone.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;--w:${r.width}px;`;
  fxLayer.appendChild(clone);
  el.classList.add('gone');
  let tx = window.innerWidth / 2;
  let ty = window.innerHeight * 0.38;
  if (t) {
    const fe = root.querySelector<HTMLElement>(`[data-foe="${t.uid}"] .portrait`);
    if (fe) { const fr = fe.getBoundingClientRect(); tx = fr.left + fr.width / 2; ty = fr.top + fr.height / 2; }
  }
  const dx = tx - (r.left + r.width / 2);
  const dy = ty - (r.top + r.height / 2);
  const cur = getComputedStyle(el).transform;
  const style = d.type === 'attack' ? cardStyle(d.id) : null;
  // 音は先に鳴らす
  if (d.type === 'power') sfx.power();
  else if (d.type === 'skill') sfx.skill();
  else sfx.grab();
  const anim = clone.animate([
    { transform: cur === 'none' ? 'none' : cur, opacity: 1, filter: 'brightness(1)' },
    { transform: `translate(${dx * 0.55}px, ${dy * 0.55}px) scale(1.25) rotate(0deg)`, opacity: 1, filter: 'brightness(1.3)', offset: 0.55 },
    { transform: `translate(${dx}px, ${dy}px) scale(${d.type === 'attack' ? 0.6 : 1.4}) rotate(0deg)`, opacity: 0, filter: 'brightness(3) blur(2px)' },
  ], { duration: d.type === 'attack' ? 330 : 420, easing: 'cubic-bezier(.3,.7,.4,1)' });
  await sleep(d.type === 'attack' ? 230 : 260);
  hitStyle = style;
  if (d.type === 'power') vfx.buff(tx, ty, '#d6a8ff');
  playCard(c, h, t);
  await anim.finished.catch(() => undefined);
  clone.remove();
  flying = false;
}

function playCard(c: Combat, h: CardInst, t: EnemyInst | null) {
  const d = CARDS[h.id];
  const hpBefore = c.enemies.map((e) => e.hp);
  const alive = c.enemies.map((e) => !e.dead);
  if (!c.play(h.uid, t)) { render(); return; }
  sel = null;
  let hit = false;
  c.enemies.forEach((e, i) => {
    if (e.hp < hpBefore[i]) { hit = true; hitLater(e.uid); }
    if (alive[i] && e.dead) dyingLater(e.uid);
  });
  if (d.type === 'attack' || hit) {
    const s = hitStyle ?? 'slash';
    if (s === 'fire') (d.cost >= 2 ? sfx.fireBig : sfx.fire)();
    else if (s === 'poison') sfx.poison();
    else if (s === 'wind') { sfx.wind(); sfx.slash(); }
    else if (s === 'heavy' || s === 'thunder') { sfx.heavy(); if (s === 'thunder') sfx.play('bang', 0.6); }
    else sfx.slash();
    if (s === 'heavy' || s === 'thunder' || d.cost >= 2) shakeScreen();
  }
  render();
  hitStyle = null;
  afterAction(c);
}

const fxQueue: { t: number | 'p'; k: 'hit' | 'die' }[] = [];
function hitLater(t: number | 'p') { fxQueue.push({ t, k: 'hit' }); }
function dyingLater(t: number) { fxQueue.push({ t, k: 'die' }); }
function shakeScreen() {
  document.body.classList.remove('quake'); void document.body.offsetWidth; document.body.classList.add('quake');
}

async function endTurn(c: Combat) {
  if (busy || flying || c.result) return;
  busy = true;
  sel = null;
  c.endPlayerTurn();
  render();
  banner('敵の番');
  await sleep(650);
  for (const e of c.enemies) {
    if (e.dead || c.result) continue;
    acting = e.uid;
    const tags = e.intent?.tags ?? [];
    render();
    await sleep(260);
    const hp = c.p.hp;
    const blk = c.p.block;
    c.enemyAct(e);
    acting = null;
    hitStyle = 'claw';
    if (c.p.hp < hp) { sfx.hurt(); hitLater('p'); document.body.classList.remove('hurt'); void document.body.offsetWidth; document.body.classList.add('hurt'); shakeScreen(); }
    else if (tags.includes('atk') && c.p.block < blk) sfx.block();
    else if (tags.includes('def')) sfx.block();
    else if (tags.includes('buff')) sfx.enemyBuff();
    else if (tags.includes('debuff')) sfx.poison();
    if (e.dead) dyingLater(e.uid);
    render();
    hitStyle = null;
    await sleep(520);
  }
  if (!c.result) {
    c.startPlayerTurn();
    banner('あなたの番');
    sfx.turn();
  }
  busy = false;
  render();
  afterAction(c);
}

async function afterAction(c: Combat) {
  if (!c.result) return;
  const r = run!;
  busy = true;
  await sleep(900);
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

function center(el: Element) {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, r };
}

function flushFx(c: Combat) {
  // ダメージなどの数字を浮かべ、エフェクトを出す
  const groups = new Map<string, number>();
  const style: HitStyle = hitStyle ?? 'slash';
  for (const f of c.fx) {
    const key = String(f.target);
    const el = root.querySelector<HTMLElement>(key === 'p' ? '.player .pinfo' : `[data-foe="${key}"] .portrait`);
    if (!el) continue;
    const { x, y, r } = center(el);
    const k = groups.get(key) ?? 0;
    groups.set(key, k + 1);
    const d = document.createElement('div');
    d.className = `float f-${f.kind}`;
    d.textContent = f.text.replace('🛡', '').replace('☠', '毒');
    d.style.left = `${x + (k % 2 ? 22 : -22) * Math.min(k, 1)}px`;
    d.style.top = `${r.top + r.height * (key === 'p' ? -0.5 : 0.3) - k * 24}px`;
    d.style.animationDelay = `${k * 110}ms`;
    fxLayer.appendChild(d);
    setTimeout(() => d.remove(), 1500 + k * 110);
    const delay = k * 110;
    setTimeout(() => {
      switch (f.kind) {
        case 'dmg': vfx.hit(x, y, key === 'p' ? 'claw' : f.text.startsWith('☠') ? 'poison' : style, k === 0 && Number(f.text.replace(/\D/g, '')) >= 15); break;
        case 'block': vfx.block(x, y); if (key === 'p') sfx.block(); break;
        case 'heal': vfx.heal(x, y); break;
        case 'buff': vfx.buff(x, y); break;
        case 'debuff': if (f.text.includes('毒') || f.text.includes('☠')) vfx.hit(x, y, 'poison'); else vfx.debuff(x, y); break;
        case 'flame': {
          const fl = root.querySelector('[data-flame]');
          if (fl) { const p = center(fl); vfx.flame(p.x, p.y); }
          break;
        }
      }
    }, delay);
  }
  c.fx = [];
  while (fxQueue.length) {
    const { t, k } = fxQueue.shift()!;
    if (k === 'die') {
      const el = root.querySelector(`[data-foe="${t}"] .portrait`);
      if (el) { const p = center(el); setTimeout(() => { vfx.death(p.x, p.y); sfx.edie(); }, 120); }
      continue;
    }
    const el = root.querySelector<HTMLElement>(`[data-fx="${t}"]`);
    if (el) { el.classList.remove('shake', 'hit'); void el.offsetWidth; el.classList.add('shake', 'hit'); }
  }
}

// ================= スワイプで使う =================
interface Drag {
  uid: number; el: HTMLElement; pid: number; sx: number; sy: number; moved: boolean;
  aim: boolean; target: EnemyInst | null; handTop: number;
}
let drag: Drag | null = null;
let aimSvg: SVGSVGElement | null = null;

function combat(): Combat | null { return scr.k === 'combat' ? scr.c : null; }

root.addEventListener('pointerdown', (e) => {
  const c = combat();
  if (!c || inspect || picker || info) return;
  const el = (e.target as HTMLElement).closest<HTMLElement>('.hcard');
  if (!el || drag) return;
  if (e.button !== undefined && e.button > 0) return;
  const uid = Number(el.dataset.h);
  drag = { uid, el, pid: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false, aim: false, target: null, handTop: root.querySelector('.hand')!.getBoundingClientRect().top };
  try { el.setPointerCapture(e.pointerId); } catch { /* 古いブラウザ */ }
});

root.addEventListener('pointermove', (e) => {
  const c = combat();
  if (!drag || !c || e.pointerId !== drag.pid) return;
  const dx = e.clientX - drag.sx;
  const dy = e.clientY - drag.sy;
  if (!drag.moved) {
    if (Math.hypot(dx, dy) < 9) return;
    const h = c.hand.find((x) => x.uid === drag!.uid);
    if (!h || busy || flying || c.result) { drag = null; return; }
    drag.moved = true;
    sel = null;
    drag.el.classList.add('dragging');
    document.body.classList.add('dragging-card');
    sfx.grab();
  }
  const h = c.hand.find((x) => x.uid === drag!.uid)!;
  const d = CARDS[h.id];
  const above = e.clientY < drag.handTop - 10;
  if (d.target === 'enemy' && c.alive.length > 0 && above) {
    // 狙いをつける:カードは手札の上に浮かせ、矢印で敵を指す
    if (!drag.aim) { drag.aim = true; drag.el.style.transform = ''; drag.el.classList.add('aiming'); }
    const foeEl = (document.elementsFromPoint(e.clientX, e.clientY) as HTMLElement[]).find((x) => x.closest?.('[data-foe]'))?.closest<HTMLElement>('[data-foe]');
    const foe = foeEl ? c.enemies.find((x) => x.uid === Number(foeEl.dataset.foe) && !x.dead) ?? null : null;
    const auto = !foe && c.alive.length === 1 ? c.alive[0] : null;
    const tgt = foe ?? auto;
    if (tgt !== drag.target) {
      root.querySelectorAll('.foe.targeted').forEach((x) => x.classList.remove('targeted'));
      if (tgt) root.querySelector(`[data-foe="${tgt.uid}"]`)?.classList.add('targeted');
      if (tgt) sfx.click();
      drag.target = tgt;
    }
    drawAim(drag.el, e.clientX, e.clientY, !!tgt);
  } else {
    if (drag.aim) { drag.aim = false; drag.el.classList.remove('aiming'); clearAim(); drag.target = null; root.querySelectorAll('.foe.targeted').forEach((x) => x.classList.remove('targeted')); }
    drag.el.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx * 0.04}deg) scale(${above ? 1.16 : 1.08})`;
    const armed = above && d.target !== 'enemy' && c.canPlay(h);
    drag.el.classList.toggle('armed', armed);
    root.querySelector('.playzone')?.classList.toggle('hot', armed);
  }
});

function endDrag(e: PointerEvent, cancel: boolean) {
  const c = combat();
  const dr = drag;
  if (!dr || e.pointerId !== dr.pid) return;
  drag = null;
  document.body.classList.remove('dragging-card');
  clearAim();
  root.querySelector('.playzone')?.classList.remove('hot');
  root.querySelectorAll('.foe.targeted').forEach((x) => x.classList.remove('targeted'));
  if (!c) return;
  const h = c.hand.find((x) => x.uid === dr.uid);
  if (!h) { render(); return; }
  if (!dr.moved) {
    if (!cancel) openInspect(h, true);
    return;
  }
  const d = CARDS[h.id];
  const above = e.clientY < dr.handTop - 10;
  const ok = !cancel && above && c.canPlay(h) && !busy && !flying && !c.result;
  if (ok && d.target === 'enemy' && dr.target) { void flyAndPlay(c, h, dr.el, dr.target); return; }
  if (ok && d.target !== 'enemy') { void flyAndPlay(c, h, dr.el, null); return; }
  if (!cancel && above && !c.canPlay(h)) toast(d.unplayable ? 'このカードは使えない' : 'エネルギーが足りない');
  // 手札へもどす
  dr.el.classList.remove('dragging', 'armed', 'aiming');
  dr.el.style.transition = 'transform .22s cubic-bezier(.3,1.4,.5,1)';
  dr.el.style.transform = '';
  setTimeout(() => render(), 230);
}
root.addEventListener('pointerup', (e) => endDrag(e, false));
root.addEventListener('pointercancel', (e) => endDrag(e, true));

function drawAim(el: HTMLElement, x: number, y: number, locked: boolean) {
  if (!aimSvg) {
    aimSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    aimSvg.id = 'aim';
    aimSvg.innerHTML = '<path/><polygon class="head" points="0,-11 22,0 0,11 5,0"/><circle r="0"/>';
    document.body.appendChild(aimSvg);
  }
  const r = el.getBoundingClientRect();
  const sx = r.left + r.width / 2;
  const sy = r.top + 6;
  const cx = sx + (x - sx) * 0.15;
  const cy = Math.min(sy, y) - Math.abs(x - sx) * 0.25 - 60;
  aimSvg.querySelector('path')!.setAttribute('d', `M${sx},${sy} Q${cx},${cy} ${x},${y}`);
  const ang = Math.atan2(y - cy, x - cx) * 180 / Math.PI;
  aimSvg.querySelector('polygon')!.setAttribute('transform', `translate(${x},${y}) rotate(${ang})`);
  const circ = aimSvg.querySelector('circle')!;
  circ.setAttribute('cx', String(x)); circ.setAttribute('cy', String(y)); circ.setAttribute('r', locked ? '18' : '0');
}
function clearAim() { aimSvg?.remove(); aimSvg = null; }

// ---- 報酬 ----
function rewardHtml(s: Extract<Screen, { k: 'reward' }>) {
  const r = run!;
  const items: string[] = [];
  if (s.gold) items.push(`<button class="ritem" ${on(() => { r.gold += s.gold; s.gold = 0; sfx.coin(); render(); })}><span class="ri">${ic('two-coins')}</span><span class="rt">金 ${s.gold}</span></button>`);
  if (s.relic) {
    const rl = RELICS[s.relic];
    items.push(`<button class="ritem" ${on(() => { addRelic(r, s.relic!); toast(`<b>${rl.name}</b> を手に入れた`); s.relic = null; sfx.gem(); render(); })}><span class="ri">${relicIcon(s.relic)}</span><span class="rt">${rl.name}<small>${rl.desc}</small></span></button>`);
  }
  const cards = s.cards
    ? `<h3>札を 1 枚えらぶ</h3><div class="choices">${s.cards.map((ci) => cardHtml(ci, { attrs: on(() => { addCard(r, ci.id, ci.up); s.cards = null; sfx.card(); toast(`「${CARDS[ci.id].name}」をデッキに加えた`); render(); }) })).join('')}</div>
       <button class="btn small ghost" ${on(() => { s.cards = null; render(); })}>札をもらわない</button>`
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
      sfx.gem();
      toast('HP が全回復した。いよいよ山奥へ……');
      toMap();
      render();
    })}><span class="ri">${relicIcon(id)}</span><span class="rt">${RELICS[id].name}<small>${RELICS[id].desc}</small></span></button>`).join('')}</div>
  </div>`;
}

// ---- 休み処 ----
function restHtml(s: Extract<Screen, { k: 'rest' }>) {
  const r = run!;
  const heal = Math.floor(r.maxHp * 0.3) + (r.relics.includes('kusuri') ? 15 : 0);
  return `<div class="page rest">
    <h2>休み処</h2>
    ${s.done ? `<div class="scroll-panel">${nl(s.done)}</div><button class="btn primary" ${on(() => { toMap(); render(); })}>先へ進む</button>` : `
    <div class="scroll-panel">雪の宿場に、小さな宿の灯りが見える。囲炉裏の火が、冷えた体を温めてくれそうだ。</div>
    <div class="ritems">
      <button class="ritem big" ${on(() => { const h = Math.min(heal, r.maxHp - r.hp); r.hp += h; s.done = `囲炉裏のそばで、ぐっすりと眠った。\nHP を ${h} 回復した。`; sfx.heal(); render(); })}><span class="ri">${ic('campfire')}</span><span class="rt">休む<small>HP を ${heal} 回復</small></span></button>
      <button class="ritem big" ${r.deck.some((c) => !c.up) ? '' : 'disabled'} ${on(() => pickCard('強化する札を選ぶ', (c) => !c.up, 'upgrade', (c) => { if (c) { c.up = true; s.done = `「${CARDS[c.id].name}」を鍛えなおした。`; sfx.heavy(); } }))}><span class="ri">${ic('katana')}</span><span class="rt">鍛える<small>札を 1 枚強化</small></span></button>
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
    <div class="shophead"><img src="${artUrl('bg', 'shop')}" alt=""><p>「へい、らっしゃい。山越えの品、なんでもござれ」</p></div>
    <h3>札</h3>
    <div class="choices wrap">${s.cards.map((it) => it.sold ? `<div class="card sold">売り切れ</div>` : cardHtml(it.c, {
      price: it.price, cls: buyable(it.price) ? '' : 'cant',
      attrs: on(() => { if (!buyable(it.price)) return toast('お金が足りない'); r.gold -= it.price; addCard(r, it.c.id, it.c.up); it.sold = true; sfx.coin(); render(); }),
    })).join('')}</div>
    <h3>お守り・その他</h3>
    <div class="ritems">
      ${s.relics.map((it) => it.sold ? '' : `<button class="ritem ${buyable(it.price) ? '' : 'cant'}" ${on(() => { if (!buyable(it.price)) return toast('お金が足りない'); r.gold -= it.price; addRelic(r, it.id); it.sold = true; sfx.coin(); render(); })}><span class="ri">${relicIcon(it.id)}</span><span class="rt">${RELICS[it.id].name}<small>${RELICS[it.id].desc}</small></span><b class="pr">${ic('two-coins')}${it.price}</b></button>`).join('')}
      ${s.removed ? '' : `<button class="ritem ${buyable(r.removeCost) ? '' : 'cant'}" ${on(() => {
        if (!buyable(r.removeCost)) return toast('お金が足りない');
        pickCard('取りのぞく札を選ぶ', () => true, 'remove', (c) => {
          if (!c) return;
          r.gold -= r.removeCost;
          r.removeCost += 25;
          r.deck = r.deck.filter((x) => x.uid !== c.uid);
          s.removed = true;
          sfx.fire();
        });
      })}><span class="ri">${ic('card-burn')}</span><span class="rt">札を焚き上げる<small>デッキから札を 1 枚取りのぞく</small></span><b class="pr">${ic('two-coins')}${r.removeCost}</b></button>`}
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
  const [kind, id] = EVENT_ART[s.ev.id] ?? ['card', 'touitsu'];
  return `<div class="page event">
    <img class="hero-art ${kind === 'card' ? 'wide' : ''}" src="${artUrl(kind, id)}" alt="">
    <h2>${esc(s.ev.title)}</h2>
    <div class="scroll-panel">${nl(s.result ?? s.ev.text)}</div>
    ${s.result ? `<button class="btn primary" ${on(() => { toMap(); render(); })}>先へ進む</button>`
      : `<div class="ritems">${s.ev.options.map((o) => {
        const ok = !o.can || o.can(r);
        return `<button class="ritem big" ${ok ? '' : 'disabled'} ${on(() => { if (ok) { sfx.click(); o.go(api); } })}><span class="rt">${esc(o.label)}<small>${esc(o.sub)}</small></span></button>`;
      }).join('')}</div>`}
  </div>`;
}

// ---- 宝箱 ----
function treasureHtml(s: Extract<Screen, { k: 'treasure' }>) {
  const r = run!;
  if (!s.opened) {
    return `<div class="page treasure"><h2>宝箱</h2><button class="chest" ${on(() => {
      s.opened = true;
      if (s.relic) addRelic(r, s.relic); else r.gold += 60;
      sfx.chest();
      setTimeout(() => sfx.gem(), 300);
      const p = { x: window.innerWidth / 2, y: window.innerHeight * 0.4 };
      vfx.burst(p.x, p.y, '#ffd36b', 50);
      render();
    })}>${ic('chest')}</button><p>古びた宝箱がある。タップして開けよう。</p></div>`;
  }
  const rl = s.relic ? RELICS[s.relic] : null;
  return `<div class="page treasure">
    <div class="chest" style="animation:none">${rl ? relicIcon(s.relic!) : ic('two-coins')}</div>
    <h2>${rl ? rl.name : '金 60'}</h2>
    ${rl ? `<div class="scroll-panel">${esc(rl.desc)}</div>` : ''}
    <button class="btn primary" ${on(() => { toMap(); render(); })}>先へ進む</button>
  </div>`;
}

// ---- おわり ----
function endHtml(s: Extract<Screen, { k: 'end' }>) {
  const r = run!;
  return `<div class="page endpage ${s.won ? 'won' : 'lost'}">
    <img class="hero-art wide" src="${artUrl('bg', s.won ? 'won' : 'lost')}" alt="">
    <h2>${s.won ? '踏破! 山に朝が来た' : '力尽きた……'}</h2>
    <p>${s.won ? '九尾の狐は祓われ、山に静けさが戻った。' : `${r.act}幕 ${r.stats.floors}階で倒れた。`}</p>
    <div class="stats">
      <div>登った階<b>${r.stats.floors}</b></div>
      <div>祓った妖怪<b>${r.stats.kills}</b></div>
      <div>倒した強敵<b>${r.stats.elites}</b></div>
      <div>デッキ<b>${r.deck.length}</b></div>
    </div>
    <p class="best">挑戦 ${s.best.runs} 回 ・ 踏破 ${s.best.wins} 回 ・ 最高 ${s.best.floors} 階</p>
    <button class="btn primary" ${on(() => { run = null; lastSeenRun = null; startNew(); })}>もう一度</button>
    <button class="btn" ${on(() => { run = null; scr = { k: 'title' }; render(); })}>タイトルへ</button>
  </div>`;
}

// ================= はじまり =================
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (inspect || info || sel !== null) { inspect = null; info = null; sel = null; render(); }
    return;
  }
  if (scr.k !== 'combat' || inspect || picker || info) return;
  const c = scr.c;
  if (e.key === 'e' || e.key === 'Enter') endTurn(c);
  const n = Number(e.key);
  if (n >= 1 && n <= 9 && c.hand[n - 1]) tryPlay(c, c.hand[n - 1]);
});
let resizeTimer = 0;
window.addEventListener('resize', () => { clearTimeout(resizeTimer); resizeTimer = window.setTimeout(() => render(), 120); });
if (location.search.includes('debug')) Object.assign(window, { __dbg: () => ({ scr, run }) });
render();
