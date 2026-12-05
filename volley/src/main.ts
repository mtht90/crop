import '@fontsource/m-plus-rounded-1c/700.css';
import '@fontsource/m-plus-rounded-1c/800.css';
import './style.css';
import { view, updateView } from './view';
import * as THREE from 'three';
import { createWorld } from './world';
import { Input } from './input';
import { loadMotions } from './motion';
import { Audio } from './audio';
import { Game, SKILLS, WIN, WIN_SPIKE, type Grade, type AimKind } from './game';
import { charFor, loadSave, writeSave, isOwned, reward, type CharDef } from './roster';
import { ROAD, applyMatch, claimable, nextTier, tierOf, totalTrophies, trophiesOf, type Diff, type TrophyResult } from './trophies';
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
renderer.toneMappingExposure = 1.3;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 120);

const audio = new Audio();
const input = new Input($('touchLayer'), $('stick'), $('knob'), { hit: $('bHit'), set: $('bSet'), jump: $('bJump'), dive: $('bDive') });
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
function tierBadge(t: number) {
  const r = tierOf(t);
  return `<span class="tier" style="--tc:${r.color}">${r.name}</span>`;
}
function troHtml(id: string) {
  const t = trophiesOf(save, id);
  return `<span class="tro">🏆${t}</span>${tierBadge(t)}`;
}
function renderTeam() {
  $('teamCards').innerHTML = save.team.map((id) => {
    const c = byId(id) ?? charFor(DUMMY.id, '');
    return `<div class="mini">${thumbHtml(c)}<div><b>${esc(c.name)}</b><small>${troHtml(c.id)}</small></div></div>`;
  }).join('');
  renderTrophyBar();
}

// ---------- トロフィー ----------
function rewardHtml(i: number) {
  const r = ROAD[i];
  const c = r.char ? byId(r.char) : undefined;
  if (c && !isOwned(save, c)) return `<span class="rw char">${thumbHtml(c)}<b>${esc(c.name)}</b></span>`;
  return `<span class="rw">🪙<b>${r.coins}</b></span>`;
}
function renderTrophyBar() {
  const tot = totalTrophies(save), prog = Math.max(tot, save.best);
  $('totalTro').textContent = String(tot);
  const ni = ROAD.findIndex((r) => r.at > prog);
  const prevAt = ni > 0 ? ROAD[ni - 1].at : 0;
  if (ni >= 0) {
    $('roadFill').style.width = `${(100 * (prog - prevAt)) / (ROAD[ni].at - prevAt)}%`;
    const r = ROAD[ni], c = r.char ? byId(r.char) : undefined;
    $('roadNext').textContent = `次 🏆${r.at}:${c && !isOwned(save, c) ? c.name + ' 解放' : '🪙' + r.coins}`;
  } else {
    $('roadFill').style.width = '100%';
    $('roadNext').textContent = 'ロード制覇!';
  }
  const n = claimable(save).length;
  $('roadDot').hidden = n === 0;
  $('roadDot').textContent = String(n);
}
function renderRoad() {
  const prog = Math.max(totalTrophies(save), save.best);
  $('roadTotal').textContent = String(totalTrophies(save));
  const can = new Set(claimable(save));
  $('roadList').innerHTML = ROAD.map((r, i) => {
    const got = save.road.includes(i), reach = r.at <= prog;
    const prevAt = i > 0 ? ROAD[i - 1].at : 0;
    const fill = reach ? 100 : prog <= prevAt ? 0 : (100 * (prog - prevAt)) / (r.at - prevAt);
    const st = got ? '<span class="done">受け取り済み ✓</span>'
      : can.has(i) ? `<button data-claim="${i}">受け取る</button>`
      : `<span class="lockd">あと 🏆${r.at - prog}</span>`;
    return `<div class="step ${got ? 'got' : reach ? 'ready' : ''}"><div class="line"><i style="height:${fill}%"></i></div>
      <span class="at">🏆${r.at}</span>${rewardHtml(i)}${st}</div>`;
  }).join('');
  renderCoins();
  // いま進んでいる所が見えるように
  const cur = $('roadList').querySelector('.step:not(.got)') as HTMLElement | null;
  if (cur) cur.scrollIntoView({ block: 'center' });
}
function claim(i: number) {
  if (!claimable(save).includes(i)) return;
  const r = ROAD[i];
  const c = r.char ? byId(r.char) : undefined;
  save.road.push(i);
  if (c && !isOwned(save, c)) {
    save.owned.push(c.id);
    popupTitle(`🎉 ${c.name} が仲間になった!`);
  } else {
    save.coins += r.coins;
    popupTitle(`🪙 ${r.coins} コインをゲット!`);
  }
  audio.play('applause', 0.5);
  writeSave(save);
  renderRoad();
  renderTeam();
}
$('roadList').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (b?.dataset.claim) claim(Number(b.dataset.claim));
});
$('roadBtn').addEventListener('click', () => show('road'));
$('roadBack').addEventListener('click', () => show('title'));
$('resultRoad').addEventListener('click', () => show('road'));

// 試合のあと: トロフィーの増減を数え上げて見せる
function showTrophies(res: TrophyResult[], win: boolean) {
  $('resultStreak').hidden = save.streak < 2;
  $('resultStreak').textContent = `🔥 ${save.streak}連勝中!`;
  $('resultTro').innerHTML = res.map((r) => {
    const c = byId(r.id) ?? charFor(DUMMY.id, '');
    const cls = r.delta > 0 ? 'up' : r.delta < 0 ? 'down' : 'same';
    const nt = nextTier(r.after);
    return `<div class="troRow ${cls}">${thumbHtml(c)}<div class="tn"><b>${esc(c.name)}</b>${tierBadge(r.after)}
      <small>${nt ? `${nt.name}まで あと🏆${nt.min - r.after}` : '最高ランク!'}</small></div>
      <div class="tv"><span class="cnt" data-from="${r.before}" data-to="${r.after}">🏆${r.before}</span>
      <em>${r.delta > 0 ? '+' + r.delta : r.delta < 0 ? String(r.delta) : win ? '±0' : '±0(まだ減らない)'}</em></div></div>`;
  }).join('');
  const t0 = performance.now();
  const els = Array.from($('resultTro').querySelectorAll<HTMLElement>('.cnt'));
  const step = (now: number) => {
    const k = Math.min(1, (now - t0 - 350) / 900);
    for (const el of els) {
      const a = Number(el.dataset.from), b = Number(el.dataset.to);
      el.textContent = `🏆${Math.round(a + (b - a) * Math.max(0, k))}`;
    }
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
  for (const r of res) if (r.tierUp) setTimeout(() => popupTitle(`⬆ ${byId(r.id)?.name ?? ''} が ${r.tierUp!.name} に昇格!`), 1400);
  $('resultRoad').hidden = claimable(save).length === 0;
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
      <span class="troLine">${troHtml(c.id)}</span>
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
  for (const s of ['title', 'collection', 'road', 'loading', 'pause', 'result']) $(s).hidden = s !== id;
  if (id === 'title') renderTeam();
  if (id === 'road') renderRoad();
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
    game = new Game(world, rigs, SKILLS[diff], SKILLS[diff === 'hard' ? 'mateHard' : 'mate'], lineup.map((c) => c.passive), input, audio, {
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
          const res = applyMatch(save, save.team, win, diff as Diff, s[0], s[1]);
          writeSave(save);
          renderCoins();
          $('resultCoins').textContent = `🪙 +${got}(合計 ${save.coins})`;
          show('result');
          showTrophies(res, win);
        }, 2200);
      },
    });
    paused = false;
    if (import.meta.env.DEV) {
      Object.assign(window, { __game: game, __input: input, __camera: camera });
      if (new URLSearchParams(location.search).has('auto')) {
        const { Autopilot } = await import('./autopilot');
        const noise = Number(new URLSearchParams(location.search).get('auto')) || 0.04;
        game.ctl = new Autopilot(game, noise);
      }
    }
    camReset = true;
    input.clear();
    show('hud');
    audio.crowd(true);
    popup('15点先取!', 'perfect');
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
// 自分の選手の後ろ・少し上から。左右は自分とボールをゆるく追う
const camLook = new THREE.Vector3(0.5, 1.0, 0);
const camPos = new THREE.Vector3(-14, 4.3, 0);
const wantPos = new THREE.Vector3(), wantLook = new THREE.Vector3();
let camReset = true;
function resize() {
  updateView();
  const w = view.w, h = view.h;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = camera.aspect < 1 ? 66 : camera.aspect < 1.5 ? 56 : 50;
  camera.updateProjectionMatrix();
  document.body.classList.toggle('portrait', w < h);
}
window.addEventListener('resize', resize);
resize();

function updateCamera(dt: number) {
  if (game) {
    const h = game.human.pos, b = game.ball.pos;
    const zin = game.zoom;
    const bz = THREE.MathUtils.clamp(b.z, -6, 6);
    const z = h.z * 0.75 + bz * 0.12;
    wantPos.set(Math.max(h.x - 6.6 + zin * 1.2, -17), 3.7 + Math.max(0, h.y) * 0.35 - zin * 0.3, z);
    // 見る所: 自分の前方と、ボールを少し
    const bx = THREE.MathUtils.clamp(b.x, h.x - 1, 9), by = THREE.MathUtils.clamp(b.y, 0.5, 4.5);
    wantLook.set(h.x + 6, 1.05, h.z * 0.55);
    wantLook.x += (bx - wantLook.x) * 0.3;
    wantLook.y += (by - wantLook.y) * 0.3;
    wantLook.z += (bz - wantLook.z) * 0.35;
  } else {
    wantPos.set(-14, 4.3, 0);
    wantLook.set(0.5, 1.0, 0);
  }
  if (camReset) { camPos.copy(wantPos); camLook.copy(wantLook); camReset = false; }
  camPos.lerp(wantPos, 1 - Math.exp(-5 * dt));
  camLook.lerp(wantLook, 1 - Math.exp(-6 * dt));
  camera.position.copy(camPos);
  // 手持ちカメラのような、ごく小さな揺れ(ラリーが盛り上がると少し大きく)
  const t = performance.now() / 1000, ex = 1 + (game?.excite ?? 0) * 0.8;
  camera.position.x += Math.sin(t * 0.71) * 0.05 * ex;
  camera.position.y += Math.sin(t * 0.93 + 1.3) * 0.035 * ex;
  camera.position.z += Math.sin(t * 0.57 + 2.1) * 0.06 * ex;
  const sh = game?.shake ?? 0;
  if (sh > 0) {
    camera.position.x += (Math.random() - 0.5) * sh * 0.5;
    camera.position.y += (Math.random() - 0.5) * sh;
    camera.position.z += (Math.random() - 0.5) * sh;
  }
  camera.lookAt(camLook);
  camera.rotation.z += Math.sin(t * 0.43) * 0.004 * ex;
}

// ---------- 狙い(マウスが指す床の位置)と、その印 ----------
const raycaster = new THREE.Raycaster();
const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const hitPt = new THREE.Vector3();
let reticle: THREE.Group | null = null;
const AIM_COLORS: Record<AimKind, number> = { bump: 0x5ad1ff, set: 0x7dff9a, spike: 0xff7a3f, serve: 0xffd23f };
function makeReticle() {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.34, 0.44, 40), mat);
  ring.rotation.x = -Math.PI / 2;
  g.add(ring);
  for (let i = 0; i < 4; i++) {
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.22), mat);
    bar.rotation.x = -Math.PI / 2;
    bar.rotation.z = (i * Math.PI) / 2;
    bar.position.set(Math.sin((i * Math.PI) / 2) * 0.58, 0, Math.cos((i * Math.PI) / 2) * 0.58);
    g.add(bar);
  }
  g.renderOrder = 5;
  return g;
}
function updateAim() {
  if (!game || !world) return;
  if (!reticle) { reticle = makeReticle(); world.scene.add(reticle); }
  if (input.pointer && !input.touchMode) {
    raycaster.setFromCamera(new THREE.Vector2(input.pointer.x, input.pointer.y), camera);
    const ok = raycaster.ray.intersectPlane(floorPlane, hitPt);
    if (!ok || hitPt.distanceTo(camera.position) > 40) {
      // 地平線より上 → 前方の遠く
      raycaster.ray.at(30, hitPt);
      hitPt.y = 0;
    }
    game.pointerAim = (game.pointerAim ?? new THREE.Vector3()).copy(hitPt);
  } else game.pointerAim = null;
  const ph = game.phase;
  const kind = game.aimKindNow();
  const at = game.aimFor(kind, new THREE.Vector3());
  // スマホは狙いが自動なので、床の印は出さない
  reticle.visible = !input.touchMode && (ph === 'serve' || ph === 'toss' || ph === 'rally');
  reticle.position.set(at.x, 0.012, at.z);
  const k = 1 + Math.sin(performance.now() / 160) * 0.06;
  reticle.scale.setScalar(kind === 'spike' || kind === 'serve' ? 1.7 * k : k);
  ((reticle.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setHex(AIM_COLORS[kind]);
}

// ---------- HUD(判定の文字・ため・スタミナ・ボタン) ----------
const judgeEl = $('judge');
const chargeEl = $('charge');
const stamEl = $('stam');
const stamBar = stamEl.querySelector('i') as HTMLElement;
const hitBtn = $('bHit'), diveBtn = $('bDive');
const hitLabel = hitBtn.querySelector('b') as HTMLElement;
const diveLabel = diveBtn.querySelector('b') as HTMLElement;
const v3 = new THREE.Vector3();
let judgeAt: THREE.Vector3 | null = null;
let judgeUntil = 0;
const JUDGE_TEXT: Record<Grade, string> = { perfect: 'ジャスト!!', nice: 'ナイス', good: 'グッド', early: '早い', late: '遅い' };
function judge(g: Grade, at: THREE.Vector3) {
  judgeEl.textContent = JUDGE_TEXT[g];
  judgeEl.className = '';
  void judgeEl.offsetWidth; // アニメーションをやり直す
  judgeEl.className = 'show ' + g;
  judgeAt = at.clone();
  judgeUntil = performance.now() + 700;
  // ボールの所で、判定に合わせてはじける
  if (game) {
    const c = toScreen(game.ball.pos);
    tres.style.left = `${c.x}px`;
    tres.style.top = `${c.y}px`;
    tres.style.setProperty('--c', tring.style.getPropertyValue('--c') || '#fff');
    tres.className = '';
    void tres.offsetWidth;
    tres.className = 'show ' + g;
  }
}
function toScreen(p: THREE.Vector3) {
  v3.copy(p).project(camera);
  return { x: (v3.x * 0.5 + 0.5) * view.w, y: (-v3.y * 0.5 + 0.5) * view.h };
}
// ジャストタイミングの輪: 外の輪が縮んで、真ん中の線に重なった瞬間が押しどき
const tring = $('tring');
const tres = $('tres');
const camRight = new THREE.Vector3();
const RING_T = 0.8;
const tringName = tring.querySelector('.nm') as HTMLElement, tringKbd = tring.querySelector('kbd') as HTMLElement;
let tringKey = '';
const RING_LABEL: Record<string, [string, string]> = {
  hit: ['レシーブ', '左クリック'], set: ['トス', 'E'], jump: ['ジャンプ', 'Space'], spike: ['スパイク', '左クリック'], serve: ['サーブ', '左クリック'], dive: ['ダイブ', '左クリック'],
};
const RING_C: Record<string, string> = { hit: '#ff8a3d', set: '#5ef08a', jump: '#4fb6ff', spike: '#ff4a5a', serve: '#ffd23f', dive: '#c38bff' };
function updateTimingRing() {
  const tm = game && !paused ? game.timing() : null;
  const w = tm?.kind === 'spike' ? WIN_SPIKE : WIN;
  if (!tm || tm.t > RING_T || tm.t < -w.good - 0.06) { tring.style.display = 'none'; return; }
  const b = game!.ball.pos;
  const c = toScreen(b);
  // ボールの見かけの半径(px)
  camRight.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(0.11).add(b);
  const e = toScreen(camRight);
  const r = Math.max(5, Math.hypot(e.x - c.x, e.y - c.y));
  const s0 = Math.max(60, r * 2 + 38);
  const R = Math.max(200, s0 * 3.2);
  // 時間 → 輪の大きさ(遅れた側は半分の速さで内へ)
  const sz = (t: number) => s0 + (t >= 0 ? t / RING_T : t / RING_T * 0.5) * R;
  const size = Math.max(8, sz(tm.t));
  const k = Math.max(0, tm.t) / RING_T;
  tring.style.display = 'block';
  tring.style.left = `${c.x}px`;
  tring.style.top = `${c.y}px`;
  tring.style.setProperty('--c', RING_C[tm.kind]);
  tring.style.setProperty('--s0', `${s0}px`);
  tring.style.setProperty('--s', `${size}px`);
  tring.style.setProperty('--w', `${(4 + (1 - k) * 4).toFixed(1)}px`);
  // 判定の帯: グッド / ナイス / ジャストの幅を、輪の上に見せる
  const band = (lim: number, name: string) => {
    const o = sz(lim), i = sz(-lim);
    tring.style.setProperty(`--${name}o`, `${o.toFixed(1)}px`);
    tring.style.setProperty(`--${name}w`, `${((o - i) / 2).toFixed(1)}px`);
  };
  band(w.good, 'g'); band(w.perfect, 'p');
  const fadeIn = Math.min(1, (RING_T - Math.max(0, tm.t)) / 0.12);
  const fadeOut = tm.t < -w.good ? Math.max(0, 1 - (-tm.t - w.good) / 0.06) : 1;
  tring.style.setProperty('--o', (fadeIn * fadeOut).toFixed(3));
  tring.style.setProperty('--p', (1 - k).toFixed(3));
  tring.style.setProperty('--rot', `${(k * 200).toFixed(1)}deg`);
  const a = Math.abs(tm.t);
  const tier = tm.kind === 'dive' ? (a <= 0.12 ? ' t-nice' : '') : a <= w.perfect ? ' t-perfect' : a <= w.nice ? ' t-nice' : a <= w.good ? ' t-good' : '';
  const cls = tm.kind + tier;
  if (tring.className !== cls) tring.className = cls;
  const key = tm.kind + (input.touchMode ? 't' : 'k');
  if (key !== tringKey) {
    tringKey = key;
    const L = RING_LABEL[tm.kind];
    tringName.textContent = L[0];
    tringKbd.textContent = input.touchMode ? '' : L[1];
  }
}
let lastHit = '', lastDive = '';
function updateHud() {
  if (judgeAt && performance.now() < judgeUntil) {
    const s = toScreen(judgeAt);
    judgeEl.style.left = `${s.x}px`;
    judgeEl.style.top = `${s.y}px`;
  } else if (judgeAt) {
    judgeAt = null;
    judgeEl.className = '';
  }
  updateTimingRing();
  if (!game) return;
  const st = game.hs.stamina;
  stamBar.style.width = `${Math.round(st * 100)}%`;
  stamEl.classList.toggle('low', st < 0.4);
  stamEl.classList.toggle('full', st >= 0.98);
  const ch = game.chargeInfo();
  if (ch) {
    const h = game.human.pos;
    const s = toScreen(v3.set(h.x, h.y + (ch.kind === 'spike' ? 2.4 : 0.05), h.z));
    chargeEl.style.display = 'block';
    chargeEl.style.left = `${s.x}px`;
    chargeEl.style.top = `${s.y}px`;
    chargeEl.style.setProperty('--p', ch.v.toFixed(3));
    chargeEl.className = ch.kind === 'spike' ? 'spike' : ch.bam ? 'bam' : '';
  } else chargeEl.style.display = 'none';
  const lb = game.labels();
  if (lb.hit !== lastHit) {
    lastHit = lb.hit;
    hitLabel.textContent = lb.hit;
    hitBtn.classList.toggle('spike', lb.hit === 'スパイク');
    hitBtn.classList.toggle('serve', lb.hit === 'サーブ');
  }
  if (lb.dive !== lastDive) { lastDive = lb.dive; diveLabel.textContent = lb.dive; diveBtn.classList.toggle('block', lb.dive === 'ブロック'); }
  // ボールが届く所にあるとき、押すボタンを光らせる
  const rd = game.readyHint();
  hitBtn.classList.toggle('ready', rd === 'hit');
  $('bSet').classList.toggle('ready', rd === 'set');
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
  world.updateCrowd(paused ? 0 : dt, game?.excite ?? 0, game?.cheer ?? 0);
  if (game) audio.crowdLevel(game.excite, game.cheer);
  if (!(import.meta.env.DEV && (window as unknown as { __camLock?: boolean }).__camLock)) updateCamera(dt);
  updateAim();
  updateHud();
  renderer.render(world.scene, camera);
  adaptQuality(now);
}

// 重い端末では、描く細かさを自動で下げてなめらかさを優先する(2秒ごとに平均を見る)
let qFrames = 0, qStart = 0, pr = renderer.getPixelRatio();
const PR_MIN = 0.85;
function adaptQuality(now: number) {
  if (!game || paused) { qFrames = 0; qStart = now; return; }
  qFrames++;
  if (now - qStart < 2000) return;
  const fps = (qFrames * 1000) / (now - qStart);
  qFrames = 0; qStart = now;
  const maxPr = Math.min(window.devicePixelRatio, 1.75);
  let np = pr;
  if (fps < 50 && pr > PR_MIN) np = Math.max(PR_MIN, pr - 0.2);
  else if (fps > 58 && pr < maxPr) np = Math.min(maxPr, pr + 0.1);
  if (np !== pr) {
    pr = np;
    renderer.setPixelRatio(pr);
    resize();
  }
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

// ホーム画面に追加したときに、オフラインでも遊べるようにする(本番だけ。埋め込み表示では使わない)
if (import.meta.env.PROD && 'serviceWorker' in navigator && window.top === window && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
}
