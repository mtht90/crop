// 起動・タイトル・設定・結果画面と、描画ループ
import * as THREE from 'three';
import '@fontsource/m-plus-rounded-1c/500.css';
import '@fontsource/m-plus-rounded-1c/800.css';
import '@fontsource/dela-gothic-one/400.css';
import './style.css';
import { preload, MODEL_NAMES, model } from './assets';
import { loadMotions } from './motion';
import { World } from './world';
import { audio } from './audio';
import { UI, $, el, ico, thumbUrl, diceBadge, itemBadge, facesText } from './ui';
import { Game, CamDirector, loadSave, clearSave, type GState, type PState } from './game';
import { CHARS, DICE, ITEMS, SPACE, STAR_PRICE, type SpaceType } from './defs';
import { loadRig } from './pieces';
import type { Rig } from './rig';
import type { Level } from './ai';
import { DieView } from './dice';

const BASE = import.meta.env.BASE_URL;
const canvas = $<HTMLCanvasElement>('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 900);
const cam = new CamDirector(camera);
const ui = new UI();
ui.camera = camera;
let pixelRatio = Math.min(devicePixelRatio, 2);

function resize() {
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  // 縦長の画面では少し引く
  camera.fov = innerWidth < innerHeight ? 58 : 42;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

let world: World;
let game: Game | null = null;
const rigs = new Map<number, Rig>();
const rigLoads = new Map<number, Promise<Rig>>();
const rigProgress = [0, 0, 0, 0];
function getRig(i: number) {
  let p = rigLoads.get(i);
  if (!p) {
    p = loadRig(CHARS[i], (k) => (rigProgress[i] = k)).then((r) => { rigs.set(i, r); return r; });
    rigLoads.set(i, p);
  }
  return p;
}

// ---------- 描画ループ ----------
let last = performance.now();
let slowFrames = 0;
// 開発用: ?ts=3 で時間を早送り
const DEV_TS = Math.max(1, Number(new URLSearchParams(location.search).get('ts')) || 1);
(window as unknown as { __ts: number }).__ts = DEV_TS;
let titleDice: DieView[] = [];
function loop(now: number) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  // 重いときは解像度を下げる
  if (dt > 0.03) slowFrames++; else slowFrames = Math.max(0, slowFrames - 1);
  if (slowFrames > 40 && pixelRatio > 1) { pixelRatio = Math.max(1, pixelRatio - 0.25); slowFrames = 0; resize(); }
  if (world) world.update(dt * DEV_TS);
  game?.update(dt * DEV_TS);
  for (const d of titleDice) { d.update(dt); d.root.rotation.y += dt * 0.3; }
  cam.update(dt);
  ui.update();
  if (world) renderer.render(world.scene, camera);
}

// ---------- 起動 ----------
async function boot() {
  const bar = $('#boot .bar i');
  await Promise.all([
    document.fonts.load('900 40px "Dela Gothic One"').catch(() => {}),
    document.fonts.load('800 20px "M PLUS Rounded 1c"').catch(() => {}),
  ]);
  await Promise.all([
    preload(MODEL_NAMES, (k) => (bar.style.width = `${Math.round(k * 90)}%`)),
    loadMotions(`${BASE}assets/anim/motions.json`).catch((e) => console.warn('motions', e)),
  ]);
  world = new World();
  await world.build();
  bar.style.width = '100%';
  world.setStar(world.board.starSpots[0]);
  requestAnimationFrame(loop);
  $('#boot').classList.add('out');
  setTimeout(() => $('#boot').remove(), 600);
  // 1回目のタップで音を有効にする
  const unlock = () => { audio.unlock(); removeEventListener('pointerdown', unlock); removeEventListener('keydown', unlock); };
  addEventListener('pointerdown', unlock);
  addEventListener('keydown', unlock);
  // キャラは裏で読み込んでおく
  CHARS.forEach((_, i) => setTimeout(() => getRig(i), 400 + i * 300));
  title();
}

// ---------- タイトル ----------
function clearScreens() { $('#screens').innerHTML = ''; }
function titleDiceShow(on: boolean) {
  for (const d of titleDice) world.scene.remove(d.root);
  titleDice = [];
  if (!on) return;
  const picks = ['icosa', 'gamble', 'star', 'octo', 'dodeca', 'normal', 'mini'];
  picks.forEach((id, k) => {
    const d = new DieView(DICE.find((x) => x.id === id)!, 1.3);
    const a = (k / picks.length) * Math.PI * 2;
    d.root.position.set(Math.cos(a) * 9, 4 + (k % 3), Math.sin(a) * 7 + 2);
    world.scene.add(d.root);
    titleDice.push(d);
  });
}

function title() {
  clearScreens();
  $('#hud').hidden = true;
  game = null;
  audio.bgm('title');
  cam.spin(new THREE.Vector3(0, 1, 2), 30, 15, 0.07);
  titleDiceShow(true);
  const save = loadSave();
  const s = el(`<div class="screen title">
    <h1 class="logo"><span>ダイス</span><span>パーティ</span></h1>
    <p class="tag">いろんなサイコロで スターを集めよう!</p>
    <div class="tbtns">
      <button class="big go">${ico('roll')}はじめから</button>
      ${save ? `<button class="big cont">${ico('hourglass')}つづきから<small>ターン ${save.turn}/${save.maxTurns}</small></button>` : ''}
      <div class="row"><button class="how">${ico('treasure-map')}あそびかた</button><button class="dex">${ico('dices')}ずかん</button><button class="cred">${ico('party-popper')}クレジット</button></div>
    </div>
    <button class="mute">${ico(audio.muted ? 'speaker-off' : 'speaker')}</button>
  </div>`);
  $('#screens').appendChild(s);
  s.querySelector('.go')!.addEventListener('click', () => { audio.unlock(); audio.play('accept'); setup(); });
  s.querySelector('.cont')?.addEventListener('click', () => { audio.unlock(); audio.play('accept'); startGame(save!); });
  s.querySelector('.how')!.addEventListener('click', () => { audio.play('click'); howTo(); });
  s.querySelector('.dex')!.addEventListener('click', () => { audio.play('click'); dex(); });
  s.querySelector('.cred')!.addEventListener('click', () => { audio.play('click'); credits(); });
  const mb = s.querySelector<HTMLButtonElement>('.mute')!;
  mb.addEventListener('click', () => { audio.unlock(); audio.setMuted(!audio.muted); mb.innerHTML = ico(audio.muted ? 'speaker-off' : 'speaker'); });
}

function sheet(cls: string, html: string) {
  const s = el(`<div class="screen sheet ${cls}"><div class="sbody">${html}</div><button class="close">とじる</button></div>`);
  $('#screens').appendChild(s);
  const close = () => { audio.play('cancel', 0.5); s.remove(); };
  s.querySelector('.close')!.addEventListener('click', close);
  return s;
}

function howTo() {
  const sp = (Object.keys(SPACE) as SpaceType[]).filter((t) => t !== 'start').map((t) => `<li><span class="sp" style="--c:#${SPACE[t].color.toString(16).padStart(6, '0')}">${SPACE[t].label ?? ico(SPACE[t].icon!)}</span><b>${SPACE[t].name}</b>${SPACE[t].desc}</li>`).join('');
  sheet('how', `<h2>${ico('treasure-map')}あそびかた</h2>
    <p>4人で盤をまわる すごろくです。決められたターンが終わったとき、<b>スター</b>を一番多く持っている人の勝ち(同じならコインが多い人)。</p>
    <h3>${ico('roll')}自分の番</h3>
    <ol><li><b>サイコロ</b>を選んで、頭の上のサイコロを <kbd>Space</kbd> / ボタンで たたく</li>
    <li>出た目の数だけ進む。分かれ道では 矢印で 道を選ぶ</li>
    <li>止まったマスで いろいろなことが起こる</li></ol>
    <h3>${ico('star')}スター</h3><p>盤のどこかに光る スターがあります。通りかかったとき ${STAR_PRICE} コインで買えます。買うと 別の場所へ引っこします。</p>
    <h3>${ico('dices')}サイコロとアイテム</h3><p><b>ダイス屋</b>・<b>道具屋</b>を通ると、コインで買い物ができます。サイコロは使い切り(ふつうのサイコロは何度でも)、サイコロは${3}つ・アイテムは${3}つまで持てます。アイテムはサイコロを振る前に1ターン1つ使えます。</p>
    <h3>マス</h3><ul class="spaces">${sp}</ul>
    <h3>ボーナススター</h3><p>最後に「ダイス王(サイコロを一番使った)」「あるき王」「コイン王(一番多く持っていた)」に スターが1つずつ贈られます。</p>
    <h3>操作</h3><p>マウス・タッチ、またはキーボード(<kbd>Space</kbd>/<kbd>Enter</kbd> 決定、<kbd>1</kbd>〜<kbd>9</kbd> 選ぶ、<kbd>←</kbd><kbd>→</kbd> 分かれ道、<kbd>Esc</kbd> もどる)</p>`);
}

function dex() {
  sheet('dex', `<h2>${ico('dices')}サイコロ ずかん</h2><div class="dexgrid">${DICE.map((d) => `
    <div class="dx r${d.rarity}" style="--c:#${d.color.toString(16).padStart(6, '0')}">${diceBadge(d, 'big')}<b>${d.name}</b><span class="faces">${facesText(d)}</span><small>${d.desc}</small><em>${d.price ? `${ico('coins')}${d.price}` : '最初から'}</em></div>`).join('')}</div>
    <h2>${ico('magic')}アイテム ずかん</h2><div class="dexgrid">${ITEMS.map((d) => `
    <div class="dx r${d.rarity}">${itemBadge(d, 'big')}<b>${d.name}</b><small>${d.desc}</small><em>${ico('coins')}${d.price}</em></div>`).join('')}</div>`);
}

function credits() {
  sheet('cred', `<h2>${ico('party-popper')}クレジット</h2>
  <p>このゲームの絵・音・キャラクターは、すべて外部の素材を使っています(多くは CC BY = 作者名の表示が条件のライセンス)。</p>
  <h3>3Dモデル</h3><ul>
  <li>村・自然・RPGアイテム・家具 … <b>Zsky</b>「Ultimate Modular RPG Village」(OpenGameArt, CC BY 4.0)</li>
  <li>サイコロ(4・6・8・12・20面)… <b>victorzzt</b>「3d Dice」(OpenGameArt, CC BY 4.0)</li>
  <li>宝箱 … <b>Skeleton64</b>「Low poly, flat textured, treasure chest.」(OpenGameArt, CC BY 4.0)</li>
  <li>スター … <b>JeremyWoods</b>「Star」(OpenGameArt, CC BY 3.0)</li></ul>
  <h3>キャラクター(VRoid Hub)</h3><ul>${CHARS.map((c) => `<li>${c.name} … 「${c.model}」<b>${c.author}</b>(各モデルの利用条件にて使用)</li>`).join('')}</ul>
  <h3>モーション</h3><ul><li>Universal Animation Library 1・2 … <b>Quaternius</b>(CC0)</li></ul>
  <h3>音楽</h3><ul><li>「Monkeys Spinning Monkeys」「Fluffing a Duck」「Local Forecast - Elevator」「Sneaky Snitch」「Wallpaper」… <b>Kevin MacLeod</b>(incompetech.com, CC BY 4.0)</li></ul>
  <h3>効果音(OpenGameArt)</h3><ul>
  <li>Multiple Dice Rolling … Justin Nichol (CC BY 3.0) / Bubble Pop … pokmon63 (CC BY 3.0)</li>
  <li>Coins sounds … jalastram (CC BY 3.0) / Coin Sounds … Varkalandar (CC BY 3.0)</li>
  <li>Menu Selection Click … NenadSimic (CC BY 3.0) / UI Accept・Decline・Jingles・Magic SFX … ViRiX (David McKee) (CC BY 3.0)</li>
  <li>Won! (Orchestral winning jingle) … spuispuin (CC BY 4.0) / Level Up sound effects … bart (CC BY 3.0)</li>
  <li>Applause … Blender Foundation (CC BY 3.0) / Shimmer … The Berklee College of Music (CC BY 3.0)</li>
  <li>Free Crowd Cheering Sounds … Gregor Quendel (CC BY 4.0) / 100+ game sound effects … Damaged Panda (CC BY 3.0)</li></ul>
  <h3>アイコン</h3><ul><li>game-icons.net … <b>Delapouite, Lorc, Skoll, DarkZaitzev</b>(CC BY 3.0)</li></ul>
  <h3>フォント</h3><ul><li>M PLUS Rounded 1c / Dela Gothic One(SIL Open Font License)</li></ul>
  <h3>プログラム</h3><ul><li>three.js・@pixiv/three-vrm(MIT)</li></ul>`);
}

// ---------- 設定 ----------
function setup() {
  clearScreens();
  let char = Number(localStorage.getItem('dp.char') ?? 0);
  let turns = Number(localStorage.getItem('dp.turns') ?? 15);
  let level = (localStorage.getItem('dp.level') ?? 'normal') as Level;
  let fast = localStorage.getItem('dp.fast') !== '0';
  const s = el(`<div class="screen setup"><div class="sbody">
    <h2>${ico('roll')}あそぶ準備</h2>
    <h3>キャラクターを選ぶ</h3>
    <div class="chars">${CHARS.map((c, i) => `<button class="ch" data-i="${i}" style="--c:${c.color}"><img src="${thumbUrl(i)}"><b>${c.name}</b><small>${c.title}</small></button>`).join('')}</div>
    <h3>ターン数</h3><div class="seg turns">${[10, 15, 20].map((t) => `<button data-v="${t}">${t}<small>ターン</small></button>`).join('')}</div>
    <h3>CPUの強さ</h3><div class="seg lv">${(['easy', 'normal', 'hard'] as Level[]).map((l) => `<button data-v="${l}">${{ easy: 'よわい', normal: 'ふつう', hard: 'つよい' }[l]}</button>`).join('')}</div>
    <h3>CPUの番</h3><div class="seg sp"><button data-v="0">ふつう</button><button data-v="1">はやい</button></div>
    </div><div class="row"><button class="back">もどる</button><button class="big go">${ico('party-popper')}スタート!</button></div></div>`);
  $('#screens').appendChild(s);
  const sync = () => {
    s.querySelectorAll<HTMLElement>('.ch').forEach((b) => b.classList.toggle('on', Number(b.dataset.i) === char));
    s.querySelectorAll<HTMLElement>('.turns button').forEach((b) => b.classList.toggle('on', Number(b.dataset.v) === turns));
    s.querySelectorAll<HTMLElement>('.lv button').forEach((b) => b.classList.toggle('on', b.dataset.v === level));
    s.querySelectorAll<HTMLElement>('.sp button').forEach((b) => b.classList.toggle('on', (b.dataset.v === '1') === fast));
  };
  sync();
  s.querySelectorAll<HTMLElement>('.ch').forEach((b) => b.addEventListener('click', () => { char = Number(b.dataset.i); audio.play('click'); sync(); }));
  s.querySelectorAll<HTMLElement>('.turns button').forEach((b) => b.addEventListener('click', () => { turns = Number(b.dataset.v); audio.play('click'); sync(); }));
  s.querySelectorAll<HTMLElement>('.lv button').forEach((b) => b.addEventListener('click', () => { level = b.dataset.v as Level; audio.play('click'); sync(); }));
  s.querySelectorAll<HTMLElement>('.sp button').forEach((b) => b.addEventListener('click', () => { fast = b.dataset.v === '1'; audio.play('click'); sync(); }));
  s.querySelector('.back')!.addEventListener('click', () => { audio.play('cancel', 0.5); title(); });
  s.querySelector('.go')!.addEventListener('click', () => {
    audio.play('accept');
    localStorage.setItem('dp.char', String(char));
    localStorage.setItem('dp.turns', String(turns));
    localStorage.setItem('dp.level', level);
    localStorage.setItem('dp.fast', fast ? '1' : '0');
    const mk = (c: number, human: boolean): PState => ({
      char: c, human, node: world.board.start, coins: 10, stars: 0, dice: [], items: [],
      stats: { earned: 0, maxCoins: 10, steps: 0, diceUsed: 0, happenings: 0 },
    });
    const auto = new URLSearchParams(location.search).has('auto'); // 開発用: 全員 CPU
    const players = [mk(char, !auto), ...CHARS.map((_, i) => i).filter((i) => i !== char).map((i) => mk(i, false))];
    const st: GState = {
      v: 1, turn: 0, maxTurns: Number(new URLSearchParams(location.search).get('turns')) || turns, order: [0, 1, 2, 3], cur: 0, star: world.board.starSpots[Math.floor(Math.random() * world.board.starSpots.length)],
      bank: 0, traps: {}, players, level, fast,
    };
    clearSave();
    startGame(st);
  });
}

// ---------- ゲーム開始 ----------
async function startGame(st: GState) {
  clearScreens();
  titleDiceShow(false);
  const ld = el(`<div class="screen loading"><div class="lbox"><h2>${ico('roll')}じゅんび中…</h2><div class="faces">${st.players.map((p) => `<img src="${thumbUrl(p.char)}">`).join('')}</div><div class="bar"><i></i></div></div></div>`);
  $('#screens').appendChild(ld);
  const iv = setInterval(() => {
    const k = st.players.reduce((a, p) => a + rigProgress[p.char], 0) / st.players.length;
    ld.querySelector<HTMLElement>('.bar i')!.style.width = `${Math.round(k * 100)}%`;
  }, 100);
  const rs = await Promise.all(st.players.map((p) => getRig(p.char)));
  clearInterval(iv);
  ld.remove();
  // 前のゲームのキャラを片付ける(同じ rig を使い回す)
  for (const r of rs) world.scene.remove(r.root);
  $('#hud').hidden = false;
  game = new Game(world, ui, cam, rs, st, { onEnd: (s) => results(s), onQuit: () => title() });
  game.run();
}

// ---------- メニュー(一時停止) ----------
$('#bMenu').innerHTML = ico('direction-signs');
$('#bMenu').addEventListener('click', () => {
  if (!game) return;
  game.pause(true);
  audio.play('click');
  const s = el(`<div class="screen sheet pause"><div class="sbody"><h2>メニュー</h2>
    <div class="col"><button class="mute">${ico(audio.muted ? 'speaker-off' : 'speaker')}音 ${audio.muted ? 'OFF' : 'ON'}</button>
    <button class="fast">${ico('hourglass')}CPUの番: ${game.st.fast ? 'はやい' : 'ふつう'}</button>
    <button class="how">${ico('treasure-map')}あそびかた</button>
    <button class="quit">${ico('checkered-flag')}セーブしてタイトルへ</button></div></div><button class="close">つづける</button></div>`);
  $('#screens').appendChild(s);
  s.querySelector('.mute')!.addEventListener('click', (e) => { audio.setMuted(!audio.muted); (e.currentTarget as HTMLElement).innerHTML = `${ico(audio.muted ? 'speaker-off' : 'speaker')}音 ${audio.muted ? 'OFF' : 'ON'}`; });
  s.querySelector('.fast')!.addEventListener('click', (e) => { game!.st.fast = !game!.st.fast; (e.currentTarget as HTMLElement).innerHTML = `${ico('hourglass')}CPUの番: ${game!.st.fast ? 'はやい' : 'ふつう'}`; });
  s.querySelector('.how')!.addEventListener('click', () => howTo());
  s.querySelector('.close')!.addEventListener('click', () => { audio.play('click'); s.remove(); game?.pause(false); });
  s.querySelector('.quit')!.addEventListener('click', () => {
    s.remove();
    const g = game!;
    // 今の人の番の最初からやり直せるように、番の始めのセーブを残す(進行中の変更は捨てる)
    g.stop();
    for (const p of g.pieces) { world.scene.remove(p.rig.root); world.scene.remove(p.ring); }
    ui.clearDock();
    $('#modal').innerHTML = '';
    $('#labels').innerHTML = '';
    title();
  });
});

// ---------- 結果 ----------
function results(st: GState) {
  const g = game!;
  $('#hud').hidden = true;
  audio.bgm('result');
  const order = st.players.map((_, i) => i).sort((a, b) => st.players[b].stars - st.players[a].stars || st.players[b].coins - st.players[a].coins);
  const rank = order.map((i) => 1 + order.filter((k) => st.players[k].stars > st.players[i].stars || (st.players[k].stars === st.players[i].stars && st.players[k].coins > st.players[i].coins)).length);
  // 表彰台(木箱を積む)
  const st0 = world.board.nodes[world.board.start];
  const c = st0.pos.clone().add(new THREE.Vector3(0, 0, 5));
  const podium = new THREE.Group();
  world.scene.add(podium);
  const heights = [1.4, 0.95, 0.5, 0];
  const xs = [0, -1.9, 1.9, 3.6];
  order.forEach((pi, k) => {
    const r = rank[k] - 1;
    const h = heights[r];
    const x = xs[k];
    if (h > 0) {
      const n = Math.round(h / 0.47);
      for (let j = 0; j < n; j++) {
        const b = model('crate');
        b.scale.setScalar(1.6);
        b.position.set(c.x + x, c.y + j * 0.47 * 1.6 / 1.6 * 1.0, c.z);
        b.scale.set(1.6, 0.67, 1.6);
        podium.add(b);
      }
    }
    const pc = g.pieces[pi];
    pc.place(new THREE.Vector3(c.x + x, c.y + h, c.z), 0);
    pc.ring.visible = false;
    pc.setMood(r === 0 ? 'happy' : r === 3 ? 'sad' : 'idle', 999);
  });
  cam.at(c.clone().add(new THREE.Vector3(0, -0.7, 0)), new THREE.Vector3(0, 2.3, 13.5), 1.6);
  const win = order[0];
  audio.play('fanfare');
  audio.play('applause', 0.6, 1, 0.5);
  const conf = setInterval(() => g.fx.confetti(c.clone().add(new THREE.Vector3(0, 1.5, 0)), 30), 1600);
  const s = el(`<div class="screen results">
    <div class="win" style="--c:${CHARS[st.players[win].char].color}">${ico('crown')}<b>${CHARS[st.players[win].char].name} の勝ち!</b></div>
    <div class="rtable">${order.map((i, k) => {
      const p = st.players[i];
      return `<div class="rrow r${rank[k]}" style="--c:${CHARS[p.char].color}"><span class="rk">${rank[k]}</span><img src="${thumbUrl(p.char)}"><b>${CHARS[p.char].name}${p.human ? '<i class="you">YOU</i>' : ''}</b>
      <span class="st">${ico('star')}${p.stars}</span><span class="co">${ico('coins')}${p.coins}</span>
      <small>とくべつサイコロ ${p.stats.diceUsed}回・${p.stats.steps}マス・最高 ${p.stats.maxCoins}コイン</small></div>`;
    }).join('')}</div>
    <div class="row"><button class="again big">${ico('roll')}もう一度</button><button class="totitle">タイトルへ</button></div></div>`);
  $('#screens').appendChild(s);
  const done = (again: boolean) => {
    clearInterval(conf);
    world.scene.remove(podium);
    for (const p of g.pieces) { world.scene.remove(p.rig.root); world.scene.remove(p.ring); p.ring.visible = true; }
    audio.play('accept');
    if (again) { clearScreens(); setup(); } else title();
  };
  s.querySelector('.again')!.addEventListener('click', () => done(true));
  s.querySelector('.totitle')!.addEventListener('click', () => done(false));
}

boot().catch((e) => {
  console.error(e);
  $('#boot p').textContent = '読み込みに失敗しました: ' + (e as Error).message;
});

// 開発用: コンソールから状態を見る
(window as unknown as { __dp: unknown }).__dp = { get game() { return game; }, get world() { return world; }, cam, camera };

// オフラインでも遊べるように(本番だけ)
if (import.meta.env.PROD && 'serviceWorker' in navigator && window.top === window && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}); });
}
