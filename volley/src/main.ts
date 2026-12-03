import '@fontsource/m-plus-rounded-1c/700.css';
import '@fontsource/m-plus-rounded-1c/800.css';
import './style.css';
import * as THREE from 'three';
import { createWorld } from './world';
import { Input } from './input';
import { loadMotions } from './motion';
import { Audio } from './audio';
import { Game, SKILLS, PLAYS, type Play, type Grade } from './game';
import { charFor, loadSave, writeSave, isOwned, reward, type CharDef } from './roster';
import { loadVrmRig, mannequinRig, Animator, type Rig } from './rig';
import { listSources, addLocal, removeLocal, loadBuffer, DUMMY, type CharSource } from './vrmStore';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const store = {
  get(k: string) { try { return localStorage.getItem('spike-stars:' + k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem('spike-stars:' + k, v); } catch { /* 保存できなくても続行 */ } },
};

// ---------- 描画 ----------
const canvas = $<HTMLCanvasElement>('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 120);

const audio = new Audio();
const input = new Input($('act'), $('swipe'));
const motionsP = loadMotions(`${import.meta.env.BASE_URL}assets/anim/motions.json`).catch((e) => console.warn('モーションを読み込めませんでした', e));
let diff = (store.get('diff') as 'easy' | 'normal' | 'hard') ?? 'normal';

function setDiff(d: typeof diff) {
  diff = d;
  store.set('diff', d);
  for (const b of $('diffSeg').querySelectorAll('button')) b.classList.toggle('on', b.dataset.v === d);
}
$('diffSeg').addEventListener('click', (e) => {
  const v = (e.target as HTMLElement).closest('button')?.dataset.v;
  if (v) setDiff(v as typeof diff);
});
setDiff(diff);

// ---------- キャラクター(図鑑・チーム編成) ----------
let sources: CharSource[] = [];
let chars: CharDef[] = [];
const save = loadSave();
const byId = (id: string) => chars.find((c) => c.id === id);

function renderCoins() {
  for (const el of document.querySelectorAll('.coinNum')) el.textContent = String(save.coins);
}
function fixTeam() {
  const owned = chars.filter((c) => isOwned(save, c));
  save.team = save.team.filter((id) => owned.some((c) => c.id === id)).slice(0, 2);
  for (const c of owned) if (save.team.length < 2 && !save.team.includes(c.id)) save.team.push(c.id);
  while (save.team.length < 2) save.team.push(save.team[0] ?? DUMMY.id);
  writeSave(save);
}
const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n);
function thumbHtml(c: CharDef) {
  return c.thumb ? `<img src="${c.thumb}" alt="" loading="lazy" />` : `<div class="noThumb">${c.name.slice(0, 1)}</div>`;
}
function esc(t: string) {
  return t.replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[m]!);
}
function renderTeam() {
  $('teamCards').innerHTML = save.team.map((id) => {
    const c = byId(id) ?? charFor(DUMMY.id, '');
    return `<div class="mini">${thumbHtml(c)}<div><b>${esc(c.name)}</b><small>${esc(c.passive.name)}</small></div></div>`;
  }).join('');
}
function renderCards() {
  $('cards').innerHTML = chars.map((c) => {
    const own = isOwned(save, c);
    const inTeam = save.team.includes(c.id);
    const btn = own
      ? `<button data-act="team" data-id="${esc(c.id)}" class="${inTeam ? 'on' : ''}">${inTeam ? 'チーム中' : 'チームに入れる'}</button>`
      : `<button data-act="buy" data-id="${esc(c.id)}" ${save.coins < c.cost ? 'disabled' : ''}>🪙${c.cost} で解放</button>`;
    return `<div class="card r${c.rarity} ${own ? '' : 'locked'} ${inTeam ? 'inTeam' : ''}">
      <div class="thumb">${thumbHtml(c)}${own ? '' : '<span class="lock">🔒</span>'}</div>
      <div class="info"><span class="stars">${stars(c.rarity)}</span><b>${esc(c.name)}</b><small>${esc(c.title)}</small>
      <p class="pv"><b>${esc(c.passive.name)}</b> ${esc(c.passive.desc)}</p>
      <p class="lic">${esc(c.author)} / ${esc(c.license)}</p>${btn}</div></div>`;
  }).join('');
  renderCoins();
}
$('cards').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  const c = b?.dataset.id ? byId(b.dataset.id) : undefined;
  if (!b || !c) return;
  if (b.dataset.act === 'buy' && save.coins >= c.cost) {
    save.coins -= c.cost;
    save.owned.push(c.id);
    popupTitle(`${c.name} が仲間になった!`);
  } else if (b.dataset.act === 'team') {
    if (save.team.includes(c.id)) {
      if (chars.filter((x) => isOwned(save, x)).length > 1) save.team = save.team.filter((x) => x !== c.id);
    } else {
      save.team = [...save.team.filter((x) => x !== c.id), c.id].slice(-2);
    }
  }
  fixTeam();
  renderCards();
  renderTeam();
});
function popupTitle(t: string) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = t;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1800);
}

async function refreshSources() {
  sources = await listSources();
  chars = [...sources.map((s) => charFor(s.id, s.name)), charFor(DUMMY.id, DUMMY.name)];
  // 本物のキャラがいるなら仮キャラは図鑑に出さない
  if (sources.length) chars = chars.filter((c) => c.id !== DUMMY.id);
  chars.sort((a, b) => Number(!isOwned(save, a)) - Number(!isOwned(save, b)) || a.rarity - b.rarity);
  fixTeam();
  renderTeam();
  renderCards();
  $('vrmDel').style.display = sources.some((s) => s.id.startsWith('local:')) ? '' : 'none';
}
$('collectBtn').addEventListener('click', () => { renderCards(); show('collection'); });
$('collectBack').addEventListener('click', () => { renderTeam(); show('title'); });
$<HTMLInputElement>('vrmFile').addEventListener('change', async (e) => {
  const files = Array.from((e.target as HTMLInputElement).files ?? []);
  for (const f of files) await addLocal(f);
  await refreshSources();
});
$('vrmDel').addEventListener('click', async () => {
  for (const s of sources) if (s.id.startsWith('local:')) await removeLocal(s.id);
  await refreshSources();
});
void refreshSources();

// 相手チーム: 自分のチーム以外からランダム(図鑑にいる未解放キャラも出てくる)
function pickOpponents(): CharDef[] {
  const pool = chars.filter((c) => !save.team.includes(c.id));
  const src = pool.length ? pool : chars;
  const a = src.splice(Math.floor(Math.random() * src.length), 1)[0] ?? charFor(DUMMY.id, '');
  const rest = src.length ? src : chars;
  const b = rest[Math.floor(Math.random() * rest.length)] ?? a;
  return [a, b];
}

const TEAM_COLORS = [0x2f8cff, 0x2f8cff, 0xff5050, 0xff5050];
async function buildRig(id: string, i: number): Promise<Rig> {
  if (id !== DUMMY.id) {
    try {
      return await loadVrmRig(await loadBuffer(id), id);
    } catch (err) {
      console.warn('VRMの読み込みに失敗', id, err);
    }
  }
  return mannequinRig(TEAM_COLORS[i], 'dummy');
}

// ---------- 作戦ボタン ----------
const playsEl = $('plays');
playsEl.innerHTML = PLAYS.map((p) => `<button data-play="${p.id}">${p.name}</button>`).join('');
const pickPlay = (e: Event) => {
  const b = (e.target as HTMLElement).closest('button');
  if (!b || !game) return;
  e.preventDefault();
  e.stopPropagation();
  game.humanPlay = b.dataset.play as Play;
};
playsEl.addEventListener('touchstart', pickPlay, { passive: false });
playsEl.addEventListener('mousedown', pickPlay);
function updatePlays() {
  const show = !!game && game.playWindow && game.phase === 'rally';
  playsEl.classList.toggle('show', show);
  if (game) for (const b of playsEl.querySelectorAll<HTMLButtonElement>('button')) b.classList.toggle('on', b.dataset.play === game.humanPlay);
}

// ---------- 試合 ----------
let world: Awaited<ReturnType<typeof createWorld>> | null = null;
const worldP = createWorld(renderer);
void worldP.then((w) => { world = w; }); // タイトルの背景にも体育館を出す
let game: Game | null = null;
let paused = false;

const popups = $('popups');
function popup(text: string, cls = '') {
  const el = document.createElement('span');
  el.className = 'pop ' + cls;
  el.textContent = text;
  popups.appendChild(el);
  while (popups.children.length > 3) popups.firstChild?.remove();
  setTimeout(() => el.remove(), 1150);
}

function show(id: string) {
  for (const s of ['title', 'collection', 'loading', 'pause', 'result']) $(s).hidden = s !== id;
  $('hud').hidden = id !== 'hud' && id !== 'pause';
  input.enabled = id === 'hud';
}

async function startMatch() {
  show('loading');
  $('loadingText').textContent = '読み込み中…';
  await audio.unlock();
  try {
    world = await worldP;
    await motionsP;
    const lineup = [...save.team.map((id) => byId(id) ?? charFor(DUMMY.id, '')), ...pickOpponents()];
    const rigs: Rig[] = [];
    for (let i = 0; i < 4; i++) {
      $('loadingText').textContent = `キャラクターを読み込み中… (${i + 1}/4)`;
      rigs.push(await buildRig(lineup[i].id, i));
    }
    $('oppName').textContent = `${lineup[2].name}・${lineup[3].name}`;
    $('myName').textContent = `${lineup[0].name}・${lineup[1].name}`;
    game?.dispose();
    game = new Game(world, rigs, SKILLS[diff], lineup.map((c) => c.passive), input, audio, {
      popup,
      judge,
      score(s, serveTeam) {
        $('s0').textContent = String(s[0]);
        $('s1').textContent = String(s[1]);
        $('sv0').classList.toggle('on', serveTeam === 0);
        $('sv1').classList.toggle('on', serveTeam === 1);
      },
      over(win, s) {
        audio.crowd(false);
        if (win) audio.play('applause', 1);
        setTimeout(() => {
          $('resultTitle').textContent = win ? '勝利!' : 'まけ…';
          $('resultScore').textContent = `${s[0]} - ${s[1]}`;
          const got = reward(win, s[0]);
          save.coins += got;
          writeSave(save);
          renderCoins();
          $('resultCoins').textContent = `🪙 +${got}(合計 ${save.coins})`;
          show('result');
        }, 2200);
      },
    });
    paused = false;
    if (import.meta.env.DEV) Object.assign(window, { __game: game, __input: input, __camera: camera });
    input.clear();
    show('hud');
    audio.crowd(true);
    popup('15点先取!', 'perfect');
    game.humanPlay = 'open';
  } catch (err) {
    console.error(err);
    $('loadingText').textContent = '読み込みに失敗しました: ' + (err as Error).message;
    setTimeout(() => show('title'), 2500);
  }
}

$('startBtn').addEventListener('click', () => void startMatch());
$('againBtn').addEventListener('click', () => void startMatch());
$('pauseBtn').addEventListener('click', () => { paused = true; show('pause'); });
$('pauseBtn').addEventListener('touchstart', (e) => { e.stopPropagation(); }, { passive: true });
$('resumeBtn').addEventListener('click', () => { paused = false; show('hud'); input.clear(); last = performance.now(); });
const quit = () => {
  game?.dispose();
  game = null;
  audio.crowd(false);
  show('title');
};
$('quitBtn').addEventListener('click', quit);
$('toTitleBtn').addEventListener('click', quit);
$('muteBtn').addEventListener('click', () => {
  audio.setMuted(!audio.muted);
  $('muteBtn').textContent = audio.muted ? '音: OFF' : '音: ON';
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game && !paused && !$('hud').hidden) { paused = true; show('pause'); }
});

// ---------- カメラ ----------
// 自分のチームの後ろ・少し高い所から、ネット越しに相手コートまで見わたす。
// 左右はボールと操作中の選手をゆるく追い、自分のスパイクでは少し寄る
const camLook = new THREE.Vector3(0.5, 1.0, 0);
const camPos = new THREE.Vector3(-14, 4.3, 0);
let camZ = 0, camIn = 0, camServe = 0;
const serveCam = new THREE.Vector3(), serveLook = new THREE.Vector3();
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = camera.aspect < 1 ? 64 : camera.aspect < 1.5 ? 50 : 43;
  camera.updateProjectionMatrix();
  document.body.classList.toggle('portrait', w < h);
}
window.addEventListener('resize', resize);
resize();

function updateCamera(dt: number) {
  let tz = 0, tin = 0, tserve = 0;
  if (game) {
    const b = game.ball.pos, c = game.controlled.pos;
    tz = THREE.MathUtils.clamp(b.z * 0.32 + c.z * 0.18, -2.3, 2.3);
    tin = Math.max(game.zoom, (1 - game.timeScale) / 0.45);
    // 自分のサーブは、サーバーの斜め後ろから
    const srv = game.server;
    if (srv && srv.team === 0 && (game.phase === 'serve' || game.phase === 'toss' || game.phase === 'intro')) {
      tserve = 1;
      serveCam.set(srv.pos.x - 4.4, 2.7, srv.pos.z * 0.7 + 1.3);
      serveLook.set(srv.pos.x + 9, 1.7, srv.pos.z * 0.25);
    }
  }
  camZ += (tz - camZ) * (1 - Math.exp(-2.2 * dt));
  camIn += (tin - camIn) * (1 - Math.exp(-4 * dt));
  camServe += (tserve - camServe) * (1 - Math.exp(-3 * dt));
  camPos.set(-12.6 + camIn * 2.4, 3.9 - camIn * 0.5, camZ * 0.75);
  camLook.set(0.8 - camIn * 0.5, 1.05 + camIn * 0.25, camZ);
  if (camServe > 0.001) {
    camPos.lerp(serveCam, camServe);
    camLook.lerp(serveLook, camServe);
  }
  camera.position.copy(camPos);
  const sh = game?.shake ?? 0;
  if (sh > 0) {
    camera.position.x += (Math.random() - 0.5) * sh * 0.5;
    camera.position.y += (Math.random() - 0.5) * sh;
    camera.position.z += (Math.random() - 0.5) * sh;
  }
  camera.lookAt(camLook);
}

// ---------- 輪とプロンプト ----------
const ringEl = $('ring');
const actEl = $('act');
const actLabel = $('actLabel');
const judgeEl = $('judge');
const v3 = new THREE.Vector3();
let judgeAt: THREE.Vector3 | null = null;
let judgeUntil = 0;
const JUDGE_TEXT: Record<Grade, string> = { early: '早い', nice: 'ナイス', late: '遅い' };
function judge(g: Grade, at: THREE.Vector3) {
  judgeEl.textContent = JUDGE_TEXT[g];
  judgeEl.className = '';
  void judgeEl.offsetWidth; // アニメーションをやり直す
  judgeEl.className = 'show ' + g;
  judgeAt = at.clone();
  judgeUntil = performance.now() + 700;
}
function toScreen(p: THREE.Vector3) {
  v3.copy(p).project(camera);
  return { x: (v3.x * 0.5 + 0.5) * window.innerWidth, y: (-v3.y * 0.5 + 0.5) * window.innerHeight };
}
let lastLabel = '';
function updatePrompt() {
  // アクションボタンの表示
  const label = game && !paused ? game.actionLabel : null;
  if ((label ?? '') !== lastLabel) {
    lastLabel = label ?? '';
    if (label) actLabel.textContent = label;
    actEl.classList.toggle('idle', !label);
  }
  const p = game?.prompt;
  actEl.classList.toggle('hot', !!p?.good);
  // 判定の文字は選手の頭の上
  if (judgeAt && performance.now() < judgeUntil) {
    const s = toScreen(judgeAt);
    judgeEl.style.left = `${s.x}px`;
    judgeEl.style.top = `${s.y}px`;
  } else if (judgeAt) {
    judgeAt = null;
    judgeEl.className = '';
  }
  // タイミングの輪
  if (p && p.at && p.t !== null && p.t > -0.2 && p.t < 1.2) {
    const s = toScreen(p.at);
    const size = 34 + Math.max(0, p.t) * 110;
    ringEl.style.display = 'block';
    ringEl.style.left = `${s.x}px`;
    ringEl.style.top = `${s.y}px`;
    ringEl.style.width = ringEl.style.height = `${size}px`;
    ringEl.classList.toggle('good', p.good);
  } else {
    ringEl.style.display = 'none';
  }
}

// ---------- ループ ----------
let last = performance.now();
function loop(now: number) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!world) return;
  if (game && !paused) game.update(dt);
  if (game) game.updateFx(paused ? 0 : dt, camera);
  if (!(import.meta.env.DEV && (window as unknown as { __camLock?: boolean }).__camLock)) updateCamera(dt);
  updatePrompt();
  updatePlays();
  renderer.render(world.scene, camera);
}
requestAnimationFrame(loop);


// 開発用: キャラのサムネを同じ構図で撮る(scripts で public/vrm/thumbs/ に保存)
if (import.meta.env.DEV) {
  Object.assign(window, {
    __thumb: async (id: string) => {
      const w = await worldP;
      const rig = await buildRig(id, 0);
      rig.root.position.set(-12, 0, 0);
      rig.root.rotation.y = Math.PI / 2 + 0.35;
      w.scene.add(rig.root);
      const an = new Animator(rig);
      an.setPose('cheer', 'full', 1000);
      for (let i = 0; i < 40; i++) { an.update(1 / 30); rig.vrm?.update(1 / 30); }
      rig.vrm?.expressionManager?.setValue('happy', 0.7);
      rig.vrm?.update(0);
      const cam = new THREE.PerspectiveCamera(28, 1.6, 0.1, 50);
      cam.position.set(-12 + 1.9, 1.5, 0.35);
      cam.lookAt(-12, 1.32, 0);
      const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
      r.setSize(480, 300);
      r.outputColorSpace = THREE.SRGBColorSpace;
      r.toneMapping = THREE.ACESFilmicToneMapping;
      r.render(w.scene, cam);
      const url = r.domElement.toDataURL('image/jpeg', 0.85);
      w.scene.remove(rig.root);
      r.dispose();
      return url;
    },
  });
}
