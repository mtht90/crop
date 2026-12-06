import * as THREE from 'three';
import { camera, renderer, isTouch, scene } from '../core/render';
import { input, pollInput, clearSticks } from '../core/input';
import { settings, meta, save } from '../core/save';
import { sfx, music, musicDuck } from '../core/audio';
import { Player } from './player';
import { enemies } from './enemies';
import { G, refreshStats, hitArea, type WeaponSlot } from './state';
import { WEAPONS, PASSIVES, W, PS, RUN_TIME, MAX_WEAPONS, MAX_PASSIVES, WEAPON_MAX, PASSIVE_MAX, SPAWNS, MINIBOSS, FINAL_BOSS, ENEMIES, BOSS_JP, xpToNext, type WeaponId, type PassiveId } from './data';
import { makeWeapon, updateWeapons, resetWeapons } from './weapons';
import { initPickups, drop, updatePickups, resetPickups, vacuumAll } from './pickups';
import { initBoss, addBoss, updateBoss, resetBoss } from './boss';
import { fb, glint, flat, decal, flash, juice, shake, hitstop, clearFx, R, dmgNum } from '../fx/fx';
import { collideObstacles, resetWorld, setWorldMode, setFadeFocus } from '../world/world';
import { splat, side, coverage, consume, updatePaint, resetPaint, stats as paintStats, paintUniforms } from './paint';
import { hitEnemy } from './state';

/** Run orchestration: spawning director, progression, damage to the player, camera, aim. */
export const ui = {
  levelUp: (_c: Choice[]) => {}, chest: (_r: ChestResult) => {}, results: (_win: boolean) => {}, banner: (_t: string, _s?: string, _cls?: string) => {},
  bossBar: (_name: string | null) => {}, hud: () => {}, flashLevel: () => {}, revive: () => {},
};
export interface Choice { kind: 'weapon' | 'passive' | 'heal' | 'coins'; id?: string; lv: number; isNew: boolean; name: string; desc: string; icon: string; evo?: boolean }
export interface ChestResult { items: Choice[]; coins: number; evo: WeaponId | null }

const _v = new THREE.Vector3(), _ray = new THREE.Raycaster(), _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let spawnAcc = 0, eventIdx = 0, minibossIdx = 0, finalSpawned = false, deathT = 0, winT = 0, introT = 0, startCoins = 0;
const camPos = new THREE.Vector3(0, 9, 9), camLook = new THREE.Vector3();
let camFocus: { x: number; z: number; t: number } | null = null;
let viewR = 14;

export function initGame() {
  G.player = new Player();
  enemies.init();
  enemies.onDeath = onDeath;
  initPickups(onCollect);
  initBoss(damagePlayer, (n, x, z) => enemies.spawn(n, x, z, hpMul()));
}

export function startRun(first: WeaponId = 'star') {
  resetWeapons(); enemies.reset(); resetPaint(); paintGaugeT = 0; gooT = 9; ownT = 0; resetPickups(); resetBoss(); clearFx(); resetWorld();
  Object.assign(G, { t: 0, level: 1, xp: 0, xpNext: xpToNext(1), kills: 0, coins: 0, pendingLevels: 0, weapons: [], passives: [], revives: 0, bossAlive: 0, finalBoss: -1, rerolls: 2, skips: 1, regenAcc: 0, dmgTaken: 0, evolved: 0, timeScale: 1, aimTarget: -1, paintGauge: 0, paintCov: 0, paintSide: 0, paintMove: 1, paintCd: 1, bursts: 0 });
  G.player.reset(); refreshStats(); G.hp = G.stats.maxHp; G.revives = G.stats.revive;
  addWeapon(first);
  spawnAcc = 0; eventIdx = 0; minibossIdx = 0; finalSpawned = false; deathT = 0; winT = 0; introT = 1.6; camFocus = null; startCoins = meta.coins;
  camPos.set(0, 4, 5); camLook.set(0, 0.8, 0);
  G.state = 'intro'; input.enabled = true; clearSticks();
  G.player.playFull('cast', 0.1); G.player.setFace('happy', 1, 1.6);
  glint('f_divine', new THREE.Vector3(0, 1.2, 0), 5, 0xffd0f0, 1.4, { grow: 0.4 });
  decal(new THREE.Vector3(), 6, { ring: true, color: 0xffb0d8, add: true, life: 1.2, alpha: 1.2 });
  music('bgm_game2'); sfx('magic1', { vol: 0.5 }); setWorldMode(true);
  ui.bossBar(null); ui.hud();
}

// ---------------------------------------------------------------- inventory
export function addWeapon(id: WeaponId) {
  const s: WeaponSlot = { id, lv: 1, evo: false, inst: null, dmgDone: 0 }; s.inst = makeWeapon(s); G.weapons.push(s);
}
export function addPassive(id: PassiveId) { G.passives.push({ id, lv: 1 }); refreshStats(); }
export function applyChoice(c: Choice) {
  if (c.kind === 'weapon') { const s = G.weapons.find((w) => w.id === c.id); if (s) s.lv++; else addWeapon(c.id as WeaponId); }
  if (c.kind === 'passive') { const p = G.passives.find((x) => x.id === c.id); if (p) p.lv++; else G.passives.push({ id: c.id as PassiveId, lv: 1 }); refreshStats(); }
  if (c.kind === 'heal') { G.hp = Math.min(G.stats.maxHp, G.hp + 40); }
  if (c.kind === 'coins') { G.coins += 30; }
}
function weaponChoice(id: WeaponId): Choice {
  const s = G.weapons.find((w) => w.id === id); const d = W[id];
  return s ? { kind: 'weapon', id, lv: s.lv + 1, isNew: false, name: d.name, desc: d.lv[s.lv - 1], icon: 'w_' + id } : { kind: 'weapon', id, lv: 1, isNew: true, name: d.name, desc: d.desc, icon: 'w_' + id };
}
function passiveChoice(id: PassiveId): Choice {
  const p = G.passives.find((x) => x.id === id); const d = PS[id];
  return { kind: 'passive', id, lv: (p?.lv ?? 0) + 1, isNew: !p, name: d.name, desc: p ? d.per : `${d.desc}（${d.per}）`, icon: 'p_' + id };
}
export function genChoices(): Choice[] {
  const pool: { c: Choice; w: number }[] = [];
  for (const d of WEAPONS) {
    const s = G.weapons.find((w) => w.id === d.id);
    if (s) { if (s.lv < WEAPON_MAX && !s.evo) pool.push({ c: weaponChoice(d.id), w: 1.4 }); }
    else if (G.weapons.length < MAX_WEAPONS) pool.push({ c: weaponChoice(d.id), w: 1.0 });
  }
  for (const d of PASSIVES) {
    const p = G.passives.find((x) => x.id === d.id);
    if (p) { if (p.lv < PASSIVE_MAX) pool.push({ c: passiveChoice(d.id), w: 1.0 }); }
    else if (G.passives.length < MAX_PASSIVES) pool.push({ c: passiveChoice(d.id), w: 0.8 });
  }
  const n = Math.random() < G.stats.luck ? 4 : 3; const out: Choice[] = [];
  while (out.length < n && pool.length) {
    const tot = pool.reduce((a, b) => a + b.w, 0); let r = Math.random() * tot; let k = 0;
    for (; k < pool.length - 1; k++) { r -= pool[k].w; if (r <= 0) break; }
    out.push(pool[k].c); pool.splice(k, 1);
  }
  if (!out.length) out.push({ kind: 'heal', lv: 0, isNew: false, name: 'おいしいケーキ', desc: 'HPを40回復', icon: 'heal' }, { kind: 'coins', lv: 0, isNew: false, name: 'コインのふくろ', desc: 'コイン +30', icon: 'coins' });
  return out;
}
function evolvable(): WeaponId | null {
  for (const s of G.weapons) if (!s.evo && s.lv >= WEAPON_MAX && G.passives.some((p) => p.id === W[s.id].with)) return s.id;
  return null;
}
function openChest() {
  const evo = evolvable(); const items: Choice[] = []; let coins = Math.round((20 + Math.random() * 30) * G.stats.coin);
  if (evo) {
    const s = G.weapons.find((w) => w.id === evo)!; s.evo = true; G.evolved++;
    items.push({ kind: 'weapon', id: evo, lv: 9, isNew: false, name: W[evo].evo, desc: W[evo].evoDesc, icon: 'w_' + evo, evo: true });
  } else {
    const n = Math.random() < 0.1 + G.stats.luck ? 3 : Math.random() < 0.4 ? 2 : 1;
    for (let k = 0; k < n; k++) {
      const up: Choice[] = [];
      for (const s of G.weapons) if (s.lv < WEAPON_MAX && !s.evo) up.push(weaponChoice(s.id));
      for (const p of G.passives) if (p.lv < PASSIVE_MAX) up.push(passiveChoice(p.id));
      if (!up.length) { coins += 40; continue; }
      const c = up[(Math.random() * up.length) | 0]; applyChoice(c); items.push(c);
    }
  }
  G.coins += coins; G.state = 'chest'; musicDuck(0.35);
  ui.chest({ items, coins, evo });
}

// ---------------------------------------------------------------- events
function hpMul() { return 1 + (G.t / RUN_TIME) * 2.4 + Math.max(0, G.t - RUN_TIME) / 60; }
function onDeath(i: number) {
  const def = enemies.def(i); const x = enemies.x[i], z = enemies.z[i]; const s = enemies.scale[i];
  G.kills++;
  // every kill bursts into our paint: the run literally colours the meadow
  splat(x, z, (enemies.elite[i] ? 2.3 : 0.55 + s * 0.42) * Math.sqrt(G.stats.area) * R(0.85, 1.15), 0);
  fb('impact04', new THREE.Vector3(x, s * 0.45, z), 1.2 + s * 0.9, { add: true, color: enemies.elite[i] ? 0xffd070 : 0xffd0e4, fps: 60, frames: 40 });
  if (Math.random() < 0.5) glint('f_ring', new THREE.Vector3(x, s * 0.45, z), 0.8 + s, 0xffc8e0, 0.25, { grow: 1.2 });
  if (G.kills % 3 === 0) sfx(['pop1', 'pop2', 'bubble3'], { vol: 0.28, gap: 0.04, max: 3, jitter: 0.2 });
  const xv = enemies.xpv[i];
  if (def.boss) {
    bossDeath(i, def.name);
  } else {
    if (enemies.elite[i]) { drop('chest', x, z); drop('gem3', x + 0.5, z, 25); }
    else drop(xv >= 20 ? 'gem3' : xv >= 4 ? 'gem2' : 'gem1', x, z, xv);
    const luck = 1 + G.stats.luck * 3;
    if (Math.random() < 0.025 * luck) drop('coin', x + 0.2, z, 1);
    if (Math.random() < 0.006 * luck) drop('heart', x, z + 0.2, 1);
    if (Math.random() < 0.0015 * luck) drop('vacuum', x, z, 1);
  }
  if (Math.random() < 0.06) G.player.setFace('happy', 0.8, 0.6);
}
function bossDeath(i: number, name: string) {
  const x = enemies.x[i], z = enemies.z[i]; const p = new THREE.Vector3(x, 0, z);
  G.bossAlive = Math.max(0, G.bossAlive - 1);
  hitstop(0.25); shake(0.8); juice.white = 0.6;
  for (let k = 0; k < 5; k++) setTimeoutGame(() => {
    const q = p.clone().add(new THREE.Vector3(R(-1.5, 1.5), 0, R(-1.5, 1.5)));
    fb('Explosion02HD', q.clone().setY(1.5), 4.5, { bright: 1.4, fps: 30, color: 0xfff0f8 });
    fb('DiscSmoke01', q.clone().setY(0.4), 6, { bright: 1.6, fps: 40, color: 0xf0dce6, opacity: 0.8, grow: 0.5 });
    decal(q, 8, { ring: true, color: 0xffc0e0, add: true, life: 0.6, alpha: 1.4 });
    flash(q.clone().setY(2), 0xffb0e0, 14, 0.5, 12); sfx('boom', { vol: 0.6 });
  }, k * 0.18);
  sfx('bossdie', { vol: 0.8 });
  for (let k = 0; k < 7; k++) splat(x + R(-3, 3), z + R(-3, 3), R(2.2, 3.6), 0);
  const gems = name === FINAL_BOSS ? 0 : 14;
  for (let k = 0; k < gems; k++) drop(k % 4 === 0 ? 'gem3' : 'gem2', x + R(-2, 2), z + R(-2, 2), k % 4 === 0 ? 25 : 6);
  for (let k = 0; k < 8; k++) drop('coin', x + R(-2, 2), z + R(-2, 2), 3);
  if (name !== FINAL_BOSS) { drop('chest', x, z); drop('heart', x + 1, z, 1); ui.bossBar(null); ui.banner('たおした！', BOSS_JP[name], 'good'); music('bgm_game2'); }
  else { G.finalBoss = -1; winT = 0.0001; ui.bossBar(null); }
}
function onCollect(p: { kind: string; val: number; x: number; z: number }) {
  if (p.kind.startsWith('gem')) {
    G.xp += p.val * G.stats.xp; sfx(['gem1', 'gem2', 'gem3'], { vol: 0.16, gap: 0.03, max: 4, rate: 1 + Math.min(0.6, G.xp / G.xpNext * 0.5) });
    glint('f_sparkle', new THREE.Vector3(G.player.pos.x, 1.0, G.player.pos.z), 0.6, p.kind === 'gem1' ? 0x9fdcff : p.kind === 'gem2' ? 0xa6ffcc : 0xffb6ea, 0.25, { grow: 0.6 });
    while (G.xp >= G.xpNext) { G.xp -= G.xpNext; G.level++; G.xpNext = xpToNext(G.level); G.pendingLevels++; }
  } else if (p.kind === 'coin') { G.coins += Math.max(1, Math.round(p.val * G.stats.coin)); sfx(['coin1', 'coin2'], { vol: 0.3, gap: 0.05 }); }
  else if (p.kind === 'heart') { G.hp = Math.min(G.stats.maxHp, G.hp + 30); sfx('heal', { vol: 0.4 }); healFx(30); }
  else if (p.kind === 'vacuum') { vacuumAll(); sfx('evolve', { vol: 0.4, rate: 1.4 }); glint('f_nova', new THREE.Vector3(G.player.pos.x, 1, G.player.pos.z), 4, 0xffe27a, 0.4, { grow: 1 }); }
  else if (p.kind === 'chest') { sfx('chest', { vol: 0.7 }); openChest(); }
}
function healFx(v: number) {
  const p = G.player.pos; dmgNum(new THREE.Vector3(p.x, 1.9, p.z), v, false, 0x7dffa8);
  for (let k = 0; k < 8; k++) glint(k % 2 ? 'symbol_01' : 'f_sparkle', new THREE.Vector3(p.x + R(-0.4, 0.4), R(0.3, 1.3), p.z + R(-0.4, 0.4)), R(0.2, 0.35), 0x8dffb8, 0.8, { vel: new THREE.Vector3(0, R(0.6, 1.4), 0), grow: -0.3 });
}
let lastHurt = 0;
export function damagePlayer(d: number, fx: number, fz: number) {
  if (G.state !== 'play' || G.player.inv > 0 || G.hp <= 0) return;
  const dmg = Math.max(1, d - G.stats.armor); G.hp -= dmg; G.dmgTaken += dmg;
  G.player.inv = 0.55; G.player.hurt(); juice.hurt = Math.min(1, 0.5 + dmg / 40); shake(0.22); hitstop(0.05);
  const p = G.player.pos; dmgNum(new THREE.Vector3(p.x, 1.8, p.z), dmg, false, 0xff5a7a);
  fb('impact08', new THREE.Vector3(p.x, 1, p.z), 1.6, { add: true, color: 0xff8fb8, fps: 60, frames: 40 });
  const kx = p.x - fx, kz = p.z - fz, L = Math.hypot(kx, kz) || 1; G.player.vel.x += kx / L * 4; G.player.vel.z += kz / L * 4;
  if (G.real - lastHurt > 0.15) { sfx('hurt', { vol: 0.6 }); lastHurt = G.real; }
  if (G.hp <= 0) {
    G.hp = 0;
    if (G.revives > 0) { G.revives--; revive(); return; }
    G.state = 'dead'; deathT = 0; G.player.playFull('death', 0.15); G.player.setFace('sad', 1, 9); musicDuck(0.25); sfx('gameover', { vol: 0.7 }); clearSticks(); input.enabled = false;
  }
}
export function giveUp() { G.revives = 0; G.state = 'play'; G.player.inv = 0; G.hp = 1; damagePlayer(1e6, G.player.pos.x, G.player.pos.z); }
function revive() {
  G.hp = G.stats.maxHp * 0.6; G.player.inv = 2.5; juice.white = 0.8; hitstop(0.3);
  const p = G.player.pos;
  glint('f_divine', new THREE.Vector3(p.x, 1.4, p.z), 7, 0xffe0f0, 1.2, { grow: 0.5 });
  decal(p, 14, { ring: true, color: 0xffd0e8, add: true, life: 0.9, alpha: 1.6 });
  hitArea(p.x, p.z, 6, 400, { kb: 14, fx: 0xffe0f0 });
  sfx('evolve', { vol: 0.7 }); ui.banner('ふっかつ！', 'もういちど がんばろう', 'good'); ui.revive();
}

// tiny game-time scheduler (pauses with the game)
const gtimers: { fn: () => void; t: number }[] = [];
export function setTimeoutGame(fn: () => void, t: number) { gtimers.push({ fn, t }); }

// ---------------------------------------------------------------- director
function computeViewR() {
  // farthest visible ground point from the player: spawn just outside it
  let m = 0; for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    _ray.setFromCamera(new THREE.Vector2(x, y), camera); const hit = _ray.ray.intersectPlane(_plane, _v);
    const d = hit ? Math.hypot(hit.x - G.player.pos.x, hit.z - G.player.pos.z) : 30; m = Math.max(m, Math.min(30, d));
  }
  viewR = THREE.MathUtils.clamp(m + 1.5, 10, 17); // low camera sees far up-screen: cap so spawns stay close
}
function spawnAt(name: string, ang?: number, rr?: number, o: any = {}) {
  const a = ang ?? R(0, 6.283); const r = rr ?? viewR + R(0, 3);
  // bias spawns toward the movement direction so the player runs into enemies
  return enemies.spawn(name, G.player.pos.x + Math.cos(a) * r, G.player.pos.z + Math.sin(a) * r, hpMul(), o);
}
function pickType() {
  const t = Math.min(G.t, RUN_TIME - 1); const act = SPAWNS.filter(([a, b]) => t >= a && t < b);
  const tot = act.reduce((s, x) => s + x[3], 0); let r = Math.random() * tot;
  for (const x of act) { r -= x[3]; if (r <= 0) return x[2]; }
  return act[0]?.[2] ?? 'Mushroom';
}
const EVENTS: [number, () => void][] = [
  [42, () => { ui.banner('かこまれた！', 'キノコのわ', 'warn'); for (let k = 0; k < 26; k++) spawnAt('Mushroom', (k / 26) * Math.PI * 2, 9.5); }],
  [100, () => { ui.banner('コウモリのむれ！', '', 'warn'); const a = R(0, 6.28); for (let k = 0; k < 30; k++) spawnAt('Bat', a + R(-0.4, 0.4), viewR + R(0, 4)); }],
  [150, () => { ui.banner('かこまれた！', 'ゴーストのわ', 'warn'); for (let k = 0; k < 30; k++) spawnAt('Ghost', (k / 30) * Math.PI * 2, 10); }],
  [205, () => { ui.banner('コウモリのむれ！', '', 'warn'); for (const a of [R(0, 6.28), R(0, 6.28)]) for (let k = 0; k < 24; k++) spawnAt('Bat', a + R(-0.4, 0.4), viewR + R(0, 4)); }],
  [265, () => { ui.banner('さいごの大波！', '', 'warn'); for (let k = 0; k < 36; k++) spawnAt(k % 2 ? 'Skull' : 'Alien_Tall', (k / 36) * Math.PI * 2, 11); }],
];
function spawnBoss(name: string, final: boolean) {
  const a = Math.atan2(G.aim.z, G.aim.x) + R(-0.8, 0.8);
  const i = enemies.spawn(name, G.player.pos.x + Math.cos(a) * (viewR - 2), G.player.pos.z + Math.sin(a) * (viewR - 2), 1 + (final ? 0 : 0), { boss: true });
  if (i < 0) return;
  addBoss(i, name, final); G.bossAlive++;
  if (final) G.finalBoss = i;
  ui.banner(final ? 'さいごのボス' : 'ボス出現！', BOSS_JP[name], 'boss'); ui.bossBar(name);
  sfx('gong', { vol: 0.6 }); setTimeoutGame(() => sfx(['roar1', 'roar3'], { vol: 0.7, rate: final ? 0.75 : 0.95 }), 0.5);
  music('bgm_boss');
  camFocus = { x: enemies.x[i], z: enemies.z[i], t: 1.4 }; juice.slowmo = 0.35;
  glint('f_divine', new THREE.Vector3(enemies.x[i], 2, enemies.z[i]), 8, final ? 0xffd080 : 0xd080ff, 1.4, { grow: 0.3 });
  decal(new THREE.Vector3(enemies.x[i], 0, enemies.z[i]), 12, { ring: true, color: 0xd080ff, add: true, life: 1.0, alpha: 1.4 });
}
function director(dt: number) {
  const t = G.t;
  while (eventIdx < EVENTS.length && t >= EVENTS[eventIdx][0]) { EVENTS[eventIdx][1](); eventIdx++; }
  while (minibossIdx < MINIBOSS.length && t >= MINIBOSS[minibossIdx][0]) { spawnBoss(MINIBOSS[minibossIdx][1], false); minibossIdx++; }
  if (!finalSpawned && t >= RUN_TIME) { finalSpawned = true; spawnBoss(FINAL_BOSS, true); }
  const target = Math.min(330, (14 + Math.min(t, RUN_TIME) * 0.78) * (G.bossAlive ? 0.6 : 1));
  const rate = Math.max(0.6, (target - enemies.count) * 1.2);
  spawnAcc += dt * Math.min(45, rate);
  while (spawnAcc >= 1) {
    spawnAcc -= 1; if (enemies.count >= target) { spawnAcc = 0; break; }
    const mv = G.player.vel; const moving = mv.lengthSq() > 1;
    const a = moving && Math.random() < 0.45 ? Math.atan2(mv.z, mv.x) + R(-0.9, 0.9) : undefined;
    spawnAt(pickType(), a, undefined, { elite: t > 45 && Math.random() < 0.006 });
  }
  // despawn far stragglers (respawn them ahead) so the horde stays around the player
  for (let i = 0; i < enemies.n; i++) {
    if (!enemies.alive[i] || enemies.boss[i] || enemies.dying[i] > 0) continue;
    const dx = enemies.x[i] - G.player.pos.x, dz = enemies.z[i] - G.player.pos.z;
    if (dx * dx + dz * dz > (viewR + 12) ** 2) { const a = Math.atan2(-dz, -dx) + R(-0.6, 0.6); enemies.x[i] = G.player.pos.x + Math.cos(a) * (viewR + 1); enemies.z[i] = G.player.pos.z + Math.sin(a) * (viewR + 1); }
  }
}

// ---------------------------------------------------------------- territory paint
let paintGaugeT = 0, gooT = 9, ownT = 0;
const GAUGE_PER_M2 = 3;
function updateTerritory(dt: number, active: boolean) {
  const p = G.player.pos;
  updatePaint(dt, p.x, p.z, G.real);
  if (!active) { input.burstPressed = false; G.paintMove = 1; G.paintCd = 1; return; }
  G.paintGauge = Math.min(100, G.paintGauge + paintStats.gained * GAUGE_PER_M2); paintStats.gained = 0;
  const sd = side(p.x, p.z); G.paintSide = sd;
  const wantMove = sd === 1 ? 1.3 : sd === -1 ? 0.7 : 1; G.paintMove += (wantMove - G.paintMove) * (1 - Math.exp(-dt * 8));
  G.paintCd = sd === 1 ? 0.8 : sd === -1 ? 1.15 : 1;
  paintGaugeT -= dt; if (paintGaugeT <= 0) { paintGaugeT = 0.25; G.paintCov = coverage(p.x, p.z, 8).mine; }
  // ownership sparkle while standing on our paint
  ownT -= dt; if (sd === 1 && G.player.speed > 0.5 && ownT <= 0) { ownT = 0.09; glint('f_pearl', new THREE.Vector3(p.x + R(-0.25, 0.25), 0.05, p.z + R(-0.25, 0.25)), R(0.12, 0.22), 0xffc4e0, 0.45, { vel: new THREE.Vector3(R(-0.6, 0.6), R(1.2, 2.2), R(-0.6, 0.6)), g: 6, grow: -0.5 }); }
  // enemy goo: elites and bosses ooze violet puddles
  for (let i = 0; i < enemies.n; i++) {
    if (!enemies.alive[i] || enemies.dying[i] > 0 || !(enemies.elite[i] || enemies.boss[i])) continue;
    if (Math.random() < dt * (enemies.boss[i] ? 0.55 : 0.35)) splat(enemies.x[i] + R(-0.5, 0.5), enemies.z[i] + R(-0.5, 0.5), enemies.boss[i] ? R(1.5, 2.2) : R(0.9, 1.3), 1);
  }
  // violet goo rain (from 1:15): blobs fall around you and claim ground back
  if (G.t > 75) {
    gooT -= dt;
    if (gooT <= 0) {
      gooT = R(6.5, 9.5) * (1 - Math.min(0.4, G.t / RUN_TIME * 0.4));
      const n = 1 + ((Math.random() * (1.5 + G.t / 150)) | 0);
      for (let k = 0; k < n; k++) {
        const a = R(0, 6.283), r = R(3.5, 9); const q = new THREE.Vector3(p.x + Math.cos(a) * r + G.player.vel.x * 0.5, 0, p.z + Math.sin(a) * r + G.player.vel.z * 0.5);
        decal(q, 2.6, { ring: true, color: 0x8a4cc0, life: 0.75, alpha: 0.9 });
        glint('f_pearl', q.clone().setY(7), 0.9, 0x7a3ab0, 0.7, { normal: true, vel: new THREE.Vector3(0, -10, 0), grow: -0.2 });
        setTimeoutGame(() => {
          splat(q.x, q.z, R(1.7, 2.5), 1);
          fb('impact07', q.clone().setY(0.3), 2.4, { color: 0x6a2c9a, fps: 50, frames: 40 });
          for (let j = 0; j < 6; j++) glint('f_pearl', q.clone().setY(0.2), R(0.15, 0.3), 0x5a2488, 0.6, { normal: true, vel: new THREE.Vector3(R(-2.5, 2.5), R(2, 4.5), R(-2.5, 2.5)), g: 12, grow: -0.3 });
          if (Math.hypot(q.x - G.player.pos.x, q.z - G.player.pos.z) < 2.2) damagePlayer(6 + G.t / 30, q.x, q.z);
          sfx(['splash1', 'splash2', 'splash3'], { vol: 0.35, gap: 0.05, jitter: 0.2 });
        }, 0.7);
      }
    }
  }
  if (input.burstPressed) { input.burstPressed = false; if (G.paintGauge >= 100) paintBurst(); }
}
/** ぬりバースト: every enemy standing on our paint gets launched by a geyser; the paint is spent. */
export function paintBurst() {
  if (G.state !== 'play' || G.paintGauge < 100) return;
  G.paintGauge = 0; G.bursts++;
  const p = G.player.pos; const RR = 15; const dmg = 40 + G.level * 8;
  let hit = 0;
  enemies.query(p.x, p.z, RR, (i) => {
    if (side(enemies.x[i], enemies.z[i]) !== 1) return;
    const d = Math.hypot(enemies.x[i] - p.x, enemies.z[i] - p.z);
    setTimeoutGame(() => { if (enemies.alive[i]) hitEnemy(i, dmg * (enemies.boss[i] ? 2 : 1), enemies.x[i], enemies.z[i], { kb: 2, stun: 0.9, fx: 0xff9ac8, sound: false }); }, d * 0.03);
    hit++;
  });
  const pts = consume(p.x, p.z, RR, 0.22, 56);
  for (const [x, z] of pts) {
    const d = Math.hypot(x - p.x, z - p.z);
    setTimeoutGame(() => {
      const q = new THREE.Vector3(x, 0.15, z);
      fb('impact08', q.clone().setY(0.5), R(1.3, 2.0), { add: true, color: 0xff6fae, fps: 45, frames: 40 });
      for (let j = 0; j < 6; j++) glint('f_pearl', q, R(0.16, 0.3), 0xff7ab4, R(0.6, 0.9), { normal: true, vel: new THREE.Vector3(R(-1.8, 1.8), R(4.5, 7.5), R(-1.8, 1.8)), g: 14, grow: -0.3 });
      glint('f_sparkle', q.clone().setY(R(0.5, 1.6)), R(0.3, 0.5), 0xfff0f8, 0.4, { grow: 0.8 });
    }, d * 0.03);
  }
  paintUniforms.uPaintBurst.value = 1;
  decal(p, RR * 2, { ring: true, color: 0xff6fae, add: true, life: 0.7, alpha: 0.55 });
  flash(new THREE.Vector3(p.x, 2, p.z), 0xff9ccc, 12, 0.6, 16);
  juice.white = 0.08; shake(0.55); hitstop(0.1);
  G.player.attack('spell', 1.2); G.player.setFace('happy', 1, 1.2);
  sfx('boom', { vol: 0.55 }); sfx(['splash1', 'splash2', 'splash3'], { vol: 0.6 }); sfx('magic4', { vol: 0.45 });
  ui.banner('ぬりバースト！', hit ? `${hit}体まきこんだ！` : '', 'good');
}

// ---------------------------------------------------------------- per-frame
let aimTarget = -1;
/** Fully automatic aim: lock the nearest enemy (sticky, so it doesn't flicker between two), turn smoothly. */
export function updateAim(dt = 1 / 60) {
  const p = G.player.pos;
  let tgt = -1;
  const j = enemies.nearest(p.x, p.z, 13);
  if (aimTarget >= 0 && enemies.alive[aimTarget]) {
    const dc = Math.hypot(enemies.x[aimTarget] - p.x, enemies.z[aimTarget] - p.z);
    const dn = j >= 0 ? Math.hypot(enemies.x[j] - p.x, enemies.z[j] - p.z) : 1e9;
    tgt = dc < 13 && dc < dn * 1.35 + 0.6 ? aimTarget : j;
  } else tgt = j;
  aimTarget = tgt;
  let wx: number, wz: number;
  if (tgt >= 0) { wx = enemies.x[tgt] - p.x; wz = enemies.z[tgt] - p.z; }
  else if (G.player.vel.lengthSq() > 0.5) { wx = G.player.vel.x; wz = G.player.vel.z; }
  else { wx = G.aim.x; wz = G.aim.z; }
  const L = Math.hypot(wx, wz) || 1; wx /= L; wz /= L;
  const k = 1 - Math.exp(-dt * 16);
  G.aim.set(G.aim.x + (wx - G.aim.x) * k, 0, G.aim.z + (wz - G.aim.z) * k);
  if (G.aim.lengthSq() < 1e-4) G.aim.set(wx, 0, wz); G.aim.normalize();
  G.player.hasAim = true; G.player.aimPoint.position.set(p.x + G.aim.x * 4, 1.0, p.z + G.aim.z * 4);
}
let aimRing: THREE.Mesh | null = null;
function updateAimRing() {
  if (!aimRing) {
    const g = new THREE.RingGeometry(0.85, 1.0, 48, 1, -0.28, 0.56); g.rotateX(-Math.PI / 2);
    aimRing = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xff7fb0, transparent: true, opacity: 0.55, depthWrite: false, fog: false }));
    aimRing.renderOrder = 3; scene.add(aimRing);
  }
  aimRing.visible = G.state === 'play' || G.state === 'intro';
  aimRing.position.set(G.player.pos.x, 0.05, G.player.pos.z);
  aimRing.rotation.y = -Math.atan2(G.aim.z, G.aim.x);
}

export function updateRun(rawDt: number) {
  // hit-stop & slow-mo
  let dt = rawDt;
  if (juice.hitstop > 0) { juice.hitstop -= rawDt; dt *= 0.08; }
  if (juice.slowmo < 1) { dt *= juice.slowmo; juice.slowmo = Math.min(1, juice.slowmo + rawDt * 0.6); }
  G.real += rawDt;
  pollInput();
  const wish = new THREE.Vector3(input.move.x, 0, -input.move.y);
  if (G.state === 'intro') {
    introT -= rawDt; wish.set(0, 0, 0);
    if (introT <= 0) { G.state = 'play'; G.player.stopFull(); ui.banner('スタート！', '5分間 生きのびろ！', 'start'); }
  }
  if (G.state === 'dead') {
    deathT += rawDt; dt = rawDt * 0.35; wish.set(0, 0, 0);
    if (deathT > 2.6 && deathT - rawDt <= 2.6) finishRun(false);
  }
  if (winT > 0) {
    winT += rawDt; wish.set(0, 0, 0);
    if (winT > 0.6 && G.state === 'play') { G.state = 'win'; G.player.playFull('dance', 0.3); G.player.setFace('happy', 1, 99); music('bgm_title'); ui.banner('ステージクリア！', 'おめでとう！', 'good'); input.enabled = false; clearSticks(); }
    if (winT > 4.5 && winT - rawDt <= 4.5) finishRun(true);
  }
  const active = G.state === 'play';
  if (active) {
    G.t += dt;
    director(dt);
    // regen
    if (G.stats.regen > 0 && G.hp < G.stats.maxHp) { G.regenAcc += G.stats.regen * dt; if (G.regenAcc >= 1) { const v = Math.floor(G.regenAcc); G.regenAcc -= v; G.hp = Math.min(G.stats.maxHp, G.hp + v); } }
  }
  for (let i = gtimers.length - 1; i >= 0; i--) { gtimers[i].t -= dt; if (gtimers[i].t <= 0) { const f = gtimers[i].fn; gtimers.splice(i, 1); f(); } }
  updateTerritory(dt, active);
  G.player.update(dt, wish, G.paintMove ?? 1);
  const pp = { x: G.player.pos.x, z: G.player.pos.z }; collideObstacles(pp, 0.3); G.player.pos.x = pp.x; G.player.pos.z = pp.z;
  updateAim(dt); updateAimRing();
  if (active || G.state === 'intro') updateWeapons(dt);
  enemies.update(G.state === 'dead' || G.state === 'win' ? dt * 0.3 : dt, G.player.pos.x, G.player.pos.z, G.real);
  if (active) {
    // contact damage
    enemies.query(G.player.pos.x, G.player.pos.z, 0.3, (i) => { damagePlayer(enemies.dmg[i], enemies.x[i], enemies.z[i]); return true; });
    updatePickups(dt, G.player.pos.x, G.player.pos.z, G.stats.magnet, G.real);
  } else updatePickups(0, G.player.pos.x, G.player.pos.z, 0, G.real);
  updateBoss(dt);
  // open level-up after the hit-stop settles
  if (active && G.pendingLevels > 0 && juice.hitstop <= 0) {
    G.pendingLevels--; levelFx(); G.state = 'levelup'; musicDuck(0.35); ui.levelUp(genChoices());
  }
  updateCamera(rawDt);
  computeViewR();
  ui.hud();
}
function levelFx() {
  const p = G.player.pos;
  glint('f_divine', new THREE.Vector3(p.x, 1.2, p.z), 4.5, 0xfff0c0, 0.9, { grow: 0.3 });
  decal(p, 7, { ring: true, color: 0xffe0a0, add: true, life: 0.7, alpha: 1.3 });
  flat(new THREE.Vector3(p.x, 0.05, p.z), 'magic_05', 3.2, 0xfff0b0, 0.9, { grow: 0.4, spin: 2, alpha: 0.8 });
  for (let k = 0; k < 14; k++) { const a = (k / 14) * 6.283; glint(k % 2 ? 'f_star' : 'f_sparkle', new THREE.Vector3(p.x + Math.cos(a) * 0.6, 0.6, p.z + Math.sin(a) * 0.6), R(0.25, 0.45), 0xfff0a0, R(0.7, 1.1), { vel: new THREE.Vector3(Math.cos(a) * 2, R(2, 4), Math.sin(a) * 2), g: 3, drag: 1.5, grow: -0.4 }); }
  flash(new THREE.Vector3(p.x, 1.5, p.z), 0xfff0c0, 6, 0.5, 6);
  sfx('levelup', { vol: 0.55 }); ui.flashLevel();
}
export function resumeAfterChoice() {
  G.state = 'play'; musicDuck(1);
  G.player.full.yes.reset(); G.player.full.yes.setEffectiveWeight(0.8); G.player.full.yes.play(); G.player.setFace('happy', 1, 1.0);
  setTimeoutGame(() => G.player.full.yes.fadeOut(0.3), 1.0);
  G.player.inv = Math.max(G.player.inv, 0.6);
}
function finishRun(win: boolean) {
  (G as any).paintArea = paintStats.total;
  const earned = G.coins + G.kills / 10 | 0; meta.coins += earned; meta.runs++;
  meta.best.time = Math.max(meta.best.time, Math.min(G.t, RUN_TIME)); meta.best.kills = Math.max(meta.best.kills, G.kills); meta.best.level = Math.max(meta.best.level, G.level); if (win) meta.best.cleared++;
  save(); (G as any).earned = earned; (G as any).startCoins = startCoins; ui.results(win);
}

function updateCamera(dt: number) {
  const p = G.player.pos; const asp = camera.aspect;
  const dist = asp < 0.8 ? 1.06 : asp < 1.2 ? 1.04 : 1; // portrait: pull back
  const boss = G.bossAlive > 0 ? 1.12 : 1;
  const off = _v.set(0, 3.9, 6.6).multiplyScalar(dist * boss); // lower, closer: ~30° pitch so she reads big
  let fx = p.x, fz = p.z;
  if (camFocus) { camFocus.t -= dt; const k = Math.min(1, camFocus.t / 0.4, (1.4 - camFocus.t) / 0.3); fx += (camFocus.x - p.x) * 0.55 * Math.max(0, k); fz += (camFocus.z - p.z) * 0.55 * Math.max(0, k); if (camFocus.t <= 0) camFocus = null; }
  if (G.state === 'intro') { const k = Math.max(0, introT / 1.6); off.multiplyScalar(1 - k * 0.5); off.y -= k * 0.9; }
  if (G.state === 'dead' || G.state === 'win') { off.multiplyScalar(0.78); off.y += 0.5; }
  // lead the camera a little toward the aim
  fx += G.aim.x * 0.5; fz += G.aim.z * 0.3;
  const want = new THREE.Vector3(fx, 0, fz).add(off);
  camPos.lerp(want, 1 - Math.exp(-dt * 4.5)); camLook.lerp(new THREE.Vector3(fx, 0.75, fz), 1 - Math.exp(-dt * 6));
  camera.position.copy(camPos);
  juice.shake = Math.max(0, juice.shake - dt * 1.4);
  if (juice.shake > 0) { const s = juice.shake * juice.shake * 1.2; camera.position.x += (Math.random() - 0.5) * s; camera.position.y += (Math.random() - 0.5) * s; camera.position.z += (Math.random() - 0.5) * s * 0.5; }
  camera.lookAt(camLook); setFadeFocus(camLook);
  const dbg = (window as any).CAMDBG; // test hook: [dx, dy, dz, lookY] relative to the player
  if (dbg) { camera.position.set(G.player.pos.x + dbg[0], dbg[1], G.player.pos.z + dbg[2]); camera.lookAt(G.player.pos.x, dbg[3], G.player.pos.z); }
}
export function setCameraTitle(t: number) {
  const p = G.player.pos; const a = Math.sin(t * 0.15) * 0.35;
  if (camera.aspect < 1) { camera.position.set(p.x + Math.sin(a) * 5, 1.25, p.z + Math.cos(a) * 5); camera.lookAt(p.x, 0.38, p.z); }
  else { camera.position.set(p.x + Math.sin(a) * 4.6 + 1.0, 1.45, p.z + Math.cos(a) * 4.6); camera.lookAt(p.x + 1.0, 1.0, p.z); }
  setFadeFocus(null);
}
export { renderer };
export const ENEMY_DEFS = ENEMIES;
