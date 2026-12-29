import * as THREE from 'three';
import './style.css';
import { loadAssets } from './assets';
import { Sound } from './audio';
import { CropView } from './crops';
import { CROPS, FIELD, FRONT, GIFT_DAYS, MAXN, NODE, fmt, type Node } from './data';
import { U } from './foliage';
import { Hut } from './hut';
import { Items, TABLE } from './items';
import { stage } from './sky';
import { Game, cx, cz } from './state';
import { UI } from './ui';
import { Held } from './view';
import { CENTER, DOOR, ROAM, SOLID, STALL, World, height } from './world';

const test = new URLSearchParams(location.search).has('test');
const canvas = document.querySelector<HTMLCanvasElement>('#view')!, load = document.createElement('div');
load.id = 'load'; load.innerHTML = '<b>畑のしたくをしています</b><u><s></s></u>'; document.body.append(load);
const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.02;
const cam = new THREE.PerspectiveCamera(72, 1, 0.05, 420); cam.rotation.order = 'YXZ';

await Promise.all(['40px Mochiy', '700 16px Mplus'].map((f) => document.fonts.load(f, '売り場').catch(() => 0)));
const a = await loadAssets((k) => { load.querySelector('s')!.style.width = k * 100 + '%'; });
const g = new Game(), snd = new Sound(), world = new World(a), crops = new CropView(a), items = new Items(a, crops), held = new Held(a, crops), hut = new Hut(a);
const first = !g.load(); if (first) g.fresh();
let field = g.st.n;
world.scene.add(crops.group, items.group, cam); cam.add(held.root); world.setField(g.st.n, true);
for (const i of g.cells()) crops.add(i, g);

const pos = new THREE.Vector3(0.4, 0, 2.6), vel = new THREE.Vector3(), key = new Set<string>(), fwd = new THREE.Vector3(), aim = new THREE.Vector3(), q = new THREE.Vector3();
let yaw = 0.02, pitch = -0.2, air = 0, walk = 0, bob = 0, mx = 0, my = 0, lmb = false, rmb = false, free = false, playing = false;
let target = -1, tugT = 0, tugAnim = 0, swing = 0, dug = 0, full = false, selling = false, fading = false, mouseX = 0, mouseY = 0, sowT = 0, autoT = 0, sellT = 0, saveT = 0, punch = 0, bagWarn = 0, sown = 0;

const ui = new UI(g, {
  start: () => { void snd.unlock(); playing = true; ui.menu(false); if (ui.inHut) return; if (g.phase === 'hut') { ui.hut(true); ui.report(); snd.play('night'); } else { snd.play('day1'); lock(); } }, close: () => tree(false), sleep,
  buy: (n) => { const ok = g.buy(n); snd.sfx(ok ? 'buy' : 'error', ok ? 0.8 : 0.4); if (ok) bought(n); return ok; }, opt: options, hover: () => snd.sfx('hover', 0.35),
  wipe: () => { wiped = true; Game.wipe(); location.reload(); },
}, crops.icons(r));
let wiped = false, low = 0;
ui.menu(true, first); load.remove();

function options() { r.setPixelRatio(Math.min(devicePixelRatio, 2) * Math.min(1, g.opt.quality) * (g.opt.quality > 1 ? 1 : 0.9) * [1, 0.8, 0.8, 0.6][low]); crops.shadows(low < 2 && g.opt.quality >= 1); snd.setVol(g.opt.se, g.opt.bgm); resize(); }
function resize() { r.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); hut.cam.aspect = cam.aspect; hut.cam.updateProjectionMatrix(); }
function lock() { free = false; try { const p = canvas.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => { free = true; }); } catch { free = true; } }
/** 日中に、ツリーを見るだけ見る(時間は止まる) */
function tree(on: boolean) { if (!playing || ui.paused || g.phase === 'hut') return; ui.openTree(on); lmb = rmb = false; key.clear(); snd.sfx('click', 0.5); if (on) document.exitPointerLock?.(); else lock(); }
function setTool(t: 0 | 1 | 2) { if ((t === 1 && !g.st.fork) || (t === 2 && !g.st.vac)) return; if (g.tool !== t) { g.tool = t; swing = 0; snd.sfx('click', 0.5); ui.bars(); } }
function bought(n: Node) {
  if (n.fx.fork) g.tool = 1; if (n.fx.vac) g.tool = 2; if (/^c\d$/.test(n.id)) g.seed = +n.id[1];
  if (n.fx.fork || n.fx.vac || n.fx.field || /^c\d$/.test(n.id)) snd.sfx('fanfare', 0.5);
  ui.bars(); save();
}
const wait = (s: number) => new Promise((f) => setTimeout(f, test ? 0 : s * 1000));
/** 小屋に入って、一日を終える */
async function goHome() {
  if (fading || g.phase !== 'dusk') return; fading = true; snd.sfx('door', 0.8); ui.fade(true); lmb = rmb = false; key.clear(); await wait(0.38);
  const top = g.enter(); ui.hut(true); document.exitPointerLock?.(); swing = 0; ui.report(top); save(); snd.play('night'); ui.fade(false); fading = false; if (top) snd.sfx('fanfare', 0.45);
}
/** 寝て、次の日の朝にする */
async function sleep() {
  if (fading || g.phase !== 'hut') return; fading = true; snd.sfx('click', 0.6); lock(); ui.fade(true); await wait(0.45);
  // 広げた畑は、選んでいる種が植わった状態で始まる
  const n = g.st.n, k = n ** 2 - field ** 2; if (k > 0) for (const i of g.cells()) if (!g.active(i, field)) g.crop[i] = g.seed;
  const late = g.sleep(); field = n; world.setField(n, true); for (let i = 0; i < MAXN * MAXN; i++) if (g.crop[i] >= 0 && g.active(i)) crops.add(i, g); else crops.remove(i);
  pos.set(DOOR.x + 0.9, 0, DOOR.z + 0.2); vel.set(0, 0, 0); yaw = -0.98; pitch = -0.08; autoT = 0; ui.hut(false); ui.bars(); save(); await wait(0.25); ui.fade(false); fading = false; snd.play(g.day % 2 ? 'day1' : 'day2'); snd.sfx('rooster', 0.35);
  ui.toast(late >= 1 ? `${g.day}日目の朝。後払いで${fmt(late)}コイン届いた` : k > 0 ? `${g.day}日目の朝。畑が${fmt(k)}株ぶん広がった` : g.day === GIFT_DAYS + 1 && !g.st.night ? 'あいた土は、もう自分で種をまこう(右クリック)' : `${g.day}日目の朝`);
}

addEventListener('resize', resize);
addEventListener('keydown', (e) => {
  if (e.code === 'Tab') { if (ui.paused || ui.inHut) return; e.preventDefault(); if (!e.repeat && !fading) tree(!ui.shop); return; }
  if (e.code === 'Escape' && ui.shop && !ui.inHut) return tree(false);
  if (e.code === 'Escape' && ui.inHut && !fading) return ui.paused ? undefined : pause();
  if (ui.paused || ui.shop || ui.inHut || fading) return;
  if (e.code === 'KeyE' && atDoor() && g.phase === 'dusk') { if (!e.repeat) void goHome(); return; }
  key.add(e.code); if (e.code === 'Space') e.preventDefault();
  if (e.code === 'Digit1') setTool(0); if (e.code === 'Digit2') setTool(1); if (e.code === 'Digit3') setTool(2); if (e.code === 'KeyE') cycle(1); if (e.code === 'KeyQ') cycle(-1);
});
addEventListener('keyup', (e) => key.delete(e.code));
addEventListener('blur', () => { key.clear(); lmb = rmb = false; });
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) free = false; else if (playing && !ui.shop && !ui.inHut && !fading && !free) pause(); });
document.addEventListener('pointerlockerror', () => { free = true; });
document.addEventListener('visibilitychange', () => { snd.hold(document.hidden); if (document.hidden) save(); });
addEventListener('pagehide', save);
canvas.addEventListener('mousedown', (e) => { if (ui.paused || ui.shop || ui.inHut || fading) return; if (!document.pointerLockElement && !free) lock(); if (e.button === 0) { lmb = true; tugT = Math.min(tugT, 0.05); press = true; } if (e.button === 2) rmb = true; });
addEventListener('mouseup', (e) => { if (e.button === 0) lmb = false; if (e.button === 2) rmb = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('mousemove', (e) => { mouseX = (e.clientX / innerWidth) * 2 - 1; mouseY = (e.clientY / innerHeight) * 2 - 1; if (ui.paused || ui.shop || ui.inHut || fading || !(document.pointerLockElement || free)) return; look(e.movementX, e.movementY); });
addEventListener('wheel', (e) => { if (!ui.paused && !ui.shop && !ui.inHut) cycle(e.deltaY > 0 ? 1 : -1); }, { passive: true });
let press = false;
function look(dx: number, dy: number) { const s = 0.0021 * g.opt.sens; dx = Math.max(-250, Math.min(250, dx)); yaw -= dx * s; pitch = Math.max(-1.45, Math.min(1.35, pitch - dy * s)); mx += dx; my += dy; }
function cycle(d: number) { const own = CROPS.map((_, i) => i).filter((i) => g.has(i)); if (own.length < 2) return; g.seed = own[(own.indexOf(g.seed) + d + own.length) % own.length]; snd.sfx('hover', 0.5); ui.bars(); }
function pause() { ui.menu(true); lmb = rmb = false; key.clear(); save(); }
function save() { if (!wiped) g.save(); }

const atDoor = () => Math.hypot(pos.x - DOOR.x, pos.z - DOOR.z) < 2.3;
/** 朝のコーヒーの速さ */
const pep = () => (g.st.pep && g.morning ? 1.4 : 1);
/** 1株を抜く。to: 0 その場に散らす / 1 まっすぐかごへ */
function pluck(i: number, to: 0 | 1, vx: number, vy: number, vz: number, byTool = false) {
  const st = g.st, c = g.crop[i], x = cx(i), z = cz(i), n = Math.random() < st.dbl ? 2 : 1; g.clear(i); crops.remove(i); g.picked += n; g.rec.got[c] += n;
  if (byTool && Math.random() < st.replant) { g.plant(i, g.seed); crops.add(i, g); }
  if (st.gold && Math.random() < st.gold * (st.dawn && g.morning ? 4 : 1)) { const v = g.goldValue(c); g.gain(v); g.rec.gold++; ui.earn(v); ui.toast(`金の${CROPS[c].name}! +${fmt(v)}`); snd.sfx('fanfare', 0.4, 1.25); items.burst(1, x, 0.5, z, 14, 1.6); }
  items.spawn(c, x, 0.25, z, vx, vy, vz, to, n); items.burst(0, x, 0.08, z, to ? (byTool ? 2 : 9) : 3, to ? 1 : 1.5);
}
function move(dt: number) {
  const f = (key.has('KeyW') || key.has('ArrowUp') ? 1 : 0) - (key.has('KeyS') || key.has('ArrowDown') ? 1 : 0), s = (key.has('KeyD') || key.has('ArrowRight') ? 1 : 0) - (key.has('KeyA') || key.has('ArrowLeft') ? 1 : 0), run = key.has('ShiftLeft') || key.has('ShiftRight') ? 1.55 : 1;
  const l = Math.hypot(f, s) || 1, sp = g.st.speed * run * pep(), tx = ((-Math.sin(yaw) * f + Math.cos(yaw) * s) / l) * sp, tz = ((-Math.cos(yaw) * f - Math.sin(yaw) * s) / l) * sp, k = 1 - Math.exp(-dt * 11);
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
  if (g.phase === 'hut') { hut.update(dt, mouseX, mouseY); ui.update(dt); snd.vacuum(false); snd.update(dt); return; }
  const idle = ui.paused || ui.shop || fading; if (ui.shop) { ui.update(dt); snd.vacuum(false); snd.update(dt); return; }
  g.now += dt; U.time.value = g.now; const st = g.st, fast = pep();
  // 時計。いちばん最初の1本を抜くまでは進まない
  if (!idle && (g.day > 1 || g.picked > 0)) { g.clock += dt; if (g.phase === 'day' && g.clock >= st.day) { g.phase = 'dusk'; snd.sfx('fanfare', 0.35, 0.7); ui.toast(st.over ? `日が暮れた。あと${st.over}秒は収穫できる` : '日が暮れた。売ってから小屋へ帰ろう'); } }
  const work = g.working && !idle;
  if (!idle) move(dt); else vel.multiplyScalar(0.8);
  const v = Math.min(1, Math.hypot(vel.x, vel.z) / 5); punch = Math.max(0, punch - dt * 6);
  cam.position.set(pos.x, pos.y + 1.62 + bob - Math.abs(Math.sin(walk)) * 0.045 * v, pos.z); cam.rotation.set(pitch - Math.sin(punch * Math.PI) * 0.014, yaw, Math.sin(walk) * 0.004 * v);
  cam.getWorldDirection(fwd); q.set(fwd.x, 0, fwd.z).normalize();
  const eye = cam.position, max = g.tool === 1 ? 2.9 : 3.3; let dist = fwd.y < -0.03 ? ((eye.y - 0.22) / -fwd.y) * Math.hypot(fwd.x, fwd.z) : 99; const far = dist > max + 1; dist = Math.max(0.55, Math.min(max, dist)); aim.set(eye.x + q.x * dist, 0, eye.z + q.z * dist);

  // 手: ねらった1株を引っぱる
  let t = -1, bd = 9; if (work && g.tool === 0 && !far) g.near(aim.x, aim.z, 0.5, (i, d) => { if (g.ripe(i) && d < bd) { bd = d; t = i; } });
  if (t !== target) { if (target >= 0) crops.pull(target, 0, 0, 0); target = t; tugAnim = 0; }
  tugT -= dt; tugAnim = Math.max(0, tugAnim - dt * 4.5);
  if (target >= 0) {
    const need = CROPS[g.crop[target]].tug;
    if ((press || (lmb && st.hold)) && tugT <= 0) {
      tugT = st.tugT / fast; tugAnim = 1; punch = 1; g.tug[target] += st.pull; held.kick(0.6); snd.sfx('cut', 0.55, 0.9 + Math.random() * 0.3); items.burst(0, cx(target), 0.06, cz(target), 3, 0.6);
      if (g.tug[target] >= need) { const more: [number, number][] = [], x0 = cx(target), z0 = cz(target), chain = Math.random() < st.chain; pluck(target, g.bagCount >= st.bag ? 0 : 1, -q.x * 0.6, 4.6, -q.z * 0.6); if (st.handN || chain) g.near(x0, z0, 0.85, (i, d) => { if (g.ripe(i)) more.push([d, i]); }); more.sort((a, b) => a[0] - b[0]).slice(0, chain ? 12 : st.handN).forEach(([, i]) => pluck(i, 0, -q.x + Math.random() - 0.5, 4 + Math.random() * 1.5, -q.z + Math.random() - 0.5)); if (chain && more.length) snd.sfx('poof', 0.6); snd.sfx('pop', 0.9, 0.85 + Math.random() * 0.35); held.kick(1); target = -1; tugT = 0.12; }
    }
    if (target >= 0) { const k = g.tug[target] / need; crops.pull(target, k * 0.2 + Math.sin(tugAnim * Math.PI) * 0.07, tugAnim * 0.55 + 0.02, 0.35); }
  }
  // フォーク: 前の四角い範囲をまとめて掘り起こす
  if (g.tool === 1 && work && swing <= 0 && (lmb || press)) { swing = 1e-6; dug = 0; snd.sfx('wind', 0.5, 1.5); }
  if (swing > 0) {
    swing += (dt / st.forkT) * fast;
    if (dug === 0 && swing > 0.4) { dug = 1; dig(0); }
    if (dug === 1 && st.twice && swing > 0.62) { dug = 2; dig(st.forkD); }
    if (swing >= 1) swing = 0;
  }
  const suck = g.tool === 2 && work && lmb && g.bagCount < st.bag; snd.vacuum(suck); if (suck || shaken.size) vacuum(dt * fast, suck);
  press = false;
  // 種まき
  sowT -= dt; if (work && (rmb || key.has('KeyF')) && sowT <= 0) {
    sowT = 0.09; const o = fwd.y < -0.03 ? Math.min(5, ((eye.y - 0.1) / -fwd.y) * Math.hypot(fwd.x, fwd.z)) : 3, sx = eye.x + q.x * o, sz = eye.z + q.z * o; let n = 0;
    g.near(sx, sz, Math.max(0.36, st.sow), (i) => { if (g.crop[i] < 0) { g.plant(i, g.seed); crops.add(i, g); n++; sown++; if (n < 30) items.burst(0, cx(i), 0.05, cz(i), 1, 0.4); } }); if (n) snd.sfx('hover', 0.7, 0.6 + Math.random() * 0.2);
  }
  if (g.phase === 'day' && !idle) autoT = Math.min(st.auto, autoT + st.auto * dt); while (autoT >= 1) { autoT--; const i = g.nextEmpty(); if (i < 0) { autoT = 0; break; } g.plant(i, g.seed); crops.add(i, g); }
  // 売り場に近づくと、かごの中身が次々に飛んでいく
  const near = Math.hypot(pos.x - STALL.x, pos.z - STALL.z) < st.stall, n = g.bagCount; sellT -= dt; if (near && n && !selling) { selling = true; full = n >= st.bag; if (full && st.bulk) ui.toast(`満タン売り! +${Math.round(st.bulk * 100)}%`); } if (!near || !n) selling = false;
  if (near && n > 0 && sellT <= 0) { sellT = 0.045; const c = g.bag.findIndex((b) => b > 0), k = Math.min(g.bag[c], Math.max(1, Math.ceil(n / 26))); g.bag[c] -= k; const h = held.root.localToWorld(new THREE.Vector3(-0.4, -0.35, -0.8)); items.spawn(c, h.x, h.y, h.z, 0, 0, 0, 2, k); }
  bagWarn -= dt;
  items.update(dt, eye, st.reach, (c, m) => { const room = st.bag - g.bagCount; if (!m) return room > 0 ? 0 : -1; const k = Math.min(room, m); if (k > 0) { g.bag[c] += k; held.kick(0.5); snd.sfx('pop', 0.35, 1.3 + Math.random() * 0.4); } return k; },
    (c, m) => { g.rec.sold[c] += m; g.sold += m; const v2 = g.value(c, full) * m; g.gain(v2); ui.earn(v2); snd.sfx('coin', 0.5, 0.95 + Math.random() * 0.25); items.burst(1, TABLE.x, TABLE.y + 0.15, TABLE.z, 1 + (m > 3 ? 1 : 0), 1); }, suck ? inCone : undefined);
  if (!near && g.bagCount >= st.bag && bagWarn <= 0 && !idle) { bagWarn = 9; ui.toast('かごがいっぱい。売り場へ持っていこう'); }
  world.update(dt, pos, stage(g.clock / st.day, Math.max(0, g.clock - st.day))); held.update(dt, g, walk * v + 0.0001, mx / Math.max(dt, 0.004) / 60, my / Math.max(dt, 0.004) / 60, swing, suck); mx = my = 0;
  hints(near, far); ui.update(dt); snd.update(dt);
  if ((saveT += dt) > 6) { saveT = 0; save(); }
}
function dig(ahead: number) {
  const st = g.st, reach = Math.hypot(aim.x - pos.x, aim.z - pos.z), c0 = Math.max(0.75, Math.min(2.5, reach)) + ahead, mid = new THREE.Vector3(pos.x + q.x * c0, 0, pos.z + q.z * c0), hit: number[] = [];
  g.near(mid.x, mid.z, Math.hypot(st.forkW, st.forkD) / 2 + 0.2, (i) => { const dx = cx(i) - mid.x, dz = cz(i) - mid.z, al = dx * q.x + dz * q.z, sd = dx * q.z - dz * q.x; if (Math.abs(al) <= st.forkD / 2 + 0.12 && Math.abs(sd) <= st.forkW / 2 + 0.12 && g.ripe(i)) hit.push(i); });
  punch = 1; if (!hit.length) { snd.sfx('cut', 0.5, 0.7); if (mid.z < FRONT + 0.4) items.burst(0, mid.x, 0.05, mid.z, 5, 0.7); return; }
  for (const i of hit) { const up = 4.2 + Math.random() * 2.6; pluck(i, 0, -q.x * (0.5 + Math.random() * 0.9) + (Math.random() - 0.5) * 1.7, up, -q.z * (0.5 + Math.random() * 0.9) + (Math.random() - 0.5) * 1.7, true); }
  snd.sfx('poof', 0.75, 0.9 + Math.random() * 0.2); snd.sfx('cut', 0.8, 0.75); for (let k = 0; k < Math.min(5, hit.length); k++) setTimeout(() => snd.sfx('pop', 0.55, 0.8 + k * 0.12), 40 + k * 45);
}
/** 吸引機の届く範囲 */
const inCone = (x: number, z: number, extra = 1.5) => { const dx = x - pos.x, dz = z - pos.z, d = Math.hypot(dx, dz); return d < g.st.vacL + extra && (g.st.storm > 0 || d < 0.7 || (-dx * Math.sin(yaw) - dz * Math.cos(yaw)) / d > Math.cos(g.st.vacA)); };
let shaken = new Set<number>();
function vacuum(dt: number, on: boolean) {
  const st = g.st, now = new Set<number>(); let room = st.bag - g.bagCount, n = 0;
  if (on) g.near(pos.x, pos.z, st.vacL, (i) => {
    if (!g.ripe(i) || !inCone(cx(i), cz(i), 0)) return; const need = CROPS[g.crop[i]].tug; g.tug[i] += st.vacP * dt * (0.7 + Math.random() * 0.6);
    if (g.tug[i] >= need && room > 0) { room--; n++; pluck(i, 1, (Math.random() - 0.5) * 2, 2.5 + Math.random() * 2, (Math.random() - 0.5) * 2, true); } else { now.add(i); crops.pull(i, Math.min(1, g.tug[i] / need) * 0.22, 0.6, 0.12); }
  });
  for (const i of shaken) if (!now.has(i)) crops.pull(i, 0, 0, 0); shaken = now; if (n) { snd.sfx('pop', 0.55, 0.8 + Math.random() * 0.5); held.kick(0.4); }
}
function hints(near: boolean, far: boolean) {
  const st = g.st, busy = target >= 0 ? g.tug[target] / CROPS[g.crop[target]].tug : 0, on = !ui.paused && !ui.shop && !fading, door = atDoor(); let t = '';
  if (on) {
    if (door && g.phase === 'dusk') t = `<kbd>E</kbd>小屋に入る${g.bagCount ? `(かごに${fmt(g.bagCount)}個のこっている)` : ''}`;
    else if (door && g.clock > 12) t = '日が暮れたら、小屋で強化できる';
    else if (target >= 0 && g.picked < 12) t = `<kbd>左クリック</kbd>${st.hold ? '長押しで' : 'くり返して'}引っこ抜く`;
    else if (!far && target < 0 && g.sold > 0 && g.working) { let e = false; g.near(aim.x, aim.z, 0.3, (i) => { if (g.crop[i] < 0) e = true; }); if (e && !lmb && sown < 60 && st.auto < 3) t = `<kbd>右クリック</kbd>${CROPS[g.seed].name}をまく`; }
    else if (!g.working && lmb && far === false) t = '今日の収穫はここまで';
  }
  ui.aim(busy, t); let s = '';
  if (g.phase === 'dusk') s = g.bagCount ? '<b>残りを売る</b>日が暮れても、売り場は開いている' : '<b>小屋へ帰る</b>青い屋根の小屋で強くなろう';
  else if (g.sold === 0) s = g.bagCount >= 5 || (g.bagCount > 0 && near) ? '<b>右の売り場へ運ぶ</b>しましまの屋根が目印' : `<b>にんじんを引っこ抜く</b>${Math.min(5, g.picked)} / 5`;
  else s = `<b>今日の売り上げ ${fmt(g.rec.coins)}</b>${g.best ? (g.rec.coins > g.best ? '最高記録を更新中!' : `最高記録 ${fmt(g.best)}`) : '日が暮れるまで、どんどん売ろう'}`;
  ui.goal(ui.paused ? '' : s);
  // 行き先の目印(売り場か小屋)
  const home = g.phase === 'dusk' && !g.bagCount, to = home ? DOOR : STALL, m = Math.hypot(pos.x - to.x, pos.z - to.z), want = on && (home ? !door : !near && m > 5 && g.bagCount > 0 && (g.phase === 'dusk' || g.bagCount >= st.bag * 0.9 || (g.sold === 0 && g.bagCount >= 5)));
  if (want) { q.set(home ? DOOR.x - 0.5 : 7.4, home ? 3.4 : 3.6, home ? DOOR.z - 0.9 : STALL.z).project(cam); const back = q.z > 1, sx = back ? (q.x > 0 ? -1 : 1) : Math.max(-1, Math.min(1, q.x)); ui.way(home ? '小屋' : '売り場', Math.max(80, Math.min(innerWidth - 80, (sx * 0.5 + 0.5) * innerWidth)), back ? innerHeight * 0.42 : Math.max(innerHeight * 0.24, Math.min(innerHeight * 0.75, (-q.y * 0.5 + 0.5) * innerHeight)), m); } else ui.way('');
}
options();
const draw = () => (g.phase === 'hut' ? r.render(hut.scene, hut.cam) : r.render(world.scene, cam));
let last = performance.now();
// 重いときは自動で軽くする(解像度 → 作物の影 → さらに解像度)
let slow = 0;
const frame = (now: number) => {
  const raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now; step(dt); draw();
  if (!ui.paused && !ui.shop && g.phase !== 'hut' && raw < 0.5) { slow = Math.max(0, slow + (raw > 1 / 38 ? raw : -raw * 2)); if (slow > 2.5 && low < 3) { slow = 0; low++; options(); } }
};
if (test) Object.assign(window, { K: { CROPS, NODE, g, ui, step, items, crops, world, hut, pos, own: (...l: string[]) => { for (const k of l) g.own.add(k); g.refresh(); ui.bars(); }, grow: () => { for (const i of g.cells()) { if (g.crop[i] < 0) g.crop[i] = g.seed; g.plant(i, g.crop[i], 1.3); crops.add(i, g); } field = g.st.n; world.setField(field, true); }, look: (y: number, p: number) => { yaw = y; pitch = p; }, lmb: (v: boolean) => { lmb = v; if (v) press = true; }, rmb: (v: boolean) => { rmb = v; }, key, setTool, render: draw, info: () => r.info.render, cam, st: () => ({ target, swing, yaw, pitch }), play: () => { playing = true; ui.menu(false); }, tree, goHome, sleep, MAXN, FIELD } });
else r.setAnimationLoop(frame);
