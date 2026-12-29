import './style.css';
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { W, H, ROWS, GOAL, TIERS, ORE_CHANCE, ORE_MULT, TIER_ROWS, UPGRADES, byId, costOf, hillMult, hillValue, stats, tierOf, unlocked, yen, zeroLevels, type Id, type LootKind } from './data.ts';
import { model } from './models.ts';
import { muted, pickOne, play, setMuted, startAudio } from './audio.ts';
import { affordable, draw as drawTree, initTree } from './tree.ts';

const $ = (id: string) => document.getElementById(id)!;
const rnd = (a = 1, b = 0) => b + Math.random() * (a - b);
const TOUCH = matchMedia('(pointer: coarse)').matches;
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
document.body.classList.toggle('touch', TOUCH);

// ───────── セーブ
const KEY = 'okuhori-1';
interface Save { money: number; total: number; levels: ReturnType<typeof zeroLevels>; hill: number; time: number; cols: string }
let S: Save = { money: 0, total: 0, levels: zeroLevels(), hill: 0, time: 0, cols: '' };
let hadSave = false;
try { const j = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (j) { S = { ...S, ...j, levels: { ...zeroLevels(), ...j.levels } }; hadSave = S.total > 0; } } catch { /* 保存なしで遊ぶ */ }
let st = stats(S.levels);

// ───────── 画面
const renderer = new T.WebGLRenderer({ canvas: $('c') as HTMLCanvasElement, antialias: !TOUCH, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, TOUCH ? 1.5 : 2));
renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.25;
renderer.shadowMap.enabled = !TOUCH;
const scene = new T.Scene(); scene.background = new T.Color(0x1b130e); scene.fog = new T.Fog(0x1b130e, 14, 32);
const cam = new T.PerspectiveCamera(72, 1, 0.05, 60); cam.rotation.order = 'YXZ'; scene.add(cam);
const resize = () => { renderer.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.fov = cam.aspect < 0.8 ? 86 : 72; cam.updateProjectionMatrix(); };
addEventListener('resize', resize); resize();

scene.add(new T.HemisphereLight(0xffe2b8, 0x4a3a34, 1.15));
const lamp = new T.SpotLight(0xfff0d0, 9, 28, 0.85, 0.8, 0.55); lamp.position.set(0.25, 0.35, 0.1); lamp.target.position.set(0, -0.1, -4);
lamp.castShadow = !TOUCH; lamp.shadow.mapSize.set(1024, 1024); lamp.shadow.bias = -0.002; cam.add(lamp, lamp.target);
const near = [0, 1, 2].map(() => { const p = new T.PointLight(0xffa64d, 26, 13, 1.6); scene.add(p); return p; });

const vmat = (o: T.MeshStandardMaterialParameters = {}) => new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05, ...o });
const flat = (color: number, o: T.MeshStandardMaterialParameters = {}) => new T.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true, ...o });
const mesh = (g: T.BufferGeometry, m: T.Material, x = 0, y = 0, z = 0, p: T.Object3D = scene) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
const box = (w: number, h: number, d: number) => new T.BoxGeometry(w, h, d);

// ───────── 坑道
const LEN = ROWS + 14, MIDZ = -ROWS / 2 + 5, HALF = W / 2;
function rocky(w: number, h: number, amp: number, col: number) {
  const g = new T.PlaneGeometry(w, h, Math.round(w / 1.3), Math.round(h / 1.3)), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, (Math.sin(p.getX(i) * 1.7 + p.getY(i) * 2.3) * 0.5 + Math.sin(p.getX(i) * 4.1 - p.getY(i) * 1.3) * 0.5 - 0.6) * amp);
  g.computeVertexNormals(); return new T.Mesh(g, flat(col));
}
{
  const f = rocky(W + 2, LEN, 0.05, 0x6d5140); f.rotation.x = -Math.PI / 2; f.position.set(0, 0, MIDZ); f.receiveShadow = true;
  const c = rocky(W + 2, LEN, 0.8, 0x4c3a30); c.rotation.x = Math.PI / 2; c.position.set(0, 5.6, MIDZ);
  const l = rocky(LEN, 6.4, 0.45, 0x5d4637); l.rotation.y = Math.PI / 2; l.position.set(-HALF - 0.05, 2.8, MIDZ);
  const r = rocky(LEN, 6.4, 0.45, 0x5d4637); r.rotation.y = -Math.PI / 2; r.position.set(HALF + 0.05, 2.8, MIDZ);
  const e = rocky(W + 2, 6.4, 0.4, 0x3c5a5c); e.position.set(0, 2.8, -ROWS - 0.2);
  const b = rocky(W + 2, 6.4, 0.4, 0x5d4637); b.rotation.y = Math.PI; b.position.set(0, 2.8, 10.5);
  scene.add(f, c, l, r, e, b);
}
const wood = flat(0x8a5a33), glowM = new T.MeshBasicMaterial({ color: 0xffdf9a });
const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,190,90,.75)'); g.addColorStop(1, 'rgba(255,150,50,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c); })();
const lamps: T.Vector3[] = [];
for (let z = 8; z > -ROWS; z -= 7) {
  mesh(box(W + 0.6, 0.34, 0.34), wood, 0, 5, z);
  for (const s of [-1, 1]) { mesh(box(0.34, 5, 0.34), wood, s * (HALF - 0.02), 2.5, z); }
  const s = (z / 7) & 1 ? 1 : -1, v = new T.Vector3(s * (HALF - 0.75), 4.2, z); lamps.push(v);
  mesh(box(0.05, 0.6, 0.05), wood, v.x, 4.65, z); mesh(new T.CylinderGeometry(0.13, 0.17, 0.32, 8), glowM, v.x, v.y, z).castShadow = false;
  const sp = new T.Sprite(new T.SpriteMaterial({ map: glowTex, blending: T.AdditiveBlending, depthWrite: false })); sp.scale.setScalar(2.4); sp.position.copy(v); scene.add(sp);
}

// 看板(借金の残り)と買取機
function sign(w: number, h: number, pw: number, ph: number) {
  const c = document.createElement('canvas'); c.width = pw; c.height = ph; const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8;
  return { m: new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: t, fog: true, toneMapped: false })), x: c.getContext('2d')!, t, pw, ph };
}
const board = sign(6.4, 1.3, 1024, 208); board.m.position.set(0, 4.15, 1.25); scene.add(board.m); mesh(box(6.7, 1.55, 0.14), wood, 0, 4.15, 1.15);
function paint(b: ReturnType<typeof sign>, bg: string, fg: string, big: string, small = '') {
  b.x.fillStyle = bg; b.x.fillRect(0, 0, b.pw, b.ph); b.x.fillStyle = fg; b.x.textAlign = 'center'; b.x.textBaseline = 'middle';
  if (small) { b.x.font = `${b.ph * 0.2}px Maru`; b.x.fillText(small, b.pw / 2, b.ph * 0.2); }
  let s = b.ph * (small ? 0.5 : 0.62); b.x.font = `${s}px Dela`; const w = b.x.measureText(big).width; if (w > b.pw * 0.92) { s *= (b.pw * 0.92) / w; b.x.font = `${s}px Dela`; }
  b.x.fillText(big, b.pw / 2, b.ph * (small ? 0.63 : 0.54)); b.t.needsUpdate = true;
}
const SELL = new T.Vector3(-4.6, 0, 3.6), NEXT = new T.Vector3(4.9, 0, 3.4);
const machine = new T.Group(); machine.position.copy(SELL); machine.rotation.y = 0.75; scene.add(machine);
const green = flat(0x2c8a62, { roughness: 0.5 }), dark = flat(0x173b30), red = flat(0xd8412f, { roughness: 0.5 }), steel = flat(0xb9c3c9, { metalness: 0.5, roughness: 0.35 });
mesh(new RoundedBoxGeometry(2.4, 2, 1.4, 2, 0.12), green, 0, 1, 0, machine); mesh(box(1.7, 0.5, 0.3), dark, 0, 0.62, 0.62, machine); mesh(box(2.6, 0.16, 1.6), red, 0, 2.02, 0, machine);
const hopper = mesh(new T.CylinderGeometry(0.95, 0.45, 0.8, 4, 1, true), new T.MeshStandardMaterial({ color: 0xb9c3c9, side: T.DoubleSide, flatShading: true, roughness: 0.4 }), 0, 2.5, 0, machine); hopper.rotation.y = Math.PI / 4;
for (const s of [-1, 1]) mesh(new T.CylinderGeometry(0.1, 0.1, 0.3, 10), s < 0 ? red : steel, s * 0.95, 1.55, 0.74, machine).rotation.x = Math.PI / 2;
const label = sign(1.5, 0.55, 384, 140); label.m.position.set(0, 1.42, 0.72); machine.add(label.m);
const lift = new T.Group(); lift.position.copy(NEXT); lift.rotation.y = -0.75; scene.add(lift);
mesh(box(0.2, 1.5, 0.2), wood, 0, 0.75, 0, lift); mesh(box(1.9, 0.95, 0.1), wood, 0, 1.75, 0, lift);
const nextSign = sign(1.75, 0.8, 448, 205); nextSign.m.position.set(0, 1.75, 0.06); lift.add(nextSign.m);

// 稼ぐほど拠点に積み上がるお金
const hoard: [number, string, number, number, number, number][] = [
  [2e3, 'pileS', 1.1, 5.5, 7.2, 0.4], [1e4, 'bills', 0.8, 4.4, 8.6, 1], [5e4, 'pileL', 1.8, -5.1, 7.4, 0], [2e5, 'silverBars', 1.1, 3.2, 9.3, 0.2], [6e5, 'pileL', 2.1, 5.2, 8.9, 2],
  [2e6, 'bars', 1.5, -3.2, 9.2, 0.3], [6e6, 'pileL', 2.4, -5.2, 9.2, 1], [1.5e7, 'chest', 1.4, 1.6, 9.3, 3.1], [3e7, 'bars', 1.9, -1.2, 9.4, 0], [6e7, 'pileL', 2.8, 4.6, 6.2, 1.2], [1e8, 'chest', 1.9, 0.2, 8.6, 3.1],
];
const hoardM = hoard.map(([min, n, s, x, z, r]) => { const m = mesh(model(n, s), vmat(), x, 0, z); m.rotation.y = r; m.visible = S.total >= min; return m; });
mesh(model('crate', 1.1), vmat(), -5.6, 0, 5.6).rotation.y = 0.3; mesh(model('barrel', 0.95), vmat(), 5.7, 0, 5.2);

// ───────── お金の埋まった山
interface Block { slot: number; row: number; gx: number; tier: number; ore: boolean; hp: number; max: number; y: number; v: number; to: number; flash: number; oi: number }
const NMAX = W * H * TIER_ROWS;
const cube = new RoundedBoxGeometry(0.985, 0.985, 0.985, 1, 0.09);
const cubes = TIERS.map(() => { const m = new T.InstancedMesh(cube, new T.MeshStandardMaterial({ roughness: 0.92, flatShading: true }), NMAX); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; scene.add(m); return m; });
const ores = TIERS.map((t, i) => { const g = model(t.ore, 1, true); g.computeBoundingBox(); const s = g.boundingBox!.getSize(new T.Vector3()); g.scale(1.22 / s.x, 0.8 / s.y, 1.22 / s.z); const m = new T.InstancedMesh(g, vmat(i === 4 ? { emissive: 0x2255aa, emissiveIntensity: 0.35, roughness: 0.2 } : i > 1 ? { metalness: 0.35, roughness: 0.35 } : {}), NMAX); m.castShadow = true; m.frustumCulled = false; scene.add(m); return m; });
let cols: Block[][] = []; let left = 0; const moving = new Set<Block>();
const M = new T.Matrix4(), Q = new T.Quaternion(), V = new T.Vector3(), V2 = new T.Vector3(), ONE = new T.Vector3(1, 1, 1), ZERO = new T.Matrix4().makeScale(0, 0, 0), C = new T.Color(), E3 = new T.Euler();
const bx = (gx: number) => gx - (W - 1) / 2, bz = (row: number) => -row - 0.5;
function place(b: Block, scale = 1) {
  const local = b.slot - b.tier * NMAX; Q.setFromEuler(E3.set(0, ((b.slot * 7) % 4) * Math.PI / 2, 0));
  M.compose(V.set(bx(b.gx), b.y + 0.5, bz(b.row)), Q, V2.setScalar(scale)); cubes[b.tier].setMatrixAt(local, M); cubes[b.tier].instanceMatrix.needsUpdate = true;
  if (b.ore) { ores[b.tier].setMatrixAt(b.oi, M); ores[b.tier].instanceMatrix.needsUpdate = true; }
}
function tint(b: Block) { const j = ((b.slot * 9301 + 49297) % 233280) / 233280; C.setHex(TIERS[b.tier].color).offsetHSL(0, 0, (j - 0.5) * 0.07); if (b.flash > 0) C.lerp(new T.Color(1, 0.95, 0.8), b.flash * 0.7); C.multiplyScalar(0.62 + 0.38 * (b.hp / b.max)); cubes[b.tier].setColorAt(b.slot - b.tier * NMAX, C); cubes[b.tier].instanceColor!.needsUpdate = true; }
// 保存形式: 列ごとに下から p(土) o(お金入り) を並べ、カンマ区切り
function buildHill(saved = '') {
  const parts = saved.split(','), use = parts.length === W * ROWS; cols = []; left = 0; moving.clear();
  for (const m of [...cubes, ...ores]) { for (let i = 0; i < NMAX; i++) m.setMatrixAt(i, ZERO); m.instanceMatrix.needsUpdate = true; }
  const oc = TIERS.map(() => 0);
  for (let row = 0; row < ROWS; row++) for (let gx = 0; gx < W; gx++) {
    const c = row * W + gx, tier = tierOf(row), hp = TIERS[tier].hp * hillMult(S.hill);
    const types = use ? parts[c] : Array.from({ length: H }, () => (Math.random() < ORE_CHANCE ? 'o' : 'p')).join('');
    cols.push([...types].slice(0, H).map((t, i) => { const b: Block = { slot: c * H + i, row, gx, tier, ore: t === 'o', hp, max: hp, y: i, v: 0, to: i, flash: 0, oi: t === 'o' ? oc[tier]++ : -1 }; place(b); tint(b); left++; return b; }));
  }
  ores.forEach((m, i) => (m.count = oc[i]));
}
const packHill = () => cols.map((c) => c.map((b) => (b.ore ? 'o' : 'p')).join('')).join(',');
const colAt = (x: number, z: number) => { const gx = Math.floor(x + W / 2), row = Math.floor(-z); return gx < 0 || gx >= W || row < 0 || row >= ROWS ? null : cols[row * W + gx]; };

// ───────── 破片
const PMAX = TOUCH ? 260 : 700;
const bits = new T.InstancedMesh(box(1, 1, 1), new T.MeshStandardMaterial({ roughness: 0.8 }), PMAX); bits.frustumCulled = false; scene.add(bits);
const P = Array.from({ length: PMAX }, () => ({ p: new T.Vector3(), v: new T.Vector3(), life: 0, s: 0, r: rnd(6) })); let pi = 0;
for (let i = 0; i < PMAX; i++) { bits.setMatrixAt(i, ZERO); bits.setColorAt(i, C.set(1, 1, 1)); }
function burst(at: T.Vector3, color: number, n: number, sp = 4, size = 0.16) {
  for (let i = 0; i < n; i++) { const o = P[pi]; o.p.copy(at).add(V.set(rnd(0.4, -0.4), rnd(0.4, -0.4), rnd(0.4, -0.4))); o.v.set(rnd(sp, -sp), rnd(sp * 1.2, 0), rnd(sp, -sp) + 1); o.life = rnd(0.9, 0.4); o.s = rnd(size, size * 0.4); bits.setColorAt(pi, C.setHex(color).multiplyScalar(rnd(1.3, 0.7))); pi = (pi + 1) % PMAX; }
  bits.instanceColor!.needsUpdate = true;
}

// ───────── 散らばるお金
interface Loot { p: T.Vector3; v: T.Vector3; r: number; k: LootKind; val: number; age: number; hot: boolean; sleep: boolean }
const LMAX = TOUCH ? 320 : 800, loot: Loot[] = [];
const kinds: Record<LootKind, T.InstancedMesh> = {} as never;
for (const [k, s] of [['coin', 0.24], ['bill', 0.4], ['silver', 0.27], ['gold', 0.27], ['gem', 0.27]] as [LootKind, number][]) {
  const m = new T.InstancedMesh(model(k, s, true), vmat(k === 'gem' ? { emissive: 0x3377cc, emissiveIntensity: 0.5, roughness: 0.15 } : k === 'bill' ? { side: T.DoubleSide } : { metalness: 0.3, roughness: 0.3, emissive: k === 'silver' ? 0x222222 : 0x3a2400 }), LMAX); m.count = 0; m.frustumCulled = false; m.castShadow = !TOUCH; scene.add(m); kinds[k] = m;
}
let bagN = 0, bagV = 0, chain = 0, chainT = 0;
let jackT = -9;
function spill(b: Block, at: T.Vector3) {
  const t = TIERS[b.tier], n = b.ore ? 5 : 1, jack = Math.random() < st.luck;
  const each = (t.value * (b.ore ? ORE_MULT : 1) * hillValue(S.hill) * st.value * (jack ? 10 : 1)) / n;
  if (jack && S.time - jackT > 0.5) { jackT = S.time; floatText(at, '大当たり!', '#f0c04f', 34); burst(at, 0xf0c04f, 30, 7, 0.12); play('jackpot', 0.5, 1, 0.8); }
  for (let i = 0; i < n; i++) {
    if (loot.length >= LMAX) { loot[Math.floor(rnd(loot.length))].val += each; continue; }
    loot.push({ p: at.clone().add(V.set(rnd(0.3, -0.3), rnd(0.3, -0.2), rnd(0.3, -0.3))), v: new T.Vector3(rnd(2.2, -2.2), rnd(4.5, 2), rnd(3.6, 0.8)), r: rnd(6), k: t.loot, val: each, age: 0, hot: jack, sleep: false });
  }
}
function deposit(v: number) { S.money += v; S.total += v; gainV += v; gainT = 1.4; pulse = 1; }
let gainV = 0, gainT = 0, pulse = 0;

// ───────── 壊す
function hurt(b: Block, dmg: number, robot = false) {
  if (b.hp <= 0) return; b.hp -= dmg; const at = new T.Vector3(bx(b.gx), b.y + 0.5, bz(b.row));
  if (b.hp > 0) { b.flash = 1; tint(b); flashing.add(b); return; }
  const c = cols[b.row * W + b.gx], i = c.indexOf(b); c.splice(i, 1); left--; moving.delete(b); flashing.delete(b);
  const local = b.slot - b.tier * NMAX; cubes[b.tier].setMatrixAt(local, ZERO); cubes[b.tier].instanceMatrix.needsUpdate = true; if (b.ore) { ores[b.tier].setMatrixAt(b.oi, ZERO); ores[b.tier].instanceMatrix.needsUpdate = true; }
  for (let j = i; j < c.length; j++) { c[j].to = j; moving.add(c[j]); }
  burst(at, TIERS[b.tier].color, robot ? 5 : 9);
  if (robot) { const v = TIERS[b.tier].value * (b.ore ? ORE_MULT : 1) * hillValue(S.hill) * st.value * (Math.random() < st.luck ? 10 : 1); deposit(v); if (at.distanceTo(cam.position) < 14) floatText(at, '+' + yen(v), '#9fe3c4', 17); }
  else { spill(b, at); play(pickOne('break0', 'break1'), 0.55, rnd(1.15, 0.9)); if (b.ore) play('ore', 0.7, rnd(1.15, 0.95), 0.08); }
  if (left === 0) say('山を掘りつくした。看板から次の山へ', 4);
}
const flashing = new Set<Block>();
function hitArea(at: T.Vector3, r: number, dmg: number, main?: Block) {
  const list: Block[] = [];
  for (let row = Math.max(0, Math.floor(-at.z - r - 1)); row <= Math.min(ROWS - 1, -at.z + r + 1); row++) for (const c of cols.slice(row * W, row * W + W)) for (const b of c) if (b !== main && V.set(bx(b.gx), b.y + 0.5, bz(b.row)).distanceTo(at) < r) list.push(b);
  for (const b of list) hurt(b, dmg);
}
function aim(): { b: Block; p: T.Vector3 } | null {
  const d = cam.getWorldDirection(new T.Vector3()), p = cam.position.clone();
  for (let t = 0; t < 4.2; t += 0.06) { p.addScaledVector(d, 0.06); const c = colAt(p.x, p.z); if (c) for (const b of c) if (p.y >= b.y && p.y <= b.y + 1) return { b, p }; }
  return null;
}

// ───────── つるはし・ドリル
const tool = new T.Group(); cam.add(tool); tool.scale.setScalar(0.62); tool.visible = false; const pickG = new T.Group(), drillG = new T.Group(); tool.add(pickG, drillG);
{
  const h = mesh(new T.CylinderGeometry(0.022, 0.028, 0.72, 8), flat(0xa86c3a), 0, 0, 0, pickG); h.castShadow = false;
  const s = new T.Shape(); s.moveTo(-0.34, -0.1); s.quadraticCurveTo(0, 0.12, 0.34, -0.1); s.quadraticCurveTo(0, 0.02, -0.34, -0.1);
  const hd = mesh(new T.ExtrudeGeometry(s, { depth: 0.045, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 1 }), steel, 0, 0.33, -0.022, pickG); hd.castShadow = false; mesh(box(0.09, 0.09, 0.09), red, 0, 0.33, 0, pickG).castShadow = false; hd.rotation.y = 0;
  pickG.rotation.y = Math.PI / 2;
  const body = mesh(new T.CylinderGeometry(0.1, 0.1, 0.34, 12), red, 0, 0.05, 0, drillG), cone = mesh(new T.ConeGeometry(0.1, 0.34, 6, 4), steel, 0, 0.4, 0, drillG); body.castShadow = cone.castShadow = false; drillG.userData.cone = cone; drillG.rotation.x = -1.35;
}
let swing = 1, struck = true, shake = 0, kick = 0;

// ───────── ロボ・ダイナマイト
const robotG = model('robot', 0.95), robotM = vmat();
const robots: { m: T.Mesh; x: number; wait: number; hop: number }[] = [];
function syncRobots() { while (robots.length < S.levels.robot) { const x = [0, 3, -3, 5, -5, 1][robots.length]; const m = mesh(robotG, robotM, x, 0, 1.5); m.rotation.y = Math.PI; robots.push({ m, x, wait: rnd(1), hop: 0 }); } }
const boomG = new T.Group(); for (const i of [-1, 0, 1]) mesh(new T.CylinderGeometry(0.05, 0.05, 0.3, 8), red, i * 0.09, 0, 0, boomG);
interface Bomb { g: T.Group; v: T.Vector3; t: number } const bombs: Bomb[] = []; let boomCd = 0;
const boomLight = new T.PointLight(0xffb050, 0, 16, 1.2); scene.add(boomLight);
function throwBomb() {
  if (!S.levels.dynamite || boomCd > 0 || !playing) return; boomCd = st.boomWait;
  const g = boomG.clone(); g.position.copy(cam.position); scene.add(g); bombs.push({ g, v: cam.getWorldDirection(new T.Vector3()).multiplyScalar(11).add(V.set(0, 2.5, 0)), t: 1.1 }); play('step1', 0.6, 1.6);
}

// ───────── 操作
const pl = { p: new T.Vector3(0, 1.65, 6.2), yaw: 0, pitch: 0.02, vx: 0, vz: 0, bob: 0 };
const keys = new Set<string>(); let digging = false, playing = false, everLocked = false, dragLook = TOUCH, treeOpen = false;
const locked = () => document.pointerLockElement === renderer.domElement;
async function lock() { if (TOUCH) return; try { await (renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined); } catch { if (!everLocked) dragLook = true; } }
document.addEventListener('pointerlockerror', () => { if (!everLocked) { dragLook = true; keysText(); } });
document.addEventListener('pointerlockchange', () => { if (locked()) { everLocked = true; dragLook = false; } else { digging = false; keys.clear(); if (playing && !treeOpen && everLocked) say('クリックで再開', 3); } });
const look = (dx: number, dy: number, k: number) => { pl.yaw -= dx * k; pl.pitch = T.MathUtils.clamp(pl.pitch - dy * k, -1.45, 1.45); };
renderer.domElement.addEventListener('mousedown', (e) => { if (!playing || TOUCH || e.button) return; if (!locked() && !dragLook) { void lock(); return; } digging = true; });
addEventListener('mouseup', () => { if (!TOUCH) digging = false; });
addEventListener('mousemove', (e) => { if (playing && !TOUCH && !treeOpen && (locked() || (dragLook && digging))) look(e.movementX, e.movementY, dragLook ? 0.005 : 0.0023); });
addEventListener('blur', () => { keys.clear(); digging = false; });
addEventListener('keydown', (e) => {
  if (e.repeat) { if (e.code === 'Tab' || e.code === 'Space') e.preventDefault(); return; }
  if (!playing) return;
  if (e.code === 'KeyE' || e.code === 'Tab') { e.preventDefault(); toggleTree(); return; }
  if (e.code === 'Escape' && treeOpen) { toggleTree(false); return; }
  if (treeOpen) return;
  if (e.code === 'KeyQ') throwBomb(); if (e.code === 'KeyF') useThing(); if (e.code === 'Space') { e.preventDefault(); digging = true; }
  if (e.code.startsWith('Arrow')) e.preventDefault(); keys.add(e.code);
});
addEventListener('keyup', (e) => { keys.delete(e.code); if (e.code === 'Space') digging = false; });
// タッチ: 左下のスティックで移動、それ以外をなぞると視点。「掘る」を押したままなぞっても視点が動く
const stick = { id: -1, x: 0, y: 0, sx: 0, sy: 0 }; const looks = new Map<number, [number, number]>();
if (TOUCH) {
  $('stick').hidden = $('bDig').hidden = false; const dig = $('bDig');
  const down = (e: PointerEvent) => {
    if (!playing) return; e.preventDefault();
    if (e.currentTarget !== dig && stick.id < 0 && e.clientX < innerWidth * 0.42 && e.clientY > innerHeight * 0.4) { stick.id = e.pointerId; stick.sx = e.clientX; stick.sy = e.clientY; const s = $('stick'); s.style.left = e.clientX - 60 + 'px'; s.style.top = e.clientY - 60 + 'px'; s.style.bottom = 'auto'; }
    else { looks.set(e.pointerId, [e.clientX, e.clientY]); if (e.currentTarget === dig) digging = true; }
  };
  const up = (e: PointerEvent) => { if (e.pointerId === stick.id) { stick.id = -1; stick.x = stick.y = 0; ($('stick').firstElementChild as HTMLElement).style.transform = ''; } looks.delete(e.pointerId); if (e.target === dig) digging = false; };
  renderer.domElement.addEventListener('pointerdown', down); dig.addEventListener('pointerdown', down);
  addEventListener('pointerup', up); addEventListener('pointercancel', (e) => { up(e); digging = false; });
  addEventListener('pointermove', (e) => {
    if (e.pointerId === stick.id) { let x = (e.clientX - stick.sx) / 45, y = (e.clientY - stick.sy) / 45; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } stick.x = x; stick.y = y; ($('stick').firstElementChild as HTMLElement).style.transform = `translate(${x * 35}px,${y * 35}px)`; return; }
    const o = looks.get(e.pointerId); if (o) { look(e.clientX - o[0], e.clientY - o[1], 0.0062); o[0] = e.clientX; o[1] = e.clientY; }
  });
}
addEventListener('contextmenu', (e) => e.preventDefault());

// ───────── 表示
const floats: { e: HTMLElement; p: T.Vector3; t: number }[] = Array.from({ length: 26 }, () => { const e = document.createElement('span'); e.style.opacity = '0'; $('float').append(e); return { e, p: new T.Vector3(), t: 0 }; }); let fi = 0;
function floatText(p: T.Vector3, text: string, color: string, size: number) { const f = floats[fi]; fi = (fi + 1) % floats.length; f.p.copy(p); f.t = 1; f.e.textContent = text; f.e.style.color = color; f.e.style.fontSize = size + 'px'; }
let msgT = 0; function say(t: string, sec = 2) { $('msg').textContent = t; $('msg').style.opacity = '1'; msgT = sec; }
function keysText() { $('keys').textContent = dragLook ? 'WASD 移動\n押したまま動かす: 視点と掘る' : 'WASD 移動\nクリック長押し 掘る'; }
function toggleTree(on = !treeOpen) {
  treeOpen = on; $('tree').hidden = !on; digging = false; keys.clear(); play(on ? 'open' : 'close', 0.6);
  if (on) { drawTree(); if (locked()) document.exitPointerLock(); const s = $('scroll'); s.scrollLeft = (s.scrollWidth - s.clientWidth) * 0.6; } else if (!dragLook) void lock();
}
function buy(id: Id): boolean {
  const u = byId[id], lv = S.levels[id], c = costOf(u, lv);
  if (lv >= u.max || !unlocked(u, S.levels) || c > S.money) { play('error', 0.5); return false; }
  S.money -= c; S.levels[id]++; st = stats(S.levels); syncRobots(); play('buy', 0.7, 1 + lv * 0.04); $('bBoom').hidden = !S.levels.dynamite; pickG.visible = !S.levels.drill; drillG.visible = !!S.levels.drill; save();
  if (id === 'repay') { toggleTree(false); if (locked()) document.exitPointerLock(); playing = false; play('clear', 0.9); const m = Math.floor(S.time / 60); $('endText').textContent = `${m}分${Math.floor(S.time % 60)}秒で1億円を返しきった。掘り出したお金は合計 ${yen(S.total)}。`; $('end').hidden = false; }
  return true;
}
function save() { try { S.cols = packHill(); localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* 保存できない環境 */ } }
let useAct: (() => void) | null = null; const useThing = () => useAct?.();
function nextHill() { S.hill++; buildHill(); loot.length = 0; pl.p.set(0, 1.65, 6.2); pl.yaw = 0; for (const r of robots) r.m.position.z = 1.5; $('flash').style.opacity = '1'; play('clear', 0.6); say(`${S.hill + 1}つ目の山。5倍かたくて3倍もうかる`, 4); save(); signs(); }
let shownDebt = '', shownNext = '';
function signs(force = false) {
  const d = S.levels.repay ? '完済!' : yen(Math.max(0, GOAL - S.money)); if (force || d !== shownDebt) { shownDebt = d; paint(board, '#f3ecd6', '#c23323', d, S.levels.repay ? '借金' : '借金 1億円まで あと'); }
  const pc = Math.floor((1 - left / cols.length / H) * 100), n = pc >= 70 ? '次の山へ' : `採掘 ${pc}%`; if (force || n !== shownNext) { shownNext = n; paint(nextSign, pc >= 70 ? '#d8412f' : '#143f33', '#f3ecd6', n, pc >= 70 ? '' : '70%で次の山へ'); }
}
const setTxt = (id: string, t: string) => { const e = $(id); if (e.textContent !== t) e.textContent = t; };

// ───────── 毎フレーム
let selling = 0, fullSaid = 0, saveT = 5, signT = 0, stepT = 0, sellTick = 0;
const flies: { p: T.Vector3; a: T.Vector3; t: number; k: LootKind }[] = [];
function update(dt: number) {
  // 移動
  let mx = stick.x, mz = stick.y;
  if (keys.has('KeyW') || keys.has('ArrowUp')) mz--; if (keys.has('KeyS') || keys.has('ArrowDown')) mz++; if (keys.has('KeyA') || keys.has('ArrowLeft')) mx--; if (keys.has('KeyD') || keys.has('ArrowRight')) mx++;
  const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; } if (!playing || treeOpen) mx = mz = 0;
  const sn = Math.sin(pl.yaw), cs = Math.cos(pl.yaw), k = 1 - Math.exp(-dt * 14); pl.vx += ((mx * cs + mz * sn) * st.speed - pl.vx) * k; pl.vz += ((-mx * sn + mz * cs) * st.speed - pl.vz) * k;
  const R = 0.36, solid = (x: number, z: number) => [[-R, -R], [R, -R], [-R, R], [R, R]].some(([a, b]) => colAt(x + a, z + b)?.length) || Math.hypot(x - SELL.x, z - SELL.z) < 1.35;
  const nx = T.MathUtils.clamp(pl.p.x + pl.vx * dt, -HALF + 0.55, HALF - 0.55), nz = T.MathUtils.clamp(pl.p.z + pl.vz * dt, -ROWS + 0.6, 9);
  if (!solid(nx, pl.p.z) || solid(pl.p.x, pl.p.z)) pl.p.x = nx; else pl.vx = 0; if (!solid(pl.p.x, nz) || solid(pl.p.x, pl.p.z)) pl.p.z = nz; else pl.vz = 0;
  const sp = Math.hypot(pl.vx, pl.vz); pl.bob += sp * dt * 1.9; stepT -= sp * dt; if (stepT < 0) { stepT = 2.3; if (sp > 1) play(pickOne('step0', 'step1'), 0.25, rnd(1.1, 0.9)); }
  shake = Math.max(0, shake - dt * 4); kick *= Math.exp(-dt * 12); const sh = CALM ? 0 : shake * shake * 0.09;
  cam.position.set(pl.p.x + rnd(sh, -sh), pl.p.y + (CALM ? 0 : Math.sin(pl.bob * 2) * 0.03 * Math.min(1, sp / 4)) + rnd(sh, -sh), pl.p.z); cam.rotation.set(pl.pitch + (CALM ? 0 : kick * 0.03), pl.yaw, 0);
  cam.updateMatrixWorld();

  // 掘る
  const act = playing && !treeOpen;
  if (act && digging && swing >= 1) { swing = 0; struck = false; }
  if (swing < 1) {
    swing += dt / st.interval;
    if (!struck && swing > 0.4) {
      struck = true; const h = aim();
      if (h) {
        const crit = Math.random() < st.crit, dmg = st.power * (crit ? 4 : 1), pos = new T.Vector3(bx(h.b.gx), h.b.y + 0.5, bz(h.b.row));
        play(pickOne('hit0', 'hit1', 'hit2'), crit ? 0.9 : 0.55, crit ? 0.75 : rnd(1.15, 0.92), 0.05); burst(h.p, crit ? 0xffe08a : TIERS[h.b.tier].color, crit ? 14 : 5, crit ? 6 : 3, 0.09); shake = Math.min(1, shake + (crit ? 0.6 : 0.25)); kick = -1; if (crit) floatText(h.p, '会心!', '#ffd76a', 28);
        const b = h.b; hurt(b, dmg); if (st.radius) hitArea(pos, st.radius, dmg, b);
        $('hp').style.opacity = b.hp > 0 ? '1' : '0'; ($('hp').firstElementChild as HTMLElement).style.width = Math.max(0, (b.hp / b.max) * 100) + '%'; hpT = 0.8;
      }
    }
  }
  hpT -= dt; if (hpT < 0) $('hp').style.opacity = '0';
  const sw = swing < 0.4 ? -Math.sin((swing / 0.4) * Math.PI / 2) : -Math.cos(((Math.min(1, swing) - 0.4) / 0.6) * Math.PI / 2);
  tool.visible = playing; tool.position.set(Math.min(0.34, 0.27 * cam.aspect) + Math.sin(pl.bob) * 0.012, -0.3 + Math.abs(Math.cos(pl.bob)) * 0.012, -0.62); pickG.rotation.set(0, Math.PI / 2, 0); tool.rotation.set(0.25 + sw * 1.15, 0.12, -0.12);
  if (S.levels.drill) { tool.rotation.set(0, 0, 0); tool.position.z += digging ? rnd(0.02, -0.03) : 0; drillG.userData.cone.rotation.y += dt * (digging ? 40 : 3); }

  // 落ちるブロック・光るブロック
  for (const b of moving) { b.v -= 22 * dt; b.y += b.v * dt; if (b.y <= b.to) { b.y = b.to; if (b.v < -4) burst(V.set(bx(b.gx), b.y, bz(b.row)).clone(), TIERS[b.tier].color, 2, 2, 0.08); b.v = 0; moving.delete(b); } place(b); }
  for (const b of flashing) { b.flash -= dt * 6; if (b.flash <= 0) { b.flash = 0; flashing.delete(b); place(b); } else place(b, 1 - b.flash * 0.07); tint(b); }

  // 破片
  for (let i = 0; i < PMAX; i++) { const o = P[i]; if (o.life <= 0) continue; o.life -= dt; o.v.y -= 16 * dt; o.p.addScaledVector(o.v, dt); if (o.p.y < 0.04) { o.p.y = 0.04; o.v.y *= -0.35; o.v.x *= 0.7; o.v.z *= 0.7; } o.r += dt * 7; if (o.life <= 0) bits.setMatrixAt(i, ZERO); else bits.setMatrixAt(i, M.compose(o.p, Q.setFromEuler(E3.set(o.r, o.r * 0.7, 0)), V2.setScalar(o.s * Math.min(1, o.life * 3)))); }
  bits.instanceMatrix.needsUpdate = true;

  // お金
  const cnt: Record<LootKind, number> = { coin: 0, bill: 0, silver: 0, gold: 0, gem: 0 }; chainT -= dt; if (chainT < 0) chain = 0;
  for (let i = loot.length - 1; i >= 0; i--) {
    const o = loot[i]; o.age += dt; const dx = pl.p.x - o.p.x, dy = pl.p.y - 0.7 - o.p.y, dz = pl.p.z - o.p.z, d = Math.hypot(dx, dy, dz);
    if (o.age > 0.4 && d < st.magnet + 0.5 && bagN < st.bag && playing) {
      if (d < 0.65) { loot.splice(i, 1); bagN++; bagV += o.val; chain++; chainT = 0.5; play(pickOne('coin0', 'coin1', 'coin2'), 0.35, Math.min(2.2, 1 + chain * 0.035), 0.035); continue; }
      o.sleep = false; const q = (9 + o.age * 3) / d; o.v.lerp(V.set(dx * q, dy * q, dz * q), 1 - Math.exp(-dt * 9)); o.p.addScaledVector(o.v, dt);
    } else if (!o.sleep) {
      o.v.y -= 18 * dt; o.p.addScaledVector(o.v, dt); o.p.x = T.MathUtils.clamp(o.p.x, -HALF + 0.3, HALF - 0.3); o.p.z = Math.min(9.5, o.p.z); const c = colAt(o.p.x, o.p.z); if (c && o.p.y < c.length) { o.v.z = 3; }
      if (o.p.y < 0.1) { o.p.y = 0.1; if (o.v.y < -1.5) o.v.y *= -0.35; else o.v.y = 0; o.v.x *= 0.75; o.v.z *= 0.75; if (!c?.length && Math.abs(o.v.x) + Math.abs(o.v.y) + Math.abs(o.v.z) < 0.05) o.sleep = true; }
    }
    const spin = o.sleep ? o.r : o.r + o.age * 6; kinds[o.k].setMatrixAt(cnt[o.k]++, M.compose(o.p, Q.setFromEuler(E3.set(o.sleep || o.p.y < 0.12 ? 0 : spin, spin, 0)), V2.setScalar(o.hot ? 1.8 : 1)));
  }
  // 買取機へ飛んでいくお金
  for (let i = flies.length - 1; i >= 0; i--) { const f = flies[i]; f.t += dt * 1.9; if (f.t >= 1) { flies.splice(i, 1); machine.scale.setScalar(1.05); continue; } V.lerpVectors(f.a, V2.set(SELL.x, 2.4, SELL.z), f.t); V.y += Math.sin(f.t * Math.PI) * 1.5; if (cnt[f.k] < LMAX) kinds[f.k].setMatrixAt(cnt[f.k]++, M.compose(V, Q.setFromEuler(E3.set(f.t * 9, f.t * 7, 0)), ONE)); }
  for (const kd of Object.keys(kinds) as LootKind[]) { kinds[kd].count = cnt[kd]; kinds[kd].instanceMatrix.needsUpdate = true; }
  machine.scale.lerp(ONE, 1 - Math.exp(-dt * 10));

  // 入金
  const full = bagN >= st.bag, atM = Math.hypot(pl.p.x - SELL.x, pl.p.z - SELL.z) < 2.9;
  if (full && S.levels.wireless) { deposit(bagV); floatText(V.copy(cam.position).add(cam.getWorldDirection(V2).multiplyScalar(2)), '+' + yen(bagV), '#f0c04f', 30); bagN = bagV = 0; play('sell', 0.5); }
  if (atM && bagN > 0 && playing) {
    selling += dt; const n = Math.max(1, Math.ceil(Math.min(bagN, st.bag * dt * 1.3))), v = n >= bagN ? bagV : (bagV / bagN) * n; bagN -= n; bagV -= v; deposit(v); sellTick -= dt;
    if (flies.length < 40) flies.push({ p: new T.Vector3(), a: new T.Vector3(pl.p.x + rnd(0.4, -0.4), 1, pl.p.z + rnd(0.4, -0.4)), t: 0, k: TIERS[tierOf(Math.max(0, deepest))].loot });
    if (sellTick < 0) { sellTick = 0.05; play(pickOne('coin0', 'coin2'), 0.4, Math.min(2.4, 1 + selling * 1.5)); }
    if (bagN <= 0) { bagN = bagV = 0; play('sell', 0.8); selling = 0; burst(V.set(SELL.x, 2.6, SELL.z).clone(), 0xf0c04f, 26, 4, 0.1); if (!S.levels.pick) say(TOUCH ? '「強化」でつるはしを強くしよう' : 'Eキーで強化しよう', 4); }
  } else selling = 0;
  fullSaid -= dt; if (full && !S.levels.wireless && !atM && fullSaid < 0 && bagN) { fullSaid = 7; say('袋がいっぱい。入口の買取機へ', 2.5); play('error', 0.35); }
  if (pl.p.z < 0) deepest = Math.min(ROWS - 1, Math.floor(-pl.p.z));

  // ロボ
  if (playing) for (const r of robots) {
    let gx = Math.round(r.x + (W - 1) / 2), best = -1;
    for (let o = 0; o < W && best < 0; o++) for (const g of [gx + o, gx - o]) if (g >= 0 && g < W && best < 0) for (let row = 0; row < ROWS; row++) if (cols[row * W + g].length) { if (o && row > -r.m.position.z + 8) break; best = row; gx = g; break; }
    if (best < 0) { r.x = Math.floor(rnd(W)) - 6; continue; }
    const tx = bx(gx), tz = bz(best) + 1.05, dx = tx - r.m.position.x, dz = tz - r.m.position.z, d = Math.hypot(dx, dz);
    if (d > 0.08) { const s = Math.min(d, 3.2 * dt); r.m.position.x += (dx / d) * s; r.m.position.z += (dz / d) * s; }
    else { r.wait -= dt; if (r.wait < 0) { r.wait = 0.9; r.hop = 1; const c = cols[best * W + gx]; const t = c[Math.floor(rnd(c.length))]; burst(V.set(tx, t.y + 0.5, tz - 0.6).clone(), 0xffd98a, 3, 2.5, 0.06); hurt(t, st.robotPower, true); } }
    r.hop = Math.max(0, r.hop - dt * 5); r.m.position.y = Math.sin(r.hop * Math.PI) * 0.18; r.m.rotation.x = -Math.sin(r.hop * Math.PI) * 0.25;
  }

  // 爆弾
  boomCd = Math.max(0, boomCd - dt); boomLight.intensity *= Math.exp(-dt * 9);
  for (let i = bombs.length - 1; i >= 0; i--) {
    const b = bombs[i], p = b.g.position; b.t -= dt; b.v.y -= 14 * dt; V.copy(p).addScaledVector(b.v, dt); const c = colAt(V.x, V.z);
    if ((c && V.y < c.length) || Math.abs(V.x) > HALF - 0.3) { b.v.x *= -0.2; b.v.z *= -0.2; } else p.copy(V); if (p.y < 0.12) { p.y = 0.12; b.v.multiplyScalar(0.5); b.v.y = Math.abs(b.v.y) * 0.5; } b.g.rotation.x += dt * 9;
    if (b.t < 0) { bombs.splice(i, 1); scene.remove(b.g); boomLight.position.copy(p).y += 1; boomLight.intensity = 260; burst(p.clone(), 0xffa030, 60, 11, 0.24); burst(p.clone(), 0x4a4038, 30, 6, 0.34); play('boom', 1); shake = 1.6; if (!CALM) $('flash').style.opacity = '.45'; hitArea(p.clone(), st.boomRadius, st.boomPower); }
  }

  // 灯り(近いランプ3つだけ本当に光らせる)
  const by = [...lamps].sort((a, b) => Math.abs(a.z - cam.position.z + 3) - Math.abs(b.z - cam.position.z + 3)); near.forEach((n, i) => n.position.copy(by[i]));
  for (let i = 0; i < 5; i++) { const s = -i * TIER_ROWS, vis = cam.position.z - s < 33 && s - TIER_ROWS < cam.position.z + 2; cubes[i].visible = ores[i].visible = vis; }

  // 表示
  if (playing) S.time += dt; pulse = Math.max(0, pulse - dt * 5); $('cash').style.transform = `scale(${1 + pulse * 0.07})`; shownMoney += (S.money - shownMoney) * Math.min(1, dt * 10); if (Math.abs(S.money - shownMoney) < 1) shownMoney = S.money; setTxt('cash', yen(shownMoney));
  gainT -= dt; if (gainT < 0) gainV = 0; setTxt('gain', gainV ? '+' + yen(gainV) : '');
  setTxt('debtLeft', S.levels.repay ? 'なし' : yen(Math.max(0, GOAL - S.money))); $('debtBar').style.width = (S.levels.repay ? 100 : Math.min(100, (S.money / GOAL) * 100)) + '%';
  setTxt('bagN', `${bagN}/${st.bag}`); setTxt('bagV', bagV ? yen(bagV) : ''); $('bagBar').style.width = (bagN / st.bag) * 100 + '%'; $('bagBox').classList.toggle('full', full);
  const row = Math.floor(-pl.p.z); setTxt('depth', (S.hill ? `${S.hill + 1}つ目の山 ` : '') + (row >= 0 ? `奥へ ${row}m ${TIERS[tierOf(row)].name}` : '拠点'));
  ($('bBoom').lastElementChild as HTMLElement).style.transform = `scaleX(${boomCd / st.boomWait})`;
  msgT -= dt; if (msgT < 0) $('msg').style.opacity = '0'; const fl = $('flash'); if (fl.style.opacity !== '0') fl.style.opacity = String(Math.max(0, +fl.style.opacity - dt * 3));
  for (const f of floats) { if (f.t <= 0) continue; f.t -= dt * 1.1; f.p.y += dt * 0.9; V.copy(f.p).project(cam); f.e.style.opacity = V.z > 1 ? '0' : String(Math.min(1, Math.max(0, f.t * 2))); f.e.style.transform = `translate(${(V.x * 0.5 + 0.5) * innerWidth}px,${(-V.y * 0.5 + 0.5) * innerHeight}px) translate(-50%,-50%)`; }
  const canNext = 1 - left / cols.length / H >= 0.7 && Math.hypot(pl.p.x - NEXT.x, pl.p.z - NEXT.z) < 2.6; useAct = canNext ? nextHill : null; $('bUse').hidden = !canNext; if (canNext) setTxt('bUse', TOUCH ? '次の山へ' : '次の山へ(F)');
  signT -= dt; if (signT < 0) { signT = 0.4; signs(); setTxt('can', String(affordable() || '')); hoard.forEach((h, i) => { if (S.total >= h[0] && !hoardM[i].visible) { hoardM[i].visible = true; } }); if (treeOpen) drawTree(); }
  saveT -= dt; if (saveT < 0 && playing) { saveT = 5; save(); }
}
let hpT = 0, shownMoney = S.money, deepest = 0;

// ───────── はじまり
initTree(() => S, buy); buildHill(S.cols); syncRobots(); pickG.visible = !S.levels.drill; drillG.visible = !!S.levels.drill; $('bBoom').hidden = !S.levels.dynamite;
$('how').textContent = TOUCH ? '左で歩く、右をなぞって見る、「掘る」を長押し。\n袋がいっぱいになったら入口の買取機へ。' : 'WASDで歩く、クリック長押しで掘る。\n袋がいっぱいになったら入口の買取機へ。';
if (hadSave) { $('bStart').textContent = 'つづきを掘る'; $('bReset').hidden = false; }
let sure = false; $('bReset').onclick = () => { if (!sure) { sure = true; $('bReset').textContent = '本当に全部消す'; return; } try { localStorage.removeItem(KEY); } catch { /* なし */ } S = { money: 0, total: 0, levels: zeroLevels(), hill: 0, time: 0, cols: '' }; st = stats(S.levels); shownMoney = 0; robots.splice(0).forEach((r) => scene.remove(r.m)); hoardM.forEach((m) => (m.visible = false)); pickG.visible = true; drillG.visible = false; $('bBoom').hidden = true; buildHill(); signs(true); $('bReset').hidden = true; $('bStart').textContent = '掘りはじめる'; };
const begin = () => { void startAudio(); $('title').hidden = $('end').hidden = true; $('hud').hidden = false; playing = true; pl.pitch = 0; keysText(); void lock(); };
$('bStart').onclick = () => { begin(); if (!S.total) say('まっすぐ進んで、壁を掘ろう', 4); }; $('bGo').onclick = begin;
$('bTree').onclick = () => toggleTree(true); $('bClose').onclick = () => toggleTree(false); $('bBoom').onclick = throwBomb; $('bUse').onclick = useThing;
$('bMute').onclick = () => { setMuted(!muted); $('bMute').textContent = muted ? '音 なし' : '音 あり'; };
addEventListener('pagehide', () => { if (playing) save(); });
const labels = () => { paint(label, '#f3ecd6', '#143f33', '買取機'); signs(true); }; labels(); void Promise.all([document.fonts.load('40px Dela', '億円'), document.fonts.load('40px Maru', '億円')]).then(labels, () => {});
let paused = false, prev = performance.now(); function frame(now: number) { const dt = Math.min(0.05, (now - prev) / 1000); prev = now; if (!paused) update(dt); renderer.render(scene, cam); requestAnimationFrame(frame); } requestAnimationFrame(frame);
if (import.meta.env.MODE === 'test') Object.assign(window, { __g: { S: () => S, pl, cols: () => cols, buy, UPGRADES, bag: () => [bagN, bagV, st.bag], loot, info: renderer.info, set: (d: boolean) => (digging = d), step: (n: number, dt = 1 / 60) => { for (let i = 0; i < n; i++) update(dt); }, keys, cam, pause: () => (paused = true), bomb: throwBomb, next: nextHill, st: () => st, left: () => left } });
