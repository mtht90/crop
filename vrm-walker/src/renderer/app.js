// 描画とキャラの動き。画面全体を覆う透明キャンバスに正射影で VRM を描く。
// 座標は「メートル」。画面左下が (0, 0)、地面(タスクバーの上)が y = 0。
// 動きはすべてボーンを直接回して作る(アニメーションファイルは使わない)。
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

const api = window.api;
const PX_PER_M = 130; // 大きさ「ふつう」のときの 1 メートルあたりのピクセル数
const GROUND_PX = 3; // 足元をタスクバーから少し浮かせて影を見せる

// ---------- 小道具 ----------
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (cur, goal, k, dt) => cur + (goal - cur) * (1 - Math.exp(-k * dt));
const smooth = (t) => t * t * (3 - 2 * t);
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
// ゆらぎ(いくつかの sin を重ねて、くり返しが目立たないようにする)
const wobble = (t, seed = 0) =>
  (Math.sin(t * 0.73 + seed) + Math.sin(t * 1.37 + seed * 2.1) * 0.6 + Math.sin(t * 2.11 + seed * 3.7) * 0.3) / 1.9;

// ---------- 描画の土台 ----------
const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, premultipliedAlpha: true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);
const gl = renderer.getContext();

const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(0, 1, 1, 0, -50, 50);
camera.position.set(0, 0, 10);
scene.add(new THREE.AmbientLight(0xffffff, 1.0));
const sun = new THREE.DirectionalLight(0xffffff, 2.4);
sun.position.set(-0.6, 1.2, 1.4);
scene.add(sun);

const settings = { scale: 1, walk: true, talk: 'normal', area: 'all' };
let W = window.innerWidth;
let H = window.innerHeight;
const ppm = () => PX_PER_M * settings.scale;
const worldW = () => W / ppm();
const ground = () => GROUND_PX / ppm();

function resize() {
  W = window.innerWidth;
  H = window.innerHeight;
  renderer.setSize(W, H);
  camera.left = 0;
  camera.right = worldW();
  camera.top = H / ppm();
  camera.bottom = 0;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

const toScreen = (x, y) => ({ x: x * ppm(), y: H - y * ppm() });
const toWorld = (px, py) => ({ x: px / ppm(), y: (H - py) / ppm() });

// ---------- 足元の影 ----------
const shadow = (() => {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 32;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 16, 0, 64, 16, 64);
  grd.addColorStop(0, 'rgba(0,0,0,0.35)');
  grd.addColorStop(0.6, 'rgba(0,0,0,0.12)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 32);
  const tex = new THREE.CanvasTexture(c);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
  );
  m.renderOrder = -1;
  m.position.z = -5;
  scene.add(m);
  return m;
})();

// ---------- キャラ ----------
const actor = new THREE.Group(); // 足元が原点
scene.add(actor);
const lookTarget = new THREE.Object3D();
scene.add(lookTarget);

const BONE_NAMES = [
  'hips', 'spine', 'chest', 'upperChest', 'neck', 'head',
  'leftShoulder', 'rightShoulder',
  'leftUpperArm', 'rightUpperArm', 'leftLowerArm', 'rightLowerArm', 'leftHand', 'rightHand',
  'leftUpperLeg', 'rightUpperLeg', 'leftLowerLeg', 'rightLowerLeg', 'leftFoot', 'rightFoot',
];
const bones = {};
let vrm = null;
let fallback = null; // VRM がまだ無いときの仮キャラ
let height = 1.5; // 身長(m)
let hipsY = 0.8; // 腰の高さ(m)
let legLen = 0.75; // 脚の長さ(m)

const body = {
  x: 2, // 足元の位置
  y: 0, // 地面からの高さ
  vx: 0,
  vy: 0,
  speed: 0, // 歩く速さ(符号なし)
  dir: 1, // 進む向き(+1 右 / -1 左)
  facing: 0, // 体の向き(0 正面、+ 右向き)
  tilt: 0, // つままれたときの傾き(z 回転)
  tiltV: 0,
};

function makeFallback() {
  const g = new THREE.Group();
  const mesh = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.28, 0.35, 8, 16),
    new THREE.MeshToonMaterial({ color: 0x9ad0ff }),
  );
  mesh.position.y = 0.48;
  g.add(mesh);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x223344 });
  for (const sx of [-0.1, 0.1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 8), eyeMat);
    eye.position.set(sx, 0.62, 0.26);
    g.add(eye);
  }
  return g;
}

function clearActor() {
  if (vrm) {
    actor.remove(vrm.scene);
    VRMUtils.deepDispose(vrm.scene);
    vrm = null;
  }
  if (fallback) {
    actor.remove(fallback);
    fallback = null;
  }
  for (const k of BONE_NAMES) bones[k] = null;
}

function setFallback() {
  clearActor();
  fallback = makeFallback();
  actor.add(fallback);
  height = 0.95;
  body.x = worldW() - 1.2;
  say('ダブルクリックで VRM を読み込んでね', 10, true);
}

const loader = new GLTFLoader();
loader.register((parser) => new VRMLoaderPlugin(parser));

function loadModel(buffer) {
  loader.parse(
    buffer,
    '',
    (gltf) => {
      const v = gltf.userData.vrm;
      if (!v) {
        say('これは VRM じゃないみたい…', 5, true);
        return;
      }
      clearActor();
      VRMUtils.removeUnnecessaryVertices(gltf.scene);
      VRMUtils.combineSkeletons(gltf.scene);
      VRMUtils.rotateVRM0(v);
      v.scene.traverse((o) => (o.frustumCulled = false));
      vrm = v;
      actor.position.set(0, 0, 0);
      actor.rotation.set(0, 0, 0);
      actor.add(vrm.scene);
      for (const name of BONE_NAMES) bones[name] = vrm.humanoid.getNormalizedBoneNode(name);

      // 身長・腰の高さ・脚の長さを T ポーズのまま測る
      vrm.scene.updateMatrixWorld(true);
      const p = (n) => {
        const node = vrm.humanoid.getRawBoneNode(n);
        return node ? node.getWorldPosition(new THREE.Vector3()) : null;
      };
      const head = p('head');
      const hips = p('hips');
      const knee = p('leftLowerLeg');
      const foot = p('leftFoot');
      const box = new THREE.Box3().setFromObject(vrm.scene);
      height = Math.max(box.max.y, head.y + 0.15);
      hipsY = hips.y;
      legLen = knee && foot ? hips.y - foot.y : hips.y * 0.9;

      if (vrm.lookAt) vrm.lookAt.target = lookTarget;
      for (const k of Object.keys(current)) delete current[k];
      body.y = 0;
      body.vx = body.vy = 0;
      body.speed = 0;
      setState('idle', 3);
      vrm.springBoneManager?.reset();
      say(greeting(), 4, true);
    },
    (err) => {
      console.error(err);
      say('読み込みに失敗しちゃった…', 5, true);
    },
  );
}

// ---------- ふきだし ----------
const bubble = document.getElementById('bubble');
let bubbleTime = 0;
let lastChat = 0;
let chatGap = 300;
// important: 設定に関係なく出す(読み込みのお知らせなど)
function say(text, sec = 3, important = false) {
  if (!important && settings.talk === 'off') return;
  bubble.textContent = text;
  bubble.classList.add('show');
  bubbleTime = sec;
}
function hush() {
  bubbleTime = 0;
  bubble.classList.remove('show');
}
function greeting() {
  const h = new Date().getHours();
  if (h < 5) return 'こんな時間まで起きてるの？';
  if (h < 11) return 'おはよう';
  if (h < 17) return 'こんにちは';
  if (h < 22) return 'こんばんは';
  return 'そろそろ寝る時間だよ';
}
const chatter = ['ふんふーん♪', 'いい天気かな', 'お散歩中〜', '水分とってる？', 'ちょっと休憩しない？', '肩こってない？'];
const clickLines = ['やっほー', 'えへへ', 'なあに？', 'どうしたの？', 'がんばってるね', 'つんつんしないで〜'];
const lateLines = ['もう遅いよ、寝よ？', 'ふぁ…ねむい'];
// ひとりごと(邪魔にならないよう、ふつうでも数分に 1 回くらい)
function maybeChatter(now) {
  if (settings.talk !== 'normal') return;
  if (now - lastChat < chatGap) return;
  lastChat = now;
  chatGap = rand(240, 540);
  const h = new Date().getHours();
  say(h >= 0 && h < 4 ? pick(lateLines) : pick(chatter), 3);
}

// ---------- 状態 ----------
// idle 立つ / walk 歩く / look きょろきょろ / stretch のび / sit 腰かける / sleep 寝る
// peek 画面の端からのぞく / wave 手をふる / drag つままれる / fall 落ちる / land 着地
let state = 'idle';
let stateTime = 0;
let stateDur = 3;
let walkGoal = 0;
let walkSpeed = 0.75;
let afterWalk = null; // 歩き終わったら何をするか
let idleVariant = 0; // 立ち方のちがい(重心の左右・手の位置)
let lookGoal = { yaw: 0, pitch: 0 };
let nextGlance = 2;
let sleepReason = null; // 'user-away' のときは戻ってきたら起きる
let userIdle = 0; // パソコンが操作されていない秒数(main から)
let lastNotice = -999;

function setState(s, dur) {
  state = s;
  stateTime = 0;
  stateDur = dur ?? 3;
  if (faceHold <= 0) setFace(null);
  if (s === 'idle') idleVariant = Math.floor(Math.random() * 3);
  if (s !== 'sleep') sleepReason = null;
}

// 行動範囲(メートル)
function areaRange() {
  const w = worldW();
  const m = 0.5;
  if (settings.area === 'right') return [Math.max(m, w * 0.6), w - m];
  if (settings.area === 'left') return [m, Math.min(w - m, w * 0.4)];
  return [m, w - m];
}

function walkTo(x, speed, then = null) {
  const [a, b] = areaRange();
  walkGoal = clamp(x, a - 0.8, b + 0.8);
  walkSpeed = speed;
  afterWalk = then;
  body.dir = Math.sign(walkGoal - body.x) || body.dir;
  setState('walk', 9999);
}

// 次に何をするか(ほとんどの時間は近くでのんびり)
function decide() {
  const [a, b] = areaRange();
  const r = Math.random();
  if (!settings.walk) {
    if (r < 0.15) return setState('stretch', 3.2);
    if (r < 0.35) return setState('look', rand(3, 5));
    if (r < 0.55) return setState('sit', rand(15, 40));
    return setState('idle', rand(5, 12));
  }
  // 範囲の外にいたら戻る
  if (body.x < a || body.x > b) return walkTo(rand(a, b), 0.75);
  if (r < 0.38) {
    // 近くをぶらぶら
    const d = rand(0.7, 2.6) * (Math.random() < 0.5 ? -1 : 1);
    let x = body.x + d;
    if (x < a || x > b) x = body.x - d;
    return walkTo(x, rand(0.5, 0.8));
  }
  if (r < 0.46) return walkTo(rand(a, b), rand(0.8, 1.05)); // 遠出
  if (r < 0.5) {
    // 端までいってのぞく(画面全体のときだけ)
    if (settings.area === 'all') {
      const left = body.x < worldW() / 2;
      return walkTo(left ? -0.05 : worldW() + 0.05, 0.85, 'peek');
    }
  }
  if (r < 0.6) return setState('look', rand(3, 5));
  if (r < 0.66) return setState('stretch', 3.2);
  if (r < 0.78) return setState('sit', rand(15, 45));
  return setState('idle', rand(5, 12));
}

// ---------- マウス ----------
const cursor = { x: -9999, y: -9999, wx: 0, wy: 0, vx: 0, vy: 0, t: 0 };
let over = false;
let dragging = false;
let downAt = null;
const grab = { lx: 0, ly: 0 }; // つかんだ点(キャラの足元から、まっすぐ立ったときの位置)
const dragPt = { x: 0, y: 0, vx: 0, vy: 0, ax: 0 };

function setOver(v) {
  if (v === over) return;
  over = v;
  api.hit(over);
  document.body.style.cursor = over ? 'grab' : 'default';
}

// キャラの大まかな範囲(この中にカーソルがあるときだけピクセルを調べる)
function roughRect() {
  const s = toScreen(body.x, body.y);
  const hpx = (height + 0.3) * ppm();
  const wpx = (height * 0.8) * ppm();
  return { l: s.x - wpx / 2, r: s.x + wpx / 2, t: s.y - hpx, b: s.y + 8 };
}

// カーソルの真下にキャラが描かれているか(描いた直後に 5x5 ピクセルを読む)
const px = new Uint8Array(4 * 25);
function pixelHit() {
  if (cursor.x < 0 || cursor.y < 0 || cursor.x >= W || cursor.y >= H) return false;
  const r = roughRect();
  if (cursor.x < r.l || cursor.x > r.r || cursor.y < r.t || cursor.y > r.b) return false;
  const dpr = renderer.getPixelRatio();
  const x = Math.round(cursor.x * dpr) - 2;
  const y = Math.round((H - cursor.y) * dpr) - 2;
  gl.readPixels(x, y, 5, 5, gl.RGBA, gl.UNSIGNED_BYTE, px);
  for (let i = 3; i < px.length; i += 4) if (px[i] > 40) return true;
  return false;
}

api.on('cursor', (p) => {
  const now = performance.now() / 1000;
  const dt = Math.max(now - cursor.t, 1 / 120);
  const w = toWorld(p.x, p.y);
  cursor.vx = ease(cursor.vx, (w.x - cursor.wx) / dt, 10, dt);
  cursor.vy = ease(cursor.vy, (w.y - cursor.wy) / dt, 10, dt);
  cursor.x = p.x;
  cursor.y = p.y;
  cursor.wx = w.x;
  cursor.wy = w.y;
  cursor.t = now;
});

window.addEventListener('mousedown', (e) => {
  if (e.button !== 0 || !over) return;
  downAt = { x: e.clientX, y: e.clientY };
});
window.addEventListener('mousemove', (e) => {
  if (!downAt) return;
  if (!dragging && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 5) startDrag(downAt);
  if (dragging) {
    const w = toWorld(e.clientX, e.clientY);
    dragPt.x = w.x;
    dragPt.y = w.y;
  }
});
window.addEventListener('mouseup', (e) => {
  if (e.button !== 0) return;
  if (dragging) endDrag();
  else if (downAt) onClick();
  downAt = null;
});
window.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (over) api.menu();
});
window.addEventListener('dblclick', () => {
  if (!vrm && over) api.chooseModel();
});

function startDrag(at) {
  dragging = true;
  document.body.style.cursor = 'grabbing';
  const w = toWorld(at.x, at.y);
  // まっすぐ立っている前提で、足元からのつかんだ位置を覚える
  grab.lx = w.x - body.x;
  grab.ly = clamp(w.y - body.y, hipsY * 0.9, height);
  dragPt.x = w.x;
  dragPt.y = w.y;
  dragPt.vx = dragPt.vy = dragPt.ax = 0;
  dragPt.px = w.x;
  dragPt.py = w.y;
  body.tilt = 0;
  body.tiltV = 0;
  hush();
  setState('drag', 9999);
  if (vrm) setFace('surprised', 0.8);
  if (Math.random() < 0.6) say(pick(['わわっ', 'はなして〜', 'たかいたかい']), 1.8);
}

function endDrag() {
  dragging = false;
  body.vx = clamp(dragPt.vx, -7, 7);
  body.vy = clamp(dragPt.vy, -4, 7);
  setState(body.y > 0.02 ? 'fall' : 'land', 0.5);
  setOver(false);
}

function onClick() {
  userPoke();
  if (!vrm) {
    api.chooseModel();
    return;
  }
  if (state === 'sleep') {
    setFace(null);
    say('ふぁ…おはよ', 2.5);
    setState('idle', 3);
    return;
  }
  if (state === 'sit') {
    say(pick(clickLines), 2.5);
    stateTime = 0;
    setFace('happy', 0.8, 1.5);
    return;
  }
  setState('wave', 2.2);
  say(pick(clickLines), 2.5);
}

function userPoke() {
  lastChat = elapsed; // さわった直後はひとりごとを言わない
}

// ---------- 表情 ----------
const face = { happy: 0, surprised: 0, relaxed: 0, aa: 0, blink: 0 };
const faceGoal = { happy: 0, surprised: 0, relaxed: 0, aa: 0 };
let faceHold = 0;
function setFace(name, v = 1, hold = 0) {
  for (const k of Object.keys(faceGoal)) faceGoal[k] = 0;
  if (name) faceGoal[name] = v;
  faceHold = hold;
}
let blinkTimer = 2;
let blinkPhase = -1;

function updateFace(dt) {
  const em = vrm.expressionManager;
  if (!em) return;
  if (faceHold > 0) {
    faceHold -= dt;
    if (faceHold <= 0) setFace(null);
  }
  const eyesShut = state === 'sleep';
  if (!eyesShut && faceGoal.happy < 0.5) {
    blinkTimer -= dt;
    if (blinkTimer <= 0 && blinkPhase < 0) blinkPhase = 0;
    if (blinkPhase >= 0) {
      blinkPhase += dt;
      const t = blinkPhase / 0.18;
      face.blink = t < 0.4 ? smooth(t / 0.4) : smooth(1 - (t - 0.4) / 0.6);
      if (t >= 1) {
        blinkPhase = -1;
        face.blink = 0;
        // ときどき 2 回つづけてまばたき
        blinkTimer = Math.random() < 0.2 ? 0.25 : rand(2, 5.5);
      }
    }
  } else {
    face.blink = ease(face.blink, eyesShut ? 1 : 0, 5, dt);
  }
  for (const k of Object.keys(faceGoal)) face[k] = ease(face[k], faceGoal[k], 7, dt);
  for (const k of Object.keys(face)) if (em.getExpression(k)) em.setValue(k, face[k]);
}

// ---------- ポーズ ----------
// 各ボーンの目標回転 [x, y, z] を毎フレーム作り、今の回転からなめらかに近づける。
// 向き: 太もも x- で前、ひざ x+ で曲がる、背骨 x+ で前かがみ、頭 y+ で(キャラから見て)左を向く。
// 腕: 左 z- / 右 z+ で下ろす、x+ で後ろへ振る、ひじは左 y- / 右 y+ で曲がる。
const pose = {};
const current = {};
function basePose() {
  for (const k of BONE_NAMES) {
    const p = (pose[k] ||= [0, 0, 0]);
    p[0] = p[1] = p[2] = 0;
  }
  pose.leftUpperArm[2] = -1.22;
  pose.rightUpperArm[2] = 1.22;
  pose.leftUpperArm[0] = 0.05;
  pose.rightUpperArm[0] = 0.05;
  pose.leftLowerArm[1] = -0.25;
  pose.rightLowerArm[1] = 0.25;
  pose.leftHand[2] = -0.1;
  pose.rightHand[2] = 0.1;
}
function setP(name, x, y, z) {
  const p = pose[name];
  if (x !== undefined) p[0] = x;
  if (y !== undefined) p[1] = y;
  if (z !== undefined) p[2] = z;
}
function addP(name, x = 0, y = 0, z = 0) {
  const p = pose[name];
  p[0] += x;
  p[1] += y;
  p[2] += z;
}
// rate: 目標への近づき方(大きいほど速い)
function applyPose(dt, rate) {
  for (const name of BONE_NAMES) {
    const node = bones[name];
    if (!node) continue;
    const goal = pose[name];
    const c = (current[name] ||= [goal[0], goal[1], goal[2]]);
    for (let i = 0; i < 3; i++) c[i] = ease(c[i], goal[i], rate, dt);
    node.rotation.set(c[0], c[1], c[2]);
  }
}

// 呼吸と小さなゆらぎ(どの状態でも少しだけ入れる)
function breathe(t, amount = 1) {
  const b = Math.sin(t * 1.7) * 0.018 * amount;
  addP('chest', b);
  addP('upperChest', b * 0.6);
  addP('leftShoulder', 0, 0, -b * 0.8);
  addP('rightShoulder', 0, 0, b * 0.8);
  addP('leftUpperArm', 0, 0, b * 0.5);
  addP('rightUpperArm', 0, 0, -b * 0.5);
}

// 頭と目をどこへ向けるか(yaw/pitch はキャラから見た角度)
const look = { yaw: 0, pitch: 0 };
function headLook(dt, yaw, pitch, amount = 1) {
  look.yaw = ease(look.yaw, yaw, 5, dt);
  look.pitch = ease(look.pitch, pitch, 5, dt);
  addP('neck', look.pitch * 0.4 * amount, look.yaw * 0.4 * amount);
  addP('head', look.pitch * 0.6 * amount, look.yaw * 0.6 * amount);
  // 目は頭の向きの少し先を見る
  const hx = body.x + Math.sin(body.facing + look.yaw) * 2;
  lookTarget.position.set(hx, body.y + height * 0.9 - look.pitch * 2, Math.cos(body.facing + look.yaw) * 2);
}

// カーソルの方向(キャラから見た角度)。遠いときは null
function cursorAngles(range = 3.5) {
  const hy = body.y + height * 0.9;
  const dx = cursor.wx - body.x;
  const dy = cursor.wy - hy;
  if (Math.hypot(dx, dy) > range) return null;
  const yawWorld = Math.atan2(dx, 1.6);
  return { yaw: clamp(yawWorld - body.facing, -1.0, 1.0), pitch: clamp(-Math.atan2(dy, 1.6), -0.45, 0.45) };
}

// ---------- 歩き ----------
// 歩幅を速さに合わせて、足がすべって見えないようにする。
let gait = 0; // 歩きの位相
let gaitAmp = 0; // 歩きの大きさ(0〜1)
function walkCycle(dt, t, speed, amp) {
  const hz = 0.55 + 0.42 * speed; // 1 秒あたりの周期(2 歩で 1 周期)
  gait += dt * hz * Math.PI * 2;
  const stride = speed / hz; // 1 周期で進む距離
  const swing = Math.asin(clamp(stride / (4 * legLen), 0, 0.6)) * 1.15; // 太ももの振り
  const s = Math.sin(gait);
  const c = Math.cos(gait);
  const k = amp;
  // 脚: 前に出ている脚はひざを伸ばし、うしろから前へ振るときにひざを曲げる
  const lThigh = s * swing;
  const rThigh = -s * swing;
  const lKnee = Math.max(0, c) ** 1.5 * (0.35 + swing * 1.6) + 0.06;
  const rKnee = Math.max(0, -c) ** 1.5 * (0.35 + swing * 1.6) + 0.06;
  addP('leftUpperLeg', -lThigh * k);
  addP('rightUpperLeg', -rThigh * k);
  addP('leftLowerLeg', lKnee * k);
  addP('rightLowerLeg', rKnee * k);
  // 足首: 着地はかかとから、蹴り出しはつま先で
  addP('leftFoot', (-lThigh * 0.6 + (c < 0 ? -c * 0.25 : -lKnee * 0.3)) * k);
  addP('rightFoot', (-rThigh * 0.6 + (c > 0 ? c * 0.25 : -rKnee * 0.3)) * k);
  // 腰のひねりと左右のゆれ、上半身は逆にひねる
  addP('hips', 0, s * 0.1 * k, Math.cos(gait * 2) * 0.025 * k);
  addP('spine', 0.03 * k, -s * 0.06 * k);
  addP('chest', 0.02 * k, -s * 0.05 * k);
  addP('head', -0.02 * k, s * 0.04 * k);
  // 腕: 脚と逆に振る。前に振るときはひじを少し曲げる
  const arm = (0.1 + swing * 0.55) * k;
  addP('leftUpperArm', s * arm, 0, -0.04 * k);
  addP('rightUpperArm', -s * arm, 0, 0.04 * k);
  addP('leftLowerArm', 0, -(0.2 + Math.max(0, -s) * 0.3) * k);
  addP('rightLowerArm', 0, (0.2 + Math.max(0, s) * 0.3) * k);
  // 上下: 両足が地面についた瞬間がいちばん低い
  return (-Math.abs(s) * 0.022 - 0.004) * k * clamp(speed / 0.6, 0.3, 1.4);
}

// ---------- 毎フレーム ----------
let elapsed = 0;
function update(dt, t) {
  stateTime += dt;
  basePose();
  let bob = 0;
  let sink = 0;
  let poseRate = 9;
  let facingGoal = 0;
  let facingRate = 4;
  let lookYaw = 0;
  let lookPitch = 0;
  let lookAmount = 1;
  let wantSpeed = 0;

  // ユーザーが長くいないと寝る(戻ってきたら起きる)
  if (userIdle > 300 && !['drag', 'fall', 'land'].includes(state) && vrm) {
    if (state !== 'sleep') setState('sleep', 9999);
    sleepReason = 'user-away';
  }

  // カーソルを見る(近いとき、ときどき)
  const ca = cursorAngles();

  switch (state) {
    case 'idle': {
      // 重心をどちらかの足に乗せて立つ。手の位置も変える
      const side = idleVariant === 1 ? -1 : 1;
      addP('hips', 0, 0, 0.035 * side);
      addP('spine', 0, 0, -0.03 * side);
      addP('chest', 0.01, 0, -0.015 * side);
      addP(side > 0 ? 'rightUpperLeg' : 'leftUpperLeg', -0.07, 0, 0.03 * side);
      addP(side > 0 ? 'rightLowerLeg' : 'leftLowerLeg', 0.16);
      addP(side > 0 ? 'rightFoot' : 'leftFoot', -0.08);
      if (idleVariant === 2) {
        // 手を前で軽く組む
        setP('leftUpperArm', -0.22, 0, -1.32);
        setP('rightUpperArm', -0.22, 0, 1.32);
        setP('leftLowerArm', 0, -1.15, 0);
        setP('rightLowerArm', 0, 1.15, 0);
        setP('leftHand', 0, 0, 0.25);
        setP('rightHand', 0, 0, -0.25);
      }
      addP('hips', 0, wobble(t * 0.4, 1) * 0.04);
      breathe(t);
      // ときどき視線を動かす
      nextGlance -= dt;
      if (nextGlance <= 0) {
        nextGlance = rand(1.5, 4);
        lookGoal = Math.random() < 0.5 ? { yaw: 0, pitch: 0 } : { yaw: rand(-0.6, 0.6), pitch: rand(-0.15, 0.2) };
      }
      lookYaw = lookGoal.yaw;
      lookPitch = lookGoal.pitch;
      if (ca && cursorMoving()) {
        lookYaw = ca.yaw;
        lookPitch = ca.pitch;
      }
      if (stateTime > stateDur) decide();
      break;
    }
    case 'walk': {
      const dist = walkGoal - body.x;
      const dir = Math.sign(dist) || body.dir;
      if (dir !== body.dir && body.speed < 0.05) body.dir = dir;
      facingGoal = body.dir * 1.08; // 真横より少しこちら向き(顔が見えるように)
      facingRate = 3.2;
      const turning = Math.abs(body.facing - facingGoal) > 0.35;
      // 止まる前にゆっくりになる
      const brake = clamp(Math.abs(dist) / 0.6, 0, 1);
      wantSpeed = dir !== body.dir || turning ? 0 : walkSpeed * lerp(0.35, 1, brake);
      body.speed = ease(body.speed, wantSpeed, wantSpeed > body.speed ? 2.2 : 4, dt);
      body.x += body.dir * body.speed * dt;
      // 向きを変えている間は足踏み
      const amp = clamp(body.speed / 0.35, 0, 1);
      gaitAmp = ease(gaitAmp, turning ? 0.35 : amp, 6, dt);
      bob = walkCycle(dt, t, Math.max(body.speed, turning ? 0.25 : 0), gaitAmp);
      poseRate = 22;
      breathe(t, 0.5);
      // ときどきこちらをちらっと見る
      nextGlance -= dt;
      if (nextGlance <= 0) {
        nextGlance = rand(3, 7);
        lookGoal = Math.random() < 0.35 ? { yaw: -body.dir * 0.75, pitch: 0 } : { yaw: 0, pitch: rand(-0.1, 0.1) };
      }
      lookYaw = lookGoal.yaw;
      lookPitch = lookGoal.pitch;
      // のんびり歩きのときは、ときどき鼻歌まじりの顔
      if (faceHold <= 0) faceGoal.happy = walkSpeed < 0.65 && Math.sin(t * 0.3) > 0.7 ? 0.3 : 0;
      // カーソルが近くで動いていたら、立ち止まって見る(たまに)
      if (ca && cursorMoving() && t - lastNotice > 40 && Math.random() < dt * 0.8) {
        lastNotice = t;
        setState('idle', rand(2, 3.5));
        break;
      }
      if ((body.dir > 0 && body.x >= walkGoal) || (body.dir < 0 && body.x <= walkGoal) || Math.abs(dist) < 0.02) {
        if (afterWalk === 'peek') setState('peek', rand(4, 7));
        else setState('idle', rand(3, 9));
        afterWalk = null;
      }
      break;
    }
    case 'look': {
      // きょろきょろ見回す
      const phase = stateTime / stateDur;
      lookYaw = Math.sin(phase * Math.PI * 2) * 0.8;
      lookPitch = -0.08;
      addP('spine', 0, lookYaw * 0.15);
      addP('hips', 0, lookYaw * 0.05);
      breathe(t);
      if (stateTime > stateDur) setState('idle', rand(3, 6));
      break;
    }
    case 'stretch': {
      // のび(腕を上げて、うしろにそる)
      const p = stateTime / stateDur;
      const k = smooth(clamp(p / 0.35, 0, 1)) * (1 - smooth(clamp((p - 0.7) / 0.3, 0, 1)));
      setP('leftUpperArm', lerp(0.05, -0.15, k), lerp(0, 0.2, k), lerp(-1.22, 1.3, k));
      setP('rightUpperArm', lerp(0.05, -0.15, k), lerp(0, -0.2, k), lerp(1.22, -1.3, k));
      setP('leftLowerArm', 0, lerp(-0.25, -0.5, k), 0);
      setP('rightLowerArm', 0, lerp(0.25, 0.5, k), 0);
      addP('spine', -0.1 * k);
      addP('chest', -0.12 * k);
      lookPitch = -0.35 * k;
      sink = -0.02 * k; // つま先立ち気味
      addP('leftFoot', 0.15 * k);
      addP('rightFoot', 0.15 * k);
      poseRate = 6;
      if (vrm) {
        faceGoal.relaxed = 0.7 * k;
        faceGoal.aa = p > 0.3 && p < 0.65 ? 0.5 : 0;
      }
      if (stateTime > stateDur) {
        setFace(null);
        setState('idle', rand(3, 6));
      }
      break;
    }
    case 'wave': {
      const p = stateTime / stateDur;
      const k = smooth(clamp(p / 0.15, 0, 1)) * (1 - smooth(clamp((p - 0.8) / 0.2, 0, 1)));
      faceGoal.happy = 0.9;
      setP('rightUpperArm', lerp(0.05, -0.1, k), lerp(0, -0.15, k), lerp(1.22, -0.15, k));
      setP('rightLowerArm', 0, lerp(0.25, 0.1, k), lerp(0, -1.45 + Math.sin(stateTime * 10) * 0.4, k));
      addP('head', 0, 0, Math.sin(stateTime * 3) * 0.08 * k);
      addP('spine', 0, 0, 0.04 * k);
      bob = Math.max(0, Math.sin(stateTime * 7)) * 0.02 * k;
      breathe(t);
      if (ca) {
        lookYaw = ca.yaw * 0.6;
        lookPitch = ca.pitch * 0.6;
      }
      poseRate = 12;
      if (stateTime > stateDur) {
        setFace(null);
        setState('idle', rand(3, 6));
      }
      break;
    }
    case 'peek': {
      // 画面の端に体をかくして、内側にのぞきこむ
      const left = body.x < worldW() / 2;
      const inward = left ? 1 : -1;
      facingGoal = inward * 0.45;
      const k = smooth(clamp(stateTime / 0.8, 0, 1)) * (1 - smooth(clamp((stateTime - stateDur + 0.8) / 0.8, 0, 1)));
      body.x = ease(body.x, left ? 0.06 : worldW() - 0.06, 3, dt);
      addP('spine', 0.05 * k, 0, -0.26 * inward * k);
      addP('chest', 0.05 * k, 0, -0.2 * inward * k);
      addP('neck', 0, 0, -0.15 * inward * k);
      addP('head', 0, 0, -0.12 * inward * k);
      addP(left ? 'leftUpperLeg' : 'rightUpperLeg', 0, 0, 0.2 * inward * k);
      addP('hips', 0, 0, 0.05 * inward * k);
      lookYaw = -facingGoal * 0.6;
      if (ca) {
        lookYaw = ca.yaw;
        lookPitch = ca.pitch;
      }
      breathe(t);
      if (stateTime > stateDur) {
        const [a, b] = areaRange();
        walkTo(left ? a + rand(1, 3) : b - rand(1, 3), 0.7);
      }
      break;
    }
    case 'sit':
    case 'sleep': {
      // タスクバーのふちに、少し斜めを向いて腰かける
      const inward = body.x > worldW() / 2 ? -1 : 1;
      facingGoal = inward * 0.5;
      facingRate = 2.5;
      const k = smooth(clamp(stateTime / 0.9, 0, 1));
      sink = Math.max(0, hipsY - 0.12) * k;
      setP('leftUpperLeg', lerp(0, -1.45, k), 0, -0.07);
      setP('rightUpperLeg', lerp(0, -1.4, k), 0, 0.07);
      const kick = state === 'sit' ? Math.sin(t * 1.4) * 0.18 : 0;
      setP('leftLowerLeg', lerp(0, 1.35 + kick, k));
      setP('rightLowerLeg', lerp(0, 1.35 - kick, k));
      setP('leftUpperArm', 0.35 * k, 0, -1.3);
      setP('rightUpperArm', 0.35 * k, 0, 1.3);
      setP('leftLowerArm', 0, -0.35, 0);
      setP('rightLowerArm', 0, 0.35, 0);
      poseRate = 6;
      if (state === 'sleep') {
        addP('spine', 0.12);
        addP('chest', 0.1 + Math.sin(t * 1.1) * 0.025);
        lookPitch = 0.45;
        lookYaw = 0.15;
        lookAmount = 1;
        faceGoal.relaxed = 0.5;
        if (bubbleTime <= 0 && settings.talk !== 'off' && Math.sin(t * 0.5) > 0.995) say('Zzz…', 3);
        if (sleepReason === 'user-away' && userIdle < 5) {
          setFace('happy', 0.8, 2);
          say('あ、おかえり', 3);
          setState('idle', 4);
        }
      } else {
        addP('spine', 0.06);
        breathe(t);
        nextGlance -= dt;
        if (nextGlance <= 0) {
          nextGlance = rand(2, 5);
          lookGoal = { yaw: rand(-0.4, 0.5) * inward, pitch: rand(-0.2, 0.15) };
        }
        lookYaw = lookGoal.yaw;
        lookPitch = lookGoal.pitch;
        if (ca && cursorMoving()) {
          lookYaw = ca.yaw;
          lookPitch = ca.pitch;
        }
        if (stateTime > stateDur) {
          if (userIdle > 120 && Math.random() < 0.5) setState('sleep', 9999);
          else setState('idle', rand(2, 4));
        }
      }
      break;
    }
    case 'drag': {
      // つまんだ点からぶらさがる振り子
      const prevX = dragPt.px ?? dragPt.x;
      const prevY = dragPt.py ?? dragPt.y;
      const vx = (dragPt.x - prevX) / dt;
      const vy = (dragPt.y - prevY) / dt;
      dragPt.ax = ease(dragPt.ax, (vx - dragPt.vx) / dt, 20, dt);
      dragPt.vx = vx;
      dragPt.vy = vy;
      dragPt.px = dragPt.x;
      dragPt.py = dragPt.y;
      const L = Math.max(0.2, grab.ly - hipsY * 0.95);
      const acc = -(9.8 / L) * Math.sin(body.tilt) - 3.2 * body.tiltV + (clamp(dragPt.ax, -60, 60) / L) * Math.cos(body.tilt);
      body.tiltV += acc * dt;
      body.tilt = clamp(body.tilt + body.tiltV * dt, -1.1, 1.1);
      facingRate = 8;
      // 足はぶらぶら、腕は少し上がる
      const sw = body.tiltV * 0.08;
      setP('leftUpperLeg', -0.1 + Math.sin(t * 5) * 0.12 + sw);
      setP('rightUpperLeg', -0.15 - Math.sin(t * 5) * 0.12 + sw);
      setP('leftLowerLeg', 0.35 + Math.max(0, Math.sin(t * 5)) * 0.3);
      setP('rightLowerLeg', 0.45 + Math.max(0, -Math.sin(t * 5)) * 0.3);
      setP('leftFoot', 0.35);
      setP('rightFoot', 0.35);
      setP('leftUpperArm', -0.1, 0, -0.55 + Math.sin(t * 8) * 0.15);
      setP('rightUpperArm', -0.1, 0, 0.55 - Math.sin(t * 8 + 1) * 0.15);
      setP('leftLowerArm', 0, -0.5, 0);
      setP('rightLowerArm', 0, 0.5, 0);
      lookPitch = 0.25;
      poseRate = 10;
      break;
    }
    case 'fall': {
      body.vy -= 9.8 * dt;
      body.x += body.vx * dt;
      body.y += body.vy * dt;
      if (body.x < 0.3 || body.x > worldW() - 0.3) {
        body.vx *= -0.45;
        body.x = clamp(body.x, 0.3, worldW() - 0.3);
      }
      body.tiltV += (-12 * body.tilt - 3 * body.tiltV) * dt;
      body.tilt += body.tiltV * dt;
      setP('leftUpperArm', -0.2, 0, -0.35);
      setP('rightUpperArm', -0.2, 0, 0.35);
      setP('leftLowerArm', 0, -0.6, 0);
      setP('rightLowerArm', 0, 0.6, 0);
      setP('leftUpperLeg', -0.35);
      setP('rightUpperLeg', 0.1);
      setP('leftLowerLeg', 0.7);
      setP('rightLowerLeg', 0.3);
      poseRate = 10;
      if (body.y <= 0) {
        body.y = 0;
        const hard = body.vy < -4.5;
        body.vx *= 0.3;
        body.vy = 0;
        setState('land', hard ? 1.1 : 0.55);
        if (hard && Math.random() < 0.7) say(pick(['いたた…', 'ぐえっ', 'もう〜']), 2);
      }
      break;
    }
    case 'land': {
      // しゃがんで衝撃を受けて、立ち上がる
      const p = stateTime / stateDur;
      const k = p < 0.2 ? smooth(p / 0.2) : 1 - smooth((p - 0.2) / 0.8);
      body.x += body.vx * dt;
      body.vx = ease(body.vx, 0, 6, dt);
      body.tilt = ease(body.tilt, 0, 10, dt);
      body.tiltV = 0;
      sink = k * 0.18 * (legLen / 0.75);
      setP('leftUpperLeg', -0.7 * k, 0, -0.05 * k);
      setP('rightUpperLeg', -0.7 * k, 0, 0.05 * k);
      setP('leftLowerLeg', 1.3 * k);
      setP('rightLowerLeg', 1.3 * k);
      setP('leftFoot', -0.55 * k);
      setP('rightFoot', -0.55 * k);
      addP('spine', 0.35 * k);
      setP('leftUpperArm', -0.3 * k, 0, lerp(-1.22, -0.9, k));
      setP('rightUpperArm', -0.3 * k, 0, lerp(1.22, 0.9, k));
      poseRate = 18;
      if (stateTime > stateDur) {
        setFace(null);
        setState('idle', rand(2, 4));
      }
      break;
    }
  }

  // 立っている状態ではゆっくり減速
  if (state !== 'walk') {
    body.speed = ease(body.speed, 0, 5, dt);
    gaitAmp = ease(gaitAmp, 0, 6, dt);
  }
  if (state !== 'drag' && state !== 'fall') body.y = Math.max(0, body.y);
  if (state !== 'peek' && state !== 'walk' && state !== 'drag' && state !== 'fall') {
    body.x = clamp(body.x, 0.3, worldW() - 0.3);
  }
  if (state !== 'drag' && state !== 'fall' && state !== 'land') {
    body.tilt = ease(body.tilt, 0, 8, dt);
    body.tiltV = 0;
  }

  body.facing = ease(body.facing, facingGoal, facingRate, dt);
  headLook(dt, lookYaw, lookPitch, lookAmount);

  // キャラの置き場所
  if (state === 'drag') {
    // つまんだ点を中心に傾ける
    const c = Math.cos(body.tilt);
    const s = Math.sin(body.tilt);
    body.x = dragPt.x - (grab.lx * c - grab.ly * s);
    body.y = dragPt.y - (grab.lx * s + grab.ly * c);
  }
  const gy = ground();
  actor.position.set(body.x, body.y + gy + bob - sink, 0);
  actor.rotation.set(0, body.facing, body.tilt, 'ZYX');

  // 影: 高く上がるほど薄く小さく
  const lift = clamp(body.y / 1.5, 0, 1);
  shadow.position.set(body.x, gy + 0.005, -5);
  const sw = height * (state === 'sit' || state === 'sleep' ? 0.42 : 0.3) * (1 - lift * 0.5);
  shadow.scale.set(sw, sw * 0.16, 1);
  shadow.material.opacity = (1 - lift) * (fallback ? 0.6 : 1);
  shadow.visible = !(state === 'peek' && stateTime > 0.6);

  if (vrm) {
    applyPose(dt, poseRate);
    updateFace(dt);
    vrm.update(dt);
  } else if (fallback) {
    fallback.position.y = Math.abs(Math.sin(t * 2.5)) * 0.06;
    fallback.rotation.z = Math.sin(t * 1.2) * 0.06;
  }
}

function cursorMoving() {
  return Math.hypot(cursor.vx, cursor.vy) > 0.15;
}

function placeBubble() {
  if (!bubble.classList.contains('show') && bubbleTime <= -0.4) return;
  const top = state === 'sit' || state === 'sleep' ? height - hipsY + 0.2 : height + 0.05;
  const s = toScreen(body.x, body.y + top);
  const half = bubble.offsetWidth / 2;
  bubble.style.left = `${clamp(s.x, half + 6, W - half - 6)}px`;
  bubble.style.top = `${Math.max(bubble.offsetHeight + 6, s.y)}px`;
}

// ---------- ループ ----------
// 動きが少ないときは 30fps に落として、パソコンの負担を減らす
const FAST = new Set(['walk', 'drag', 'fall', 'land', 'wave']);
let last = performance.now();
let acc = 0;
function frame(now = performance.now()) {
  requestAnimationFrame(frame);
  const raw = Math.min((now - last) / 1000, 0.1);
  last = now;
  acc += raw;
  const step = FAST.has(state) || dragging ? 1 / 60 : 1 / 30;
  if (acc < step * 0.9) return;
  const dt = Math.min(acc, 0.05);
  acc = 0;
  elapsed += dt;
  update(dt, elapsed);
  if (bubbleTime > 0) {
    bubbleTime -= dt;
    if (bubbleTime <= 0) bubble.classList.remove('show');
  } else {
    bubbleTime -= dt;
  }
  placeBubble();
  maybeChatter(elapsed);
  renderer.render(scene, camera);
  if (!dragging) setOver(pixelHit());
}

api.on('settings', (s) => {
  Object.assign(settings, s);
  resize();
  if (!settings.walk && state === 'walk') setState('idle', 3);
});
api.on('model', (buf) => loadModel(buf));
api.on('no-model', () => setFallback());
api.on('idle', (sec) => {
  userIdle = sec;
});

body.x = worldW() * 0.8;
frame();
api.ready();

// 確認用
window.__walker = {
  setState,
  walkTo,
  set variant(v) {
    idleVariant = v;
  },
  body,
  get state() {
    return state;
  },
};
