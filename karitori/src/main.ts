import * as THREE from 'three';
import './style.css';
import { loadAssets } from './assets';
import { Sound } from './audio';
import { CropView } from './crops';
import { CROPS, FRONT, MAXN, UPS, type UpId } from './data';
import { U } from './foliage';
import { Items, TABLE } from './items';
import { Game, cx, cz } from './state';
import { UI } from './ui';
import { Held } from './view';
import { CENTER, ROAM, SOLID, STALL, World, height } from './world';

const test = new URLSearchParams(location.search).has('test');
const canvas = document.querySelector<HTMLCanvasElement>('#view')!, load = document.createElement('div');
load.id = 'load'; load.innerHTML = '<b>畑のしたくをしています</b><u><s></s></u>'; document.body.append(load);
const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.02;
const cam = new THREE.PerspectiveCamera(72, 1, 0.05, 420); cam.rotation.order = 'YXZ';

await Promise.all(['40px Mochiy', '700 16px Mplus'].map((f) => document.fonts.load(f, '売り場').catch(() => 0)));
const a = await loadAssets((k) => { load.querySelector('s')!.style.width = k * 100 + '%'; });
const g = new Game(), snd = new Sound(), world = new World(a), crops = new CropView(a), items = new Items(a, crops), held = new Held(a, crops);
const first = !g.load(); if (first) g.fresh();
world.scene.add(crops.group, items.group, cam); cam.add(held.root); world.setField(g.st.n, true);
for (const i of g.cells()) crops.add(i, g);

const pos = new THREE.Vector3(0.4, 0, 2.6), vel = new THREE.Vector3(), key = new Set<string>(), fwd = new THREE.Vector3(), aim = new THREE.Vector3(), q = new THREE.Vector3();
let yaw = 0.02, pitch = -0.2, air = 0, walk = 0, bob = 0, mx = 0, my = 0, lmb = false, rmb = false, free = false, playing = false;
let target = -1, tugT = 0, tugAnim = 0, swing = 0, dug = false, sowT = 0, autoT = 0, sellT = 0, saveT = 0, punch = 0, bagWarn = 0, song = 0;

const ui = new UI(g, {
  start: () => { void snd.unlock(); snd.play('day1'); playing = true; ui.menu(false); lock(); }, close: () => shop(false),
  buy: (u) => { const ok = g.buy(u); snd.sfx(ok ? 'buy' : 'error', ok ? 0.8 : 0.4); if (ok) bought(u.id); return ok; },
  buySeed: (c) => { const ok = g.buySeed(c); snd.sfx(ok ? 'fanfare' : 'error', 0.45); if (ok) { g.seed = c; ui.bars(); } return ok; },
  pick: (c) => { g.seed = c; snd.sfx('click', 0.6); ui.bars(); }, tool: (t) => setTool(t), opt: options, hover: () => snd.sfx('hover', 0.35),
  wipe: () => { wiped = true; Game.wipe(); location.reload(); },
}, crops.icons(r));
let wiped = false, low = 0;
ui.menu(true, first); load.remove();

function options() { r.setPixelRatio(Math.min(devicePixelRatio, 2) * Math.min(1, g.opt.quality) * (g.opt.quality > 1 ? 1 : 0.9) * [1, 0.8, 0.8, 0.6][low]); crops.shadows(low < 2 && g.opt.quality >= 1); snd.setVol(g.opt.se, g.opt.bgm); resize(); }
function resize() { r.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }
function lock() { free = false; try { const p = canvas.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => { free = true; }); } catch { free = true; } }
function shop(on: boolean) { if (!playing || ui.paused) return; ui.openShop(on); lmb = rmb = false; key.clear(); snd.sfx('click', 0.5); if (on) document.exitPointerLock?.(); else { g.save(); lock(); } }
function setTool(t: 0 | 1) { if (t && !g.st.fork) return; if (g.tool !== t) { g.tool = t; swing = 0; snd.sfx('click', 0.5); ui.bars(); } }
function bought(id: UpId) {
  if (id === 'fork') { g.tool = 1; ui.toast('熊手フォークを手に入れた'); snd.sfx('fanfare', 0.5); }
  if (id === 'field') { const l = g.lv.field; world.setField(g.st.n); let k = 0; for (const i of g.cells()) if (!g.active(i, [16, 24, 34, 46, 60, 80][l - 1])) { g.plant(i, g.seed, 0.25 + 0.6 * Math.random()); crops.add(i, g); k++; } ui.toast(`畑が${k}株ぶん広がった`); snd.sfx('fanfare', 0.5); }
  ui.bars();
}

addEventListener('resize', resize);
addEventListener('keydown', (e) => {
  if (e.code === 'Tab') { e.preventDefault(); if (!e.repeat) shop(!ui.shop); return; }
  if (e.code === 'Escape' && ui.shop) return shop(false);
  if (ui.paused || ui.shop) return;
  key.add(e.code); if (e.code === 'Space') e.preventDefault();
  if (e.code === 'Digit1') setTool(0); if (e.code === 'Digit2') setTool(1); if (e.code === 'KeyE') cycle(1); if (e.code === 'KeyQ') cycle(-1);
});
addEventListener('keyup', (e) => key.delete(e.code));
addEventListener('blur', () => { key.clear(); lmb = rmb = false; });
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) free = false; else if (playing && !ui.shop && !free) pause(); });
document.addEventListener('pointerlockerror', () => { free = true; });
document.addEventListener('visibilitychange', () => { snd.hold(document.hidden); if (document.hidden) save(); });
addEventListener('pagehide', save);
canvas.addEventListener('mousedown', (e) => { if (ui.paused || ui.shop) return; if (!document.pointerLockElement && !free) lock(); if (e.button === 0) { lmb = true; tugT = Math.min(tugT, 0.05); press = true; } if (e.button === 2) rmb = true; });
addEventListener('mouseup', (e) => { if (e.button === 0) lmb = false; if (e.button === 2) rmb = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('mousemove', (e) => { if (ui.paused || ui.shop || !(document.pointerLockElement || free)) return; look(e.movementX, e.movementY); });
addEventListener('wheel', (e) => { if (!ui.paused && !ui.shop) cycle(e.deltaY > 0 ? 1 : -1); }, { passive: true });
let press = false;
function look(dx: number, dy: number) { const s = 0.0021 * g.opt.sens; dx = Math.max(-250, Math.min(250, dx)); yaw -= dx * s; pitch = Math.max(-1.45, Math.min(1.35, pitch - dy * s)); mx += dx; my += dy; }
function cycle(d: number) { const own = CROPS.map((_, i) => i).filter((i) => g.seeds[i]); if (own.length < 2) return; g.seed = own[(own.indexOf(g.seed) + d + own.length) % own.length]; snd.sfx('hover', 0.5); ui.bars(); }
function pause() { ui.menu(true); lmb = rmb = false; key.clear(); save(); }
function save() { if (!wiped) g.save(); }

/** 1株を抜く。to: 0 その場に散らす / 1 まっすぐかごへ */
function pluck(i: number, to: 0 | 1, vx: number, vy: number, vz: number) {
  const c = g.crop[i], x = cx(i), z = cz(i); g.clear(i); crops.remove(i); g.picked++;
  items.spawn(c, x, 0.25, z, vx, vy, vz, to); items.burst(0, x, 0.08, z, to ? 9 : 3, to ? 1 : 1.5);
}
function move(dt: number) {
  const f = (key.has('KeyW') || key.has('ArrowUp') ? 1 : 0) - (key.has('KeyS') || key.has('ArrowDown') ? 1 : 0), s = (key.has('KeyD') || key.has('ArrowRight') ? 1 : 0) - (key.has('KeyA') || key.has('ArrowLeft') ? 1 : 0), run = key.has('ShiftLeft') || key.has('ShiftRight') ? 1.55 : 1;
  const l = Math.hypot(f, s) || 1, sp = g.st.speed * run, tx = ((-Math.sin(yaw) * f + Math.cos(yaw) * s) / l) * sp, tz = ((-Math.cos(yaw) * f - Math.sin(yaw) * s) / l) * sp, k = 1 - Math.exp(-dt * 11);
  vel.x += (tx * (f || s ? 1 : 0) - vel.x) * k; vel.z += (tz * (f || s ? 1 : 0) - vel.z) * k;
  const ox = pos.x, oz = pos.z; pos.x += vel.x * dt; pos.z += vel.z * dt;
  // 柵・売り場・小屋・歩ける範囲
  const X = U.field.value.x + 0.85, back = -2 - U.field.value.y - 0.85, m = 0.28;
  for (const e of [-X, X]) if (pos.z < FRONT + 0.6 && pos.z > back && Math.abs(pos.x - e) < m) pos.x = e + (ox < e ? -m : m);
  if (Math.abs(pos.x) < X && Math.abs(pos.z - back) < m) pos.z = back + (oz < back ? -m : m);
  for (const [x, z, rr] of SOLID) { const d = Math.hypot(pos.x - x, pos.z - z); if (d < rr) { pos.x = x + ((pos.x - x) / d) * rr; pos.z = z + ((pos.z - z) / d) * rr; } }
  const d = Math.hypot(pos.x - CENTER.x, pos.z - CENTER.z); if (d > ROAM) { pos.x = CENTER.x + ((pos.x - CENTER.x) / d) * ROAM; pos.z = CENTER.z + ((pos.z - CENTER.z) / d) * ROAM; }
  const gy = height(pos.x, pos.z); if (key.has('Space') && pos.y <= gy + 0.02) air = 5.4; air -= 15 * dt; pos.y += air * dt; if (pos.y <= gy) { if (air < -4) bob = -0.09; pos.y = gy; air = 0; }
  const v = Math.hypot(vel.x, vel.z); if (pos.y <= gy + 0.01) walk += v * dt * 2.1; bob += -bob * Math.min(1, dt * 9);
}
function step(dt: number) {
  const idle = ui.paused || ui.shop; g.now += dt; U.time.value = g.now; const st = g.st;
  if (!idle) move(dt); else vel.multiplyScalar(0.8);
  const v = Math.min(1, Math.hypot(vel.x, vel.z) / 5); punch = Math.max(0, punch - dt * 6);
  cam.position.set(pos.x, pos.y + 1.62 + bob - Math.abs(Math.sin(walk)) * 0.045 * v, pos.z); cam.rotation.set(pitch - Math.sin(punch * Math.PI) * 0.014, yaw, Math.sin(walk) * 0.004 * v);
  cam.getWorldDirection(fwd); q.set(fwd.x, 0, fwd.z).normalize();
  const eye = cam.position, max = g.tool === 1 ? 2.9 : 3.3; let dist = fwd.y < -0.03 ? ((eye.y - 0.22) / -fwd.y) * Math.hypot(fwd.x, fwd.z) : 99; const far = dist > max + 1; dist = Math.max(0.55, Math.min(max, dist)); aim.set(eye.x + q.x * dist, 0, eye.z + q.z * dist);

  // 手: ねらった1株を引っぱる
  let t = -1, bd = 9; if (!idle && g.tool === 0 && !far) g.near(aim.x, aim.z, 0.5, (i, d) => { if (g.ripe(i) && d < bd) { bd = d; t = i; } });
  if (t !== target) { if (target >= 0) crops.pull(target, 0, 0, 0); target = t; tugAnim = 0; }
  tugT -= dt; tugAnim = Math.max(0, tugAnim - dt * 4.5);
  if (target >= 0) {
    const need = CROPS[g.crop[target]].tug;
    if ((press || (lmb && st.hold)) && tugT <= 0) {
      tugT = 0.2; tugAnim = 1; punch = 1; g.tug[target] += st.pull; held.kick(0.6); snd.sfx('cut', 0.55, 0.9 + Math.random() * 0.3); items.burst(0, cx(target), 0.06, cz(target), 3, 0.6);
      if (g.tug[target] >= need) { const full = g.bagCount >= st.bag; pluck(target, full ? 0 : 1, -q.x * 0.6, 4.6, -q.z * 0.6); snd.sfx('pop', 0.9, 0.85 + Math.random() * 0.35); held.kick(1); target = -1; tugT = 0.12; }
    }
    if (target >= 0) { const k = g.tug[target] / need; crops.pull(target, k * 0.2 + Math.sin(tugAnim * Math.PI) * 0.07, tugAnim * 0.55 + 0.02, 0.35); }
  }
  // フォーク: 前の四角い範囲をまとめて掘り起こす
  if (g.tool === 1 && !idle && swing <= 0 && (lmb || press)) { swing = 1e-6; dug = false; snd.sfx('wind', 0.5, 1.5); }
  if (swing > 0) {
    swing += dt / st.forkT;
    if (!dug && swing > 0.4) { dug = true; dig(); }
    if (swing >= 1) swing = 0;
  }
  press = false;
  // 種まき
  sowT -= dt; if (!idle && (rmb || key.has('KeyF')) && sowT <= 0) {
    sowT = 0.09; const o = fwd.y < -0.03 ? Math.min(5, ((eye.y - 0.1) / -fwd.y) * Math.hypot(fwd.x, fwd.z)) : 3, sx = eye.x + q.x * o, sz = eye.z + q.z * o; let n = 0;
    g.near(sx, sz, Math.max(0.36, st.sow), (i) => { if (g.crop[i] < 0) { g.plant(i, g.seed); crops.add(i, g); n++; if (n < 30) items.burst(0, cx(i), 0.05, cz(i), 1, 0.4); } }); if (n) snd.sfx('hover', 0.7, 0.6 + Math.random() * 0.2);
  }
  autoT = Math.min(st.auto, autoT + st.auto * dt); while (autoT >= 1) { autoT--; const i = g.nextEmpty(); if (i < 0) { autoT = 0; break; } g.plant(i, g.seed); crops.add(i, g); }
  // 売り場に近づくと、かごの中身が次々に飛んでいく
  const near = Math.hypot(pos.x - STALL.x, pos.z - STALL.z) < 3.6, n = g.bagCount; sellT -= dt;
  if (near && n > 0 && sellT <= 0) { sellT = 0.045; const c = g.bag.findIndex((b) => b > 0), k = Math.min(g.bag[c], Math.max(1, Math.ceil(n / 26))); g.bag[c] -= k; const h = held.root.localToWorld(new THREE.Vector3(-0.4, -0.35, -0.8)); items.spawn(c, h.x, h.y, h.z, 0, 0, 0, 2, k); }
  bagWarn -= dt;
  items.update(dt, eye, st.reach, (c, m) => { const room = st.bag - g.bagCount; if (!m) return room > 0 ? 0 : -1; const k = Math.min(room, m); if (k > 0) { g.bag[c] += k; held.kick(0.5); snd.sfx('pop', 0.35, 1.3 + Math.random() * 0.4); } return k; },
    (c, m) => { const v2 = g.value(c) * m; g.coins += v2; g.earned += v2; g.sold += m; ui.earn(v2); snd.sfx('coin', 0.5, 0.95 + Math.random() * 0.25); items.burst(1, TABLE.x, TABLE.y + 0.15, TABLE.z, 1 + (m > 3 ? 1 : 0), 1); });
  if (!near && g.bagCount >= st.bag && bagWarn <= 0 && !idle) { bagWarn = 9; ui.toast('かごがいっぱい。売り場へ持っていこう'); }
  world.update(dt, pos); held.update(dt, g, walk * v + 0.0001, mx / Math.max(dt, 0.004) / 60, my / Math.max(dt, 0.004) / 60, swing); mx = my = 0;
  hints(near, far); ui.update(dt); snd.update(dt);
  if ((song += dt) > 150) { song = 0; snd.play(Math.random() < 0.5 ? 'day1' : 'day2'); }
  if ((saveT += dt) > 6) { saveT = 0; save(); }
}
function dig() {
  const st = g.st, reach = Math.hypot(aim.x - pos.x, aim.z - pos.z), c0 = Math.max(0.75, Math.min(2.5, reach)), mid = new THREE.Vector3(pos.x + q.x * c0, 0, pos.z + q.z * c0), hit: number[] = [];
  g.near(mid.x, mid.z, Math.hypot(st.forkW, st.forkD) / 2 + 0.2, (i) => { const dx = cx(i) - mid.x, dz = cz(i) - mid.z, al = dx * q.x + dz * q.z, sd = dx * q.z - dz * q.x; if (Math.abs(al) <= st.forkD / 2 + 0.12 && Math.abs(sd) <= st.forkW / 2 + 0.12 && g.ripe(i)) hit.push(i); });
  punch = 1; if (!hit.length) { snd.sfx('cut', 0.5, 0.7); if (mid.z < FRONT + 0.4) items.burst(0, mid.x, 0.05, mid.z, 5, 0.7); return; }
  for (const i of hit) { const up = 4.2 + Math.random() * 2.6; pluck(i, 0, -q.x * (0.5 + Math.random() * 0.9) + (Math.random() - 0.5) * 1.7, up, -q.z * (0.5 + Math.random() * 0.9) + (Math.random() - 0.5) * 1.7); }
  snd.sfx('poof', 0.75, 0.9 + Math.random() * 0.2); snd.sfx('cut', 0.8, 0.75); for (let k = 0; k < Math.min(5, hit.length); k++) setTimeout(() => snd.sfx('pop', 0.55, 0.8 + k * 0.12), 40 + k * 45);
}
function hints(near: boolean, far: boolean) {
  const st = g.st, busy = target >= 0 ? g.tug[target] / CROPS[g.crop[target]].tug : 0; let t = '';
  if (!ui.paused && !ui.shop) {
    if (target >= 0 && g.picked < 12) t = `<kbd>左クリック</kbd>${st.hold ? '長押しで' : 'くり返して'}引っこ抜く`;
    else if (!far && target < 0 && g.sold > 0) { let e = false; g.near(aim.x, aim.z, 0.3, (i) => { if (g.crop[i] < 0) e = true; }); if (e && g.st.auto < 3) t = `<kbd>右クリック</kbd>${CROPS[g.seed].name}をまく`; }
  }
  ui.aim(busy, t);
  const cheap = UPS.filter((u) => g.open(u) && g.lv[u.id] < u.max).some((u) => g.coins >= g.cost(u)); let s = '';
  if (g.sold === 0) s = g.bagCount >= 5 || (g.bagCount > 0 && near) ? '<b>右の売り場へ運ぶ</b>しましまの屋根が目印' : `<b>にんじんを引っこ抜く</b>${Math.min(5, g.picked)} / 5`;
  else if (UPS.every((u) => g.lv[u.id] === 0)) s = cheap ? '<b>Tab で強化する</b>1つ買ってみよう' : '<b>もっと売って、お金をためる</b>12コインで最初の強化';
  else if (!st.fork) s = `<b>熊手フォークを買う</b>${Math.floor(Math.min(150, g.coins))} / 150コイン`;
  else if (!g.lv.field) s = `<b>畑を広げる</b>${Math.floor(Math.min(180, g.coins))} / 180コイン`;
  else if (!g.lv.auto) s = `<b>自動の種まきを買う</b>${Math.floor(Math.min(320, g.coins))} / 320コイン`;
  ui.goal(ui.paused ? '' : s);
  // 売り場の目印
  const m = Math.hypot(pos.x - STALL.x, pos.z - STALL.z), want = !ui.paused && !ui.shop && !near && m > 5 && (g.bagCount >= st.bag * 0.9 || (g.sold === 0 && g.bagCount >= 5));
  if (want) { q.set(7.4, 3.6, STALL.z).project(cam); const back = q.z > 1, sx = back ? (q.x > 0 ? -1 : 1) : Math.max(-1, Math.min(1, q.x)); ui.way(Math.max(80, Math.min(innerWidth - 80, (sx * 0.5 + 0.5) * innerWidth)), back ? innerHeight * 0.42 : Math.max(innerHeight * 0.2, Math.min(innerHeight * 0.75, (-q.y * 0.5 + 0.5) * innerHeight)), m); } else ui.way(0, 0, 0);
}
options();
let last = performance.now();
// 重いときは自動で軽くする(解像度 → 作物の影 → さらに解像度)
let slow = 0;
const frame = (now: number) => {
  const raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now; step(dt); r.render(world.scene, cam);
  if (!ui.paused && raw < 0.5) { slow = Math.max(0, slow + (raw > 1 / 38 ? raw : -raw * 2)); if (slow > 2.5 && low < 3) { slow = 0; low++; options(); } }
};
if (test) Object.assign(window, { K: { UPS, CROPS, bought, g, ui, step, items, crops, world, pos, buy: (id: UpId, n = 1) => { for (let i = 0; i < n; i++) { g.coins += 1e12; g.buy(UPS.find((u) => u.id === id)!); bought(id); } g.coins = 0; }, look: (y: number, p: number) => { yaw = y; pitch = p; }, lmb: (v: boolean) => { lmb = v; if (v) press = true; }, rmb: (v: boolean) => { rmb = v; }, key, setTool, render: () => r.render(world.scene, cam), info: () => r.info.render, cam, st: () => ({ target, swing, yaw, pitch }), play: () => { playing = true; ui.menu(false); }, shop, MAXN } });
else r.setAnimationLoop(frame);
