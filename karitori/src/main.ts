import * as THREE from 'three';
import './style.css';
import { loadAssets } from './assets';
import { Sound } from './audio';
import { Belts, TOP } from './belts';
import { CropView } from './crops';
import { CROPS, FIELD, FRONT, GIFT_DAYS, HOLES, MAXN, NODE, PIT, fmt, type Node } from './data';
import { U } from './foliage';
import { Hut } from './hut';
import { Items, toss, type Hooks } from './items';
import { stage } from './sky';
import { Game, cx, cz } from './state';
import { UI } from './ui';
import { Held } from './view';
import { CENTER, DOOR, ROAM, SOLID, World, height } from './world';

const test = new URLSearchParams(location.search).has('test');
const canvas = document.querySelector<HTMLCanvasElement>('#view')!, load = document.createElement('div');
load.id = 'load'; load.innerHTML = '<b>畑のしたくをしています</b><u><s></s></u>'; document.body.append(load);
const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.02;
const cam = new THREE.PerspectiveCamera(72, 1, 0.05, 420); cam.rotation.order = 'YXZ';

await Promise.all(['40px Dela', '800 40px Tektur', '700 16px Mplus'].map((f) => document.fonts.load(f, '畑').catch(() => 0)));
const a = await loadAssets((k) => { load.querySelector('s')!.style.width = k * 100 + '%'; });
const g = new Game(), snd = new Sound(), world = new World(a), crops = new CropView(a), items = new Items(a, crops), belts = new Belts(a), held = new Held(a), hut = new Hut(a);
const first = !g.load(); if (first) g.fresh();
world.scene.add(crops.group, items.group, belts.group, cam); cam.add(held.root); g.lay(); world.setField(g.grown, true); layBelts(); items.setCrates(crateN(), g.boxes);
function layBelts() { belts.lay(g.st); belts.look(HOLES[g.opt.hole]?.id ?? 'well'); world.setPit(belts.cut); }
function crateN() { return g.st.crate ? g.st.crates : 0; }
for (const i of g.cells()) crops.add(i, g);

const pos = new THREE.Vector3(-0.9, 0, 1.5), vel = new THREE.Vector3(), key = new Set<string>(), fwd = new THREE.Vector3(), aim = new THREE.Vector3(), q = new THREE.Vector3();
let yaw = 0.02, pitch = -0.2, air = 0, walk = 0, bob = 0, mx = 0, my = 0, lmb = false, rmb = false, free = false, playing = false;
let target = -1, tugT = 0, tugAnim = 0, swing = 0, dug = 0, fading = false, mouseX = 0, mouseY = 0, sowT = 0, autoT = 0, throwT = 0, pulling = false, blowing = false, landT = 0, blowN = 0, saveT = 0, punch = 0, bagWarn = 0, sown = 0;

const ui = new UI(g, {
  start: () => { void snd.unlock(); playing = true; preview = false; ui.menu(false); if (ui.inHut) return; if (g.phase === 'hut') { ui.hut(true); ui.report(); snd.play('night'); } else { snd.play('day1'); lock(); } }, sleep,
  buy: (n) => { const ok = g.buy(n); snd.sfx(ok ? 'buy' : 'error', ok ? 0.8 : 0.4); if (ok) bought(n); return ok; }, opt: options, hover: () => snd.sfx('hover', 0.35),
  hole: () => { layBelts(); save(); preview = g.phase !== 'hut'; },
  wipe: () => { wiped = true; Game.wipe(); location.reload(); },
}, crops.icons(r));
ui.left = () => items.left + g.bagCount; let wiped = false, low = 0;
ui.menu(true, first); load.remove();

function options() { r.setPixelRatio(Math.min(devicePixelRatio, 2) * Math.min(1, g.opt.quality) * (g.opt.quality > 1 ? 1 : 0.9) * [1, 0.8, 0.8, 0.6][low]); crops.shadows(low < 2 && g.opt.quality >= 1); snd.setVol(g.opt.se, g.opt.bgm); resize(); }
function resize() { r.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); hut.cam.aspect = cam.aspect; hut.cam.updateProjectionMatrix(); }
function lock() { free = false; try { const p = canvas.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => { free = true; }); } catch { free = true; } }
function setTool(t: 0 | 1 | 2) { if ((t === 1 && !g.st.fork) || (t === 2 && !g.st.vac)) return; if (g.tool !== t) { g.tool = t; swing = 0; snd.sfx('click', 0.5); ui.bars(); } }
function bought(n: Node) {
  if (n.fx.fork) g.tool = 1; if (n.fx.vac) g.tool = 2; if (/^c\d$/.test(n.id)) g.seed = +n.id[1];
  if (n.fx.fork || n.fx.vac || n.fx.field || /^c\d$/.test(n.id)) snd.sfx('fanfare', 0.5);
  ui.bars(); save();
}
const wait = (s: number) => new Promise((f) => setTimeout(f, test ? 0 : s * 1000));
/** 小屋に入って、一日を終える */
async function goHome() {
  if (fading || g.phase !== 'dusk') return; letGo(false); fading = true; snd.sfx('door', 0.8); ui.fade(true); lmb = rmb = false; key.clear(); await wait(0.38);
  const top = g.enter(); ui.hut(true); document.exitPointerLock?.(); swing = 0; ui.report(top); save(); snd.play('night'); ui.fade(false); fading = false; if (top) snd.sfx('fanfare', 0.45);
}
/** 寝て、次の日の朝にする */
async function sleep() {
  if (fading || g.phase !== 'hut') return; fading = true; snd.sfx('click', 0.6); lock(); ui.fade(true); await wait(0.45);
  // 広げた畑は、選んでいる種が植わった状態で始まる
  g.lay(); const n = g.st.n, k = n ** 2 - g.grown ** 2; if (k > 0) for (const i of g.cells()) if (!g.active(i, g.grown)) g.crop[i] = g.seed;
  let left = CROPS.map(() => 0); if (g.st.line) { left = items.loose(); for (const b of items.boxes()) b.forEach((v, c) => { left[c] += v; }); items.sweep(); }
  const { late, night, nightN } = g.sleep(left); g.grown = n; items.setCrates(crateN(), [], true); world.setField(n, true); layBelts(); for (let i = 0; i < MAXN * MAXN; i++) if (g.crop[i] >= 0 && g.active(i)) crops.add(i, g); else crops.remove(i);
  pos.set(DOOR.x + 0.9, 0, DOOR.z + 0.2); vel.set(0, 0, 0); yaw = -0.98; pitch = -0.08; autoT = 0; ui.hut(false); ui.bars(); save(); await wait(0.25); ui.fade(false); fading = false; snd.play(g.day % 2 ? 'day1' : 'day2'); snd.sfx('rooster', 0.35);
  ui.toast(night ? `${g.day}日目の朝。夜のあいだに${fmt(nightN)}個が穴へ入って、${fmt(night)}コイン` : late >= 1 ? `${g.day}日目の朝。後払いで${fmt(late)}コイン届いた` : k > 0 ? `${g.day}日目の朝。畑が${fmt(k)}株ぶん広がった` : g.day === GIFT_DAYS + 1 && !g.st.night ? 'あいた土は、もう自分で種をまこう(右クリック)' : `${g.day}日目の朝`);
}

addEventListener('resize', resize);
addEventListener('keydown', (e) => {
  if (e.code === 'Tab' && !ui.paused && !ui.inHut) return e.preventDefault();
  if (e.code === 'Space' && ui.shop && !ui.paused && !fading) { e.preventDefault(); if (!e.repeat) void sleep(); return; }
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
let press = false, look0 = 99, preview = false;
function look(dx: number, dy: number) { const s = 0.0021 * g.opt.sens; dx = Math.max(-250, Math.min(250, dx)); yaw -= dx * s; pitch = Math.max(-1.45, Math.min(1.35, pitch - dy * s)); mx += dx; my += dy; }
function cycle(d: number) { const own = CROPS.map((_, i) => i).filter((i) => g.has(i)); if (own.length < 2) return; g.seed = own[(own.indexOf(g.seed) + d + own.length) % own.length]; snd.sfx('hover', 0.5); ui.bars(); }
function pause() { letGo(false); ui.menu(true); lmb = rmb = false; key.clear(); save(); }
function save() { if (!wiped) g.save(items.loose(), items.boxes()); }

const atDoor = () => Math.hypot(pos.x - DOOR.x, pos.z - DOOR.z) < 2.3;
/** 朝のコーヒーの速さ */
const pep = () => (g.st.pep && g.morning ? 1.4 : 1);
/** 1株を抜く。to: 0 その場に落とす(ころころを買えば、近くのレールへ飛ぶ) / 1 吸引機へ */
function pluck(i: number, to: 0 | 1, vx: number, vy: number, vz: number, byTool = false) {
  const st = g.st, c = g.crop[i], x = cx(i), z = cz(i), n = Math.random() < st.dbl ? 2 : 1; g.clear(i); crops.remove(i); g.picked += n; g.rec.got[c] += n;
  if (byTool && Math.random() < st.replant) { g.plant(i, g.seed); crops.add(i, g); }
  if (st.gold && Math.random() < st.gold * (st.dawn && g.morning ? 4 : 1)) { const v = g.goldValue(c); g.gain(v); g.rec.gold++; ui.earn(v); ui.toast(`金の${CROPS[c].name}! +${fmt(v)}`); snd.sfx('fanfare', 0.4, 1.25); items.burst(1, x, 0.5, z, 14, 1.6); }
  const b = to === 0 && st.hop ? belts.near(x, z, st.hop) : null; q2.set(x, 0.25, z);
  if (b) items.spawn(c, x, 0.25, z, toss(q2, b.x + (Math.random() - 0.5) * 0.4, 0.35, b.z + (Math.random() - 0.5) * 0.4, 0.5 + b.d * 0.09 + Math.random() * 0.12), 0, n, true); else items.spawn(c, x, 0.25, z, q2.set(vx, vy, vz), to, n);
  items.burst(0, x, 0.08, z, to ? (byTool ? 2 : 9) : 3, to ? 1 : 1.5);
}
const q2 = new THREE.Vector3(), hand = new THREE.Vector3(), hold = new THREE.Vector3(), was = new THREE.Vector3(), drift = new THREE.Vector3(), jit = (k: number) => (Math.random() - 0.5) * k;
/** つかんでいる物を離す。toss が真なら、ねらった穴やレールへ放りこむ */
function letGo(aimed: boolean) {
  if (!items.grabbing) return; const to = aimed ? aimSpot(cam.position, look0) : null, big = !!items.box, v = drift.clone(); v.y = Math.max(-1, Math.min(3, v.y)); const k = Math.min(1, (3.2 + g.st.thr * 0.5) / Math.max(0.1, Math.hypot(v.x, v.z))); v.x *= k; v.z *= k;
  items.release(to && { ...to, y: to.pit ? 0 : to.y }, v); throwT = 0.15; snd.sfx('wind', to ? 0.5 : 0.2, big ? 0.8 : 1.4); held.play(to ? 'punch' : 'put', 2.4, 0.12);
}
/** 吸引機の中身を、穴やベルトへ吹き出す */
function spit(dt: number, x: number, z: number, y: number) {
  const n = g.bagCount; if (!n) return; blowN += Math.max(14, g.st.bag * 0.7) * g.st.blow * dt; throwT = 0.1;
  for (let k = 0; k < 2 && blowN >= 1; k++) { const c = g.bag.findIndex((b) => b > 0); if (c < 0) break; const m = Math.min(g.bag[c], Math.ceil(blowN / 2)); blowN -= m; g.bag[c] -= m; hand.set(0.3, -0.24, -1.2).applyMatrix4(cam.matrixWorld); const d = Math.hypot(x - hand.x, z - hand.z); items.spawn(c, hand.x, hand.y, hand.z, toss(hand, x + jit(0.9), y, z + jit(0.9), 0.24 + d * 0.045), 0, m, true); }
  snd.sfx('pop', 0.35, 1 + Math.random() * 0.4); held.kick(0.3);
}
/** 穴に入ったときの、音とコイン */
function cheer(v: number, n: number) { ui.earn(v); belts.eat(); snd.sfx('coin', 0.5, 0.95 + g.combo * 0.25 + Math.random() * 0.15); items.burst(1, PIT.x + jit(0.8), 0.45, PIT.z + jit(0.8), Math.min(12, 1 + Math.ceil(Math.log2(n + 1))), 1.3); }
const hooks: Hooks = {
  take: (c, m) => { const free = g.st.bag - g.bagCount; if (!m) return free > 0 ? 0 : -1; const k = Math.min(free, m); if (k > 0) { g.bag[c] += k; held.kick(0.5); snd.sfx('pop', 0.35, 1.3 + Math.random() * 0.4); } return Math.max(0, k); },
  pit: (c, n, rail) => { cheer(g.drop(c, n, rail), n); },
  crate: (bag, full, rail) => { let v = 0, n = 0; bag.forEach((b, c) => { if (b) { v += g.drop(c, b, rail); n += b; } }); if (!n) return; cheer(v, n); snd.sfx('poof', 0.7, 0.8); if (full && g.st.bulk) { const e = v * g.st.bulk; g.gain(e); ui.earn(e); ui.toast(`満タン! +${fmt(e)}`); snd.sfx('coin', 0.7, 0.8); items.burst(1, PIT.x, 0.4, PIT.z, 10, 1.6); } },
  boxed: () => snd.sfx('pop', 0.3, 1.2 + Math.random() * 0.4),
  land: (big) => { if (landT > 0) return; landT = 0.06; snd.sfx('cut', big ? 0.5 : 0.22, big ? 0.55 : 0.8 + Math.random() * 0.2); },
};
function move(dt: number) {
  const f = (key.has('KeyW') || key.has('ArrowUp') ? 1 : 0) - (key.has('KeyS') || key.has('ArrowDown') ? 1 : 0), s = (key.has('KeyD') || key.has('ArrowRight') ? 1 : 0) - (key.has('KeyA') || key.has('ArrowLeft') ? 1 : 0), run = key.has('ShiftLeft') || key.has('ShiftRight') ? 1.55 : 1;
  const l = Math.hypot(f, s) || 1, sp = g.st.speed * run * pep(), tx = ((-Math.sin(yaw) * f + Math.cos(yaw) * s) / l) * sp, tz = ((-Math.cos(yaw) * f - Math.sin(yaw) * s) / l) * sp, k = 1 - Math.exp(-dt * 11);
  vel.x += (tx * (f || s ? 1 : 0) - vel.x) * k; vel.z += (tz * (f || s ? 1 : 0) - vel.z) * k;
  const ox = pos.x, oz = pos.z; pos.x += vel.x * dt; pos.z += vel.z * dt;
  // 柵・小屋・歩ける範囲
  const X = U.field.value.x + 0.85, back = -2 - U.field.value.y - 0.85, m = 0.28;
  for (const e of [-X, X]) if (pos.z < FRONT + 0.6 && pos.z > back && Math.abs(pos.x - e) < m) pos.x = e + (ox < e ? -m : m);
  if (Math.abs(pos.x) < X && Math.abs(pos.z - back) < m) pos.z = back + (oz < back ? -m : m);
  for (const [x, z, rr] of SOLID) { const d = Math.hypot(pos.x - x, pos.z - z); if (d < rr) { pos.x = x + ((pos.x - x) / d) * rr; pos.z = z + ((pos.z - z) / d) * rr; } }
  const d = Math.hypot(pos.x - CENTER.x, pos.z - CENTER.z); if (d > ROAM) { pos.x = CENTER.x + ((pos.x - CENTER.x) / d) * ROAM; pos.z = CENTER.z + ((pos.z - CENTER.z) / d) * ROAM; }
  // 穴には落ちない。ベルトには乗れて、運ばれる
  { const R = PIT.r * g.st.mouth * 1.42 + 0.16, ax = pos.x - PIT.x, az = pos.z - PIT.z, e = Math.hypot(ax, az) || 1; if (e < R) { pos.x = PIT.x + (ax / e) * R; pos.z = PIT.z + (az / e) * R; } }
  const on = belts.at(pos.x, pos.z), gy = on >= 0 ? TOP : height(pos.x, pos.z); if (on >= 0 && pos.y <= TOP + 0.05) { const l = belts.lines[on]; pos.x += l.dx * g.st.beltV * dt; pos.z += l.dz * g.st.beltV * dt; }
  if (key.has('Space') && pos.y <= gy + 0.02) air = 5.4; air -= 15 * dt; pos.y += air * dt; if (pos.y <= gy) { if (air < -4) bob = -0.09; pos.y = gy - pos.y > 0.02 && on >= 0 ? Math.min(gy, pos.y + dt * 3) : gy; air = 0; }
  const v = Math.hypot(vel.x, vel.z); if (pos.y <= gy + 0.01) walk += v * dt * 2.1; bob += -bob * Math.min(1, dt * 9);
}
function step(dt: number) {
  if (g.phase === 'hut') { hut.update(dt, mouseX, mouseY); ui.update(dt); snd.vacuum(false); snd.update(dt); return; }
  const idle = ui.paused || fading;
  g.now += dt; U.time.value = g.now; const st = g.st, fast = pep(); landT -= dt; if (!idle && (g.streakT -= dt) < 0) g.streak = Math.max(0, g.streak - dt * 25);
  // 時計。いちばん最初の1本を抜くまでは進まない
  if (!idle && (g.day > 1 || g.picked > 0)) { g.clock += dt; if (g.phase === 'day' && g.clock >= st.day) { g.phase = 'dusk'; snd.sfx('fanfare', 0.35, 0.7); ui.toast(st.over ? `日が暮れた。あと${st.over}秒は収穫できる` : '日が暮れた。小屋へ帰ろう'); } }
  const work = g.working && !idle;
  if (!idle) move(dt); else vel.multiplyScalar(0.8);
  const v = Math.min(1, Math.hypot(vel.x, vel.z) / 5); punch = Math.max(0, punch - dt * 6);
  cam.position.set(pos.x, pos.y + 1.62 + bob - Math.abs(Math.sin(walk)) * 0.045 * v, pos.z); cam.rotation.set(pitch - Math.sin(punch * Math.PI) * 0.014, yaw, Math.sin(walk) * 0.004 * v);
  cam.getWorldDirection(fwd); q.set(fwd.x, 0, fwd.z).normalize();
  const eye = cam.position, max = g.tool === 1 ? 2.9 : 3.3; let dist = fwd.y < -0.03 ? ((eye.y - 0.22) / -fwd.y) * Math.hypot(fwd.x, fwd.z) : 99; const far = dist > max + 1; look0 = dist; dist = Math.max(0.55, Math.min(max, dist)); aim.set(eye.x + q.x * dist, 0, eye.z + q.z * dist);
  // つかんでいる物は、目の前について来る。急に向きを変えると、少し振られる
  const arm = items.box ? 1.25 : 0.82, sx0 = items.box ? 0 : 0.1; was.copy(hold); hold.set(eye.x + fwd.x * arm + Math.cos(yaw) * sx0, Math.max(0.35, eye.y + fwd.y * arm - 0.27), eye.z + fwd.z * arm - Math.sin(yaw) * sx0); if (dt > 0) { was.subVectors(hold, was).divideScalar(dt); if (was.length() < 40) drift.lerp(was, Math.min(1, dt * 14)); }
  const spot = idle ? null : aimSpot(eye, look0), toPit = spot?.pit ?? false, tank = g.tool === 2 && lmb && !!spot && g.bagCount > 0 && !items.grabbing;
  // 吹き出しはじめたら、離すか空になるまで続ける。畑の中のレールでは、まわりに抜ける株があれば吸うほうを先に
  let busyRow = false; if (tank && press && !toPit && work) g.near(spot!.x, spot!.z, 1.3, (i) => { busyRow ||= g.ripe(i); }); blowing = tank && (blowing || toPit || g.bagCount >= st.bag || (press && !busyRow)); const blow = blowing;
  throwT -= dt; if (items.grabbing && !lmb) letGo(true);
  // 手: 落ちている物と、抜ける株の、近いほうをねらう
  let t = -1, bd = 9; const hands = !idle && !items.grabbing && !far && !blow, box = hands && !(g.tool === 2 && lmb && !press) ? items.crateAt(aim.x, aim.z, 0.62) : null;
  if (hands && work && g.tool === 0 && !box) g.near(aim.x, aim.z, 0.5, (i, d) => { if (g.ripe(i) && d < bd) { bd = d; t = i; } });
  let near = hands && !box && g.tool < 2 ? items.pickAt(aim.x, aim.z, 0.5) : null; if (near && t >= 0 && Math.hypot(near.p.x - aim.x, near.p.z - aim.z) > bd + 0.12) near = null; if (near && g.tool === 1) { let any = false; if (work) g.near(aim.x, aim.z, 0.55, (i) => { any ||= g.ripe(i); }); if (any) near = null; } if (near && pulling && lmb && !press) near = null; if (near) t = -1;
  items.hot = box ?? near;
  if (press) { pulling = t >= 0; if (box) { items.grabBox(box); snd.sfx('pop', 0.5, 0.7); swing = 0; } else if (near) { items.grab(near, st.hands); snd.sfx('pop', 0.45, 1.1); swing = 0; } }
  if (items.holding && items.holding < st.hands && !far && items.gather(aim.x, aim.z, st.hands, 0.45)) snd.sfx('pop', 0.35, 1.25);
  const grab = items.grabbing;
  if (t !== target) { if (target >= 0) crops.pull(target, 0, 0, 0); target = t; tugAnim = 0; }
  tugT -= dt; tugAnim = Math.max(0, tugAnim - dt * 4.5);
  if (target >= 0) {
    const need = CROPS[g.crop[target]].tug;
    if ((press || (lmb && st.hold && pulling)) && tugT <= 0) {
      tugT = st.tugT / fast; tugAnim = 1; punch = 1; g.tug[target] += st.pull; held.play('take', 3.2, 0.12); snd.sfx('cut', 0.55, 0.9 + Math.random() * 0.3); items.burst(0, cx(target), 0.06, cz(target), 3, 0.6);
      if (g.tug[target] >= need) { const more: [number, number][] = [], x0 = cx(target), z0 = cz(target), chain = Math.random() < st.chain; pluck(target, 0, -q.x * 0.5 + jit(0.5), 3.4, -q.z * 0.5 + jit(0.5)); if (st.handN || chain) g.near(x0, z0, 0.85, (i, d) => { if (g.ripe(i)) more.push([d, i]); }); more.sort((a, b) => a[0] - b[0]).slice(0, chain ? 12 : st.handN).forEach(([, i]) => pluck(i, 0, -q.x + Math.random() - 0.5, 4 + Math.random() * 1.5, -q.z + Math.random() - 0.5)); if (chain && more.length) snd.sfx('poof', 0.6); snd.sfx('pop', 0.9, 0.85 + Math.random() * 0.35); held.play('put', 3, 0.25); target = -1; tugT = 0.12; }
    }
    if (target >= 0) { const k = g.tug[target] / need; crops.pull(target, k * 0.2 + Math.sin(tugAnim * Math.PI) * 0.07, tugAnim * 0.55 + 0.02, 0.35); }
  }
  if (blow) spit(dt, spot!.x, spot!.z, spot!.y);
  // フォーク: 前の四角い範囲をまとめて掘り起こす
  if (g.tool === 1 && work && !grab && throwT <= 0 && swing <= 0 && (lmb || press)) { swing = 1e-6; dug = 0; snd.sfx('wind', 0.5, 1.5); }
  if (swing > 0) {
    swing += (dt / st.forkT) * fast;
    if (dug === 0 && swing > 0.4) { dug = 1; dig(0); }
    if (dug === 1 && st.twice && swing > 0.62) { dug = 2; dig(st.forkD); }
    if (swing >= 1) swing = 0;
  }
  const suck = g.tool === 2 && work && lmb && !blow && !grab && g.bagCount < st.bag; snd.vacuum(suck || blow); if (suck || shaken.size) vacuum(dt * fast, suck);
  press = false;
  // 種まき
  sowT -= dt; if (work && (rmb || key.has('KeyF')) && sowT <= 0) {
    sowT = 0.09; const o = fwd.y < -0.03 ? Math.min(5, ((eye.y - 0.1) / -fwd.y) * Math.hypot(fwd.x, fwd.z)) : 3, sx = eye.x + q.x * o, sz = eye.z + q.z * o; let n = 0;
    g.near(sx, sz, Math.max(0.36, st.sow), (i) => { if (g.crop[i] < 0) { g.plant(i, g.seed); crops.add(i, g); n++; sown++; if (n < 30) items.burst(0, cx(i), 0.05, cz(i), 1, 0.4); } }); if (n) snd.sfx('hover', 0.7, 0.6 + Math.random() * 0.2);
  }
  if (g.phase === 'day' && !idle) autoT = Math.min(st.auto, autoT + st.auto * dt); while (autoT >= 1) { autoT--; const i = g.nextEmpty(); if (i < 0) { autoT = 0; break; } g.plant(i, g.seed); crops.add(i, g); }
  bagWarn -= dt; if (!idle) items.update(dt, eye, hold, yaw, st, belts, hooks, suck ? inCone : undefined);
  if (g.tool === 2 && g.bagCount >= st.bag && bagWarn <= 0 && !idle && !toPit) { bagWarn = 9; ui.toast('吸引機がいっぱい。穴へ向けて吹き出そう'); }
  belts.update(idle ? 0 : dt, st.beltV, toPit && (grab || (g.tool === 2 && g.bagCount > 0)), g.now);
  world.update(dt, pos, stage(g.clock / st.day, Math.max(0, g.clock - st.day))); held.update(dt, g, walk * v + 0.0001, mx / Math.max(dt, 0.004) / 60, my / Math.max(dt, 0.004) / 60, swing, suck || blow, grab); mx = my = 0;
  // 休んでいるあいだに穴の案をえらんだら、穴を映す(左はメニューなので、右に寄せる)
  held.root.visible = !(preview && ui.paused); if (preview && ui.paused) { cam.position.set(PIT.x - 2.6, 2.5, PIT.z - 3.6); cam.lookAt(PIT.x + 1.5, 0.35, PIT.z + 0.2); }
  hints(toPit, !!spot && !toPit, near ? 1 : box ? 2 : 0, far); ui.update(dt); snd.update(dt);
  if ((saveT += dt) > 6) { saveT = 0; save(); }
}
/** 離したら入る所をねらっているか。穴は、だいたい向いていれば中へ入る */
function aimSpot(eye: THREE.Vector3, look0: number) {
  const thr = g.st.thr, dx = PIT.x - eye.x, dz = PIT.z - eye.z, d = Math.hypot(dx, dz), along = dx * q.x + dz * q.z, side = Math.abs(dx * q.z - dz * q.x), w = PIT.r * belts.mouth;
  if (along > 0 && d < thr + w && side < w + 0.35 && look0 > Math.min(along - w - 0.7, (along - w - 0.7) * 0.72 + 1.2)) return { x: PIT.x, y: 0, z: PIT.z, pit: true };
  if (look0 < thr) { const x = eye.x + q.x * look0, z = eye.z + q.z * look0; if (belts.at(x, z, 0.12) >= 0) return { x, y: TOP + 0.1, z, pit: false }; } return null;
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
  const st = g.st, now = new Set<number>(); let free = g.st.bag - g.bagCount, n = 0;
  if (on) g.near(pos.x, pos.z, st.vacL, (i) => {
    if (!g.ripe(i) || !inCone(cx(i), cz(i), 0)) return; const need = CROPS[g.crop[i]].tug; g.tug[i] += st.vacP * dt * (0.7 + Math.random() * 0.6);
    if (g.tug[i] >= need && free > 0) { free--; n++; pluck(i, 1, (Math.random() - 0.5) * 2, 2.5 + Math.random() * 2, (Math.random() - 0.5) * 2, true); } else { now.add(i); crops.pull(i, Math.min(1, g.tug[i] / need) * 0.22, 0.6, 0.12); }
  });
  for (const i of shaken) if (!now.has(i)) crops.pull(i, 0, 0, 0); shaken = now; if (n) { snd.sfx('pop', 0.55, 0.8 + Math.random() * 0.5); held.kick(0.4); }
}
function hints(pit: boolean, belt: boolean, loose: 0 | 1 | 2, far: boolean) {
  const st = g.st, busy = target >= 0 ? g.tug[target] / CROPS[g.crop[target]].tug : 0, on = !ui.paused && !fading, door = atDoor(), grab = items.grabbing, tank = g.tool === 2 && g.bagCount > 0, L = '<kbd>左クリック</kbd>'; let t = '';
  if (on) {
    if (door && g.phase === 'dusk' && !grab) t = '<kbd>E</kbd>小屋に入る';
    else if (grab) t = pit ? (g.dropped < 40 || items.box ? '離して、穴へ入れる' : '') : belt ? '離して、レールにのせる' : g.dropped < 6 ? '押したまま、穴まで運ぶ' : '';
    else if (pit && tank) t = L + '穴へ吹き出す';
    else if (belt && tank && g.bagCount >= st.bag) t = L + 'レールへ吹き出す';
    else if (loose === 2) t = g.dropped < 300 ? L + '押したまま、箱を運ぶ' : '';
    else if (loose && g.dropped < 40) t = L + '押したまま運ぶ';
    else if (door && g.clock > 12) t = '日が暮れたら、小屋で強化できる';
    else if (target >= 0 && g.picked < 12) t = `${L}${st.hold ? '長押しで' : 'くり返して'}引っこ抜く`;
    else if (!far && target < 0 && g.day > 1 && g.working && !loose) { let e = false; g.near(aim.x, aim.z, 0.3, (i) => { if (g.crop[i] < 0) e = true; }); if (e && !lmb && sown < 60 && st.auto < 3) t = `<kbd>右クリック</kbd>${CROPS[g.seed].name}をまく`; }
    else if (!g.working && lmb && far === false) t = '今日の収穫はここまで';
  }
  ui.aim(busy, t); let s = ''; const left = g.phase === 'dusk' && !g.working ? items.left + g.bagCount : 0;
  if (g.phase === 'dusk' && !g.working) s = left ? `<b>小屋へ帰る</b>畑にのこった${fmt(left)}個は、まだ穴へ運べる` : '<b>小屋へ帰る</b>青い屋根の小屋で強くなろう';
  else if (g.dropped === 0) s = grab ? '<b>穴まで運ぶ</b>左クリックを押したまま歩き、穴で離す' : g.picked ? '<b>落ちたにんじんをつかむ</b>左クリックを押したままにする' : '<b>にんじんを引っこ抜く</b>畑を向いて、左クリックを何度か';
  else if (g.sold < 5) s = `<b>にんじんを穴へ入れる</b>${g.sold} / 5 入れた分だけ、お金になる`;
  else if (!st.rail && g.day < 4) s = `<b>今日の売り上げ ${fmt(g.rec.coins)}</b>穴までのレールは、小屋で買うと動きだす`;
  else s = `<b>今日の売り上げ ${fmt(g.rec.coins)}</b>${g.best ? (g.rec.coins > g.best ? '最高記録を更新中!' : `最高記録 ${fmt(g.best)}`) : '日が暮れるまで、どんどん入れよう'}`;
  ui.goal(ui.paused ? '' : s); ui.carry(items.holding, st.hands, items.box?.bag ?? (g.tool === 2 ? g.bag : items.crates[0]?.bag), g.tool === 2 && !grab);
  // 行き先の目印(穴か小屋)
  const home = g.phase === 'dusk' && !g.working && !grab, to = home ? DOOR : PIT, m = Math.hypot(pos.x - to.x, pos.z - to.z), want = on && (home ? !door : !pit && (grab || (tank && g.bagCount >= st.bag)) && (m > 5 || g.dropped < 6));
  if (want) { q.set(home ? DOOR.x - 0.5 : PIT.x, home ? 3.4 : 1.1, home ? DOOR.z - 0.9 : PIT.z).project(cam); const back = q.z > 1, sx = back ? (q.x > 0 ? -1 : 1) : Math.max(-1, Math.min(1, q.x)); ui.way(home ? '小屋' : '穴', Math.max(80, Math.min(innerWidth - 80, (sx * 0.5 + 0.5) * innerWidth)), back ? innerHeight * 0.42 : Math.max(innerHeight * 0.24, Math.min(innerHeight * 0.75, (-q.y * 0.5 + 0.5) * innerHeight)), m); } else ui.way('');
}
options();
const draw = () => (g.phase === 'hut' ? r.render(hut.scene, hut.cam) : r.render(world.scene, cam));
let last = performance.now();
// 重いときは自動で軽くする(解像度 → 作物の影 → さらに解像度)
let slow = 0;
const frame = (now: number) => {
  const raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now; step(dt); draw();
  if (!ui.paused && g.phase !== 'hut' && raw < 0.5) { slow = Math.max(0, slow + (raw > 1 / 38 ? raw : -raw * 2)); if (slow > 2.5 && low < 3) { slow = 0; low++; options(); } }
};
if (test) Object.assign(window, { K: { CROPS, NODE, g, ui, step, items, crops, belts, world, hut, pos, PIT, spot: () => aimSpot(cam.position, 0), spot2: () => { q.set(-Math.sin(yaw), 0, -Math.cos(yaw)); return aimSpot(cam.position, look0); }, own: (...l: string[]) => { for (const k of l) g.own.add(k); g.refresh(); for (let i = 0; i < MAXN * MAXN; i++) if (g.crop[i] < 0) crops.remove(i); layBelts(); items.setCrates(crateN()); ui.bars(); }, grow: () => { for (const i of g.cells()) { if (g.crop[i] < 0) g.crop[i] = g.seed; g.plant(i, g.crop[i], 1.3); crops.add(i, g); } g.grown = g.st.n; world.setField(g.grown, true); layBelts(); }, look: (y: number, p: number) => { yaw = y; pitch = p; }, lmb: (v: boolean) => { lmb = v; if (v) press = true; }, letGo, hold, rmb: (v: boolean) => { rmb = v; }, key, setTool, render: draw, info: () => r.info.render, cam, st: () => ({ target, swing, yaw, pitch, lmb }), play: () => { playing = true; ui.menu(false); }, goHome, sleep, MAXN, FIELD } });
else r.setAnimationLoop(frame);
