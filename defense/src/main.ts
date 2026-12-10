// どうぶつ大戦線: 画面の切り替え・メニュー・バトルの操作盤・描画ループ
import './style.css';
import '@fontsource/m-plus-rounded-1c/500.css';
import '@fontsource/m-plus-rounded-1c/800.css';
import '@fontsource/dela-gothic-one/400.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { loadMotions } from './motion';
import { loadAssetMap, progress, url } from './assets';
import { audio } from './audio';
import { TitleView } from './title';
import { Battle, type BattleResult } from './battle';
import { Overlay } from './overlay';
import {
  ALL_STAGES, CHAPTERS, ENEMY_BY_ID, ENVS, EVOLVE_LV, MAX_LV, RESEARCH, TRAIT_ICON, TRAIT_NAME, UNITS, UNIT_BY_ID,
  lvCost, lvMult, researchCost, type Stage, type UnitDef,
} from './data';
import { load, reset, store, TEAM_SIZE } from './save';

const $ = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector(q) as T;
const $$ = <T extends HTMLElement = HTMLElement>(q: string) => [...document.querySelectorAll(q)] as T[];
const thumb = (k: 'u' | 'e', id: string) => url(`assets/ui/thumbs/${k}_${id}.webp`);
const fmt = (n: number) => Math.floor(n).toLocaleString();
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const save = load();
audio.vol.bgm = save.opt.bgm;
audio.vol.sfx = save.opt.sfx;

// ---------- 描画 ----------
const canvas = $<HTMLCanvasElement>('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.55, 0.88);
composer.addPass(renderPass);
composer.addPass(bloom);
composer.addPass(new OutputPass());

function applyQuality() {
  const q = save.opt.quality;
  const dpr = Math.min(window.devicePixelRatio || 1, q === 'high' ? 2 : q === 'mid' ? 1.5 : 1);
  renderer.setPixelRatio(dpr);
  composer.setPixelRatio(dpr);
  renderer.shadowMap.enabled = q !== 'low';
  bloom.enabled = q !== 'low';
  resize();
}

const title = new TitleView();
let battle: Battle | null = null;
const overlay = new Overlay($('#ov'));

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  title.resize(w, h);
  battle?.resize(w, h);
  overlay.resize(w, h);
  document.documentElement.classList.toggle('portrait', w / h < 1.15);
}
window.addEventListener('resize', resize);

// ---------- 画面 ----------
type ScreenId = 'boot' | 'title' | 'home' | 'map' | 'team' | 'lab' | 'battle';
let screen: ScreenId = 'boot';
function show(id: ScreenId) {
  screen = id;
  for (const el of $$('.screen')) el.hidden = el.id !== id;
  $('#hud').hidden = id !== 'battle';
  $('#topbar').hidden = !(id === 'home' || id === 'map' || id === 'team' || id === 'lab');
  title.focus = id === 'title' ? 0 : 1;
  $('#topbar .back').hidden = id === 'home';
  refreshTop();
  if (id === 'home') { void audio.bgm('title'); void title.setCast(save.team.filter((x): x is string => !!x)); }
  if (id === 'map' || id === 'team' || id === 'lab') void audio.bgm('map');
  if (id === 'map') renderMap();
  if (id === 'team') renderTeam();
  if (id === 'lab') renderLab();
}
function refreshTop() {
  $('#xpNum').textContent = fmt(save.xp);
  const cleared = ALL_STAGES.filter((s) => save.cleared[s.id]).length;
  $('#progNum').textContent = `${cleared} / ${ALL_STAGES.length}`;
}
function click() { audio.play('click', { vol: 0.5 }); }
function persist() { store(save); refreshTop(); }

// どこかを最初に触ったら音を起こす
const wake = () => { audio.unlock(); audio.resumeBgmIfNeeded(); };
window.addEventListener('pointerdown', wake);
window.addEventListener('keydown', wake);

// ---------- タイトル ----------
$('#title').addEventListener('click', () => {
  audio.unlock();
  audio.play('gong', { vol: 0.7, jitter: 0 });
  show('home');
});

// ---------- ホーム ----------
for (const b of $$('[data-go]')) {
  b.addEventListener('click', (ev) => {
    ev.stopPropagation();
    click();
    show(b.dataset.go as ScreenId);
  });
}
$('#optBtn').addEventListener('click', () => { click(); openOptions(); });

// ---------- ステージ選択 ----------
let mapChapter = 0;
function stageUnlocked(s: Stage) {
  const i = ALL_STAGES.indexOf(s);
  return i === 0 || !!save.cleared[ALL_STAGES[i - 1].id];
}
function renderMap() {
  // まだのステージがある章をはじめに開く
  if (mapChapter < 0) mapChapter = 0;
  const tabs = CHAPTERS.map((c, i) => {
    const open = stageUnlocked(c.stages[0]);
    const done = c.stages.every((s) => save.cleared[s.id]);
    return `<button class="ctab ${i === mapChapter ? 'on' : ''} env-${c.env}" data-c="${i}" ${open ? '' : 'disabled'}>${open ? '' : '🔒'}${esc(c.name.split(' ')[0])}${done ? ' ★' : ''}</button>`;
  }).join('');
  const ch = CHAPTERS[mapChapter];
  const cards = ch.stages.map((s) => {
    const open = stageUnlocked(s);
    const done = save.cleared[s.id] ?? 0;
    const foes = [...new Set(s.spawns.map((x) => x.e))];
    const rw = s.reward && !save.owned.includes(s.reward) ? `<div class="reward"><img src="${thumb('u', s.reward)}" alt=""><span>クリアで仲間に!</span></div>` : '';
    return `<button class="stage ${open ? '' : 'locked'} ${done ? 'done' : ''} ${s.boss ? 'boss' : ''}" data-s="${s.id}" ${open ? '' : 'disabled'}>
      <div class="sid">${s.id}${s.boss ? '<em>BOSS</em>' : ''}</div>
      <div class="sname">${open ? esc(s.name) : '???'}</div>
      <div class="foes">${open ? foes.map((e) => `<img src="${thumb('e', e)}" alt="">`).join('') : ''}</div>
      <div class="sinfo">${done ? `<span class="clr">★ クリア ${done}回</span>` : open ? '<span class="new">NEW</span>' : '🔒'}<span>XP ${fmt(s.xp)}</span></div>
      ${open ? rw : ''}
    </button>`;
  }).join('');
  $('#map .body').innerHTML = `<div class="ctabs">${tabs}</div><h2 class="chname">${esc(ch.name)}</h2><div class="stages">${cards}</div>`;
  $('#map').className = 'screen menu env-' + ch.env;
  for (const b of $$('#map .ctab')) b.addEventListener('click', () => { click(); mapChapter = +b.dataset.c!; renderMap(); });
  for (const b of $$('#map .stage')) b.addEventListener('click', () => { click(); openStage(ALL_STAGES.find((s) => s.id === b.dataset.s)!); });
}
function openStage(s: Stage) {
  const foes = [...new Set(s.spawns.map((x) => x.e))].map((id) => ENEMY_BY_ID.get(id)!);
  const team = save.team.filter((x): x is string => !!x);
  modal(`
    <div class="stageInfo">
      <div class="sid big">${s.id} ${s.boss ? '<em>BOSS</em>' : ''}</div>
      <h2>${esc(s.name)}</h2>
      ${s.tip ? `<p class="tip">💡 ${esc(s.tip)}</p>` : ''}
      <h3>出てくる敵</h3>
      <div class="foeList">${foes.map((e) => `<div class="foe ${e.boss ? 'boss' : ''}"><img src="${thumb('e', e.id)}" alt=""><b>${esc(e.name)}</b><span>${e.traits.map((t) => TRAIT_ICON[t]).join('')}</span></div>`).join('')}</div>
      <div class="kv"><span>敵の城</span><b>${fmt(s.baseHp)}</b><span>もらえるXP</span><b>${fmt(s.xp)}${save.cleared[s.id] ? '' : ' ×2(初回)'}</b></div>
      <h3>出撃メンバー</h3>
      <div class="miniTeam">${team.map((id) => `<img src="${thumb('u', id)}" alt="" class="${save.evo[id] ? 'evo' : ''}">`).join('') || '<span class="warn">編成にキャラがいません</span>'}</div>
      <div class="btnRow">
        <button class="ghost" data-act="team">編成する</button>
        <button class="go" data-act="go" ${team.length ? '' : 'disabled'}>出撃!</button>
      </div>
    </div>`, (act) => {
    if (act === 'team') { closeModal(); show('team'); }
    if (act === 'go') { closeModal(); void startBattle(s); }
  });
}

// ---------- 編成・強化 ----------
let sel: string = save.team.find((x) => x) ?? UNITS[0].id;
function stats(u: UnitDef) {
  const lv = save.lv[u.id] ?? 1;
  const k = lvMult(lv) * (save.evo[u.id] ? 1.25 : 1);
  return { lv, hp: Math.round(u.hp * k), atk: Math.round(u.atk * k), dps: Math.round((u.atk * k) / u.rate) };
}
function unitName(u: UnitDef) { return save.evo[u.id] ? u.name2 : u.name; }
function rewardStage(id: string) { return ALL_STAGES.find((s) => s.reward === id); }
function renderTeam() {
  const slots = Array.from({ length: TEAM_SIZE }, (_, i) => {
    const id = save.team[i];
    const u = id ? UNIT_BY_ID.get(id)! : null;
    return `<button class="slot ${u ? '' : 'empty'} ${id === sel ? 'sel' : ''} ${id && save.evo[id] ? 'evo' : ''}" data-i="${i}">${u ? `<img src="${thumb('u', u.id)}" alt=""><span class="cost">${u.cost}円</span>` : `<span class="n">${(i + 1) % 10}</span>`}</button>`;
  }).join('');
  const roster = UNITS.map((u) => {
    const own = save.owned.includes(u.id);
    const inTeam = save.team.includes(u.id);
    return `<button class="card ${own ? '' : 'locked'} ${inTeam ? 'in' : ''} ${u.id === sel ? 'sel' : ''} ${save.evo[u.id] ? 'evo' : ''}" data-u="${u.id}">
      <img src="${thumb('u', u.id)}" alt=""><b>${own ? esc(unitName(u)) : '???'}</b>${own ? `<span class="lv">Lv.${save.lv[u.id]}</span>` : ''}${inTeam ? '<i class="chk">✔</i>' : ''}</button>`;
  }).join('');
  $('#team .body').innerHTML = `<div class="teamTop"><h3>出撃メンバー <small>(タップで外す・最大${TEAM_SIZE})</small></h3><div class="slots">${slots}</div></div>
    <div class="teamMain"><div class="roster">${roster}</div><div class="detail" id="detail"></div></div>`;
  for (const b of $$('#team .slot')) b.addEventListener('click', () => {
    const i = +b.dataset.i!;
    const id = save.team[i];
    if (!id) return;
    if (sel === id) { save.team[i] = null; compactTeam(); audio.play('pop2', { vol: 0.5 }); persist(); }
    else { sel = id; click(); }
    renderTeam();
  });
  for (const b of $$('#team .card')) b.addEventListener('click', () => {
    const id = b.dataset.u!;
    if (sel === id && save.owned.includes(id)) toggleTeam(id);
    else click();
    sel = id;
    renderTeam();
  });
  renderDetail();
}
function compactTeam() {
  const t = save.team.filter((x) => x);
  save.team = [...t, ...Array(TEAM_SIZE - t.length).fill(null)];
}
function toggleTeam(id: string) {
  const i = save.team.indexOf(id);
  if (i >= 0) { save.team[i] = null; compactTeam(); audio.play('pop2', { vol: 0.5 }); }
  else {
    const j = save.team.indexOf(null);
    if (j < 0) { audio.play('error', { vol: 0.5 }); toast('編成がいっぱいです'); return; }
    save.team[j] = id;
    audio.play('pop', { vol: 0.6 });
  }
  persist();
}
function renderDetail() {
  const u = UNIT_BY_ID.get(sel)!;
  const own = save.owned.includes(u.id);
  const s = stats(u);
  const evo = !!save.evo[u.id];
  const specials: string[] = [];
  if (u.area) specials.push('範囲攻撃');
  if (u.strong?.length) specials.push(`${u.strong.map((t) => TRAIT_NAME[t]).join('・')}にめっぽう強い`);
  if (u.knock) specials.push(`${Math.round(u.knock * 100)}%でふっとばす`);
  if (u.slow) specials.push(`${Math.round(u.slow * 100)}%で動きを止める`);
  if (u.crit) specials.push(`${Math.round(u.crit * 100)}%で会心の一撃`);
  if (u.wave) specials.push('波動で前へ攻撃');
  const rs = rewardStage(u.id);
  let actions = '';
  if (!own) {
    const canBuy = u.unlock > 0 && save.xp >= u.unlock;
    actions = `${u.unlock > 0 ? `<button class="go" data-act="unlock" ${canBuy ? '' : 'disabled'}>XP ${fmt(u.unlock)} で仲間にする</button>` : ''}${rs ? `<p class="hint">ステージ ${rs.id}「${esc(rs.name)}」の初クリアでも仲間になる</p>` : ''}`;
  } else {
    const c = lvCost(s.lv);
    const maxed = s.lv >= MAX_LV;
    const evoCost = lvCost(EVOLVE_LV) * 3;
    actions = `<button class="go" data-act="lv" ${maxed || save.xp < c ? 'disabled' : ''}>${maxed ? 'レベル最大' : `レベルアップ <small>XP ${fmt(c)}</small>`}</button>
      ${evo ? '' : `<button class="evoBtn" data-act="evo" ${s.lv >= EVOLVE_LV && save.xp >= evoCost ? '' : 'disabled'}>${s.lv >= EVOLVE_LV ? `進化する <small>XP ${fmt(evoCost)}</small>` : `Lv.${EVOLVE_LV}で進化できる`}</button>`}
      <button class="ghost" data-act="team">${save.team.includes(u.id) ? '編成から外す' : '編成に入れる'}</button>`;
  }
  $('#detail').innerHTML = `
    <div class="dHead ${own ? '' : 'locked'} ${evo ? 'evo' : ''}"><img src="${thumb('u', u.id)}" alt="">
      <div><div class="role">${esc(u.role)}</div><h2>${own ? esc(unitName(u)) : '???'}</h2>${own ? `<div class="lvBig">Lv.<b>${s.lv}</b><small>/${MAX_LV}</small>${evo ? ' <em>進化済み</em>' : ''}</div>` : ''}</div></div>
    <p class="desc">${esc(u.desc)}</p>
    ${u.ult ? `<p class="ultInfo">⚡ 必殺技「${esc(u.ult.name)}」<small>${u.ult.every}回の攻撃ごと</small></p>` : ""}
    <div class="st">
      <span>体力</span><b>${fmt(s.hp)}</b><span>攻撃力</span><b>${fmt(s.atk)}</b>
      <span>毎秒ダメージ</span><b>${fmt(s.dps)}</b><span>射程</span><b>${u.range < 2.5 ? '近い' : u.range < 5 ? 'ふつう' : '遠い'} (${u.range}m)</b>
      <span>速さ</span><b>${u.speed >= 3 ? 'はやい' : u.speed >= 1.8 ? 'ふつう' : 'おそい'}</b><span>ふっとび</span><b>${u.kb}回</b>
      <span>コスト</span><b>${u.cost}円</b><span>再出撃</span><b>${u.cd}秒</b>
    </div>
    ${specials.length ? `<div class="sp">${specials.map((x) => `<span>${esc(x)}</span>`).join('')}</div>` : ''}
    <div class="acts">${actions}</div>`;
  for (const b of $$('#detail [data-act]')) b.addEventListener('click', () => {
    const a = b.dataset.act;
    if (a === 'unlock' && save.xp >= u.unlock) {
      save.xp -= u.unlock; save.owned.push(u.id); save.lv[u.id] = 1;
      if (save.team.includes(null)) save.team[save.team.indexOf(null)] = u.id;
      audio.play('jingle_clear', { vol: 0.6, jitter: 0 }); toast(`${u.name} が仲間になった!`);
    }
    if (a === 'lv') {
      const c = lvCost(s.lv);
      if (save.xp >= c && s.lv < MAX_LV) { save.xp -= c; save.lv[u.id] = s.lv + 1; audio.play('levelup', { vol: 0.7 }); }
    }
    if (a === 'evo') {
      const c = lvCost(EVOLVE_LV) * 3;
      if (save.xp >= c) { save.xp -= c; save.evo[u.id] = true; audio.play('powerup', { vol: 0.8 }); toast(`${u.name} は ${u.name2} に進化した!`); }
    }
    if (a === 'team') toggleTeam(u.id);
    persist();
    renderTeam();
  });
}

// ---------- 研究 ----------
function renderLab() {
  $('#lab .body').innerHTML = `<h2>研究所 <small>ずっと効く強化</small></h2><div class="labList">${RESEARCH.map((r) => {
    const lv = save.research[r.id] ?? 0;
    const c = researchCost(r, lv);
    const max = lv >= r.max;
    return `<div class="lab"><div class="lname"><b>${esc(r.name)}</b><span>${esc(r.desc)}</span></div>
      <div class="pips">${Array.from({ length: r.max }, (_, i) => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</div>
      <button class="go" data-r="${r.id}" ${max || save.xp < c ? 'disabled' : ''}>${max ? '最大' : `XP ${fmt(c)}`}</button></div>`;
  }).join('')}</div>`;
  for (const b of $$('#lab [data-r]')) b.addEventListener('click', () => {
    const r = RESEARCH.find((x) => x.id === b.dataset.r)!;
    const lv = save.research[r.id] ?? 0;
    const c = researchCost(r, lv);
    if (save.xp < c || lv >= r.max) return;
    save.xp -= c;
    save.research[r.id] = lv + 1;
    audio.play('levelup', { vol: 0.7 });
    persist();
    renderLab();
  });
}

// ---------- 小窓 ----------
let modalCb: ((act: string) => void) | null = null;
function modal(html: string, cb: (act: string) => void, cls = '') {
  const m = $('#modal');
  m.className = cls;
  m.querySelector('.box')!.innerHTML = html;
  m.hidden = false;
  modalCb = cb;
}
function closeModal() { $('#modal').hidden = true; modalCb = null; }
$('#modal').addEventListener('click', (e) => {
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (t && modalCb) { click(); modalCb(t.dataset.act!); return; }
  if (e.target === $('#modal') && !$('#modal').classList.contains('sticky')) closeModal();
});
function toast(text: string) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = text;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2400);
}
function openOptions(inBattle = false) {
  const q = save.opt.quality;
  modal(`<div class="opts"><h2>${inBattle ? '一時停止' : '設定'}</h2>
    <label>BGM <input type="range" min="0" max="1" step="0.05" value="${save.opt.bgm}" id="oBgm"></label>
    <label>効果音 <input type="range" min="0" max="1" step="0.05" value="${save.opt.sfx}" id="oSfx"></label>
    <div class="qual">画質 ${(['high', 'mid', 'low'] as const).map((v) => `<button class="${q === v ? 'on' : ''}" data-q="${v}">${{ high: '高', mid: '中', low: '低' }[v]}</button>`).join('')}</div>
    <div class="btnRow">${inBattle ? '<button class="ghost" data-act="retire">撤退する</button><button class="ghost" data-act="retry">やり直す</button><button class="go" data-act="close">つづける</button>'
      : '<button class="danger" data-act="reset">データを消す</button><button class="go" data-act="close">閉じる</button>'}</div>
    ${inBattle ? '<p class="keys"><b>1〜0</b> 出撃 <b>Space</b> どうぶつ砲 <b>W</b> おさいふ <b>←→ / ドラッグ</b> 見回す <b>ホイール</b> 拡大</p>' : '<p class="credit">素材: Polygonal Mind 100Avatars / Quaternius / Poly Haven / OpenGameArt の作者の皆さま(詳しくは README)</p>'}
  </div>`, (act) => {
    if (act === 'close') { closeModal(); if (battle) battle.paused = false; }
    if (act === 'retire' && battle) { closeModal(); endBattle(); show('map'); }
    if (act === 'retry' && battle) { const st = battle.setup.stage; closeModal(); endBattle(); void startBattle(st); }
    if (act === 'reset') {
      // 2回押すと消える(確認ダイアログが使えない環境でも動くように)
      const b = $('#modal [data-act="reset"]');
      if (b.dataset.armed) { reset(); location.reload(); }
      else { b.dataset.armed = '1'; b.textContent = 'もう一度押すと消えます'; }
    }
  }, inBattle ? 'sticky' : '');
  $<HTMLInputElement>('#oBgm').addEventListener('input', (e) => { save.opt.bgm = +(e.target as HTMLInputElement).value; audio.vol.bgm = save.opt.bgm; audio.applyVol(); store(save); });
  $<HTMLInputElement>('#oSfx').addEventListener('input', (e) => { save.opt.sfx = +(e.target as HTMLInputElement).value; audio.vol.sfx = save.opt.sfx; audio.applyVol(); audio.play('coin', { vol: 0.6 }); store(save); });
  for (const b of $$('#modal [data-q]')) b.addEventListener('click', () => {
    save.opt.quality = b.dataset.q as 'high' | 'mid' | 'low';
    store(save); applyQuality();
    for (const x of $$('#modal [data-q]')) x.classList.toggle('on', x === b);
  });
}

// ---------- バトル ----------
let loadingBattle = false;
async function startBattle(st: Stage) {
  if (loadingBattle) return;
  loadingBattle = true;
  const ld = $('#loading');
  ld.hidden = false;
  ld.querySelector('.ltitle')!.textContent = `${st.id} ${st.name}`;
  void audio.bgm(null, 0.5);
  const team = [...save.team];
  const ch = CHAPTERS.findIndex((c) => c.stages.includes(st));
  const b = new Battle(renderer, {
    stage: st, team, chapter: ch,
    level: (id) => save.lv[id] ?? 1,
    evolved: (id) => !!save.evo[id],
    research: (id) => save.research[id] ?? 0,
  }, overlay);
  try {
    await b.load();
  } catch (e) {
    console.error(e);
    ld.hidden = true;
    loadingBattle = false;
    toast('読み込みに失敗しました');
    b.dispose();
    return;
  }
  battle = b;
  b.speed = save.opt.speed2 ? 2 : 1;
  renderer.toneMappingExposure = ENVS[st.env].exposure;
  b.onEnd = (r) => onResult(r);
  b.onBoss = (name) => banner(`ボス出現!<small>${esc(name)}</small>`, 'boss');
  b.onBanner = (t, c) => banner(esc(t), c);
  b.onUlt = (u, cut) => cutIn(u, cut);
  buildHud(b);
  resize();
  ld.hidden = true;
  loadingBattle = false;
  show('battle');
  void audio.bgm(st.bgm, 1.2);
  banner(`<small>${esc(st.id)}</small>${esc(st.name)}`, 'stage');
}
function endBattle() {
  if (!battle) return;
  battle.dispose();
  battle = null;
  renderer.toneMappingExposure = 1;
  overlay.clear();
}
// 必殺技のカットイン(画面を横切る帯 + 白い閃光)
function cutIn(u: UnitDef, full: boolean) {
  const U = u.ult!;
  const c = '#' + U.color.toString(16).padStart(6, '0');
  const fl = $('#scrFlash');
  fl.style.setProperty('--c', c);
  fl.classList.remove('on'); void fl.offsetWidth; fl.classList.add('on');
  if (!full) return;
  const el = document.createElement('div');
  el.className = 'cutin';
  el.style.setProperty('--c', c);
  el.innerHTML = `<div class="band"><img src="${thumb('u', u.id)}" alt=""><div class="txt"><small>${esc(save.evo[u.id] ? u.name2 : u.name)}</small><b>${esc(U.name)}</b></div></div>`;
  $('#cutins').appendChild(el);
  setTimeout(() => el.remove(), 1300);
}
function banner(html: string, cls = '') {
  const el = document.createElement('div');
  el.className = 'banner ' + cls;
  el.innerHTML = `<div>${html}</div>`;
  $('#banners').appendChild(el);
  setTimeout(() => el.remove(), cls === 'boss' ? 3200 : 2200);
}

interface HudRefs { btns: HTMLButtonElement[]; last: string[] }
let hud: HudRefs = { btns: [], last: [] };
function buildHud(b: Battle) {
  const wrap = $('#units');
  const rows = Math.max(1, Math.ceil((b.slots.reduce((n, u, i) => (u ? i + 1 : n), 0)) / 5));
  wrap.innerHTML = b.slots.slice(0, rows * 5).map((u, i) => u ? `<button class="ub ${save.evo[u.id] ? 'evo' : ''}" data-i="${i}"><img src="${thumb('u', u.id)}" alt=""><span class="cost">${u.cost}<small>円</small></span><i class="cdv"></i><kbd>${(i + 1) % 10}</kbd></button>` : `<button class="ub empty" disabled></button>`).join('');
  hud = { btns: $$<HTMLButtonElement>('#units .ub'), last: [] };
  hud.btns.forEach((btn, i) => btn.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (battle?.deploy(i)) btn.classList.add('tap'); setTimeout(() => btn.classList.remove('tap'), 140); }));
  $('#stageName').textContent = `${b.setup.stage.id} ${b.setup.stage.name}`;
  $('#spdBtn').classList.toggle('on', b.speed > 1);
}
$('#walletBtn').addEventListener('pointerdown', (e) => { e.stopPropagation(); battle?.upgradeWallet(); });
$('#cannonBtn').addEventListener('pointerdown', (e) => { e.stopPropagation(); battle?.fireCannon(); });
$('#pauseBtn').addEventListener('click', () => { if (!battle || battle.ended) return; click(); battle.paused = true; openOptions(true); });
$('#spdBtn').addEventListener('click', () => {
  if (!battle) return;
  click();
  battle.speed = battle.speed > 1 ? 1 : 2;
  save.opt.speed2 = battle.speed > 1;
  store(save);
  $('#spdBtn').classList.toggle('on', battle.speed > 1);
});
$('#camBtn').addEventListener('click', () => {
  if (!battle) return;
  click();
  battle.autoCam = !battle.autoCam;
  $('#camBtn').classList.toggle('on', battle.autoCam);
});
// 小さな地図を押すとそこへ
$('#radar').addEventListener('pointerdown', (e) => {
  e.stopPropagation();
  if (!battle) return;
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  const k = (e.clientX - r.left) / r.width;
  battle.jumpTo(battle.xE + (battle.xP - battle.xE) * k);
});

function updateHud(b: Battle) {
  const mh = `${fmt(b.money)}<small>/${fmt(b.wallet.max)}円</small>`;
  const me = $('#money');
  if (me.dataset.h !== mh) { me.dataset.h = mh; me.innerHTML = mh; }
  const w = b.wallet;
  const wb = $('#walletBtn');
  wb.classList.toggle('ready', !!w.up && b.money >= w.up);
  const wh = `<b>Lv.${w.lv}</b><span>${w.up ? `${fmt(w.up)}円` : 'MAX'}</span><i>おさいふ</i>`;
  if (wb.dataset.h !== wh) { wb.dataset.h = wh; wb.innerHTML = wh; }
  const cb = $('#cannonBtn');
  cb.style.setProperty('--p', String(b.cannon));
  cb.classList.toggle('ready', b.cannon >= 1);
  b.slots.forEach((u, i) => {
    if (!u) return;
    const btn = hud.btns[i];
    const cdMax = u.cd * (1 - 0.04 * (save.research.cd ?? 0));
    const cd = b.cd[i] / cdMax;
    const poor = b.money < u.cost;
    const key = `${poor ? 1 : 0}${cd > 0 ? Math.ceil(cd * 40) : 0}${b.canDeploy(i) ? 1 : 0}`;
    if (hud.last[i] === key) return;
    hud.last[i] = key;
    btn.classList.toggle('poor', poor);
    btn.classList.toggle('cd', cd > 0);
    btn.classList.toggle('ok', b.canDeploy(i));
    btn.style.setProperty('--cd', String(cd));
  });
  $('#bh0').style.width = `${(b.baseHp[0] / b.baseMax[0]) * 100}%`;
  $('#bh1').style.width = `${(b.baseHp[1] / b.baseMax[1]) * 100}%`;
  drawRadar(b);
}
const rc = $<HTMLCanvasElement>('#radar');
const rg = rc.getContext('2d')!;
function drawRadar(b: Battle) {
  const W = rc.width, H = rc.height;
  const r = b.radar();
  rg.clearRect(0, 0, W, H);
  rg.fillStyle = 'rgba(20,18,30,0.55)';
  rg.beginPath(); rg.roundRect(0, 0, W, H, H / 2); rg.fill();
  const x = (k: number) => 14 + k * (W - 28);
  rg.fillStyle = 'rgba(255,255,255,0.16)';
  rg.fillRect(x(r.view[0]), 3, Math.max(4, x(r.view[1]) - x(r.view[0])), H - 6);
  rg.fillStyle = '#ff5a6a';
  for (const k of r.e) { rg.beginPath(); rg.arc(x(k), H / 2 + 3, 3.2, 0, 7); rg.fill(); }
  rg.fillStyle = '#5ad1ff';
  for (const k of r.a) { rg.beginPath(); rg.arc(x(k), H / 2 - 3, 3.2, 0, 7); rg.fill(); }
  rg.font = '16px sans-serif'; rg.textAlign = 'center'; rg.textBaseline = 'middle';
  rg.fillText(r.boss ? '👿' : '🏯', 10, H / 2 + 1);
  rg.fillText('🏰', W - 10, H / 2 + 1);
}

function onResult(r: BattleResult) {
  const st = r.stage;
  let xp: number;
  let reward: UnitDef | null = null;
  const first = r.win && !save.cleared[st.id];
  if (r.win) {
    xp = st.xp * (first ? 2 : 1);
    save.cleared[st.id] = (save.cleared[st.id] ?? 0) + 1;
    save.best[st.id] = Math.min(save.best[st.id] ?? Infinity, Math.round(r.time));
    if (first && st.reward && !save.owned.includes(st.reward)) {
      reward = UNIT_BY_ID.get(st.reward)!;
      save.owned.push(reward.id);
      save.lv[reward.id] = 1;
      const j = save.team.indexOf(null);
      if (j >= 0) save.team[j] = reward.id;
    }
  } else {
    const dealt = battle ? 1 - battle.baseHp[1] / battle.baseMax[1] : 0;
    xp = Math.round(50 + st.xp * 0.3 * dealt);
  }
  save.xp += xp;
  persist();
  const last = st === ALL_STAGES[ALL_STAGES.length - 1];
  const i = ALL_STAGES.indexOf(st);
  const next = r.win && i + 1 < ALL_STAGES.length ? ALL_STAGES[i + 1] : null;
  if (r.win && last && first) setTimeout(() => audio.play('jingle_clear', { vol: 0.9, jitter: 0 }), 2600);
  modal(`<div class="result ${r.win ? 'win' : 'lose'}">
    <h2>${r.win ? (last && first ? '全ステージ制覇!' : 'ステージクリア!') : '城が落とされた…'}</h2>
    <div class="kv"><span>ステージ</span><b>${st.id} ${esc(st.name)}</b><span>タイム</span><b>${Math.floor(r.time / 60)}:${String(Math.floor(r.time % 60)).padStart(2, '0')}</b><span>倒した敵</span><b>${r.kills}</b></div>
    <div class="xpGain">+${fmt(xp)} <small>XP</small>${first ? '<em>初クリアボーナス ×2</em>' : ''}</div>
    ${reward ? `<div class="newUnit"><img src="${thumb('u', reward.id)}" alt=""><div><small>新しい仲間!</small><b>${esc(reward.name)}</b><span>${esc(reward.desc)}</span></div></div>` : ''}
    ${!r.win ? '<p class="hint">XPでキャラをレベルアップしたり、研究所で強化してから再挑戦しよう!</p>' : ''}
    ${last && first ? '<p class="hint">魔竜ダークネスを倒し、世界に平和が戻った! 遊んでくれてありがとう!</p>' : ''}
    <div class="btnRow"><button class="ghost" data-act="map">マップへ</button><button class="ghost" data-act="retry">もう一度</button>${next ? '<button class="go" data-act="next">次のステージ</button>' : `<button class="go" data-act="team">強化する</button>`}</div>
  </div>`, (act) => {
    closeModal();
    endBattle();
    if (act === 'map') { mapChapter = CHAPTERS.findIndex((c) => c.stages.includes(next ?? st)); show('map'); }
    if (act === 'retry') void startBattle(st);
    if (act === 'next' && next) void startBattle(next);
    if (act === 'team') show('team');
  }, 'sticky result-modal');
}

// バトル中の画面ドラッグ・ホイール・キー
let drag: { x: number; id: number } | null = null;
canvas.addEventListener('pointerdown', (e) => { if (battle) { drag = { x: e.clientX, id: e.pointerId }; canvas.setPointerCapture(e.pointerId); } });
canvas.addEventListener('pointermove', (e) => {
  if (!battle || !drag || drag.id !== e.pointerId) return;
  battle.pan(e.clientX - drag.x, window.innerWidth);
  drag.x = e.clientX;
});
// 2本指でつまむとズーム
const touches = new Map<number, { x: number; y: number }>();
let pinch = 0;
canvas.addEventListener('pointerdown', (e) => { touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (touches.size === 2) { drag = null; pinch = pinchDist(); } });
canvas.addEventListener('pointermove', (e) => {
  if (!touches.has(e.pointerId)) return;
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (touches.size === 2 && battle && pinch > 0) { const d = pinchDist(); battle.zoom(pinch / Math.max(1, d)); pinch = d; }
});
function pinchDist() { const [a, b] = [...touches.values()]; return Math.hypot(a.x - b.x, a.y - b.y); }
const endDrag = (e: PointerEvent) => { drag = null; touches.delete(e.pointerId); if (touches.size < 2) pinch = 0; };
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
// ズームボタン
function zoomAll() {
  if (!battle) return;
  if (battle.zoomLevel > 0.85) battle.setDist(16);
  else { battle.setDist(battle.maxDist()); battle.jumpTo((battle.xP + battle.xE) / 2); }
}
for (const [id, fn] of [['#zIn', () => battle?.zoom(0.8)], ['#zOut', () => battle?.zoom(1.25)], ['#zAll', zoomAll]] as const) {
  $(id).addEventListener('pointerdown', (e) => { e.stopPropagation(); click(); fn(); });
}
canvas.addEventListener('wheel', (e) => { if (battle) { e.preventDefault(); battle.zoom(e.deltaY > 0 ? 1.1 : 0.9); } }, { passive: false });
const held = new Set<string>();
window.addEventListener('keydown', (e) => {
  if (!battle || screen !== 'battle') return;
  if (!$('#modal').hidden) { if (e.key === 'Escape' && !battle.ended) { closeModal(); battle.paused = false; } return; }
  const k = e.key.toLowerCase();
  if (/^[0-9]$/.test(k)) { const i = k === '0' ? 9 : +k - 1; const ok = battle.deploy(i); hud.btns[i]?.classList.toggle('tap', ok); setTimeout(() => hud.btns[i]?.classList.remove('tap'), 140); }
  else if (k === ' ' || k === 'c') { e.preventDefault(); battle.fireCannon(); }
  else if (k === 'w') battle.upgradeWallet();
  else if (k === 'escape' || k === 'p') $('#pauseBtn').click();
  else if (k === 'f') $('#spdBtn').click();
  else if (k === '-' || k === 'q') battle.zoom(1.25);
  else if (k === '=' || k === '+' || k === 'e') battle.zoom(0.8);
  else if (k === 'z') zoomAll();
  held.add(k);
});
window.addEventListener('keyup', (e) => held.delete(e.key.toLowerCase()));
document.addEventListener('visibilitychange', () => {
  if (document.hidden && battle && !battle.ended && !battle.paused) { battle.paused = true; openOptions(true); }
});

// ---------- ループ ----------
let last = performance.now();
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (battle && screen === 'battle') {
    if (held.has('arrowleft')) battle.pan(dt * 900, window.innerWidth);
    if (held.has('arrowright')) battle.pan(-dt * 900, window.innerWidth);
    battle.update(dt);
    updateHud(battle);
    renderPass.scene = battle.world.scene;
    renderPass.camera = battle.camera;
  } else {
    title.update(dt);
    renderPass.scene = title.world.scene;
    renderPass.camera = title.camera;
  }
  composer.render(dt);
}

// ---------- 起動 ----------
async function boot() {
  applyQuality();
  const bar = $('#bootBar');
  progress.onChange = () => { bar.style.width = `${(progress.done / Math.max(1, progress.total)) * 100}%`; };
  await loadAssetMap();
  await loadMotions(url('assets/anim/motions.json'));
  await title.load(renderer);
  await title.setCast(save.team.filter((x): x is string => !!x));
  renderer.compile(title.world.scene, title.camera);
  progress.onChange = () => {
    const lb = $('#loadBar');
    if (lb) lb.style.width = `${(progress.done / Math.max(1, progress.total)) * 100}%`;
  };
  requestAnimationFrame(frame);
  show('title');
  void audio.bgm('title');
  // 開発用: ?stage=1-2 ですぐバトル
  const q = new URLSearchParams(location.search);
  const sq = q.get('stage');
  if (sq) {
    const st = ALL_STAGES.find((s) => s.id === sq);
    if (q.get('unlock')) for (const u of UNITS) { if (!save.owned.includes(u.id)) save.owned.push(u.id); save.lv[u.id] = +q.get('unlock')!; }
    if (st) { show('home'); void startBattle(st); }
  }
}
boot().catch((e) => {
  console.error(e);
  $('#bootMsg').textContent = '読み込みに失敗しました。ページを再読み込みしてください。';
});

// オフライン用(本番のみ)
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
}

// デバッグ用
(window as unknown as { __game: unknown }).__game = { get battle() { return battle; }, save, startBattle, show };
