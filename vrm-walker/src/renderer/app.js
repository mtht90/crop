// 画面全体: 透明キャンバス・マウス・キャラの一覧をまとめる。キャラ 1 体分の動きは character.js。
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin } from '@pixiv/three-vrm';
import { Character, clamp, ease, rand } from './character.js';
import { chime } from './chime.js';
import { nextLine } from './talk.js';

const api = window.api;
const PX_PER_M = 130; // 1 メートルあたりのピクセル数
const GROUND_PX = 3; // 足元をタスクバーから少し浮かせて影を見せる

// ---------- 描画の土台 ----------
const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, premultipliedAlpha: true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);
const gl = renderer.getContext();
// GPU のリセット(スリープ復帰・ドライバ更新など)で描けなくなったら、読み込み直してもらう
renderer.domElement.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
  api.glLost?.();
});

const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(0, 1, 1, 0, -100, 100);
camera.position.set(0, 0, 50);
scene.add(new THREE.AmbientLight(0xffffff, 1.0));
const sun = new THREE.DirectionalLight(0xffffff, 2.4);
sun.position.set(-0.6, 1.2, 1.4);
scene.add(sun);

// キャラ全員が使う情報
const stage = {
  api,
  scene,
  settings: { walk: true, talk: 'normal', area: 'all' },
  W: window.innerWidth,
  H: window.innerHeight,
  ppm: PX_PER_M,
  cursor: { x: -9999, y: -9999, wx: -99, wy: -99, vx: 0, vy: 0, t: 0 },
  userIdle: 0,
  chars: [],
  worldW: () => stage.W / PX_PER_M,
  worldH: () => stage.H / PX_PER_M,
  ground: () => GROUND_PX / PX_PER_M,
  toScreen: (x, y) => ({ x: x * PX_PER_M, y: stage.H - y * PX_PER_M }),
  toWorld: (px, py) => ({ x: px / PX_PER_M, y: (stage.H - py) / PX_PER_M }),
  // 「おかえり」は 1 体だけが言う
  lastGreeting: -99,
  claimGreeting() {
    if (elapsed - stage.lastGreeting < 10) return false;
    stage.lastGreeting = elapsed;
    return true;
  },
};

function resize() {
  stage.W = window.innerWidth;
  stage.H = window.innerHeight;
  renderer.setSize(stage.W, stage.H);
  camera.left = 0;
  camera.right = stage.worldW();
  camera.top = stage.worldH();
  camera.bottom = 0;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ---------- キャラ(いつも 1 体) ----------
const loader = new GLTFLoader();
loader.register((parser) => new VRMLoaderPlugin(parser));
let loadSeq = 0;

function nextLayer() {
  return stage.chars.reduce((m, c) => Math.max(m, c.layer), 0) + 1;
}

function setModel({ size, buffer, entrance }) {
  const seq = ++loadSeq;
  loader.parse(
    buffer,
    '',
    (gltf) => {
      const vrm = gltf.userData.vrm;
      if (!vrm || seq !== loadSeq) return;
      const old = stage.chars.find((c) => !c.removed);
      const x = old ? old.body.x : stage.worldW() * 0.78;
      for (const c of stage.chars) c.remove();
      const c = new Character(stage, { id: 'main', name: '', size, vrm });
      c.layer = nextLayer();
      stage.chars.push(c);
      if (entrance) c.dropIn(x);
      else {
        c.body.x = x;
        c.scale = c.scaleGoal;
      }
    },
    (err) => console.error('VRM を読めませんでした', err),
  );
}

// ---------- マウス ----------
let over = null; // カーソルの下にいるキャラ
let dragging = null;
let downAt = null;

function setOver(c) {
  if (c === over) return;
  const was = !!over;
  over = c;
  if (was !== !!c) api.hit(!!c);
  document.body.style.cursor = c ? (c.link ? 'pointer' : 'grab') : 'default';
  for (const ch of stage.chars) ch.bubble.classList.toggle('hover', !!c?.link && c.char === ch);
}

// カーソルの真下に描かれているキャラ(描いた直後にピクセルを読む)
const px = new Uint8Array(4 * 25);
function pickUnderCursor() {
  const cur = stage.cursor;
  if (cur.x < 0 || cur.y < 0 || cur.x >= stage.W || cur.y >= stage.H) return null;
  // リンクつきのふきだし(ニュース)はクリックで開ける
  for (const c of stage.chars) {
    if (!c.bubbleLink || !c.bubble.classList.contains('show')) continue;
    const r = c.bubble.getBoundingClientRect();
    if (cur.x >= r.left && cur.x <= r.right && cur.y >= r.top && cur.y <= r.bottom) return c.bubbleHit;
  }
  const cands = stage.chars.filter((c) => {
    if (c.removed || c.dead) return false;
    const r = c.roughRect();
    return cur.x >= r.l && cur.x <= r.r && cur.y >= r.t && cur.y <= r.b;
  });
  if (!cands.length) return null;
  const dpr = renderer.getPixelRatio();
  gl.readPixels(Math.round(cur.x * dpr) - 2, Math.round((stage.H - cur.y) * dpr) - 2, 5, 5, gl.RGBA, gl.UNSIGNED_BYTE, px);
  let hit = false;
  for (let i = 3; i < px.length; i += 4) if (px[i] > 40) hit = true;
  if (!hit) return null;
  // 重なっていたら手前のキャラ。同じくらいなら体の中心に近いほう
  cands.sort((a, b) => b.layer - a.layer);
  if (cands.length > 1) {
    const near = (c) => Math.abs(stage.toScreen(c.body.x, 0).x - cur.x) / (c.height * PX_PER_M);
    const inside = cands.filter((c) => near(c) < 0.25);
    if (inside.length) return inside[0];
  }
  return cands[0];
}

api.on('cursor', (p) => {
  const cur = stage.cursor;
  const now = performance.now() / 1000;
  const dt = Math.max(now - cur.t, 1 / 120);
  const w = stage.toWorld(p.x, p.y);
  cur.vx = ease(cur.vx, (w.x - cur.wx) / dt, 10, dt);
  cur.vy = ease(cur.vy, (w.y - cur.wy) / dt, 10, dt);
  cur.x = p.x;
  cur.y = p.y;
  cur.wx = w.x;
  cur.wy = w.y;
  cur.t = now;
});

window.addEventListener('mousedown', (e) => {
  if (e.button !== 0 || !over) return;
  downAt = { x: e.clientX, y: e.clientY, c: over };
});
window.addEventListener('mousemove', (e) => {
  if (!downAt) return;
  const w = stage.toWorld(e.clientX, e.clientY);
  if (!dragging && !downAt.c.link && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 5) {
    dragging = downAt.c;
    dragging.layer = nextLayer() + 40; // つまんだキャラはいちばん手前に
    dragging.startDrag(stage.toWorld(downAt.x, downAt.y));
    document.body.style.cursor = 'grabbing';
  }
  if (dragging) dragging.moveDrag(w);
});
window.addEventListener('mouseup', (e) => {
  if (e.button !== 0) return;
  if (dragging) {
    dragging.endDrag();
    dragging = null;
    setOver(null);
  } else if (downAt?.c.link) {
    api.open(downAt.c.link);
    downAt.c.char.hush();
  } else if (downAt) {
    downAt.c.onClick();
    lastChat = elapsed;
  }
  downAt = null;
});
// ダブルクリックでパネル(タイマー)を開く
window.addEventListener('dblclick', () => {
  if (over && !over.link) api.panel('timer');
});
window.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (over && !over.link) api.menu();
});

// ---------- ひとりごと(だれか 1 体が、数分に 1 回くらい) ----------
let lastChat = 0;
let chatGap = 300;
function maybeChatter() {
  if (stage.settings.talk !== 'normal' || elapsed - lastChat < chatGap) return;
  lastChat = elapsed;
  chatGap = rand(240, 540) / Math.sqrt(Math.max(1, stage.chars.length) * 0.7);
  const cands = stage.chars.filter((c) => c.vrm && !c.busy && c.state !== 'sleep');
  if (!cands.length) return;
  const line = nextLine(stage.settings.worldTalk === false ? null : stage.world, {
    battery: battery && { level: battery.level, charging: battery.charging },
    stats: stage.stats,
    workMin: stage.workMin || 0,
  });
  cands[Math.floor(Math.random() * cands.length)].say(line.text, line.link ? 7 : 4, false, line.link);
}

// ---------- ループ ----------
// ふだんは約 60fps。リフレッシュレートが高い画面では、間引き方を一定にしてカクつかせない。
// 寝ているときだけ 30fps に落とす
let elapsed = 0;
let last = performance.now();
let acc = 0;
let tick = 0;
let vsync = 1 / 60;
function frame(now = performance.now()) {
  requestAnimationFrame(frame);
  const raw = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (raw > 0.002 && raw < 0.05) vsync += (raw - vsync) * 0.05;
  acc += raw;
  const calm = !dragging && stage.chars.length && stage.chars.every((c) => c.state === 'sleep' && !c.fast);
  const every = Math.max(1, Math.round((calm ? 1 / 30 : 1 / 60) / vsync));
  if (++tick % every !== 0) return;
  const dt = Math.min(acc, 0.05);
  acc = 0;
  elapsed += dt;
  for (const c of stage.chars) {
    c.update(dt, elapsed);
    // 万一おかしな位置・大きさになったら、画面に戻す
    const b = c.body;
    if (!c.removed && (!Number.isFinite(b.x) || !Number.isFinite(b.y) || b.x < -2 || b.x > stage.worldW() + 2 || b.y > stage.worldH() + 3 || b.y < -1)) {
      b.x = clamp(Number.isFinite(b.x) ? b.x : stage.worldW() / 2, 0.5, stage.worldW() - 0.5);
      b.y = 0;
      b.vx = b.vy = b.tilt = b.tiltV = 0;
      c.setState('idle', 3);
    }
  }
  frames++;
  if (stage.chars.some((c) => c.dead)) {
    stage.chars = stage.chars.filter((c) => !c.dead);
  }
  maybeChatter();
  updateBadge();
  renderer.render(scene, camera);
  if (!dragging) setOver(pickUnderCursor());
}

api.on('settings', (s) => {
  Object.assign(stage.settings, s);
  for (const c of stage.chars) if (!c.removed && s.size) c.setSize(s.size);
  if (!s.walk) for (const c of stage.chars) if (c.state === 'walk') c.setState('idle', 3);
});
api.on('model', (d) => setModel(d));

// ---------- タイマー ----------
// 頭の上に、のこり時間の小さなバッジを出す
const badge = document.createElement('div');
badge.className = 'badge';
badge.innerHTML = '<svg viewBox="0 0 20 20"><circle class="bg" cx="10" cy="10" r="7.5"/><circle class="fg" cx="10" cy="10" r="7.5"/></svg><span></span>';
document.body.append(badge);
const badgeText = badge.querySelector('span');
const badgeRing = badge.querySelector('.fg');
const RING = 2 * Math.PI * 7.5;
badgeRing.style.strokeDasharray = `${RING}`;
let timer = null;
let skew = 0;
stage.badgeH = 0;
function fmtLeft(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
function updateBadge() {
  const c = stage.chars.find((ch) => !ch.removed);
  if (!timer || !c) {
    badge.classList.remove('show');
    stage.badgeH = 0;
    return;
  }
  const left = timer.paused ? timer.remain : timer.endAt - (Date.now() + skew);
  badgeText.textContent = fmtLeft(left);
  badgeRing.style.strokeDashoffset = `${RING * (1 - clamp(left / timer.total, 0, 1))}`;
  badge.classList.add('show');
  badge.classList.toggle('paused', !!timer.paused);
  badge.classList.toggle('break', timer.kind === 'pomo' && timer.phase === 'break');
  const sp = stage.toScreen(c.body.x, c.body.y + c.headTop());
  const half = badge.offsetWidth / 2;
  badge.style.left = `${clamp(sp.x, half + 6, stage.W - half - 6)}px`;
  badge.style.top = `${Math.max(badge.offsetHeight + 6, sp.y)}px`;
  stage.badgeH = badge.offsetHeight + 9;
}
api.on('timer', ({ t, why }) => {
  timer = t;
  if (t) skew = t.now - Date.now();
  const c = stage.chars.find((ch) => !ch.removed);
  if (why === 'start' && c) {
    c.onTimerStart(t);
    if (stage.settings.sound) chime('start', 0.12);
  }
});
api.on('event', (ev) => {
  if (ev.sound) chime(ev.kind === 'pomo-work-done' || ev.kind === 'timer-done' ? 'done' : 'rest');
  const c = stage.chars.find((ch) => !ch.removed);
  if (c) c.react(ev);
});
api.on('idle', ({ idle, workMin, stats }) => {
  stage.userIdle = idle;
  stage.workMin = workMin;
  stage.stats = stats;
});
api.on('world', (w) => {
  stage.world = w;
});
// バッテリー(ノートパソコンのとき)
let battery = null;
navigator.getBattery?.().then((b) => (battery = b)).catch(() => {});

// メイン側に 2 秒ごとに「描けている」を知らせる(止まっていたら読み込み直してもらう)
let frames = 0;
let lastFrames = -1;
setInterval(() => {
  if (frames !== lastFrames) api.alive?.();
  lastFrames = frames;
}, 2000);
api.on('resume', () => {
  resize();
  if (gl.isContextLost()) api.glLost?.();
});

frame();
api.ready();

// 確認用
window.__walker = { stage, clamp };
