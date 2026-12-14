import './style.css';
import { audio } from './audio';
import { Game } from './game';
import { LEVELS, STAGES, stageIndexAt } from './levels';
import { Renderer, type Fx } from './render';
import { load, save } from './store';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

type Mode = 'title' | 'play' | 'over' | 'pause' | 'credits';
let mode: Mode = 'title';
let levelId = Number(load('pulse.level') ?? 0) || 0;
const renderer = new Renderer($<HTMLCanvasElement>('view'));
let game = new Game(levelId, true);
game.spawnDist = renderer.spawnDist();
const fx: Fx = { beat: 0, flash: 0, shake: 0, deathT: -1, menu: 1 };
let realTime = 0;
let overAt = 0;
let passedBest = false;

// ---------- 記録 ----------
const bestKey = (id: number) => `pulse.best.${id}`;
const getBest = (id: number) => Number(load(bestKey(id)) ?? 0) || 0;
const fmt = (t: number) => t.toFixed(2);
const accentOf = (id: number) => `hsl(${LEVELS[id].palette.hue},90%,62%)`;

// ---------- タイトルのカード ----------
function buildCards(): void {
  const box = $('cards');
  box.innerHTML = '';
  LEVELS.forEach((L, i) => {
    const b = getBest(i);
    const el = document.createElement('button');
    el.className = 'card' + (i === levelId ? ' sel' : '');
    el.style.setProperty('--c', accentOf(i));
    el.innerHTML = `<div class="num">LEVEL ${i + 1}</div><div class="name">${L.name}</div><div class="label">${L.label}</div>
      <div class="best">${fmt(b)}</div><div class="rank">${b > 0 ? STAGES[stageIndexAt(b)].name : '— NO RECORD —'}</div>`;
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      audio.unlock();
      if (i === levelId) startGame();
      else selectLevel(i);
    });
    box.appendChild(el);
  });
  document.documentElement.style.setProperty('--accent', accentOf(levelId));
}

function selectLevel(i: number): void {
  levelId = (i + LEVELS.length) % LEVELS.length;
  save('pulse.level', String(levelId));
  audio.play('move', 0.7);
  game = new Game(levelId, true);
  game.spawnDist = renderer.spawnDist();
  buildCards();
  audio.prefetch(LEVELS[levelId].track);
  if (audio.ctx) audio.menuMusic(LEVELS[levelId].track);
}

function show(m: Mode): void {
  mode = m;
  $('title').classList.toggle('hidden', m !== 'title');
  $('over').classList.toggle('hidden', m !== 'over');
  $('pause').classList.toggle('hidden', m !== 'pause');
  $('credits').classList.toggle('hidden', m !== 'credits');
  $('hud').classList.toggle('hidden', !(m === 'play' || m === 'pause' || m === 'over'));
}

// ---------- 流れ ----------
function startGame(): void {
  audio.unlock();
  game = new Game(levelId);
  game.spawnDist = renderer.spawnDist();
  const q = new URLSearchParams(location.search);
  if (q.has('god')) game.god = true;
  if (q.has('t')) game.time = Number(q.get('t')) || 0;
  fx.deathT = -1;
  fx.shake = 0;
  fx.flash = 0.35;
  passedBest = false;
  $('record').classList.add('hidden');
  $('hint').className = 'hint';
  $('alert').className = 'alert';
  $('best').textContent = `BEST ${fmt(getBest(levelId))}`;
  audio.startMusic(LEVELS[levelId].track);
  audio.play('go', 0.9);
  show('play');
  toast(STAGES[0].name);
}

function toTitle(): void {
  game = new Game(levelId, true);
  game.spawnDist = renderer.spawnDist();
  fx.deathT = -1;
  buildCards();
  show('title');
  audio.menuMusic(LEVELS[levelId].track);
}

function onDeath(): void {
  fx.deathT = 0;
  fx.shake = 1;
  fx.flash = 0.5;
  renderer.explode(game);
  audio.crash();
  audio.play('crash', 0.9);
  const t = game.time;
  const prev = getBest(levelId);
  const rec = t > prev;
  if (rec) save(bestKey(levelId), String(t));
  setTimeout(() => audio.play(rec && prev > 0 ? 'new_high_score' : 'game_over', 0.9), 450);
  $('overTime').textContent = fmt(t);
  $('overStage').textContent = game.stageName;
  $('overBest').textContent = `BEST ${fmt(Math.max(prev, t))}`;
  $('overRecord').classList.toggle('hidden', !(rec && prev > 0));
  overAt = performance.now();
  setTimeout(() => {
    if (mode === 'play' && !game.alive) show('over');
  }, 550);
}

let toastTimer = 0;
function toast(text: string): void {
  const el = $('toast');
  el.textContent = text;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove('show'), 1500);
}

// 仕掛けが初めて出た時の説明
const MECH_HINTS: Record<string, string> = {
  FORK: '分かれ道：奥の壁を見て、正しい空きを選べ',
  SURGE: 'サージ：壁の速さが急に変わる',
  FLIP: 'フリップ：画面がひっくり返る',
  WARP: 'ワープ：遠近がゆがむ',
};
let alertTimer = 0;
function alertMsg(text: string, kind: string): void {
  const el = $('alert');
  el.textContent = text;
  el.className = 'alert show ' + kind;
  clearTimeout(alertTimer);
  alertTimer = window.setTimeout(() => (el.className = 'alert'), 1400);
}
let hintTimer = 0;
function hintMsg(name: string, text: string): void {
  const el = $('hint');
  $('hintName').textContent = name;
  $('hintText').textContent = text;
  el.className = 'hint show';
  clearTimeout(hintTimer);
  hintTimer = window.setTimeout(() => (el.className = 'hint'), 2600);
}

function setPause(on: boolean): void {
  if (on && mode === 'play' && game.alive) {
    show('pause');
    audio.pause(true);
  } else if (!on && mode === 'pause') {
    show('play');
    audio.pause(false);
  }
}

// ---------- 入力 ----------
let keyL = false;
let keyR = false;
let lastDir = 0;
const touches = new Map<number, number>();

function inputDir(): number {
  let l = keyL;
  let r = keyR;
  for (const side of touches.values()) {
    if (side < 0) l = true;
    else r = true;
  }
  if (l && r) return lastDir;
  return l ? -1 : r ? 1 : 0;
}

const LEFT = ['ArrowLeft', 'KeyA'];
const RIGHT = ['ArrowRight', 'KeyD'];
addEventListener('keydown', (e) => {
  audio.unlock();
  if (LEFT.includes(e.code)) {
    keyL = true;
    lastDir = -1;
  }
  if (RIGHT.includes(e.code)) {
    keyR = true;
    lastDir = 1;
  }
  if (e.repeat) return;
  const go = e.code === 'Space' || e.code === 'Enter';
  if (mode === 'title') {
    if (LEFT.includes(e.code)) selectLevel(levelId - 1);
    else if (RIGHT.includes(e.code)) selectLevel(levelId + 1);
    else if (go) startGame();
    else if (e.code === 'KeyM') toggleMute();
  } else if (mode === 'over') {
    if (go || e.code === 'ArrowUp') {
      if (performance.now() - overAt > 250) startGame();
    } else if (e.code === 'Escape') toTitle();
  } else if (mode === 'play') {
    if (e.code === 'Escape' || e.code === 'KeyP') setPause(true);
  } else if (mode === 'pause') {
    if (e.code === 'Escape' || e.code === 'KeyP' || go) setPause(false);
    else if (e.code === 'KeyQ') toTitle();
  } else if (mode === 'credits') {
    if (e.code === 'Escape' || go) show('title');
  }
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup', (e) => {
  if (LEFT.includes(e.code)) keyL = false;
  if (RIGHT.includes(e.code)) keyR = false;
});

let usedTouch = matchMedia('(pointer: coarse)').matches;
addEventListener('pointerdown', (e) => {
  audio.unlock();
  if (e.pointerType === 'touch') usedTouch = true;
  if ((e.target as HTMLElement).closest('button')) return;
  if (mode === 'play') {
    const side = e.clientX < innerWidth / 2 ? -1 : 1;
    touches.set(e.pointerId, side);
    lastDir = side;
  } else if (mode === 'over') {
    if (performance.now() - overAt > 400) {
      startGame();
      const side = e.clientX < innerWidth / 2 ? -1 : 1;
      touches.set(e.pointerId, side);
      lastDir = side;
    }
  } else if (mode === 'title') {
    if (!audio.ctx || !$('title').dataset.music) {
      $('title').dataset.music = '1';
      audio.menuMusic(LEVELS[levelId].track);
    }
    if ((e.target as HTMLElement).closest('.cards, .levels')) return;
    startGame();
  } else if (mode === 'pause') setPause(false);
});
// 指を滑らせて反対側へ移ったら、向きも切り替える
addEventListener('pointermove', (e) => {
  if (!touches.has(e.pointerId)) return;
  const side = e.clientX < innerWidth / 2 ? -1 : 1;
  if (touches.get(e.pointerId) !== side) {
    touches.set(e.pointerId, side);
    lastDir = side;
  }
});
const lift = (e: PointerEvent) => touches.delete(e.pointerId);
addEventListener('pointerup', lift);
addEventListener('pointercancel', lift);
addEventListener('blur', () => {
  keyL = keyR = false;
  touches.clear();
  setPause(true);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) setPause(true);
});
addEventListener('contextmenu', (e) => e.preventDefault());

function toggleMute(): void {
  const m = audio.toggleMute();
  $('mute').textContent = m ? '♪ OFF' : '♪ ON';
}

$('prev').addEventListener('click', (e) => {
  e.stopPropagation();
  selectLevel(levelId - 1);
});
$('next').addEventListener('click', (e) => {
  e.stopPropagation();
  selectLevel(levelId + 1);
});
$('mute').addEventListener('click', (e) => {
  e.stopPropagation();
  audio.unlock();
  toggleMute();
});
$('creditsBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  show('credits');
});
$('creditsClose').addEventListener('click', (e) => {
  e.stopPropagation();
  show('title');
});
$('pauseMenu').addEventListener('click', (e) => {
  e.stopPropagation();
  toTitle();
});
$('mute').textContent = audio.muted ? '♪ OFF' : '♪ ON';
// タイトルで最初のキー入力があったら BGM を流す
addEventListener(
  'keydown',
  () => {
    if (mode === 'title') {
      $('title').dataset.music = '1';
      audio.menuMusic(LEVELS[levelId].track);
    }
  },
  { once: true },
);

// ---------- ループ ----------
let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(1 / 30, (now - last) / 1000);
  last = now;
  realTime += dt;
  audio.update(dt);
  fx.beat = audio.beat;

  const playing = mode === 'play' || mode === 'over';
  if (mode !== 'pause') {
    game.spawnDist = renderer.spawnDist();
    game.update(dt, mode === 'play' ? inputDir() : 0);
    for (const ev of game.events) {
      if (ev === 'stage') {
        renderer.stageUp();
        if (!game.demo) {
          fx.flash = 0.8;
          audio.play('stageup', 0.7);
          audio.play('level_up', 0.85);
          toast(game.stageName);
        }
      } else if (ev === 'death' && !game.demo) onDeath();
      else if (ev === 'surgeUp' || ev === 'surgeDown') {
        const up = ev === 'surgeUp';
        alertMsg(up ? '▲ SPEED UP' : '▼ SLOW DOWN', up ? 'up' : 'down');
        audio.play(up ? 'stageup' : 'move', 0.6, up ? 1.4 : 0.6);
      } else if (ev === 'flip') {
        fx.flash = Math.max(fx.flash, 0.35);
        fx.shake = Math.max(fx.shake, 0.25);
        audio.play('select', 0.6, 0.7);
      } else if (ev.startsWith('warn:')) {
        const hint = MECH_HINTS[ev.slice(5)];
        if (hint) hintMsg(ev.slice(5), hint);
      }
    }
  }
  if (fx.deathT >= 0) fx.deathT += dt;
  fx.flash = Math.max(0, fx.flash - dt * 2.2);
  fx.shake = Math.max(0, fx.shake - dt * 2.5);
  fx.menu += ((playing ? 0 : 1) - fx.menu) * Math.min(1, dt * 4);

  // 画面の左右の操作エリア(タッチ操作の時だけ表示)
  const padsOn = mode === 'play' && usedTouch;
  $('pads').classList.toggle('hidden', !padsOn);
  if (padsOn) {
    const d = inputDir();
    $('padL').classList.toggle('on', d < 0);
    $('padR').classList.toggle('on', d > 0);
  }

  if (playing) {
    $('time').textContent = fmt(game.time);
    $('stageName').textContent = game.stageName;
    $('stageBar').style.width = `${Math.min(1, game.stageProgress) * 100}%`;
    const best = getBest(levelId);
    if (!passedBest && game.alive && best > 0 && game.time > best) {
      passedBest = true;
      $('record').classList.remove('hidden');
      audio.play('select', 0.8);
    }
  }

  renderer.draw(game, fx, mode === 'pause' ? 0 : dt, realTime);
  requestAnimationFrame(frame);
}

buildCards();
show('title');
audio.prefetch(LEVELS[levelId].track);
requestAnimationFrame(frame);
