// 起動・画面の切り替え・操作・毎フレームの描画
import './style.css';
import * as THREE from 'three';
import { loadAssets, buildStage, fitCamera, SEAT_X, SEAT_Z, type Stage } from './world';
import { Game, type Dir, type Mode, type OverStats } from './game';
import { loadAudio, unlockAudio, play, setQuiet } from './audio';
import { Crowd } from './crowd';

const BASE = import.meta.env.BASE_URL;
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const canvas = $<HTMLCanvasElement>('view');
const hud = $('hud');
const guide = $('guide');
const titleEl = $('title');
const overEl = $('over');
const startBtn = $<HTMLButtonElement>('startBtn');
const taishoBtn = $<HTMLButtonElement>('taishoBtn');
const startLabel = startBtn.querySelector('span')!;
const pops = $('pops');
const toast = $('toast');

// ベストはモードごと(ノーマルは前からのキーをそのまま使う)
const BEST_KEY: Record<Mode, string> = { normal: 'sushi-sabaki-best', taisho: 'sushi-sabaki-best-taisho' };
const best: Record<Mode, number> = {
  normal: Number(localStorage.getItem(BEST_KEY.normal) ?? 0),
  taisho: Number(localStorage.getItem(BEST_KEY.taisho) ?? 0),
};
function showBest(): void {
  $('bestNormal').textContent = best.normal.toLocaleString();
  $('bestTaisho').textContent = best.taisho.toLocaleString();
}
showBest();
let lastMode: Mode = 'normal';

let stage: Stage;
let crowd: Crowd;
let game: Game;
let paused = false;

async function boot(): Promise<void> {
  const audio = loadAudio(BASE);
  const assets = await loadAssets(BASE, (p) => {
    startLabel.textContent = `仕込み中… ${Math.round(p * 100)}%`;
    startBtn.style.setProperty('--p', String(p));
  });
  await audio;
  stage = buildStage(canvas, assets);
  crowd = new Crowd(stage.scene, assets);

  game = new Game(stage, assets, {
    onHud: ({ score, lives, level, combo, mult, speed }) => {
      $('speed').textContent = `×${speed.toFixed(1)}`;
      $('score').textContent = score.toLocaleString();
      $('lives').innerHTML = Array.from({ length: game.maxLives }, (_, i) => i).map((i) => `<img src="${BASE}img/${i < lives ? 'star-red' : 'star-empty'}.png" alt="">`).join('');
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
    onOver: (s) => showOver(s),
  }, $('bubbles'));

  resize();
  startBtn.disabled = false;
  taishoBtn.disabled = false;
  startBtn.style.setProperty('--p', '1');
  startLabel.textContent = 'ノーマル';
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
  document.body.classList.add('demo');
  game.start(true);
}

function startGame(mode: Mode = lastMode): void {
  lastMode = mode;
  document.body.classList.toggle('taisho', mode === 'taisho');
  unlockAudio();
  setQuiet(false);
  document.body.classList.remove('demo');
  play('start', 0.5);
  titleEl.hidden = true;
  overEl.hidden = true;
  hud.hidden = false;
  guide.hidden = false;
  guide.classList.remove('fade');
  setTimeout(() => guide.classList.add('fade'), 4000);
  game.start(false, mode);
}

// 称号(点数で決まる)
const RANKS = [
  { name: '見習い', min: 0 },
  { name: '一人前', min: 3000 },
  { name: '板前', min: 8000 },
  { name: '花板', min: 16000 },
  { name: '大将', min: 30000 },
  { name: '名人', min: 50000 },
];

function showOver(s: OverStats): void {
  hud.hidden = true;
  guide.hidden = true;
  for (const c of game.customers) c.bubble.hidden = true;
  const isBest = s.score > best[s.mode];
  if (isBest) {
    best[s.mode] = s.score;
    localStorage.setItem(BEST_KEY[s.mode], String(s.score));
    showBest();
  }
  $('modeTag').hidden = s.mode !== 'taisho';
  $('retryBtn').querySelector('span')!.textContent = s.mode === 'taisho' ? 'もう一度(大将)' : 'もう一度';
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
  overEl.hidden = false;
  startDemo();
}

startBtn.addEventListener('click', () => startGame('normal'));
taishoBtn.addEventListener('click', () => startGame('taisho'));
$('retryBtn').addEventListener('click', () => startGame());
$('titleBtn').addEventListener('click', () => {
  unlockAudio();
  play('click', 0.4);
  overEl.hidden = true;
  titleEl.hidden = false;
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
  if (!game?.running) return;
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
  // PC: ← → ↓(A D S でも)でさばく。Enter / スペースで開始・もう一度
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    if (e.repeat) return;
    if (!titleEl.hidden && !startBtn.disabled) startGame('normal');
    else if (!overEl.hidden) startGame();
    return;
  }
  if (!game?.running) return;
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
document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
document.addEventListener('contextmenu', (e) => e.preventDefault());

document.addEventListener('visibilitychange', () => {
  paused = document.hidden;
});

// ---- ループ ----
let last = performance.now();
function loop(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!paused) {
    game.update(dt);
    // ベルトの模様を流す(build_stage.py で UV は 0.9 ごとに 1 周)
    if (stage.belt && (game.running || titleEl.hidden === false)) {
      const v = game.running && game.overTimer < 0 ? game.speed : game.running ? 0 : 1.2;
      stage.belt.offset.y = (stage.belt.offset.y + (v * dt) / 0.9) % 1;
    }
    crowd.update(dt);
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
