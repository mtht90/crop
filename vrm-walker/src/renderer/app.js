// 画面全体: 透明キャンバス・マウス・キャラの一覧をまとめる。キャラ 1 体分の動きは character.js。
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin } from '@pixiv/three-vrm';
import { Character, clamp, ease, rand } from './character.js';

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

// ---------- キャラの出し入れ ----------
const loader = new GLTFLoader();
loader.register((parser) => new VRMLoaderPlugin(parser));
let placeholder = null; // だれもいないときの仮キャラ

function nextLayer() {
  // 新しく来たキャラほど手前。小さいキャラは前に出す
  return stage.chars.reduce((m, c) => Math.max(m, c.layer), 0) + 1;
}

function addCharacter({ id, name, size, buffer, entrance }) {
  loader.parse(
    buffer,
    '',
    (gltf) => {
      const vrm = gltf.userData.vrm;
      if (!vrm) return;
      removePlaceholder();
      const c = new Character(stage, { id, name, size, vrm });
      c.layer = nextLayer() + (size === 'mini' ? 20 : 0);
      stage.chars.push(c);
      if (entrance) c.dropIn(spawnX());
      else {
        c.body.x = spawnX();
        c.scale = c.scaleGoal;
        c.setState('idle', rand(1, 4));
      }
    },
    (err) => console.error('VRM を読めませんでした', name, err),
  );
}

// 空いている場所を探す
function spawnX() {
  const w = stage.worldW();
  let best = w * 0.7;
  let bestGap = -1;
  for (let i = 0; i < 12; i++) {
    const x = rand(1, w - 1);
    const gap = stage.chars.reduce((m, c) => Math.min(m, Math.abs(c.body.x - x)), 99);
    if (gap > bestGap) {
      bestGap = gap;
      best = x;
    }
  }
  return best;
}

function removeCharacter(id) {
  const c = stage.chars.find((x) => x.id === id);
  if (c) c.remove();
}

function showPlaceholder() {
  if (placeholder || stage.chars.some((c) => c.vrm)) return;
  placeholder = new Character(stage, { id: '_placeholder', name: '', fallback: true });
  placeholder.body.x = stage.worldW() - 1.2;
  placeholder.scale = 1;
  stage.chars.push(placeholder);
  placeholder.say('右クリック →「ギャラリーを開く」で\nキャラを出してね', 12, true);
}
function removePlaceholder() {
  if (!placeholder) return;
  placeholder.dispose();
  stage.chars = stage.chars.filter((c) => c !== placeholder);
  placeholder = null;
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
  document.body.style.cursor = c ? 'grab' : 'default';
}

// カーソルの真下に描かれているキャラ(描いた直後にピクセルを読む)
const px = new Uint8Array(4 * 25);
function pickUnderCursor() {
  const cur = stage.cursor;
  if (cur.x < 0 || cur.y < 0 || cur.x >= stage.W || cur.y >= stage.H) return null;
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
  if (!dragging && downAt.c.vrm && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 5) {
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
  } else if (downAt) {
    downAt.c.onClick();
    lastChat = elapsed;
  }
  downAt = null;
});
window.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (over) api.menu(over.vrm ? over.id : null);
});

// ---------- ひとりごと(だれか 1 体が、数分に 1 回くらい) ----------
let lastChat = 0;
let chatGap = 300;
function maybeChatter() {
  if (stage.settings.talk !== 'normal' || elapsed - lastChat < chatGap) return;
  lastChat = elapsed;
  chatGap = rand(240, 540) / Math.sqrt(Math.max(1, stage.chars.length) * 0.7);
  const cands = stage.chars.filter((c) => c.vrm && !c.busy && c.state !== 'sleep');
  if (cands.length) cands[Math.floor(Math.random() * cands.length)].chatter();
}

// ---------- ループ ----------
// 動きが少ないときは 30fps に落として、パソコンの負担を減らす
let elapsed = 0;
let last = performance.now();
let acc = 0;
function frame(now = performance.now()) {
  requestAnimationFrame(frame);
  const raw = Math.min((now - last) / 1000, 0.1);
  last = now;
  acc += raw;
  const fast = dragging || stage.chars.some((c) => c.fast);
  if (acc < (fast ? 1 / 60 : 1 / 30) * 0.9) return;
  const dt = Math.min(acc, 0.05);
  acc = 0;
  elapsed += dt;
  for (const c of stage.chars) c.update(dt, elapsed);
  if (stage.chars.some((c) => c.dead)) {
    stage.chars = stage.chars.filter((c) => !c.dead);
    if (!stage.chars.length) showPlaceholder();
  }
  maybeChatter();
  renderer.render(scene, camera);
  if (!dragging) setOver(pickUnderCursor());
}

api.on('settings', (s) => {
  Object.assign(stage.settings, s);
  if (!s.walk) for (const c of stage.chars) if (c.state === 'walk') c.setState('idle', 3);
});
api.on('add', (d) => addCharacter(d));
api.on('remove', (id) => removeCharacter(id));
api.on('size', ({ id, size }) => stage.chars.find((c) => c.id === id)?.setSize(size));
api.on('empty', () => showPlaceholder());
api.on('idle', (sec) => {
  stage.userIdle = sec;
});

frame();
api.ready();

// 確認用
window.__walker = { stage, clamp };
