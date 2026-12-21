import * as THREE from 'three';
import { icons } from './icons';
import { G } from '../game/state';
import { ui, startRun, giveUp, castSkill, useChar, homeWorld, type Rewards } from '../game/game';
import { W, BOSS_JP, type WeaponId } from '../game/data';
import {
  CHARS, CH, SKILLS, SK, STYLES, RARITY_MUL, MAX_STAR, MAX_LV, charStats, lvCost, skillLv, stage, THEMES,
  gearStats, gearCost, gearName, GEAR_ICON, SLOT_JP, GEAR_MAX, PULL1, PULL10, rollRarity, type Rarity, type Slot, type Gear,
} from '../game/meta';
import { enemies } from '../game/enemies';
import { meta, settings, save } from '../core/save';
import { sfx, music, musicDuck, applyVolumes, unlock, resumeMusic } from '../core/audio';
import { camera, applyQuality, isTouch } from '../core/render';
import { input, clearSticks } from '../core/input';
import { setWorldMode } from '../world/world';

/** DOM overlay UI: home, characters, skills, gacha, gear, battle HUD, pause, results, settings, credits. */
const app = document.getElementById('app')!;
const h = (html: string) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild as HTMLElement; };
const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
const img = (k: string, cls = '') => `<img class="${cls}" src="${icons[k] ?? ''}" alt="" draggable="false">`;
const port = (id: string, kind: 'b' | 'f' = 'b', cls = '') => `<img class="${cls}" src="assets/chars/${id}_${kind}.webp" alt="" draggable="false">`;
const stars = (n: number, max = MAX_STAR) => `<span class="stars">${'★'.repeat(n)}<i>${'★'.repeat(max - n)}</i></span>`;
const rar = (r: string) => `<span class="rar r-${r}">${r}</span>`;
const num = (n: number) => n.toLocaleString();
const screens: Record<string, HTMLElement> = {};
let onTitle = true;
function show(id: string) { for (const [k, el] of Object.entries(screens)) el.classList.toggle('show', k === id); }
function bindHover(root: HTMLElement) { root.querySelectorAll('button').forEach((b) => b.addEventListener('pointerenter', () => sfx('hover', { vol: 0.2, gap: 0.03 }))); }
const click = () => sfx('click', { vol: 0.5 });
const nope = () => sfx('back', { vol: 0.4 });
function toast(t: string) { const el = h(`<div class="toast">${t}</div>`); document.body.appendChild(el); setTimeout(() => el.remove(), 1900); }

// ------------------------------------------------------------------ home
let selStage = Math.min(meta.cleared + 1, 999);
function buildHome() {
  const el = h(`<div id="title" class="screen">
    <div class="top"><span class="chip">${img('coin')}<span class="hg">0</span></span><span class="chip gem"><i class="stone"></i><span class="hs">0</span></span><button class="iconbtn" data-a="settings">⚙</button></div>
    <div class="main">
      <div class="who"><div class="rr"></div><div class="nm"></div><div class="tt"></div><div class="line"></div></div>
      <div class="menu">
        <div class="logo-wrap"><div class="logo"><span class="l1">ぷにぷに</span><span class="l2">サバイバー</span><span class="sub">SEMI-AUTO BATTLE</span></div></div>
        <div class="stagecard"><button class="arw" data-a="prev">◀</button><div class="si"><b class="sn"></b><small class="st"></small><small class="sb"></small></div><button class="arw" data-a="next">▶</button></div>
        <button class="btn primary big" data-a="go">しゅつげき！</button>
      </div>
    </div>
    <nav class="tabs"><button data-a="chars"><span>👧</span>キャラ</button><button data-a="skills"><span>✨</span>スキル</button><button data-a="gacha"><span>🎁</span>ガチャ</button><button data-a="gear"><span>🛡️</span>そうび</button><button data-a="credits"><span>📜</span>クレジット</button></nav>
  </div>`);
  el.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest('button')?.dataset.a; if (!a) return; click(); unlock(); resumeMusic();
    if (a === 'go') beginRun(selStage);
    if (a === 'prev') { selStage = Math.max(1, selStage - 1); renderHome(); }
    if (a === 'next') { selStage = Math.min(meta.cleared + 1, selStage + 1); renderHome(); }
    if (a === 'chars') openChars(); if (a === 'skills') openSkills(); if (a === 'gacha') openGacha(); if (a === 'gear') openGear();
    if (a === 'settings') openSettings('title'); if (a === 'credits') show('credits');
  });
  bindHover(el); app.appendChild(el); screens.title = el;
}
function chips() { document.querySelectorAll('.hg').forEach((e) => (e.textContent = num(meta.gold))); document.querySelectorAll('.hs').forEach((e) => (e.textContent = num(meta.stones))); }
function renderHome() {
  const el = screens.title; chips();
  selStage = Math.max(1, Math.min(selStage, meta.cleared + 1));
  const S = stage(selStage); const c = CH[meta.party]; const cs = meta.chars[meta.party];
  $('.sn', el).textContent = `STAGE ${selStage}`; $('.st', el).textContent = S.theme.name;
  $('.sb', el).textContent = `ボス：${BOSS_JP[S.boss]}${selStage <= meta.cleared ? '　✔クリア済み' : ''}`;
  $('[data-a=prev]', el).toggleAttribute('disabled', selStage <= 1); $('[data-a=next]', el).toggleAttribute('disabled', selStage >= meta.cleared + 1);
  $('.who .rr', el).innerHTML = `${rar(c.rarity)} ${stars(cs.star)}`; $('.who .nm', el).textContent = `${c.name}　Lv.${cs.lv}`; $('.who .tt', el).textContent = `${c.title}・${STYLES[c.style].name}`;
  $('.who .line', el).textContent = `「${c.line}」`;
}
export function showTitle() {
  onTitle = true; G.state = 'title'; input.enabled = false; clearSticks(); $('#hud').classList.remove('show');
  homeWorld(); renderHome(); show('title'); music('bgm_game'); musicDuck(1); setWorldMode(false);
  G.player.playFull('idle', 0.2);
}
export const isOnTitle = () => onTitle;
function beginRun(n: number) {
  onTitle = false; show(''); $('#hud').classList.add('show');
  startRun(n); renderSkillBar(); syncToggles();
}

// ------------------------------------------------------------------ characters
let selChar = meta.party;
function buildChars() {
  const el = h(`<div id="chars" class="screen veil"><div class="panel wide"><button class="close" data-a="back">×</button><h2>キャラクター</h2>
    <div class="split"><div class="cgrid"></div><div class="cdet"></div></div></div></div>`);
  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement; const a = t.closest<HTMLElement>('[data-a]')?.dataset.a;
    if (a === 'back') { sfx('back', { vol: 0.5 }); showTitle(); return; }
    const c = t.closest<HTMLElement>('[data-c]')?.dataset.c; if (c) { click(); selChar = c; renderChars(); return; }
    const cs = meta.chars[selChar];
    if (a === 'lvup' && cs) { const cost = lvCost(cs.lv); if (cs.lv >= MAX_LV || meta.gold < cost) return nope(); meta.gold -= cost; cs.lv++; save(); sfx('levelup', { vol: 0.45, rate: 1.2 }); renderChars(); return; }
    if (a === 'lv10' && cs) { let n = 0; while (n < 10 && cs.lv < MAX_LV && meta.gold >= lvCost(cs.lv)) { meta.gold -= lvCost(cs.lv); cs.lv++; n++; } if (!n) return nope(); save(); sfx('levelup', { vol: 0.5, rate: 1.1 }); renderChars(); return; }
    if (a === 'party' && cs) { click(); meta.party = selChar; save(); renderChars(); useChar(selChar).then(() => { G.player.reset(); G.player.playFull('idle', 0); }); return; }
    const sl = t.closest<HTMLElement>('[data-slot]')?.dataset.slot as Slot | undefined; if (sl && cs) { click(); openPicker(selChar, sl); }
  });
  bindHover(el); app.appendChild(el); screens.chars = el;
}
function equippedBy(uid: number) { for (const [cid, eq] of Object.entries(meta.equip)) for (const v of Object.values(eq)) if (v === uid) return cid; return null; }
function totalStats(id: string) {
  const c = meta.chars[id] ?? { lv: 1, star: 0 }; const s = charStats(id, c.lv, c.star);
  for (const uid of Object.values(meta.equip[id] ?? {})) { const g = meta.gear.find((x) => x.uid === uid); if (!g) continue; const gs = gearStats(g); s.hp += gs.hp ?? 0; s.atk += gs.atk ?? 0; s.def += gs.def ?? 0; s.cdr += gs.cdr ?? 0; }
  return s;
}
function renderChars() {
  const el = screens.chars; const grid = $('.cgrid', el); grid.innerHTML = '';
  const order: Rarity[] = ['SSR', 'SR', 'R'];
  for (const c of [...CHARS].sort((a, b) => order.indexOf(a.rarity) - order.indexOf(b.rarity))) {
    const own = meta.chars[c.id];
    grid.appendChild(h(`<button class="ccard ${own ? '' : 'locked'} ${c.id === selChar ? 'sel' : ''} rb-${c.rarity}" data-c="${c.id}">${port(c.id)}${rar(c.rarity)}${c.id === meta.party ? '<span class="party">出撃中</span>' : ''}<b>${c.name}</b><small>${own ? `Lv.${own.lv} ${stars(own.star)}` : '未所持'}</small></button>`));
  }
  const c = CH[selChar]; const own = meta.chars[selChar]; const d = $('.cdet', el);
  const s = totalStats(selChar); const st = STYLES[c.style];
  const eq = meta.equip[selChar] ?? {};
  const slotHtml = (['weapon', 'armor', 'acc'] as Slot[]).map((sl) => { const g = meta.gear.find((x) => x.uid === eq[sl]); return `<button class="gslot" data-slot="${sl}" ${own ? '' : 'disabled'}>${g ? img(GEAR_ICON[sl]) + `<b>${gearName(g)}</b><small>${rar(g.rar)} +${g.lv - 1}</small>` : `<span class="plus">＋</span><small>${SLOT_JP[sl]}</small>`}</button>`; }).join('');
  d.innerHTML = `<div class="hero">${port(c.id, 'f')}<div class="info">${rar(c.rarity)} ${own ? stars(own.star) : ''}<div class="nm">${c.name}</div><div class="tt">${c.title}</div>
    <div class="style">通常攻撃：${st.name}</div>
    <div class="sts"><div><span>HP</span><b>${num(s.hp)}</b></div><div><span>攻撃</span><b>${num(s.atk)}</b></div><div><span>防御</span><b>${num(s.def)}</b></div><div><span>CD短縮</span><b>${Math.round(s.cdr * 100)}%</b></div></div>
    ${own ? `<div class="lvrow"><b>Lv.${own.lv}</b><button class="btn small primary" data-a="lvup" ${own.lv >= MAX_LV || meta.gold < lvCost(own.lv) ? 'disabled' : ''}>${own.lv >= MAX_LV ? 'MAX' : `レベルアップ ${img('coin')}${num(lvCost(own.lv))}`}</button><button class="btn small" data-a="lv10" ${own.lv >= MAX_LV || meta.gold < lvCost(own.lv) ? 'disabled' : ''}>×10</button></div>
    <div class="gslots">${slotHtml}</div>
    <button class="btn small ${meta.party === c.id ? '' : 'primary'}" data-a="party" ${meta.party === c.id ? 'disabled' : ''}>${meta.party === c.id ? '出撃中' : 'このキャラで出撃'}</button>` : `<div class="hint">ガチャで仲間にしよう！</div>`}
    <div class="note">レア度が高いほど基礎能力が高い（R ×1.0／SR ×${RARITY_MUL.SR}／SSR ×${RARITY_MUL.SSR}）。同じレア度なら攻撃方法がちがっても強さは同じです。</div></div></div>`;
  bindHover(el); chips();
}
function openChars() { selChar = meta.party; renderChars(); show('chars'); }

// gear picker
function buildPicker() {
  const el = h(`<div id="picker" class="screen veil"><div class="panel"><button class="close" data-a="back">×</button><h2></h2><div class="glist"></div></div></div>`);
  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement; const a = t.closest<HTMLElement>('[data-a]')?.dataset.a; const P = (el as any).ctx as { cid: string; slot: Slot };
    if (a === 'back') { sfx('back', { vol: 0.5 }); renderChars(); show('chars'); return; }
    if (a === 'off') { delete (meta.equip[P.cid] ??= {})[P.slot]; save(); click(); renderChars(); show('chars'); return; }
    const u = t.closest<HTMLElement>('[data-u]')?.dataset.u; if (!u) return;
    const uid = +u; const prev = equippedBy(uid); if (prev) delete meta.equip[prev][P.slot];
    (meta.equip[P.cid] ??= {})[P.slot] = uid; save(); sfx('select', { vol: 0.5 }); renderChars(); show('chars');
  });
  app.appendChild(el); screens.picker = el;
}
const gearLine = (g: Gear) => { const s = gearStats(g); return [s.atk ? `攻撃+${s.atk}` : '', s.hp ? `HP+${s.hp}` : '', s.def ? `防御+${s.def}` : '', s.cdr ? `CD-${Math.round(s.cdr * 100)}%` : ''].filter(Boolean).join(' '); };
function openPicker(cid: string, slot: Slot) {
  const el = screens.picker; (el as any).ctx = { cid, slot }; $('h2', el).textContent = `${SLOT_JP[slot]}をえらぶ`;
  const list = meta.gear.filter((g) => g.slot === slot).sort((a, b) => gearStats(b).atk! - gearStats(a).atk! || (RARITY_MUL as any)[b.rar] - (RARITY_MUL as any)[a.rar] || b.lv - a.lv);
  $('.glist', el).innerHTML = `<button class="gitem off" data-a="off">はずす</button>` + list.map((g) => { const by = equippedBy(g.uid); return `<button class="gitem rb-${g.rar}" data-u="${g.uid}">${img(GEAR_ICON[slot])}<div><b>${gearName(g)} <small>+${g.lv - 1}</small></b><small>${rar(g.rar)} ${gearLine(g)}</small></div>${by ? `<span class="by">${CH[by].name}</span>` : ''}</button>`; }).join('');
  if (!list.length) $('.glist', el).innerHTML += '<div class="hint">まだ持っていません。ステージをクリアすると手に入ります。</div>';
  show('picker');
}

// ------------------------------------------------------------------ skills
let selSlot = 0;
function buildSkills() {
  const el = h(`<div id="skills" class="screen veil"><div class="panel wide"><button class="close" data-a="back">×</button><h2>スキル</h2>
    <div class="loadout"></div><div class="hint small">スロットをえらんでから、下のスキルをタップしてセット</div><div class="sgrid"></div></div></div>`);
  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement; const a = t.closest<HTMLElement>('[data-a]')?.dataset.a;
    if (a === 'back') { sfx('back', { vol: 0.5 }); showTitle(); return; }
    const sl = t.closest<HTMLElement>('[data-sl]')?.dataset.sl; if (sl) { click(); selSlot = +sl; renderSkills(); return; }
    const id = t.closest<HTMLElement>('[data-s]')?.dataset.s; if (!id) return;
    if (!meta.skills[id]) return nope();
    const at = meta.loadout.indexOf(id); if (at >= 0) meta.loadout[at] = meta.loadout[selSlot];
    meta.loadout[selSlot] = id; selSlot = (selSlot + 1) % 3; save(); sfx('select', { vol: 0.5 }); renderSkills();
  });
  bindHover(el); app.appendChild(el); screens.skills = el;
}
const skillDesc = (id: WeaponId, star: number) => { const d = SK[id]; return `${W[id].desc}<br><span class="meta">CT ${d.cd}秒・効果 ${d.dur}秒・Lv${skillLv(star)}</span>`; };
function renderSkills() {
  const el = screens.skills;
  $('.loadout', el).innerHTML = [0, 1, 2].map((k) => { const id = meta.loadout[k] as WeaponId; const s = meta.skills[id]; return `<button class="lslot ${k === selSlot ? 'sel' : ''}" data-sl="${k}"><span class="k">${k + 1}</span>${id ? img('w_' + id) + `<b>${W[id].name}</b>${stars(s?.star ?? 0)}` : '<b>からっぽ</b>'}</button>`; }).join('');
  const order: Rarity[] = ['SSR', 'SR', 'R'];
  $('.sgrid', el).innerHTML = [...SKILLS].sort((a, b) => order.indexOf(a.rarity) - order.indexOf(b.rarity)).map((d) => {
    const s = meta.skills[d.id]; const on = meta.loadout.includes(d.id);
    return `<button class="scard rb-${d.rarity} ${s ? '' : 'locked'} ${on ? 'on' : ''}" data-s="${d.id}">${img('w_' + d.id)}${rar(d.rarity)}<b>${W[d.id].name}</b>${s ? stars(s.star) : '<small>未所持</small>'}<small class="ds">${skillDesc(d.id, s?.star ?? 0)}</small></button>`;
  }).join('');
  bindHover(el);
}
function openSkills() { selSlot = 0; renderSkills(); show('skills'); }

// ------------------------------------------------------------------ gacha
let gTab: 'char' | 'skill' = 'char';
function buildGacha() {
  const el = h(`<div id="gacha" class="screen veil"><div class="panel wide"><button class="close" data-a="back">×</button><h2>ガチャ</h2>
    <div class="shophead"><span class="chip gem"><i class="stone"></i><span class="hs">0</span></span></div>
    <div class="gtabs"><button data-t="char">キャラガチャ</button><button data-t="skill">スキルガチャ</button></div>
    <div class="gban"></div>
    <div class="row"><button class="btn primary" data-a="p1">1回 <i class="stone"></i>${PULL1}</button><button class="btn primary" data-a="p10">10回 <i class="stone"></i>${PULL10}</button></div>
    <div class="rates">提供割合　SSR 4%・SR 21%・R 75%（10回目はSR以上確定）／ 同じものが出ると「凸」して強くなります（最大${MAX_STAR}凸、以降はゴールドに変換）</div></div><div class="gres"></div></div>`);
  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement; const a = t.closest<HTMLElement>('[data-a]')?.dataset.a;
    if (a === 'back') { sfx('back', { vol: 0.5 }); showTitle(); return; }
    const tb = t.closest<HTMLElement>('[data-t]')?.dataset.t as any; if (tb) { click(); gTab = tb; renderGacha(); return; }
    if (a === 'p1' || a === 'p10') pull(a === 'p1' ? 1 : 10);
    if (a === 'ok') { $('.gres', el).innerHTML = ''; renderGacha(); }
  });
  bindHover(el); app.appendChild(el); screens.gacha = el;
}
function renderGacha() {
  const el = screens.gacha; chips();
  el.querySelectorAll<HTMLElement>('.gtabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === gTab));
  const feat = gTab === 'char' ? CHARS.filter((c) => c.rarity === 'SSR').map((c) => port(c.id, 'f', 'fc')).join('') : SKILLS.filter((s) => s.rarity === 'SSR').map((s) => img('w_' + s.id, 'fs')).join('');
  $('.gban', el).innerHTML = `<div class="ban ${gTab}"><div class="bt">${gTab === 'char' ? 'なかまをさがそう！' : 'スキルを手に入れよう！'}</div><div class="feat">${feat}</div><div class="bs">SSR ${gTab === 'char' ? CHARS.filter((c) => c.rarity === 'SSR').map((c) => c.name).join('・') : SKILLS.filter((s) => s.rarity === 'SSR').map((s) => W[s.id].name).join('・')} ほか</div></div>`;
  $('[data-a=p1]', el).toggleAttribute('disabled', meta.stones < PULL1); $('[data-a=p10]', el).toggleAttribute('disabled', meta.stones < PULL10);
}
function pull(n: number) {
  const cost = n === 1 ? PULL1 : PULL10; if (meta.stones < cost) return nope();
  meta.stones -= cost; meta.pulls += n;
  const out: { id: string; r: Rarity; isNew: boolean; star: number; gold: number }[] = [];
  for (let k = 0; k < n; k++) {
    const r = rollRarity(n === 10 && k === 9 && !out.some((o) => o.r !== 'R'));
    if (gTab === 'char') {
      const pool = CHARS.filter((c) => c.rarity === r); const c = pool[(Math.random() * pool.length) | 0];
      const o = meta.chars[c.id]; let gold = 0;
      if (!o) meta.chars[c.id] = { lv: 1, star: 0 }; else if (o.star < MAX_STAR) o.star++; else { gold = r === 'SSR' ? 2000 : r === 'SR' ? 800 : 300; meta.gold += gold; }
      out.push({ id: c.id, r, isNew: !o, star: meta.chars[c.id].star, gold });
    } else {
      const pool = SKILLS.filter((s) => s.rarity === r); const s = pool[(Math.random() * pool.length) | 0];
      const o = meta.skills[s.id]; let gold = 0;
      if (!o) meta.skills[s.id] = { star: 0 }; else if (o.star < MAX_STAR) o.star++; else { gold = r === 'SSR' ? 2000 : r === 'SR' ? 800 : 300; meta.gold += gold; }
      out.push({ id: s.id, r, isNew: !o, star: meta.skills[s.id].star, gold });
    }
  }
  save(); sfx('chest', { vol: 0.6 });
  const best = out.some((o) => o.r === 'SSR') ? 'SSR' : out.some((o) => o.r === 'SR') ? 'SR' : 'R';
  const el = screens.gacha; const res = $('.gres', el);
  res.innerHTML = `<div class="gpop rb-${best}"><div class="rays"></div><div class="glist2 n${n}">${out.map((o, i) => `<div class="gc rb-${o.r}" style="animation-delay:${0.35 + i * 0.12}s">${gTab === 'char' ? port(o.id) : img('w_' + o.id)}${rar(o.r)}<b>${gTab === 'char' ? CH[o.id].name : W[o.id as WeaponId].name}</b><small>${o.isNew ? '<em>NEW!</em>' : o.gold ? `+${o.gold}G` : `${o.star}凸！`}</small></div>`).join('')}</div><button class="btn primary" data-a="ok" style="animation-delay:${0.5 + n * 0.12}s">OK</button></div>`;
  for (let i = 0; i < n; i++) setTimeout(() => sfx(out[i].r === 'SSR' ? 'evolve' : out[i].r === 'SR' ? 'levelup' : 'pop1', { vol: out[i].r === 'R' ? 0.3 : 0.45 }), 350 + i * 120);
  renderGacha();
}
function openGacha() { renderGacha(); $('.gres', screens.gacha).innerHTML = ''; show('gacha'); }

// ------------------------------------------------------------------ gear
function buildGear() {
  const el = h(`<div id="gear" class="screen veil"><div class="panel wide"><button class="close" data-a="back">×</button><h2>そうび</h2>
    <div class="shophead"><span class="chip">${img('coin')}<span class="hg">0</span></span></div><div class="glist grid"></div>
    <div class="hint small">そうびはボスをたおすと手に入ります。キャラ画面でそうびできます。</div></div></div>`);
  el.addEventListener('click', (e) => {
    const t = e.target as HTMLElement; const a = t.closest<HTMLElement>('[data-a]')?.dataset.a;
    if (a === 'back') { sfx('back', { vol: 0.5 }); showTitle(); return; }
    const u = t.closest<HTMLElement>('[data-up]')?.dataset.up; if (!u) return;
    const g = meta.gear.find((x) => x.uid === +u)!; const c = gearCost(g);
    if (g.lv >= GEAR_MAX || meta.gold < c) return nope();
    meta.gold -= c; g.lv++; save(); sfx('levelup', { vol: 0.4, rate: 1.4 }); renderGear();
  });
  bindHover(el); app.appendChild(el); screens.gear = el;
}
function renderGear() {
  const el = screens.gear; chips();
  const R: Record<string, number> = { SSR: 3, SR: 2, R: 1, N: 0 };
  const list = [...meta.gear].sort((a, b) => R[b.rar] - R[a.rar] || b.lv - a.lv);
  $('.glist', el).innerHTML = list.map((g) => { const by = equippedBy(g.uid); const c = gearCost(g); return `<div class="gitem rb-${g.rar}">${img(GEAR_ICON[g.slot])}<div><b>${gearName(g)} <small>+${g.lv - 1}</small></b><small>${rar(g.rar)} ${SLOT_JP[g.slot]}・${gearLine(g)}</small></div>${by ? `<span class="by">${CH[by].name}</span>` : ''}<button class="btn small" data-up="${g.uid}" ${g.lv >= GEAR_MAX || meta.gold < c ? 'disabled' : ''}>${g.lv >= GEAR_MAX ? 'MAX' : `強化 ${img('coin')}${num(c)}`}</button></div>`; }).join('') || '<div class="hint">まだそうびがありません</div>';
  bindHover(el);
}
function openGear() { renderGear(); show('gear'); }

// ------------------------------------------------------------------ battle HUD
let hud: HTMLElement;
function buildHud() {
  hud = h(`<div id="hud">
    <div class="stg"><b class="sn"></b><span class="st"></span></div>
    <div class="quota"><div class="q"><div class="f"></div><span></span></div></div>
    <div class="boss"><div class="n"></div><div class="b"><div class="f"></div></div></div>
    <div class="left"><div class="who">${''}<img class="face"><div><div class="hpbar"><div class="d"></div><div class="f"></div><span></span></div><div class="gold">${img('coin')}<span>0</span></div></div></div></div>
    <button class="pause">II</button>
    <div class="skillbar"></div>
    <div class="toggles"><button class="tg auto" data-a="auto">AUTO</button><button class="tg spd" data-a="spd">×1</button></div>
    <div class="phpbar"><div class="f"></div></div>
  </div>`);
  $('.pause', hud).addEventListener('click', () => { if (G.state === 'play') openPause(); });
  hud.addEventListener('pointerdown', (e) => {
    const t = e.target as HTMLElement;
    const k = t.closest<HTMLElement>('[data-k]')?.dataset.k; if (k != null) { e.preventDefault(); if (!castSkill(+k)) sfx('back', { vol: 0.25 }); return; }
    const a = t.closest<HTMLElement>('[data-a]')?.dataset.a;
    if (a === 'auto') { settings.auto = !settings.auto; save(); syncToggles(); sfx('toggle', { vol: 0.5 }); }
    if (a === 'spd') { settings.speed = settings.speed === 1 ? 2 : 1; save(); syncToggles(); sfx('toggle', { vol: 0.5 }); }
  });
  app.appendChild(hud);
}
function syncToggles() { $('.tg.auto', hud).classList.toggle('on', settings.auto); const s = $('.tg.spd', hud); s.textContent = `×${settings.speed}`; s.classList.toggle('on', settings.speed > 1); }
function renderSkillBar() {
  const bar = $('.skillbar', hud);
  bar.innerHTML = G.skills.map((s, k) => `<button class="sk" data-k="${k}"><div class="ring"></div>${img('w_' + s.id)}<span class="cdn"></span><span class="key">${isTouch ? '' : k + 1}</span><b>${W[s.id].name}</b></button>`).join('');
  $('.stg .sn', hud).textContent = `STAGE ${G.stage}`; $('.stg .st', hud).textContent = stage(G.stage).theme.name;
  ($('.face', hud) as HTMLImageElement).src = `assets/chars/${G.char}_b.webp`;
}
let bossName: string | null = null;
const _pv = new THREE.Vector3();
function updateHud() {
  if (!hud || onTitle) return;
  const hp = Math.max(0, G.hp) / G.stats.maxHp * 100;
  $('.hpbar .f', hud).style.width = `${hp}%`; $('.hpbar .d', hud).style.width = `${hp}%`; $('.hpbar span', hud).textContent = `${Math.ceil(Math.max(0, G.hp))} / ${G.stats.maxHp}`;
  $('.gold span', hud).textContent = num(G.gold);
  const q = $('.quota', hud); q.style.display = G.bossOut ? 'none' : 'block';
  $('.quota .f', hud).style.width = `${Math.min(100, (G.kills / G.quota) * 100)}%`; $('.quota span', hud).textContent = `ボスまで あと ${Math.max(0, G.quota - G.kills)} 体`;
  _pv.set(G.player.pos.x, -0.05, G.player.pos.z).project(camera);
  const ph = $('.phpbar', hud); ph.style.left = `${(_pv.x * 0.5 + 0.5) * innerWidth}px`; ph.style.top = `${(-_pv.y * 0.5 + 0.5) * innerHeight + 6}px`;
  ph.style.display = G.state === 'play' ? 'block' : 'none'; $('.f', ph).style.width = `${hp}%`;
  if (bossName) {
    let hpSum = 0, maxSum = 0; for (let i = 0; i < enemies.n; i++) if (enemies.alive[i] && enemies.boss[i]) { hpSum += Math.max(0, enemies.hp[i]); maxSum += enemies.maxHp[i]; }
    $('.boss .f', hud).style.width = `${maxSum ? (hpSum / maxSum) * 100 : 0}%`;
  }
  const btns = hud.querySelectorAll<HTMLElement>('.sk');
  G.skills.forEach((s, k) => {
    const b = btns[k]; if (!b) return; const ready = s.cd <= 0; const act = s.slot.active > 0;
    b.classList.toggle('ready', ready && !act); b.classList.toggle('act', act);
    const f = act ? s.slot.active / s.dur : s.cd / (s.cdMax * G.stats.cd);
    ($('.ring', b)).style.background = act ? `conic-gradient(#ffe27a ${f * 360}deg, rgba(255,255,255,.15) 0)` : ready ? '' : `conic-gradient(rgba(60,20,60,.55) ${f * 360}deg, rgba(0,0,0,0) 0)`;
    $('.cdn', b).textContent = !ready && !act ? String(Math.ceil(s.cd)) : '';
  });
}

// ------------------------------------------------------------------ pause
function buildPause() {
  const el = h(`<div id="pause" class="screen veil"><div class="panel"><h2>ポーズ</h2><div class="stat-list"></div>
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
  const s = G.stats;
  $('.stat-list', screens.pause).innerHTML = [['ステージ', G.stage], ['たおした数', `${G.kills} / ${G.quota}`], ['HP', `${Math.ceil(G.hp)} / ${s.maxHp}`], ['攻撃', s.atk], ['防御', s.def], ['通常攻撃ダメージ', num(Math.round(G.basicDmg))],
    ...G.weapons.map((w) => [W[w.id].name, `${num(Math.round(w.dmgDone))}`])].map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
  show('pause');
}
function closePause() { show(''); G.state = 'play'; musicDuck(1); }

// ------------------------------------------------------------------ results
let lastWin = false;
function buildResults() {
  const el = h(`<div id="results" class="screen veil"><div class="panel"><h2></h2><div class="kv"></div><div class="rw"></div><div class="blist w"></div>
    <div class="row"><button class="btn primary" data-a="next">つぎのステージへ</button><button class="btn" data-a="again">もういちど</button><button class="btn ghost" data-a="home">ホームへ</button></div></div></div>`);
  el.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest<HTMLElement>('[data-a]')?.dataset.a; if (!a) return; click();
    if (a === 'next') { selStage = G.stage + 1; beginRun(selStage); }
    if (a === 'again') beginRun(G.stage);
    if (a === 'home') { selStage = Math.min(meta.cleared + 1, lastWin ? G.stage + 1 : G.stage); showTitle(); }
  });
  bindHover(el); app.appendChild(el); screens.results = el;
}
ui.results = (win, r: Rewards) => {
  lastWin = win;
  const el = screens.results; const t = $('h2', el); t.textContent = win ? 'ステージクリア！' : 'まけちゃった…'; t.className = win ? 'win' : 'lose';
  $('.kv', el).innerHTML = `<div><b>${G.kills}</b><small>たおした数</small></div><div><b>${img('coin')}+${num(r.gold)}</b><small>ゴールド</small></div><div><b><i class="stone"></i>+${r.stones}</b><small>${r.first ? '初回クリア' : '石'}</small></div><div><b>${Math.round(G.t)}秒</b><small>タイム</small></div>`;
  $('.rw', el).innerHTML = r.gear ? `<div class="gitem rb-${r.gear.rar} drop">${img(GEAR_ICON[r.gear.slot])}<div><b>${gearName(r.gear)}</b><small>${rar(r.gear.rar)} ${SLOT_JP[r.gear.slot]}・${gearLine(r.gear)}</small></div><span class="by">GET!</span></div>` : (win ? '' : '<div class="hint">キャラのレベルやそうびを強化して、もういちど挑戦しよう！</div>');
  const list = [{ n: '通常攻撃', d: G.basicDmg, ic: 'w_slash' }, ...G.weapons.map((w) => ({ n: W[w.id].name, d: w.dmgDone, ic: 'w_' + w.id }))]; const maxD = Math.max(1, ...list.map((x) => x.d));
  $('.blist', el).innerHTML = list.map((x) => `<div class="bitem">${img(x.ic)}<div class="grow">${x.n}<div class="bar" style="width:${(x.d / maxD) * 100}%"></div></div><span class="dmg">${num(Math.round(x.d))}</span></div>`).join('');
  $('[data-a=next]', el).style.display = win ? '' : 'none';
  $('#hud').classList.remove('show');
  show('results'); sfx(win ? 'evolve' : 'back', { vol: 0.5 });
};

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
  ['キャラクター VRoid Studio サンプルモデル（AvatarSample D/E/F/G, D_Darkness, HairSample, 桜田/千駄ヶ谷）', 'VRoid Project（pixiv）', 'CC0'],
  ['アニメーション Universal Animation Library', 'Quaternius', 'CC0'],
  ['モンスター Cute Animated Monsters / Animated Monster Pack', 'Quaternius', 'CC0'],
  ['自然 Stylized Nature MegaKit', 'Quaternius', 'CC0'],
  ['アイテム Ultimate RPG Items Pack', 'Quaternius', 'CC0'],
  ['武器 KayKit Adventurers', 'Kay Lousberg', 'CC0'],
  ['クリスタル Large Crystal', 'AnyRPG（OpenGameArt）', 'CC0'],
  ['ポーション Potion_1', 'OwlishMedia（OpenGameArt）', 'CC0'],
  ['氷の質感 Ice003', 'ambientCG', 'CC0'],
  ['炎・爆発・けむり VFX Image Sequences', 'Unity Technologies', 'CC0'],
  ['パーティクル Particle Pack', 'Kenney', 'CC0'],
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
  ['フォント M PLUS Rounded 1c', 'M+ FONTS Project', 'SIL OFL 1.1'],
  ['three.js / three-vrm', 'three.js authors / pixiv', 'MIT'],
];
function buildCredits() {
  const el = h(`<div id="credits" class="screen veil"><div class="panel"><button class="close" data-a="back">×</button><h2>クレジット</h2><div class="credits"><table>${CREDITS.map(([a, b, c]) => `<tr><td>${a}</td><td>${b}</td><td>${c}</td></tr>`).join('')}</table>
    <p style="text-align:center">すべての素材は外部の配布物です。キャラクター名はゲーム内オリジナルです。</p></div></div></div>`);
  el.addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('[data-a=back]')) { sfx('back', { vol: 0.5 }); show('title'); } });
  app.appendChild(el); screens.credits = el;
}

// ------------------------------------------------------------------ banners & misc
const bannerQ: { t: string; s?: string; c?: string }[] = []; let bannerBusy = false;
function nextBanner() {
  const b = bannerQ.shift(); if (!b) { bannerBusy = false; return; } bannerBusy = true;
  const el = h(`<div class="banner ${b.c ?? ''}"><div class="t">${b.t}</div>${b.s ? `<div class="s">${b.s}</div>` : ''}</div>`); document.body.appendChild(el);
  setTimeout(() => { el.remove(); nextBanner(); }, 2300);
}
ui.banner = (t, s, c) => { bannerQ.push({ t, s, c }); if (bannerQ.length > 3) bannerQ.shift(); if (!bannerBusy) nextBanner(); };
ui.bossBar = (name) => { bossName = name; const b = $('.boss', hud); b.classList.toggle('show', !!name); if (name) $('.n', b).textContent = BOSS_JP[name] ?? name; };
ui.hud = updateHud;
ui.skillCast = (k) => {
  const b = hud.querySelectorAll<HTMLElement>('.sk')[k]; if (b) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
  const s = G.skills[k]; const el = h(`<div class="castname">${img('w_' + s.id)}<b>${W[s.id].name}</b></div>`); document.body.appendChild(el); setTimeout(() => el.remove(), 1300);
};

window.addEventListener('keydown', (e) => {
  if (G.state === 'play' && !onTitle) {
    const n = parseInt(e.key); if (n >= 1 && n <= 3) castSkill(n - 1);
    if (e.key === 'a' || e.key === 'A') ($('.tg.auto', hud) as HTMLElement).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
  }
});
export function pollPause() {
  if (!input.pausePressed) return; input.pausePressed = false;
  if (G.state === 'play') openPause(); else if (G.state === 'pause' && screens.pause.classList.contains('show')) closePause();
}

export function buildUI() {
  buildHome(); buildChars(); buildPicker(); buildSkills(); buildGacha(); buildGear(); buildHud(); buildPause(); buildResults(); buildSettings(); buildCredits();
  void THEMES; void toast;
}
