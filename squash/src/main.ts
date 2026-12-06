import * as THREE from 'three';
import './style.css';
import { PL, SWING, WIN, NONE, YOU, CPU, ROOM, OWNER_COLOR, type Owner } from './config';
import { buildArena } from './arena';
import { Ball } from './ball';
import { BallView, Rings, makeRacket } from './fx';
import { Bot, type DiffKey } from './bot';
import { Sfx } from './audio';
import { applyShot, hitsBody, rayRoom } from './shot';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const load = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const save = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* 保存できない環境 */ } };

// ---------- 描画の土台
const canvas = $<HTMLCanvasElement>('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x04060c);
const camera = new THREE.PerspectiveCamera(90, 1, 0.03, 120);
camera.rotation.order = 'YXZ';
scene.add(camera);
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

buildArena(scene);
const ball = new Ball();
const ballView = new BallView(scene);
const rings = new Rings(scene);
const bot = new Bot(scene);
const sfx = new Sfx();

// 自分のラケット(カメラに付ける)
const rPivot = new THREE.Group();
rPivot.position.set(0.34, -0.36, -0.5);
camera.add(rPivot);
const myRacket = makeRacket(OWNER_COLOR[YOU]);
myRacket.rotation.set(-0.9, 0, -0.35);
rPivot.add(myRacket);

// ---------- 状態
type GS = 'menu' | 'serve' | 'play' | 'point' | 'over';
let gs: GS = 'menu';
let stateT = 0;
let server: Owner = YOU;
let paused = false;
let locked = false;
const score = [0, 0, 0];

const P = {
  pos: new THREE.Vector3(0, 0, 6), vel: new THREE.Vector3(),
  yaw: 0, pitch: 0, ground: true,
  dashT: 0, dashCd: 0,
  swingT: 0, swingCd: 0, swingDone: true, curve: false, anim: 0,
};

const ui = {
  hud: $('hud'), menu: $('menu'), pause: $('pause'), over: $('over'),
  sYou: $('sYou'), sCpu: $('sCpu'), msg: $('msg'), sub: $('sub'), ring: $('ring'),
  arrow: $('arrow'), spd: $('spd'), dash: $('dash'), vig: $('vig'),
  overTitle: $('overTitle'), overScore: $('overScore'),
};
let msgT = 0, subT = 0;
function flash(el: HTMLElement, text: string, cls: string) {
  el.textContent = text;
  el.className = '';
  void el.offsetWidth; // アニメーションをやり直す
  el.className = 'show ' + cls;
}
const msg = (t: string, cls: string, dur = 1.6) => { flash(ui.msg, t, cls); msgT = dur; };
const sub = (t: string, cls: string, dur = 1.2) => { flash(ui.sub, t, cls); subT = dur; };
const updateScore = () => { ui.sYou.textContent = String(score[YOU]); ui.sCpu.textContent = String(score[CPU]); };

ball.onBounce = (p, n, sp) => {
  if (gs !== 'menu' && sp > 1.5) sfx.bounce(sp);
  rings.spawn(p, n, OWNER_COLOR[ball.owner]);
};
ball.onDead = () => { if (gs === 'play') { sub('デッドボール', 'dead', 0.9); sfx.dead(); } };

// ---------- 入力
const keys = new Set<string>();
let sens = parseFloat(load('sq-sens', '1.2')) || 1.2;
addEventListener('keydown', (e) => {
  if (e.code === 'Space' || e.code === 'Tab') e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && locked) dash();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('mousemove', (e) => {
  if (!locked) return;
  P.yaw -= e.movementX * 0.0022 * sens;
  P.pitch = clamp(P.pitch - e.movementY * 0.0022 * sens, -1.45, 1.45);
});
document.addEventListener('mousedown', (e) => {
  if (!locked) return;
  if (e.button === 0) swing(false);
  else if (e.button === 2) swing(true);
});

function lock() {
  try {
    const r = canvas.requestPointerLock() as unknown;
    if (r instanceof Promise) r.catch(() => { /* すぐ再要求すると断られることがある */ });
  } catch { /* 使えない環境 */ }
}
document.addEventListener('pointerlockchange', () => {
  locked = document.pointerLockElement === canvas;
  if (locked) { paused = false; ui.pause.hidden = true; }
  else if (gs === 'serve' || gs === 'play' || gs === 'point') { paused = true; ui.pause.hidden = false; keys.clear(); }
});

// ---------- メニュー
let diff = load('sq-diff', 'normal') as DiffKey;
if (!['easy', 'normal', 'hard'].includes(diff)) diff = 'normal';
const diffBtns = [...document.querySelectorAll<HTMLButtonElement>('#diff button')];
const showDiff = () => diffBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.d === diff)));
diffBtns.forEach((b) => b.addEventListener('click', () => { diff = b.dataset.d as DiffKey; save('sq-diff', diff); showDiff(); }));
showDiff();
const sensIn = $<HTMLInputElement>('sens'), sensOut = $('sensV');
sensIn.value = String(sens); sensOut.textContent = sens.toFixed(1);
sensIn.addEventListener('input', () => { sens = parseFloat(sensIn.value); sensOut.textContent = sens.toFixed(1); save('sq-sens', String(sens)); });

$('start').addEventListener('click', () => { sfx.init(); startMatch(); lock(); });
$('resume').addEventListener('click', () => lock());
$('quit').addEventListener('click', () => toMenu());
$('again').addEventListener('click', () => { sfx.init(); startMatch(); lock(); });
$('toMenu').addEventListener('click', () => toMenu());

function demoLaunch() {
  ball.owner = NONE; ball.hover = false; ball.spin.set(0, 0, 0);
  ball.pos.set(0, 3, 0);
  ball.vel.set(Math.random() * 2 - 1, Math.random() * 0.8 + 0.2, Math.random() * 2 - 1).normalize().multiplyScalar(22);
}

function startMatch() {
  score[YOU] = score[CPU] = 0;
  server = YOU;
  bot.setDiff(diff);
  ui.menu.hidden = ui.over.hidden = ui.pause.hidden = true;
  ui.hud.hidden = false;
  paused = false;
  updateScore();
  startServe();
}

function toMenu() {
  gs = 'menu';
  paused = false;
  ui.menu.hidden = false;
  ui.hud.hidden = ui.over.hidden = ui.pause.hidden = true;
  bot.reset();
  demoLaunch();
  if (document.pointerLockElement) document.exitPointerLock();
}

function startServe() {
  gs = 'serve';
  stateT = 0;
  P.pos.set(0, 0, 6); P.vel.set(0, 0, 0); P.yaw = 0; P.pitch = -0.05; P.dashT = 0; P.swingT = 0;
  bot.reset();
  ball.owner = NONE; ball.walls = ball.floors = 0; ball.vel.set(0, 0, 0); ball.spin.set(0, 0, 0); ball.hover = true;
  ball.pos.set(server === YOU ? 0.35 : -0.35, 1.35, server === YOU ? 4.2 : -4.2);
  ballView.resetTrail(ball.pos);
  sub(server === YOU ? 'あなたのサーブ: 浮いている球を打とう' : '相手のサーブ', server === YOU ? 'you' : 'cpu', 2.2);
}

function point(w: Owner) {
  const bank = ball.walls >= 1;
  const pts = bank ? 2 : 1;
  score[w] += pts;
  updateScore();
  if (w === YOU) msg(bank ? `バンクショット! +${pts}` : `ヒット! +${pts}`, 'you');
  else msg(bank ? `壁から被弾 … 相手 +${pts}` : `被弾 … 相手 +${pts}`, 'cpu');
  sfx.score(w === YOU);
  rings.burst(ball.pos, camera.position, OWNER_COLOR[w]);
  ball.hover = true;
  ball.vel.set(0, 0, 0);
  gs = 'point';
  stateT = 0;
  server = w === YOU ? CPU : YOU; // 当てられた側がサーブ
}

function endMatch() {
  gs = 'over';
  const win = score[YOU] > score[CPU];
  ui.overTitle.textContent = win ? 'あなたの勝ち!' : 'CPUの勝ち';
  ui.overTitle.className = win ? 'you' : 'cpu';
  ui.overScore.textContent = `${score[YOU]} − ${score[CPU]}`;
  ui.over.hidden = false;
  ui.hud.hidden = true;
  if (document.pointerLockElement) document.exitPointerLock();
}

// ---------- 自分の動き
const eye = new THREE.Vector3(), fwd = new THREE.Vector3(), tmp = new THREE.Vector3(), aimPt = new THREE.Vector3();
function look(out: THREE.Vector3) {
  const cp = Math.cos(P.pitch);
  return out.set(-Math.sin(P.yaw) * cp, Math.sin(P.pitch), -Math.cos(P.yaw) * cp);
}

function moveInput(): [number, number] {
  const f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
  const s = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0);
  const sn = Math.sin(P.yaw), cs = Math.cos(P.yaw);
  let x = -sn * f + cs * s, z = -cs * f - sn * s;
  const l = Math.hypot(x, z);
  if (l > 0) { x /= l; z /= l; }
  return [x, z];
}

function dash() {
  if (P.dashCd > 0 || !(gs === 'serve' || gs === 'play')) return;
  let [x, z] = moveInput();
  if (x === 0 && z === 0) { x = -Math.sin(P.yaw); z = -Math.cos(P.yaw); }
  P.vel.x = x * PL.dashSpeed; P.vel.z = z * PL.dashSpeed;
  P.dashT = PL.dashTime; P.dashCd = PL.dashCd;
  sfx.dash();
}

function stepPlayer(dt: number) {
  P.dashCd = Math.max(0, P.dashCd - dt);
  if (P.dashT > 0) P.dashT -= dt;
  else {
    const [x, z] = moveInput();
    const tx = x * PL.speed, tz = z * PL.speed;
    const ax = tx - P.vel.x, az = tz - P.vel.z, al = Math.hypot(ax, az), st = (P.ground ? PL.accel : PL.airAccel) * dt;
    if (al <= st) { P.vel.x = tx; P.vel.z = tz; } else { P.vel.x += (ax / al) * st; P.vel.z += (az / al) * st; }
  }
  if (keys.has('Space') && P.ground) { P.vel.y = PL.jump; P.ground = false; }
  if (!P.ground) P.vel.y -= PL.g * dt;
  P.pos.addScaledVector(P.vel, dt);
  if (P.pos.y <= 0) { P.pos.y = 0; P.vel.y = 0; P.ground = true; }
  P.pos.x = clamp(P.pos.x, -ROOM.hx + PL.r, ROOM.hx - PL.r);
  P.pos.z = clamp(P.pos.z, -ROOM.hz + PL.r, ROOM.hz - PL.r);
}

/** 今振ったら当たるなら、目からボールまでの距離。当たらないなら null */
function reachable(): number | null {
  if (ball.hover && !(gs === 'serve' && server === YOU)) return null;
  eye.set(P.pos.x, P.pos.y + PL.eye, P.pos.z);
  tmp.subVectors(ball.pos, eye);
  const d = tmp.length();
  if (d > SWING.reach) return null;
  if (d > 0.9 && look(fwd).dot(tmp.divideScalar(d)) < SWING.cone) return null;
  return d;
}

function swing(curve: boolean) {
  if (P.swingCd > 0 || !(gs === 'serve' || gs === 'play')) return;
  P.swingT = SWING.window; P.swingCd = SWING.cd; P.swingDone = false; P.curve = curve; P.anim = 0.26;
  sfx.swoosh();
}

function tryPlayerHit() {
  const d = reachable();
  if (d === null) return;
  P.swingDone = true;
  const perfect = d < SWING.perfect;
  // 照準の先(部屋の壁)へ向けて打つ
  eye.set(P.pos.x, P.pos.y + PL.eye, P.pos.z);
  rayRoom(eye, look(fwd), aimPt);
  const dir = tmp.subVectors(aimPt, ball.pos).normalize();
  const side = P.curve ? (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) : null;
  applyShot(ball, dir, YOU, perfect, side);
  bot.notifyShot();
  sfx.hit(perfect);
  if (perfect) sub('パーフェクト!', 'perfect', 0.8);
  else if (side !== null) sub(side === 0 ? 'ドロップ' : 'カーブ', 'you', 0.6);
  if (gs === 'serve') gs = 'play';
}

// ---------- 1ステップ
const FIXED = 1 / 120;
function step(dt: number) {
  stateT += dt;
  if (gs === 'menu') {
    ball.step(dt);
    ballView.record(ball.pos);
    if (ball.vel.lengthSq() < 9) demoLaunch();
    return;
  }
  if (gs === 'point') {
    if (stateT > 1.8) {
      if (score[YOU] >= WIN || score[CPU] >= WIN) endMatch();
      else startServe();
    }
    return;
  }
  if (gs !== 'serve' && gs !== 'play') return;

  if (import.meta.env.DEV) (window as unknown as { __agent?: () => void }).__agent?.();
  stepPlayer(dt);
  P.swingCd = Math.max(0, P.swingCd - dt);
  if (P.swingT > 0) {
    P.swingT -= dt;
    if (!P.swingDone) tryPlayerHit();
  }

  const ev = bot.update(dt, ball, P, gs === 'serve' && server === CPU, stateT);
  if (ev) {
    if (ev.hit) { sfx.hit(ev.perfect); if (gs === 'serve') gs = 'play'; }
    else sfx.swoosh();
  }

  // 体どうしの押し合い
  const dx = bot.pos.x - P.pos.x, dz = bot.pos.z - P.pos.z, dd = Math.hypot(dx, dz), mn = PL.r * 2;
  if (dd < mn && dd > 1e-4) {
    const push = (mn - dd) / 2;
    P.pos.x -= (dx / dd) * push; P.pos.z -= (dz / dd) * push;
    bot.pos.x += (dx / dd) * push; bot.pos.z += (dz / dd) * push;
  }

  for (let i = 0; i < 2; i++) {
    ball.step(dt / 2);
    ballView.record(ball.pos);
    if (ball.hover) continue;
    if (ball.owner === YOU && hitsBody(ball.pos, bot.pos)) { point(YOU); return; }
    if (ball.owner === CPU && hitsBody(ball.pos, P.pos)) { point(CPU); return; }
  }
}

// ---------- 描画
const camV = new THREE.Vector3(), ndc = new THREE.Vector3(), chest = new THREE.Vector3();
function render(dt: number, now: number) {
  if (gs === 'menu' || gs === 'over') {
    const t = now * 0.00015;
    camera.position.set(Math.sin(t) * 3.6, 3.4, Math.cos(t) * 9.5);
    camera.lookAt(0, 2.2, 0);
    rPivot.visible = false;
  } else {
    camera.position.set(P.pos.x, P.pos.y + PL.eye, P.pos.z);
    camera.rotation.set(P.pitch, P.yaw, 0);
    rPivot.visible = true;
  }
  camera.updateMatrixWorld();

  // ラケットを振る動き
  if (P.anim > 0) P.anim = Math.max(0, P.anim - dt);
  const k = P.anim > 0 ? 1 - P.anim / 0.26 : 1;
  const sw = k < 0.3 ? k / 0.3 : 1 - (k - 0.3) / 0.7;
  rPivot.rotation.set(-0.3 * sw, 1.7 * sw, (P.curve ? 0.6 : 0.2) * sw);
  rPivot.position.set(0.34 - 0.2 * sw, -0.36 + 0.1 * sw, -0.5);

  bot.render(dt);
  ballView.update(ball);
  rings.update(dt);
  hud(dt);
  renderer.render(scene, camera);
}

function hud(dt: number) {
  if (msgT > 0 && (msgT -= dt) <= 0) ui.msg.className = '';
  if (subT > 0 && (subT -= dt) <= 0) ui.sub.className = '';
  const active = gs === 'serve' || gs === 'play';
  let rc = '';
  if (active) {
    const d = reachable();
    if (d !== null) rc = d < SWING.perfect ? 'perfect' : 'ready';
    if (P.swingCd > 0) rc += ' cd';
  }
  ui.ring.className = rc;
  ui.spd.textContent = String(ball.hover ? 0 : Math.round(ball.vel.length() * 3.6));
  ui.dash.style.width = `${(1 - P.dashCd / PL.dashCd) * 100}%`;

  // 画面の外にあるボールの方向
  camV.copy(ball.pos).applyMatrix4(camera.matrixWorldInverse);
  ndc.copy(ball.pos).project(camera);
  const onScreen = camV.z < 0 && Math.abs(ndc.x) < 0.92 && Math.abs(ndc.y) < 0.88;
  if (active && !onScreen) {
    ui.arrow.style.display = 'block';
    ui.arrow.style.transform = `rotate(${Math.atan2(camV.x, camV.y)}rad) translateY(-150px)`;
    ui.arrow.style.background = '#' + OWNER_COLOR[ball.owner].toString(16).padStart(6, '0');
  } else ui.arrow.style.display = 'none';

  // 相手の球が迫っている
  let danger = 0;
  if (active && ball.owner === CPU) {
    chest.set(P.pos.x, P.pos.y + 1.1, P.pos.z).sub(ball.pos);
    const dist = chest.length();
    const closing = ball.vel.dot(chest) / Math.max(dist, 1e-3);
    if (closing > 0) danger = clamp(1 - dist / closing / 0.8, 0, 1);
  }
  ui.vig.style.opacity = danger.toFixed(2);
}

// ---------- ループ
let last = performance.now(), acc = 0;
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!paused) {
    acc += dt;
    while (acc >= FIXED) { step(FIXED); acc -= FIXED; }
  } else acc = 0;
  render(dt, now);
}
demoLaunch();
requestAnimationFrame(frame);

// 開発中だけ: テスト用に中身を見せる
if (import.meta.env.DEV) Object.assign(window, { __sq: { P, ball, bot, score, swing, get gs() { return gs; }, get paused() { return paused; }, get stateT() { return stateT; } } });
