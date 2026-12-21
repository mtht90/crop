import * as THREE from 'three';
import './style.css';
import { Stage, progress, loadedMB, pending, SEATS } from './stage';
import { loadCardTexture, CardView } from './cards';
import { updateTweens } from './anim';
import { Cpu, NAMES } from './chara';
import { Game } from './game';
import { Poker } from './poker';
import { Blackjack } from './blackjack';
import { ChipRenderer } from './chips';
import type { TableGame } from './table';
import { ui } from './ui';
import { isMuted, play, setMuted, unlockAudio } from './audio';

// iPhone・iPad の Safari では、3Dモデルの画像を ImageBitmap で読むと止まることがあるので、
// ふつうの画像読み込みを使わせる(GLTFLoader は createImageBitmap が無ければそちらを使う)
const apple = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
if (apple) (window as unknown as { createImageBitmap?: unknown }).createImageBitmap = undefined;

const canvas = document.getElementById('view') as HTMLCanvasElement;
const stage = new Stage(canvas);
const ro = new ResizeObserver(() => stage.resize());
ro.observe(canvas);
stage.resize();

let game: TableGame | null = null;
let games: { oldmaid: Game; poker: Poker; blackjack: Blackjack } | null = null;
type Kind = 'oldmaid' | 'poker' | 'blackjack';
const chips = new ChipRenderer();
let cpus: Cpu[] = [];
let allKeys: string[] = [];
const HOME_PITCH = -0.36;
const touch = matchMedia('(pointer: coarse)').matches;

// ---------- 読み込み ----------

let step = '';
let loadTimer = 0;
let failed = false;

// 読み込み中に起きたエラーは画面に出す(固まったときに原因が分かるように)
const showError = (e: unknown) => {
  if (game || /ResizeObserver/.test(String((e as Error)?.message ?? e))) return;
  const m = e instanceof Error ? e.message : String((e as PromiseRejectionEvent)?.reason ?? e);
  failed = true;
  clearInterval(loadTimer);
  ui.loading(`読み込みに失敗しました（${step || '準備'}）：${m.slice(0, 120)}`);
};
addEventListener('error', (e) => showError(e.error ?? e.message));
addEventListener('unhandledrejection', (e) => showError(e.reason));
canvas.addEventListener('webglcontextlost', () => {
  failed = true;
  clearInterval(loadTimer);
  ui.loading(`画面の描画が止まりました（メモリ不足の可能性・${step || '準備'}）。ページを開き直してください。`);
});

async function boot() {
  let sizes: Record<string, number> = {};
  try {
    sizes = await (await fetch('gen/sizes.json')).json();
    allKeys = await (await fetch('gen/vrm/index.json')).json();
  } catch {
    allKeys = [];
  }
  // 4人のうち3人を席に(残りの1人は「メンバー交代」で入れ替え)
  const keys = [...allKeys].sort(() => Math.random() - 0.5).slice(0, 3);
  while (keys.length < 3) keys.push(`none${keys.length}`);
  const need = ['gen/table_oval.json', 'gen/table_stadium.json', 'gen/table_halfmoon.json', 'gen/Chandelier_02.json', 'gen/GreenChair_01.json', 'gen/poker_chips.json', ...keys.map((k) => `gen/vrm/${k}.json`)];
  progress.total = need.reduce((a, f) => a + (sizes[f] ?? 0), 0);
  loadTimer = setInterval(() => {
    if (failed) return;
    const t = progress.total / 1e6;
    const mb = t ? `${Math.min(loadedMB(), t).toFixed(0)} / ${t.toFixed(0)} MB` : `${loadedMB().toFixed(0)} MB`;
    const wait = [...pending].join('・');
    ui.loading(`読み込み中… ${mb}${step ? `（${step}）` : ''}${wait ? `\n準備中：${wait}` : ''}`);
  }, 200);

  const seats = SEATS.oval.slice(1);
  cpus = keys.map((k) => new Cpu(k, NAMES[k] ?? 'ゲスト'));
  step = '部屋';
  // 1つずつ読む(スマホでメモリが一度に膨らまないように)
  await stage.build();
  await loadCardTexture(stage.renderer);
  await stage.addChairs();
  await chips.load(stage.scene);
  // キャラは1人ずつ読む(スマホでメモリが一度に膨らまないように)
  for (const [i, c] of cpus.entries()) {
    step = `キャラクター ${i + 1}/3`;
    await c.load(seats[i]);
    stage.scene.add(c.root, c.lookTarget);
  }
  step = '';
  clearInterval(loadTimer);
  games = { oldmaid: new Game(stage, cpus), poker: new Poker(stage, cpus, chips), blackjack: new Blackjack(stage, cpus, chips) };
  (window as unknown as { __games: unknown; __cpus: Cpu[] }).__games = games; // 動作確認用
  (window as unknown as { __cpus: Cpu[] }).__cpus = cpus;
  ui.showStart(true);
  // URL の #poker / #oldmaid で、そのゲームをすぐ選べる
  const h = location.hash.slice(1);
  if (h === 'poker' || h === 'oldmaid' || h === 'blackjack') select(h);
}

/** ゲームを選ぶ: 卓を替え、キャラを席に着かせる */
function select(kind: Kind) {
  if (!games) return;
  const g = games[kind];
  if (game && game !== g) game.clear();
  game = g;
  (window as unknown as { __game: TableGame }).__game = g;
  stage.useTable(g.table);
  cpus.forEach((c, i) => c.setSeat(SEATS[g.table][i + 1]));
  g.update(1);
}

async function start(kind: Kind) {
  ui.hideTitle();
  await unlockAudio();
  select(kind);
  void game?.play();
}

boot().catch((e) => {
  console.error(e);
  showError(e);
});

// ---------- ボタン ----------

ui.el('omBtn').addEventListener('click', () => void start('oldmaid'));
ui.el('pkBtn').addEventListener('click', () => void start('poker'));
ui.el('bjBtn').addEventListener('click', () => void start('blackjack'));
ui.el('menuBtn').addEventListener('click', () => {
  if (game?.running) return;
  ui.hideResult();
  ui.say('');
  ui.showTitle();
});
ui.el('againBtn').addEventListener('click', () => {
  if (game && !game.running) void game.play();
});
ui.el('swapBtn').addEventListener('click', async () => {
  if (!game || game.running) return;
  const out = allKeys.filter((k) => !cpus.some((c) => c.key === k));
  if (!out.length) return;
  const b = ui.el<HTMLButtonElement>('swapBtn');
  b.disabled = true;
  b.textContent = '入れ替え中…';
  const seat = 1 + Math.floor(Math.random() * 3);
  const old = cpus[seat - 1];
  const key = out[Math.floor(Math.random() * out.length)];
  const c = new Cpu(key, NAMES[key] ?? 'ゲスト');
  await c.load(SEATS[stage.table][seat]);
  stage.scene.remove(old.root, old.lookTarget);
  stage.scene.add(c.root, c.lookTarget);
  cpus[seat - 1] = c;
  games!.oldmaid.setCpu(seat, c);
  games!.poker.setCpu(seat, c);
  games!.blackjack.setCpu(seat, c);
  b.disabled = false;
  b.textContent = 'メンバー交代';
  void game.play();
});
const soundBtn = ui.el<HTMLButtonElement>('soundBtn');
const paintSound = () => {
  soundBtn.textContent = isMuted() ? '音：オフ' : '音：オン';
  soundBtn.setAttribute('aria-pressed', String(!isMuted()));
};
paintSound();
soundBtn.addEventListener('click', async () => {
  await unlockAudio();
  setMuted(!isMuted());
  paintSound();
});
ui.el('viewBtn').addEventListener('click', () => {
  stage.yaw = 0;
  stage.pitch = HOME_PITCH;
  stage.applyLook();
});
for (const id of ['creditBtn', 'creditBtn2']) ui.el(id).addEventListener('click', () => ((ui.el('credits') as HTMLDialogElement).hidden = false));
ui.el('creditClose').addEventListener('click', () => ((ui.el('credits') as HTMLDialogElement).hidden = true));

// ---------- 見回す・カードを選ぶ ----------

const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let down: { x: number; y: number; yaw: number; pitch: number; moved: boolean; id: number } | null = null;
let lastDrag = -10;
let armed: CardView | null = null; // スマホ: 1回目のタップで持ち上げ、2回目で引く

function cardAt(x: number, y: number): CardView | null {
  if (!game || !game.pickable.length) return null;
  const r = canvas.getBoundingClientRect();
  ndc.set(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, stage.camera);
  const meshes = game.pickable.flatMap((v) => v.obj.children);
  const hit = ray.intersectObjects(meshes, false)[0];
  return (hit?.object.userData.card as CardView) ?? null;
}

canvas.addEventListener('pointerdown', (e) => {
  down = { x: e.clientX, y: e.clientY, yaw: stage.yaw, pitch: stage.pitch, moved: false, id: e.pointerId };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove', (e) => {
  if (down && down.id === e.pointerId) {
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    if (!down.moved && Math.hypot(dx, dy) > 6) down.moved = true;
    if (down.moved) {
      const k = 2.4 / Math.max(canvas.clientHeight, 1);
      stage.yaw = down.yaw + dx * k;
      stage.pitch = down.pitch + dy * k;
      stage.applyLook();
      lastDrag = performance.now() / 1000;
    }
    return;
  }
  if (e.pointerType === 'mouse') {
    const c = cardAt(e.clientX, e.clientY);
    game?.hover(c);
    canvas.style.cursor = c ? 'pointer' : 'grab';
  }
});
const up = (e: PointerEvent) => {
  if (!down || down.id !== e.pointerId) return;
  const wasDrag = down.moved;
  down = null;
  if (wasDrag || !game) return;
  const c = cardAt(e.clientX, e.clientY);
  if (!c) {
    if (e.pointerType !== 'mouse') {
      armed = null;
      game.hover(null);
    }
    return;
  }
  if (e.pointerType === 'mouse' || armed === c) {
    armed = null;
    play('shove', 0.4);
    game.pick(c);
  } else {
    armed = c;
    game.hover(c);
    ui.say('もう一度タップすると、このカードを引きます', 'turn');
  }
};
canvas.addEventListener('pointerup', up);
canvas.addEventListener('pointercancel', () => (down = null));
canvas.addEventListener('dblclick', () => ui.el('viewBtn').click());

// ---------- 毎フレーム ----------

const timer = new THREE.Timer();
timer.connect(document);
const tmp = new THREE.Vector3();
function frame() {
  timer.update();
  const dt = Math.min(timer.getDelta(), 0.1);
  updateTweens(dt);
  for (const c of cpus) c.update(dt);
  game?.update(dt);
  chips.update();
  stage.setZoom(game?.pickable.length ? 0.9 : 1, dt);
  // 自分の番は差し出された手札の方へ、それ以外は正面へ、ゆっくり向く(ドラッグしたらしばらく止める)
  const idle = performance.now() / 1000 - lastDrag;
  if (game?.running && (game.focus ? idle > 2.5 : idle > 4)) {
    let yaw = 0, pitch = HOME_PITCH;
    if (game.focus) {
      tmp.copy(game.focus).sub(stage.eye);
      yaw = Math.atan2(-tmp.x, -tmp.z);
      pitch = Math.atan2(tmp.y, Math.hypot(tmp.x, tmp.z)) + 0.05;
    }
    const k = Math.min(1, dt * (game.focus ? 2.5 : 1.5));
    if (Math.abs(yaw - stage.yaw) + Math.abs(pitch - stage.pitch) > 0.002) {
      stage.yaw += (yaw - stage.yaw) * k;
      stage.pitch += (pitch - stage.pitch) * k;
      stage.applyLook();
    }
  }
  if (game) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    const info = game.info();
    ui.tags(
      cpus.map((c, i) => {
        c.eye(tmp);
        tmp.y += 0.28;
        tmp.project(stage.camera);
        const inFront = tmp.z < 1;
        const s = info[i + 1];
        return { ...s, x: ((tmp.x + 1) / 2) * w, y: ((1 - tmp.y) / 2) * h, visible: inFront && (game!.running || !ui.el('result').hidden) };
      }),
    );
    ui.mine(game.mine());
  }
  stage.render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
if (touch) document.body.classList.add('touch');
