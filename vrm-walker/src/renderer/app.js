// 描画とキャラの動き。画面全体を覆う透明キャンバスに正射影で VRM を描く。
// 座標は「メートル」。画面左下が (0, 0)、地面(タスクバーの上)が y = 0。
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

const api = window.api;
const PX_PER_M = 140; // 大きさ「ふつう」のときの 1 メートルあたりのピクセル数

// ---------- 描画の土台 ----------
const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, premultipliedAlpha: true });
renderer.setPixelRatio(window.devicePixelRatio);
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.OrthographicCamera(0, 1, 1, 0, -50, 50);
camera.position.set(0, 0, 10);
scene.add(new THREE.AmbientLight(0xffffff, 1.2));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(0.5, 1, 1);
scene.add(sun);

const settings = { scale: 1, walk: true };
let W = window.innerWidth;
let H = window.innerHeight;
const ppm = () => PX_PER_M * settings.scale;
const worldW = () => W / ppm();
const worldH = () => H / ppm();

function resize() {
  W = window.innerWidth;
  H = window.innerHeight;
  renderer.setSize(W, H);
  camera.left = 0;
  camera.right = worldW();
  camera.top = worldH();
  camera.bottom = 0;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

const toScreen = (x, y) => ({ x: x * ppm(), y: H - y * ppm() });
const toWorld = (px, py) => ({ x: px / ppm(), y: (H - py) / ppm() });

// ---------- キャラ ----------
const actor = new THREE.Group(); // 足元が原点
scene.add(actor);
const lookTarget = new THREE.Object3D();
scene.add(lookTarget);

let vrm = null;
let fallback = null; // VRM がまだ無いときの仮キャラ
let height = 1.5; // キャラの身長(m)
let hipsY = 0.8; // 腰の高さ(m)
const bones = {};
const BONE_NAMES = [
  'hips', 'spine', 'chest', 'neck', 'head',
  'leftUpperArm', 'rightUpperArm', 'leftLowerArm', 'rightLowerArm',
  'leftUpperLeg', 'rightUpperLeg', 'leftLowerLeg', 'rightLowerLeg',
  'leftFoot', 'rightFoot',
];

const pos = { x: 2, y: 0 };
const vel = { x: 0, y: 0 };
let facing = 0; // 今の向き(ラジアン)。0 が正面、+ で右向き
let facingGoal = 0;

function makeFallback() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.28, 0.35, 8, 16),
    new THREE.MeshToonMaterial({ color: 0x9ad0ff }),
  );
  body.position.y = 0.48;
  g.add(body);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x223344 });
  for (const sx of [-0.1, 0.1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 8), eyeMat);
    eye.position.set(sx, 0.62, 0.26);
    g.add(eye);
  }
  return g;
}

function setFallback() {
  clearActor();
  fallback = makeFallback();
  actor.add(fallback);
  height = 0.95;
  pos.x = worldW() - 1.2;
  say('右クリックで VRM を読み込んでね', 8);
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
        say('これは VRM じゃないみたい…', 5);
        return;
      }
      clearActor();
      VRMUtils.removeUnnecessaryVertices(gltf.scene);
      VRMUtils.combineSkeletons(gltf.scene);
      VRMUtils.rotateVRM0(v);
      v.scene.traverse((o) => (o.frustumCulled = false));
      vrm = v;
      actor.add(vrm.scene);

      for (const name of BONE_NAMES) {
        bones[name] = vrm.humanoid.getNormalizedBoneNode(name);
      }

      // 身長と腰の高さを測る(T ポーズのまま)
      vrm.scene.updateMatrixWorld(true);
      const headPos = new THREE.Vector3();
      const hipsPos = new THREE.Vector3();
      vrm.humanoid.getRawBoneNode('head').getWorldPosition(headPos);
      vrm.humanoid.getRawBoneNode('hips').getWorldPosition(hipsPos);
      const box = new THREE.Box3().setFromObject(vrm.scene);
      height = Math.max(box.max.y - actor.position.y, headPos.y - actor.position.y + 0.15);
      hipsY = hipsPos.y - actor.position.y;

      if (vrm.lookAt) vrm.lookAt.target = lookTarget;
      pos.y = 0;
      vel.x = vel.y = 0;
      setState('idle');
      vrm.springBoneManager?.reset();
      say(greeting(), 4);
    },
    (err) => {
      console.error(err);
      say('読み込みに失敗しちゃった…', 5);
    },
  );
}

// ---------- ふきだし ----------
const bubble = document.getElementById('bubble');
let bubbleTime = 0;
function say(text, sec = 3) {
  bubble.textContent = text;
  bubble.style.display = 'block';
  bubbleTime = sec;
}
function greeting() {
  const h = new Date().getHours();
  if (h < 5) return 'こんな時間まで起きてるの？';
  if (h < 11) return 'おはよう！';
  if (h < 17) return 'こんにちは！';
  if (h < 22) return 'こんばんは！';
  return 'そろそろ寝る時間だよ';
}
const lines = [
  'やっほー',
  'えへへ',
  'なにしてるの？',
  'ちょっと休憩しない？',
  '今日もがんばってるね',
  '水分とってる？',
  'つんつんしないで〜',
  'お散歩たのしい',
];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// ---------- 状態 ----------
// idle: 立ち止まる / walk: 歩く / wave: 手をふる / drag: つままれている
// fall: 落ちている / land: 着地 / sit: すわる / sleep: ねむる
let state = 'idle';
let stateTime = 0;
let stateDur = 3;
let walkGoal = 0;
let phase = 0; // 歩きの周期
let idleSince = 0; // 最後にさわられてからの秒数

function setState(s, dur) {
  state = s;
  stateTime = 0;
  stateDur = dur ?? 3;
  if (s === 'walk') {
    const margin = 0.6;
    const span = worldW() - margin * 2;
    let goal = margin + Math.random() * span;
    if (Math.abs(goal - pos.x) < 1) goal = pos.x + (goal < pos.x ? -1.5 : 1.5);
    walkGoal = Math.min(worldW() - margin, Math.max(margin, goal));
  }
}

function nextIdleAction() {
  const r = Math.random();
  if (idleSince > 180) return setState('sleep', 9999);
  if (settings.walk && r < 0.55) return setState('walk');
  if (r < 0.7) return setState('sit', 8 + Math.random() * 10);
  if (r < 0.8) {
    say(pick(lines), 3);
    return setState('idle', 3);
  }
  return setState('idle', 2 + Math.random() * 5);
}

// ---------- マウス ----------
const cursor = { x: -9999, y: -9999 };
let over = false;
let dragging = false;
let downAt = null;
let grabOffset = { x: 0, y: 0 };
let lastDrag = { x: 0, y: 0, t: 0 };

function hitRect() {
  const s = toScreen(pos.x, pos.y);
  const h = (state === 'sit' || state === 'sleep' ? height * 0.65 : height) * ppm();
  const w = Math.max(height * 0.38, 0.4) * ppm();
  return { left: s.x - w / 2, right: s.x + w / 2, top: s.y - h, bottom: s.y + 4 };
}

api.on('cursor', (p) => {
  cursor.x = p.x;
  cursor.y = p.y;
  if (dragging) return;
  const r = hitRect();
  const now = p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom;
  if (now !== over) {
    over = now;
    api.hit(over);
    document.body.style.cursor = over ? 'grab' : 'default';
  }
});

window.addEventListener('mousedown', (e) => {
  if (e.button === 2) return;
  if (!over) return;
  downAt = { x: e.clientX, y: e.clientY };
  const w = toWorld(e.clientX, e.clientY);
  grabOffset = { x: w.x - pos.x, y: w.y - pos.y };
});
window.addEventListener('mousemove', (e) => {
  if (!downAt) return;
  if (!dragging && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 6) {
    dragging = true;
    document.body.style.cursor = 'grabbing';
    setState('drag', 9999);
    if (vrm) setExpression('surprised', 1);
    say(pick(['わわっ', 'はなして〜', 'たかいたかい！']), 2);
  }
  if (dragging) {
    const w = toWorld(e.clientX, e.clientY);
    const now = performance.now() / 1000;
    const dt = Math.max(now - lastDrag.t, 1 / 120);
    const nx = w.x - grabOffset.x;
    const ny = Math.max(0, w.y - grabOffset.y);
    vel.x = (nx - pos.x) / dt;
    vel.y = (ny - pos.y) / dt;
    pos.x = nx;
    pos.y = ny;
    lastDrag = { x: nx, y: ny, t: now };
  }
});
window.addEventListener('mouseup', (e) => {
  if (e.button === 2) return;
  if (dragging) {
    dragging = false;
    vel.x = Math.max(-6, Math.min(6, vel.x));
    vel.y = Math.max(-6, Math.min(6, vel.y));
    setState(pos.y > 0.01 ? 'fall' : 'land', 0.5);
  } else if (downAt) {
    onClick();
  }
  downAt = null;
  idleSince = 0;
  document.body.style.cursor = over ? 'grab' : 'default';
});
window.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  if (over) api.menu();
});
window.addEventListener('dblclick', () => {
  if (!vrm && fallback) api.chooseModel();
});

function onClick() {
  idleSince = 0;
  if (!vrm) {
    api.chooseModel();
    return;
  }
  if (state === 'sleep') {
    say('ふぁ…おはよ', 3);
    setExpression(null);
    setState('idle', 2);
    return;
  }
  facingGoal = 0;
  setState('wave', 2.2);
  say(pick(lines), 3);
}

// ---------- 表情 ----------
const expr = { happy: 0, surprised: 0, blink: 0, relaxed: 0 };
const exprGoal = { happy: 0, surprised: 0, relaxed: 0 };
function setExpression(name, v) {
  for (const k of Object.keys(exprGoal)) exprGoal[k] = 0;
  if (name) exprGoal[name] = v;
}
let blinkTimer = 2;
let blinkPhase = -1;

// ---------- 動き ----------
const ease = (cur, goal, k, dt) => cur + (goal - cur) * (1 - Math.exp(-k * dt));
const pose = {}; // 骨ごとの目標回転 [x, y, z]
function resetPose() {
  for (const k of BONE_NAMES) pose[k] = [0, 0, 0];
  pose.leftUpperArm = [0, 0, -1.2];
  pose.rightUpperArm = [0, 0, 1.2];
  pose.leftLowerArm = [0, -0.15, 0];
  pose.rightLowerArm = [0, 0.15, 0];
}
const current = {};
function applyPose(dt, k = 12) {
  for (const [name, node] of Object.entries(bones)) {
    if (!node) continue;
    const goal = pose[name] || [0, 0, 0];
    const c = (current[name] ||= [0, 0, 0]);
    for (let i = 0; i < 3; i++) c[i] = ease(c[i], goal[i], k, dt);
    node.rotation.set(c[0], c[1], c[2]);
  }
}

function update(dt, t) {
  stateTime += dt;
  idleSince += dt;
  const maxX = worldW() - 0.4;
  let bob = 0;
  let sink = 0;
  resetPose();

  switch (state) {
    case 'idle': {
      facingGoal = 0;
      const b = Math.sin(t * 2) * 0.03;
      pose.chest[0] = b;
      pose.spine[2] = Math.sin(t * 0.7) * 0.03;
      // カーソルが近いと顔を向ける
      lookAtCursor(0.6);
      if (stateTime > stateDur) nextIdleAction();
      break;
    }
    case 'walk': {
      const dir = Math.sign(walkGoal - pos.x) || 1;
      facingGoal = dir * 1.25;
      const speed = 0.9;
      pos.x += dir * speed * dt;
      phase += dt * 7.5;
      const s = Math.sin(phase);
      const c = Math.cos(phase);
      pose.leftUpperLeg[0] = -s * 0.55;
      pose.rightUpperLeg[0] = s * 0.55;
      pose.leftLowerLeg[0] = Math.max(0, c) * 0.9 + 0.05;
      pose.rightLowerLeg[0] = Math.max(0, -c) * 0.9 + 0.05;
      pose.leftUpperArm[0] = s * 0.45;
      pose.rightUpperArm[0] = -s * 0.45;
      pose.leftLowerArm[1] = -0.3;
      pose.rightLowerArm[1] = 0.3;
      pose.spine[1] = s * 0.08;
      pose.chest[0] = 0.05;
      bob = Math.abs(Math.cos(phase)) * 0.035;
      if ((dir > 0 && pos.x >= walkGoal) || (dir < 0 && pos.x <= walkGoal)) setState('idle', 1.5 + Math.random() * 3);
      break;
    }
    case 'wave': {
      facingGoal = 0;
      setExpression('happy', 1);
      pose.rightUpperArm = [0, 0, -1.15];
      pose.rightLowerArm = [0, 0, -0.6 + Math.sin(stateTime * 12) * 0.45];
      pose.head[2] = Math.sin(stateTime * 3) * 0.1;
      pose.spine[2] = -0.04;
      bob = Math.max(0, Math.sin(stateTime * 6)) * 0.03;
      if (stateTime > stateDur) {
        setExpression(null);
        setState('idle', 2);
      }
      break;
    }
    case 'drag': {
      // ぶらさがる:足はぶらぶら、腕は少し上がる
      const swing = Math.sin(t * 6) * 0.15 + Math.max(-0.6, Math.min(0.6, -vel.x * 0.08));
      pose.leftUpperLeg[0] = swing * 0.8 - 0.1;
      pose.rightUpperLeg[0] = -swing * 0.6 - 0.1;
      pose.leftLowerLeg[0] = 0.4;
      pose.rightLowerLeg[0] = 0.6;
      pose.leftUpperArm = [0, 0, -0.5 + Math.sin(t * 9) * 0.2];
      pose.rightUpperArm = [0, 0, 0.5 - Math.sin(t * 9) * 0.2];
      pose.hips[2] = Math.max(-0.4, Math.min(0.4, -vel.x * 0.05));
      facingGoal = 0;
      vel.x *= 0.85;
      vel.y *= 0.85;
      break;
    }
    case 'fall': {
      vel.y -= 9.8 * dt;
      pos.x += vel.x * dt;
      pos.y += vel.y * dt;
      if (pos.x < 0.4 || pos.x > maxX) vel.x *= -0.5;
      pose.leftUpperArm = [0, 0, -0.3];
      pose.rightUpperArm = [0, 0, 0.3];
      pose.leftUpperLeg[0] = -0.3;
      pose.rightUpperLeg[0] = 0.2;
      pose.leftLowerLeg[0] = 0.5;
      if (pos.y <= 0) {
        pos.y = 0;
        const hard = vel.y < -5;
        vel.x = vel.y = 0;
        setState('land', hard ? 0.9 : 0.4);
        if (hard) say(pick(['いたた…', 'ぐえっ']), 2);
      }
      break;
    }
    case 'land': {
      const k = 1 - stateTime / stateDur;
      sink = Math.max(0, k) * 0.12;
      pose.leftUpperLeg[0] = -0.5 * k;
      pose.rightUpperLeg[0] = -0.5 * k;
      pose.leftLowerLeg[0] = 1.0 * k;
      pose.rightLowerLeg[0] = 1.0 * k;
      pose.spine[0] = 0.25 * k;
      if (stateTime > stateDur) {
        setExpression(null);
        setState('idle', 1.5);
      }
      break;
    }
    case 'sit':
    case 'sleep': {
      // 少し斜めを向いて、タスクバーのふちに腰かける
      facingGoal = pos.x > worldW() / 2 ? -0.55 : 0.55;
      sink = Math.max(0, hipsY - 0.14);
      pose.leftUpperLeg = [-1.45, 0, -0.08];
      pose.rightUpperLeg = [-1.45, 0, 0.08];
      pose.leftLowerLeg[0] = 1.2 + Math.sin(t * 1.6) * 0.15;
      pose.rightLowerLeg[0] = 1.2 - Math.sin(t * 1.6) * 0.15;
      pose.leftUpperArm = [0.3, 0, -1.3];
      pose.rightUpperArm = [0.3, 0, 1.3];
      if (state === 'sleep') {
        pose.head[0] = 0.35;
        pose.neck[0] = 0.15;
        pose.chest[0] = 0.12 + Math.sin(t * 1.2) * 0.03;
        setExpression('relaxed', 0.6);
        if (bubbleTime <= 0) say('Zzz…', 4);
      } else {
        lookAtCursor(0.5);
        if (stateTime > stateDur) {
          if (idleSince > 120 && Math.random() < 0.5) setState('sleep', 9999);
          else setState('idle', 1);
        }
      }
      break;
    }
  }

  if (state !== 'drag' && state !== 'fall') pos.y = Math.max(0, pos.y);
  pos.x = Math.max(0.4, Math.min(maxX, pos.x));

  facing = ease(facing, facingGoal, 6, dt);
  actor.position.set(pos.x, pos.y + bob - sink, 0);
  actor.rotation.y = facing;

  if (vrm) {
    applyPose(dt, state === 'walk' ? 20 : 10);
    updateExpressions(dt);
    vrm.update(dt);
  } else if (fallback) {
    fallback.position.y = Math.abs(Math.sin(t * 3)) * 0.08;
    fallback.rotation.z = Math.sin(t * 1.5) * 0.08;
  }
}

function lookAtCursor(strength) {
  const w = toWorld(cursor.x, cursor.y);
  const headY = pos.y + height * 0.9;
  const dx = w.x - pos.x;
  const dy = w.y - headY;
  const near = Math.hypot(dx, dy) < 4;
  lookTarget.position.set(near ? w.x : pos.x, near ? w.y : headY, near ? 1.2 : 5);
  if (!near) return;
  const yaw = Math.max(-0.7, Math.min(0.7, Math.atan2(dx, 1.5))) * strength;
  const pitch = Math.max(-0.4, Math.min(0.4, -Math.atan2(dy, 1.5))) * strength;
  pose.head[1] = yaw * 0.6;
  pose.neck[1] = yaw * 0.4;
  pose.head[0] = pitch * 0.6;
  pose.neck[0] = pitch * 0.4;
}

function updateExpressions(dt) {
  const em = vrm.expressionManager;
  if (!em) return;
  // まばたき(笑っているときと寝ているときはしない)
  if (state !== 'sleep' && exprGoal.happy < 0.5) {
    blinkTimer -= dt;
    if (blinkTimer <= 0 && blinkPhase < 0) blinkPhase = 0;
    if (blinkPhase >= 0) {
      blinkPhase += dt;
      expr.blink = Math.sin(Math.min(1, blinkPhase / 0.16) * Math.PI);
      if (blinkPhase >= 0.16) {
        blinkPhase = -1;
        expr.blink = 0;
        blinkTimer = 2 + Math.random() * 4;
      }
    }
  } else {
    expr.blink = ease(expr.blink, state === 'sleep' ? 1 : 0, 6, dt);
  }
  for (const k of Object.keys(exprGoal)) expr[k] = ease(expr[k], exprGoal[k], 8, dt);
  for (const k of Object.keys(expr)) {
    if (em.getExpression(k)) em.setValue(k, expr[k]);
  }
}

function placeBubble() {
  if (bubble.style.display === 'none') return;
  const top = state === 'sit' || state === 'sleep' ? height * 0.65 : height;
  const s = toScreen(pos.x, pos.y + top + 0.08);
  const half = bubble.offsetWidth / 2;
  bubble.style.left = `${Math.max(half + 4, Math.min(W - half - 4, s.x))}px`;
  bubble.style.top = `${Math.max(bubble.offsetHeight + 4, s.y)}px`;
}

// ---------- ループ ----------
let elapsed = 0;
let last = performance.now();
function frame(now = performance.now()) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.05);
  last = now;
  elapsed += dt;
  update(dt, elapsed);
  if (bubbleTime > 0) {
    bubbleTime -= dt;
    if (bubbleTime <= 0) bubble.style.display = 'none';
  }
  placeBubble();
  renderer.render(scene, camera);
}

api.on('settings', (s) => {
  Object.assign(settings, s);
  resize();
  if (!settings.walk && state === 'walk') setState('idle', 3);
});
api.on('model', (buf) => loadModel(buf));
api.on('no-model', () => setFallback());

// 置いておく場所を画面の右寄りに
pos.x = worldW() * 0.75;
frame();
api.ready();

// 確認用(ブラウザで開いたとき)
window.__walker = { setState, loadModel, pos, get state() { return state; } };
