import '@fontsource/m-plus-rounded-1c/700.css';
import '@fontsource/m-plus-rounded-1c/800.css';
import './style.css';
import * as THREE from 'three';
import { createWorld } from './world';
import { Input, type Mode } from './input';
import { Audio } from './audio';
import { Game, SKILLS } from './game';
import { loadVrmRig, mannequinRig, type Rig } from './rig';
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
const input = new Input($('touch'), $('stick'), $('knob'), $('btnA'), $('btnB'));
let mode: Mode = (store.get('mode') as Mode) ?? 'auto';
let diff = (store.get('diff') as 'easy' | 'normal' | 'hard') ?? 'normal';

function setMode(m: Mode) {
  mode = m;
  input.mode = m;
  store.set('mode', m);
  document.body.classList.toggle('manual', m === 'manual');
  for (const seg of ['modeSeg', 'modeSeg2']) for (const b of $(seg).querySelectorAll('button')) b.classList.toggle('on', b.dataset.v === m);
}
function setDiff(d: typeof diff) {
  diff = d;
  store.set('diff', d);
  for (const b of $('diffSeg').querySelectorAll('button')) b.classList.toggle('on', b.dataset.v === d);
}
for (const seg of ['modeSeg', 'modeSeg2']) $(seg).addEventListener('click', (e) => {
  const v = (e.target as HTMLElement).closest('button')?.dataset.v;
  if (v) setMode(v as Mode);
});
$('diffSeg').addEventListener('click', (e) => {
  const v = (e.target as HTMLElement).closest('button')?.dataset.v;
  if (v) setDiff(v as typeof diff);
});
setMode(mode);
setDiff(diff);

// ---------- キャラクター選択 ----------
let sources: CharSource[] = [];
const selects = Array.from(document.querySelectorAll<HTMLSelectElement>('select[data-slot]'));
async function refreshSources() {
  sources = await listSources();
  const all = [...sources, DUMMY];
  selects.forEach((sel, i) => {
    const saved = store.get('slot' + i);
    sel.innerHTML = '';
    for (const s of all) {
      const o = document.createElement('option');
      o.value = s.id;
      o.textContent = s.name;
      sel.appendChild(o);
    }
    const fallback = sources.length ? sources[i % sources.length].id : DUMMY.id;
    sel.value = saved && all.some((s) => s.id === saved) ? saved : fallback;
  });
  $('vrmNote').textContent = sources.length
    ? ''
    : 'VRMがまだありません。volley/public/vrm/ に .vrm を置くか、「VRMを追加」から読み込んでください(それまでは仮キャラで遊べます)。';
  $('vrmDel').style.display = sources.some((s) => s.id.startsWith('local:')) ? '' : 'none';
}
selects.forEach((sel, i) => sel.addEventListener('change', () => store.set('slot' + i, sel.value)));
$<HTMLInputElement>('vrmFile').addEventListener('change', async (e) => {
  const files = Array.from((e.target as HTMLInputElement).files ?? []);
  for (const f of files) await addLocal(f);
  await refreshSources();
  if (files[0]) {
    const id = `local:${files[0].name}`;
    selects[0].value = id;
    store.set('slot0', id);
  }
});
$('vrmDel').addEventListener('click', async () => {
  for (const s of sources) if (s.id.startsWith('local:')) await removeLocal(s.id);
  await refreshSources();
});
void refreshSources();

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
  for (const s of ['title', 'loading', 'pause', 'result']) $(s).hidden = s !== id;
  $('hud').hidden = id !== 'hud' && id !== 'pause';
  input.enabled = id === 'hud';
}

async function startMatch() {
  show('loading');
  $('loadingText').textContent = '読み込み中…';
  await audio.unlock();
  try {
    world = await worldP;
    const ids = selects.map((s) => s.value);
    const rigs: Rig[] = [];
    for (let i = 0; i < 4; i++) {
      $('loadingText').textContent = `キャラクターを読み込み中… (${i + 1}/4)`;
      rigs.push(await buildRig(ids[i], i));
    }
    game?.dispose();
    game = new Game(world, rigs, SKILLS[diff], input, audio, {
      popup,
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
const camLook = new THREE.Vector3(-1, 1.2, 0);
const camPos = new THREE.Vector3(-17, 6.5, 0);
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // 横幅にコート(約12m)が収まるように画角を決める(縦持ちでも見えるように)
  const hfov = 2 * Math.atan(6.2 / 16);
  const vfov = 2 * Math.atan(Math.tan(hfov / 2) / camera.aspect);
  camera.fov = camera.aspect < 0.8 ? 66 : THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(vfov), 40, 78);
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

function updateCamera(dt: number) {
  const portrait = camera.aspect < 0.8;
  const bz = game ? game.ball.pos.z : 0;
  const bx = game ? game.ball.pos.x : 0;
  const k = 1 - Math.exp(-2.5 * dt);
  const tz = THREE.MathUtils.clamp(bz * (portrait ? 0.5 : 0.35), -2.2, 2.2);
  const tx = portrait ? -15 : -16;
  camPos.x += (tx + THREE.MathUtils.clamp(bx * 0.08, -0.6, 0.6) - camPos.x) * k;
  camPos.y += ((portrait ? 10 : 5.6) - camPos.y) * k;
  camPos.z += (tz - camPos.z) * k;
  camLook.set(portrait ? -1 : -1.5, portrait ? 0.3 : 1.2, tz * 0.6);
  camera.position.copy(camPos);
  camera.lookAt(camLook);
}

// ---------- 輪とプロンプト ----------
const ringEl = $('ring');
const promptEl = $('prompt');
const v3 = new THREE.Vector3();
function updatePrompt() {
  const p = game?.prompt;
  if (!p) {
    promptEl.textContent = '';
    ringEl.style.display = 'none';
    return;
  }
  promptEl.textContent = p.text;
  promptEl.classList.toggle('good', p.good);
  if (p.at && p.t !== null && p.t > -0.2 && p.t < 1.4) {
    v3.copy(p.at).project(camera);
    const x = (v3.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-v3.y * 0.5 + 0.5) * window.innerHeight;
    const size = 30 + Math.max(0, p.t) * 120;
    ringEl.style.display = 'block';
    ringEl.style.left = `${x}px`;
    ringEl.style.top = `${y}px`;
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
  if (!(import.meta.env.DEV && (window as unknown as { __camLock?: boolean }).__camLock)) updateCamera(dt);
  updatePrompt();
  renderer.render(world.scene, camera);
}
requestAnimationFrame(loop);

