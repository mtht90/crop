import * as THREE from 'three';
import './style.css';
import { loadAssets } from './assets';
import { Sound } from './audio';
import { Belts, TOP } from './belts';
import { CropView } from './crops';
import { CELL, CROPS, DIR, FIELD, FRONT, LAST, LONG, MAXN, NODE, NODES, PIT, bi, bj, bkey, bx, bz, usd, type Node } from './data';
import { U } from './foliage';
import { Hut } from './hut';
import { Items, toss, type Hooks } from './items';
import { Parcels } from './parcels';
import { Robots, type Cage, type RobotHooks } from './robots';
import { stage } from './sky';
import { Game, along, cx, cz, type Belt } from './state';
import { UI, mouse } from './ui';
import { Held } from './view';
import { CENTER, DOOR, ROAM, SOLID, World, height } from './world';

const test = new URLSearchParams(location.search).has('test');
const canvas = document.querySelector<HTMLCanvasElement>('#view')!, load = document.createElement('div');
load.id = 'load'; load.innerHTML = '<u><s></s></u>'; document.body.append(load);
const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.02;
const cam = new THREE.PerspectiveCamera(72, 1, 0.05, 420); cam.rotation.order = 'YXZ';

const a = await loadAssets((k) => { load.querySelector('s')!.style.width = k * 100 + '%'; });
const g = new Game(), snd = new Sound(), world = new World(a), crops = new CropView(a), items = new Items(a, crops), belts = new Belts(a), held = new Held(a), hut = new Hut(a), parcels = new Parcels(a), robots = new Robots(a);
const first = !g.load(); if (first) g.fresh();
await document.fonts.load('40px seed', '畑$1').catch(() => 0);
world.scene.add(crops.group, items.group, belts.group, parcels.group, robots.group, cam); parcels.set(g.parcels); cam.add(held.root); g.lay(); world.setField(g.grown, true); layBelts(); items.setCrates(crateN(), g.boxes);
function layBelts() { belts.lay(g.tiles, g.st, g.arms); items.relay(belts); world.setPit(belts.cut); robots.lay(g.arms, pass, g.tiles); }
for (let i = 0; i < g.bots; i++) robots.add(0, 0, Math.PI, g.cages[i]); robots.line(bz(1));
function crateN() { return g.st.crate ? g.st.crates : 0; }
for (const i of g.cells()) crops.add(i, g);

const pos = new THREE.Vector3(-0.9, 0, 1.5), vel = new THREE.Vector3(), key = new Set<string>(), fwd = new THREE.Vector3(), aim = new THREE.Vector3(), q = new THREE.Vector3();
let yaw = 0.02, pitch = -0.2, air = 0, walk = 0, bob = 0, mx = 0, my = 0, lmb = false, rmb = false, free = false, playing = false;
let target = -1, tugT = 0, tugAnim = 0, swing = 0, dug = 0, fading = false, mouseX = 0, mouseY = 0, sowT = 0, autoT = 0, throwT = 0, pulling = false, blowing = false, landT = 0, blowN = 0, saveT = 0, punch = 0, sown = 0;

const ui = new UI(g, {
  start: () => { void snd.unlock(); playing = true; ui.menu(false); if (ui.inHut) return; if (g.phase === 'hut') { ui.hut(true); if (g.moving) ui.openTree(true); else ui.report(); snd.play('night'); } else { snd.play('day1'); lock(); } }, sleep,
  buy: (n) => { const ok = g.buy(n); snd.sfx(ok ? 'buy' : 'error', ok ? 0.8 : 0.4); if (ok) bought(n); return ok; }, opt: options, hover: () => snd.sfx('hover', 0.35),
  all: () => { let n = 0; for (;;) { const l = NODES.filter((q) => g.canBuy(q) && q.id !== LAST).sort((x, y) => x.cost - y.cost)[0]; if (!l || !g.buy(l)) break; bought(l, true); n++; } snd.sfx(n ? 'buy' : 'error', 0.8); if (n) { ui.bars(); save(); } },
  sell: () => void sellFarm(), pay: () => void payDebt(), stay: () => void stay(),
  wipe: () => { wiped = true; Game.wipe(); location.reload(); },
}, crops.icons(r));
ui.left = () => items.left + g.bagCount + robots.left; let wiped = false, low = 0;
ui.menu(true, first); load.remove();

function options() { r.setPixelRatio(Math.min(devicePixelRatio, 2) * Math.min(1, g.opt.quality) * (g.opt.quality > 1 ? 1 : 0.9) * [1, 0.8, 0.8, 0.6][low]); crops.shadows(low < 2 && g.opt.quality >= 1); snd.setVol(g.opt.se, g.opt.bgm); resize(); }
function resize() { r.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); for (const c of [hut.cam, endCam]) { c.aspect = cam.aspect; c.updateProjectionMatrix(); } }
function lock() { free = false; try { const p = canvas.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => { free = true; }); } catch { free = true; } }
function setTool(t: 0 | 1 | 2 | 3) { if ((t === 1 && !g.st.fork) || (t === 2 && !g.st.vac) || (t === 3 && !(g.stock + g.belts.length + g.stockA + g.arms.length))) return; if (g.tool !== t) { if (t === 3) { letGo(false); back = g.tool as 0 | 1 | 2; } else { belts.aim(null); robots.aim(-1, true); } turn = 0; g.tool = t; swing = 0; snd.sfx('click', 0.5); ui.bars(); } }
function bought(n: Node, many = false) {
  if (n.pt) return save();
  if (n.fx.fork) g.tool = 1; if (n.fx.vac) g.tool = 2; if (/^c\d$/.test(n.id)) g.seed = +n.id[1];
  if (n.fx.fork || n.fx.vac || n.fx.field || /^c\d$/.test(n.id)) { if (!many) snd.sfx('fanfare', 0.5); }
  if (!many) { ui.bars(); save(); }
}
/** コンベアを置く。turn: 回した向き / back: 置き終わったら戻る道具 / ghost: これから置く1本 / seen: 見ている、置いてある1本 */
let wantA = false, turn = 0, back: 0 | 1 | 2 = 0, ghost: (Belt & { ok: boolean }) | null = null, seen: Belt | null = null, peel = 0;
/** ルンバが通れるます目 */
function pass(i: number, j: number) { const k = bkey(i, j); if (g.tiles.has(k) || g.arms.includes(k)) return false; return j <= 0 ? j > -g.grown / 2 && Math.abs(i) * CELL <= (g.grown * CELL) / 4 : canPut(i, j); }
function canPut(i: number, j: number) {
  const x = bx(i), z = bz(j); if (Math.hypot(x - PIT.x, z - PIT.z) < 1.35 || Math.hypot(x - CENTER.x, z - CENTER.z) > ROAM - 2 || Math.hypot(x - DOOR.x, z - DOOR.z) < 1 || Math.abs(i) > 30 || j < -44 || j > 32) return false;
  return SOLID.every(([a, b, rr]) => Math.hypot(a - x, b - z) > rr + 0.15) && [-1, 1].every((s) => Math.abs(height(x + s * 0.4, z)) < 0.07 && Math.abs(height(x, z + s * 0.4)) < 0.07);
}
/** いま見ている所の近くで、アームを置けるます目。なければ -1 */
function armSpot(x: number, z: number) { let best = 1.9, r = -1; const i0 = Math.round(x / CELL), j0 = Math.round((z - bz(0)) / CELL); for (let j = j0 - 2; j <= j0 + 2; j++) for (let i = i0 - 2; i <= i0 + 2; i++) { const k = bkey(i, j), d = Math.hypot(bx(i) - x, bz(j) - z); if (d < best && !g.tiles.has(k) && !g.arms.includes(k) && canPut(i, j) && robots.site(k, g.tiles)) { best = d; r = k; } } return r; }
function putArm(k: number) { if (k < 0 || !g.stockA) return false; digUp(k); g.putArm(k); layBelts(); robots.thump(k); snd.sfx('cut', 0.8, 0.5); snd.sfx('poof', 0.4, 0.8); ui.bars(); return true; }
const ahead = (k: number, d: number, n = 1) => bkey(bi(k) + DIR[d][0] * n, bj(k) + DIR[d][1] * n);
/** k から d の向きへ1本。物にぶつかる手前で止め、あと少しで穴やほかのコンベアに届くなら、そこまでのばす */
function plan(k: number, d: number) {
  let free = 0; while (free < LONG + 2) { const c = ahead(k, d, free); if (g.tiles.has(c) || !canPut(bi(c), bj(c))) break; free++; } let n = Math.min(LONG, free);
  const meets = (m: number) => { const e = ahead(k, d, m - 1), c = ahead(k, d, m), t = g.tiles.get(c); return t !== undefined ? t !== (d + 2) % 4 : belts.drops(bi(e), bj(e), d) && !canPut(bi(c), bj(c)); };
  if (n && !meets(n)) for (let m = n + 1; m <= free; m++) if (meets(m)) { n = m; break; }
  return { k, d, n: Math.max(1, n), ok: n > 0 && g.stock > 0 };
}
/** 置く所に生えている株をどける。抜けるものは抜く */
function digUp(k: number) { for (const i of g.under(k)) if (g.crop[i] >= 0 && g.active(i)) { if (g.ripe(i) && g.working) pluck(i, 0, jit(1.5), 3.4, jit(1.5)); else { g.clear(i); crops.remove(i); } } items.burst(0, bx(bi(k)), 0.08, bz(bj(k)), 3, 0.9); }
/** 1本置く。下に株があれば、抜けるものは抜いてから */
function putBelt(b: Belt) {
  if (g.stock < 1) return false; const cells = along(b);
  for (const k of cells) digUp(k);
  g.put({ k: b.k, d: b.d, n: b.n }); belts.thump(b); layBelts(); snd.sfx('cut', 0.8, 0.55); snd.sfx('poof', 0.35, 0.7); ui.bars(); return true;
}
/** 流れの先が、まだどこにもつながっていない1本の、次のます目 */
const tail = (b: Belt) => { const e = ahead(b.k, b.d, b.n - 1), c = ahead(e, b.d); return g.tiles.has(c) || !canPut(bi(c), bj(c)) || belts.drops(bi(e), bj(e), b.d) ? -1 : c; };
function build(press: boolean) {
  const t = fwd.y < -0.03 ? ((cam.position.y - 0.12) / -fwd.y) * Math.hypot(fwd.x, fwd.z) : 99, o = Math.min(6.5, t), i = Math.max(-30, Math.min(30, Math.round((cam.position.x + q.x * o) / CELL))), j = Math.max(-44, Math.min(32, Math.round((cam.position.z + q.z * o - bz(0)) / CELL))), k = bkey(i, j);
  let d = ((Math.abs(q.x) > Math.abs(q.z) ? (q.x > 0 ? 0 : 2) : q.z > 0 ? 1 : 3) + turn) % 4, at = g.tiles.has(k) ? -1 : k; seen = g.owner.get(k) ?? null;
  // アームは、コンベアの横を見ていれば置ける
  const ax = cam.position.x + q.x * o, az = cam.position.z + q.z * o, old = g.arms.find((e) => Math.hypot(bx(bi(e)) - ax, bz(bj(e)) - az) < 0.8), spotA = g.stockA && old === undefined ? armSpot(ax, az) : -1; wantA = g.stockA > 0 && !g.stock && spotA < 0;
  if (rmb && old !== undefined) { rmb = false; g.takeArm(old); layBelts(); ui.bars(); snd.sfx('pop', 0.5, 0.7); }
  robots.aim(spotA, true); if (spotA >= 0 && !rmb) { ghost = null; belts.aim(null); if (press && putArm(spotA)) { robots.aim(-1, true); if (!g.stock && !g.stockA) { save(); setTool(back); } } return; }
  // 置いてあるコンベアの先の近くを見ていれば、その続きにぴったり合わせる
  let best = 2.3; for (const b of seen ? [seen] : g.belts) { const c = tail(b); if (c < 0) continue; const m = Math.hypot(bi(c) - i, bj(c) - j); if (m < best || seen) { best = m; at = c; if (d === (b.d + 2) % 4) d = b.d; } }
  ghost = at < 0 ? null : plan(at, d); if (rmb && seen) { g.take(seen); rmb = false; seen = ghost = null; layBelts(); ui.bars(); snd.sfx('pop', 0.5, 0.7); }
  if (press) { if (ghost?.ok && putBelt(ghost)) { ghost = null; turn = 0; if (!g.stock && !g.stockA) { save(); return setTool(back); } } else snd.sfx('error', 0.35); }
  belts.aim(ghost && g.stock ? ghost : null);
}
/** これから置く1本を回す。置いてある1本を見ているときは、流れを逆にする */
function spin(d: number) {
  if (ghost && g.stock) { turn = (turn + d + 4) % 4; snd.sfx('hover', 0.5); return; }
  if (seen) { const b = seen; b.k = ahead(b.k, b.d, b.n - 1); b.d = (b.d + 2) % 4; g.lay(); belts.thump(b); layBelts(); snd.sfx('click', 0.5); }
}
/** 段ボールを開ける */
function unpack(b: NonNullable<typeof parcels.next>) {
  parcels.open(b); g.parcels = g.parcels.filter((p) => p !== b.p); snd.sfx('poof', 0.8, 0.9); snd.sfx('fanfare', 0.4, 1.15); items.burst(0, b.x, b.y + 0.4, b.z, 12, 1.5); const { k, n } = b.p;
  if (k === 'bot') { for (let i = 0; i < n; i++) { g.bots++; robots.add(b.x + i * 0.9, b.z, 1.2); robots.bots[robots.bots.length - 1].up = 1; } ui.toast(`ルンバ ${g.bots}号`); } else { if (k === 'arm') g.stockA += n; else g.stock += n; ui.toast(`${k === 'arm' ? 'アーム' : 'コンベア'} +${n}`); setTool(3); } ui.bars(); save();
}
const wait = (s: number) => new Promise((f) => setTimeout(f, test ? 0 : s * 1000));
/** 小屋に入って、一日を終える */
async function goHome() {
  if (fading || g.phase !== 'dusk') return; letGo(false); fading = true; snd.sfx('door', 0.8); ui.fade(true); lmb = rmb = false; key.clear(); await wait(0.38);
  const top = g.enter(); ui.hut(true); document.exitPointerLock?.(); swing = 0; ui.report(top); save(); snd.play('night'); ui.fade(false); fading = false; if (top) snd.sfx('fanfare', 0.45);
}
/** 農場を売って、ポイントを使う画面へ */
async function sellFarm() {
  if (fading || !g.canSell) return; fading = true; snd.sfx('fanfare', 0.6, 0.85); ui.fade(true); await wait(0.6); g.sell();
  items.sweep(); items.setCrates(0, [], true); robots.clear(); parcels.set([]); layBelts(); for (let i = 0; i < MAXN * MAXN; i++) crops.remove(i); ui.bars(); save(); ui.openTree(true); ui.fade(false); fading = false;
}
/** 新しい農場の1日目 */
async function moveIn() {
  fading = true; snd.sfx('click', 0.6); lock(); ui.fade(true); await wait(0.6); g.settleIn(); back = 0; items.setCrates(crateN(), [], true); parcels.set(g.parcels); world.setField(g.grown, true); layBelts(); for (const i of g.cells()) if (g.crop[i] >= 0) crops.add(i, g); wake(); await wait(0.25); ui.fade(false); fading = false; ui.toast(`${g.farm}つめの農場`);
}
/** 借金を返す。夕方の農場をながめて終わる */
let ending = 0; const endCam = new THREE.PerspectiveCamera(48, 1, 0.1, 420);
async function payDebt() {
  if (fading || !g.pay()) return; fading = true; snd.sfx('buy', 0.8); ui.fade(true); await wait(0.8); save(); ending = 0.001; held.root.visible = false; ui.ending(true); snd.play('day2'); ui.fade(false); fading = false; await wait(0.5); snd.sfx('fanfare', 0.7);
}
async function stay() { if (fading) return; fading = true; ui.fade(true); await wait(0.5); ending = 0; held.root.visible = true; ui.ending(false); ui.openTree(true); snd.play('night'); ui.fade(false); fading = false; }
/** 玄関の前に立って、朝を始める */
function wake() { pos.set(DOOR.x + 0.9, 0, DOOR.z + 0.2); vel.set(0, 0, 0); yaw = -0.98; pitch = -0.08; autoT = 0; robots.line(bz(1)); ui.hut(false); ui.bars(); save(); snd.play(g.day % 2 ? 'day1' : 'day2'); snd.sfx('rooster', 0.35); }
/** 寝て、次の日の朝にする */
async function sleep() {
  if (fading || g.phase !== 'hut' || ui.deal) return; if (g.moving) return moveIn(); fading = true; fading = true; snd.sfx('click', 0.6); lock(); ui.fade(true); await wait(0.45);
  // 広げた畑は、選んでいる種が植わった状態で始まる
  g.lay(); const n = g.st.n, k = n ** 2 - g.grown ** 2; if (k > 0) for (const i of g.cells()) if (!g.active(i, g.grown)) g.crop[i] = g.seed;
  let left = CROPS.map(() => 0); if (g.st.line) { left = items.loose(); for (const b of items.boxes()) b.forEach((v, c) => { left[c] += v; }); items.sweep(); }
  const { late, night } = g.sleep(left); g.grown = n; items.setCrates(crateN(), [], true); parcels.set(g.parcels); if (g.tool === 3) setTool(back); world.setField(n, true); layBelts(); for (let i = 0; i < MAXN * MAXN; i++) if (g.crop[i] >= 0 && g.active(i)) crops.add(i, g); else crops.remove(i);
  wake(); await wait(0.25); ui.fade(false); fading = false;
  ui.toast(`${g.day}日目` + (night + late >= 1 ? ` +${usd(night + late)}` : ''));
}

addEventListener('resize', resize);
addEventListener('keydown', (e) => {
  if (e.code === 'Tab' && !ui.paused && !ui.inHut) return e.preventDefault();
  if (e.code === 'Space' && ui.shop && !ui.paused && !fading) { e.preventDefault(); if (!e.repeat) void sleep(); return; }
  if (e.code === 'Escape' && ui.deal && !ending) return ui.ask(false);
  if (e.code === 'Escape' && ui.inHut && !fading) return ui.paused ? undefined : pause();
  if (ui.paused || ui.shop || ui.inHut || fading) return;
  if (e.code === 'KeyE' && atDoor() && g.phase === 'dusk') { if (!e.repeat) void goHome(); return; }
  key.add(e.code); if (e.code === 'Space') e.preventDefault();
  if (e.code === 'Digit1') setTool(0); if (e.code === 'Digit2') setTool(1); if (e.code === 'Digit3') setTool(2); if (e.code === 'Digit4') setTool(g.tool === 3 ? back : 3); if (g.tool === 3) { if (e.code === 'KeyR' || e.code === 'KeyE') spin(1); if (e.code === 'KeyQ') spin(3); return; } if (e.code === 'KeyE') cycle(1); if (e.code === 'KeyQ') cycle(-1);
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
addEventListener('wheel', (e) => { if (!ui.paused && !ui.shop && !ui.inHut) { if (g.tool === 3) spin(e.deltaY > 0 ? 1 : 3); else cycle(e.deltaY > 0 ? 1 : -1); } }, { passive: true });
let press = false, look0 = 99;
function look(dx: number, dy: number) { const s = 0.0021 * g.opt.sens; dx = Math.max(-250, Math.min(250, dx)); yaw -= dx * s; pitch = Math.max(-1.45, Math.min(1.35, pitch - dy * s)); mx += dx; my += dy; }
function cycle(d: number) { const own = CROPS.map((_, i) => i).filter((i) => g.has(i)); if (own.length < 2) return; g.seed = own[(own.indexOf(g.seed) + d + own.length) % own.length]; snd.sfx('hover', 0.5); ui.bars(); }
function pause() { letGo(false); ui.menu(true); lmb = rmb = false; key.clear(); save(); }
function save() { if (!wiped) g.save(items.loose(), items.boxes(), robots.bags()); }

const atDoor = () => Math.hypot(pos.x - DOOR.x, pos.z - DOOR.z) < 2.3;
/** 朝のコーヒーの速さ */
const pep = () => (g.st.pep && g.morning ? 1.4 : 1);
/** 1株を抜く。to: 0 その場に落とす(ころころを買えば、近くのコンベアへ飛ぶ) / 1 吸引機へ */
function pluck(i: number, to: 0 | 1, vx: number, vy: number, vz: number, byTool = false, cage: Cage | null = null) {
  const st = g.st, c = g.crop[i], x = cx(i), z = cz(i), n = Math.random() < st.dbl ? 2 : 1; g.clear(i); crops.remove(i); g.picked += n; g.rec.got[c] += n;
  if (byTool && Math.random() < st.replant) { g.plant(i, g.seed); crops.add(i, g); }
  if (st.gold && Math.random() < st.gold * (st.dawn && g.morning ? 4 : 1)) { const v = g.goldValue(c); g.gain(v); g.rec.gold++; ui.earn(v); ui.toast(`+${usd(v)}`); snd.sfx('fanfare', 0.4, 1.25); items.burst(1, x, 0.5, z, 14, 1.6); }
  const b = to === 0 && st.hop && !cage ? belts.near(x, z, st.hop) : null; q2.set(x, 0.25, z);
  if (cage) { const k = items.spawn(c, x, 0.25, z, q2.set(0, 0, 0), 6, n); k.box = cage; cage.coming += n; } else if (b) items.spawn(c, x, 0.25, z, toss(q2, b.x + (Math.random() - 0.5) * 0.4, 0.35, b.z + (Math.random() - 0.5) * 0.4, 0.5 + b.d * 0.09 + Math.random() * 0.12), 0, n, true); else items.spawn(c, x, 0.25, z, q2.set(vx, vy, vz), to, n);
  items.burst(0, x, 0.08, z, to ? (byTool ? 2 : 9) : 3, to ? 1 : 1.5);
}
const q2 = new THREE.Vector3(), hand = new THREE.Vector3(), hold = new THREE.Vector3(), was = new THREE.Vector3(), drift = new THREE.Vector3(), jit = (k: number) => (Math.random() - 0.5) * k;
/** つかんでいる物を離す。toss が真なら、ねらった穴やコンベアへ放りこむ */
function letGo(aimed: boolean) {
  if (!items.grabbing) return; const to = aimed ? aimSpot(cam.position, look0) : null, big = !!items.box, v = drift.clone(); v.y = Math.max(-1, Math.min(3, v.y)); const k = Math.min(1, (3.2 + g.st.thr * 0.5) / Math.max(0.1, Math.hypot(v.x, v.z))); v.x *= k; v.z *= k;
  items.release(to && { ...to, y: to.pit ? 0 : to.y }, v); throwT = 0.15; snd.sfx('wind', to ? 0.5 : 0.2, big ? 0.8 : 1.4); held.play(to ? 'punch' : 'put', 2.4, 0.12);
}
/** 吸引機の中身を、穴やベルトへ吹き出す */
function spit(dt: number, x: number, z: number, y: number) {
  const wide = y > 0 ? 0.5 : 0.9; // コンベアへは、こぼれないようにせまく
  const n = g.bagCount; if (!n) return; blowN += Math.max(14, g.st.bag * 0.7) * g.st.blow * dt; throwT = 0.1;
  for (let k = 0; k < 2 && blowN >= 1; k++) { const c = g.bag.findIndex((b) => b > 0); if (c < 0) break; const m = Math.min(g.bag[c], Math.ceil(blowN / 2)); blowN -= m; g.bag[c] -= m; hand.set(0.3, -0.24, -1.2).applyMatrix4(cam.matrixWorld); const d = Math.hypot(x - hand.x, z - hand.z); items.spawn(c, hand.x, hand.y, hand.z, toss(hand, x + jit(wide), y, z + jit(wide), 0.24 + d * 0.045), 0, m, true); }
  snd.sfx('pop', 0.35, 1 + Math.random() * 0.4); held.kick(0.3);
}
/** 穴に入ったときの、音とコイン */
function cheer(v: number, n: number) { ui.earn(v); belts.eat(); snd.sfx('coin', 0.5, 0.95 + g.combo * 0.25 + Math.random() * 0.15); items.burst(1, PIT.x + jit(0.8), 0.45, PIT.z + jit(0.8), Math.min(12, 1 + Math.ceil(Math.log2(n + 1))), 1.3); }
const hooks: Hooks = {
  take: (c, m) => { const free = g.st.bag - g.bagCount; if (!m) return free > 0 ? 0 : -1; const k = Math.min(free, m); if (k > 0) { g.bag[c] += k; held.kick(0.5); snd.sfx('pop', 0.35, 1.3 + Math.random() * 0.4); } return Math.max(0, k); },
  pit: (c, n, rail) => { cheer(g.drop(c, n, rail), n); },
  crate: (bag, full, rail) => { let v = 0, n = 0; bag.forEach((b, c) => { if (b) { v += g.drop(c, b, rail); n += b; } }); if (!n) return; cheer(v, n); snd.sfx('poof', 0.7, 0.8); if (full && g.st.bulk) { const e = v * g.st.bulk; g.gain(e); ui.earn(e); snd.sfx('coin', 0.7, 0.8); items.burst(1, PIT.x, 0.4, PIT.z, 10, 1.6); } },
  boxed: () => snd.sfx('pop', 0.3, 1.2 + Math.random() * 0.4),
  land: (big) => { if (landT > 0) return; landT = 0.06; snd.sfx('cut', big ? 0.5 : 0.22, big ? 0.55 : 0.8 + Math.random() * 0.2); },
};
const bot: RobotHooks = {
  pluck: (i, vx, vz, cage) => pluck(i, 0, vx, 2.6, vz, false, cage), pull: (i, lift, shake) => { if (i !== target) crops.pull(i, lift, shake, 0); }, plant: (i) => { if (g.crop[i] < 0 && g.active(i)) { g.plant(i, g.seed); crops.add(i, g); } },
  sfx: (n, v, r, x, z) => { const d = Math.hypot(x - pos.x, z - pos.z); if (d < 14) snd.sfx(n, (v * 0.8) / (1 + d * 0.35), r); },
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
  if (g.tool !== 3) robots.push(pos);
  const d = Math.hypot(pos.x - CENTER.x, pos.z - CENTER.z); if (d > ROAM) { pos.x = CENTER.x + ((pos.x - CENTER.x) / d) * ROAM; pos.z = CENTER.z + ((pos.z - CENTER.z) / d) * ROAM; }
  // 穴には落ちない。ベルトには乗れて、運ばれる
  { const R = PIT.r * g.st.mouth * 1.42 + 0.16, ax = pos.x - PIT.x, az = pos.z - PIT.z, e = Math.hypot(ax, az) || 1; if (e < R) { pos.x = PIT.x + (ax / e) * R; pos.z = PIT.z + (az / e) * R; } }
  const on = belts.at(pos.x, pos.z), gy = on >= 0 ? TOP : height(pos.x, pos.z); if (on >= 0 && g.tool !== 3 && pos.y <= TOP + 0.05) { const l = belts.lines[on]; pos.x += l.dx * g.st.beltV * dt; pos.z += l.dz * g.st.beltV * dt; }
  if (key.has('Space') && pos.y <= gy + 0.02) air = 5.4; air -= 15 * dt; pos.y += air * dt; if (pos.y <= gy) { if (air < -4) bob = -0.09; pos.y = gy - pos.y > 0.02 && on >= 0 ? Math.min(gy, pos.y + dt * 3) : gy; air = 0; }
  const v = Math.hypot(vel.x, vel.z); if (pos.y <= gy + 0.01) walk += v * dt * 2.1; bob += -bob * Math.min(1, dt * 9);
}
function step(dt: number) {
  if (ending) { ending += dt; const t = 3.65 - Math.cos(ending * 0.07) * 0.6; g.now += dt; // 木や岩にさえぎられない向きだけを、ゆっくり行き来する
    U.time.value = g.now; endCam.position.set(Math.sin(t) * 25, 11.5, Math.cos(t) * 25 - 3); endCam.lookAt(0, 1, -1); world.update(dt, endCam.position, 0.78); }
  if (g.phase === 'hut') { hut.update(dt, mouseX, mouseY); ui.update(dt); snd.vacuum(false); snd.update(dt); return; }
  const idle = ui.paused || fading, stop = g.tool === 3; // コンベアを置くあいだは、時間が止まる
  if (!stop) g.now += dt; U.time.value = g.now; const st = g.st, fast = pep(); landT -= dt; if (!idle && (g.streakT -= dt) < 0) g.streak = Math.max(0, g.streak - dt * 25);
  // 時計。いちばん最初の1本を抜くまでは進まない
  if (!idle && !stop && (g.day > 1 || g.picked > 0)) { g.clock += dt; if (g.phase === 'day' && g.clock >= st.day) { g.phase = 'dusk'; snd.sfx('fanfare', 0.35, 0.7); } }
  const work = g.working && !idle && !stop;
  if (!idle) move(dt); else vel.multiplyScalar(0.8);
  const v = Math.min(1, Math.hypot(vel.x, vel.z) / 5); punch = Math.max(0, punch - dt * 6);
  cam.position.set(pos.x, pos.y + 1.62 + bob - Math.abs(Math.sin(walk)) * 0.045 * v, pos.z); cam.rotation.set(pitch - Math.sin(punch * Math.PI) * 0.014, yaw, Math.sin(walk) * 0.004 * v);
  cam.getWorldDirection(fwd); q.set(fwd.x, 0, fwd.z).normalize();
  const eye = cam.position, max = g.tool === 1 ? 2.9 : 3.3; let dist = fwd.y < -0.03 ? ((eye.y - 0.22) / -fwd.y) * Math.hypot(fwd.x, fwd.z) : 99; const far = dist > max + 1; look0 = dist; dist = Math.max(0.55, Math.min(max, dist)); aim.set(eye.x + q.x * dist, 0, eye.z + q.z * dist);
  // つかんでいる物は、目の前について来る。急に向きを変えると、少し振られる
  const arm = items.box ? 1.25 : 0.82, sx0 = items.box ? 0 : 0.1; was.copy(hold); hold.set(eye.x + fwd.x * arm + Math.cos(yaw) * sx0, Math.max(0.35, eye.y + fwd.y * arm - 0.27), eye.z + fwd.z * arm - Math.sin(yaw) * sx0); if (dt > 0) { was.subVectors(hold, was).divideScalar(dt); if (was.length() < 40) drift.lerp(was, Math.min(1, dt * 14)); }
  const spot = idle ? null : aimSpot(eye, look0), toPit = spot?.pit ?? false, tank = g.tool === 2 && lmb && !!spot && g.bagCount > 0 && !items.grabbing;
  // 吹き出しはじめたら、離すか空になるまで続ける。畑の中のコンベアでは、まわりに抜ける株があれば吸うほうを先に
  let busyRow = false; if (tank && press && !toPit && work) g.near(spot!.x, spot!.z, 1.3, (i) => { busyRow ||= g.ripe(i); }); blowing = tank && (blowing || toPit || g.bagCount >= st.bag || (press && !busyRow)); const blow = blowing;
  throwT -= dt; if (items.grabbing && !lmb) letGo(true);
  // 段ボールは、押しつづけると開く
  const boxed = idle || items.grabbing || stop ? null : parcels.look(eye, fwd); if (boxed && lmb && (peel > 0 || press)) { if (peel === 0) snd.sfx('cut', 0.4, 0.5); peel += dt / 0.45; if (peel >= 1) { peel = 0; lmb = false; unpack(boxed); } } else peel = 0; parcels.peel = peel; if (!idle) parcels.update(dt); if (boxed) press = false;
  if (stop && !idle && g.tool === 3) build(press);
  // 手: 落ちている物と、抜ける株の、近いほうをねらう
  let t = -1, bd = 9; const hands = !idle && !items.grabbing && !far && !blow && !boxed && !stop, box = hands && !(g.tool === 2 && lmb && !press) ? items.crateAt(aim.x, aim.z, 0.62) : null;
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
  if (g.tool === 1 && work && !grab && !boxed && throwT <= 0 && swing <= 0 && (lmb || press)) { swing = 1e-6; dug = 0; snd.sfx('wind', 0.5, 1.5); }
  if (swing > 0) {
    swing += (dt / st.forkT) * fast;
    if (dug === 0 && swing > 0.4) { dug = 1; dig(0); }
    if (dug === 1 && st.twice && swing > 0.62) { dug = 2; dig(st.forkD); }
    if (swing >= 1) swing = 0;
  }
  const suck = g.tool === 2 && work && lmb && !boxed && !blow && !grab && g.bagCount < st.bag; snd.vacuum(suck || blow); if (suck || shaken.size) vacuum(dt * fast, suck);
  press = false;
  // 種まき
  sowT -= dt; if (work && (rmb || key.has('KeyF')) && sowT <= 0) {
    sowT = 0.09; const o = fwd.y < -0.03 ? Math.min(5, ((eye.y - 0.1) / -fwd.y) * Math.hypot(fwd.x, fwd.z)) : 3, sx = eye.x + q.x * o, sz = eye.z + q.z * o; let n = 0;
    g.near(sx, sz, Math.max(0.36, st.sow), (i) => { if (g.crop[i] < 0) { g.plant(i, g.seed); crops.add(i, g); n++; sown++; if (n < 30) items.burst(0, cx(i), 0.05, cz(i), 1, 0.4); } }); if (n) snd.sfx('hover', 0.7, 0.6 + Math.random() * 0.2);
  }
  if (g.phase === 'day' && !idle && !stop) autoT = Math.min(st.auto, autoT + st.auto * dt); while (autoT >= 1) { autoT--; const i = g.nextEmpty(); if (i < 0) { autoT = 0; break; } g.plant(i, g.seed); crops.add(i, g); }
  if (stop) robots.pops(dt); else if (!idle) robots.update(dt, g, work, pos, belts, items, bot);
  if (!idle) items.update(dt, eye, hold, yaw, st, belts, hooks, suck ? inCone : undefined);
  belts.update(idle ? 0 : dt, st.beltV, toPit && (grab || (g.tool === 2 && g.bagCount > 0)), g.now);
  world.update(dt, pos, stage(g.clock / st.day, Math.max(0, g.clock - st.day))); held.update(dt, g, walk * v + 0.0001, mx / Math.max(dt, 0.004) / 60, my / Math.max(dt, 0.004) / 60, swing, suck || blow, grab); mx = my = 0;
  hints(toPit, !!spot && !toPit, near ? 1 : box ? 2 : 0, far, !!boxed); ui.update(dt); snd.update(dt);
  if ((saveT += dt) > 6) { saveT = 0; save(); }
}
/** 離したら入る所をねらっているか。穴は、だいたい向いていれば中へ入る */
function aimSpot(eye: THREE.Vector3, look0: number) {
  const thr = g.st.thr, dx = PIT.x - eye.x, dz = PIT.z - eye.z, d = Math.hypot(dx, dz), along = dx * q.x + dz * q.z, side = Math.abs(dx * q.z - dz * q.x), w = PIT.r * belts.mouth;
  if (along > 0 && d < thr + w && side < w + 0.35 && look0 > Math.min(along - w - 0.7, (along - w - 0.7) * 0.72 + 1.2)) return { x: PIT.x, y: 0, z: PIT.z, pit: true };
  if (look0 < thr) { const x = eye.x + q.x * look0, z = eye.z + q.z * look0; if (belts.at(x, z, 0.12) >= 0) { const c = belts.near(x, z, 1) ?? { x, z }; return { x: c.x, y: TOP + 0.1, z: c.z, pit: false }; } } return null;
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
function hints(pit: boolean, belt: boolean, loose: 0 | 1 | 2, far: boolean, boxed: boolean) {
  const st = g.st, busy = target >= 0 ? g.tug[target] / CROPS[g.crop[target]].tug : 0, on = !ui.paused && !fading, door = atDoor(), grab = items.grabbing, tank = g.tool === 2 && g.bagCount > 0, L = mouse('l'); let t = '';
  if (on) {
    // 言葉は、初めの数回だけ出す
    if (boxed) t = L + '長押し';
    else if (g.tool === 3) t = wantA && g.arms.length < 1 ? 'コンベアの横に置く' : g.belts.length < 3 ? `${L}置く ${mouse('r')}戻す <kbd>R</kbd>回す` : '';
    else if (door && g.phase === 'dusk' && !grab) t = '<kbd>E</kbd>';
    else if (grab) t = (pit || belt) && g.dropped < 12 ? '離す' : '';
    else if ((pit || belt) && tank) t = g.bagCount >= st.bag ? L + '出す' : '';
    else if (loose === 2) t = g.dropped < 80 ? L + '運ぶ' : '';
    else if (loose && g.dropped < 8) t = L + 'つかむ';
    else if (target >= 0 && g.picked < 5) t = L + '抜く';
    else if (!far && target < 0 && g.day > 1 && g.working && !loose) { let e = false; g.near(aim.x, aim.z, 0.3, (i) => { if (g.crop[i] < 0) e = true; }); if (e && !lmb && sown < 20 && st.auto < 3) t = mouse('r') + 'まく'; }
  }
  ui.aim(peel || busy, t); ui.carry(items.holding, st.hands, items.box?.bag ?? (g.tool === 2 ? g.bag : items.crates[0]?.bag));
  // 行き先の目印(穴か小屋)
  const home = g.phase === 'dusk' && !g.working && !grab, mail = !home && !grab && g.tool !== 3 && g.phase === 'day' && g.clock < 45 ? parcels.next : null, to = home ? DOOR : mail ?? PIT, m = Math.hypot(pos.x - to.x, pos.z - to.z), want = on && (home ? !door : mail ? !boxed && m > 1.5 : g.tool === 3 ? m > 5 : !pit && (grab || (tank && g.bagCount >= st.bag)) && (m > 5 || g.dropped < 6));
  if (want) { q.set(home ? DOOR.x - 0.5 : to.x, home ? 3.4 : 1.1, home ? DOOR.z - 0.9 : to.z).project(cam); const back = q.z > 1, sx = back ? (q.x > 0 ? -1 : 1) : Math.max(-1, Math.min(1, q.x)); ui.way(home ? 'door' : mail ? 'box' : 'hole', Math.max(80, Math.min(innerWidth - 80, (sx * 0.5 + 0.5) * innerWidth)), back ? innerHeight * 0.42 : Math.max(innerHeight * 0.24, Math.min(innerHeight * 0.75, (-q.y * 0.5 + 0.5) * innerHeight)), m); } else ui.way('');
}
options();
const draw = () => (ending ? r.render(world.scene, endCam) : g.phase === 'hut' ? r.render(hut.scene, hut.cam) : r.render(world.scene, cam));
let last = performance.now();
// 重いときは自動で軽くする(解像度 → 作物の影 → さらに解像度)
let slow = 0;
const frame = (now: number) => {
  const raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now; step(dt); draw();
  if (!ui.paused && g.phase !== 'hut' && raw < 0.5) { slow = Math.max(0, slow + (raw > 1 / 38 ? raw : -raw * 2)); if (slow > 2.5 && low < 3) { slow = 0; low++; options(); } }
};
if (test) Object.assign(window, { K: { a, THREE, CROPS, NODE, g, ui, step, items, crops, belts, world, hut, parcels, robots, putArm, layBelts, pos, PIT, bkey, putBelt, plan, setStock: (n: number) => { g.stock = n; ui.bars(); }, piece: (i: number, j: number, d: number) => { const p = plan(bkey(i, j), d); return p.ok && putBelt(p); }, spot: () => aimSpot(cam.position, 0), spot2: () => { q.set(-Math.sin(yaw), 0, -Math.cos(yaw)); return aimSpot(cam.position, look0); }, own: (...l: string[]) => { for (const k of l) g.own.add(k); g.refresh(); for (let i = 0; i < MAXN * MAXN; i++) if (g.crop[i] < 0) crops.remove(i); layBelts(); items.setCrates(crateN()); ui.bars(); }, bot: (n = 1) => { for (let i = 0; i < n; i++) { g.bots++; robots.add(0, 0, Math.PI); } robots.line(bz(1)); }, grow: () => { for (const i of g.cells()) { if (g.crop[i] < 0) g.crop[i] = g.seed; g.plant(i, g.crop[i], 1.3); crops.add(i, g); } g.grown = g.st.n; world.setField(g.grown, true); layBelts(); }, look: (y: number, p: number) => { yaw = y; pitch = p; }, lmb: (v: boolean) => { lmb = v; if (v) press = true; }, letGo, hold, rmb: (v: boolean) => { rmb = v; }, key, setTool, render: draw, info: () => r.info.render, cam, st: () => ({ target, swing, yaw, pitch, lmb }), play: () => { playing = true; ui.menu(false); }, goHome, sleep, MAXN, FIELD } });
else r.setAnimationLoop(frame);
