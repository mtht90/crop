import { tr } from './lang';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import './style.css';
import { loadAssets } from './assets';
import { Sound } from './audio';
import { Belts, TOP } from './belts';
import { CropView } from './crops';
import { WELL, AGE, BH, CELL, WARE, TRACKS, CROPS, DIR, FIELD, FRONT, GOALS, LAST, LONG, MAXN, NODE, NODES, OI, OJ, PIT, bi, bj, bkey, bx, bz, edge, goldIn, goldOut, pack, stageOf, usd, type Node, type WareId } from './data';
import { U } from './foliage';
import { Bombs, GiantView } from './extras';
import { FairView, grams } from './fair';
import { Feats } from './feats';
import type { Plant } from './genes';
import { Blood } from './blood';
import { Hut } from './hut';
import { LabView, type Spot } from './lab';
import { MAILS, deliver, settle } from './mail';
import { Phone } from './phone';
import { codeOf, key as keyCap, norm, setKeys } from './keys';
import { Radial } from './radial';
import { Stage } from './stage';
import { Vacuum } from './vac';
import { evening } from './sky';
import { HARDY, Items, spoil as spoilIn, toss, type Hooks } from './items';
import { Mower, type MowerHooks } from './mower';
import { Parcels } from './parcels';
import { Physics } from './physics';
import { Folk, type FolkHooks } from './folk';
import { Robots, type Cage, type RobotHooks } from './robots';
import { Game, TRY, TOUGH, along, base, cx, cz, type Belt, type Dock, type Single, type Tool } from './state';
import { Studio } from './studio';
import { setup } from './trial';
import { UI, mouse } from './ui';
import { Held } from './view';
import { RIM, Yard } from './yard';
import { FAIR, inLab, SOLID, DOOR, ROAM, SHOP, STAND, World, height } from './world';

const test = !__SITE__ && new URLSearchParams(location.search).has('test');
const canvas = document.querySelector<HTMLCanvasElement>('#view')!, load = document.createElement('div');
load.id = 'load'; load.innerHTML = tr('<img src="./logo.svg" alt=""><u><s></s></u><p>クリックではじめる</p>'); document.body.append(load);
/** 遊べない機械には、止まったままにせず理由を出す */
const halt = (s: string): Promise<never> => { load.className = 'halt'; load.innerHTML = `<img src="./logo.svg" alt=""><p>${s}</p>`; return new Promise(() => { /* ここで終わり */ }); };
if (!matchMedia('(any-pointer: fine)').matches && navigator.maxTouchPoints > 0) await halt(tr('PCで遊べます'));
const r = await (async () => { try { return new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch { return halt(tr('このブラウザでは3Dを表示できません。ブラウザを新しくするか、ほかのブラウザで開いてください')); } })();
r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NeutralToneMapping; r.toneMappingExposure = 1.02;
const cam = new THREE.PerspectiveCamera(72, 1, 0.05, 700); cam.rotation.order = 'YXZ';

const a = await loadAssets((k) => { load.querySelector('s')!.style.width = k * 100 + '%'; });
let binds: unknown; const stage0 = new URLSearchParams(location.search).get('title'); const g = new Game(), snd = new Sound(), world = new World(a), crops = new CropView(a), items = new Items(a, crops), belts = new Belts(a), held = new Held(a), hut = new Hut(a), blood = new Blood(a.tex.blood), parcels = new Parcels(a), robots = new Robots(a), mower = new Mower(a, crops), bombs = new Bombs(a), folk = new Folk(a, new THREE.Mesh(crops.items[0], crops.itemMat)), sucker = new Vacuum(a), giant = new GiantView(crops), yard = new Yard(a, crops), house = new LabView(a, crops), show = new FairView(a, crops), phone = new Phone(a);
world.stall(crops);
items.phys = await Physics.load(); world.onLand = () => items.phys?.ground();
const first = !g.load(); if (TRY >= 0) setup(g, TRY); else if (first) g.fresh(); { const k = g.readOpt(); setKeys(k); binds = k; }
await document.fonts.load('40px seed', '畑$1').catch(() => 0);
/** 店や井戸ができる前に置いた物が重なっていたら、手持ちに戻す */
{ const hit = (k: number) => inLab(bx(bi(k)), bz(bj(k)), 0.5) || (Math.abs(bx(bi(k)) - FAIR.x) < FAIR.w / 2 + 0.5 && Math.abs(bz(bj(k)) - FAIR.z) < 1) || Math.hypot(bx(bi(k)) - SHOP.x, bz(bj(k)) - SHOP.z) < 2.35 || SOLID.some(([x, z, r]) => Math.hypot(bx(bi(k)) - x, bz(bj(k)) - z) < r + 0.15); for (const b of g.belts.filter((q) => along(q).some(hit))) g.take(b); const n = g.arms.length, d = g.docks.length; g.arms = g.arms.filter((k) => !hit(k)); g.stockA += n - g.arms.length; g.docks = g.docks.filter((q) => !base(q).some(hit)); g.stockD += d - g.docks.length; for (const t of ['spr', 'bin', 'sort'] as const) for (const k of [...(t === 'spr' ? g.sprs : t === 'sort' ? g.sorts : g.bins.map((q) => q.k))]) if (hit(k)) g.takeOne(t, k); if (g.mower && (Math.hypot(g.mower.x - SHOP.x, g.mower.z - SHOP.z) < 2.6 || inLab(g.mower.x, g.mower.z, 1.2))) { g.mower.x = STAND.x + 1.6; g.mower.z = STAND.z + 1.2; } }
world.scene.add(crops.group, items.group, belts.group, parcels.group, robots.group, mower.group, bombs.group, giant.group, sucker.group, folk.group, yard.group, house.group, show.group, blood.group, cam); yard.onWet = (i) => crops.regrow(i, g); yard.solid = () => world.solid; yard.bare = (x, z) => world.bare(x, z) || (Math.abs(x) < U.field.value.x + 0.35 && z < -1.75 && z > -U.field.value.y - 0.5); parcels.set(g.parcels); cam.add(held.root, phone.group); settle(g); phone.sfx = (n, v, k) => snd.sfx(n, v, k); g.lay(); world.setField(g.grown, true); layBelts(); items.setCrates(crateN(), g.boxes); items.setBigs(g.big); if (g.mower) { mower.park(g.mower); mower.load.bag = CROPS.map((_, i) => g.mower!.bag[i] ?? 0); } world.setHut(hutN()); dirt(); built();
/** 温室と品評会の台を、いまの日に合わせる。まいている品種の見た目と、もちも */
function built() { house.build(g.house); show.update(0, g); world.setLab(g.house, !!g.fair); hut.cups(g.cups); CROPS.forEach((_, c) => { const b = g.lab.breed[c]; crops.wear(c, b ? g.lookOf(c, b.g) : null); HARDY[c] = g.last(c); }); solids(); }
/** 強化の数で、小屋が大きくなる */
function hutN() { return [18, 45, 80, 115].filter((n) => g.own.size >= n).length; }
function layBelts() { belts.lay(g.tiles, g.st, [...g.arms, ...g.docks.flatMap(base), ...g.sprs, ...g.bins.map((b) => b.k)]); yard.lay(g); items.tubs = yard.bins; items.gates = new Map(g.sorts.map((k) => { const d = DIR[g.tiles.get(k) ?? 0]; return [k, { k, x: bx(bi(k)), z: bz(bj(k)), dx: d[0], dz: d[1] }]; })); items.relay(belts); world.setPit(belts.cut); robots.lay(g.arms, pass, g.tiles, g.docks); folk.lay((i, j) => pass(i, j, true), [...g.tiles.keys()].filter(flows)); solids(); }
/** このます目のコンベアが、穴まで流れるか */
function flows(k: number) { for (let n = 0; n < 900; n++) { const d = g.tiles.get(k); if (d === undefined) return false; if (belts.drops(bi(k), bj(k), d)) return true; k = bkey(bi(k) + DIR[d][0], bj(k) + DIR[d][1]); } return false; }
/** 物理演算の、動かない物を置きなおす */
function solids() { items.phys?.lay(belts, [...world.solid, ...world.posts(), ...g.arms.map((k): [number, number, number] => [bx(bi(k)), bz(bj(k)), 0.3]), ...yard.bins.map((b): [number, number, number, number] => [b.x, b.z, 0.44, 0.95]), ...yard.sprs.map((b): [number, number, number, number] => [b.x, b.z, 0.2, 0.4]), ...(g.giant ? [[bx(bi(g.giant.k)), bz(bj(g.giant.k)), 0.8] as [number, number, number]] : [])], world.target.hw + 0.85, -2.85 - world.target.d, FRONT + 0.6); }
for (let i = 0; i < g.bots; i++) robots.add(0, 0, Math.PI, g.cages[i]); robots.line(bz(1)); folk.set(g.hands.length); folk.sold = (n, k) => { g.hands[n].done += k; g.rec.hauled += k; };
function crateN() { return g.st.crate ? 1 + g.extraBox : 0; }
for (const i of g.cells()) crops.add(i, g);

/** 温室: 見ている物 / 花粉をとった株 / 花を動かしている残り / かけ合わせた回数、植えた回数 */
let see: Spot | null = null, pollen: Plant | null = null, dab = 0, crossed = 0, potted = 0, dugOdd = 0, studyT = 0;
const pos = new THREE.Vector3(-0.9, 0, 1.5), vel = new THREE.Vector3(), key = new Set<string>(), fwd = new THREE.Vector3(), aim = new THREE.Vector3(), q = new THREE.Vector3();
let yaw = 0.02, pitch = -0.2, air = 0, walk = 0, bob = 0, mx = 0, my = 0, lmb = false, rmb = false, free = false, playing = false;
let target = -1, tugT = 0, tugAnim = 0, swing = 0, dug = 0, fading = false, mouseX = 0, mouseY = 0, sowT = 0, autoT = 0, throwT = 0, pulling = false, blowing = false, landT = 0, blowN = 0, saveT = 0, punch = 0, /** 夜になって、明かりがつくまでの秒 */ lit = 0, sown = 0, /** 種がないと知らせてからの秒 */ dryT = 0; /** ハンマーのため(0〜1)と、振りおろしの残り / 乗ったまま荷台をあけた回数 / 立っているルンバの高さ */ let charge = 0, slam = 0, rides = 0, tips = 0, thrown = 0, slams = 0, /** コンポスターに入れた回数 / 堆肥をとった、まいた回数 / 水をまいた秒 */ fed = 0, scoops = 0, spreads = 0, wetted = 0, /** 見ているコンポスター */ seenBin = -1, sockT = 0, /** 掃除機から吹き出した回数 / いま左クリックを離した / 吸うために押している */ outs = 0, freed = false, pumping = false, lastT = 0, wasL = false, /** 右クリックした瞬間 / つかんだ箱を右クリックで持っている */ pressR = false, byR = false, pourAt: { pit: boolean } | null = null;

let wiped = false, low = 0, began = false, /** しゃがみの切りかえ / しゃがみぐあい(0〜1) */ sit = false, duck = 0, outAt = -9e9; const studio = new Studio(a, crops, belts.ghost, yard), pics = studio.pics(), feats = new Feats(); /** いま抜いているのが、ルンバや農夫か */ let auto = false;
const ui = new UI(g, {
  front: { start: begin, opt: (k) => { binds = k === null ? undefined : k ?? binds; if (k === null) setKeys(null); g.writeOpt(binds); options(); }, wipe: () => { wiped = true; Game.wipe(); location.reload(); }, open: (n) => { save(); wiped = true; Game.pick(n); try { sessionStorage.setItem('karitori.go', '1'); } catch { /* なし */ } location.reload(); }, trial: (n) => { save(); wiped = true; try { sessionStorage.setItem('karitori.go', '1'); sessionStorage.setItem('karitori.try', String(n)); } catch { /* なし */ } location.reload(); }, cash: () => { g.coins += g.goal?.cost ?? 1e12; snd.sfx('coin', 0.7); ui.bars(); }, home: () => { ui.menu(false); g.clock = Math.max(g.clock, g.st.day + g.st.over + 1); g.phase = 'dusk'; void goHome(); }, quit: () => { if (TRY >= 0) return location.reload(); save(); playing = false; snd.play('day2'); ui.menu(true, true); ui.cut(); }, lang: () => { save(); wiped = true; try { sessionStorage.setItem('karitori.set', playing ? 'pause' : 'title'); } catch { /* なし */ } location.reload(); }, feats, trophy: (f) => trophy(f.k, f.gold), sfx: (k) => snd.sfx(k, k === 'hover' ? 0.35 : 0.5) }, sleep, leave: () => openStore(false),
  seeds: (c, n) => { const ok = g.buySeeds(c, n); snd.sfx(ok ? 'buy' : 'error', ok ? 0.6 : 0.35, 1.1); if (ok) { ui.bars(); save(); } return ok; },
  ware: (k) => { const ok = g.buyWare(k); snd.sfx(ok ? 'buy' : 'error', ok ? 0.8 : 0.4); if (ok) { ui.bars(); save(); } return ok; },
  bomb: () => { const ok = g.buyBomb(); snd.sfx(ok ? 'buy' : 'error', ok ? 0.8 : 0.4); if (ok) { ui.bars(); save(); } return ok; },
  wage: (i, w) => { const v = g.extra(i, w), ok = g.setWage(i, w); snd.sfx(!ok ? 'error' : v ? 'buy' : 'click', ok ? 0.7 : 0.4); if (ok) save(); return ok; }, faces: () => studio.folk(folk), chalk: house.chalk,
  lab: { crops: pics.crops, shot: (c, l) => studio.plant(`${c}${l.h}${l.c}${l.k}`, () => house.figure(c, l)), slide: (e, k) => studio.slide(e, k), close: () => openStore(false), tick: () => snd.sfx('hover', 0.5), chalk: () => snd.sfx('click', 0.5, 1.5), good: () => { snd.sfx('coin', 0.5, 1.3); save(); }, bad: () => snd.sfx('error', 0.35), redraw: () => house.redraw() },
  buy: (n) => { const ok = g.buy(n); snd.sfx(ok ? 'buy' : 'error', ok ? 0.8 : 0.4); if (ok) bought(n); return ok; }, hover: () => snd.sfx('hover', 0.35),
  all: () => { let n = 0; for (;;) { const l = NODES.filter((q) => g.canBuy(q) && q.id !== LAST).sort((x, y) => x.cost - y.cost)[0]; if (!l || !g.buy(l)) break; bought(l, true); n++; } snd.sfx(n ? 'buy' : 'error', 0.8); if (n) { ui.bars(); save(); } },
  sell: () => void sellFarm(), pay: () => void payDebt(), stay: () => void stay(),
}, pics, studio);
feats.onHit = (e) => { if ((e === 'stomp' || e === 'gasp' || e === 'late' || e === 'slap' || e === 'boom') && !g.marks.includes(e)) g.marks.push(e); };
feats.onGet = (l) => ui.feat(l, (f) => trophy(f.fig.k, f.fig.gold)); ui.onFeat = () => snd.sfx('fanfare', 0.55, 1.12);
/** 実績の飾り。動く物と農夫は、ここで組みたてる */
function trophy(k: number | string, gold = false) { return studio.trophy(k, gold, (n) => { if (n === 'arm') return robots.model(); if (n === 'folk') return folk.body(1, 'bag', 0.2); if (n === 'pot') { const o = a.make('pot'), f = house.figure(4, { h: 1, c: 0, k: 1 }); f.position.y = 0.26; o.add(f); return o; } if (n === 'blade') { const o = new THREE.Group(); o.add(a.rig('mowerReel'), a.rig('mowerHead')); return o; } if (n === 'mower') { const o = a.rig('mower'); o.add(a.rig('mowerReel'), a.rig('mowerHead')); return o; } return null; }); }
ui.gear = kindNow; ui.left = () => items.left + g.bagCount + robots.left + mower.left + folk.bags().flat().reduce((p, n) => p + n, 0); 
const stage = new Stage(a, crops, folk); world.scene.add(stage.group); stage.shot = +(stage0 ?? 1) || 0; ui.menu(true, true, first); ui.front.binds = binds; snd.play('day2');
{ const go = () => { void snd.unlock(); removeEventListener('pointerdown', go); removeEventListener('keydown', go); }; addEventListener('pointerdown', go); addEventListener('keydown', go); }
/** 読みこみ画面をたたむ。農場を選んで開きなおしたときは、クリックを待ってそのまま始める */
{ let go = false; try { go = !!sessionStorage.getItem('karitori.go'); sessionStorage.removeItem('karitori.go'); } catch { /* なし */ }
  let set = ''; try { set = sessionStorage.getItem('karitori.set') ?? ''; sessionStorage.removeItem('karitori.set'); } catch { /* なし */ } if (set) { if (set === 'pause') { began = true; ui.menu(true); } ui.front.open('set'); }
  if (go) { load.classList.add('ready'); const f = () => { if (!load.isConnected) return; load.remove(); removeEventListener('keydown', f); begin(); }; load.onclick = f; addEventListener('keydown', f); } else if (test) load.remove(); else requestAnimationFrame(() => { load.classList.add('bye'); setTimeout(() => load.remove(), 700); }); }
/** 朝のメールが届く */
let posted = false; function post(after: number) { posted = true; const n = deliver(g), day = g.day; if (n) { save(); setTimeout(() => { if (g.day === day && g.phase !== 'hut' && !phone.out) phone.ring(g, n); }, test ? 0 : after * 1000); } }
/** 遊びはじめる、または再開する */
function begin() {
  const title = ui.front.mode === 'title'; void snd.unlock(); playing = began = true; ui.menu(false); if (title) ui.cut(); if (ui.inHut) { snd.play('night'); return; }
  if (g.phase === 'hut') { ui.hut(true); if (g.moving) ui.openTree(true); else ui.report(); snd.play('night'); } else { snd.play(g.dark ? 'night' : g.day % 2 ? 'day1' : 'day2'); lock(); if (!posted) { posted = true; if (TRY > 0 || !g.mail!.length) post(1.2); } }
}

if (TRY >= 0 && NODE.get(GOALS[TRY - 1])?.fx.mow) { pos.set(-0.9, 0, 5.4); yaw = 0.6; } // 草刈り機の段階は、その前から
function options() { folk.gore = !!g.opt.gore; if (!folk.gore) { blood.clear(); for (const m of folk.men) { m.wound.value.set(0, 0, 0, 0); m.leak = 0; } } r.setPixelRatio(Math.min(devicePixelRatio, 2) * Math.min(1, g.opt.quality) * (g.opt.quality > 1 ? 1 : 0.9) * [1, 0.8, 0.8, 0.6][low]); crops.shadows(low < 2 && g.opt.quality >= 1); snd.setVol(g.opt.se * g.opt.all, g.opt.bgm * g.opt.all); r.toneMappingExposure = 1.02 * g.opt.bright; cam.fov = g.opt.fov; { const k = Math.tan((cam.fov * Math.PI) / 360) / Math.tan(Math.PI / 5); held.root.scale.set(k, k, 1); /* 視野を変えても、手の見え方は同じにする */ } ui.fps(g.opt.fps ? 0 : -1); resize(); }
function resize() { r.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); for (const c of [hut.cam, endCam, stage.cam]) { c.aspect = cam.aspect; c.updateProjectionMatrix(); } }
/** Esc の直後は、ブラウザがマウスを渡してくれないので、少し待ってからもう一度たのむ */
function lock() { const left = 1350 - (performance.now() - outAt); if (left > 0 && !test) { free = true; setTimeout(() => { if (playing && !ui.paused && !ui.inHut && !ui.store && !document.pointerLockElement) grabMouse(); }, left); return; } grabMouse(); }
function grabMouse() { free = false; try { const p = canvas.requestPointerLock() as unknown as Promise<void> | undefined; p?.catch?.(() => { free = true; }); } catch { free = true; } }
function setTool(t: Tool) { if (mower.on || (t === 1 && !g.st.fork) || (t === 2 && !g.st.vac) || (t === 3 && !g.gear) || (t === 4 && !g.st.ham) || (t === 5 && !g.bombs)) return; if (g.tool !== t) { if (t === 3) { letGo(false); back = g.tool; } else { want = null; ungrip(); hush(); belts.mark(null); picked = null; } turn = 0; prevTool = g.tool === 3 ? prevTool : g.tool; g.tool = t; swing = charge = 0; snd.sfx('click', 0.5); ui.bars(); } }
function bought(n: Node, many = false) {
  if (n.pt) return save();
  if (n.fx.fork) g.tool = 1; if (n.fx.vac) g.tool = 2; if (n.fx.ham) g.tool = 4; if (n.fx.hose) g.tool = 6; if (n.fx.sprR) yard.lay(g); if (/^c\d$/.test(n.id)) g.seed = +n.id[1];
  if (n.fx.fork || n.fx.vac || n.fx.ham || n.fx.hose || n.fx.bins || n.fx.sprs || n.fx.sorts || n.fx.farm || n.fx.mow || n.fx.field || /^c\d$/.test(n.id)) { if (!many) snd.sfx('fanfare', 0.5); }
  if (n.fx.field) { const old = g.grown; g.grown = g.st.n; world.setField(g.grown); layBelts(); for (const i of g.cells()) if (g.crop[i] < 0 && !g.active(i, old)) g.empty.push(i); } dirt();
  if (!many) { ui.bars(); save(); }
}
/** 土の色を、いまの質に合わせる */
function dirt() { const l = TRACKS[1].nodes; U.soil.value = l.filter((n) => g.own.has(n.id)).length / l.length; }
/** 店の画面。開いているあいだは時間が止まる */
function openStore(on: boolean) { if (on) { letGo(false); lmb = rmb = false; key.clear(); ui.openStore(true); document.exitPointerLock?.(); snd.sfx('door', 0.35, 1.4); } else { talk = -1; ui.openWage(-1); ui.openLab(''); ui.openStore(false); snd.sfx('click', 0.5); lock(); save(); } }
/** 農夫に話しかけて、日当を決める */
let talk = -1, talks = 0; function openWage(i: number) { talk = i; talks++; letGo(false); lmb = rmb = false; key.clear(); ui.openWage(i); document.exitPointerLock?.(); snd.sfx('click', 0.6, 0.9); }
function openLab(k: 'scope' | 'board') { letGo(false); lmb = rmb = false; key.clear(); ui.openLab(k); document.exitPointerLock?.(); snd.sfx('click', 0.6, 0.9); }
/** 見ている株 */
const plantAt = (s: Spot | null) => (!s || s.k === 'scope' || s.k === 'board' ? null : s.k === 'pot' ? g.lab.pots[s.i] : s.k === 'bed' ? g.lab.bed[s.i] ?? null : house.loose[s.i]?.q ?? null);
/** 花粉を、もう一方の株につける。同じ株に2回なら、自分どうし */
function brush(q: Plant) {
  if (!g.known(q)) return snd.sfx('error', 0.3); dab = 1; const p = house.at(see!, g); items.burst(2, p.x, p.y + 0.4, p.z, 10, 0.45);
  if (!pollen) { if (g.brushed) { snd.sfx('error', 0.3); return ui.toast(tr('かけ合わせは、また明日')); } pollen = q; house.pollen(true); return snd.sfx('cut', 0.4, 1.7); }
  if (pollen.c !== q.c) { snd.sfx('error', 0.3); return ui.toast(tr('同じ作物どうしだけ')); } if (!g.cross(pollen, q)) return; pollen = null; house.pollen(false); crossed++; snd.sfx('fanfare', 0.35, 1.3); items.burst(2, p.x, p.y + 0.4, p.z, 34, 0.9); ui.toast(tr`明日、花だんに${g.st.labK}株`); save();
}
/** 持っている株を離す。鉢を見ていれば植わり、顕微鏡なら空いた鉢へ */
function setDown() {
  const h = house.hand; if (!h) return; const L = g.lab, at = see?.k === 'pot' ? see.i : see?.k === 'scope' ? L.pots.findIndex((p, i) => !p && i < g.potN) : -1, into = (i: number) => { house.free(); const old = L.pots[i]; L.pots[i] = h.q; potted++; const p = house.at({ k: 'pot', i }, g); snd.sfx('cut', 0.6, 0.7); snd.sfx('poof', 0.3, 1.3); items.burst(0, p.x, p.y + 0.05, p.z, 6, 0.6); return old; };
  if (at >= 0) { const old = into(at); if (old) { if (h.from >= 0 && h.from < 100 && !L.pots[h.from]) L.pots[h.from] = old; else { house.take(old, -1, g, house.at({ k: 'pot', i: at }, g)); house.fall(q2.set(q.x * -1.2, 2.4, q.z * -1.2)); } } if (see?.k === 'scope') openLab('scope'); }
  else if (h.from >= 100 && inLab(pos.x, pos.z)) { house.free(); L.bed.push(h.q); snd.sfx('cut', 0.5, 0.8); } else if (h.from >= 0 && h.from < 100 && inLab(pos.x, pos.z) && !L.pots[h.from]) into(h.from);
  else { house.fall(q2.set(drift.x * 0.7, Math.min(3, Math.max(0, drift.y)), drift.z * 0.7)); snd.sfx('wind', 0.2, 1.4); } save();
}
/** 見ている株を、手で持ち上げる */
function lift() {
  const s = see, e = plantAt(s); if (!s || !e || !g.known(e)) return false; const p = house.at(s, g).clone(); if (s.k === 'pot') { g.lab.pots[s.i] = null; house.take(e, s.i, g, p); } else if (s.k === 'bed') { g.lab.bed.splice(s.i, 1); house.take(e, 100, g, p); } else { house.pick(s.i); house.take(e, -1, g, p); } snd.sfx('pop', 0.6, 0.9); items.burst(0, p.x, p.y, p.z, 5, 0.7); return true;
}
/** いま持っている作物を、品評会の台に置く */
function enterFair() {
  const f = g.fair; if (!f || f.mine || !show.look(cam.position, fwd)) return; const w = items.offer(f.c, false); if (!w) return; const n = g.show(w); show.put(); show.update(0, g); const p = show.spot(q2); if (n < 4) items.burst(1, p.x, p.y + 0.2, p.z, n === 1 ? 40 : 10, n === 1 ? 2.4 : 1.2); snd.sfx('coin', 0.7, 0.8); if (n < 4) snd.sfx('fanfare', n === 1 ? 0.8 : 0.4, n === 1 ? 1 : 1.2); ui.toast(tr`${n}位 ${grams(w)}`); if (n === 1) { punch = 1; hut.cups(g.cups); } save();
}
const atShop = () => Math.hypot(pos.x - STAND.x, pos.z - STAND.z) < 1.9;
/** コンベアなどを置く。turn: 回した向き / back: 終わったら戻る道具 / ghost: これから置く1本 / picked: 見ている、もう置いてある物 / grip: つかんで動かしている物(home: 元の場所へもどす、off: つかんだのが端から何ますめか) */
type Placed = { k: 'belt'; b: Belt } | { k: 'arm'; at: number } | { k: 'dock'; q: Dock } | { k: Single; at: number };
/** えらんだ、置く物(null なら、手元にある物から決める) */
let want: WareId | null = null;
let wantA = false, turn = 0, back: Tool = 0, ghost: (Belt & { ok: boolean }) | null = null, picked: Placed | null = null, grip: { k: Placed['k']; off: number; home: () => void } | null = null, moved = 0, peel = 0;
const hush = () => { ghost = null; belts.aim(null); robots.aim(-1, true); robots.aimDock(null); yard.aim(null); }, idOf = (p: Placed | null) => (!p ? null : 'b' in p ? p.b : 'q' in p ? p.q : p.k + p.at), same = (a: Placed | null, b: Placed | null) => idOf(a) === idOf(b);
/** つかんでいる物を、元の場所へもどす */
function ungrip() { if (!grip) return false; const h = grip.home; grip = null; turn = 0; h(); layBelts(); ui.bars(); return true; }
/** ルンバが通れるます目 */
function pass(i: number, j: number, over = false) { const k = bkey(i, j); if ((!over && g.tiles.has(k)) || g.arms.includes(k) || g.one('spr', k) || g.one('bin', k) || (over && g.one('sort', k)) || g.docks.some((e) => base(e)[1] === k) || (g.giant && Math.max(Math.abs(bi(g.giant.k) - i), Math.abs(bj(g.giant.k) - j)) < 2)) return false; return j <= 0 ? j > -g.grown / 2 && Math.abs(i) * CELL <= (g.grown * CELL) / 4 : canPut(i, j, true); }
function canPut(i: number, j: number, walk = false) {
  const x = bx(i), z = bz(j); if (Math.hypot(x - PIT.x, z - PIT.z) < 1.35 || edge(x, z) > -1 || Math.hypot(x - DOOR.x, z - DOOR.z) < 1 || Math.abs(i) > OI - 3 || world.blocked(x, z, 0.5)) return false;
  if (world.reserved(x, z) || (!walk && (g.one('spr', bkey(i, j)) || g.one('bin', bkey(i, j)))) || (!walk && g.docks.some((e) => base(e).includes(bkey(i, j))))) return false; return world.solid.every(([a, b, rr]) => Math.hypot(a - x, b - z) > rr + 0.15) && [-1, 1].every((s) => Math.abs(height(x + s * 0.4, z)) < 0.07 && Math.abs(height(x, z + s * 0.4)) < 0.07);
}
/** いま見ている所の近くで、アームを置けるます目。なければ -1 */
function armSpot(x: number, z: number) { let best = 1.9, r = -1; const i0 = Math.round(x / CELL), j0 = Math.round((z - bz(0)) / CELL); for (let j = j0 - 2; j <= j0 + 2; j++) for (let i = i0 - 2; i <= i0 + 2; i++) { const k = bkey(i, j), d = Math.hypot(bx(i) - x, bz(j) - z); if (d < best && !g.tiles.has(k) && !g.arms.includes(k) && canPut(i, j) && robots.site(k, g.tiles)) { best = d; r = k; } } return r; }
/** 充電台を置けるか。台とパネルの2ますがいる */
function dockOk(e: Dock) { return base(e).every((k) => !g.busy(k) && canPut(bi(k), bj(k)) && !(g.giant && Math.max(Math.abs(bi(g.giant.k) - bi(k)), Math.abs(bj(g.giant.k) - bj(k))) < 2)); }
function putDock(e: Dock) { if (!g.stockD || !dockOk(e)) return false; base(e).forEach(digUp); g.putDock(e); layBelts(); robots.thump(e.k); snd.sfx('cut', 0.8, 0.5); snd.sfx('poof', 0.4, 0.8); ui.bars(); return true; }
/** スプリンクラー・コンポスター・選別機を置けるか。選別機はコンベアの上、ほかは何もない所 */
function oneOk(t: Single, k: number) { return t === 'sort' ? g.tiles.has(k) && !g.one('sort', k) : !g.busy(k) && canPut(bi(k), bj(k)) && !(g.giant && Math.max(Math.abs(bi(g.giant.k) - bi(k)), Math.abs(bj(g.giant.k) - bj(k))) < 2); }
function putOne(t: Single, k: number) { if (!g.spare[t] || !oneOk(t, k)) return false; if (t !== 'sort') digUp(k); g.putOne(t, k); layBelts(); yard.thump(k); snd.sfx('cut', 0.8, 0.5); snd.sfx('poof', 0.4, 0.8); ui.bars(); return true; }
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
/** いま向いている向き */
const facing = () => (Math.abs(q.x) > Math.abs(q.z) ? (q.x > 0 ? 0 : 2) : q.z > 0 ? 1 : 3);
/** 置いてある物をしまう(手元の数にもどる) */
function stash(p: Placed) { if (p.k === 'belt') g.take(p.b); else if (p.k === 'arm') g.takeArm(p.at); else if (p.k === 'dock') g.takeDock(p.q); else g.takeOne(p.k, p.at); layBelts(); ui.bars(); }
/** これから置く物の種類。えらんでいなければ、手元にある物から。null はコンベアとアーム(コンベアの横を見ているとアーム) */
function kindNow(): WareId | null { if (want && g.stockOf(want)) return want; return g.stockD ? 'dock' : g.stock || g.stockA ? null : (['spr', 'bin', 'sort'] as const).find((t) => g.spare[t]) ?? null; }
function build(press: boolean) {
  const tap = rmb; rmb = false; const t = fwd.y < -0.03 ? ((cam.position.y - 0.12) / -fwd.y) * Math.hypot(fwd.x, fwd.z) : 99, o = Math.min(6.5, t), px = cam.position.x + q.x * o, pz = cam.position.z + q.z * o, i = Math.max(3 - OI, Math.min(OI - 3, Math.round(px / CELL))), j = Math.max(3 - OJ, Math.min(BH - OJ - 3, Math.round((pz - bz(0)) / CELL))), k = bkey(i, j);
  // もう置いてある物を見ていれば、つかむ・しまう・回す。手元に置く物が残っていてもできる
  if (!grip) {
    const near = (c: number) => Math.hypot(bx(bi(c)) - px, bz(bj(c)) - pz), was = g.docks.find((e) => base(e).some((c) => near(c) < 0.6)), b = g.owner.get(k), arm = g.arms.find((e) => near(e) < (b ? 0.45 : 0.75)), one = (['spr', 'bin', 'sort'] as const).map((t) => ({ k: t, at: [...(t === 'spr' ? g.sprs : t === 'sort' ? g.sorts : g.bins.map((e) => e.k))].find((e) => near(e) < (t === 'sort' ? 0.5 : 0.62)) })).find((e) => e.at !== undefined), p: Placed | null = one ? { k: one.k, at: one.at! } : was ? { k: 'dock', q: was } : arm !== undefined ? { k: 'arm', at: arm } : b && !(want === 'sort' && g.spare.sort) ? { k: 'belt', b } : null;
    if (!same(p, picked) && p) snd.sfx('hover', 0.35); picked = p; belts.mark(p && (p.k === 'belt' ? along(p.b) : p.k === 'dock' ? base(p.q) : [p.at]));
    if (p) {
      hush(); if (tap) { stash(p); picked = null; belts.mark(null); snd.sfx('pop', 0.5, 0.7); return; } if (!press) return;
      if (p.k === 'belt') { const b = p.b; grip = { k: 'belt', off: along(b).indexOf(k), home: () => { g.put(b); belts.thump(b); } }; turn = (b.d - facing() + 4) % 4; }
      else if (p.k === 'arm') { const at = p.at; grip = { k: 'arm', off: 0, home: () => { g.putArm(at); layBelts(); robots.thump(at); } }; }
      else if (p.k !== 'dock') { const { k: t, at } = p; grip = { k: t, off: 0, home: () => { g.putOne(t, at); layBelts(); yard.thump(at); } }; }
      else { const e = p.q; grip = { k: 'dock', off: 0, home: () => { g.putDock(e); layBelts(); robots.thump(e.k); } }; turn = (e.d - facing() + 4) % 4; }
      stash(p); picked = null; belts.mark(null); press = false; snd.sfx('pop', 0.6, 0.85);
    }
  } else if (tap) { ungrip(); hush(); snd.sfx('pop', 0.5, 0.7); return; }
  const done = () => { if (grip) { grip = null; moved++; } turn = 0; hush(); if (want && !g.stockOf(want)) want = null; ui.bars(); save(); }, no = () => { snd.sfx('error', 0.35); };
  let d = (facing() + turn) % 4; const kind = grip?.k ?? kindNow();
  // 充電台。R で向きを変える
  if (kind === 'dock') { const e = { k, d }, ok = dockOk(e); hush(); robots.aimDock(e, ok); if (press) { if (putDock(e)) done(); else no(); } return; }
  if (kind === 'spr' || kind === 'bin' || kind === 'sort') { hush(); const ok = oneOk(kind, k); yard.aim(kind, k, ok, g.tiles.get(k) ?? d); if (press) { if (putOne(kind, k)) done(); else no(); } return; }
  // アームは、コンベアの横を見ていれば置ける
  const spotA = kind === 'arm' || (!kind && g.stockA) ? armSpot(px, pz) : -1; wantA = g.stockA > 0 && spotA < 0 && (kind === 'arm' || (!kind && !g.stock));
  if (spotA >= 0 || wantA) { hush(); robots.aim(spotA >= 0 ? spotA : k, spotA >= 0); if (press) { if (putArm(spotA)) done(); else no(); } return; }
  if (!g.stock) { hush(); if (press) no(); return; }
  // 置いてあるコンベアの先の近くを見ていれば、その続きにぴったり合わせる
  const s0 = grip ? ahead(k, d, -grip.off) : k; let best = 2.3, at = g.tiles.has(s0) ? -1 : s0; for (const b of g.belts) { const c = tail(b); if (c < 0) continue; const m = Math.hypot(bi(c) - bi(s0), bj(c) - bj(s0)); if (m < best) { best = m; at = c; if (d === (b.d + 2) % 4) d = b.d; } }
  robots.aim(-1, true); robots.aimDock(null); ghost = at < 0 ? null : plan(at, d); if (press) { if (ghost?.ok && putBelt(ghost)) return done(); no(); }
  belts.aim(ghost);
}
/** これから置く物を回す。もう置いてある物を見ているときは、その場で回す(コンベアは流れが逆になる) */
function spin(d: number) {
  if (!picked) { if (grip ? grip.k === 'belt' || grip.k === 'dock' : [null, 'belt', 'dock'].includes(kindNow())) { turn = (turn + d + 4) % 4; snd.sfx('hover', 0.5); } return; }
  if (picked.k === 'belt') { const b = picked.b; b.k = ahead(b.k, b.d, b.n - 1); b.d = (b.d + 2) % 4; g.lay(); belts.thump(b); layBelts(); moved++; return snd.sfx('click', 0.5); }
  if (picked.k === 'dock') { const e = picked.q; g.takeDock(e); for (let n = 1; n < 5; n++) { const w = { k: e.k, d: (e.d + d * n) % 4 }; if (n < 4 && !dockOk(w)) continue; base(w).forEach(digUp); g.putDock(n < 4 ? w : e); layBelts(); robots.thump(e.k); ui.bars(); if (n < 4) moved++; picked = null; return snd.sfx(n < 4 ? 'click' : 'error', 0.5); } }
}
/** 段ボールを開ける */
function unpack(b: NonNullable<typeof parcels.next>) {
  parcels.open(b); g.parcels = g.parcels.filter((p) => p !== b.p); snd.sfx('poof', 0.8, 0.9); snd.sfx('fanfare', 0.4, 1.15); items.burst(0, b.x, b.y + 0.4, b.z, 12, 1.5); const { k, n } = b.p;
  if (k === 'bot') { for (let i = 0; i < n; i++) { g.bots++; robots.add(b.x + i * 0.9, b.z, 1.2); robots.bots[robots.bots.length - 1].up = 1; } ui.toast(tr`ルンバ ${g.bots}号`); } else if (k === 'crate') { for (let i = 0; i < n; i++) { g.extraBox++; items.setCrates(crateN()); const c = items.crates[items.crates.length - 1]; c.p.set(b.x + 0.9 + i * 1.1, 0, b.z - 0.5); c.from.copy(c.p); } ui.toast(tr`木箱 ${crateN()}つ`); } else { if (k === 'arm') g.stockA += n; else if (k === 'dock') g.stockD += n; else if (k === 'belt') g.stock += n; else g.spare[k as Single] += n; ui.toast(`${WARE[k].name} +${n}`); setTool(3); want = k; ui.bars(); } ui.bars(); save();
}
const wait = (s: number) => new Promise((f) => setTimeout(f, test ? 0 : s * 1000));
/** 小屋に入って、一日を終える */
async function goHome() {
  if (fading || g.phase !== 'dusk') return; letGo(false); if (mower.on) dismount(); charge = slam = 0; bombs.clear(); house.drop(); pollen = null; house.pollen(false); fading = true; snd.sfx('door', 0.8); ui.fade(true); lmb = rmb = false; key.clear(); await wait(0.38);
  const top = g.enter(); phone.close(); spoil(); ui.hut(true); document.exitPointerLock?.(); swing = 0; ui.report(top); save(); snd.play('night'); ui.fade(false); fading = false; if (top) snd.sfx('fanfare', 0.45);
}
/** 抜いてあった作物は、一晩でだめになる(穴やコンベアの上、木箱や荷台の中も)。夜通し運転があれば、その前に売る */
function golds() { const l = items.golds(); for (const b of [...robots.bags(), g.bag, mower.load.bag, ...folk.men.map((m) => m.cage.bag)]) goldIn(b).forEach((n, c) => { l[c] += n; }); return l; }
function spoil() {
  const au = golds(), l = items.loose(), add = (b: number[]) => b.forEach((n, c) => { l[c] += n; }); items.boxes().forEach(add); robots.bags().forEach(add); folk.bags().forEach(add); folk.empty(); add(g.bag); add(mower.load.bag);
  const n = l.reduce((a, b) => a + b, 0) + items.bigs.length; if (g.st.line) { l.forEach((k, c) => { g.later += k * g.value(c, true) + au[c] * g.goldValue(c); }); for (const k of items.bigs) g.later += g.giantValue(k.big!); g.sold += n; } else g.rec.lost += n;
  items.sweep(); items.setBigs([]); robots.empty(); g.bag = CROPS.map(() => 0); mower.load.bag = CROPS.map(() => 0); mower.load.coming = 0;
}
/** コンポスターから堆肥をとって、まく物を堆肥にする */
function scoop(i: number) { const b = yard.bins[i], n = b ? g.scoop(b.b) : 0; if (!n) return snd.sfx('error', 0.3); b.pop = 1; scoops++; g.spread = true; snd.sfx('poof', 0.6, 0.6); snd.sfx('pop', 0.5, 0.7); items.burst(0, b.x, 1, b.z, 12, 1.2); ui.toast(tr`堆肥 +${n.toLocaleString('en-US')}`); ui.bars(); save(); }
/** 農場を売って、ポイントを使う画面へ */
async function sellFarm() {
  if (fading || !g.canSell) return; fading = true; snd.sfx('fanfare', 0.6, 0.85); ui.fade(true); await wait(0.6); g.sell(); dirt();
  items.sweep(); items.setCrates(0, [], true); items.setBigs([]); robots.clear(); folk.set(0); mower.load.bag = CROPS.map(() => 0); mower.park(); parcels.set([]); layBelts(); yard.dry(); house.dawn(); built(); for (let i = 0; i < MAXN * MAXN; i++) crops.remove(i); ui.bars(); save(); ui.openTree(true); ui.fade(false); fading = false;
}
/** 新しい農場の1日目 */
async function moveIn() {
  fading = true; snd.sfx('click', 0.6); lock(); ui.fade(true); await wait(0.6); g.settleIn(); folk.set(g.hands.length); dirt(); back = 0; world.setHut(hutN()); items.setCrates(crateN(), [], true); parcels.set(g.parcels); world.setField(g.grown, true); layBelts(); built(); for (const i of g.cells()) if (g.crop[i] >= 0) crops.add(i, g); wake(); await wait(0.25); ui.fade(false); fading = false; ui.toast(tr`${g.farm}つめの農場`);
}
/** 借金を返す。夕方の農場をながめて終わる */
/** 手元に、2種類より多く置く物があるか / 離せばコンポスターに入る所か */
const many = () => GEAR.filter((k) => g.stockOf(k) > 0).length > 1, seenTub = () => yard.look(cam.position, fwd, g.st.thr + 0.6) >= 0;
let ending = 0; const endCam = new THREE.PerspectiveCamera(48, 1, 0.1, 700);
async function payDebt() {
  if (fading || !g.pay()) return; fading = true; snd.sfx('buy', 0.8); ui.fade(true); await wait(0.8); save(); ending = 0.001; held.root.visible = false; ui.ending(true); snd.play('day2'); ui.fade(false); fading = false; await wait(0.5); snd.sfx('fanfare', 0.7);
}
async function stay() { if (fading) return; fading = true; ui.fade(true); await wait(0.5); ending = 0; held.root.visible = true; ui.ending(false); ui.openTree(true); snd.play('night'); ui.fade(false); fading = false; }
/** 玄関の前に立って、朝を始める */
function wake() { blood.clear(); sta = g.st.sta; winded = false; mower.park(); pos.set(DOOR.x + 0.9, 0, DOOR.z + 0.2); vel.set(0, 0, 0); yaw = -0.98; pitch = -0.08; autoT = 0; robots.line(bz(1)); folk.set(g.hands.length); ui.hut(false); ui.bars(); post(1.6); save(); ui.saved(); snd.play(g.day % 2 ? 'day1' : 'day2'); snd.sfx('rooster', 0.35); }
/** 寝て、次の日の朝にする */
async function sleep() {
  if (fading || g.phase !== 'hut' || ui.deal) return; if (g.moving) return moveIn(); fading = true; fading = true; snd.sfx('click', 0.6); lock(); ui.fade(true); await wait(0.45);
  g.lay(); const n = g.st.n;
  const late = g.sleep(); yard.dry(); g.grown = n; items.setCrates(crateN(), [], true); parcels.set(g.parcels); if (g.tool === 3) setTool(back); world.setField(n, true); layBelts(); for (let i = 0; i < MAXN * MAXN; i++) if (g.crop[i] >= 0 && g.active(i)) crops.add(i, g); else crops.remove(i); const rose = g.house && !house.open; house.dawn();
  const grew = hutN() > world.hutLevel; world.setHut(hutN()); built(); if (g.house) ui.lab.paint(); wake(); await wait(0.25); ui.fade(false); fading = false;
  if (grew || rose) snd.sfx('fanfare', 0.5, 0.9);
  const news = [tr`${g.day}日目` + (late >= 1 ? ` +${usd(late)}` : '')]; if (rose) news.push(tr('温室ができた')); if (grew) news.push(tr('小屋が大きくなった')); if (g.fair) news.push(tr`きょうは${CROPS[g.fair.c].name}の品評会`); const won = g.solved ? tr`決まりが${g.solved}つわかった` : ''; if (won) news.push(won); if (g.giant) news.push(tr`巨大${CROPS[g.giant.c].name}が見つかった`); if (g.owed) news.push(tr('日当が足りない')); const day = g.day;
  news.forEach((t, i) => { if (i) setTimeout(() => { if (g.day === day && g.phase !== 'hut') { ui.toast(t); if (t === won) snd.sfx('fanfare', 0.4, 1.2); } }, test ? 0 : i * 2300); else ui.toast(t); });
}

addEventListener('resize', resize);
addEventListener('keydown', (e) => {
  if (ui.paused) { if (!load.isConnected) ui.front.press(e); return; } const code = norm(e.code); if (e.ctrlKey && playing) e.preventDefault();
  if (code === 'Tab' && !ui.paused && !ui.inHut) return e.preventDefault();
  if (e.code === 'Space' && ui.shop && !ui.paused && !fading) { e.preventDefault(); if (!e.repeat) void sleep(); return; }
  if (ui.store && !ui.paused) { if ((code === 'Escape' || code === 'KeyE') && !e.repeat) { e.preventDefault(); openStore(false); } return; }
  if (code === 'Escape' && ui.deal && !ending) return ui.ask(false);
  if (code === 'Escape' && ui.inHut && !fading) return pause();
  if (ui.paused || ui.shop || ui.inHut || fading) return;
  if (code === 'KeyE' && atDoor() && g.phase === 'dusk') { if (!e.repeat) void goHome(); return; }
  if (code === 'KeyE' && !e.repeat && g.tool !== 3 && !mower.on && !items.grabbing && atShop()) return openStore(true);
  if (code === 'KeyE' && !e.repeat && see && g.tool !== 3 && !mower.on && !items.grabbing && !house.hand) { if (see.k === 'scope' || see.k === 'board') return openLab(see.k); const p = see.k === 'loose' ? null : plantAt(see); if (p) return brush(p); }
  if (code === 'KeyE' && !e.repeat && seenBin >= 0) return void scoop(seenBin);
  if (code === 'KeyE' && !e.repeat && g.tool !== 3 && !mower.on && !items.grabbing && seenMan >= 0) return openWage(seenMan);
  if (code === 'KeyE' && !e.repeat && g.tool !== 3 && (mower.on || (g.power && mower.near(pos) && !items.grabbing))) { if (mower.on) dismount(); else mount(); return; }
  if (code === 'ControlLeft' && !e.repeat) sit = !!g.opt.duck && !sit; if (code === 'Space' || code === 'ShiftLeft') sit = false;
  if (code === 'KeyM') { if (!e.repeat) phone.toggle(g); return; }
  key.add(code); if (code === 'Space' || e.altKey) e.preventDefault();
  if (code === 'Digit1') setTool(0); if (code === 'Digit2') setTool(1); if (code === 'Digit3') setTool(2); if (code === 'Digit4') setTool(g.tool === 3 ? back : 3); if (code === 'Digit5') setTool(4); if (code === 'Digit6') setTool(5); if (code === 'Digit7') setTool(6); if (g.tool === 3) { if (code === 'KeyR' || code === 'KeyE') spin(1); }
  if ((code === 'KeyQ' || code === 'KeyF') && !e.repeat && !mower.on) openWheel(code);
});
addEventListener('keyup', (e) => { const code = norm(e.code); key.delete(code); if (code === wheelKey) closeWheel(); });
addEventListener('blur', () => { closeWheel(false); key.clear(); lmb = rmb = false; });
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) { free = false; return; } outAt = performance.now(); if (playing && !ui.shop && !ui.store && !ui.inHut && !fading && !free) pause(); });
document.addEventListener('pointerlockerror', () => { free = true; });
document.addEventListener('visibilitychange', () => { snd.hold(document.hidden); if (document.hidden) save(); });
addEventListener('pagehide', save);
canvas.addEventListener('mousedown', (e) => { if (ui.paused || ui.shop || ui.store || ui.inHut || fading) return; if (!document.pointerLockElement && !free) lock(); if (wheel.on) { if (e.button === 0) closeWheel(); return; } if (phone.near) return phone.close(); if (e.button === 0) { lmb = true; tugT = Math.min(tugT, 0.05); press = true; } if (e.button === 2) rmb = pressR = true; });
addEventListener('mouseup', (e) => { if (e.button === 0) { freed = lmb; lmb = false; } if (e.button === 2) rmb = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('mousemove', (e) => { mouseX = (e.clientX / innerWidth) * 2 - 1; mouseY = (e.clientY / innerHeight) * 2 - 1; if (ui.paused || ui.shop || ui.store || ui.inHut || fading || !(document.pointerLockElement || free)) return; if (wheel.on) { if (wheel.move(e.movementX, e.movementY)) snd.sfx('hover', 0.4); return; } look(e.movementX, e.movementY); });
addEventListener('wheel', (e) => { if (!ui.paused && !ui.shop && !ui.store && !ui.inHut) { if (phone.near) phone.turn(g, e.deltaY > 0 ? 1 : -1); else if (g.tool === 3) spin(e.deltaY > 0 ? 1 : 3); else cycle(e.deltaY > 0 ? 1 : -1); } }, { passive: true });
/** 物が転がれる床の高さ */
const floor = (x: number, z: number) => (belts.at(x, z) >= 0 ? TOP : height(x, z));
let press = false, look0 = 99;
/** ラジアルメニュー。Q 道具 / F 種。短く押すだけなら、Q は前の道具、F は次の種 */
const wheel = new Radial(); document.querySelector('#hud')!.append(wheel.el); let wheelKey = '', wheelT = 0, prevTool: Tool = 0;
const wheelNow = (k: string) => (k === 'KeyQ' ? g.tool : g.tool === 3 ? Math.max(0, GEAR.indexOf((kindNow() ?? 'belt') as (typeof GEAR)[number])) : g.spread ? CROPS.length : g.seed);
function openWheel(k: string) { const l = k === 'KeyQ' ? ui.toolSlices() : g.tool === 3 ? ui.gearSlices() : ui.seedSlices(); if (l.filter((q) => !q.off).length < 2) return; lmb = rmb = false; wheelKey = k; wheelT = performance.now(); wheel.open(l, wheelNow(k)); snd.sfx('hover', 0.5, 0.8); }
function closeWheel(ok = true) {
  if (!wheel.on) return; const k = wheelKey, now = wheelNow(k), n = wheel.close(); wheelKey = ''; if (!ok) return;
  if (k === 'KeyQ') { if (n >= 0 && n !== now) setTool(n as Tool); else if (n === now && performance.now() - wheelT < 220) setTool(g.tool === 3 ? back : prevTool); }
  else if (g.tool === 3) { if (n >= 0) { ungrip(); want = GEAR[n]; picks++; snd.sfx('click', 0.5); ui.bars(); } }
  else if (n >= 0 && n !== now) { g.spread = n === CROPS.length; if (!g.spread) g.seed = n; snd.sfx('click', 0.5); ui.bars(); } else if (n === now && performance.now() - wheelT < 220) cycle(1);
}
function look(dx: number, dy: number) { const s = 0.0021 * g.opt.sens; dx = Math.max(-250, Math.min(250, dx)); if (g.opt.flip) dy = -dy; yaw -= dx * s; pitch = Math.max(-1.45, Math.min(1.35, pitch - dy * s)); mx += dx; my += dy; }
function cycle(d: number) { const own = CROPS.map((_, i) => i).filter((i) => g.has(i)); if (g.dung) own.push(CROPS.length); if (own.length < 2) return; const n = own[(own.indexOf(g.spread ? CROPS.length : g.seed) + d + own.length) % own.length]; g.spread = n === CROPS.length; if (!g.spread) g.seed = n; snd.sfx('hover', 0.5); ui.bars(); }
function pause() { letGo(false); ui.menu(true); lmb = rmb = false; key.clear(); save(); }
addEventListener('beforeunload', (e) => { if (playing && !test && (key.has('ControlLeft') || codeOf('crouch').startsWith('Control'))) { save(); if (key.has('ControlLeft')) e.preventDefault(); } });
function save() { if (wiped || (first && !began)) return; g.big = items.bigList(); g.mower = g.st.mow ? { x: mower.pos.x, z: mower.pos.z, yaw: mower.yaw, bag: mower.load.bag } : null; g.save(folk.bags().reduce((l, b) => l.map((n, c) => n + b[c]), items.loose()), items.boxes(), robots.bags(), golds()); }

const atDoor = () => Math.hypot(pos.x - DOOR.x, pos.z - DOOR.z) < 2.3;
/** 朝のコーヒーの速さ */
const pep = () => (g.st.pep && g.morning ? 1.4 : 1);
// スタミナ。体を使うと減り、少し休むともどる。空になると息が切れて、3割もどるまで動きがおそい(操作は止めない)
let sta = g.st.sta, calm = 0, winded = false; /** 切れたら、ここまで戻るまで、歩く・つかむ・離す以外はできない */ const BREATH = 0.5;
const deny = () => { snd.sfx('error', 0.3); ui.gasp(); };
const spend = (n: number) => { if (g.tool === 3) return; sta -= n * g.st.staU; calm = 0.55; if (sta <= 0) { sta = 0; if (!winded) { winded = true; feats.hit('gasp'); snd.sfx('wind', 0.6, 0.55); } } };
const rest = (dt: number, still: boolean) => { if ((calm -= dt) <= 0 && sta < g.st.sta) sta += g.st.staR * (g.st.sta / 100) * (still ? 1.5 : 1) * dt; sta = Math.min(sta, g.st.sta); if (winded && sta >= g.st.sta * BREATH) winded = false; };
/** 1株を抜く。to: 0 その場に落とす(ころころを買えば、近くのコンベアへ飛ぶ) / 1 掃除機へ */
function pluck(i: number, to: 0 | 1, vx: number, vy: number, vz: number, byTool = false, cage: Cage | null = null, direct = false) {
  const st = g.st, c = g.crop[i], x = cx(i), z = cz(i), n = Math.random() < st.dbl + (g.rich[i] ? st.richD : 0) ? 2 : 1, a = AGE[g.stage(i)], gr = g.fair && !g.fair.mine && g.fair.c === c ? g.grams(i) : 0; let k0, au = 0; g.clear(i); crops.remove(i); if (g.rich[i]) g.rich[i]--; g.picked += n; g.rec.got[c] += n; if (!auto) feats.own += n;
  if (byTool && Math.random() < st.replant) { g.plant(i, g.seed); crops.add(i, g); }
  if (st.gold && Math.random() < st.gold * (st.dawn && g.morning ? 4 : 1)) { au = 1; items.burst(2, x, 0.4, z, 16, 1.1); if (!auto) snd.sfx('fanfare', 0.22, 1.7); }
  const b = to === 0 && st.hop && g.power && !cage && !direct ? belts.near(x, z, st.hop) : null; q2.set(x, 0.25, z);
  if (cage) { const k = (k0 = items.spawn(c, x, 0.25, z, q2.set(0, 0, 0), 6, n, false, a)); k.box = cage; cage.coming += n; } else if (b) k0 = items.spawn(c, x, 0.25, z, toss(q2, b.x + (Math.random() - 0.5) * 0.4, 0.35, b.z + (Math.random() - 0.5) * 0.4, 0.5 + b.d * 0.09 + Math.random() * 0.12), 0, n, true, a); else k0 = items.spawn(c, x, 0.25, z, q2.set(vx, vy, vz), to, n, false, a); if (gr) k0.gr = gr; k0.au += au;
  items.burst(0, x, 0.08, z, to ? (byTool ? 2 : 9) : 3, to ? 1 : 1.5);
}
const q2 = new THREE.Vector3(), hand = new THREE.Vector3(), hand2 = new THREE.Vector3(), hold = new THREE.Vector3(), was = new THREE.Vector3(), drift = new THREE.Vector3(), jit = (k: number) => (Math.random() - 0.5) * k;
/** つかんでいる物を離す。toss が真なら、ねらった穴やコンベアへ放りこむ */
function letGo(aimed: boolean) {
  setDown(); if (!items.grabbing) return; if (aimed) enterFair(); if (!items.grabbing) return; if (aimed) spend(items.box?.big !== undefined ? 8 : items.box ? 4 : 1); const to = aimed ? aimSpot(cam.position, look0) : null, big = !!items.box, v = drift.clone(); v.y = Math.max(-1.5, Math.min(4.2, v.y)); const k = Math.min(1, ((big ? 2.6 : 5.5) + g.st.thr * (big ? 0.3 : 0.5)) / Math.max(0.1, Math.hypot(v.x, v.z))); v.x *= k; v.z *= k;
  const tub = to?.tub ?? -1; if (tub >= 0 && items.box) { const k = items.box; if (k.big === undefined) { items.pour(k, items.tubs[tub]); snd.sfx('poof', 0.5, 0.8); } v.set(-q.x * 0.6, 1, -q.z * 0.6); }
  // コンベアへは、中身だけあける。空の箱は足もとに残る(「帰ってくる箱」があれば、畑へ飛んで帰る)
  const lay = !!to && !to.pit && tub < 0 && !!items.box && items.box.big === undefined && items.box.bag.some((n) => n > 0); if (lay) { const k = items.box!, n = k.bag.reduce((x, y) => x + y, 0); if (n >= g.st.bag) { feats.hit('full'); if (g.st.bulk) { const e = k.bag.reduce((x, y, c) => x + (y ? y * g.value(c, true) : 0), 0) * g.st.bulk; g.gain(e); ui.earn(e); snd.sfx('coin', 0.7, 0.8); } } items.tip(k, belts.at(to!.x, to!.z, 0.3), to!.x, to!.z, belts); snd.sfx('poof', 0.55, 0.9); v.set(-q.x * 2.2, 1.7, -q.z * 2.2); }
  items.release(to && !((tub >= 0 || lay) && items.box) ? { ...to, y: to.pit ? 0 : to.y } : null, v); if (lay) items.fetch(g.st); throwT = 0.15; snd.sfx('wind', to ? 0.5 : 0.2, big ? 0.8 : 1.4); held.play(to ? 'punch' : 'put', 2.4, 0.12);
}
/** 掃除機の中身を、穴やベルトへ吹き出す */
function spit(dt: number, x: number, z: number, y: number) {
  const wide = y > 0 ? 0.5 : 0.9; // コンベアへは、こぼれないようにせまく
  const n = g.bagCount; if (!n) return; blowN += Math.max(14, g.st.bag * 0.7) * g.st.blow * dt; throwT = 0.1;
  for (let k = 0; k < 2 && blowN >= 1; k++) { const c = g.bag.findIndex((b) => b > 0); if (c < 0) break; const m = Math.min(g.bag[c], Math.ceil(blowN / 2)), au = goldOut(g.bag, c, m); blowN -= m; g.bag[c] -= m; hand.copy(sucker.tip); hand.y = Math.max(0.35, hand.y); const d = Math.hypot(x - hand.x, z - hand.z); items.spawn(c, hand.x, hand.y, hand.z, toss(hand, x + jit(wide), y, z + jit(wide), 0.24 + d * 0.045), 0, m, true, g.age[c], au); }
  snd.sfx('pop', 0.35, 1 + Math.random() * 0.4); held.kick(0.3);
}
/** 穴に入ったときの、音とコイン */
/** 穴までの遠さで、音とゆれが小さくなる */
const byPit = () => Math.max(0.3, 1 - Math.hypot(pos.x - PIT.x, pos.z - PIT.z) / 45);
belts.onMove = (open) => snd.sfx(open ? 'open' : 'shut', (open ? 0.5 : 1) * byPit());
belts.onShut = () => { const k = byPit(); bob = -0.12 * k; punch = Math.max(punch, k); for (let i = -2; i <= 2; i++) items.burst(0, PIT.x + jit(0.1), 0.05, PIT.z + i * 0.42 * g.st.mouth, 5, 1.1); };
/** 金の作物が穴に入った。入った額を返す。つづけて入ったら、まとめて知らせる */
let goldV = 0, goldT = 0;
function jackpot(c: number, n: number, a: number) { if (!n) return 0; const v = g.golden(c, n, a); goldV += v; return v; }
function cheer(v: number, n: number, s = 1) { ui.earn(v); snd.sfx('coin', 0.5, [1.12, 0.95, 0.82, 0.7][s] + g.combo * 0.25 + Math.random() * 0.15); items.burst(1, PIT.x + jit(0.8), 0.45, PIT.z + jit(0.8), Math.min(12, 1 + Math.ceil(Math.log2(n + 1))), 1.3); }
const hooks: Hooks = {
  take: (c, m, a = 0, au = 0) => { const free = g.st.bag - g.bagCount; if (!m) return free > 0 ? 0 : -1; const k = Math.min(free, m); if (k > 0) { pack(g, c, k, a, au); held.kick(0.5); if (g.tool === 2) sucker.gulp(); snd.sfx('pop', 0.35, 1.3 + Math.random() * 0.4); } return Math.max(0, k); },
  pit: (c, n, rail, a, s, au) => { if (rail) feats.hit('rail'); cheer(g.drop(c, n, rail, a, s) + jackpot(c, au, a), n, stageOf(a)); },
  bin: (i, c, n) => { yard.feed(i, c, n); const b = items.tubs[i], d = Math.hypot(b.x - pos.x, b.z - pos.z); fed++; snd.sfx('cut', 0.5 / (1 + d * 0.15), 0.55 + Math.random() * 0.2); items.burst(0, b.x, 1, b.z, 2, 0.7); },
  gate: (k, bad) => { yard.stamp(k); const d = Math.hypot(bx(bi(k)) - pos.x, bz(bj(k)) - pos.z); if (d < 14) snd.sfx(bad ? 'pop' : 'cut', 0.3 / (1 + d * 0.3), bad ? 0.6 : 1.5); },
  giant: (c, rail) => { feats.hit('giant'); const v = g.giantValue(c); g.gain(v); cheer(v, 60); ui.toast(tr`巨大${CROPS[c].name} +${usd(v)}`); snd.sfx('fanfare', 0.6, rail ? 1.1 : 1); snd.sfx('coin', 0.8, 0.7); items.burst(1, PIT.x, 0.5, PIT.z, 26, 2.2); },
  crate: ({ bag, age }, full, rail, s) => { let v = 0, n = 0; bag.forEach((b, c) => { if (b) { v += g.drop(c, b, rail, age[c], s) + jackpot(c, goldIn(bag)[c] ?? 0, age[c]); n += b; } }); if (!n) return; if (full) feats.hit('full'); cheer(v, n); snd.sfx('poof', 0.7, 0.8); if (full && g.st.bulk) { const e = v * g.st.bulk; g.gain(e); ui.earn(e); snd.sfx('coin', 0.7, 0.8); items.burst(1, PIT.x, 0.4, PIT.z, 10, 1.6); } },
  boxed: () => snd.sfx('pop', 0.3, 1.2 + Math.random() * 0.4),
  land: (big) => { if (landT > 0) return; landT = 0.06; if (big) snd.sfx('thud', 0.7, 0.9 + Math.random() * 0.15); else snd.sfx('cut', 0.22, 0.8 + Math.random() * 0.2); },
};
/** 巨大作物をたたく。抜けたら、ころがり出てくる */
function yank(n: number) {
  const e = g.giant; if (!e || !g.working) return; e.hp -= n; giant.kick(Math.min(1, 0.35 + n * 0.2)); items.burst(0, giant.x + jit(1.2), 0.15, giant.z + jit(1.2), Math.min(10, 2 + Math.ceil(n * 2)), 1.2);
  if (e.hp > 0) return; g.uproot(); layBelts(); items.addBig(e.c, giant.x, giant.z, new THREE.Vector3(-q.x * 1.2, 5.2, -q.z * 1.2)); items.burst(0, giant.x, 0.2, giant.z, 26, 2.6); bombs.ring(giant.x, giant.z, 2.4); snd.sfx('pop', 1, 0.5); snd.sfx('poof', 0.9, 0.7); snd.sfx('fanfare', 0.5); ui.toast(tr`巨大${CROPS[e.c].name}`); punch = 1; save();
}
/** x, z から r の中に、巨大作物があるか */
const byGiant = (x: number, z: number, r: number) => !!g.giant && Math.hypot(giant.x - x, giant.z - z) < r + 0.8;
/** ハンマー。まわりの作物を抜いて、向いているほうへ飛ばす */
function smash(k: number) {
  const st = g.st, R = st.hamR * (0.62 + 0.38 * k), T = st.hamT * (0.55 + 0.45 * k), x = pos.x + q.x * (0.9 + R * 0.75), z = pos.z + q.z * (0.9 + R * 0.75), hit: number[] = []; slams++; punch = 1; bob = -0.12;
  if (g.working) { g.near(x, z, R, (i) => { if (g.ripe(i)) hit.push(i); }); if (byGiant(x, z, R)) yank(4 + 5 * k); }
  const fly = (px: number, pz: number) => { const far = T * (0.8 + Math.random() * 0.4); return toss(q2.set(px, 0.25, pz), px + q.x * far + jit(0.8), 0.1, pz + q.z * far + jit(0.8), 0.5 + far * 0.045 + Math.random() * 0.1); }; if (hit.length >= 50) feats.hit('ham');
  items.blow(x, z, R + 0.2, (e) => { e.v.copy(fly(e.p.x, e.p.z)); }); for (const i of hit) { const v = fly(cx(i), cz(i)), [a, b, c] = [v.x, v.y, v.z]; pluck(i, 0, a, b, c, true, null, true); }
  folk.blast(x, z, R + 0.3, 1.4 + k, items, man, { x: q.x, z: q.z });
  bombs.ring(x, z, R); items.burst(0, x, 0.1, z, 14, 2); snd.sfx('poof', 0.8, 0.55); snd.sfx('cut', 0.9, 0.45); if (hit.length) snd.sfx('pop', 0.8, 0.7);
}
/** げんこつを振る。n: ねらっている農夫(いなければ -1)。振っているあいだに前へ来た農夫にも当たる */
function sock(n: number) {
  spend(n < 0 ? 1.5 : 3); sockT = 0.32; tugT = Math.max(tugT, 0.2); if (g.now - chainT > 1.7) chain = 0; fist = -fist; const side = fist; held.jab(side, chain >= 2); if (n >= 0) { const m = folk.men[n], d = Math.hypot(m.x - pos.x, m.z - pos.z); if (d > 1.15) { vel.x += q.x * Math.min(3.4, (d - 1.05) * 5); vel.z += q.z * Math.min(3.4, (d - 1.05) * 5); } } snd.sfx('wind', 0.6, (chain >= 2 ? 1.05 : 1.4) + Math.random() * 0.2);
  setTimeout(() => { if (g.phase === 'hut' || ui.paused) return; const k = n >= 0 ? n : folk.reach(cam.position, fwd), hit = k >= 0 ? folk.slap(k, fwd.x, fwd.z, man, side) : 0; if (hit) { chain = hit > 1 ? 0 : chain + 1; chainT = g.now; punch = 1; freeze = hit > 1 ? 0.13 : 0.065; shake = Math.max(shake, hit > 1 ? 1 : 0.5); rollS = side; feats.hit('slap'); } }, test ? 0 : 75);
}
/** ボマーがはじけた */
function boom(x: number, z: number) {
  const R = g.st.bombR, hit: number[] = []; if (g.working) { g.near(x, z, R, (i) => { if (g.ripe(i)) hit.push(i); }); if (byGiant(x, z, R)) yank(15); } if (hit.length >= 100) feats.hit('boom');
  const out = (px: number, pz: number) => { const m = Math.hypot(px - x, pz - z) || 1, s = 1.2 + Math.random() * 1.6; return q2.set(((px - x) / m) * s, 3.6 + Math.random() * 2.6, ((pz - z) / m) * s); };
  items.blow(x, z, R, (e) => { e.v.copy(out(e.p.x, e.p.z)); }); for (const i of hit) { const v = out(cx(i), cz(i)), [a, b, c] = [v.x, v.y, v.z]; pluck(i, 0, a, b, c, true, null, true); }
  folk.blast(x, z, R + 0.6, 3, items, man);
  bombs.ring(x, z, R); bombs.ring(x, z, R * 0.6); bombs.flash(new THREE.Vector3(x, 0.35, z), R); items.burst(0, x, 0.2, z, 24, 3); const m = Math.hypot(pos.x - x, pos.z - z), v = 1 / (1 + m * 0.08); snd.sfx('boom', v); snd.sfx('poof', v * 0.6, 0.5); punch = Math.max(punch, v);
}
function mount() { letGo(false); if (g.tool === 3) setTool(back); swing = charge = 0; mower.on = true; rides++; yaw = mower.yaw - Math.PI; pitch = Math.min(-0.12, pitch); held.root.visible = false; snd.sfx('door', 0.4, 1.5); }
function dismount() { mower.on = false; mower.dump = false; held.root.visible = true; pos.set(mower.pos.x + Math.cos(mower.yaw) * 1.25, 0, mower.pos.z - Math.sin(mower.yaw) * 1.25); vel.set(0, 0, 0); bound(pos, 0.3); block(pos, pos.x, pos.z, 0.28); pos.y = height(pos.x, pos.z); snd.sfx('door', 0.35, 1.2); }
const ride: MowerHooks = {
  pluck: (i, vx, vy, vz, cage) => pluck(i, 0, vx, vy, vz, false, cage), pull: (i, lift, shake) => { crops.pull(i, lift, shake, 0); }, plant: (i) => { if (g.crop[i] < 0 && g.active(i) && g.sow(i)) crops.add(i, g); },
  sfx: (n, v, r) => snd.sfx(n, v, r), ground: height, block: (p, ox, oz, m) => { block(p, ox, oz, m); robots.push(p, m); bound(p, m); },
};
const bot: RobotHooks = {
  pluck: (i, vx, vz, cage) => { auto = true; pluck(i, 0, vx, 2.6, vz, false, cage); auto = false; }, pull: (i, lift, shake) => { if (i !== target) crops.pull(i, lift, shake, 0); }, plant: (i) => { if (g.crop[i] < 0 && g.active(i) && g.sow(i)) crops.add(i, g); },
  sfx: (n, v, r, x, z) => { const d = Math.hypot(x - pos.x, z - pos.z); if (d < 14) snd.sfx(n, (v * 0.8) / (1 + d * 0.35), r); },
};
const man: FolkHooks = { pluck: (i, cage) => { auto = true; pluck(i, 0, 0, 0, 0, false, cage); auto = false; }, plant: bot.plant, ground: height, sfx: bot.sfx, bleed: (x, y, z, dx, dz, n, pow, teeth) => { blood.spray(x, y, z, dx, dz, g.opt.gore ? n : 0, pow, teeth); if (g.opt.gore) bot.sfx('splat', 0.55, 0.9 + Math.random() * 0.25, x, z); }, drip: (x, y, z) => { if (g.opt.gore) blood.drip(x, y, z); }, pool: (x, z) => { if (g.opt.gore) blood.mark(x, floor(x, z), z, 1.15, 0.9); }, ram: (dx, dz) => { if (mower.on) return; letGo(false); vel.set(dx * 26, 0, dz * 26); bob = -0.16; punch = 1; sta = Math.max(0, sta - 25); snd.sfx('punch', 1, 0.75); snd.sfx('poof', 0.7, 0.6); } }; /** いま見ている農夫 */ let seenMan = -1;
/** 歩ける範囲から出さない。木にもぶつかる */
function bound(p: THREE.Vector3, r: number) {
  world.shove(p, r); const e = edge(p.x, p.z) - ROAM; if (e > 0) { const h = 0.05, gx = edge(p.x + h, p.z) - edge(p.x - h, p.z), gz = edge(p.x, p.z + h) - edge(p.x, p.z - h), l = Math.hypot(gx, gz) || 1; p.x -= (gx / l) * e; p.z -= (gz / l) * e; }
}
/** 柵・小屋・穴・巨大作物に入らない。m: 体の半径 */
function block(p: THREE.Vector3, ox: number, oz: number, m: number) {
  const X = U.field.value.x + 0.85, back = -2 - U.field.value.y - 0.85, w = m - 0.28;
  for (const e of [-X, X]) if (p.z < FRONT + 0.6 && p.z > back && oz > back && Math.abs(p.x - e) < m) p.x = e + (ox < e ? -m : m);
  if (Math.abs(p.x) < X && Math.abs(p.z - back) < m) p.z = back + (oz < back ? -m : m);
  const out = (x: number, z: number, r: number) => { const d = Math.hypot(p.x - x, p.z - z) || 1; if (d < r) { p.x = x + ((p.x - x) / d) * r; p.z = z + ((p.z - z) / d) * r; } };
  for (const [x, z, r] of world.solid) out(x, z, r + w); out(PIT.x, PIT.z, PIT.r * g.st.mouth * 1.42 + 0.16 + w); if (g.giant) out(giant.x, giant.z, 0.95 + w); if (g.tool !== 3) for (const [x, z, r] of yard.posts()) out(x, z, r + w);
}
/** 跳んで着地した足もとの作物は、つぶれてだめになる。踏まれた形を少しだけ見せる */
const flat: { i: number; t: number }[] = [];
function stomp() {
  let n = 0; g.near(pos.x, pos.z, 0.34, (i) => { if (g.crop[i] < 0) return; n++; g.clear(i); crops.pull(i, -0.16, 0, 0); flat.push({ i, t: 0.55 }); items.burst(0, cx(i), 0.08, cz(i), 7, 1.4); });
  if (n) { feats.hit('stomp'); snd.sfx('cut', 0.8, 0.5); snd.sfx('poof', 0.35, 1.5); target = -1; }
}
function wilt(dt: number) { for (let k = flat.length; k--; ) { const f = flat[k]; if ((f.t -= dt) > 0 && g.crop[f.i] < 0) continue; if (g.crop[f.i] < 0) crops.remove(f.i); flat.splice(k, 1); } }
function move(dt: number) {
  const f = (key.has('KeyW') || key.has('ArrowUp') ? 1 : 0) - (key.has('KeyS') || key.has('ArrowDown') ? 1 : 0), s = (key.has('KeyD') || key.has('ArrowRight') ? 1 : 0) - (key.has('KeyA') || key.has('ArrowLeft') ? 1 : 0), low = g.opt.duck ? sit : key.has('ControlLeft'), dash = !winded && !low && (f || s) && (key.has('ShiftLeft') || key.has('ShiftRight')), run = dash ? 1.55 : winded ? 0.85 : 1;
  const l = Math.hypot(f, s) || 1, sp = g.st.speed * run * pep() * (1 - duck * 0.5), tx = ((-Math.sin(yaw) * f + Math.cos(yaw) * s) / l) * sp, tz = ((-Math.cos(yaw) * f - Math.sin(yaw) * s) / l) * sp, k = 1 - Math.exp(-dt * 11);
  duck += ((low ? 1 : 0) - duck) * (1 - Math.exp(-dt * 13)); if (Math.abs(duck - (low ? 1 : 0)) < 0.002) duck = low ? 1 : 0;
  vel.x += (tx * (f || s ? 1 : 0) - vel.x) * k; vel.z += (tz * (f || s ? 1 : 0) - vel.z) * k;
  // 走る、重い物を持って歩く
  if (dash) spend(15 * dt); if (items.box && (f || s)) spend((items.box.big !== undefined ? 6 : 1.5 + 3.5 * Math.min(1, items.box.bag.reduce((a, b) => a + b, 0) / g.st.bag)) * dt);
  const ox = pos.x, oz = pos.z; pos.x += vel.x * dt; pos.z += vel.z * dt;
  block(pos, ox, oz, 0.28); if (g.tool !== 3) robots.push(pos); mower.push(pos);
  bound(pos, 0.3);
  // ベルトには乗れて、運ばれる。ルンバの背中にも乗れる
  const back = g.tool === 3 ? -1 : robots.carry(pos); if (back > 0) feats.hit('back'); const on = belts.at(pos.x, pos.z), gy = Math.max(back, on >= 0 ? TOP : height(pos.x, pos.z)); if (on >= 0 && belts.run && g.tool !== 3 && pos.y <= TOP + 0.05) { const l = belts.lines[on]; pos.x += l.dx * g.st.beltV * dt; pos.z += l.dz * g.st.beltV * dt; }
  if (key.has('Space') && pos.y <= gy + 0.02 && !winded) { air = 5.4; spend(8); } air -= 15 * dt; pos.y += air * dt; if (pos.y <= gy) { if (air < -4) { bob = -0.09; snd.step(0.9, 0.85); if (on < 0 && back < gy && g.tool !== 3) stomp(); } pos.y = gy - pos.y > 0.02 && on >= 0 ? Math.min(gy, pos.y + dt * 3) : gy; air = 0; }
  const v = Math.hypot(vel.x, vel.z); if (pos.y <= gy + 0.01) { walk += v * dt * 2.1; if (v > 0.6 && (tread += v * dt) > (v > 5.4 ? 2.3 : low ? 1.3 : 1.75)) { tread = 0; if (on < 0 && back < gy) snd.step(low ? 0.18 : v > 5.4 ? 0.6 : 0.42); else snd.sfx('thud', 0.16, 1.7); } } bob += -bob * Math.min(1, dt * 9);
}
let tread = 0;
/** まわりで鳴りつづける音。近いほど大きい */
function around(hosing: boolean, off: boolean) {
  const run = belts.run && belts.lines.length > 0, b = run ? belts.near(pos.x, pos.z, 12) : null, near = (l: { x: number; z: number }[]) => l.reduce((m, q) => Math.min(m, Math.hypot(q.x - pos.x, q.z - pos.z)), 99), by = (d: number, k: number) => 1 / (1 + d * d * k);
  const eve = g.evening ? 1 : 0, r = near(robots.bots.filter((q) => Math.hypot(q.mx, q.mz) > 0.0008)), w = g.power && yard.sprs.length ? near(yard.sprs) : 99;
  snd.loop('birds', off || g.dark ? 0 : eve ? 0.22 : 0.5); snd.loop('crickets', off ? 0 : g.dark ? 0.6 : eve ? 0.25 : 0);
  snd.loop('belt', off || !b ? 0 : 0.42 * by(b.d, 0.12), 0.75 + Math.min(0.6, g.st.beltV * 0.12));
  snd.loop('robot', off || !g.power || r > 14 ? 0 : 0.36 * by(r, 0.1), 0.75 + Math.min(0.7, g.st.botV * 0.3));
  snd.loop('engine', off || !mower.on ? 0 : 0.6, 0.8 + Math.min(0.8, Math.abs(mower.v) * 0.09));
  snd.loop('water', off ? 0 : hosing ? 0.5 : w < 14 ? 0.3 * by(w, 0.1) : 0, hosing && !g.st.hose ? 0.8 : 1);
}
/** タイトルで影をつける真ん中 */
const seat = new THREE.Vector3(-5, 0, 11);
/** なぐった手ごたえ。freeze: 時が止まる残り / shake: 画面のゆれ */
let rollS = 1, freeze = 0, shake = 0, fist = -1, chain = 0, chainT = 0;
folk.fell = (x, z) => { shake = Math.max(shake, 0.55 / (1 + Math.hypot(x - pos.x, z - pos.z) * 0.3)); items.burst(0, x, 0.08, z, 8, 0.8); };
function step(dt: number) {
  if (freeze > 0) { freeze -= dt; dt *= 0.04; }
  const title = ui.front.mode === 'title'; if (stage.on !== title) { stage.show(title); held.root.visible = !title && !ending; mower.group.visible = !title && g.st.mow > 0; for (const o of [belts, items, robots, folk, parcels, yard, bombs, giant, sucker]) o.group.visible = !title; }
  if (title) { U.time.value += dt; stage.update(dt); const e = stage.cam.position, l = stage.light; crops.update(e); world.lod(e); world.update(dt, seat, l.sky, l.dark); world.fill(l.fill); snd.vacuum(false); snd.hush(); snd.update(dt); return; }
  if (wheel.on) { if (ui.paused || ui.inHut || fading || mower.on) closeWheel(false); else dt *= 0.25; } // 選んでいるあいだは、ゆっくり進む
  wilt(dt);
  if (ending) { ending += dt; const t = 3.65 - Math.cos(ending * 0.07) * 0.6; U.time.value += dt; // 木や岩にさえぎられない向きだけを、ゆっくり行き来する
    endCam.position.set(Math.sin(t) * 25, 11.5, Math.cos(t) * 25 - 3); endCam.lookAt(0, 1, -1); crops.update(endCam.position); world.lod(endCam.position); world.update(dt, endCam.position, 0.78); }
  if (!ui.paused) feats.update(dt, g);
  if (g.phase === 'hut') { hut.update(dt, mouseX, mouseY); ui.update(dt); snd.vacuum(false); snd.hush(); snd.update(dt); return; }
  const idle = ui.paused || fading || ui.store, stop = g.tool === 3; // コンベアを置くあいだは、時間が止まる
  if (!idle && !stop && (g.day > 1 || g.picked > 0 || wetted > 0)) g.now += dt; if (!stop) U.time.value += dt; U.now.value = g.now; const st = g.st, fast = pep() * (winded ? 0.55 : 1); landT -= dt; if (!idle && (g.streakT -= dt) < 0) g.streak = Math.max(0, g.streak - dt * 25);
  // 時計。いちばん最初の1本を抜くまでは進まない
  if (!idle && !stop && (g.day > 1 || g.picked > 0 || wetted > 0)) { g.clock += dt; if (g.phase === 'day' && g.clock >= st.day) g.phase = 'dusk'; if (lit > 0 && (lit -= dt) <= 0) snd.sfx('click', 0.7, 0.6); }
  // 終業(残業があれば夕方の終わり)。一瞬で真っ暗になって、機械が全部止まり、穴のシャッターが閉まる
  if (belts.open !== g.open) { belts.open = g.open; if (idle && g.dark) belts.snap(); if (g.dark && !idle) { bob = -0.11; punch = 1; if (mower.on) dismount(); snd.play('night'); snd.sfx('door', 0.8, 0.42); snd.sfx('poof', 1, 0.3); snd.sfx('cut', 0.9, 0.3); snd.sfx('wind', 0.5, 0.5); lit = 0.9; } }
  belts.run = g.power; const work = g.working && !idle && !stop; if (!idle && !stop) rest(dt, mower.on || Math.hypot(vel.x, vel.z) < 0.5);
  if (idle) vel.multiplyScalar(0.8); else if (!mower.on) move(dt);
  // 草刈り機。乗っているあいだは、左クリックで荷台をあける
  if (!idle && !stop) { const k = (a: string, b: string) => (key.has(a) || key.has(b) ? 1 : 0), on = mower.on, f = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown'), s = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'); const was = mower.dump; pourAt = mower.update(dt, g, f, s, lmb, belts, items, ride); if (on && g.st.cart && mower.left >= g.st.cart) feats.hit('cart'); if (on) { yaw += mower.turn; vel.set(0, 0, 0); pos.set(mower.pos.x, mower.pos.y, mower.pos.z); robots.shove(pos.x + Math.sin(mower.yaw) * 1.2, pos.z + Math.cos(mower.yaw) * 1.2, 1.1); folk.shove(pos.x + Math.sin(mower.yaw) * 1.2, pos.z + Math.cos(mower.yaw) * 1.2, 1.2); if (mower.dump && !was) { tips++; snd.sfx('poof', 0.6, 0.7); } if (mower.v > 0.3 && byGiant(pos.x + Math.sin(mower.yaw) * 1.5, pos.z + Math.cos(mower.yaw) * 1.5, 0.7)) yank(8 * dt); if (press || lmb) press = false; } }
  const v = Math.min(1, Math.hypot(vel.x, vel.z) / 5); const sw = g.opt.bob; punch = Math.max(0, punch - dt * 6); shake = Math.max(0, shake - dt * 3.2);
  cam.position.set(pos.x, pos.y + 1.62 - duck * 0.74 + (bob - (0.5 - 0.5 * Math.cos(walk * 2)) * 0.045 * v) * sw, pos.z); cam.rotation.set(pitch - Math.sin(punch * Math.PI) * 0.014 * sw, yaw, Math.sin(walk) * 0.004 * v * sw);
  if (shake > 0) { const k = shake * shake * sw; cam.rotation.x += (Math.random() - 0.5) * 0.028 * k; cam.rotation.y += (Math.random() - 0.5) * 0.028 * k; cam.rotation.z += rollS * 0.035 * k; }
  if (mower.on) { mower.eye(cam.position); cam.position.y += bob * 0.4; cam.rotation.z = 0; cam.updateMatrixWorld(); }
  cam.getWorldDirection(fwd); q.set(fwd.x, 0, fwd.z).normalize();
  const eye = cam.position, max = g.tool === 1 ? 2.9 : 3.3; let dist = fwd.y < -0.03 ? ((eye.y - 0.22) / -fwd.y) * Math.hypot(fwd.x, fwd.z) : 99; const far = dist > max + 1; look0 = dist; dist = Math.max(0.55, Math.min(max, dist)); aim.set(eye.x + q.x * dist, 0, eye.z + q.z * dist);
  // つかんでいる物は、目の前について来る。急に向きを変えると、少し振られる
  const arm = items.box?.big !== undefined ? 1.7 : items.box ? 1.25 : 0.82, sx0 = items.box ? 0 : 0.1; was.copy(hold); hold.set(eye.x + fwd.x * arm + Math.cos(yaw) * sx0, Math.max(items.box?.big !== undefined ? 0.85 : 0.35, eye.y + fwd.y * arm - 0.27), eye.z + fwd.z * arm - Math.sin(yaw) * sx0); if (dt > 0) { was.subVectors(hold, was).divideScalar(dt); if (was.length() < 40) drift.lerp(was, Math.min(1, dt * 14)); }
  const spot = idle || mower.on ? null : aimSpot(eye, look0), toPit = spot?.pit ?? false;
  // 掃除機: 左クリックを押しているあいだ吸い、離すと、空になるまで見ている先へ吹き出す
  const vac = g.tool === 2 && g.power && !idle && !mower.on && !stop && !items.grabbing; if (freed && pumping && vac && g.bagCount > 0) { blowing = true; outs++; } if (freed || !lmb) pumping = false; freed = false; if (g.bagCount > 0) lastT = 0.6; else lastT -= dt; /* 離したとき、まだ飛んでいた分も出しきる */ if (!vac || lmb || lastT <= 0) blowing = false; const blow = blowing;
  throwT -= dt; if ((items.grabbing || house.hand) && !(byR && !house.hand ? rmb : lmb)) letGo(true);
  // 温室: 見ている物。株は、素手の左クリックで持ち上げる
  see = idle || mower.on || stop || items.grabbing ? null : house.look(eye, fwd, g); if ((studyT -= dt) < 0 && !idle) { studyT = 1; if (g.house) g.study(); }
  if (press && see && !house.hand && g.tool === 0 && !stop) { if (see.k === 'scope' || see.k === 'board') { press = false; openLab(see.k); } else if (winded) deny(); else if (lift()) press = false; }
  // 段ボールは、押しつづけると開く
  const boxed = idle || items.grabbing || stop || mower.on ? null : parcels.look(eye, fwd); if (boxed && lmb && (peel > 0 || press)) { if (peel === 0) snd.sfx('box', 0.8); peel += dt / 0.45; if (peel >= 1) { peel = 0; lmb = false; unpack(boxed); } } else peel = 0; parcels.peel = peel; if (!idle) parcels.update(dt); if (boxed) press = false; if (vac && lmb && !boxed) pumping = true; let pick = g.tool === 2 ? pressR : press; pressR = false;
  if (stop && !idle && g.tool === 3) build(press);
  // 手: 落ちている物と、抜ける株の、近いほうをねらう
  let t = -1, bd = 9; const hands = !idle && !mower.on && !items.grabbing && !house.hand && !far && !blow && !boxed && !stop, box = hands && !(g.tool === 2 && lmb) ? items.crateAt(aim.x, aim.z, 0.62, g.tool === 0) : null;
  const huge = hands && work && g.tool === 0 && !box && byGiant(aim.x, aim.z, 0.45);
  if (hands && work && g.tool === 0 && !box && !huge) g.near(aim.x, aim.z, 0.5, (i, d) => { if ((g.ripe(i) || g.lab.odd.has(i)) && d < bd) { bd = d; t = i; } });
  let near = hands && !box && g.tool === 0 ? items.pickAt(aim.x, aim.z, 0.5) : null; if (near && t >= 0 && Math.hypot(near.p.x - aim.x, near.p.z - aim.z) > bd + 0.12) near = null; if (near && pulling && lmb && !press) near = null; if (near) t = -1;
  items.hot = box ?? near;
  if (huge && !near && !winded && (press || (lmb && st.hold)) && tugT <= 0) { tugT = st.tugT / fast; spend(1.8); punch = 1; held.play('take', 3.2, 0.12); snd.sfx('cut', 0.6, 0.6 + Math.random() * 0.2); yank(1 + (st.pull - 1) * 0.5); }
  // 素手で、抜く物もつかむ物もなければ、げんこつを振る。農夫に当たれば飛んでいく
  sockT -= dt;  if (press && g.tool === 0 && !idle && !stop && !mower.on && !items.grabbing && !house.hand && !boxed && !near && !box && !huge) { const n = folk.reach(eye, fwd); if (n >= 0 || t < 0) { press = pick = pulling = false; if (winded) deny(); else if (sockT <= 0) sock(n); } }
  if (pick && winded && !near && hands && (g.tool !== 2 || box)) deny();
  if (pick) { pulling = t >= 0; byR = g.tool === 2; if (box && !winded) { spend(3); items.grabBox(box); snd.sfx('thud', 0.35, 1.35); swing = 0; } else if (near) { items.grab(near, st.hands); snd.sfx('pop', 0.45, 1.1); swing = 0; } }
  if (items.holding && items.holding < st.hands && !far && items.gather(aim.x, aim.z, st.hands, 0.45)) snd.sfx('pop', 0.35, 1.25);
  const grab = items.grabbing || !!house.hand;
  if (t !== target) { if (target >= 0 && !house.tug(target, 0, 0)) crops.pull(target, 0, 0, 0); target = t; tugAnim = 0; }
  tugT -= dt; tugAnim = Math.max(0, tugAnim - dt * 4.5);
  if (target >= 0) {
    const need = CROPS[g.crop[target]].tug;
    if ((press || (lmb && st.hold && pulling)) && tugT <= 0 && !winded) {
      tugT = st.tugT / fast; spend(1.5); tugAnim = 1; punch = 1; g.tug[target] += st.pull; held.play('take', 3.2, 0.12); snd.sfx('cut', 0.55, 0.9 + Math.random() * 0.3); items.burst(0, cx(target), 0.06, cz(target), 3, 0.6);
      if (g.tug[target] >= need && g.lab.odd.has(target)) { const x = cx(target), z = cz(target), p = g.dig(target)!; crops.remove(target); house.take(p, -1, g, q2.set(x, 0.3, z)); dugOdd++; items.burst(0, x, 0.08, z, 12, 1.5); snd.sfx('pop', 0.9, 0.75); snd.sfx('fanfare', 0.25, 1.5); held.play('put', 3, 0.25); target = -1; tugT = 0.3; pulling = false; }
      else if (g.tug[target] >= need) { const more: [number, number][] = [], x0 = cx(target), z0 = cz(target), chain = Math.random() < st.chain; pluck(target, 0, -q.x * 0.5 + jit(0.5), 3.4, -q.z * 0.5 + jit(0.5)); if (st.handN || chain) g.near(x0, z0, 0.85, (i, d) => { if (g.ripe(i)) more.push([d, i]); }); more.sort((a, b) => a[0] - b[0]).slice(0, chain ? 12 : st.handN).forEach(([, i]) => pluck(i, 0, -q.x + Math.random() - 0.5, 4 + Math.random() * 1.5, -q.z + Math.random() - 0.5)); if (chain && more.length) snd.sfx('poof', 0.6); snd.sfx('pluck', 0.85, 0.9 + Math.random() * 0.25); snd.sfx('pop', 0.55, 0.85 + Math.random() * 0.35); held.play('put', 3, 0.25); target = -1; tugT = 0.12 / fast; }
    }
    if (target >= 0) { const k = g.tug[target] / need; if (!house.tug(target, k * 0.2 + Math.sin(tugAnim * Math.PI) * 0.07, tugAnim * 0.55 + 0.02)) crops.pull(target, k * 0.2 + Math.sin(tugAnim * Math.PI) * 0.07, tugAnim * 0.55 + 0.02, 0.35); }
  }
  if (blow) { if (spot) spit(dt, spot.x, spot.z, spot.y); else { const d = Math.max(1.5, Math.min(3.2, look0)), x = eye.x + q.x * d, z = eye.z + q.z * d; spit(dt, x, z, height(x, z) + 0.1); } }
  // フォーク: 前の四角い範囲をまとめて掘り起こす
  if (g.tool === 1 && !winded && work && !mower.on && !grab && !boxed && throwT <= 0 && swing <= 0 && (lmb || press)) { swing = 1e-6; dug = 0; spend(3.5); snd.sfx('wind', 0.5, 1.5); }
  if (swing > 0) {
    swing += (dt / st.forkT) * fast;
    if (dug === 0 && swing > 0.4) { dug = 1; dig(0); }
    if (dug === 1 && st.twice && swing > 0.62) { dug = 2; dig(st.forkD); }
    if (swing >= 1) swing = 0;
  }
  // ハンマー: 押しているあいだ、ためる。離すとたたく
  slam = Math.max(0, slam - dt / 0.42); if (g.tool === 4 && !idle && !mower.on && !grab && !boxed && !box && slam <= 0 && ((press && !winded) || charge > 0)) { if (charge === 0) snd.sfx('wind', 0.3, 0.8); const was = charge; charge = Math.min(1, Math.max(charge, 0.01) + (dt / 0.5) * fast); if (was < 1 && charge >= 1) snd.sfx('hover', 0.7, 1.4); if (!lmb && charge > 0.12) { slam = 1; const k = charge; charge = 0; spend(4 + 6 * k); setTimeout(() => { if (g.phase !== 'hut') smash(k); }, test ? 0 : 90); snd.sfx('wind', 0.7, 0.9); } } else if (g.tool !== 4 || grab || box) charge = 0;
  // ボマー: 投げる。なくなったら、前の道具にもどる
  if (g.tool === 5 && press && !winded && !idle && !mower.on && !grab && !boxed && !box && throwT <= 0) { if (g.bombs >= 1) { g.bombs--; throwT = 0.3; spend(5); thrown++; hand.set(0.2, -0.15, -0.7).applyMatrix4(cam.matrixWorld); bombs.throw(hand, new THREE.Vector3(fwd.x * 7.5 + vel.x * 0.5, fwd.y * 7.5 + 2.3, fwd.z * 7.5 + vel.z * 0.5)); held.threw(); snd.sfx('wind', 0.6, 1.2); if (!g.bombs) setTool(prevTool === 5 ? 0 : prevTool); ui.bars(); } else snd.sfx('error', 0.3); }
  if (goldV && (goldT -= dt) <= 0) { ui.toast(`+${usd(goldV)}`); snd.sfx('fanfare', 0.4, 1.25); items.burst(1, PIT.x, 0.5, PIT.z, 18, 1.9); goldV = 0; goldT = 1.6; } else if (!goldV) goldT = 0;
  blood.update(ui.paused || fading ? 0 : dt, floor); if (!idle && !stop) { bombs.update(dt, floor, boom); giant.update(dt, g, TOUGH); }
  if (g.tool === 2 && lmb && !wasL && !boxed && !idle && !mower.on && !grab && (!g.power || winded)) { if (winded) deny(); else snd.sfx('error', 0.3); } wasL = lmb;
  const suck = g.tool === 2 && !winded && g.power && !mower.on && work && pumping && !grab && g.bagCount < st.bag; snd.vacuum(suck || blow); if (suck && byGiant(pos.x + q.x * st.vacL * 0.6, pos.z + q.z * st.vacL * 0.6, st.vacL * 0.5)) yank(4 * dt); if (suck) spend(3 * dt); if (suck || shaken.size) vacuum(dt * fast, suck);
  // ホース: 押しているあいだ、水を出す。夜でも使える
  // じょうろ: 押しているあいだ、水をこぼす。井戸のそばでは、水をくむ
  const canny = g.tool === 6 && !g.st.hose, was10 = Math.ceil((g.can / st.can) * 20); atWell = canny && !idle && !mower.on && !grab && yard.atWell(eye, fwd); held.dip = atWell && lmb && g.can < st.can;
  if (held.dip) { g.can = Math.min(st.can, g.can + (dt * st.can) / 1.3); if ((glug -= dt) <= 0) { glug = 0.16; snd.sfx('pop', 0.4, 0.55 + (g.can / st.can) * 0.7); } if (g.can >= st.can) { snd.sfx('hover', 0.7, 0.8); draws++; } }
  else if (canny && press && !idle && !atWell && g.can <= 0) { snd.sfx('error', 0.35); ui.toast(tr('水がない')); }
  const hosing = (!canny || (g.can > 0 && !atWell)) && g.tool === 6 && lmb && !winded && !idle && !mower.on && !grab && !boxed && !stop; held.jet = hosing; if (g.tool === 6 && press && winded && !idle) deny(); if (hosing && g.st.hose) { wetted += dt; spend(2.2 * dt); yard.jet(dt, g, held.nozzle(hand, true), fwd, vel.x * 0.6, vel.z * 0.6); }
  if (hosing && canny) { wetted += dt; spend(1.4 * dt); g.can = Math.max(0, g.can - dt); yard.pour(dt, held.rose(hand), fwd, vel.x * 0.7, vel.z * 0.7); if (!g.can) snd.sfx('error', 0.25, 1.3); } if (canny && Math.ceil((g.can / st.can) * 20) !== was10) ui.bars();
  press = false;
  // 種まき
  dryT = Math.max(0, dryT - dt); sowT -= dt; if (work && !mower.on && rmb && g.tool !== 2 && !winded && sowT <= 0 && g.spread) {
    sowT = 0.09; const o = fwd.y < -0.03 ? Math.min(5, ((eye.y - 0.1) / -fwd.y) * Math.hypot(fwd.x, fwd.z)) : 3, sx = eye.x + q.x * o, sz = eye.z + q.z * o; let n = 0, want = false;
    g.near(sx, sz, Math.max(0.36, st.sow), (i) => { if (g.rich[i] >= st.richN) return; want = true; const e = g.dress(i); if (!e) return; if (e === 2) crops.regrow(i, g); n++; if (n < 30) items.burst(0, cx(i), 0.1, cz(i), 2, 0.5); }); if (n) { spreads++; spend(0.4); snd.sfx('cut', 0.35, 0.7 + Math.random() * 0.2); } else if (want && g.muck < 1 && dryT <= 0) { dryT = 1.2; snd.sfx('error', 0.35); ui.toast(tr('堆肥がない')); }
  } else if (work && !mower.on && rmb && g.tool !== 2 && !winded && sowT <= 0) {
    sowT = 0.09; const o = fwd.y < -0.03 ? Math.min(5, ((eye.y - 0.1) / -fwd.y) * Math.hypot(fwd.x, fwd.z)) : 3, sx = eye.x + q.x * o, sz = eye.z + q.z * o; let n = 0;
    g.near(sx, sz, Math.max(0.36, st.sow), (i) => { if (g.crop[i] >= 0) return; if (!g.sow(i)) { dryT = Math.max(dryT, 0.01); return; } crops.add(i, g); n++; sown++; if (n < 30) items.burst(0, cx(i), 0.05, cz(i), 1, 0.4); }); if (!n && dryT > 0 && dryT < 0.02) { dryT = 1.2; snd.sfx('error', 0.35); ui.toast(tr('種がない')); } if (n) { spend(0.4); snd.sfx('hover', 0.7, 0.6 + Math.random() * 0.2); }
  }
  if (g.power && !idle && !stop) autoT = Math.min(st.auto, autoT + st.auto * dt); while (autoT >= 1) { autoT--; if (g.seeds[g.seed] < 1) { autoT = 0; break; } const i = g.nextEmpty(); if (i < 0) { autoT = 0; break; } if (st.richA && g.muck >= 1 && !g.rich[i]) g.dress(i); if (!g.sow(i)) { g.empty.push(i); autoT = 0; break; } crops.add(i, g); }
  if (stop) robots.pops(dt); else if (!idle && !g.power) robots.halt(dt); else if (!idle) robots.update(dt, g, work, pos, belts, items, bot);
  if (!fading) folk.update(dt, g, pos, belts, items, man, ui.paused || stop || ui.store, talk); seenMan = idle || stop || mower.on || items.grabbing ? -1 : folk.look(eye, fwd); items.cages = [...(st.cage ? robots.cages : []), ...folk.cages];
  if (!idle && !stop) { spoilIn(g, dt, st); g.rot(dt); } if (stop) yard.pops(dt); else if (!idle) yard.update(dt, g, eye, g.power, g.tool === 6 && g.st.hose && !mower.on && !grab ? held.nozzle(hand2, false) : null, pos, yaw); { const n = idle || stop || mower.on || grab || g.tool === 6 && lmb ? -1 : yard.look(eye, fwd, 2.7); seenBin = n; }
  gulp = suck ? Math.min(st.vacN, gulp + st.vacN * 2.2 * dt) : 0; items.still = stop; if (!idle) items.update(dt, eye, hold, yaw, st, belts, hooks, suck ? gulpAt : undefined);
  dab = Math.max(0, dab - dt * 2.6); house.update(idle ? 0 : dt, g, hold, yaw, see, g.dark ? 1 : g.evening ? 0.4 : 0); show.update(dt, g);
  belts.update(idle ? 0 : dt, st.beltV, toPit && (grab || (g.tool === 2 && g.bagCount > 0)), g.now);
  crops.update(cam.position); world.lod(cam.position); world.update(dt, pos, g.phase === 'dusk' && st.over ? evening((g.clock - st.day) / st.over, g.clock - st.day) : 0, g.dark ? Math.max(0.001, g.clock - st.day - st.over) : 0); held.update(dt, g, walk, v * g.opt.bob, mx / Math.max(dt, 0.004) / 60, my / Math.max(dt, 0.004) / 60, swing, grab, charge, slam); mx = my = 0;
  if (!ui.paused) { phone.update(ui.store ? 0 : dt, g, cam, walk); document.body.classList.toggle('reading', phone.near); } phone.group.visible &&= !ui.store;
  cam.updateMatrixWorld(); house.wave(cam, Math.sin(dab * Math.PI)); { const on = g.tool === 2 && !mower.on && !grab; sucker.update(dt, on, suck || blow, blow || (toPit && g.bagCount > 0 && !lmb), pos, yaw, look0, world.solid, floor); U.nozzle.value.set(sucker.tip.x, sucker.tip.z, on ? 1 : 0); } items.nozzle = suck ? sucker.tip : null;
  hints(toPit, !!spot && !toPit, near ? 1 : box ? 2 : 0, far, !!boxed); ui.update(dt); around(hosing, idle || stop); snd.update(dt);
  if ((saveT += dt) > 6) { saveT = 0; save(); }
}
/** 離したら入る所をねらっているか。穴は、だいたい向いていれば中へ入る */
function aimSpot(eye: THREE.Vector3, look0: number): { x: number; y: number; z: number; pit: boolean; tub?: number } | null {
  const tub = yard.look(eye, fwd, g.st.thr + 0.6); if (tub >= 0) { const b = yard.bins[tub]; return { x: b.x, y: RIM, z: b.z, pit: false, tub }; }
  const thr = g.st.thr, dx = PIT.x - eye.x, dz = PIT.z - eye.z, d = Math.hypot(dx, dz), along = dx * q.x + dz * q.z, side = Math.abs(dx * q.z - dz * q.x), w = PIT.r * belts.mouth;
  if (belts.open && along > 0 && d < thr + w && side < w + 0.35 && look0 > Math.min(along - w - 0.7, (along - w - 0.7) * 0.72 + 1.2)) return { x: PIT.x, y: 0, z: PIT.z, pit: true };
  if (look0 < thr) { const x = eye.x + q.x * look0, z = eye.z + q.z * look0; if (belts.at(x, z, 0.12) >= 0) { const c = belts.near(x, z, 1) ?? { x, z }; return { x: c.x, y: TOP + 0.1, z: c.z, pit: false }; } } return null;
}
function dig(ahead: number) {
  const st = g.st, reach = Math.hypot(aim.x - pos.x, aim.z - pos.z), c0 = Math.max(0.75, Math.min(2.5, reach)) + ahead, mid = new THREE.Vector3(pos.x + q.x * c0, 0, pos.z + q.z * c0), hit: number[] = [];
  g.near(mid.x, mid.z, Math.hypot(st.forkW, st.forkD) / 2 + 0.2, (i) => { const dx = cx(i) - mid.x, dz = cz(i) - mid.z, al = dx * q.x + dz * q.z, sd = dx * q.z - dz * q.x; if (Math.abs(al) <= st.forkD / 2 + 0.12 && Math.abs(sd) <= st.forkW / 2 + 0.12 && g.ripe(i)) hit.push(i); });
  punch = 1; if (byGiant(mid.x, mid.z, 0.5 + st.forkW * 0.3)) { yank(3); snd.sfx('cut', 0.8, 0.6); } if (!hit.length) { snd.sfx('dig', 0.7, 0.8); if (mid.z < FRONT + 0.4) items.burst(0, mid.x, 0.05, mid.z, 5, 0.7); return; }
  for (const i of hit) { const up = 4.2 + Math.random() * 2.6; pluck(i, 0, -q.x * (0.5 + Math.random() * 0.9) + (Math.random() - 0.5) * 1.7, up, -q.z * (0.5 + Math.random() * 0.9) + (Math.random() - 0.5) * 1.7, true); }
  snd.sfx('dig', 1, 0.9 + Math.random() * 0.2); snd.sfx('poof', 0.35, 0.9 + Math.random() * 0.2); for (let k = 0; k < Math.min(5, hit.length); k++) setTimeout(() => snd.sfx('pop', 0.55, 0.8 + k * 0.12), 40 + k * 45);
}
/** 掃除機の届く範囲 */
const inCone = (x: number, z: number, extra = g.st.vacL * 0.3) => { const dx = x - pos.x, dz = z - pos.z, d = Math.hypot(dx, dz); return d < g.st.vacL + extra && (g.st.storm > 0 || d < 0.7 || (-dx * Math.sin(yaw) - dz * Math.cos(yaw)) / d > Math.cos(g.st.vacA)); };
let shaken = new Set<number>(), /** 落ちている作物を、いま吸える数 */ gulp = 0;
const gulpAt = (x: number, z: number) => gulp >= 1 && inCone(x, z) && (gulp--, true);
function vacuum(dt: number, on: boolean) {
  const st = g.st, now = new Set<number>(); let free = g.st.bag - g.bagCount, n = 0;
  // 近い株から、一度に吸える数だけ
  const hit: [number, number][] = []; if (on) g.near(pos.x, pos.z, st.vacL, (i, d) => { if (g.ripe(i) && inCone(cx(i), cz(i), 0)) hit.push([i, d - (g.tug[i] > 0 ? 9 : 0)]); });
  hit.sort((x, y) => x[1] - y[1]).slice(0, st.vacN).forEach(([i]) => {
    const need = CROPS[g.crop[i]].tug; g.tug[i] += st.vacP * dt * (0.7 + Math.random() * 0.6);
    if (g.tug[i] >= need && free > 0) { free--; n++; pluck(i, 1, (Math.random() - 0.5) * 2, 2.5 + Math.random() * 2, (Math.random() - 0.5) * 2, true); } else { now.add(i); crops.pull(i, Math.min(1, g.tug[i] / need) * 0.22, 0.6, 0.12); }
  });
  for (const i of shaken) if (!now.has(i)) crops.pull(i, 0, 0, 0); shaken = now; if (n) { snd.sfx('pop', 0.55, 0.8 + Math.random() * 0.5); held.kick(0.4); }
}
/** 設置のときに F でえらぶ物の並び / えらんだ回数 */
const GEAR = ['belt', 'arm', 'dock', 'spr', 'bin', 'sort'] as const; let picks = 0;
/** 見ている所に、水を待つ株があるか */
function parched() { let e = false; g.near(aim.x, aim.z, 0.4, (i) => { if (g.crop[i] >= 0 && !g.ripe(i) && !g.moist(i)) e = true; }); return e; }
let atWell = false, glug = 0, draws = 0;
function hints(pit: boolean, belt: boolean, loose: 0 | 1 | 2, far: boolean, boxed: boolean) {
  const st = g.st, busy = target >= 0 ? g.tug[target] / CROPS[g.crop[target]].tug : 0, on = !ui.paused && !fading, door = atDoor(), grab = items.grabbing || !!house.hand, plant = on ? plantAt(see) ?? null : null, tank = g.tool === 2 && g.bagCount > 0, L = mouse('l'); let t = '';
  if (on) {
    // 言葉は、初めの数回だけ出す
    if (mower.on) t = pourAt && !mower.dump && tips < 4 ? L + tr('荷台をあける') : rides < 3 && Math.abs(mower.v) < 0.1 ? keyCap('use') + tr('降りる') : '';
    else if (boxed) t = L + tr('長押し');
    else if (g.tool === 3) t = picked ? (moved < 4 ? tr`${L}動かす ${mouse('r')}しまう${picked.k !== 'belt' && picked.k !== 'dock' ? '' : ' ' + keyCap('turn') + tr('回す')}` : '') : grip ? (moved < 3 ? tr`${L}置く ${mouse('r')}元にもどす${grip.k !== 'belt' && grip.k !== 'dock' ? '' : ' ' + keyCap('turn') + tr('回す')}` : '') : many() && picks < 2 ? keyCap('seed') + tr('えらぶ') : kindNow() === 'sort' ? (g.sorts.length < 1 ? tr('コンベアの上に置く') : '') : kindNow() === 'spr' || kindNow() === 'bin' ? (g.sprs.length + g.bins.length < 2 ? tr`${L}置く` : '') : wantA ? (g.arms.length < 1 ? tr('コンベアの横に置く') : '') : g.stockD ? (g.docks.length < 2 ? tr`${L}置く ${keyCap('turn')}回す` : '') : g.stock ? (g.belts.length < 3 ? tr`${L}置く ${keyCap('turn')}回す` : '') : tr('<kbd>4</kbd>おわる');
    else if (door && g.phase === 'dusk' && !grab) t = keyCap('use');
    else if (!grab && atShop()) t = keyCap('use') + tr('店');
    else if (house.hand) t = see?.k === 'pot' && potted < 4 ? tr('離すと植わる') : '';
    else if (see?.k === 'scope') t = keyCap('use') + tr('顕微鏡'); else if (see?.k === 'board') t = keyCap('use') + tr('黒板');
    else if (plant && see?.k !== 'loose') t = !g.known(plant) ? '' : pollen ? (pollen === plant ? keyCap('use') + tr('自分どうし') : pollen.c === plant.c ? keyCap('use') + tr('かけ合わせる') : '') : g.brushed ? '' : keyCap('use') + tr('花粉をとる');
    else if (seenBin >= 0 && !grab && yard.bins[seenBin] && yard.bins[seenBin].b.done * st.binX >= 1) t = `${keyCap('use')}${scoops < 6 ? tr('堆肥 ') : ''}${Math.floor(yard.bins[seenBin].b.done * st.binX).toLocaleString('en-US')}`;
    else if (seenMan >= 0 && (talks < 3 || !g.hands[seenMan].w)) t = keyCap('use') + tr('日当');
    else if (!grab && g.power && mower.near(pos) && !(loose || target >= 0) && rides < 6) t = keyCap('use') + tr('乗る');
    else if (grab) t = g.fair && !g.fair.mine && show.look(cam.position, fwd) && items.offer(g.fair.c) ? tr('離すと出品') : ((pit || belt) && g.dropped < 12) || (seenTub() && fed < 12) ? tr('離す') : '';
    else if (g.tool === 2 && loose === 2 && !lmb) t = g.dropped < 80 ? mouse('r') + tr('運ぶ') : '';
    else if (g.tool === 2 && g.power && outs < 3) t = !lmb ? (blowing ? '' : L + tr('長押し')) : tank && (pit || belt || g.bagCount >= st.bag) ? tr('離すと出る') : '';
    else if (g.tool === 4 && slams < 4) t = L + tr('長押し'); else if (atWell && g.can < st.can * 0.9 && draws < 4) t = L + tr('長押し'); else if (g.tool === 6 && wetted < 3 && (g.st.hose || g.can > 0)) t = L + tr('長押し'); else if (g.tool === 5 && thrown < 3) t = L + tr('投げる');
    else if (loose === 2) t = g.dropped < 80 ? L + tr('運ぶ') : '';
    else if (loose && g.dropped < 8) t = L + tr('つかむ');
    else if (target >= 0 && g.picked < 5) t = L + tr('抜く');
    else if (g.tool === 0 && wetted < 2 && !g.st.hose && !far && target < 0 && g.day < 4 && parched()) t = keyCap('tool') + tr('じょうろ');
    else if (!far && target < 0 && g.day > 1 && !loose) { let e = false; g.near(aim.x, aim.z, 0.3, (i) => { if (g.crop[i] < 0) e = true; }); if (e && !lmb && sown < 20 && st.auto < 3) t = mouse('r') + tr('まく'); }
  }
  ui.card(house.hand?.q ?? plant); ui.stamina(sta / st.sta, winded); ui.aim(peel || charge || busy, t); ui.carry(items.holding, st.hands, mower.on ? (st.cart ? mower.load.bag : undefined) : items.box?.big !== undefined ? undefined : items.box?.bag ?? (g.tool === 2 ? g.bag : items.crates[0]?.bag), mower.on && st.cart ? st.cart : st.bag);
  // 行き先の目印(穴か小屋)
  const home = !g.open && !grab, well = !home && !grab && g.tool === 6 && !g.st.hose && g.can <= 0 && !atWell, mail = !home && !well && !grab && g.tool !== 3 && g.phase === 'day' && g.clock < 45 ? parcels.next : null, to = home ? DOOR : well ? WELL : mail ?? PIT, m = Math.hypot(pos.x - to.x, pos.z - to.z), want = on && (home ? !door : well ? true : mail ? !boxed && m > 1.5 : g.tool === 3 ? m > 5 : !pit && (grab || (tank && g.bagCount >= st.bag)) && (m > 5 || g.dropped < 6));
  if (want) { q.set(home ? DOOR.x - 0.5 : to.x, home ? 3.4 : well ? 2.4 : 1.1, home ? DOOR.z - 0.9 : to.z).project(cam); const back = q.z > 1, sx = back ? (q.x > 0 ? -1 : 1) : Math.max(-1, Math.min(1, q.x)); ui.way(home ? 'door' : well ? 'tap' : mail ? 'box' : 'hole', Math.max(80, Math.min(innerWidth - 80, (sx * 0.5 + 0.5) * innerWidth)), back ? innerHeight * 0.42 : Math.max(innerHeight * 0.24, Math.min(innerHeight * 0.75, (-q.y * 0.5 + 0.5) * innerHeight)), m); } else ui.way('');
}
options();
const draw = () => (stage.on ? r.render(world.scene, stage.cam) : ending ? r.render(world.scene, endCam) : g.phase === 'hut' ? r.render(hut.scene, hut.cam) : r.render(world.scene, cam));
let last = performance.now();
// 重いときは自動で軽くする(解像度 → 作物の影 → さらに解像度)
let slow = 0, seen = 0, seenT = 0;
const frame = (now: number) => {
  const raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now; step(dt); draw(); if (g.opt.fps) { seen++; if (now - seenT > 500) { ui.fps(Math.round((seen * 1000) / (now - seenT))); seen = 0; seenT = now; } }
  if (!ui.paused && g.phase !== 'hut' && raw < 0.5) { slow = Math.max(0, slow + (raw > 1 / 38 ? raw : -raw * 2)); if (slow > 2.5 && low < 3) { slow = 0; low++; options(); } }
};
if (test) Object.assign(window, { K: { phone, post, MAILS, blood, studio, pluck, save, pack, goldOut, snd, stage, pause, get duck() { return duck; }, house, show, built, openLab, brush, lift, setDown, get see() { return see; }, a, THREE, height, CROPS, NODE, g, ui, step, items, crops, belts, world, hut, parcels, robots, mower, bombs, folk, yard, canPut, putOne, oneOk, kindNow, scoop, set want(v: WareId | null) { want = v; }, get seenBin() { return seenBin; }, openWage, giant, putArm, putDock, dockOk, mount, dismount, yank, smash, boom, hutN, layBelts, pos, PIT, bkey, bx, bz, putBelt, plan, setStock: (n: number) => { g.stock = n; ui.bars(); }, piece: (i: number, j: number, d: number) => { const p = plan(bkey(i, j), d); return p.ok && putBelt(p); }, spot: () => aimSpot(cam.position, 0), spot2: () => { q.set(-Math.sin(yaw), 0, -Math.cos(yaw)); return aimSpot(cam.position, look0); }, get picked() { return picked; }, get grip() { return grip; }, get ghost() { return ghost; }, spin, man, own: (...l: string[]) => { for (const k of l) g.own.add(k); g.refresh(); for (let i = 0; i < MAXN * MAXN; i++) if (g.crop[i] < 0) crops.remove(i); layBelts(); items.setCrates(crateN()); dirt(); ui.bars(); }, store: openStore, wheel, held, sucker, load: (u: string) => new GLTFLoader().loadAsync(u), STAND, TRACKS, bot: (n = 1) => { for (let i = 0; i < n; i++) { g.bots++; robots.add(0, 0, Math.PI); } robots.line(bz(1)); }, grow: () => { for (const i of g.cells()) { if (g.crop[i] < 0) g.crop[i] = g.seed; g.plant(i, g.crop[i], 1.3); crops.add(i, g); } g.grown = g.st.n; world.setField(g.grown, true); layBelts(); }, look: (y: number, p: number) => { yaw = y; pitch = p; }, lmb: (v: boolean) => { if (!v) freed = lmb; lmb = v; if (v) press = true; }, letGo, hold, rmb: (v: boolean) => { rmb = v; if (v) pressR = true; }, key, setTool, render: draw, R: r, info: () => r.info.render, cam, sta: (v?: number) => { if (v !== undefined) sta = v; return { sta, winded }; }, st: () => ({ target, swing, yaw, pitch, lmb }), play: () => { playing = true; ui.menu(false); }, goHome, sleep, MAXN, FIELD } });
else r.setAnimationLoop(frame);
