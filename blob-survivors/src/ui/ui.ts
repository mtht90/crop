import { playGacha, gachaNeeds, type Card, gachaOn } from './gacha';
import { num } from '../core/fmt';
import * as THREE from 'three';
import { icons, armPics } from './icons';
import { ARM_CREDITS } from './arm-credits';
import { SIG } from '../game/sigdata';
import { G } from '../game/state';
import shaftUrl from './cut/shaft.webp';
import bossUrl from './cut/bosses.webp';
import { loadDungeon } from '../world/dungeon';
import { AWAY_MIN, comeBack, type Away } from '../game/away';
import { EXP_OPEN, advance, depart, floorDef, floorTime, haul, reach, startFloor, tripDone, tripTime, type Haul } from '../game/expedition';
import { ui, runSpeed, watchExpedition, leaveExpedition, endExpedition, goStage, retryPending, applyMeta, applyStats, takeArm, giveUp, castSkill, castSig, useChar, type Rewards } from '../game/game';
import { W, BOSS_JP, type WeaponId } from '../game/data';
import {
  CHARS, CH, SKILLS, SK, RARITY_MUL, MAX_STAR, fullStats, goldScale, stage, stageLabel, mission, combatPower, THEMES, SLOT_COST, MAX_SLOTS, PULL1, PULL10, RATES, rollRarity, type Rarity, type Style, MAX_STAGE,
} from '../game/meta';
import { UPS, UP, buyUp, upPlan, upVal, type UpId } from '../game/upgrades';
import { ARMS, ARM, armMods, armOf, armSay, gainArm, type GotArm } from '../game/arms';
import { modsOf, ITEMS, IT, DROP, DROP_CHAPTER } from '../game/items';
import { enemies } from '../game/enemies';
import { meta, settings, save, saved, replaceMeta, testing, cleanMeta } from '../core/save';
import { enterTest, leaveTest, rightPassword, unlockAll } from '../core/testmode';
import { initRest, enterRest } from './rest';
import { toCode, fromCode, type Copy } from '../core/transfer';
import { yieldNet, cssUrl, SPARKS } from '../core/files';
import { sfx, music, musicDuck, applyVolumes, unlock, resumeMusic } from '../core/audio';
import { edge } from './edge';
import { camera, applyQuality, isTouch, frame, lift } from '../core/render';
import { input, clearSticks } from '../core/input';
import { NEWS, giftsLeft, newsLeft, takeGift } from '../game/mail';

/** DOM overlay UI: home, characters, skills, gacha, gear, battle HUD, pause, results, settings, credits. */
const app = document.getElementById('app')!;
const h = (html: string) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild as HTMLElement; };
const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
const img = (k: string, cls = '') => `<img class="${cls}${/^[wg]_/.test(k) ? ' sp' : ''}" src="${icons[k] ?? ''}" alt="" draggable="false">`;
const aimg = (id: string) => `<img data-arm="${id}"${icons['a_' + id] ? ` src="${icons['a_' + id]}"` : ''} alt="" draggable="false">`;
const port = (id: string, kind: 'b' | 'f' = 'b', cls = '') => `<img class="${cls}" src="assets/chars/${id}_${kind}.webp" alt="" draggable="false">`;
const lockI = '<img class="lk" src="assets/ui/k_locked.png" alt="" draggable="false">';
/** +1 … +15; nothing (but the room for it) at zero. */
const stars = (n: number) => `<span class="stars${n >= MAX_STAR ? ' mx' : ''}">${n ? `+${n}` : ''}</span>`;
const rar = (r: string) => `<span class="rar r-${r}">${r}</span>`;
/** 12,345 → 12.3万 → 4.56億, so big numbers stay readable. */
const screens: Record<string, HTMLElement> = {};
function show(id: string) { lift(id === 'grow'); for (const [k, el] of Object.entries(screens)) el.classList.toggle('show', k === id); makeWay(); edge(); }
// pictures in the menus load when they are shown: a soft shimmer stands in until they are there
const makeWay = () => yieldNet(!!app.querySelector('.screen.show img.ld'));
const settle = (e: Event) => { (e.target as HTMLElement).classList?.remove('ld'); makeWay(); }; document.addEventListener('load', settle, true); document.addEventListener('error', settle, true);
new MutationObserver((l) => { for (const r of l) for (const n of r.addedNodes) if (n instanceof HTMLElement) for (const i of n.matches('img') ? [n as HTMLImageElement] : n.querySelectorAll('img')) if (!i.complete) i.classList.add('ld'); makeWay(); }).observe(app, { childList: true, subtree: true });
/** When everything else is through: fetch the menus' small pictures too, so that they open complete. */
export function preloadPics() { for (const u of [shaftUrl, bossUrl]) new Image().src = u; loadDungeon(6).catch(() => {}); armPics(5).catch(() => {}); for (const f of [...CHARS.flatMap((c) => [`chars/${c.id}_b.webp`, `chars/${c.id}_f.webp`]), ...SKILLS.map((s) => `ui/skills/${s.id}.jpg`)]) new Image().src = 'assets/' + f; }
function bindHover(root: HTMLElement) { root.querySelectorAll('button').forEach((b) => b.addEventListener('pointerenter', () => sfx('hover', { vol: 0.2, gap: 0.03 }))); }
const click = () => sfx('click', { vol: 0.5 });
const nope = () => sfx('back', { vol: 0.4 });
function toast(t: string) { const el = h(`<div class="toast">${t}</div>`); app.appendChild(el); setTimeout(() => el.remove(), 1900); }

// ------------------------------------------------------------------ field (main screen) & menus
function chips() { document.querySelectorAll('.hg').forEach((e) => (e.textContent = num(meta.gold))); document.querySelectorAll('.hs').forEach((e) => (e.textContent = num(meta.stones))); }
/** The battle field is the main screen: the fight goes on behind an open menu, and closing one puts whatever was changed into it. */
const unpause = () => { if (screens.pause.classList.contains('show')) closePause(); else if (menuOpen()) closeMenu(); };
function openMenu(fn: () => void) {
  if (!menuOpen()) { musicDuck(0.5); clearSticks(); }
  fn();
}
export const menuOpen = () => Object.values(screens).some((e) => e.classList.contains('show'));
function closeMenu() {
  sfx('back', { vol: 0.5 }); show(''); musicDuck(1); curTab = ''; syncTabs(); renderProfile();
  if (G.state === 'dead' && retryPending()) goStage(G.stage); // already lost: no need to wait for the retry
  else { takeEffect(); renderSkillBar(); }
  then();
}
/** What was changed goes into the running fight (a new run takes it all anyway). */
const takeEffect = () => { if (G.state !== 'dead') applyMeta(); };
/** The end of an expedition waits here while another menu is open. */
let later: (() => void) | null = null;
const then = () => { const f = later; later = null; f?.(); };
/** A stage ended or gold came in behind an open menu: what it shows stays true. */
function freshen(gear: boolean) {
  const on = (k: string) => screens[k].classList.contains('show');
  if (on('grow')) renderGrow(); if (on('gacha')) affordable(); if (gear && on('gear')) renderGear();
}
export function enterField() {
  $('#hud').classList.add('show'); show(''); music('bgm_game'); musicDuck(1); if (!saved.ok) toast('この画面では セーブできません');
  const away = comeBack(meta, partyPower()); meta.seen = Date.now(); if (away) save();
  goStage(Math.min(MAX_STAGE, meta.cleared + 1));
  if (meta.exp && !meta.exp.t) Object.assign(meta.exp, { t0: Date.now(), t: Date.now(), end: Math.max(meta.exp.at, reach(partyPower())), char: meta.party, hp: 1 }); // from before it ran by the clock
  tickExpe(); setInterval(tickExpe, 1000);
  if (meta.back) { toast(`シオンは旅立ちました。ストーン +${num(meta.back[0])}${meta.back[1] ? `・ゴールド +${num(meta.back[1])}` : ''} をお返し`); meta.back = null; save(); }
  if (meta.note) { toast(meta.note); meta.note = null; save(); }
  if (away) welcome(away);
  if (meta.gift) { toast(`そうびのしくみが変わりました！ 強化ぶんのゴールド +${num(meta.gift)} をお返し`); meta.gift = 0; save(); }
}
/** Called while the game runs. A gap means that it was out of sight: the stages went on meanwhile. */
export function beat() {
  const now = Date.now(); if (now - meta.seen < AWAY_MIN) { meta.seen = now; return; }
  const was = meta.cleared, r = comeBack(meta, partyPower(), now); meta.seen = now; if (!r) return; save(); chips();
  if (meta.cleared > was && !G.exp) { if (menuOpen()) closeMenu(); goStage(Math.min(MAX_STAGE, meta.cleared + 1)); }
  if (!G.rest) welcome(r);
}
/** What happened while she was alone, on one card. */
function welcome(r: Away) {
  const m = Math.floor(r.ms / 60e3), hh = Math.floor(m / 60); armPics().catch(() => {});
  const got = r.arms.map((d) => `<span class="exi rb-${ARM[d.id].rar}">${aimg(d.id)}<small${d.isNew ? ' class="new">NEW' : `>${spare(d)}`}</small></span>`).join('') + r.items.filter((d) => !d.dup).map((d) => `<span class="exi rb-${IT[d.id].rar}">${img('i_' + d.id)}<small class="new">NEW</small></span>`).join('');
  $('.panel', screens.away).innerHTML = `<div class="awf">${port(meta.party)}</div><h2>おかえり！</h2><div class="awt">${hh ? `${hh}時間` : ''}${m % 60 || !hh ? `${m % 60}分` : ''}</div>
    ${r.to > r.from ? `<div class="aws"><span>${stageLabel(Math.min(MAX_STAGE, r.from + 1))}</span><i></i><b>${stageLabel(Math.min(MAX_STAGE, r.to + 1))}</b></div>` : ''}
    <div class="awg"><span>${img('coin')}+${num(r.gold)}</span>${r.stones ? `<span><i class="stone"></i>+${num(r.stones)}</span>` : ''}</div>${got ? `<div class="awi">${got}</div>` : ''}<button class="btn primary" data-a="back">うけとる</button>`;
  openMenu(() => { curTab = ''; syncTabs(); show('away'); sfx('evolve', { vol: 0.5 }); });
}
function buildAway() {
  const el = h('<div id="away" class="screen veil"><div class="panel"></div></div>');
  el.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('[data-a=back]')) closeMenu(); });
  app.appendChild(el); screens.away = el;
}
export const isOnTitle = () => false;

// ------------------------------------------------------------------ characters
let selChar = meta.party;
function buildChars() {
  const el = h(`<div id="chars" class="screen veil"><div class="panel wide"><button class="close" data-a="back">×</button><h2>キャラクター</h2>
    <div class="split"><div class="cgrid"></div><div class="cdet"></div></div></div></div>`);
  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement; const a = t.closest<HTMLElement>('[data-a]')?.dataset.a;
    if (a === 'back') { closeMenu(); return; }
    const c = t.closest<HTMLElement>('[data-c]')?.dataset.c; if (c) { click(); selChar = c; renderChars(); return; }
    const cs = meta.chars[selChar];
    if (a === 'party' && cs) { click(); meta.party = selChar; save(); renderChars(); const id = selChar, slow = setTimeout(() => toast(`${CH[id].name}を よみこみ中…`), 350); useChar(id).finally(() => { clearTimeout(slow); if (meta.party === id) { takeEffect(); renderSkillBar(); } }); return; }
  });
  bindHover(el); app.appendChild(el); screens.chars = el;
}
const totalStats = (id: string) => fullStats(meta, id);
function renderChars() {
  const el = screens.chars; const grid = $('.cgrid', el); grid.innerHTML = '';
  const order: Rarity[] = ['SSR', 'SR', 'R'];
  for (const c of CHARS.filter((x) => meta.chars[x.id]).sort((a, b) => order.indexOf(a.rarity) - order.indexOf(b.rarity))) {
    const own = meta.chars[c.id];
    grid.appendChild(h(`<button class="ccard ${c.id === selChar ? 'sel' : ''} rb-${c.rarity}" data-c="${c.id}">${port(c.id)}${rar(c.rarity)}${c.id === meta.party ? '<span class="party">出撃中</span>' : ''}<b>${c.name}</b><small>${stars(own.star)}</small></button>`));
  }
  const c = CH[selChar], own = meta.chars[selChar]; const d = $('.cdet', el);
  const s = totalStats(selChar);
  d.innerHTML = `<div class="hero">${port(c.id, 'f')}<div class="info"><div class="rs">${rar(c.rarity)}${stars(own?.star ?? 0)}</div><div class="nm">${c.name}</div><div class="tt">${c.title}</div>
    <div class="sts"><div><span>HP</span><b>${num(s.hp)}</b></div><div><span>攻撃</span><b>${num(s.atk)}</b></div><div><span>防御</span><b>${num(s.def)}</b></div><div><span>CD短縮</span><b>${Math.round(s.cdr * 100)}%</b></div></div>
    <button class="btn small ${meta.party === c.id ? '' : 'primary'}" data-a="party" ${meta.party === c.id ? 'disabled' : ''}>${meta.party === c.id ? '出撃中' : 'このキャラで出撃'}</button>
    <div class="sigrow"><span class="skf">${img('g_' + c.id)}</span><p><small>固有スキル</small><b>${SIG[c.id].name}</b><span>${SIG[c.id].desc}</span></p></div>
    <div class="note">レア度が高いほど強い（R ×1.0／SR ×${RARITY_MUL.SR}／SSR ×${RARITY_MUL.SSR}）。武器は どのキャラでも使えます。</div></div></div>`;
  bindHover(el); chips();
}
function openChars() { selChar = meta.party; renderChars(); show('chars'); }

// ------------------------------------------------------------------ upgrades: a sheet under the field, one row per ability
/** Levels per tap; the switch can be changed back at any time. */
let step = 1;
const STEPS: [number, string][] = [[1, '×1'], [10, '×10'], [1e9, 'MAX']];
const share = (v: number) => `${(v * 100).toFixed(1)}%`;
/** The number a row shows, `plus` levels from now: her real attack and HP, the real chance to crit and so on, gear included. */
function upShow(id: UpId, plus = 0) {
  const s = fullStats(meta, meta.party, { ...meta.up, [id]: meta.up[id] + plus }), more = upVal(meta, id, plus) - upVal(meta, id), m = modsOf(meta);
  return id === 'atk' ? (s.atk < 1000 ? s.atk.toFixed(1) : num(s.atk)) : id === 'hp' ? num(s.hp) : share(id === 'crit' ? s.crit + more : (id === 'critd' ? 2 + m.critDmg : id === 'gold' ? 1 + m.gold : 1 + m[id]) + more);
}
function buildGrow() {
  const el = h(`<div id="grow" class="screen"><div class="gsheet"><div class="ghead"><div class="seg">${STEPS.map(([n, l]) => `<button data-n="${n}">${l}</button>`).join('')}</div><span class="chip">${img('coin')}<span class="hg">0</span></span><button class="close" data-a="back">×</button></div>
    <div class="grows">${UPS.map((u) => `<div class="grow" data-u="${u.id}" style="--c:${u.color}"><i class="gi"><img src="assets/ui/up/${u.id}.webp" alt="" draggable="false"><b></b></i><div class="gt"><b>${u.name}</b><span><em></em><i>➜</i><strong></strong></span></div><button class="gbuy"><small></small><span>${it2('coin')}<b></b></span></button></div>`).join('')}</div></div></div>`);
  // keep pressing to go on buying; a finger that scrolls the list buys nothing
  let hold: UpId | null = null, timer = 0, y0 = 0, bought = false;
  const buy = (id: UpId) => {
    const n = buyUp(meta, id, step), row = $(`[data-u=${id}]`, el); if (!n) { stop(); return false; }
    bought = true; sfx('levelup', { vol: 0.4, rate: 1.25, gap: 0.07 }); renderGrow(); row.classList.remove('hit'); void row.offsetWidth; row.classList.add('hit'); return true;
  };
  const stop = () => { clearTimeout(timer); if (hold && bought) { save(); applyStats(); renderProfile(); } hold = null; bought = false; };
  el.addEventListener('pointerdown', (e) => {
    const row = (e.target as HTMLElement).closest('.gbuy')?.closest<HTMLElement>('.grow'); if (!row) return; stop(); hold = row.dataset.u as UpId; y0 = e.clientY;
    const again = (ms: number) => { timer = window.setTimeout(() => { if (hold && buy(hold)) again(Math.max(55, ms * 0.85)); }, ms); }; again(380);
  });
  el.addEventListener('pointermove', (e) => { if (hold && !bought && Math.abs(e.clientY - y0) > 10) stop(); });
  for (const k of ['pointercancel', 'pointerleave']) el.addEventListener(k, stop);
  el.addEventListener('pointerup', () => { if (hold && !bought && !buy(hold)) nope(); stop(); });
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement; if (t === el || t.closest('[data-a=back]')) { closeMenu(); return; }
    const n = t.closest<HTMLElement>('[data-n]')?.dataset.n; if (n) { step = +n; sfx('toggle', { vol: 0.5 }); renderGrow(); }
    const row = t.closest('.gbuy')?.closest<HTMLElement>('.grow'); if (row && e.detail === 0 && buy(row.dataset.u as UpId)) { save(); applyStats(); renderProfile(); } // keyboard
  });
  app.appendChild(el); screens.grow = el;
}
function renderGrow() {
  const el = screens.grow; el.querySelectorAll<HTMLElement>('[data-n]').forEach((b) => b.classList.toggle('on', +b.dataset.n! === step));
  for (const u of UPS) {
    const row = $(`[data-u=${u.id}]`, el), lv = meta.up[u.id], max = lv >= u.max, p = upPlan(meta, u.id, step);
    row.classList.toggle('max', max); $('.gi b', row).textContent = max ? 'MAX' : `Lv.${lv.toLocaleString()}`; $('em', row).textContent = upShow(u.id); $('strong', row).textContent = max ? '' : upShow(u.id, Math.max(1, p.n));
    const b = $('.gbuy', row) as HTMLButtonElement; b.classList.toggle('off', !p.n); b.setAttribute('aria-label', `${UP[u.id].name}を強化`); $('small', b).textContent = p.n > 1 ? `+${p.n}` : ''; $('b', b).textContent = num(p.cost);
  }
  chips();
}
function openGrow() { step = 1; renderGrow(); $('.grows', screens.grow).scrollTop = 0; show('grow'); }

// ------------------------------------------------------------------ skills
let selSlot = 0;
let pick: WeaponId = 'star'; // the skill whose text is shown
let onSig = false; // the hero's own skill is shown instead
function buildSkills() {
  const el = h(`<div id="skills" class="screen veil"><div class="panel wide"><button class="close" data-a="back">×</button><h2>スキル</h2>
    <span class="chip gem"><i class="stone"></i><span class="hs">0</span></span><div class="loadout"></div><div class="skd"></div><div class="sgrid"></div></div></div>`);
  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement; const a = t.closest<HTMLElement>('[data-a]')?.dataset.a;
    if (a === 'back') { closeMenu(); return; }
    if (a === 'set') { setSkill(); return; }
    if (t.closest('[data-sg]')) { click(); buying = false; onSig = true; renderSkills(false); return; }
    const sl = t.closest<HTMLElement>('[data-sl]')?.dataset.sl;
    if (sl) { if (+sl >= meta.slots) return unlockSlot(); click(); buying = onSig = false; selSlot = +sl; if (meta.loadout[selSlot]) pick = meta.loadout[selSlot] as WeaponId; renderSkills(false); return; }
    const id = t.closest<HTMLElement>('[data-s]')?.dataset.s; if (!id) return;
    click(); buying = onSig = false; pick = id as WeaponId; renderSkills(false);
  });
  bindHover(el); app.appendChild(el); screens.skills = el;
}
/** Put the shown skill into the chosen slot (a skill already in another slot swaps places). */
function setSkill() {
  const at = meta.loadout.indexOf(pick); if (!meta.skills[pick] || at === selSlot) return nope();
  if (at >= 0) meta.loadout[at] = meta.loadout[selSlot];
  meta.loadout[selSlot] = pick; save(); sfx('select', { vol: 0.5 });
  const free = meta.loadout.findIndex((x, k) => !x && k < meta.slots); if (free >= 0) selSlot = free;
  takeEffect(); renderSkillBar();
  renderSkills();
}
/** A skill as a card: picture, gem in the colour of its rarity, name and stars on the picture. The name shrinks to stay on one line. */
const skCard = (id: WeaponId, text: boolean) => `<span class="skf">${img('w_' + id)}<i class="gem"></i>${text ? `<span class="skt"><b style="--n:${W[id].name.length}">${W[id].name}</b>${stars(meta.skills[id]?.star ?? 0)}</span>` : ''}</span>`;
function renderSkills(all = true) {
  const el = screens.skills;
  chips();
  const sg = SIG[meta.party];
  $('.loadout', el).innerHTML = `<button class="ski sig ${onSig ? 'sel' : ''}" data-sg="1" aria-label="固有スキル ${sg.name}"><span class="skf">${img('g_' + meta.party)}<span class="sgt">固有</span></span></button><i class="sksep"></i>` + SLOT_COST.map((cost, k) => {
    const next = k === meta.slots;
    if (k >= meta.slots) return `<button class="ski lock ${next ? 'next' : ''} ${next && meta.stones >= cost ? 'can' : ''}" data-sl="${k}" aria-label="スキル枠を追加 石${cost}"><span class="skf"><span class="ske">${next && buying ? '<b>もう一度<br>で追加</b>' : lockI}<span class="cost"><i class="stone"></i>${num(cost)}</span></span></span></button>`;
    const id = meta.loadout[k] as WeaponId; const sel = k === selSlot && !onSig ? 'sel' : '';
    return id ? `<button class="ski rb-${SK[id].rarity} ${sel}" data-sl="${k}" aria-label="${W[id].name}">${skCard(id, false)}</button>`
      : `<button class="ski none ${sel}" data-sl="${k}" aria-label="スキル枠${k + 1} からっぽ"><span class="skf"><span class="ske"><span class="plus">+</span></span></span></button>`;
  }).join('');
  const d = SK[pick], at = meta.loadout.indexOf(pick);
  $('.skd', el).innerHTML = `<p><strong>${rar(d.rarity)}${W[pick].name}</strong><span>${W[pick].desc}</span><em>CT ${d.cd}秒・効果 ${d.dur}秒</em></p><button class="skset ${at === selSlot ? 'off' : ''}" data-a="set">${at === selSlot ? 'セット中' : at >= 0 ? '入れかえ' : 'セット'}</button>`;
  if (onSig) $('.skd', el).innerHTML = `<p><strong>${sg.name}</strong><span>${sg.desc}</span><em>CT ${sg.cd}秒・${CH[meta.party].name}が +5、+10、+15で 強くなる</em></p>`;
  if (all) {
    const order: Rarity[] = ['SSR', 'SR', 'R'];
    $('.sgrid', el).innerHTML = SKILLS.filter((k) => meta.skills[k.id]).sort((a, b) => order.indexOf(a.rarity) - order.indexOf(b.rarity)).map((k) => `<button class="ski rb-${k.rarity}" data-s="${k.id}">${skCard(k.id, true)}</button>`).join('');
  }
  for (const b of el.querySelectorAll<HTMLElement>('.sgrid .ski')) b.classList.toggle('sel', !onSig && b.dataset.s === pick);
  bindHover(el);
}
/** Buy the next skill slot with stones (always in order). */
let buying = false;
function unlockSlot() {
  const cost = SLOT_COST[meta.slots]; if (cost == null) return;
  if (meta.stones < cost) { toast(`石が足りません（あと ${num(cost - meta.stones)}）`); return nope(); }
  // spending stones takes a second tap
  if (!buying) { buying = true; click(); renderSkills(); return; }
  buying = false; meta.stones -= cost; meta.slots++; selSlot = meta.slots - 1; save(); sfx('evolve', { vol: 0.5 }); toast(`スキル枠が ${meta.slots} つになった！`); renderSkills();
}
function openSkills() { selSlot = 0; buying = false; pick = (meta.loadout.find((x) => x) || 'star') as WeaponId; selSlot = Math.max(0, meta.loadout.indexOf(pick)); renderSkills(); show('skills'); $('.sgrid', screens.skills).scrollTop = 0; }

// ------------------------------------------------------------------ gacha
type Banner = 'char' | 'skill' | 'arm';
let gTab: Banner = 'char';
/** The three banners: what is in them, how a thing is called and shown, and the SSRs on the key visual (the first stands in the middle). */
const BAN: Record<Banner, { title: string; list: { id: string; rarity: Rarity }[]; name: (id: string) => string; pic: (id: string) => string; top: string[]; more: string }> = {
  char: { title: '暁の英雄たち', list: CHARS, name: (id) => CH[id].name, pic: (id) => port(id), top: ['nox', 'aoi', 'lumina'], more: `同じものが出るたびに +1 強くなります（最大+${MAX_STAR}` },
  skill: { title: '星界の秘術', list: SKILLS, name: (id) => W[id as WeaponId].name, pic: (id) => img('w_' + id), top: ['hole', 'laser', 'meteor'], more: `同じものが出るたびに +1 強くなります（最大+${MAX_STAR}` },
  arm: { title: '伝説の剣', list: ARMS.map((a) => ({ id: a.id, rarity: a.rar })), name: (id) => ARM[id].name, pic: aimg, top: ['e53f00', 'f12a0a', '4bba1d'], more: `同じものが出るたびに +1 強くなります（最大+${MAX_STAR}` },
};
const pct = (x: number) => `${+(x * 100).toFixed(2)}%`;
/** Everything in the banner with its odds. */
function rateSheet() {
  const B = BAN[gTab];
  $('.gv-sheet', screens.gacha).innerHTML = `<div class="gv-rates"><h3>提供割合・一覧</h3><div class="in">${RATES.map(([r, p]) => { const l = B.list.filter((x) => x.rarity === r); return `<section><p>${rar(r)}<b>${pct(p)}</b><small>1つあたり ${pct(p / l.length)}</small></p><div>${l.map((x) => `<span>${B.pic(x.id)}<small>${B.name(x.id)}</small></span>`).join('')}</div></section>`; }).join('')}<small class="nt">1回ずつ引いても 10回まとめて引いても、確率は同じです。${B.more}、そのあとはゴールドに変わります）。</small></div><button data-a="shut">とじる</button></div>`;
}
function buildGacha() {
  const el = h(`<div id="gacha" class="screen"><div class="gv">
    <div class="gv-art"></div>
    <div class="gv-top"><span class="gv-st"><i class="stone"></i><span class="hs">0</span></span><button class="close" data-a="back">×</button></div>
    <div class="gtabs"><button data-t="char">${port(BAN.char.top[0])}<b>キャラ</b></button><button data-t="skill">${img('w_' + BAN.skill.top[0])}<b>スキル</b></button><button data-t="arm">${aimg(BAN.arm.top[0])}<b>武器</b></button></div>
    <div class="gv-low"><div class="gban"></div>
      <div class="gv-buy"><button data-a="p1"><b>1回</b><span><i class="stone"></i>${num(PULL1)}</span></button><button class="ten" data-a="p10"><b>10回</b><span><i class="stone"></i>${num(PULL10)}</span></button></div>
      <div class="gv-foot"><button data-a="list">提供割合・一覧</button><button data-a="try1">演出を見る（無料）</button></div></div>
    </div><div class="gv-sheet"></div><div class="gres"></div></div>`);
  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement; const a = t.closest<HTMLElement>('[data-a]')?.dataset.a;
    if (a === 'back') { closeMenu(); return; }
    const tb = t.closest<HTMLElement>('[data-t]')?.dataset.t as any; if (tb) { click(); gTab = tb; renderGacha(); return; }
    if (a === 'try1') { tryShow(); return; }
    if (a === 'list') { click(); rateSheet(); return; }
    if (a === 'shut' || t.classList.contains('gv-sheet')) { click(); $('.gv-sheet', el).innerHTML = ''; return; }
    if (a === 'p1' || a === 'p10') pull(a === 'p1' ? 1 : 10);
    if (a === 'ok') { $('.gres', el).innerHTML = ''; renderGacha(); }
  });
  bindHover(el); app.appendChild(el); screens.gacha = el;
}
function renderGacha() {
  const el = screens.gacha; chips();
  el.querySelectorAll<HTMLElement>('.gtabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === gTab));
  const B = BAN[gTab]; $('.gv', el).className = `gv ${gTab}`; $('.gv-sheet', el).innerHTML = '';
  const sp = Array.from({ length: 12 }, (_, i) => `<i class="gsp" style="background-image:${cssUrl(SPARKS)};left:${6 + (i * 37) % 90}%;top:${5 + (i * 53) % 62}%;--s:${3 + (i * 7) % 6}cqw;animation-delay:${((i * 0.43) % 2.6).toFixed(2)}s"></i>`).join('');
  const show1 = (id: string, i: number) => (gTab === 'char' ? `<div class="gv-h h${i}"><img src="assets/chars/${id}_k.webp" alt="" draggable="false"></div>` : gTab === 'skill' ? `<div class="gv-s h${i}"><div>${B.pic(id)}</div></div>` : `<div class="gv-w h${i}">${B.pic(id)}</div>`);
  $('.gv-art', el).innerHTML = `<div class="gv-sky"></div><div class="gv-halo"></div>${B.top.map(show1).join('')}<div class="gv-mist"></div>${sp}`;
  $('.gban', el).innerHTML = `<i class="gcrest"></i><div class="gv-name">${B.title}</div><div class="gv-pick">${B.top.map((id) => `<span>${rar('SSR')}${B.name(id)}</span>`).join('')}</div>`;
  affordable();
}
function affordable() { const el = screens.gacha; $('[data-a=p1]', el).toggleAttribute('disabled', meta.stones < PULL1); $('[data-a=p10]', el).toggleAttribute('disabled', meta.stones < PULL10); }
function pull(n: number) {
  const cost = n === 1 ? PULL1 : PULL10; if (meta.stones < cost) return nope();
  meta.stones -= cost; meta.pulls += n;
  const out: Got[] = [];
  for (let k = 0; k < n; k++) {
    const r = rollRarity();
    if (gTab === 'arm') { const l = BAN.arm.list.filter((a) => a.rarity === r), g = gainArm(meta, l[(Math.random() * l.length) | 0].id, goldScale(meta.cleared)); out.push({ ...g, r, star: meta.arms[g.id].star }); continue; }
    if (gTab === 'char') {
      const pool = CHARS.filter((c) => c.rarity === r); const c = pool[(Math.random() * pool.length) | 0];
      const o = meta.chars[c.id]; let gold = 0;
      if (!o) meta.chars[c.id] = { star: 0 }; else if (o.star < MAX_STAR) o.star++; else { gold = Math.round((r === 'SSR' ? 1600 : r === 'SR' ? 600 : 200) * goldScale(meta.cleared)); meta.gold += gold; }
      out.push({ id: c.id, r, isNew: !o, star: meta.chars[c.id].star, gold });
    } else {
      const pool = SKILLS.filter((s) => s.rarity === r); const s = pool[(Math.random() * pool.length) | 0];
      const o = meta.skills[s.id]; let gold = 0;
      if (!o) meta.skills[s.id] = { star: 0 }; else if (o.star < MAX_STAR) o.star++; else { gold = Math.round((r === 'SSR' ? 1600 : r === 'SR' ? 600 : 200) * goldScale(meta.cleared)); meta.gold += gold; }
      out.push({ id: s.id, r, isNew: !o, star: meta.skills[s.id].star, gold });
    }
  }
  save(); takeArm(); renderGacha(); present(out);
}
interface Got { id: string; r: Rarity; isNew: boolean; star: number; gold: number; note?: string }
/** The plus it has now, or the gold a surplus copy turned into. */
const spare = (g: GotArm) => (g.gold ? `+${num(g.gold)}G` : `+${meta.arms[g.id].star}`);
/** The show, then a cut-in for a single pull, and for everything new or SSR in a pull of ten, then the list. */
function present(out: Got[], trial = false) {
  const B = BAN[gTab], el = screens.gacha, res = $('.gres', el), n = out.length;
  const note = (o: Got) => (trial ? 'おためし' : o.note ? o.note : o.gold ? `+${num(o.gold)}G` : `+${o.star}`);
  const card = (o: Got): Card => (gTab === 'arm' ? { r: o.r, name: ARM[o.id].name, sub: '武器', line: armSay(o.id, 0).join('　'), img: icons['a_' + o.id], skill: false, arm: true, isNew: o.isNew, note: note(o) } : gTab === 'char' ? { r: o.r, name: CH[o.id].name, sub: CH[o.id].title, line: CH[o.id].line, img: `assets/chars/${o.id}_c.webp`, skill: false, isNew: o.isNew, note: note(o) } : { r: o.r, name: W[o.id as WeaponId].name, sub: 'スキル', line: '', img: icons['w_' + o.id], skill: true, isNew: o.isNew, note: note(o) });
  const seen = new Set<string>(), cuts = n === 1 ? out : out.filter((o) => (o.isNew || o.r === 'SSR') && !seen.has(o.id) && seen.add(o.id)).sort((a, b) => RAR.indexOf(b.r) - RAR.indexOf(a.r));
  playGacha(out.map((o) => o.r), cuts.map(card), () => {
    const best = out.some((o) => o.r === 'SSR') ? 'SSR' : out.some((o) => o.r === 'SR') ? 'SR' : 'R';
    res.innerHTML = `<div class="gpop rb-${best}"><div class="ghalo"></div><div class="glist2 n${n}">${out.map((o, i) => `<div class="gc rb-${o.r}" style="animation-delay:${i * 0.05}s">${B.pic(o.id)}${rar(o.r)}<b>${B.name(o.id)}</b><small>${o.isNew ? '<em>NEW!</em>' : note(o)}</small></div>`).join('')}</div>${trial ? '<div class="gnote">これは演出のおためしです（もらえません）</div>' : ''}<button class="btn primary" data-a="ok" style="animation-delay:${0.2 + n * 0.05}s">OK</button></div>`;
    sfx('select', { vol: 0.4 });
  });
}
const RAR: Rarity[] = ['SSR', 'SR', 'R'];
/** Free preview of the chosen show with made-up results. */
let tries = 0;
function tryShow() {
  const r = RAR[tries++ % 3], p = BAN[gTab].list.filter((c) => c.rarity === r);
  present([{ id: p[(Math.random() * p.length) | 0].id, r, isNew: false, star: 0, gold: 0 }], true);
}
function openGacha() { gachaNeeds(); armPics(1).catch(() => {}); renderGacha(); $('.gres', screens.gacha).innerHTML = ''; show('gacha'); }

// ------------------------------------------------------------------ equipment (one set for the whole account)
const RORD = ['SSR', 'SR', 'R', 'N'];
/** The screen has two halves: weapons and equipment. */
let gearTab: 'arm' | 'item' = 'arm', selArm = '';
function buildGear() {
  const el = h(`<div id="gear" class="screen veil"><div class="panel wide"><button class="close" data-a="back">×</button><div class="seg"><button data-g="arm">武器</button><button data-g="item">そうび</button></div>
    <div class="garms"><div class="adet"></div><div class="agrid"></div></div>
    <div class="gitems"><div class="ihead"><b>持っているだけで ぜんぶ発動！</b><small></small></div><div class="igrid"></div></div></div></div>`);
  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement, a = t.closest<HTMLElement>('[data-a]')?.dataset.a; if (a === 'back') { closeMenu(); return; }
    const g = t.closest<HTMLElement>('[data-g]')?.dataset.g; if (g) { click(); gearTab = g as typeof gearTab; renderGear(); return; }
    const r = t.closest<HTMLElement>('[data-r]')?.dataset.r; if (r) { click(); selArm = r; renderGear(); return; }
    if (a === 'take') { meta.arm = selArm; save(); applyStats(); takeArm(); renderProfile(); sfx('select', { vol: 0.5 }); renderGear(); return; }
  });
  bindHover(el); app.appendChild(el); screens.gear = el;
}
function renderArms() {
  const el = screens.gear, use = armOf(meta), d = ARM[selArm], o = meta.arms[selArm];
  $('.adet', el).innerHTML = `<div class="ap rb-${d.rar}">${aimg(selArm)}</div><div class="ai"><div>${rar(d.rar)}${stars(o.star)}</div><b>${d.name}</b><p>${[`攻撃 +${+(armMods(selArm, o.star).atk! * 100).toFixed(1)}%`, ...armSay(selArm, o.star)].map((t) => `<span>${t}</span>`).join('')}</p>
    <div class="ab"><button class="btn small ${selArm === use ? '' : 'primary'}" data-a="take" ${selArm === use ? 'disabled' : ''}>${selArm === use ? '装備中' : '装備する'}</button></div></div>`;
  $('.agrid', el).innerHTML = ARMS.filter((a) => meta.arms[a.id]).sort((a, b) => RORD.indexOf(a.rar) - RORD.indexOf(b.rar) || meta.arms[b.id].star - meta.arms[a.id].star).map((a) => {
    const w = meta.arms[a.id];
    return `<button class="acard rb-${a.rar} ${a.id === selArm ? 'sel' : ''}" data-r="${a.id}" aria-label="${a.name}">${aimg(a.id)}${rar(a.rar)}${a.id === use ? '<i class="wn">装備中</i>' : ''}${stars(w.star)}</button>`;
  }).join('');
}
function renderGear() {
  const el = screens.gear; chips(); el.querySelectorAll<HTMLElement>('.seg button').forEach((b) => b.classList.toggle('on', b.dataset.g === gearTab)); $('.garms', el).hidden = gearTab !== 'arm'; $('.gitems', el).hidden = gearTab !== 'item';
  if (gearTab === 'arm') { renderArms(); bindHover(el); return; }
  $('.ihead small', el).textContent = `ステージクリアで たまにドロップ（${Math.round(DROP * 100)}%／x-10 は ${Math.round(DROP_CHAPTER * 100)}%）`;
  $('.igrid', el).innerHTML = ITEMS.filter((d) => meta.bag.includes(d.id)).sort((a, b) => RORD.indexOf(a.rar) - RORD.indexOf(b.rar)).map((d) => `<div class="icard rb-${d.rar}">${img('i_' + d.id)}<span>${rar(d.rar)}<b>${d.name}</b><small>${d.text}</small></span></div>`).join('');
  bindHover(el);
}
function openGear() { armPics().catch(() => {}); selArm = armOf(meta); renderGear(); show('gear'); }

// ------------------------------------------------------------------ battle HUD (portrait layout)
let hud: HTMLElement; let tabbar: HTMLElement;
const uimg = (k: string) => `<img src="assets/ui/k_${k}.png" alt="" draggable="false">`;
function buildHud() {
  hud = h(`<div id="hud">
    <div class="topbar">
      <button class="prof" data-a="menu" aria-label="メニュー"><span class="pf"><img class="face"><i class="ph gear"></i></span><span class="pi"><span class="pn"></span><span class="pw">${img('ui_power')}<b></b></span></span></button>
      <div class="cur"><span class="chip">${img('coin')}<span class="hg">0</span></span><span class="chip gem">${img('ui_stone')}<span class="hs">0</span></span></div>
    </div>
    <div class="stagebar"><div class="sname"><b class="sn"></b><span class="st"></span><span class="rp"></span></div>
      <div class="quota"><div class="q"><div class="f"></div><span></span></div></div>
      <div class="boss"><div class="n"></div><div class="b"><div class="f"></div></div></div></div>
    <div class="lcol"><button class="exb" data-a="news"><img src="assets/ui/tab/news.webp" alt="" draggable="false"><b>お知らせ</b><em></em></button><button class="exb" data-a="gift"><img src="assets/ui/tab/gift.webp" alt="" draggable="false"><b>プレゼント</b><em></em></button><button class="exb" data-a="expe"><img src="assets/ui/tab/expe.webp" alt="" draggable="false"><b>遠征</b><i class="bar"><i></i></i></button><div class="exr"></div></div>
    <div class="rcol"><button class="rb spd" data-a="spd">${uimg('fastForward')}<span>×1</span></button><button class="rb" data-a="rest" aria-label="省電力"><i class="ph leaf"></i></button></div>
    <div class="bottom">
      <button class="mission" data-a="mission"><span class="mi">${img('ui_mission')}</span><span class="mt"><small></small><b></b><em></em></span><span class="mr">${img('ui_stone')}<b></b></span></button>
      <div class="skillbar"></div>
      <div class="ctrl"><button class="tg auto" data-a="auto"><i class="ph auto"></i>自動スキル</button></div>
    </div>
    <div class="phpbar"><div class="f"></div></div><div class="dodge"><div class="f"></div></div>
  </div>`);
  const tab = (m: string, icon: string, label: string, cls = '') => `<button data-m="${m}" class="${cls}"><i class="pl"></i><img src="assets/ui/tab/${icon}.webp" alt="" draggable="false"><b>${label}</b></button>`;
  tabbar = h(`<nav class="tabbar">${tab('grow', 'grow', '強化')}${tab('chars', 'char', 'キャラ')}${tab('gacha', 'gacha', 'ガチャ', 'center')}${tab('skills', 'skill', 'スキル')}${tab('gear', 'gear', 'そうび')}</nav>`);
  hud.addEventListener('pointerdown', (e) => {
    const t = e.target as HTMLElement;
    const k = t.closest<HTMLElement>('[data-k]')?.dataset.k; if (k != null) { e.preventDefault(); if (!(+k < 0 ? castSig() : castSkill(+k))) sfx('back', { vol: 0.25 }); return; }
    if (t.closest('[data-empty]')) { e.preventDefault(); click(); openTab('skills'); return; }
    const a = t.closest<HTMLElement>('[data-a]')?.dataset.a; if (!a) return; unlock(); resumeMusic();
    if (a === 'auto') { settings.auto = !settings.auto; save(); syncToggles(); sfx('toggle', { vol: 0.5 }); }
    if (a === 'spd') { if (G.exp) settings.expSpeed = ({ 1: 2, 2: 5 } as Record<number, number>)[runSpeed()] ?? 1; else settings.speed = settings.speed === 1 ? 2 : 1; save(); syncToggles(); sfx('toggle', { vol: 0.5 }); }
    if (a === 'menu') { e.preventDefault(); openPause(); }
    if (a === 'rest') { e.preventDefault(); enterRest(); }
    if (a === 'expe') { e.preventDefault(); click(); if (meta.cleared < EXP_OPEN) toast(`ステージ ${stageLabel(EXP_OPEN)} クリアで開放`); else if (meta.exp && !G.exp && tripDone(meta.exp)) endExpedition(); else openMenu(openExpe); }
    if (a === 'gift') { e.preventDefault(); click(); openMenu(openGifts); }
    if (a === 'news') { e.preventDefault(); click(); openMenu(openNews); }
    if (a === 'mission') { e.preventDefault(); if (missionDone()) claimMission(); else { click(); openTab('mission'); } }
  });
  tabbar.addEventListener('click', (e) => {
    const m = (e.target as HTMLElement).closest<HTMLElement>('[data-m]')?.dataset.m; if (!m) return; unlock(); resumeMusic();
    if (curTab === m) { closeMenu(); return; }
    click(); openTab(m);
  });
  app.appendChild(hud); app.appendChild(tabbar);
}
let curTab = '';
const TAB_OPEN: Record<string, () => void> = { grow: () => openGrow(), chars: () => openChars(), skills: () => openSkills(), gacha: () => openGacha(), gear: () => openGear(), mission: () => openMissions() };
function openTab(m: string) { openMenu(TAB_OPEN[m]); curTab = m; syncTabs(); }
function syncTabs() { tabbar.querySelectorAll<HTMLElement>('[data-m]').forEach((b) => b.classList.toggle('on', b.dataset.m === curTab)); }
function syncToggles() { $('.tg.auto', hud).classList.toggle('on', settings.auto); const s = $('.rb.spd', hud); const v = runSpeed(); $('span', s).textContent = `×${v}`; s.classList.toggle('on', v > 1); s.classList.toggle('max', v > 2); }
const partyPower = () => combatPower(totalStats(meta.party), (meta.loadout as WeaponId[]).filter((id) => id && meta.skills[id]).map((id) => ({ id, star: meta.skills[id].star })), meta);
function renderProfile() {
  ($('.face', hud) as HTMLImageElement).src = `assets/chars/${meta.party}_b.webp`;
  $('.pn', hud).textContent = meta.name; $('.pw b', hud).textContent = num(partyPower());
  chips(); renderMission(); renderRec(); renderMail();
}
/** Recommended power next to the stage name; red while she is below it. */
function renderRec() { const p = (G.exp ? floorDef(G.exp.floor) : stage(G.stage)).power, e = $('.rp', hud); e.textContent = `推奨 ${num(p)}`; e.classList.toggle('low', partyPower() < p); }
function renderSkillBar() {
  const bar = $('.skillbar', hud);
  const slots: string[] = !G.sig ? [] : [`<button class="sk sig" data-k="-1"><span class="hex"></span><span class="ring"></span>${img('g_' + G.sig.id)}<span class="cdn"></span></button><i class="sksep"></i>`];
  G.skills.forEach((s, k) => slots.push( `<button class="sk" data-k="${k}"><span class="hex"></span><span class="ring"></span>${img('w_' + s.id)}<span class="cdn"></span></button>`));
  for (let k = G.skills.length; k < MAX_SLOTS; k++) slots.push(`<button class="sk empty ${k >= meta.slots ? 'lock' : ''}" data-empty="1"><span class="hex"></span>${k >= meta.slots ? lockI : '<span class="plus">+</span>'}</button>`);
  bar.innerHTML = slots.join('');
  $('.sname .sn', hud).textContent = G.exp ? `第${G.exp.floor}層` : stageLabel(G.stage); $('.sname .st', hud).textContent = (G.exp ? floorDef(G.exp.floor) : stage(G.stage)).theme.name; renderRec(); renderExb();
  renderProfile();
}
// ---- missions
const missionDone = () => { const m = mission(meta.mission); return m.cur(meta) >= m.goal; };
function renderMission() {
  const m = mission(meta.mission); const c = Math.min(m.goal, m.cur(meta)); const el = $('.mission', hud);
  $('small', el).textContent = `ミッション ${meta.mission + 1}`; $('.mt b', el).textContent = m.text; $('.mt em', el).textContent = c >= m.goal ? 'タップで受け取り！' : `(${num(c)}/${num(m.goal)})`;
  $('.mr b', el).textContent = String(m.reward); el.classList.toggle('done', c >= m.goal);
}
function claimMission() {
  const m = mission(meta.mission); if (m.cur(meta) < m.goal) return;
  meta.stones += m.reward; meta.mission++; save(); sfx('evolve', { vol: 0.5 }); toast(`ミッション達成！ 石 +${m.reward}`); renderMission(); chips();
  if (screens.mission?.classList.contains('show')) renderMissions();
}
function buildMissions() {
  const el = h(`<div id="mission" class="screen veil tabbed"><div class="panel"><button class="close" data-a="back">×</button><h2>ミッション</h2><div class="mlist"></div><div class="hint small">ミッションは1つずつ順番に進みます。達成したらタップで石を受け取れます。</div></div></div>`);
  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement; if (t.closest('[data-a=back]')) { closeMenu(); return; }
    if (t.closest('[data-a=claim]')) claimMission();
  });
  bindHover(el); app.appendChild(el); screens.mission = el;
}
function renderMissions() {
  const rows: string[] = [];
  for (let i = meta.mission; i < meta.mission + 6; i++) {
    const m = mission(i); const c = Math.min(m.goal, m.cur(meta)); const cur = i === meta.mission; const done = cur && c >= m.goal;
    rows.push(`<div class="mrow ${cur ? 'cur' : 'next'} ${done ? 'done' : ''}">${img('ui_mission')}<div><small>ミッション ${i + 1}</small><b>${m.text}</b>${cur ? `<div class="mbar"><div style="width:${(c / m.goal) * 100}%"></div><span>${num(c)}/${num(m.goal)}</span></div>` : ''}</div><span class="mrw">${img('ui_stone')}${m.reward}</span>${done ? '<button class="btn primary" data-a="claim">受け取る</button>' : ''}</div>`);
  }
  $('.mlist', screens.mission).innerHTML = rows.join('');
}
function openMissions() { renderMissions(); show('mission'); }
// ---- presents and news
function renderMail() {
  for (const [a, n] of [['gift', giftsLeft(meta).length], ['news', newsLeft(meta)]] as const) { const e = $(`[data-a=${a}] em`, hud); e.textContent = n ? String(n) : ''; e.hidden = !n; }
}
function buildMail() {
  const el = h(`<div id="gift" class="screen veil"><div class="panel"><button class="close" data-a="back">×</button><h2>プレゼント</h2><div class="mlist"></div><div class="row"><button class="btn primary" data-a="all">まとめて うけとる</button></div></div></div>`);
  el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a]'); if (!b) return; if (b.dataset.a === 'back') { closeMenu(); return; }
    let st = 0, go = 0; for (const id of b.dataset.a === 'all' ? giftsLeft(meta).map((g) => g.id) : [b.dataset.id!]) { const g = takeGift(meta, id); st += g?.stones ?? 0; go += g?.gold ?? 0; }
    if (!st && !go) return; save(); sfx('evolve', { vol: 0.5 }); toast([st && `石 +${num(st)}`, go && `ゴールド +${num(go)}`].filter(Boolean).join('　')); chips(); renderMail(); renderGifts();
  });
  const nw = h(`<div id="news" class="screen veil"><div class="panel"><button class="close" data-a="back">×</button><h2>お知らせ</h2><div class="mlist"></div></div></div>`);
  nw.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('[data-a=back]')) closeMenu(); });
  for (const x of [el, nw]) { bindHover(x); app.appendChild(x); } screens.gift = el; screens.news = nw;
}
function renderGifts() {
  const l = giftsLeft(meta); $('.row', screens.gift).hidden = l.length < 2;
  $('.mlist', screens.gift).innerHTML = l.map((g) => `<div class="mrow"><img src="assets/ui/tab/gift.webp" alt=""><div><b>${g.title}</b><span class="gw">${g.stones ? `<span>${img('ui_stone')}${num(g.stones)}</span>` : ''}${g.gold ? `<span>${img('coin')}${num(g.gold)}</span>` : ''}</span></div><button class="btn primary" data-a="take" data-id="${g.id}">うけとる</button></div>`).join('') || '<p class="none">プレゼントは ありません</p>';
}
function openGifts() { renderGifts(); show('gift'); }
function openNews() {
  $('.mlist', screens.news).innerHTML = NEWS.map((x) => `<div class="nrow"><small>${x.date}${x.n > meta.news ? '<i>NEW</i>' : ''}</small><b>${x.title}</b><p>${x.text}</p></div>`).join('');
  meta.news = Math.max(meta.news, NEWS[0].n); save(); renderMail(); show('news');
}
// ---- player name
function buildName() {
  const el = h(`<div id="name" class="screen veil"><div class="panel"><button class="close" data-a="back">×</button><h2>プレイヤー名</h2>
    <input class="nameinp" maxlength="10" spellcheck="false" autocomplete="off"><div class="row"><button class="btn primary" data-a="ok">けってい</button></div></div></div>`);
  const inp = $('input', el) as HTMLInputElement;
  const done = (ok: boolean) => { if (ok) { const v = inp.value.trim(); if (v) { meta.name = v; save(); } } renderProfile(); renderMenu(); show('pause'); };
  el.addEventListener('click', (e) => { const a = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')?.dataset.a; if (a === 'back') done(false); if (a === 'ok') done(true); });
  inp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') done(true); });
  app.appendChild(el); screens.name = el;
}
function openName() { const inp = $('#name input') as HTMLInputElement; inp.value = meta.name; show('name'); setTimeout(() => inp.focus(), 50); }

let bossName: string | null = null;
const _pv = new THREE.Vector3();
function updateHud() {
  if (!hud) return;
  const hp = Math.max(0, G.hp) / G.stats.maxHp * 100;
  const q = $('.quota', hud); q.style.display = G.bossOut ? 'none' : 'block';
  $('.quota .f', hud).style.width = `${Math.min(100, (G.kills / G.quota) * 100)}%`; $('.quota span', hud).textContent = `${G.exp && G.exp.floor % 5 ? 'つぎの層' : 'ボス'}まで あと ${Math.max(0, G.quota - G.kills)} 体`;
  _pv.set(G.player.pos.x, -0.05, G.player.pos.z).project(camera);
  const ph = $('.phpbar', hud); ph.style.left = `${(_pv.x * 0.5 + 0.5) * frame.w / frame.z}px`; ph.style.top = `${(-_pv.y * 0.5 + 0.5) * frame.h / frame.z + 6}px`;
  ph.style.display = G.state === 'play' || G.state === 'intro' ? 'block' : 'none'; $('.f', ph).style.width = `${hp}%`; ph.classList.toggle('shield', G.barrier > 0);
  const dg = $('.dodge', hud); dg.style.left = ph.style.left; dg.style.top = `${parseFloat(ph.style.top) + 9}px`; dg.style.display = ph.style.display; dg.classList.toggle('full', G.dodgeT <= 0); $('.f', dg).style.width = `${(1 - G.dodgeT / G.dodgeCd) * 100}%`;
  if (bossName) {
    let hpSum = 0, maxSum = 0; for (let i = 0; i < enemies.n; i++) if (enemies.alive[i] && enemies.boss[i]) { hpSum += Math.max(0, enemies.hp[i]); maxSum += enemies.maxHp[i]; }
    $('.boss .f', hud).style.width = `${maxSum ? (hpSum / maxSum) * 100 : 0}%`;
  }
  const btns = hud.querySelectorAll<HTMLElement>('.sk');
  [G.sig, ...G.skills].forEach((s, k) => {
    if (!s) return; const b = btns[k]; if (!b || b.dataset.k == null) return; const ready = s.cd <= 0; const act = s.slot.active > 0;
    b.classList.toggle('ready', ready && !act); b.classList.toggle('act', act);
    const f = act ? s.slot.active / (s.dur * (1 + G.mods.dur)) : s.cd / (s.cdMax * G.stats.cd);
    ($('.ring', b)).style.background = act ? `conic-gradient(rgba(255,226,122,.55) ${f * 360}deg, rgba(0,0,0,0) 0)` : ready ? '' : `conic-gradient(rgba(40,14,40,.62) ${f * 360}deg, rgba(0,0,0,0) 0)`;
    $('.cdn', b).textContent = !ready && !act ? String(Math.ceil(s.cd)) : '';
  });
  if ((G.real * 4 | 0) !== mTick) {
    mTick = G.real * 4 | 0; renderMission();
    if (screens.pause.classList.contains('show')) renderMenu();
    if (screens.mission.classList.contains('show') && !$('#mission [data-a=claim]')) renderMissions(); // (a button must not be swapped under the finger)
  }
}
let mTick = 0;

// ------------------------------------------------------------------ pause
function buildPause() {
  const el = h(`<div id="pause" class="screen veil"><div class="panel"><button class="pname" data-a="name"><b></b><i class="ph pen"></i></button><div class="stat-list"></div>
    <div class="pmenu"><button class="btn" data-a="settings"><i class="ph gear"></i>せってい</button><button class="btn" data-a="credits"><i class="ph info"></i>クレジット</button><button class="btn" data-a="quit"><i class="ph redo"></i><span></span></button><button class="btn primary" data-a="resume">とじる</button></div></div></div>`);
  el.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')?.dataset.a; if (!a) return; click();
    if (a === 'resume') closePause(); if (a === 'settings') openSettings('pause'); if (a === 'credits') show('credits'); if (a === 'name') openName();
    if (a === 'quit') { show(''); musicDuck(1); if (G.exp) endExpedition(); else if (G.state === 'play') giveUp(); else goStage(G.stage); }
  });
  bindHover(el); app.appendChild(el); screens.pause = el;
}
export function openPause() {
  if (menuOpen()) return; musicDuck(0.5); clearSticks(); sfx('toggle', { vol: 0.4 }); renderMenu(); show('pause');
}
/** The menu behind her picture: name, numbers, and everything that is not the fight. */
function renderMenu() {
  const s = G.stats; $('.pname b', screens.pause).textContent = meta.name;
  $('.stat-list', screens.pause).innerHTML = [['ステージ', G.exp ? `遠征 第${G.exp.floor}層` : stageLabel(G.stage)], ['たおした数', `${G.kills} / ${G.quota}`], ['HP', `${num(Math.ceil(G.hp))} / ${num(s.maxHp)}`], ['攻撃', num(s.atk)], ['防御', s.def], ['通常攻撃ダメージ', num(Math.round(G.basicDmg))],
    ...(G.sig ? [[SIG[G.sig.id].name, `${num(Math.round(G.sig.slot.dmgDone))}`]] : []), ...G.weapons.map((w) => [W[w.id].name, `${num(Math.round(w.dmgDone))}`])].map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
  $('[data-a=quit] span', screens.pause).textContent = G.exp ? '遠征から帰る' : 'やりなおす';
}
function closePause() { show(''); musicDuck(1); then(); }

// ------------------------------------------------------------------ stage result (no screen: a card, then the next stage starts by itself)
ui.results = (win, r: Rewards) => {
  chips(); sfx(win ? 'evolve' : 'back', { vol: 0.5 });
  const drop = r.item && !r.item.dup ? IT[r.item.id].name : r.arm ? ARM[r.arm.id].name : ''; freshen(!!drop);
  if (menuOpen() && !screens.grow.classList.contains('show')) { if (drop) toast(`${drop} を手に入れた！`); return; } // no card on top of a menu
const it = r.item && IT[r.item.id], g = it ? `<div class="gdrop">そうびドロップ！</div><div class="gitem rb-${it.rar}">${img('i_' + it.id)}<div><b>${it.name}</b><small>${rar(it.rar)} ${r.item!.dup ? `もっているので ゴールド +${num(r.item!.gold)}` : it.text}</small></div>${r.item!.dup ? '' : '<span class="by">NEW!</span>'}</div>` : '';
  const w = r.arm && ARM[r.arm.id], ga = w ? `<div class="gdrop">武器ドロップ！</div><div class="gitem rb-${w.rar}">${aimg(w.id)}<div><b>${w.name}</b><small>${rar(w.rar)} ${r.arm!.isNew ? armSay(w.id, 0).join('　') : spare(r.arm!)}</small></div>${r.arm!.isNew ? '<span class="by">NEW!</span>' : ''}</div>` : '';
  const el = h(win
    ? `<div class="clearcard"><div class="ct">STAGE ${stageLabel(r.stage)} クリア！</div><div class="cr"><span>${img('coin')}+${num(r.gold)}</span><span><i class="stone"></i>+${r.stones}${r.first ? '<small>初回</small>' : ''}</span></div>${ga}${g}<div class="cn">${r.stage >= MAX_STAGE ? 'さいごのステージを クリア！ おめでとう！' : `つぎ：STAGE ${stageLabel(r.stage + 1)}　${stage(r.stage + 1).theme.name}`}</div></div>`
    : `<div class="clearcard lose"><div class="ct">まけちゃった…</div><div class="cr"><span>${img('coin')}+${num(r.gold)}</span></div><div class="cp">戦力 <b>${num(partyPower())}</b> ／ 推奨 ${num(stage(r.stage).power)}</div><button class="btn primary" data-go="grow">強化する</button><button class="btn" data-go="gear">そうびを見直す</button><div class="cn">そのままだと もういちど挑戦します</div></div>`);
  el.addEventListener('click', (e) => { const m = (e.target as HTMLElement).closest<HTMLElement>('[data-go]')?.dataset.go; if (m) { el.remove(); click(); openTab(m); } });
  app.appendChild(el); if (it || w) sfx('levelup', { vol: 0.5 }); setTimeout(() => el.remove(), win ? 2600 : 5000 / settings.speed);
};
// ------------------------------------------------------------------ endless expedition
/** The button on the field; under way it also lists what has been earned so far. */
const clock = (ms: number) => { const t = Math.floor(ms / 1000), p = (n: number) => String(n).padStart(2, '0'), hh = Math.floor(t / 3600); return hh ? `${hh}:${p(Math.floor(t / 60) % 60)}:${p(t % 60)}` : `${Math.floor(t / 60)}:${p(t % 60)}`; };
/** The button on the field: how long she has been away and which floor she is on, or that she is back. */
function renderExb() {
  const b = $('[data-a=expe]', hud), e = meta.exp, away = !!e && !G.exp, back = away && tripDone(e); b.classList.toggle('lock', meta.cleared < EXP_OPEN); b.classList.toggle('on', away && !back); b.classList.toggle('back', back);
  $('b', b).textContent = back ? '帰還' : away ? clock(tripTime(e)) : '遠征'; if (away) $('.bar i', b).style.width = `${Math.min(100, (Date.now() - e.t) / floorTime(e.at + 1) * 100)}%`;
  const r = e && G.exp ? haul(meta, e.from, e.at, meta.expBest) : null;
  $('.exr', hud).innerHTML = r ? `<span>${img('coin')}${num(r.gold)}</span><span><i class="stone"></i>${num(r.stones)}</span><span><em>Lv</em>+${r.lv}</span>` : away ? `<span class="fl">${back ? e.at : e.at + 1}層</span>` : '';
}
/** Once a second: the expedition moves on while the stage is played. */
function tickExpe() {
  const e = meta.exp; if (!e) return;
  if (G.exp) { if (e.at !== drawn && screens.expe.classList.contains('show') && $('#expe .on')) redraw(); return; }
  const was = tripDone(e), moved = advance(e); if (moved) save(); renderExb();
  if (tripDone(e) && !was) { toast('遠征から帰還！'); sfx('levelup', { vol: 0.4 }); }
  if (!screens.expe.classList.contains('show') || !$('#expe .on', app)) return;
  if (moved) redraw(); else $('.ext', screens.expe).textContent = clock(tripTime(e));
}
const it2 = (k: string) => `<img src="assets/ui/items/${k}.webp" alt="" draggable="false">`;
/** What the trip brings: coins, stones, free attack and HP levels. The pictures say it, so there are no captions. */
const loot = (r: Haul) => `<div class="exl"><span>${it2('coin')}<b>${num(r.gold)}</b></span><span>${it2('gemBlue')}<b>${num(r.stones)}</b></span><span><em>Lv</em><b>+${r.lv}</b></span></div>`;
const medal = (floor: number, top = '') => `<div class="exm">${top}<div><b>${floor}</b><i>層</i></div></div>`;
const BIG = ['GobCommander', 'OrcBerserk', 'Minotaur', 'BullKnight', 'GolemIce', 'GobKing', 'SpiderQueen', 'FireDrake', 'BoneLord', 'RedDragon', 'GolemFire', 'DarkGolem']; // the order in bosses.webp
/** The dungeon cut open, one room for ten floors: its big boss (a shadow until beaten once), its treasure, what the way down to it brings. The hero stands at floor `at`. */
function shaft(from: number, at: number, best: number, now = false, char: string = meta.party) {
  const a0 = Math.floor((from - 1) / 10), last = Math.max(Math.floor((at - 1) / 10) + 3, Math.floor((best - 1) / 10) + 2, a0 + 4), here = Math.floor((at - 1) / 10), top = best ? Math.floor((best - 1) / 10) : -1; let s = '';
  for (let a = a0; a <= last; a++) {
    const f = a * 10 + 10, r = haul(meta, from, f, best), b = Math.max(0, BIG.indexOf(floorDef(f).boss));
    s += `<div class="rm" style="--i:${a - a0}"><i class="fl a"></i><i class="fl b"></i><div class="bs${best >= f ? '' : ' sil'}"><i style="--x:${b % 4};--y:${b >> 2}"></i></div>${a === here ? `<img class="me" src="assets/chars/${char}_f.webp" alt="">` : ''}<b class="nd${f > 99 ? ' s' : ''}"><b>${num(f)}</b></b><div class="tgs">${now && a === here ? `<span class="now">いま ${at}</span>` : ''}${a === top ? `<span>最高 ${best}</span>` : ''}</div>${loot(r)}</div>`;
  }
  return `<div class="shaft"><div class="sh" style="--a:${a0 % 5};--n:${last - a0 + 1}">${s}</div></div>`;
}
/** Scroll to the hero's room; `slow` lets the view sink down from the first one. */
function sink(slow = false) {
  const box = $('.shaft', screens.expe), me = $('.me', box).parentElement!, to = me.offsetTop - $('.rm', box).offsetTop; if (!slow || matchMedia('(prefers-reduced-motion: reduce)').matches) { box.scrollTop = to; return; }
  const t0 = performance.now(), d = Math.min(2200, 500 + to * 1.1); const go = (t: number) => { const k = Math.min(1, Math.max(0, (t - t0) / d)); box.scrollTop = to * (k < 0.5 ? 4 * k ** 3 : 1 - (2 - 2 * k) ** 3 / 2); if (k < 1 && box.isConnected) requestAnimationFrame(go); }; requestAnimationFrame(go);
}
function buildExpe() {
  const el = h('<div id="expe" class="screen"></div>');
  el.addEventListener('click', (e) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-a]'), a = t?.dataset.a; if (!a) return;
    if (a === 'back') { closeMenu(); return; }
    if (a === 'go') { sfx('evolve', { vol: 0.5 }); depart(meta, partyPower()); save(); renderExb(); drawTrip(); sink(); }
    if (a === 'look' || a === 'leave') { sfx('evolve', { vol: 0.5 }); show(''); musicDuck(1); curTab = ''; syncTabs(); if (a === 'look') watchExpedition(partyPower()); else leaveExpedition(); }
    if (a === 'take') { click(); endExpedition(); }
    if (a === 'home') { if (!t!.classList.contains('sure')) { click(); t!.classList.add('sure'); t!.innerHTML = '<b>帰る？</b>'; return; } click(); if (G.exp) { show(''); musicDuck(1); } endExpedition(); }
  });
  app.appendChild(el); screens.expe = el;
}
const X = '<button class="close" data-a="back">×</button>';
/** The floor the picture was drawn for. */
let drawn = 0;
function redraw() { const y = $('.shaft', screens.expe).scrollTop; drawTrip(); $('.shaft', screens.expe).scrollTop = y; }
/** She is on her way (or back): the room she is in, what she has so far. */
function drawTrip() {
  drawn = meta.exp!.at; const e = meta.exp!, done = !G.exp && tripDone(e);
  screens.expe.innerHTML = `<div class="ex on">${shaft(e.from, done ? e.at : e.at + 1, meta.expBest, true, e.char)}${X}<b class="ext">${clock(tripTime(e))}</b><div class="exb2">${loot(haul(meta, e.from, e.at, meta.expBest))}<div class="gv-buy">${done ? '<button class="ten" data-a="take"><b>うけとる</b></button>' : `<button data-a="home"><b>帰る</b></button>${G.exp ? '<button class="ten" data-a="leave"><b>ステージへ</b></button>' : '<button class="ten" data-a="look"><b>見にいく</b></button>'}`}</div></div></div>`;
}
function openExpe() {
  loadDungeon(0).catch(() => {});
  if (meta.exp) drawTrip(); else { const f = startFloor(meta, partyPower()); screens.expe.innerHTML = `<div class="ex">${shaft(f, f, meta.expBest)}${X}<div class="exb2"><div class="gv-buy"><button class="ten" data-a="go"><b>出発</b></button></div></div></div>`; }
  show('expe'); sink();
}
ui.expResult = (r, dead) => {
  renderExb();
  if (r.at < r.from) { toast('まだ1層もこえずに もどってきた'); if (screens.expe.classList.contains('show')) closeMenu(); else renderProfile(); return; }
  armPics().catch(() => {}); const it = r.arms.map((d) => `<span class="exi rb-${ARM[d.id].rar}">${aimg(d.id)}${d.isNew ? '<small class="new">NEW</small>' : `<small>${spare(d)}</small>`}</span>`).join('') + r.items.map((d) => `<span class="exi rb-${IT[d.id].rar}">${img('i_' + d.id)}${d.dup ? `<small>${it2('coin')}${num(d.gold)}</small>` : '<small class="new">NEW</small>'}</span>`).join('');
  const open = () => openMenu(() => {
    screens.expe.innerHTML = `<div class="ex res${dead ? ' dead' : ''}">${shaft(r.from, r.at, meta.expBest, false, r.char)}${medal(r.at, r.record ? '<small class="rec">新記録</small>' : '')}<div class="exb2">${loot(r)}${it ? `<div class="exis">${it}</div>` : ''}<div class="gv-buy"><button class="ten" data-a="back"><b>OK</b></button></div></div></div>`;
    show('expe'); sink(true); sfx('evolve', { vol: 0.5 });
  });
  if (menuOpen() && !screens.expe.classList.contains('show')) { later = open; toast(`遠征から帰還！ ${r.at}層`); } else open();
};
ui.stageStart = () => { musicDuck(menuOpen() ? 0.5 : 1); renderSkillBar(); syncToggles(); };

// ------------------------------------------------------------------ settings
let settingsFrom = 'title';
function buildSettings() {
  const el = h(`<div id="settings" class="screen veil"><div class="panel"><button class="close" data-a="back">×</button><h2>せってい</h2><div class="set">
    <label>BGM<input type="range" min="0" max="1" step="0.05" data-k="bgm"></label>
    <label>効果音<input type="range" min="0" max="1" step="0.05" data-k="sfx"></label>
    <label>画質<div class="seg" data-k="quality"><button data-v="0">ひくい</button><button data-v="1">ふつう</button><button data-v="2">きれい</button></div></label>
    <label>画面のゆれ<button class="tog" data-k="shake"></button></label>
    <label>ダメージ数字<button class="tog" data-k="dmgNum"></button></label>
    <label>自動で省電力<div class="seg" data-k="rest"><button data-v="0">しない</button><button data-v="3">3分</button><button data-v="10">10分</button></div></label>
    <label class="svrow"><span>セーブデータ<small></small></span><button class="btn small" data-a="data">ひらく</button></label>
    <label><span>テストモード</span><button class="btn small" data-a="test">ひらく</button></label>
  </div></div></div>`);
  const sync = () => {
    $('.svrow small', el).innerHTML = savedText();
    el.querySelectorAll<HTMLInputElement>('input[type=range]').forEach((r) => (r.value = String((settings as any)[r.dataset.k!])));
    el.querySelectorAll<HTMLElement>('.seg button').forEach((b) => b.classList.toggle('on', +b.dataset.v! === (settings as any)[(b.parentNode as HTMLElement).dataset.k!]));
    el.querySelectorAll<HTMLElement>('.tog').forEach((b) => b.classList.toggle('on', !!(settings as any)[b.dataset.k!]));
  };
  el.addEventListener('input', (e) => { const r = e.target as HTMLInputElement; if (r.dataset.k) { (settings as any)[r.dataset.k] = +r.value; applyVolumes(); save(); } });
  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-a=back]')) { sfx('back', { vol: 0.5 }); show('pause'); return; }
    if (t.closest('[data-a=data]')) { click(); openData(); return; }
    if (t.closest('[data-a=test]')) { click(); openTest(); return; }
    const sb = t.closest<HTMLElement>('.seg button'); if (sb) { const k = (sb.parentNode as HTMLElement).dataset.k!; (settings as any)[k] = +sb.dataset.v!; if (k === 'quality') applyQuality(); save(); sync(); sfx('toggle', { vol: 0.5 }); return; }
    const tg = t.closest<HTMLElement>('.tog'); if (tg) { (settings as any)[tg.dataset.k!] = !(settings as any)[tg.dataset.k!]; save(); sync(); sfx('toggle', { vol: 0.5 }); }
  });
  (el as any).sync = sync; app.appendChild(el); screens.settings = el;
}
function openSettings(from: string) { settingsFrom = from; (screens.settings as any).sync(); show('settings'); }

// ---- save data: when it was saved, taking a copy, bringing one in
const savedText = () => { save(); return saved.ok ? `オートセーブ ${new Date(saved.at).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })}` : '<em>この画面では 保存できません</em>'; };
const iosTab = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? !(navigator as { standalone?: boolean }).standalone && self === top : false;
let copy: Copy | null = null;
function buildData() {
  const el = h(`<div id="data" class="screen veil"><div class="panel"><button class="close" data-a="back">×</button><h2>セーブデータ</h2><div class="sv">
    <p class="svok"></p>
    <section class="svio"><h3>とっておく</h3><div class="row"><button class="btn small primary" data-a="file">ファイルに保存</button><button class="btn small" data-a="copy">コードをコピー</button></div>
    <h3>よみこむ</h3><textarea rows="3" spellcheck="false" autocapitalize="off" autocomplete="off" placeholder="コードを ここに貼りつけ"></textarea><div class="row"><button class="btn small primary" data-a="read">コードをよみこむ</button><label class="btn small">ファイルをえらぶ<input type="file" accept=".txt,text/plain" hidden></label></div></section>
    <section class="svask" hidden><div class="svcard"></div><p>いまのデータと 入れかわります</p><div class="row"><button class="btn small" data-a="no">やめる</button><button class="btn small primary" data-a="yes">このデータで遊ぶ</button></div></section>
    ${iosTab ? '<p class="svtip">共有 → 「ホーム画面に追加」で遊ぶと<br>データが消えにくくなります</p>' : ''}
  </div></div></div>`);
  const ta = $('textarea', el) as HTMLTextAreaElement, fi = $('input[type=file]', el) as HTMLInputElement;
  const ask = (c: Copy | null) => { copy = c; $('.svio', el).hidden = !!c; $('.svask', el).hidden = !c; if (c) { const m = c.meta, n = m.cleared; $('.svcard', el).innerHTML = `<b>${n ? `STAGE ${Math.ceil(n / 10)}-${(n - 1) % 10 + 1} クリア` : 'はじめたばかり'}</b><span>キャラ ${Object.keys(m.chars).length}・スキル ${Object.keys(m.skills).length}・武器 ${Object.keys(m.arms).length}</span><small>${new Date(c.at).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })} のデータ</small>`; } };
  const read = async (t: string) => { try { ask(await fromCode(t)); sfx('select', { vol: 0.5 }); } catch (e) { nope(); toast((e as Error).message); } };
  fi.addEventListener('change', async () => { const f = fi.files?.[0]; fi.value = ''; if (f) void read(f.size < 1e5 ? await f.text() : ''); });
  el.addEventListener('keydown', (e) => e.stopPropagation());
  el.addEventListener('click', async (e) => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')?.dataset.a;
    if (a === 'back') { sfx('back', { vol: 0.5 }); openSettings(settingsFrom); }
    if (a === 'read') { if (ta.value.trim()) void read(ta.value); else nope(); }
    if (a === 'no') { nope(); ask(null); }
    if (a === 'yes' && copy) { try { replaceMeta(copy.meta); } catch { nope(); toast('この画面では 保存できません'); } }
    if (a === 'copy') {
      const p = toCode(meta); // (Safari only lets a page copy while the tap is still being handled, so it gets the promise)
      try { if (typeof ClipboardItem !== 'undefined') await navigator.clipboard.write([new ClipboardItem({ 'text/plain': p.then((t) => new Blob([t], { type: 'text/plain' })) })]); else await navigator.clipboard.writeText(await p); click(); toast('コードを コピーしました'); }
      catch { ta.value = await p; ta.focus(); ta.select(); toast(document.execCommand('copy') ? 'コードを コピーしました' : '下の枠のコードを コピーしてください'); }
    }
    if (a === 'file') {
      const d = new Date(), l = document.createElement('a'), pad = (n: number) => String(n).padStart(2, '0'); l.href = URL.createObjectURL(new Blob([await toCode(meta)], { type: 'text/plain' }));
      l.download = `punipuni-save-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.txt`; l.click(); setTimeout(() => URL.revokeObjectURL(l.href), 60000); click();
    }
  });
  (el as any).open = () => { ask(null); ta.value = ''; $('.svok', el).innerHTML = savedText(); };
  bindHover(el); app.appendChild(el); screens.data = el;
}
function openData() { (screens.data as any).open(); show('data'); }

// ---- test mode: the password outside, the tools inside
function buildTest() {
  const el = h(`<div id="test" class="screen veil"><div class="panel"><button class="close" data-a="back">×</button><h2>テストモード</h2>${testing ? `<div class="set">
    <label>キャラ・スキル・武器<div class="seg">${[0, 5, 10, 15].map((n) => `<button data-star="${n}">+${n}</button>`).join('')}</div></label>
    <label>強化<div class="seg">${[['0', 'なし'], ['0.8', '弱め'], ['1', 'ちょうど'], ['5', '強い']].map(([k, t]) => `<button data-pw="${k}">${t}</button>`).join('')}</div></label>
    <label>ステージ<span class="tst"><input type="number" inputmode="numeric" min="1" max="${MAX_STAGE / 10}" aria-label="章"><b>-</b><input type="number" inputmode="numeric" min="1" max="10" aria-label="ステージ"><button class="btn small primary" data-a="go">いく</button></span></label>
    <label>石とゴールドを減らさない<button class="tog" data-a="full"></button></label>
    <label>はじめたばかりにする<button class="btn small" data-a="new">する</button></label>
    <button class="btn primary" data-a="leave">もとのデータに もどる</button></div>` : `<form class="sv">
    <p>もとのデータは そのまま のこります</p><input type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="パスワード" aria-label="パスワード"><div class="row"><button class="btn small primary" type="submit">はじめる</button></div></form>`}</div></div>`);
  const sync = () => { if (!testing) return; $('.tog', el).classList.toggle('on', !!meta.full); const [c, s] = el.querySelectorAll<HTMLInputElement>('input'), n = Math.min(MAX_STAGE, meta.cleared + 1); c.value = String(Math.ceil(n / 10)); s.value = String((n - 1) % 10 + 1); };
  const done = (t: string) => { save(); chips(); sfx('select', { vol: 0.5 }); toast(t); };
  el.addEventListener('keydown', (e) => e.stopPropagation());
  el.addEventListener('submit', async (e) => {
    e.preventDefault(); const i = $('input', el) as HTMLInputElement; if (!i.value.trim()) return nope(); let ok = false; try { ok = await rightPassword(i.value); } catch { /* no crypto here */ }
    i.value = ''; if (!ok) { nope(); toast('パスワードが ちがいます'); return; } try { enterTest(); } catch { nope(); toast('この画面では 保存できません'); }
  });
  el.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button'); if (!b) return; const { a, star, pw } = b.dataset;
    if (a === 'back') { sfx('back', { vol: 0.5 }); openSettings(settingsFrom); }
    if (star) { unlockAll(meta, +star); done(`ぜんぶ +${star} に しました`); }
    if (pw) { // upgrades until her power is that share of what the stage recommends
      const want = stage(Math.min(MAX_STAGE, meta.cleared + 1)).power * +pw, put = (lv: number) => { for (const u of UPS) meta.up[u.id] = Math.min(u.max, lv); return partyPower(); };
      let lo = 0, hi = 1; if (+pw) { while (hi < 1e6 && put(hi) < want) { lo = hi; hi *= 2; } while (hi - lo > 1) { const c = (lo + hi) >> 1; if (put(c) < want) lo = c; else hi = c; } } put(+pw ? hi : 0); done(`戦力 ${num(partyPower())}`);
    }
    if (a === 'full') { meta.full = !meta.full; if (!meta.full) { meta.gold = 100000; meta.stones = 3000; } done(meta.full ? '減らなくなりました' : 'ふつうに減ります'); sync(); }
    if (a === 'go') { const [c, s] = [...el.querySelectorAll<HTMLInputElement>('input')].map((i) => Math.floor(+i.value) || 1), n = Math.max(1, Math.min(MAX_STAGE, (c - 1) * 10 + Math.max(1, Math.min(10, s)))); meta.cleared = n - 1; save(); closeMenu(); goStage(n); }
    if (a === 'new') { const m = cleanMeta(); m.name = meta.name; try { replaceMeta(m); } catch { nope(); } }
    if (a === 'leave') leaveTest();
  });
  (el as any).sync = sync; bindHover(el); app.appendChild(el); screens.test = el; if (testing) $('#hud').append(h('<div class="tmark">テスト中</div>'));
}
function openTest() { (screens.test as any).sync(); show('test'); }

// ------------------------------------------------------------------ credits
const CREDITS: [string, string, string][] = [
  ["背景のたる — Stylized wooden barrel", "SantyFrow（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景のベンチ — Bench Stylized", "salmonclosebeta（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の青い屋根の家 — Stylized Medieval House / FREE", "Sem（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景のボート — Stylized Low Poly Rowboat with Paddles", "Muyaya Concept（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の赤い橋 — Japanese Red Bridge", "annazhangg（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の丸太小屋 — Log Cottage", "Duznot（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景のサボテン — Cactus Lowpoly", "Hene（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の荷車 — Stylized Wooden Cart", "BartekHere（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景のちょうちん — Japanese Lamp / Chōchin", "i bull your wife（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の石柱 — An Ancient Column", "anlgncr1（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景のわらぶきの家 — Small Stylized House", "catzer（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景のカニ — Crab Claw Attack", "cubemelongames（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の木箱 — Stylized Wooden Crate (Box).", "Boris（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の水晶 — Magic Crystal Cluster / Gem Rock - Low Poly", "wallstreetgoat（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の柵 — Low poly textured fence", "dasWarder（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景のたき火 — Campfire", "Callum Behrendt（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景のあずまや — Low Poly Garden Gazebo", "Henna Atay（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景のプレゼントの箱 — Rio's Presents", "ᖇIᗝᔕ丅ᗩᖇᒪIᑎ（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の光るキノコ — Stylized glowing mushrooms", "RiZoRuS77（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の干し草 — Hay bales", "Zbrojmistrz（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の氷の柱 — Ice Spire - Free Download", "chrismartin1337（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景のイグルー — Igloo", "Vera4Art（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景のつぼ — Low poly Egyptian jar", "SkyFightUltra（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の和風の家 — (DAE) Final Assignment Milestone: House", "Joan Tieu（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景のラベンダー — Flower", "PropShop™（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の灯台 — Lighthouse / Coastal Tower - Low Poly", "wallstreetgoat（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の薪 — Log Pile (Game Ready / 2K PBR)", "Meerschaum Digital（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の睡蓮 — Stylized Low Poly Exotic Plants Collection", "bcoscuor（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景のまねき猫 — Lucky cat with animation cute maneki neko", "Noth+ Studio（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の砂漠の岩 — Low poly Desert Rocks asset pack", "Gibbonsoft（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の苔の倒木 — Fallen Log / Mossy Tree Log - Low Poly", "wallstreetgoat（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景のオベリスク — Stylized Egypt Obelisk", "Wah Marco（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景のヤシの木 — Stylized Palm Tree 1", "andydp（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景のパラソルと椅子 — umbrella, wooden chair", "quyrommap（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景のかぼちゃ — Stylized pumpkins =)", "Snicks（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の大きな骨 — Rib-cage bones low poly prop", "Eirik Sundby（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の岩のアーチ — Archway Rock Formation", "NE14ABJ（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の石碑 — SunderedRuneArch", "tshahrom（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の桜の木 — FREE LOW POLY SAKURA TREE", "juansan0（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の砂の城 — Low Poly Sandcastle", "gabrielmendesm（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の貝がら — Purple Seashell", "Meerschaum Digital（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の立て札 — Stylized Low Poly Wooden Sign Post / Free", "Null__（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景のそり — low poly sled", "sam（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の雪だるま — Snowman / Winter Snowman - Low Poly", "wallstreetgoat（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の雪の木 — Low-Poly Snow-Covered Pine Tree", "Msls（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の石像 — Ancient Statue Low Poly2", "Gultch（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景のヒトデ — Low Poly Starfish", "gabrielmendesm（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の街灯 — Stylized Street Lamp", "lazarys（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景のひまわり — Sunflower Low Poly", "konomori（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景のサーフボード — Low Poly Surfboards", "gabrielmendesm（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景のテント — Stylized Green Camping Tent 3D Model", "mata（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の鳥居 — Japanese Torii Gate", "Sahir Virmani（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の石灯籠 — Japanese stone lantern", "Huargenn（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の井戸 — Stone Well Stylized", "Edmund 3D（Sketchfab・軽量化）", 'CC BY 4.0'],
  ["背景の風車 — Windmill Stylized", "_Alexandr（Sketchfab・軽量化）", 'CC BY 4.0'],
  ['固有スキルのグローブ — Boxing Glove', 'Incg5764（Sketchfab・軽量化）', 'CC BY 4.0'],
  ['固有スキルのドローン — Free Stylized Sci-Fi Scout Bot', 'PolyOne Studio（Sketchfab・軽量化）', 'CC BY 4.0'],
  ['固有スキルのスピーカー — Stylised Kawaii Cat Speaker', 'Biya（Sketchfab・軽量化）', 'CC BY 4.0'],
  ['固有スキルのイモ — Potato yellow', 'zufari4（Sketchfab・軽量化）', 'CC BY 4.0'],
  ['固有スキルのハチ — Beee ,  bumblebee', 'i.deal3d（Sketchfab・軽量化）', 'CC BY 4.0'],
  ['固有スキルの魚 — Fish Animated', 'Pia Krensel（Sketchfab・軽量化）', 'CC BY 4.0'],
  ['固有スキルの木の根 — Branches with leaves on it', 'anyaachan（Sketchfab・軽量化）', 'CC BY 4.0'],
  ['固有スキルの月 — MOON model', 'CookieDough（Sketchfab・軽量化）', 'CC BY 4.0'],
  ['固有スキルの鎖 — CHAIN', 'Kroko.blend（Sketchfab・軽量化）', 'CC BY 4.0'],
  ['固有スキルのアゴ — Dinosaur Skull', 'UJJWAL CHAUHAN（Sketchfab・軽量化し、上下のアゴに分割）', 'CC BY 4.0'],
  ['キャラクター VRoid Studio サンプルモデル（AvatarSample D/E/F/G, D_Darkness, HairSample, 桜田/千駄ヶ谷）', 'VRoid Project（pixiv）', 'CC0'],
  ['キャラクター クロハ / リーフ / ガブ / モフィ / バズ / ユラ / ピコ / ティカ / ヨミ — wlily\'s characters', 'wlily / teru64（OpenGameArt・名前と武器はこのゲームで追加）', 'CC0'],
  ['キャラクター レン — Free - Spiky-Haired Anime Swordsman (Rigged)', 'NiloJoe（Sketchfab・VRMへ変換し、質感を調整、モーションを追加）', 'CC BY 4.0'],
  ['キャラクター リリ — Taila | Original work', 'Partaevil（Sketchfab・VRMへ変換し、髪とスカートのゆれを追加、モーションを追加）', 'CC BY 4.0'],
  ['キャラクター ミヤ — sickle cat girl', 'xunbile（Sketchfab・VRMへ変換し、大鎌を外し、モーションを追加）', 'CC BY 4.0'],
  ['キャラクター メリ — Untitled2', 'Teru64（Sketchfab・VRMへ変換し、頭上の小物を外し、モーションを追加）', 'CC BY 4.0'],
  ['キャラクター ロロ — VRC1', '21121481（Sketchfab・VRMへ変換し、モーションを追加）', 'CC BY 4.0'],
  ['キャラクター セレス — Diana, The Female Knight vol.2', 'outcast945（Sketchfab・VRMへ変換し、剣を外し、モーションを追加）', 'CC BY 4.0'],
  ['キャラクター ジン — Animated Stylized Character - Rogue Warrior', 'Karthik Naidu（Sketchfab・VRMへ変換し、武器を外し、モーションを追加）', 'CC BY 4.0'],
  ['キャラクター ポテ — Cyborg Cowboy Potato (Animated)', 'Jungle Jim（Sketchfab・VRMへ変換し、モーションを追加）', 'CC BY 4.0'],
  ['アニメーション Universal Animation Library', 'Quaternius', 'CC0'],
  ['モンスター Cute Animated Monsters / Animated Monster Pack', 'Quaternius', 'CC0'],
  ['モンスター オーク / トリトン / サソリ / 目玉 — Orc, Triton, Scorpion, Stalker (3D)', 'Guillaume "GuieA_7" Englert（OpenGameArt・動きを焼きこみ、軽量化・質感を調整）', 'CC BY-SA 4.0'],
  ['モンスター ゴブリンの術師 / 狼の乗り手 / イノシシと乗り手 — Goblin Shaman, Goblin wolf rider, Boar enemies', 'Danimal, Clint Bellanger, Amstrad, Micket, Poss, Myname（OpenGameArt・動きを焼きこみ、軽量化・質感を調整）', 'CC BY-SA 4.0'],
  ['モンスター ミノタウロス Charging Minotaur', 'Danimal, Clint Bellanger（OpenGameArt・動きを焼きこみ、軽量化・質感を調整）', 'CC BY 4.0'],
  ['モンスター ミミック Treasure Chest / Mimic', 'Arrangemonk（OpenGameArt・動きを焼きこみ、軽量化・質感を調整）', 'CC BY 4.0'],
  ['モンスター ゴーレム Fire/Ice/Stone Golem', 'umask007, yughues（OpenGameArt・動きを焼きこみ、軽量化・質感を調整）', 'CC BY 3.0'],
  ['モンスター ほねのゴーレム Bone Golem / スライム Oozey the Slime', 'Mophs（原案 Nubux, Surt）（OpenGameArt・動きを焼きこみ、軽量化・質感を調整）', 'CC BY 3.0'],
  ['モンスター ケルベロス Animated Cerberus', 'Clement Wu, Nikolaus & Botanic（OpenGameArt・動きを焼きこみ、軽量化・質感を調整）', 'CC BY 3.0'],
  ['モンスター オーガ Sinbad the Ogre', 'Zi Ye（OpenGameArt・動きを焼きこみ、軽量化・質感を調整）', 'CC BY-SA 3.0'],
  ['モンスター しりょう術師 Undead Mage', 'Dmitry Porotnikov（OpenGameArt・動きを焼きこみ、軽量化・質感を調整）', 'CC BY 3.0'],
  ['モンスター 大グモ Spider-Boss / 甲虫 Escarabajo 3D', 'esbxp（OpenGameArt・動きを焼きこみ、軽量化・質感を調整）', 'CC BY 4.0'],
  ['モンスター 骨の弓兵 / がいこつ将軍 / オオカミ / ネズミ — [Animated] Crossbowman Skeleton, Boss, Wolf, Rat', 'CoinCoin（OpenGameArt・動きを焼きこみ、軽量化・質感を調整）', 'CC BY 4.0'],
  ['モンスター がいこつ戦士 Skeleton Outlaw 3D Character', 'KevDev（OpenGameArt・動きを焼きこみ、軽量化・質感を調整）', 'CC0'],
  ['モンスター ほねの兵士 / 隊長 / 大将 / 術師 — Skeleton Soldier / Captain / General / Mage Lowpoly Handpainted', 'UFRE Studio（Sketchfab・軽量化して色を焼きこみ、骨入れとモーションを追加）', 'CC BY 4.0'],
  ['モンスター ゴブリンの盗賊 / 騎士 / 隊長 / 王 — Goblin Bandid Handpainted, Lord Goblin Knight Handpainted, Lord Goblin Commander, Goblin King Handpainted', 'UFRE Studio（Sketchfab・軽量化して色を焼きこみ、骨入れとモーションを追加）', 'CC BY 4.0'],
  ['モンスター やみのゴーレム / あかきドラゴン — Dark Golem lowpoly handpainted, Dragon handpainted lowpoly', 'UFRE Studio（Sketchfab・軽量化して色を焼きこみ、骨入れとモーションを追加）', 'CC BY 4.0'],
  ['モンスター 大盾の牛騎士 Bull Knight', 'Vlad Chok（Sketchfab・軽量化して色を焼きこみ、台座を外し、モーションを追加）', 'CC BY 4.0'],
  ['モンスター 大剣のオーク Orc Berserk | Warrior | Character | Low Poly.', 'mezuna（Sketchfab・軽量化して色を焼きこみ、旗と地面を外し、モーションを追加）', 'CC BY 4.0'],
  ['モンスター 短剣のゴブリン Goblin Backstabber-male', 'milakpro（Sketchfab・軽量化して色を焼きこみ、モーションを追加）', 'CC BY 4.0'],
  ['モンスター おばけキノコの主 Mushroom Boss - game ready with animations', 'iamjohnhult（Sketchfab・軽量化して色を焼きこみ、動きを焼きこみ）', 'CC BY 4.0'],
  ['モンスター 青岩のゴーレム Drugdör The Golem Animated', 'Phons（Sketchfab・軽量化して色を焼きこみ、動きを焼きこみ）', 'CC BY 4.0'],
  ['モンスター ほのおの魔竜 Fire Monster', 'dartuchiwa（Sketchfab・軽量化して色を焼きこみ、モーションを追加）', 'CC BY 4.0'],
  ['モンスター 鉢植えの食人花 Monster Plant', 'Batuhan13（Sketchfab・軽量化して色を焼きこみ、はねる動きとかみつきを追加）', 'CC BY 4.0'],
  ['モンスター 属性ガニ（土・火・水）Stylized Fantasy Elemental Crab', 'jia0（Sketchfab・軽量化して色を焼きこみ、モーションを追加）', 'CC BY 4.0'],
  ['モンスター 砂のゴーレム Sand Golem', 'Yury Misiyuk（Sketchfab・軽量化して色を焼きこみ、骨入れとモーションを追加）', 'CC BY 4.0'],
  ['モンスター 触手のミミック Mimic', 'glenatron（Sketchfab・軽量化して色を焼きこみ、台座としずくを外し、動きを追加）', 'CC BY 4.0'],
  ['モンスター 大耳コウモリ RPG Monster - Bat', 'SEMA Game Studio（Sketchfab・軽量化して色を焼きこみ、動きを焼きこみ・足りない分を追加）', 'CC BY 4.0'],
  ['モンスター キノコの行商人 Mushroom Merchant Animated', 'Crazicide（Sketchfab・軽量化して色を焼きこみ、モーションを追加）', 'CC BY 4.0'],
  ['モンスター ゴブリンのコック Cook Goblin. Game-ready Character.', 'Klayzen（Sketchfab・軽量化して色を焼きこみ、モーションを追加）', 'CC BY 4.0'],
  ['モンスター トゲきのこ Spike Mushroom', 'rubinoffalan（Sketchfab・動きを焼きこみ）', 'CC BY 4.0'],
  ['モンスター ほねの戦士 Skelet_warrior', 'EvgeshQa（Sketchfab・軽量化して色を焼きこみ、動きを焼きこみ・足りない分を追加）', 'CC BY 4.0'],
  ['モンスター 伝説のニワトリ戦士 Legendary Chicken Warrior (Animated, 35 motions)', 'Jungle Jim（Sketchfab・軽量化して色を焼きこみ、動きを焼きこみ）', 'CC BY 4.0'],
  ['モンスター 六本うでの雪だるま Snowman Monster', 'Batuhan13（Sketchfab・軽量化して色を焼きこみ、動きを焼きこみ・足りない分を追加）', 'CC BY 4.0'],
  ['モンスター 戦斧のオーク将 Low-poly orc', 'Riltariki（Sketchfab・軽量化して色を焼きこみ、動きを焼きこみ・足りない分を追加）', 'CC BY 4.0'],
  ['モンスター くれないの飛竜 / よぞらの飛竜 Stylized Red/Black dragon', 'BBangzip（Sketchfab・軽量化して色を焼きこみ、動きを焼きこみ・足りない分を追加）', 'CC BY 4.0'],
  ['モンスター 溶岩の魔犬 Infernal Magma Hound - Free Lava Creature Asset', 'Yury Misiyuk (Tim0)（Sketchfab・軽量化して色を焼きこみ、動きを焼きこみ・足りない分を追加）', 'CC BY 4.0'],
  ['モンスター おき火の竜 / 白銀の氷竜 Stylized Black/White dragon', 'BBangzip（Sketchfab・軽量化して色を焼きこみ、動きを焼きこみ・足りない分を追加）', 'CC BY 4.0'],
  ['モンスター 鎌うでの人狼 Skawg | End Boss | Animated', 'ChristopheBorgers（Sketchfab・軽量化して色を焼きこみ、動きを焼きこみ・足りない分を追加）', 'CC BY 4.0'],
  ['モンスター 四刀のナーガ Naga Dragon Serpent. stylized fantasy monster', 'JoePrimal（Sketchfab・軽量化して色を焼きこみ、動きを焼きこみ・足りない分を追加）', 'CC BY 4.0'],
  ['モンスター 大なたのミノタウロス Minotaur Low-Poly', 'Toni García Vilche (zul_gv)（Sketchfab・軽量化して色を焼きこみ、動きを焼きこみ・足りない分を追加）', 'CC BY 4.0'],
  ['モンスター むくろのミノタウロス Undead Minotaur', 'M_Thimmig（Sketchfab・軽量化して色を焼きこみ、モーションを追加）', 'CC BY 4.0'],
  ['モンスター 大爪の堕天使 Red Cherub', 'Spinnee（Sketchfab・軽量化して色を焼きこみ、動きを焼きこみ・足りない分を追加）', 'CC BY 4.0'],
  ['モンスター ゾンビリス Undead squirrel animated / 森の大怪物 Forest monster', 'CDmir, TinyWorlds（OpenGameArt・動きを焼きこみ、軽量化・質感を調整）', 'CC0'],
  ['モンスター ムキムキおおかみ buffedwolf', 'Polygonal Mind（vtubeme.com・軽量化してモーションを追加）', 'CC0'],
  ['自然 Stylized Nature MegaKit', 'Quaternius', 'CC0'],
  ['アイテム・UIアイコン Ultimate RPG Items Pack', 'Quaternius', 'CC0'],
  ...ARM_CREDITS,
  ['武器 KayKit Adventurers', 'Kay Lousberg', 'CC0'],
  ['メニューのアイコン Phosphor Icons', 'Phosphor Icons', 'MIT'],
  ['ダンジョン・遠征・省電力の背景 KayKit Dungeon Pack 1.0', 'Kay Lousberg（www.kaylousberg.com・軽量化して色を変更）', 'CC0'],
  ['クリスタル Large Crystal', 'AnyRPG（OpenGameArt）', 'CC0'],
  ['ポーション Potion_1', 'OwlishMedia（OpenGameArt）', 'CC0'],
  ['氷の質感 Ice003', 'ambientCG', 'CC0'],
  ['炎・爆発・けむり VFX Image Sequences', 'Unity Technologies', 'CC0'],
  ['パーティクル Particle Pack', 'Kenney', 'CC0'],
  ['UIアイコン Game Icons', 'Kenney', 'CC0'],
  ['攻撃モーション Humanoid SoulsLike Animations', 'Gres（OpenGameArt・VRMへ変換）', 'CC0'],
  ['攻撃・魔法・走りのモーション Mesh2Motion', 'Mesh2Motion / Quaternius（VRMへ変換・合成）', 'CC0'],
  ['強化のアイコン game-icons.net（broadsword / hearts / on-target / pointy-sword / saber-slash / wingfoot / cash）', 'Lorc, Skoll — game-icons.net（背景を外して使用）', 'CC-BY 3.0'],
  ['スキルタブの枠と宝石 Ruby & Gold UI Pack', 'JellyCat — OpenGameArt（一部 色変え）', 'CC0'],
  ['そうび・タブのアイコンと枠 Fantasy UI Elements / Fantasy Icon Pack', 'Ravenmore — dycha.net（色変え・組み合わせ）', 'CC-BY 3.0'],
  ['スキルアイコン Painterly Spell Icons', 'J. W. Bjerk (eleazzaar) — www.jwbjerk.com/art', 'CC-BY 3.0'],
  ['攻撃エフェクト（斬撃・ヒット・魔法弾・雷）Free VFX', 'vinish.dev — vinish.dev/free-vfx（WebP化・回転・色付け・アニメ調に加工）', 'CC BY 4.0'],
  ['しぶきの形 Splat Pack', 'Kenney', 'CC0'],
  ['斬撃エフェクト Slash Effect Collection', 'OpenGameArt', 'CC0'],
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
  ['プレゼントの箱 Gift Box', 'Elias（Sketchfab・画像にして使用）', 'CC BY 4.0'],
  ['タイトルとガチャの空の背景 Three sky backgrounds', 'infitek（OpenGameArt）— 切り抜き・色調整', 'CC BY 4.0'],
  ['ガチャの星空 Perfectly Seamless Night Sky', 'Snabisch（OpenGameArt）', 'CC0'],
  ['タイトルとガチャの金の飾り Flourish / Ornamental Circle', 'GDJ（Openclipart）', 'CC0'],
  ['タイトルロゴの文字 RocknRoll One', 'The RocknRoll Project Authors', 'SIL OFL 1.1'],
  ['フォント Reggae One', 'The Reggae Project Authors', 'SIL OFL 1.1'],
  ['フォント Kaisei Decol（解星デコール）', 'The Kaisei Project Authors', 'SIL OFL 1.1'],
  ['フォント M PLUS Rounded 1c', 'M+ FONTS Project', 'SIL OFL 1.1'],
  ['three.js / three-vrm', 'three.js authors / pixiv', 'MIT'],
];
function buildCredits() {
  const el = h(`<div id="credits" class="screen veil"><div class="panel"><button class="close" data-a="back">×</button><h2>クレジット</h2><div class="credits"><table>${CREDITS.map(([a, b, c]) => `<tr><td>${a}</td><td>${b}</td><td>${c}</td></tr>`).join('')}</table>
    <p style="text-align:center">すべての素材は外部の配布物です。CC BY-SA のモンスターは、加工後のデータも同じライセンスです（creativecommons.org/licenses）。キャラクター名はゲーム内オリジナルです。</p></div></div></div>`);
  el.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('[data-a=back]')) { sfx('back', { vol: 0.5 }); show('pause'); } });
  app.appendChild(el); screens.credits = el;
}

// ------------------------------------------------------------------ banners & misc
const bannerQ: { t: string; s?: string; c?: string }[] = []; let bannerBusy = false;
function nextBanner() {
  const b = bannerQ.shift(); if (!b) { bannerBusy = false; return; } bannerBusy = true;
  const el = h(`<div class="banner ${b.c ?? ''}"><div class="t">${b.t}</div>${b.s ? `<div class="s">${b.s}</div>` : ''}</div>`); app.appendChild(el);
  setTimeout(() => { el.remove(); nextBanner(); }, 2300);
}
ui.banner = (t, s, c) => { bannerQ.push({ t, s, c }); if (bannerQ.length > 3) bannerQ.shift(); if (!bannerBusy) nextBanner(); };
ui.bossBar = (name) => { bossName = name; const b = $('.boss', hud); b.classList.toggle('show', !!name); if (name) $('.n', b).textContent = BOSS_JP[name] ?? name; };
ui.hud = updateHud;
ui.skillCast = (k) => {
  const b = hud.querySelectorAll<HTMLElement>('.sk')[k + 1]; if (b) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
  if (menuOpen()) return;
  if (k < 0) { // her own skill: her eyes on a band, a slash cuts it in two and the name appears
    if (G.rest || !G.sig) return; const id = G.sig.id; $('.cutin')?.remove(); const w = app.clientWidth, H = app.clientHeight, y = Math.min(w * 0.41, H * 0.26, 230), nm = SIG[id].name;
    const eye = `<div class="ce"><i></i><img src="assets/chars/${id}_e.webp" alt=""></div>`;
    const el = h(`<div class="cutin" style="--c:#${SIG[id].color.toString(16).padStart(6, '0')};--h:${y}px;--k:${y * 81 / w}px;--a:${-Math.atan2(y * 0.9, w)}rad;--f:${Math.min(y * 0.42, w * 0.92 / [...nm].length)}px"><div class="cd"></div><div class="ch">${eye}</div><div class="ch lo">${eye}</div><div class="cs"></div><b>${nm}</b></div>`);
    app.appendChild(el); setTimeout(() => el.remove(), 1500); return;
  }
  const s = G.skills[k]; const el = h(`<div class="castname">${img('w_' + s.id)}<b>${W[s.id].name}</b></div>`); app.appendChild(el); setTimeout(() => el.remove(), 1300);
};

window.addEventListener('keydown', (e) => {
  if (G.state === 'play' && !menuOpen()) {
    const n = parseInt(e.key); if (n === 1) castSig(); else if (n >= 2 && n <= 5) castSkill(n - 2);
    if (e.key === 'a' || e.key === 'A') ($('.tg.auto', hud) as HTMLElement).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  }
});
export function pollPause() {
  if (!input.pausePressed) return; input.pausePressed = false;
  if (screens.pause.classList.contains('show')) closePause(); else if (menuOpen()) closeMenu(); else openPause();
}

export function buildUI() {
  document.documentElement.style.setProperty('--stone-img', `url(${icons.ui_stone})`);
  buildGrow(); buildChars(); buildSkills(); buildGacha(); buildGear(); buildHud(); buildMissions(); buildMail(); buildName(); buildExpe(); buildAway(); buildPause(); buildSettings(); buildData(); buildTest(); buildCredits();
  initRest({ ready: () => !gachaOn() && !['pause', 'settings', 'data', 'name', 'credits'].some((k) => screens[k]?.classList.contains('show')), unpause, item: (id) => img('i_' + id), arm: aimg, coin: img('coin') });
  for (const k of ['grow', 'chars', 'skills', 'gacha', 'gear', 'mission', 'expe']) screens[k]?.classList.add('tabbed');
  void THEMES; void toast;
}
