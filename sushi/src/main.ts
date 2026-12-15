// 起動・画面の切り替え・操作・毎フレームの描画
import './style.css';
import * as THREE from 'three';
import { loadAssets, buildStage, fitCamera, SEAT_X, SEAT_Z, type Stage, type Assets } from './world';
import { Game, type Dir, type OverStats } from './game';
import { loadAudio, unlockAudio, play, setQuiet, setMuted, setBgmOn, playBgm, suspendAudio } from './audio';
import { Fx } from './fx';
import { NETA } from './neta';
import { Crowd } from './crowd';
import { fetchBoard, submit, rename, getName, setName, type Board, type Entry } from './ranking';

const BASE = import.meta.env.BASE_URL;
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const canvas = $<HTMLCanvasElement>('view');
const hud = $('hud');
const guide = $('guide');
const titleEl = $('title');
const overEl = $('over');
const startBtn = $<HTMLButtonElement>('startBtn');
const startLabel = startBtn.querySelector('span')!;
const pops = $('pops');
const toast = $('toast');

// ---- 保存するもの(この端末の中だけ) ----
const BEST_KEY = 'sushi-sabaki-best';
const REC_KEY = 'sushi-sabaki-records';
const OPT_KEY = 'sushi-sabaki-options';
const TUTORIAL_KEY = 'sushi-sabaki-tutorial';
let best = Number(localStorage.getItem(BEST_KEY) ?? 0);
type Records = { plays: number; served: number; maxCombo: number; maxLevel: number };
type Options = { sound: boolean; bgm: boolean; vibe: boolean };
function load<T>(key: string, def: T): T {
  try {
    return { ...def, ...JSON.parse(localStorage.getItem(key) ?? '{}') };
  } catch {
    return def;
  }
}
let rec: Records = load(REC_KEY, { plays: 0, served: 0, maxCombo: 0, maxLevel: 0 });
const opt: Options = load(OPT_KEY, { sound: true, bgm: true, vibe: true });
setMuted(!opt.sound);
setBgmOn(opt.bgm);

let assets: Assets;
let stage: Stage;
let crowd: Crowd;
let fx: Fx;
let game: Game;
let paused = false;

async function boot(): Promise<void> {
  const audio = loadAudio(BASE);
  assets = await loadAssets(BASE, (p) => {
    startLabel.textContent = `仕込み中… ${Math.round(p * 100)}%`;
    startBtn.style.setProperty('--p', String(p));
  });
  await audio;
  stage = buildStage(canvas, assets);
  crowd = new Crowd(stage.scene, assets);
  fx = new Fx(stage.scene, BASE);

  game = new Game(stage, assets, {
    onHud: ({ score, lives, level, combo, mult, speed }) => {
      $('speed').textContent = `×${speed.toFixed(1)}`;
      setScore(score);
      $('lives').innerHTML = [0, 1, 2].map((i) => `<img src="${BASE}img/${i < lives ? 'star-red' : 'star-empty'}.png" alt="">`).join('');
      $('level').textContent = String(level);
      $('combo').innerHTML = combo >= 2 ? `${combo} コンボ <small>×${mult.toFixed(1)}</small>` : '';
    },
    onPop: (text, world, kind) => popAt(text, world, kind),
    onToast: (text) => showToast(text),
    onComboBurst: () => {
      const el = $('combo');
      el.classList.remove('burst');
      void el.offsetWidth;
      el.classList.add('burst');
    },
    onFx: (kind, at, o) => {
      switch (kind) {
        case 'serve':
          fx.sparkle(at, !!o?.gold);
          break;
        case 'gold':
          if (!game.demo) flash('gold');
          break;
        case 'miss':
          if (!game.demo) flash('bad');
          break;
        case 'combo':
          if (!game.demo) flash('combo');
          break;
        case 'level':
          if (!game.demo) confetti();
          break;
      }
    },
    onOver: (s) => showOver(s),
  }, $('bubbles'));

  resize();
  startBtn.disabled = false;
  startBtn.style.setProperty('--p', '1');
  startLabel.textContent = 'はじめる';
  game.vibe = opt.vibe;
  showBest();
  startDemo();
  requestAnimationFrame(loop);
}

function resize(): void {
  if (!stage) return;
  fitCamera(stage, window.innerWidth, window.innerHeight);
}
window.addEventListener('resize', resize);

// ---- 画面 ----
// タイトル・結果画面の後ろでは、CPU が音なしで遊んでいるところを流す
function startDemo(): void {
  setQuiet(true);
  playBgm('title');
  document.body.classList.add('demo');
  game.start(true);
}

let playStart = 0;
function startGame(): void {
  unlockAudio();
  setQuiet(false);
  document.body.classList.remove('demo');
  play('start', 0.5);
  titleEl.hidden = true;
  overEl.hidden = true;
  closePanel();
  setPaused(false);
  pauseBtn.hidden = false;
  hud.hidden = false;
  guide.hidden = false;
  guide.classList.remove('fade');
  setTimeout(() => guide.classList.add('fade'), 4000);
  fx.clear();
  shownScore = 0;
  playStart = performance.now();
  game.start();
  playBgm('play');
}

// 称号(点数で決まる)
const RANKS = [
  { name: '皿洗い', min: 0 },
  { name: '見習い', min: 1000 },
  { name: '追い回し', min: 2500 },
  { name: '焼き方', min: 4500 },
  { name: '煮方', min: 7000 },
  { name: '一人前', min: 10000 },
  { name: '脇板', min: 14000 },
  { name: '花板', min: 19000 },
  { name: '板長', min: 25000 },
  { name: '大将', min: 32000 },
  { name: '名人', min: 40000 },
  { name: '達人', min: 50000 },
  { name: '伝説', min: 65000 },
];

function rankOf(score: number) {
  return RANKS[RANKS.filter((r) => score >= r.min).length - 1];
}

function showBest(): void {
  $('bestTitle').textContent = best.toLocaleString();
  $('bestRank').textContent = rec.plays ? `称号「${rankOf(best).name}」` : 'まだ記録がありません';
}

function showOver(s: OverStats): void {
  hud.hidden = true;
  pauseBtn.hidden = true;
  rec = {
    plays: rec.plays + 1,
    served: rec.served + s.served,
    maxCombo: Math.max(rec.maxCombo, s.maxCombo),
    maxLevel: Math.max(rec.maxLevel, s.level),
  };
  localStorage.setItem(REC_KEY, JSON.stringify(rec));
  guide.hidden = true;
  for (const c of game.customers) c.bubble.hidden = true;
  const isBest = s.score > best;
  if (isBest) {
    best = s.score;
    localStorage.setItem(BEST_KEY, String(best));
  }
  showBest();
  const i = RANKS.filter((r) => s.score >= r.min).length - 1;
  const next = RANKS[i + 1];
  $('rank').textContent = RANKS[i].name;
  $('nextRank').textContent = next ? `あと ${(next.min - s.score).toLocaleString()} 点で「${next.name}」` : 'これ以上の称号はありません';
  $('finalScore').textContent = s.score.toLocaleString();
  $('newBest').hidden = !isBest;
  $('statServed').textContent = String(s.served);
  $('statOrders').textContent = String(s.orders);
  $('statCombo').textContent = String(s.maxCombo);
  $('statLevel').textContent = String(s.level);
  sendResult({ score: s.score, level: s.level, combo: s.maxCombo, served: s.served, ms: Math.round(performance.now() - playStart) });
  overEl.hidden = false;
  startDemo();
}

// はじめて遊ぶときは、先に遊び方を見せる
startBtn.addEventListener('click', () => {
  if (!localStorage.getItem(TUTORIAL_KEY)) openPanel('help', true);
  else startGame();
});
$('helpStart').addEventListener('click', () => {
  localStorage.setItem(TUTORIAL_KEY, '1');
  startGame();
});
$('retryBtn').addEventListener('click', startGame);
$('titleBtn').addEventListener('click', toTitle);

function toTitle(): void {
  unlockAudio();
  play('click', 0.4);
  overEl.hidden = true;
  titleEl.hidden = false;
}

// ---- 遊び方・記録・設定・クレジット ----
const panel = $('panel');
const PANEL_TITLE: Record<string, string> = { help: '遊び方', ranking: 'ランキング', records: '記録', settings: '設定', credits: 'クレジット' };
function openPanel(name: string, beforeStart = false): void {
  unlockAudio();
  play('click', 0.4);
  $('panelTitle').textContent = PANEL_TITLE[name];
  for (const p of panel.querySelectorAll<HTMLElement>('.pane')) p.classList.toggle('on', p.dataset.pane === name);
  $('helpStart').hidden = !beforeStart;
  if (name === 'help') fillNeta();
  if (name === 'records') fillRecords();
  if (name === 'ranking') loadRanking();
  if (name === 'settings') {
    $<HTMLInputElement>('optSound').checked = opt.sound;
    $<HTMLInputElement>('optVibe').checked = opt.vibe;
    $<HTMLInputElement>('optBgm').checked = opt.bgm;
  }
  panel.hidden = false;
  panel.querySelector<HTMLElement>('.pane.on')!.scrollTop = 0;
}
function closePanel(): void {
  panel.hidden = true;
}
for (const b of document.querySelectorAll<HTMLButtonElement>('.subbtn')) b.addEventListener('click', () => openPanel(b.dataset.panel!));
$('panelClose').addEventListener('click', () => {
  play('click', 0.4);
  closePanel();
});
panel.addEventListener('click', (e) => {
  if (e.target === panel) closePanel();
});

// ---- みんなのランキング ----
let lastEntry: Entry | null = null;
const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function rankLine(b: Board): string {
  return b.me ? `全国 <b>${b.me.rank}</b> 位 / ${b.total.toLocaleString()} 人` : `${b.total.toLocaleString()} 人が参加中`;
}

// 終わったら送る。名前がまだなら、入れてもらってから送る
function sendResult(e: Entry): void {
  lastEntry = e.score > 0 ? e : null;
  const status = $('rkStatus');
  const join = $('rkJoin');
  join.hidden = true;
  if (!lastEntry) {
    status.textContent = '';
    return;
  }
  if (!getName()) {
    status.textContent = '';
    join.hidden = false;
    return;
  }
  status.textContent = 'ランキングに送っています…';
  void submit(lastEntry).then((b) => showSent(b));
}
function showSent(b: Board | null): void {
  const status = $('rkStatus');
  if (!b) {
    status.textContent = 'ランキングにつながりませんでした';
    return;
  }
  status.innerHTML = (b.best ? '自己ベスト! ' : '') + rankLine(b);
}
$('rkJoin').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const name = setName($<HTMLInputElement>('rkJoinName').value);
  if (!name || !lastEntry) return;
  play('click', 0.4);
  $('rkJoin').hidden = true;
  $('rkStatus').textContent = 'ランキングに送っています…';
  void submit(lastEntry, name).then((b) => showSent(b));
});

async function loadRanking(): Promise<void> {
  $<HTMLInputElement>('rkName').value = getName();
  $('rkMe').textContent = '読み込み中…';
  $('rkList').innerHTML = '';
  const b = await fetchBoard();
  fillRanking(b);
}
function fillRanking(b: Board | null): void {
  if (!b) {
    $('rkMe').textContent = 'ランキングにつながりませんでした';
    return;
  }
  $('rkMe').innerHTML = b.me ? `あなたは ${rankLine(b)}` : getName() ? `${rankLine(b)}。遊び終わると記録がのります` : `${rankLine(b)}。名前を決めると参加できます`;
  $('rkList').innerHTML = b.list.length
    ? b.list
        .map((r) => `<li class="${r.me ? 'me' : ''}"><span class="n">${r.rank}</span><span class="who">${esc(r.name)}<small>レベル ${r.level}・最大 ${r.combo} コンボ</small></span><span class="pt">${r.score.toLocaleString()}</span></li>`)
        .join('')
    : '<li class="empty">まだだれもいません。一番乗りのチャンス!</li>';
}
$('rkNameForm').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const input = $<HTMLInputElement>('rkName');
  const had = getName();
  const name = setName(input.value);
  input.value = name;
  input.blur();
  if (!name || name === had) return;
  play('click', 0.4);
  // すでに載っていれば名前を書きかえる。まだなら、次に遊び終わったときから載る
  void fetchBoard().then(async (b) => fillRanking(b?.me ? await rename(name) : b));
});

function fillNeta(): void {
  if (!assets || $('netaList').childElementCount) return;
  $('netaList').innerHTML = NETA.map(
    (n) => `<figure><img src="${assets.icons.get(n.key)}" alt=""><figcaption>${n.name}<small>レベル ${n.level}〜</small></figcaption></figure>`,
  ).join('');
}

function fillRecords(): void {
  $('recBest').textContent = best.toLocaleString();
  $('recRank').textContent = rec.plays ? rankOf(best).name : '-';
  $('recPlays').textContent = rec.plays.toLocaleString();
  $('recServed').textContent = rec.served.toLocaleString();
  $('recCombo').textContent = String(rec.maxCombo);
  $('recLevel').textContent = String(rec.maxLevel);
  // 称号の一覧。取ったものは色つき、いまの称号は朱色で囲む
  const now = rec.plays ? rankOf(best) : null;
  $('rankLadder').innerHTML = RANKS.map(
    (r) => `<li class="${now && best >= r.min ? 'got' : ''} ${r === now ? 'now' : ''}"><b>${r.name}</b><small>${r.min.toLocaleString()}</small></li>`,
  ).join('');
}

$<HTMLInputElement>('optSound').addEventListener('change', (e) => {
  opt.sound = (e.target as HTMLInputElement).checked;
  setMuted(!opt.sound);
  localStorage.setItem(OPT_KEY, JSON.stringify(opt));
  play('click', 0.4);
});
$<HTMLInputElement>('optBgm').addEventListener('change', (e) => {
  opt.bgm = (e.target as HTMLInputElement).checked;
  setBgmOn(opt.bgm);
  localStorage.setItem(OPT_KEY, JSON.stringify(opt));
});
$<HTMLInputElement>('optVibe').addEventListener('change', (e) => {
  opt.vibe = (e.target as HTMLInputElement).checked;
  if (game) game.vibe = opt.vibe;
  localStorage.setItem(OPT_KEY, JSON.stringify(opt));
  if (opt.vibe) navigator.vibrate?.(60);
});
$('resetBtn').addEventListener('click', () => {
  if (!confirm('ベストと記録をすべて消します。よろしいですか?')) return;
  best = 0;
  rec = { plays: 0, served: 0, maxCombo: 0, maxLevel: 0 };
  localStorage.removeItem(BEST_KEY);
  localStorage.removeItem(REC_KEY);
  localStorage.removeItem(TUTORIAL_KEY);
  showBest();
  play('click', 0.4);
});

// ---- 一時停止 ----
const pauseBtn = $<HTMLButtonElement>('pauseBtn');
const pauseEl = $('pause');
let userPaused = false;
function setPaused(p: boolean): void {
  userPaused = p;
  pauseEl.hidden = !p;
  tracking = false;
}
function canPause(): boolean {
  return !!game?.running && !game.demo && game.overTimer < 0 && !pauseBtn.hidden;
}
pauseBtn.addEventListener('click', () => {
  if (!canPause()) return;
  play('click', 0.4);
  setPaused(true);
});
$('resumeBtn').addEventListener('click', () => {
  play('click', 0.4);
  setPaused(false);
});
$('restartBtn').addEventListener('click', () => startGame());
$('quitBtn').addEventListener('click', () => {
  setPaused(false);
  hud.hidden = true;
  guide.hidden = true;
  pauseBtn.hidden = true;
  for (const c of game.customers) c.bubble.hidden = true;
  startDemo();
  titleEl.hidden = false;
  play('click', 0.4);
});

// ---- 表示効果 ----
const tmp = new THREE.Vector3();
function toScreen(world: THREE.Vector3): { x: number; y: number } {
  tmp.copy(world).project(stage.camera);
  return { x: (tmp.x * 0.5 + 0.5) * window.innerWidth, y: (-tmp.y * 0.5 + 0.5) * window.innerHeight };
}

function popAt(text: string, world: THREE.Vector3, kind: 'good' | 'bad' | 'gold' | 'safe' | 'soft'): void {
  const p = toScreen(world);
  const el = document.createElement('div');
  el.className = 'pop ' + kind;
  el.textContent = text;
  el.style.top = `${p.y}px`;
  pops.appendChild(el);
  const half = el.offsetWidth / 2 + 8;
  el.style.left = `${THREE.MathUtils.clamp(p.x, half, window.innerWidth - half)}px`;
  setTimeout(() => el.remove(), 1000);
  if (kind === 'bad') {
    document.body.classList.remove('shake');
    void document.body.offsetWidth;
    document.body.classList.add('shake');
  }
}

// ---- 画面全体の光(金の皿・10 コンボ・ミス) ----
const flashEl = $('flash');
function flash(kind: 'gold' | 'combo' | 'bad'): void {
  flashEl.className = '';
  void flashEl.offsetWidth;
  flashEl.className = kind;
}

// レベルアップ: 上から紙吹雪
const CONFETTI = ['#e8553f', '#ffd24a', '#5fb6ff', '#6fd18a', '#ff8fb1', '#fff4d8'];
function confetti(): void {
  const box = $('confetti');
  box.innerHTML = '';
  for (let i = 0; i < 46; i++) {
    const c = document.createElement('i');
    // 皿が出てくるレーンの奥にかからないよう、左右の端だけに降らせる(外へ流れる)
    const left = i % 2 === 0;
    c.style.left = `${left ? Math.random() * 16 : 84 + Math.random() * 16}%`;
    c.style.background = CONFETTI[i % CONFETTI.length];
    c.style.setProperty('--d', `${(left ? -1 : 1) * Math.random() * 60}px`);
    c.style.setProperty('--r', `${(Math.random() - 0.5) * 1080}deg`);
    c.style.animationDelay = `${Math.random() * 0.35}s`;
    c.style.animationDuration = `${1.4 + Math.random() * 0.8}s`;
    box.appendChild(c);
  }
  setTimeout(() => (box.innerHTML = ''), 2800);
}

// 点数は、すっと数え上げる(増えたときは少しはねる)
let shownScore = 0;
let targetScore = 0;
const scoreEl = $('score');
function setScore(v: number): void {
  if (v > targetScore && targetScore > 0) {
    scoreEl.classList.remove('bump');
    void scoreEl.offsetWidth;
    scoreEl.classList.add('bump');
  }
  targetScore = v;
  if (v < shownScore) shownScore = v;
}
function tickScore(dt: number): void {
  if (shownScore === targetScore) return;
  shownScore = Math.min(targetScore, shownScore + Math.max(1, (targetScore - shownScore) * Math.min(1, dt * 12)));
  scoreEl.textContent = Math.round(shownScore).toLocaleString();
}

let toastTimer = 0;
function showToast(text: string): void {
  toast.innerHTML = text.split('\n').map((l, i) => (i ? `<small>${l}</small>` : l)).join('<br>');
  toast.classList.remove('show');
  void toast.offsetWidth;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('show'), 1800);
}

// 吹き出しをお客さんの頭の上に置く
const headPos = new THREE.Vector3();
function placeBubbles(): void {
  for (const c of game.customers) {
    if (c.bubble.hidden) continue;
    headPos.set(c.side * (SEAT_X - 0.25), 1.15, c.obj ? c.obj.position.z : SEAT_Z);
    const p = toScreen(headPos);
    const half = c.bubble.offsetWidth / 2 + 6;
    c.bubble.style.left = `${THREE.MathUtils.clamp(p.x, half, window.innerWidth - half)}px`;
    c.bubble.style.top = `${p.y}px`;
  }
}

// ---- 操作: スワイプ(と PC の矢印キー) ----
let sx = 0;
let sy = 0;
let tracking = false;
let fired = false;
const TH = 28;

function swipeDir(dx: number, dy: number): Dir | null {
  if (Math.abs(dx) < TH && Math.abs(dy) < TH) return null;
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 'left' : 'right';
  return dy > 0 ? 'down' : null;
}

window.addEventListener('pointerdown', (e) => {
  unlockAudio();
  if (!game?.running || userPaused) return;
  tracking = true;
  fired = false;
  sx = e.clientX;
  sy = e.clientY;
});
window.addEventListener('pointermove', (e) => {
  if (!tracking || fired) return;
  const d = swipeDir(e.clientX - sx, e.clientY - sy);
  if (d) {
    fired = true;
    game.act(d);
  }
});
window.addEventListener('pointerup', () => {
  tracking = false;
});
window.addEventListener('pointercancel', () => {
  tracking = false;
});
window.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return; // 名前を打っているあいだは操作にしない
  // PC: ← → ↓(A D S でも)でさばく。Enter / スペースで開始・もう一度
  if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
    if (!panel.hidden) closePanel();
    else if (userPaused) setPaused(false);
    else if (canPause()) setPaused(true);
    return;
  }
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    if (e.repeat) return;
    if (!panel.hidden) {
      if (!$('helpStart').hidden) $('helpStart').click();
      return;
    }
    if (userPaused) setPaused(false);
    else if (!titleEl.hidden && !startBtn.disabled) startBtn.click();
    else if (!overEl.hidden) startGame();
    return;
  }
  if (!game?.running || userPaused) return;
  const map: Record<string, Dir> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'down', a: 'left', d: 'right', s: 'down', A: 'left', D: 'right', S: 'down' };
  const d = map[e.key];
  if (d) {
    e.preventDefault();
    if (e.repeat) return; // 押しっぱなしで何度も動かない
    game.act(d);
  }
});
// ボタンにフォーカスが残ると Enter で二重に押されるので外す
for (const b of document.querySelectorAll('button')) b.addEventListener('click', () => b.blur());
// 埋め込み表示でもすぐキーを受け取れるように
window.focus();

// スクロールや長押しメニューを止める
document.addEventListener('touchmove', (e) => {
  if (!(e.target as HTMLElement).closest?.('.scroll')) e.preventDefault();
}, { passive: false });
document.addEventListener('contextmenu', (e) => e.preventDefault());

document.addEventListener('visibilitychange', () => {
  paused = document.hidden;
  suspendAudio(document.hidden);
  // 遊んでいる途中でアプリを離れたら、一時停止にしておく
  if (document.hidden && canPause()) setPaused(true);
});

// ---- ループ ----
let last = performance.now();
function loop(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!paused && !userPaused) {
    game.update(dt);
    // ベルトの模様を流す(build_stage.py で UV は 0.9 ごとに 1 周)
    if (stage.belt && (game.running || titleEl.hidden === false)) {
      const v = game.running && game.overTimer < 0 ? game.speed : game.running ? 0 : 1.2;
      stage.belt.offset.y = (stage.belt.offset.y + (v * dt) / 0.9) % 1;
    }
    crowd.update(dt);
    fx.update(dt);
    tickScore(dt);
    placeBubbles();
  }
  stage.renderer.render(stage.scene, stage.camera);
  requestAnimationFrame(loop);
}

boot().catch((err) => {
  console.error(err);
  startLabel.textContent = '読み込みに失敗しました';
});

// 開発中の確認用
(window as unknown as { __game: () => Game }).__game = () => game;
(window as unknown as { __cam: (p: number[], l: number[], fov?: number) => void }).__cam = (p, l, fov) => {
  stage.camera.position.set(p[0], p[1], p[2]);
  stage.camera.lookAt(l[0], l[1], l[2]);
  resize();
  if (fov) {
    stage.camera.fov = fov;
    stage.camera.updateProjectionMatrix();
  }
};
(window as unknown as { __crowd: () => Crowd }).__crowd = () => crowd;

// ホーム画面に追加したとき、オフラインでも遊べるように(公開サイトだけ。埋め込み表示では入れない)
if (import.meta.env.PROD && 'serviceWorker' in navigator && window.top === window && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
