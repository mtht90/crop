import './style.css';
import { Stage } from './stage';
import { loadVrm } from './avatar';
import { RomajiMatcher, normalizeKana } from './romaji';
import { Word, WordBag } from './words';
import { sound } from './sound';
import { Mode, clearVrm, getBest, loadSavedVrm, saveVrm, submit } from './store';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = makeStage();
function makeStage(): Stage {
  try {
    return new Stage($('stage') as unknown as HTMLCanvasElement);
  } catch (err) {
    // 3D が使えない環境でもタイピングだけは遊べるようにする
    console.error(err);
    setTimeout(() => toast('3D 表示が使えないので、キャラなしで動いています', 5000));
    const noop = () => {};
    return { setAvatar: noop, useDefaultAvatar: noop, setMood: noop, onKey: noop, onWord: noop, onMiss: noop } as unknown as Stage;
  }
}

// ---------- 画面の切りかえ ----------
type Scene = 'title' | 'count' | 'play' | 'result';
let scene: Scene = 'title';
function show(s: Scene) {
  scene = s;
  $('title').hidden = s !== 'title';
  $('hud').hidden = s !== 'play' && s !== 'count';
  $('count').hidden = s !== 'count';
  $('result').hidden = s !== 'result';
  document.body.dataset.scene = s;
}

// ---------- 1 回分のゲーム ----------
const TIME_LIMIT = 60;
const SPRINT = 20;
const AHEAD = 6;

type Card = { word: Word; matcher: RomajiMatcher; el: HTMLDivElement };
let mode: Mode = 'endless';
let bag = new WordBag();
let cards: Card[] = [];
let startAt = 0;
let endAt = 0;
let correct = 0;
let miss = 0;
let wordsDone = 0;
let combo = 0;
let maxCombo = 0;
let score = 0;
let missedThisWord = false;

function newCard(): Card {
  const word = bag.next();
  const el = document.createElement('div');
  el.className = 'card';
  $('stream').appendChild(el);
  return { word, matcher: new RomajiMatcher(word.kana), el };
}

function start(m: Mode) {
  mode = m;
  bag = new WordBag();
  $('stream').innerHTML = '';
  cards = [];
  for (let i = 0; i < AHEAD; i++) cards.push(newCard());
  correct = miss = wordsDone = combo = maxCombo = score = 0;
  missedThisWord = false;
  $('timeLabel').textContent = m === 'time60' ? 'のこり' : m === 'sprint20' ? 'タイム' : '経過';
  layoutCards(true);
  updateHud();
  show('count');
  stage.setMood('play');
  let n = 3;
  const tick = () => {
    if (scene !== 'count') return;
    if (n > 0) {
      $('count').textContent = String(n);
      $('count').classList.remove('pop');
      void $('count').offsetWidth;
      $('count').classList.add('pop');
      sound.count();
      n--;
      setTimeout(tick, 600);
    } else {
      sound.go();
      startAt = performance.now();
      show('play');
    }
  };
  tick();
}

function elapsed(): number {
  return ((scene === 'result' ? endAt : performance.now()) - startAt) / 1000;
}

function finish(aborted = false) {
  if (scene !== 'play') return;
  endAt = performance.now();
  const time = Math.min(elapsed(), mode === 'time60' ? TIME_LIMIT : Infinity);
  const total = correct + miss;
  const acc = total ? correct / total : 1;
  const kpm = time > 0 ? (correct / time) * 60 : 0;
  // スプリントを途中でやめたときは記録にしない
  const counts = !(aborted && mode === 'sprint20');
  const isBest = counts && submit(mode, { score: Math.round(score), kpm, acc, time, at: Date.now() });

  $('resTitle').textContent = aborted && mode !== 'endless' ? 'ここまで！' : mode === 'time60' ? 'タイムアップ！' : 'おつかれさま！';
  $('resNew').hidden = !isBest;
  if (mode === 'sprint20' && counts) {
    $('resMainLabel').textContent = `${SPRINT} 問のタイム`;
    $('resMain').textContent = `${time.toFixed(2)} 秒`;
  } else {
    $('resMainLabel').textContent = 'スコア';
    $('resMain').textContent = Math.round(score).toLocaleString();
  }
  $('resKpm').textContent = Math.round(kpm).toString();
  $('resAcc').textContent = `${(acc * 100).toFixed(1)}%`;
  $('resWords').textContent = String(wordsDone);
  $('resCombo').textContent = String(maxCombo);
  $('resMiss').textContent = String(miss);
  $('resTime').textContent = `${time.toFixed(1)} 秒`;
  show('result');
  sound.finish();
  stage.setMood('result', isBest ? 1 : Math.max(0.3, acc - 0.2));
  refreshBest();
}

function onType(key: string) {
  const c = cards[0];
  const r = c.matcher.press(key);
  if (r === 'miss') {
    miss++;
    combo = 0;
    missedThisWord = true;
    sound.miss();
    stage.onMiss();
    c.el.classList.remove('shake');
    void c.el.offsetWidth;
    c.el.classList.add('shake');
    flashCombo(true);
  } else {
    correct++;
    combo++;
    maxCombo = Math.max(maxCombo, combo);
    score += 10 * (1 + Math.min(combo, 100) / 50);
    sound.key(combo);
    stage.onKey();
    if (r === 'done') {
      wordsDone++;
      // ノーミスで打ちきるとボーナス
      score += c.matcher.typedText.length * (missedThisWord ? 2 : 6);
      missedThisWord = false;
      sound.word(combo);
      stage.onWord(combo);
      advance();
      if (mode === 'sprint20' && wordsDone >= SPRINT) {
        finish();
        return;
      }
    }
    flashCombo(false);
  }
  renderCurrent();
  updateHud();
}

function advance() {
  const done = cards.shift()!;
  done.el.classList.add('gone');
  done.el.style.transform = `translate(calc(-50% - 380px), -10px) scale(0.7)`;
  setTimeout(() => done.el.remove(), 600);
  cards.push(newCard());
  layoutCards(false);
}

/** いまの言葉を真ん中に、次の言葉を右に小さく並べる(打ちきるごとに左へ流れる) */
function layoutCards(instant: boolean) {
  cards.forEach((c, i) => {
    const x = i === 0 ? 0 : 300 + (i - 1) * 210;
    const s = i === 0 ? 1 : 0.62 - (i - 1) * 0.05;
    c.el.classList.toggle('current', i === 0);
    c.el.classList.toggle('instant', instant);
    c.el.style.transform = `translate(calc(-50% + ${x}px), 0) scale(${s})`;
    c.el.style.opacity = i === 0 ? '1' : String(Math.max(0, 0.85 - (i - 1) * 0.17));
    c.el.style.zIndex = String(10 - i);
    if (i > 0) c.el.innerHTML = `<div class="text">${esc(c.word.text)}</div>`;
  });
  renderCurrent();
  if (instant) requestAnimationFrame(() => cards.forEach((c) => c.el.classList.remove('instant')));
}

function renderCurrent() {
  const c = cards[0];
  if (!c) return;
  const m = c.matcher;
  const kana = normalizeKana(c.word.kana);
  const k = m.kanaProgress;
  const rest = m.restText;
  c.el.innerHTML =
    `<div class="text">${esc(c.word.text)}</div>` +
    `<div class="kana"><span class="done">${esc(kana.slice(0, k))}</span>${esc(kana.slice(k))}</div>` +
    `<div class="roma"><span class="done">${esc(m.typedText)}</span><span class="next">${esc(rest.slice(0, 1))}</span>${esc(rest.slice(1))}</div>`;
}

function updateHud() {
  const t = scene === 'play' ? elapsed() : 0;
  const total = correct + miss;
  $('score').textContent = Math.round(score).toLocaleString();
  $('kpm').textContent = t > 1 ? String(Math.round((correct / t) * 60)) : '-';
  $('acc').textContent = total ? `${Math.round((correct / total) * 100)}%` : '100%';
  $('words').textContent = mode === 'sprint20' ? `${wordsDone}/${SPRINT}` : String(wordsDone);
  $('comboN').textContent = String(combo);
  $('combo').classList.toggle('hot', combo >= 30);
  $('combo').style.opacity = combo >= 5 ? '1' : '0';
}

function flashCombo(broke: boolean) {
  const el = $('combo');
  el.classList.remove('bump', 'broke');
  void el.offsetWidth;
  el.classList.add(broke ? 'broke' : 'bump');
}

function tickTimer() {
  if (scene === 'play') {
    const t = elapsed();
    if (mode === 'time60') {
      const left = Math.max(0, TIME_LIMIT - t);
      $('time').textContent = left.toFixed(1);
      $('time').classList.toggle('hurry', left < 10);
      if (left <= 0) finish();
    } else {
      $('time').textContent = t.toFixed(1);
      $('time').classList.remove('hurry');
    }
  } else if (scene === 'count') {
    $('time').textContent = mode === 'time60' ? TIME_LIMIT.toFixed(1) : '0.0';
  }
  requestAnimationFrame(tickTimer);
}
requestAnimationFrame(tickTimer);
setInterval(() => scene === 'play' && updateHud(), 500);

// ---------- キー入力 ----------
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Process' || e.isComposing) {
    toast('IME がオンになっています。半角英数にしてね');
    e.preventDefault();
    return;
  }
  if (scene === 'title') {
    const m = ({ '1': 'endless', '2': 'time60', '3': 'sprint20' } as Record<string, Mode>)[e.key];
    if (m) start(m);
    return;
  }
  if (scene === 'count') {
    if (e.key === 'Escape') backToTitle();
    return;
  }
  if (scene === 'result') {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      start(mode);
    } else if (e.key === 'Escape') backToTitle();
    return;
  }
  // 遊んでいるとき
  if (e.key === 'Escape') {
    finish(true);
    return;
  }
  if (e.key.length !== 1) return;
  e.preventDefault();
  if (e.repeat) return;
  onType(e.key.toLowerCase());
});

function backToTitle() {
  show('title');
  stage.setMood('title');
}

// ---------- タイトル画面 ----------
document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((b) =>
  b.addEventListener('click', () => {
    b.blur();
    start(b.dataset.mode as Mode);
  }),
);
$('retry').addEventListener('click', () => start(mode));
$('toTitle').addEventListener('click', backToTitle);
$('soundBtn').addEventListener('click', (e) => {
  sound.toggle();
  (e.currentTarget as HTMLElement).blur();
  refreshSoundBtn();
});
function refreshSoundBtn() {
  $('soundBtn').textContent = `音: ${sound.on ? 'ON' : 'OFF'}`;
}
refreshSoundBtn();

function refreshBest() {
  for (const m of ['endless', 'time60', 'sprint20'] as Mode[]) {
    const b = getBest(m);
    const el = document.querySelector<HTMLElement>(`[data-best="${m}"]`)!;
    el.textContent = !b ? '' : m === 'sprint20' ? `ベスト ${b.time.toFixed(2)} 秒` : `ベスト ${b.score.toLocaleString()} 点`;
  }
}
refreshBest();

// ---------- VRM ----------
async function useVrm(name: string, data: ArrayBuffer, save: boolean) {
  toast(`${name} を読み込み中…`, 60000);
  try {
    const a = await loadVrm(data);
    stage.setAvatar(a);
    $('charaName').textContent = name.replace(/\.vrm$/i, '');
    $('vrmReset').hidden = false;
    if (save) await saveVrm(name, data);
    toast(`${name.replace(/\.vrm$/i, '')} がステージに来ました！`);
  } catch (err) {
    console.error(err);
    toast(`読み込めませんでした: ${(err as Error).message}`, 5000);
  }
}

$<HTMLInputElement>('vrmInput').addEventListener('change', async (e) => {
  const input = e.target as HTMLInputElement;
  const f = input.files?.[0];
  input.value = '';
  if (f) await useVrm(f.name, await f.arrayBuffer(), true);
});
$('vrmReset').addEventListener('click', async () => {
  stage.useDefaultAvatar();
  $('charaName').textContent = 'デフォルト';
  $('vrmReset').hidden = true;
  await clearVrm();
});

let dragDepth = 0;
window.addEventListener('dragenter', (e) => {
  e.preventDefault();
  dragDepth++;
  if (scene === 'title' || scene === 'result') $('drop').hidden = false;
});
window.addEventListener('dragleave', () => {
  if (--dragDepth <= 0) $('drop').hidden = true;
});
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', async (e) => {
  e.preventDefault();
  dragDepth = 0;
  $('drop').hidden = true;
  const f = e.dataTransfer?.files[0];
  if (!f) return;
  if (!/\.vrm$/i.test(f.name)) return toast('.vrm ファイルを入れてね');
  if (scene === 'play' || scene === 'count') return;
  await useVrm(f.name, await f.arrayBuffer(), true);
});

// 前回の VRM を戻す
loadSavedVrm()
  .then((v) => v && useVrm(v.name, v.data, false))
  .catch(() => {});

// ---------- そのほか ----------
let toastTimer = 0;
function toast(msg: string, ms = 2200) {
  const el = $('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (el.hidden = true), ms);
}

function esc(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

show('title');
