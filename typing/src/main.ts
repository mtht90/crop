import { ARTIFACT } from './safe';
import './style.css';
import { Stage } from './stage';
import { loadVrm } from './avatar';
import { RomajiMatcher, firstKey, normalizeKana } from './romaji';
import { KanaMatcher, MOD } from './kana';
import { GENERATED_COUNT, GENRES, Genre, Word, WordBag, genreCount } from './words';
import { sound } from './sound';
import { Mode, getBest, loadSavedVrm, saveVrm, submit } from './store';
import { CharaRef, bundled, gallery, isCached, loadBundled, loadOnline, saveChara, savedChara, urlCandidates } from './chara';
import type { TimeMode, WeatherMode } from './room';
import { TouchKeyboard, isTouch } from './touchkb';
import { PLACES, Place, fetchWeather, locate, savePlace } from './realsky';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const stage = makeStage();
(window as unknown as { __stage: Stage }).__stage = stage;
function makeStage(): Stage {
  try {
    return new Stage($('stage') as unknown as HTMLCanvasElement);
  } catch (err) {
    // 3D が使えない環境でもタイピングだけは遊べるようにする
    console.error(err);
    setTimeout(() => toast('3D 表示が使えないので、キャラなしで動いています', 5000));
    // どのメソッドを呼ばれても何もしない代わり
    const noop = () => {};
    const any: object = new Proxy({}, { get: (_, k) => (k === 'room' ? any : k === 'then' ? undefined : noop), set: () => true });
    return any as unknown as Stage;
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
  tkb.show(touchMode && (s === 'play' || s === 'count'));
}

// ---------- タッチ端末 ----------
let touchMode = isTouch();
const tkb = new TouchKeyboard(
  (k) => scene === 'play' && onType(k),
  () => (scene === 'play' ? finish(true) : scene === 'count' ? backToTitle() : undefined),
  () => rebuildMatchers(),
);
/** フリック(かな)で打つか、ローマ字で打つか */
const kanaMode = () => touchMode && tkb.layout === 'flick';
type Matcher = RomajiMatcher | KanaMatcher;
const makeMatcher = (kana: string): Matcher => (kanaMode() ? new KanaMatcher(kana) : new RomajiMatcher(kana));
/** 打ち方が変わったら、並んでいる言葉の判定を作り直す(いまの言葉は最初から) */
function rebuildMatchers() {
  document.body.classList.toggle('kana-mode', kanaMode());
  for (const c of cards) c.matcher = makeMatcher(c.word.kana);
  if (cards.length) renderCurrent();
  updateHint();
}
function setTouchMode(on: boolean) {
  if (touchMode === on) return;
  touchMode = on;
  rebuildMatchers();
  document.body.classList.toggle('touch', on);
  tkb.show(on && (scene === 'play' || scene === 'count'));
  updateHint();
}
document.body.classList.toggle('touch', touchMode);
document.body.classList.toggle('kana-mode', kanaMode());
// 指でさわったら画面キーボードを出す。本物のキーボードで打ったらしまう
window.addEventListener('pointerdown', (e) => e.pointerType === 'touch' && setTouchMode(true), true);

// ---------- 1 回分のゲーム ----------
const TIME_LIMIT = 60;
const SPRINT = 20;
const AHEAD = 6;

type Card = { word: Word; matcher: Matcher; el: HTMLDivElement };
let mode: Mode = 'endless';
let genreIdx = Math.max(0, GENRES.findIndex(([k]) => k === localStorage.getItem('uchikomi.genre')));
const genre = (): Genre => GENRES[genreIdx][0];
let bag = new WordBag(genre());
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
let screenLines: string[] = [];

function newCard(): Card {
  const word = bag.next();
  const el = document.createElement('div');
  el.className = 'card';
  $('stream').appendChild(el);
  return { word, matcher: makeMatcher(word.kana), el };
}

function start(m: Mode) {
  mode = m;
  bag = new WordBag(genre());
  $('stream').innerHTML = '';
  cards = [];
  for (let i = 0; i < AHEAD; i++) cards.push(newCard());
  correct = miss = wordsDone = combo = maxCombo = score = 0;
  screenLines = [];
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
  stage.setMood('result', isBest ? 'best' : acc >= 0.9 ? 'good' : 'meh');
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
    tkb.miss(key);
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
    stage.onKey(key === MOD ? 'j' : /^[a-z]$/.test(key) ? key : firstKey(key), combo);
    if (r === 'done') {
      wordsDone++;
      // ノーミスで打ちきるとボーナス
      score += c.matcher.typedText.length * (missedThisWord ? 2 : 6);
      missedThisWord = false;
      screenLines.push(`${c.word.text}  ${c.matcher.typedText}`);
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

/** 狭い画面(スマホ縦など)では次の言葉を横に並べず、いまのカードの上に小さく出す */
const narrow = () => window.innerWidth < 760;
/** 次の言葉を置く位置: いまのカードの右はし＋すきま */
function queueX() {
  const w = cards[0]?.el.offsetWidth ?? 520;
  return Math.max(300, w / 2 + 150);
}
/** カードに収まるよう、文字の長さと画面の幅から大きさを決める */
function fitCard(el: HTMLElement, word: Word, roma: number) {
  const avail = Math.min(window.innerWidth * 0.92, 860) - (narrow() ? 28 : 48);
  const text = [...word.text].reduce((n, ch) => n + (ch.charCodeAt(0) < 0x2e80 ? 0.6 : 1), 0);
  const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  el.style.setProperty('--fs-text', `${clamp(avail / (text * 1.04), 16, narrow() ? 28 : 36)}px`);
  el.style.setProperty('--fs-kana', `${clamp(avail / ([...word.kana].length * 1.02), 11, kanaMode() ? 26 : 16)}px`);
  el.style.setProperty('--fs-roma', `${clamp(avail / (roma * 0.62), 12, narrow() ? 22 : 26)}px`);
}
window.addEventListener('resize', () => scene !== 'title' && cards.length && layoutCards(true));

/** いまの言葉を真ん中に、次の言葉を右に小さく並べる(打ちきるごとに左へ流れる) */
function layoutCards(instant: boolean) {
  cards.forEach((c, i) => {
    const x = i === 0 ? 0 : queueX() + (i - 1) * 210;
    const s = i === 0 ? 1 : 0.62 - (i - 1) * 0.05;
    c.el.classList.toggle('current', i === 0);
    c.el.classList.toggle('instant', instant);
    c.el.style.transform = `translate(calc(-50% + ${x}px), 0) scale(${s})`;
    c.el.style.opacity = i === 0 ? '1' : narrow() ? '0' : String(Math.max(0, 0.85 - (i - 1) * 0.17));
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
  stage.setScreen(screenLines, m.typedText);
  const isKana = m instanceof KanaMatcher;
  if (isKana) {
    const e = m.expect;
    tkb.hint(e?.ch, e?.needMod);
  } else tkb.hint(rest[0]);
  fitCard(c.el, c.word, isKana ? kana.length : m.typedText.length + rest.length);
  const kanaLine = isKana
    ? `<span class="done">${esc(m.typedText)}</span><span class="next">${esc(kana.slice(k, k + 1))}</span>${esc(kana.slice(k + 1))}`
    : `<span class="done">${esc(kana.slice(0, k))}</span>${esc(kana.slice(k))}`;
  c.el.innerHTML =
    (narrow() && cards[1] ? `<div class="upnext">つぎ: ${esc(cards[1].word.text)}</div>` : '') +
    (c.word.tag ? `<div class="tag">${esc(c.word.tag)}</div>` : '') +
    `<div class="text">${esc(c.word.text)}</div>` +
    `<div class="kana">${kanaLine}</div>` +
    (isKana ? '' : `<div class="roma"><span class="done">${esc(m.typedText)}</span><span class="next">${esc(rest.slice(0, 1))}</span>${esc(rest.slice(1))}</div>`);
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
  if (!$('picker').hidden) {
    if (e.key === 'Escape') closePicker();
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
  setTouchMode(false);
  onType(e.key.toLowerCase());
});

function backToTitle() {
  show('title');
updateWordCount();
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

// ---------- キャラ ----------
let loadingChara = false;
async function useChara(ref: CharaRef, label: string, get: () => Promise<ArrayBuffer>) {
  if (loadingChara) return;
  loadingChara = true;
  toast(`${label} を呼んでいます…`, 120000);
  try {
    const data = await get();
    const a = await loadVrm(data, label);
    stage.setAvatar(a);
    $('charaName').textContent = label;
    saveChara(ref);
    toast(`${label} がやってきました！`);
    markCurrent();
  } catch (err) {
    console.error(err);
    toast(`読み込めませんでした: ${(err as Error).message}`, 5000);
  } finally {
    loadingChara = false;
  }
}

async function useCustom(name: string, data: ArrayBuffer) {
  await saveVrm(name, data);
  await useChara({ kind: 'custom' }, name.replace(/\.vrm$/i, ''), async () => data);
}

function useDefault() {
  stage.useDefaultAvatar();
  $('charaName').textContent = 'デフォルト';
  saveChara({ kind: 'default' });
  markCurrent();
}

$<HTMLInputElement>('vrmInput').addEventListener('change', async (e) => {
  const input = e.target as HTMLInputElement;
  const f = input.files?.[0];
  input.value = '';
  if (f) {
    closePicker();
    await useCustom(f.name, await f.arrayBuffer());
  }
});

// キャラ選び(収録・オンライン)
let pickerTab = 'bundled';
let galleryCol = 0;
let galleryShown = 0;
function openPicker() {
  $('picker').hidden = false;
  renderPicker();
}
function closePicker() {
  $('picker').hidden = true;
}
$('charaBtn').addEventListener('click', openPicker);
$('pickerClose').addEventListener('click', closePicker);
$('picker').addEventListener('click', (e) => {
  if (e.target === $('picker')) closePicker();
});
// アーティファクト版は外のサイトから取れないので、オンラインのタブを出さない
if (ARTIFACT) document.querySelector<HTMLElement>('[data-tab="online"]')?.remove();
document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) =>
  b.addEventListener('click', () => {
    pickerTab = b.dataset.tab!;
    renderPicker();
  }),
);

function currentKey(): string {
  const c = savedChara();
  if (!c) return 'bundled:Sendagaya_Shino.vrm';
  return c.kind === 'bundled' ? `bundled:${c.file}` : c.kind === 'online' ? `online:${c.url}` : c.kind;
}
function markCurrent() {
  const k = currentKey();
  document.querySelectorAll<HTMLElement>('.chara-card').forEach((el) => el.classList.toggle('on', el.dataset.key === k));
}

async function renderPicker() {
  document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) => b.classList.toggle('on', b.dataset.tab === pickerTab));
  const grid = $('pickerGrid');
  const info = $('pickerInfo');
  grid.innerHTML = '';
  if (pickerTab === 'bundled') {
    const list = await bundled();
    info.innerHTML = `この中に入っているキャラ(${list.length} 人)。すぐ呼べます。`;
    const def = card('default', 'デフォルト', '', '図形でできたキャラ');
    def.addEventListener('click', () => {
      useDefault();
      closePicker();
    });
    grid.appendChild(def);
    for (const c of list) {
      const el = card(`bundled:${c.file}`, c.name, c.thumb ? `./vrm/${c.thumb}` : '', `${c.source}<br>${licenseLabel(c.license)}${c.credit ? ` ・ ©${esc(c.copyright || c.author)}` : ''}`);
      el.addEventListener('click', () => {
        closePicker();
        useChara({ kind: 'bundled', file: c.file }, c.name, () => loadBundled(c.file));
      });
      grid.appendChild(el);
    }
  } else if (pickerTab === 'online') {
    const total = gallery.reduce((n, c) => n + c.items.length, 0);
    info.innerHTML =
      `自由に使える(CC0)公開アバター ${total.toLocaleString()} 人から選べます。選ぶとダウンロードして、次からはすぐ呼べます。<br>` +
      `<span class="cols">${gallery.map((c, i) => `<button class="chip${i === galleryCol ? ' on' : ''}" data-col="${i}">${esc(c.name)} <small>${c.items.length}</small></button>`).join('')}</span>`;
    info.querySelectorAll<HTMLButtonElement>('[data-col]').forEach((b) =>
      b.addEventListener('click', () => {
        galleryCol = Number(b.dataset.col);
        renderPicker();
      }),
    );
    galleryShown = 0;
    showMoreGallery();
  } else {
    info.innerHTML = 'VRoid Studio などで書き出した .vrm を読み込めます(画面にドラッグ＆ドロップでも OK)。';
    const el = document.createElement('label');
    el.className = 'chara-card upload';
    el.innerHTML = `<div class="ph">＋</div><b>VRM ファイルを選ぶ</b>`;
    el.appendChild($('vrmInput'));
    grid.appendChild(el);
    const saved = await loadSavedVrm().catch(() => undefined);
    if (saved) {
      const c = card('custom', saved.name.replace(/\.vrm$/i, ''), '', '前に読み込んだ VRM');
      c.addEventListener('click', () => {
        closePicker();
        useChara({ kind: 'custom' }, saved.name.replace(/\.vrm$/i, ''), async () => saved.data);
      });
      grid.appendChild(c);
    }
  }
  markCurrent();
}

function showMoreGallery() {
  const grid = $('pickerGrid');
  grid.querySelector('.more')?.remove();
  const col = gallery[galleryCol];
  const end = Math.min(col.items.length, galleryShown + 60);
  for (let i = galleryShown; i < end; i++) {
    const [name, url, thumb] = col.items[i];
    const el = card(`online:${url}`, name, thumb, `${esc(col.name)} ・ CC0`);
    const img = el.querySelector('img');
    if (img) {
      // IPFS の画像は混んでいたら別の入口から
      const alts = urlCandidates(thumb);
      let n = 0;
      img.addEventListener('error', () => {
        if (++n < alts.length) img.src = alts[n];
        else img.replaceWith(Object.assign(document.createElement('div'), { className: 'ph', textContent: '?' }));
      });
    }
    isCached(url).then((c) => c && el.classList.add('cached'));
    el.addEventListener('click', () => {
      closePicker();
      useChara({ kind: 'online', url, name }, name, () => loadOnline(url));
    });
    grid.appendChild(el);
  }
  galleryShown = end;
  if (end < col.items.length) {
    const more = document.createElement('button');
    more.className = 'more btn ghost';
    more.textContent = `もっと見る(のこり ${col.items.length - end} 人)`;
    more.addEventListener('click', showMoreGallery);
    grid.appendChild(more);
  }
  markCurrent();
}

function card(key: string, name: string, thumb: string, sub: string) {
  const el = document.createElement('button');
  el.className = 'chara-card';
  el.dataset.key = key;
  el.innerHTML = `${thumb ? `<img loading="lazy" src="${esc(thumb)}" alt="">` : `<div class="ph">${esc(name.slice(0, 1))}</div>`}<b>${esc(name)}</b><small>${sub}</small>`;
  return el;
}

function licenseLabel(l: string) {
  if (l.startsWith('CC0')) return 'CC0';
  if (l.includes('vrm.dev/licenses')) return 'VRM ライセンス';
  if (l.includes('hub.vroid.com')) return '再配布可';
  return esc(l);
}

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
  closePicker();
  await useCustom(f.name, await f.arrayBuffer());
});

// 前回のキャラを呼ぶ(はじめてなら収録キャラの 1 人目)
(async () => {
  const c = savedChara();
  try {
    if (c?.kind === 'default') return;
    if (c?.kind === 'custom') {
      const v = await loadSavedVrm();
      if (v) return useChara(c, v.name.replace(/\.vrm$/i, ''), async () => v.data);
    }
    if (c?.kind === 'online' && !ARTIFACT) return useChara(c, c.name, () => loadOnline(c.url));
    const list = await bundled();
    const b = list.find((x) => c?.kind === 'bundled' && x.file === c.file) ?? list[0];
    if (b) useChara({ kind: 'bundled', file: b.file }, b.name, () => loadBundled(b.file));
  } catch {
    /* デフォルトのまま */
  }
})();

// ---------- 時間帯と天気 ----------
const TIMES: [TimeMode, string][] = [['auto', 'リアル'], ['morning', '朝'], ['day', '昼'], ['evening', '夕方'], ['night', '夜']];
const WEATHERS: [WeatherMode, string][] = [['auto', 'リアル'], ['clear', '晴れ'], ['cloudy', 'くもり'], ['rain', '雨'], ['snow', '雪']];
let timeIdx = Math.max(0, TIMES.findIndex(([k]) => k === localStorage.getItem('uchikomi.time')));
let weatherIdx = Math.max(0, WEATHERS.findIndex(([k]) => k === localStorage.getItem('uchikomi.weather')));
function applyEnv() {
  stage.setTime(TIMES[timeIdx][0]);
  stage.setWeather(WEATHERS[weatherIdx][0]);
  $('timeBtn').textContent = `時間: ${TIMES[timeIdx][1]}`;
  $('weatherBtn').textContent = `天気: ${WEATHERS[weatherIdx][1]}`;
  localStorage.setItem('uchikomi.time', TIMES[timeIdx][0]);
  localStorage.setItem('uchikomi.weather', WEATHERS[weatherIdx][0]);
}
$('timeBtn').addEventListener('click', (e) => {
  timeIdx = (timeIdx + 1) % TIMES.length;
  (e.currentTarget as HTMLElement).blur();
  applyEnv();
});
$('weatherBtn').addEventListener('click', (e) => {
  weatherIdx = (weatherIdx + 1) % WEATHERS.length;
  (e.currentTarget as HTMLElement).blur();
  applyEnv();
});
applyEnv();
setInterval(() => ($('envNow').textContent = stage.room.describe()), 1000);

// ---------- 現実の天気 ----------
// 選んだ場所の天気を 15 分ごとに取りにいく(取れない環境では、それっぽい天気のまま)
let weatherTimer = 0;
async function refreshWeather() {
  clearTimeout(weatherTimer);
  weatherTimer = window.setTimeout(refreshWeather, 15 * 60_000);
  if (!stage.room) return;
  try {
    stage.room.real = await fetchWeather(stage.room.place);
  } catch (err) {
    console.warn('天気を取れませんでした', err);
  }
}
function setPlace(p: Place) {
  if (!stage.room) return;
  stage.room.place = p;
  stage.room.real = null;
  savePlace(p);
  refreshWeather();
}
{
  const sel = $<HTMLSelectElement>('placeSel');
  const cur = stage.room?.place;
  const opts = [...PLACES];
  if (cur && !opts.some((p) => p.name === cur.name)) opts.unshift(cur);
  sel.innerHTML =
    opts.map((p, i) => `<option value="${i}"${p.name === cur?.name ? ' selected' : ''}>${esc(p.name)}</option>`).join('') +
    (ARTIFACT ? '' : '<option value="here">現在地を使う</option>');
  sel.addEventListener('change', async () => {
    sel.blur();
    if (sel.value !== 'here') return setPlace(opts[Number(sel.value)]);
    try {
      const p = await locate();
      opts.unshift(p);
      sel.insertAdjacentHTML('afterbegin', `<option value="0">現在地</option>`);
      [...sel.options].forEach((o, i) => o.value !== 'here' && (o.value = String(i)));
      sel.value = '0';
      setPlace(p);
    } catch (err) {
      toast((err as Error).message);
      sel.value = String(opts.findIndex((p) => p.name === stage.room?.place.name));
    }
  });
  refreshWeather();
}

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

// exe の自動更新のお知らせ(インストーラー版だけ届く)
window.native?.onUpdate?.((m) => {
  const bar = $('updBar');
  if (m.state === 'downloading') {
    toast(`新しい版 v${m.version} をダウンロードしています…`, 4000);
    return;
  }
  bar.innerHTML = `新しい版 v${esc(m.version)} の準備ができました <button>いま再起動して更新</button>`;
  bar.hidden = false;
  bar.querySelector('button')!.onclick = () => window.native?.restartToUpdate?.();
  toast('次にアプリを閉じたときにも自動で更新されます', 5000);
});
window.native?.version?.().then((v) => ($('appVer').textContent = `v${v}`));

show('title');
function updateHint() {
  $('hintHow').textContent = kanaMode() ? '下に出るフリックキーボードでかなを打ってね' : touchMode ? '下に出るキーボードでローマ字を打ってね' : '半角英数(IME オフ)で遊んでね';
}
updateHint();
function updateWordCount() {
  const g = genre();
  const gen = g === 'kyoyo' || g === 'kotoba' ? '' : ` ＋ 組み合わせ ${Math.floor(GENERATED_COUNT / 10000)} 万通り以上`;
  $('wordCount').textContent = `お題 ${genreCount(g).toLocaleString()} 語${g === 'all' ? gen : g === 'trend' ? ' ＋ 組み合わせ' : g === 'kurashi' ? gen : ''}`;
  $('genreBtn').textContent = `お題: ${GENRES[genreIdx][1]}`;
}
$('genreBtn').addEventListener('click', (e) => {
  genreIdx = (genreIdx + 1) % GENRES.length;
  localStorage.setItem('uchikomi.genre', genre());
  (e.currentTarget as HTMLElement).blur();
  updateWordCount();
});
updateWordCount();
