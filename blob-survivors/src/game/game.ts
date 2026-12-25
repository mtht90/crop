import * as THREE from 'three';
import { camera, renderer, scene } from '../core/render';
import { input, pollInput, clearSticks } from '../core/input';
import { settings, meta, save } from '../core/save';
import { num } from '../core/fmt';
import { sfx, music, musicDuck } from '../core/audio';
import { sigPic } from './sigpic';
import { loadChar, loadArm, clipsFor, fxFor, loadNature, keepChars, dropToons, needFx } from '../core/assets';
import { armOf, styleOf, dropArm, type GotArm } from './arms';
import { Player } from './player';
import { enemies } from './enemies';
import { G, noBuf, refreshStats, thorns, type WeaponSlot } from './state';
import { BOSS_JP, BOSS_KIT, type WeaponId } from './data';
import { SIG } from './sigdata';
import { doSig, makeSig, onlySig, resetSigs, sigNeeds, tickBuf } from './sigs';
import { CH, STYLES, SK, skillLv, skillMul, goldScale, stage, stageCast, stageLabel, MAX_STAGE, type StageDef, treasure } from './meta';
import { rollItem, type Drop } from './items';
import { makeWeapon, updateWeapons, resetWeapons } from './weapons';
import { initBoss, addBoss, bossList, updateBoss, resetBoss, threat, pools as puddles } from './boss';
import { initMobs, setMobs, updateMobs } from './mobs';
import { CAST } from './moves';
import { basicAttack, updateBasic, resetBasic, setBasic } from './basic';
import { fb, glint, flat, decal, flash, juice, shake, hitstop, clearFx, R, dmgNum } from '../fx/fx';
import { collideObstacles, resetWorld, setFadeFocus, setField } from '../world/world';
import { sceneryNeeds } from '../world/scenery';
import { splat, updatePaint, resetPaint } from './paint';
import { advance, areaCast, floorDef, reach, settle, tripHp, type FloorDef, type Haul } from './expedition';
import { loadDungeon } from '../world/dungeon';

/** Sheets the enemies' attacks are drawn with. */
const FOE_FX = ['impact07', 'v_ring', 'v_magic', 'v_arc', 'v_energy', 'Explosion02HD'];
/**
 * Semi-auto battle. The hero walks to the nearest enemy and attacks on her own; the player picks
 * when to fire the three skills (or turns AUTO on). Each stage is a closed field: defeat the quota
 * of monsters, the boss appears in the middle, beat it to clear.
 */
export const ui = {
  results: (_win: boolean, _r: Rewards) => {}, banner: (_t: string, _s?: string, _cls?: string) => {},
  bossBar: (_name: string | null) => {}, expResult: (_r: Haul, _dead: boolean) => {}, hud: () => {}, skillCast: (_k: number) => {}, stageStart: () => {},
};
export interface Rewards { gold: number; stones: number; first: boolean; item: Drop | null; arm: GotArm | null; stage: number }

const _v = new THREE.Vector3();
let S: StageDef = stage(1);
let waveT = 4, spawnAcc = 0, deathT = 0, winT = 0, introT = 0, atkT = 0, autoGap = 0, target = -1;
const camPos = new THREE.Vector3(0, 9, 9), camLook = new THREE.Vector3();
let camFocus: { x: number; z: number; t: number } | null = null;

// ---------------------------------------------------------------- characters
const players = new Map<string, Player>();
/** Load (once) and show the given character; the previous one leaves the scene. */
let turn = 0;
export async function useChar(id: string) {
  const me = ++turn;
  const [{ vrm, scale }] = await Promise.all([loadChar(id), loadArm(armOf(meta)).catch(() => null), needFx(fxFor(styleOf(meta), [])).catch(() => {})]);
  const arm = armOf(meta), style = styleOf(meta), model = await loadArm(arm).catch(() => null); // asked again: another weapon may have been taken meanwhile
  if (me !== turn) return G.player; // someone else was picked while this one was loading
  let p = players.get(id);
  if (!p) { p = new Player(vrm, clipsFor(vrm), style, scale, CH[id].color); players.set(id, p); }
  if (model) p.wield(arm, model); else p.setStyle(style);
  if (G.player && G.player !== p) { scene.remove(G.player.root); scene.remove(G.player.aimPoint); }
  scene.add(p.root); scene.add(p.aimPoint);
  if (G.player && G.player !== p) { // steps in where the other one stood, free of any pose left from last time
    const o = G.player; p.reset(); p.pos.copy(o.pos); p.yaw = p.root.rotation.y = o.yaw;
  }
  const share = G.stats ? G.hp / G.stats.maxHp : 1; G.player = p; G.char = id; refreshStats(); if (G.stats) G.hp = share * G.stats.maxHp;
  setBasic(p.style);
  // the one before stays at hand, all others leave the memory (a phone holds only a few)
  recent = [id, ...recent.filter((x) => x !== id)]; for (const old of recent.splice(2)) { players.get(old)?.dispose(); players.delete(old); } keepChars(recent);
  dropToons('arms/', [arm]); onlySig(id);
  return p;
}
let recent: string[] = [];

/** Put the chosen weapon in her hands; the old one stays until the new one is here. */
export function takeArm() {
  sigPic(meta.party, armOf(meta)); const p = G.player, id = p && armOf(meta); if (!p || p.arm === id) return;
  Promise.all([loadArm(id), needFx(fxFor(styleOf(meta), [])).catch(() => {})]).then(() => loadArm(id)).then((m) => { if (armOf(meta) !== id || G.player !== p) return; p.wield(id, m); setBasic(p.style); dropToons('arms/', [id]); }).catch((e) => console.warn('weapon', e));
}

export function initGame() {
  enemies.onDeath = onDeath;
  // small enemies hurt with their swing, not by touch: red mark while it winds up, red slash when it lands
  enemies.onWind = (i, t) => { const r = enemies.rad[i] + 1.05; flat(_v.set(enemies.x[i], 0.07, enemies.z[i]), 'circle_05', r * 2.3, 0xff1f3d, t + 0.1, { normal: true, grow: 0, curve: 0, fadeIn: 0.15, fade: 0.15, opacity: 0.8 }); };
  enemies.onSwing = (i) => {
    const p = G.player.pos, dx = p.x - enemies.x[i], dz = p.z - enemies.z[i], d = Math.hypot(dx, dz) || 1, r = enemies.rad[i], y = Math.min(1.3, enemies.scale[i] * 0.6);
    glint('slash_03', _v.set(enemies.x[i] + dx / d * (r + 0.45), y, enemies.z[i] + dz / d * (r + 0.45)), 1.7, 0xff1030, 0.28, { normal: true, grow: 0.5, fadeIn: 0.05 });
    if (d < r + 1.2) damagePlayer(enemies.dmg[i] * 1.8, enemies.x[i], enemies.z[i]);
  };
  initMobs(damagePlayer);
  initBoss(damagePlayer, (k, x, z) => { const call = BOSS_KIT[S.boss]?.call ?? S.types; const i = enemies.spawn(call[k % call.length], x, z, S.mobHp); if (i >= 0) { toughen(i); enemies.agg[i] = 1; } }, () => ui.banner('ボスが怒りだした！', 'はやく たおそう', 'boss'));
}

/** Build the skill row from the chosen skills. Mid-fight, skills that stay keep their state and new ones start on cooldown. */
function equipSkills(cd: number) {
  const was = G.skills, ids = meta.loadout.slice(0, meta.slots).filter((id) => SK[id as WeaponId]) as WeaponId[];
  for (const s of was) if (!ids.includes(s.id)) s.slot.inst.dispose();
  G.skills = ids.map((id) => {
    const d = SK[id], plus = meta.skills[id]?.star ?? 0, lv = skillLv(plus), mul = skillMul(plus), old = was.find((s) => s.id === id); if (old) { old.slot.lv = lv; old.slot.mul = mul; return old; }
    const slot: WeaponSlot = { id, lv, evo: false, inst: null, dmgDone: 0, active: 0, burst: d.burst, mul }; slot.inst = makeWeapon(slot);
    return { id, slot, cd: cd < 0 ? d.cd * G.stats.cd : cd, cdMax: d.cd, dur: d.dur, casts: 0 };
  });
  G.sig = makeSig(meta.party, meta.chars[meta.party]?.star ?? 0, G.sig, cd); sigNeeds(meta.party).catch((e) => console.warn('sig', e)); sigPic(meta.party, armOf(meta)); new Image().src = `assets/chars/${meta.party}_c.webp`;
  G.weapons = G.skills.map((s) => s.slot); needFx(fxFor('', ids)).catch((e) => console.warn('fx', e)); needFx(FOE_FX, 1).catch((e) => console.warn('fx', e));
}
/** Just the numbers: attack, HP and so on. */
export function applyStats() { const share = G.stats ? G.hp / G.stats.maxHp : 1; refreshStats(); G.hp = share * G.stats.maxHp; }
/** Changes made in the menus (levels, skills, equipment) take effect in the running fight; the stage is never restarted for them. */
export function applyMeta() {
  applyStats(); equipSkills(-1); takeArm();
  if (!G.mods.barrier) G.barrier = 0;
}
let barrierT = 0, regenT = 0, revived = false;
/** Start stage n, or an expedition area (`fd`); `on` = she is already under way, so HP and used-up revival carry over. */
export function startRun(n: number, fd?: FloorDef, on = false) {
  n = Math.min(n, MAX_STAGE);
  const share = on ? G.hp / G.stats.maxHp : 1, used = on && revived;
  nextRun = 0; if (!fd) G.exp = null;
  S = fd ?? stage(n);
  resetWeapons(); resetSigs(); enemies.reset(); resetPaint(); resetBoss(); setMobs(S.n); clearFx(); resetBasic();
  setField(S.theme, S.field, fd ? 5000 + fd.floor : n, fd ? fd.hall : -1); resetWorld(); enemies.aggroR = 9.5;
  Object.assign(G, { t: 0, kills: 0, gold: 0, stage: n, quota: S.quota, bossOut: false, bossDown: false, weapons: [], skills: [], sig: null, buf: noBuf(), basicDmg: 0, bossAlive: 0, finalBoss: -1, dmgTaken: 0, timeScale: 1, aimTarget: -1, drops: [] });
  refreshStats(); G.hp = G.stats.maxHp * share; takeArm();
  equipSkills(G.mods.ready ? 0 : 2.5); G.barrier = G.mods.barrier ? 1 : 0; barrierT = 0; revived = used; regenT = 0;
  G.player.reset(); G.player.pos.set(0, 0, S.field * 0.55); G.player.yaw = Math.PI; G.player.root.rotation.y = Math.PI;
  _wish.set(0, 0, 0); chasing = true; spawnAcc = 0; G.dodgeT = 0; waveT = 4; deathT = 0; winT = 0; introT = 1.6; atkT = 0.3; autoGap = 0; target = -1; camFocus = null;
  // the field starts populated: monsters mill about until she comes near
  for (let k = 0; k < Math.round(S.cap * 0.7); k++) spawnOne(true);
  if (!fd && n >= 2 && Math.random() < (G.mods.mimic ? 0.8 : 0.4)) { const a = R(0, 6.283), i = enemies.spawn(treasure(n), Math.cos(a) * S.field * 0.7, Math.sin(a) * S.field * 0.7, S.mobHp); if (i >= 0) toughen(i); }
  // models come in on demand: finish this stage's set first, then get the next one ready
  const cur = S, fill = () => { if (S === cur && !G.bossOut && G.kills === 0) while (enemies.count < Math.round(S.cap * 0.7) && spawnOne(true) >= 0); };
  const now = fd ? areaCast(fd.floor) : stageCast(S), next = fd ? areaCast(fd.floor + 10) : stageCast(stage(Math.min(MAX_STAGE, n + 1))); enemies.rest([...now, ...next]);
  enemies.ensure(now, 1, fill).then(() => enemies.ensure(next, 6)).catch((e) => console.warn('monster', e));
  if (!fd && n < MAX_STAGE) { const N = stage(n + 1); sceneryNeeds(N.theme.look, N.field, n + 1, 6).catch(() => {}); loadNature(N.theme.set, 6).catch(() => {}); }
  camPos.set(0, 4, S.field * 0.55 + 5); camLook.set(0, 0.8, S.field * 0.55);
  G.state = 'intro'; input.enabled = true; clearSticks();
  G.player.playFull('cast', 0.1); G.player.setFace('happy', 1, 1.6);
  const p = G.player.pos;
  glint('f_divine', new THREE.Vector3(p.x, 1.2, p.z), 5, 0xffd0f0, 1.4, { grow: 0.4 });
  decal(p, 6, { ring: true, color: 0xffb0d8, add: true, life: 1.2, alpha: 1.2 });
  music('bgm_game2'); sfx('magic1', { vol: 0.5 }); 
  ui.bossBar(null); ui.hud();
}

// ---------------------------------------------------------------- spawning
/** Bosses hit 25% harder than the plain curve: most of their attacks are meant to land between two dodge rolls. */
const BOSS_HIT = 1.25;
/** Stage scaling of one monster: damage and walking speed (HP is set at spawn). */
const toughen = (i: number, k = 1) => { enemies.dmg[i] *= (enemies.boss[i] ? S.dmgMul * BOSS_HIT : S.mobDmg) * k; enemies.spd[i] *= S.spd; };
function spawnOne(initial = false) {
  const p = G.player.pos; const F = S.field - 1.5;
  for (let tries = 0; tries < 12; tries++) {
    const a = R(0, 6.283), r = Math.sqrt(Math.random()) * F; const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.hypot(x - p.x, z - p.z) < (initial ? 11 : 13)) continue;
    const ok = S.types.filter((t) => enemies.byName[t]); if (!ok.length) return -1; // still loading
    const i = enemies.spawn(ok[(Math.random() * ok.length) | 0], x, z, S.mobHp, { elite: S.n >= 2 && Math.random() < S.elite });
    if (i >= 0) toughen(i);
    return i;
  }
  return -1;
}
function spawnBoss() {
  G.bossOut = true;
  const i = enemies.spawn(S.boss, 0, 0, S.bossHp, { boss: true, scale: S.bossScale, tier: S.tier }); if (i < 0) return;
  toughen(i, 1.35); enemies.agg[i] = 1;
  addBoss(i, S.boss, S.chapterBoss, S.haste, S.tier + (S.chapterBoss ? 1 : 0)); G.bossAlive++;
  ui.banner(G.exp ? `第${G.exp.floor}層のボス！` : S.chapterBoss ? 'チャプターボス出現！' : S.midBoss ? '中ボス出現！' : 'ボス出現！', BOSS_JP[S.boss], 'boss'); ui.bossBar(S.boss);
  sfx('gong', { vol: 0.6 }); setTimeoutGame(() => sfx(['roar1', 'roar3'], { vol: 0.7, rate: 0.9 }), 0.5);
  music('bgm_boss');
  camFocus = { x: 0, z: 0, t: 1.6 }; juice.slowmo = 0.35;
  glint('f_divine', new THREE.Vector3(0, 2, 0), 8, 0xd080ff, 1.4, { grow: 0.3 });
  decal(new THREE.Vector3(), 12, { ring: true, color: 0xd080ff, add: true, life: 1.0, alpha: 1.4 });
}
function director(dt: number) {
  if (!G.bossOut && G.kills >= G.quota) { if (G.exp && !(S as FloorDef).bossFloor) nextFloor(); else if (enemies.byName[S.boss]) spawnBoss(); }
  const cap = G.bossOut ? Math.round(S.cap * 0.4) : S.cap;
  // steady trickle, faster when the field thins out, so there is always a crowd to mow down
  const thin = enemies.count < cap * 0.5 ? 2 : 1;
  spawnAcc += dt * (G.bossOut ? S.rate * 0.25 : S.rate * thin);
  while (spawnAcc >= 1) { spawnAcc -= 1; if (enemies.count < cap) spawnOne(); }
  // waves: a pack charges in from one side, so there is always an open way out
  waveT -= dt;
  if (waveT <= 0 && !G.bossOut) {
    waveT = 8;
    const p = G.player.pos, n = S.wave, F = S.field - 1.2, name = S.types[(Math.random() * S.types.length) | 0]; const a0 = R(0, 6.283);
    for (let w = 0; w < n && enemies.count < cap + 8; w++) {
      const a = a0 + ((w + 0.5) / n - 0.5) * 1.6 + R(-0.1, 0.1), r = R(10, 13); let x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
      const d = Math.hypot(x, z); if (d > F) { x *= F / d; z *= F / d; }
      if (Math.hypot(x - p.x, z - p.z) < 6) continue;
      const i = enemies.spawn(Math.random() < 0.7 ? name : S.types[(Math.random() * S.types.length) | 0], x, z, S.mobHp);
      if (i >= 0) { toughen(i); enemies.agg[i] = 1; }
    }
  }
  // keep everything inside the field
  const F = S.field;
  for (let i = 0; i < enemies.n; i++) {
    if (!enemies.alive[i]) continue; const d = Math.hypot(enemies.x[i], enemies.z[i]);
    if (d > F) { enemies.x[i] *= F / d; enemies.z[i] *= F / d; }
  }
}

// ---------------------------------------------------------------- events
function onDeath(i: number) {
  const x = enemies.x[i], z = enemies.z[i]; const s = enemies.scale[i];
  splat(x, z, (enemies.elite[i] ? 2.3 : 0.55 + s * 0.42) * R(0.85, 1.15));
  fb('impact04', new THREE.Vector3(x, s * 0.45, z), 1.0 + s * 0.7, { add: true, color: enemies.elite[i] ? 0xffb050 : 0xff9ac0, opacity: 0.5, fps: 60, frames: 40 });
  if (enemies.boss[i]) { bossDeath(i); return; }
  if (/Mimic$/.test(enemies.def(i).name)) { // treasure: a tenth of the stage's gold in one go
    const g = 24 * goldScale(S.n - 1) * (1 + G.mods.gold) * (1 + G.mods.mimic); G.gold += g; ui.banner('ミミックをたおした！', `ゴールド +${num(g)}`, 'good'); sfx('gong', { vol: 0.3, rate: 1.6 });
    for (let k = 0; k < 14; k++) glint('f_sparkle', new THREE.Vector3(x, 0.8, z), 0.7, 0xffd257, 0.8, { vel: new THREE.Vector3(R(-3, 3), R(3, 6), R(-3, 3)), g: 9, grow: -0.3 });
  }
  G.kills++; meta.kills++; if (G.state === 'play') G.hp = Math.min(G.stats.maxHp, G.hp + G.stats.maxHp * (0.008 + G.mods.drain)); G.gold += (enemies.elite[i] ? 6 : 1) * 216 * goldScale(S.n - 1) * (1 + G.mods.gold) * (1 + G.buf.gold) / S.quota;
  if (G.kills % 3 === 0) sfx(['pop1', 'pop2', 'bubble3'], { vol: 0.28, gap: 0.04, max: 3, jitter: 0.2 });
  if (G.kills % 4 === 0) glint('f_sparkle', new THREE.Vector3(x, 0.8, z), 0.5, 0xffd257, 0.4, { vel: new THREE.Vector3(0, 1.5, 0), grow: -0.3 });
  if (Math.random() < 0.06) G.player.setFace('happy', 0.8, 0.6);
}
function bossDeath(i: number) {
  const x = enemies.x[i], z = enemies.z[i]; const p = new THREE.Vector3(x, 0, z);
  G.bossAlive = Math.max(0, G.bossAlive - 1); G.bossDown = true;
  hitstop(0.25); shake(0.8); juice.white = 0.6;
  for (let k = 0; k < 5; k++) setTimeoutGame(() => {
    const q = p.clone().add(new THREE.Vector3(R(-1.5, 1.5), 0, R(-1.5, 1.5)));
    fb('Explosion02HD', q.clone().setY(1.5), 4.5, { bright: 1.4, fps: 30, color: 0xfff0f8 });
    decal(q, 8, { ring: true, color: 0xffc0e0, add: true, life: 0.6, alpha: 1.4 });
    flash(q.clone().setY(2), 0xffb0e0, 14, 0.5, 12); sfx('boom', { vol: 0.6 });
  }, k * 0.18);
  sfx('bossdie', { vol: 0.8 });
  for (let k = 0; k < 7; k++) splat(x + R(-3, 3), z + R(-3, 3), R(2.2, 3.6));
  ui.bossBar(null); winT = 0.0001;
  // the rest of the field scatters
  for (let j = 0; j < enemies.n; j++) if (enemies.alive[j] && !enemies.boss[j] && enemies.dying[j] === 0) setTimeoutGame(() => { if (enemies.alive[j] && enemies.dying[j] === 0) enemies.damage(j, 1e9, 0, 0, 0); }, 0.4 + Math.random() * 0.8);
}
let lastHurt = 0;
export function damagePlayer(d: number, fx: number, fz: number) {
  if (G.state !== 'play' || G.player.inv > 0 || G.player.ghost > 0 || G.hp <= 0) return;
  if (G.buf.guardT > 0) { const q = G.player.pos; if (G.real - lastHurt > 0.2) { lastHurt = G.real; glint('f_ring', new THREE.Vector3(q.x, 1, q.z), 3, 0xffffff, 0.25, { grow: 0.3 }); sfx('tink1', { vol: 0.35, gap: 0.1 }); } return; }
  if (G.barrier) { // guardian helmet: this hit does nothing
    G.barrier = 0; barrierT = 0; G.player.inv = 0.6; const q = G.player.pos; glint('f_ring', new THREE.Vector3(q.x, 1, q.z), 2.4, 0x9fe8ff, 0.4, { grow: 1 }); sfx('glass1', { vol: 0.4 }); return;
  }
  const dmg = Math.max(1, Math.round(d * (1 - Math.min(0.5, G.mods.guard)) * STYLES[G.player.style].guard * 100 / (100 + G.stats.def * 4))); G.hp -= dmg; G.dmgTaken += dmg;
  G.player.inv = 0.5; G.player.hurt(); juice.hurt = Math.min(1, 0.4 + dmg / G.stats.maxHp * 6); shake(0.18); hitstop(0.04);
  const p = G.player.pos; dmgNum(new THREE.Vector3(p.x, 1.8, p.z), dmg, false, 0xff5a7a);
  fb('impact08', new THREE.Vector3(p.x, 1, p.z), 1.4, { add: true, color: 0xff8fb8, fps: 60, frames: 40, opacity: 0.6 });
  const kx = p.x - fx, kz = p.z - fz, L = Math.hypot(kx, kz) || 1; G.player.vel.x += kx / L * 4; G.player.vel.z += kz / L * 4;
  if (G.real - lastHurt > 0.15) { sfx('hurt', { vol: 0.5 }); lastHurt = G.real; }
  if (G.mods.thorn) thorns(p.x, p.z);
  if (G.hp <= 0 && G.mods.revive && !revived) { // phoenix armour
    revived = true; G.hp = Math.round(G.stats.maxHp * G.mods.revive); G.player.inv = 2; ui.banner('不死鳥のよろい！', 'もういちど立ち上がった', 'good'); sfx('evolve', { vol: 0.6 }); juice.slowmo = 0.4;
    glint('f_nova', new THREE.Vector3(p.x, 1.2, p.z), 6, 0xffa040, 0.6, { grow: 0.8 }); decal(p, 9, { ring: true, color: 0xffb050, add: true, life: 0.8, alpha: 1.5 }); return;
  }
  if (G.hp <= 0) {
    G.hp = 0; G.state = 'dead'; deathT = 0; G.player.playFull('death', 0.15); G.player.setFace('sad', 1, 9); musicDuck(0.25); sfx('gameover', { vol: 0.7 }); clearSticks(); input.enabled = false;
  }
}
export function giveUp() { if (G.exp) { endExpedition(); return; } revived = true; G.barrier = 0; G.state = 'play'; G.player.inv = G.player.ghost = 0; G.hp = 1; damagePlayer(1e6, G.player.pos.x, G.player.pos.z); }

// tiny game-time scheduler (pauses with the game)
const gtimers: { fn: () => void; t: number }[] = [];
export function setTimeoutGame(fn: () => void, t: number) { gtimers.push({ fn, t }); }

// ---------------------------------------------------------------- skills
/** Fire skill k now if it is charged. Returns whether it went off. */
export function castSkill(k: number) {
  const s = G.skills[k]; if (!s || s.cd > 0 || G.state !== 'play') return false;
  s.slot.active = s.dur * (1 + G.mods.dur); s.cd = s.cdMax * G.stats.cd; s.casts++; s.slot.inst.t = 0;
  const p = G.player.pos; const col = 0xffd0f0;
  flat(new THREE.Vector3(p.x, 0.06, p.z), 'magic_04', 3.6, col, 0.7, { spin: 3, alpha: 0.75, grow: 0.3, follow: G.player.root });
  decal(p, 5, { ring: true, color: col, add: true, life: 0.5, alpha: 1.3, follow: G.player.root });
  glint('f_sparkle', new THREE.Vector3(p.x, 1.3, p.z), 1.6, 0xfff0ff, 0.35, { grow: 0.6 });
  flash(new THREE.Vector3(p.x, 1.5, p.z), 0xffc0f0, 5, 0.35, 7);
  const mv = CAST[s.id]; G.player.play(mv.clip, mv.sp, 0.55, true); atkT = Math.max(atkT, 0.6);
  G.player.setFace('happy', 1, 0.8); sfx('magic3', { vol: 0.45, rate: 1.1 });
  ui.skillCast(k);
  return true;
}
/** The hero's own skill. */
export function castSig() {
  const s = G.sig; if (!s || s.cd > 0 || G.state !== 'play') return false; const d = SIG[s.id];
  s.slot.active = s.dur; s.cd = s.cdMax * G.stats.cd; s.casts++; const p = G.player.pos;
  flat(new THREE.Vector3(p.x, 0.06, p.z), 'magic_04', 5, d.color, 0.8, { spin: 3, normal: true, grow: 0.3, follow: G.player.root }); decal(p, 7, { ring: true, color: d.color, life: 0.6, alpha: 0.9, follow: G.player.root });
  glint('f_nova', new THREE.Vector3(p.x, 1.2, p.z), 2.4, d.color, 0.4, { grow: 0.8 }); flash(new THREE.Vector3(p.x, 1.5, p.z), d.color, 8, 0.4, 8);
  G.player.play(d.clip, d.sp, 0.55, true); atkT = Math.max(atkT, 0.7); G.player.setFace('happy', 1, 1); sfx('magic1', { vol: 0.5, rate: 1.1 }); doSig(s); ui.skillCast(-1); return true;
}
function autoCast(dt: number) {
  autoGap -= dt; if (autoGap > 0) return;
  const p = G.player.pos; let near = 0; enemies.query(p.x, p.z, 6.5, () => { near++; });
  const bossNear = G.bossAlive > 0 && Math.hypot(p.x, p.z) < 9;
  if (near < 2 && !bossNear) return;
  if (G.sig && G.sig.cd <= 0 && (near > 3 || bossNear) && castSig()) { autoGap = 0.9; return; }
  for (let k = 0; k < G.skills.length; k++) if (G.skills[k].cd <= 0 && G.skills[k].slot.active <= 0) { if (castSkill(k)) { autoGap = 0.7; return; } }
}

// ---------------------------------------------------------------- hero AI
const _wish = new THREE.Vector3();
function chooseTarget() {
  const p = G.player.pos; const near = enemies.nearest(p.x, p.z, 60);
  if (G.bossAlive > 0) {
    // the boss is the objective, unless something is right in her face
    let boss = -1; for (let i = 0; i < enemies.n; i++) if (enemies.alive[i] && enemies.boss[i] && enemies.dying[i] === 0) { boss = i; break; }
    if (near >= 0 && Math.hypot(enemies.x[near] - p.x, enemies.z[near] - p.z) < 2.2) return near;
    if (boss >= 0) return boss;
  }
  // sticky: keep the current target unless something much closer appears
  if (target >= 0 && enemies.alive[target] && enemies.dying[target] === 0 && near >= 0) {
    const dc = Math.hypot(enemies.x[target] - p.x, enemies.z[target] - p.z), dn = Math.hypot(enemies.x[near] - p.x, enemies.z[near] - p.z);
    if (dc < dn * 1.4 + 0.8) return target;
  }
  return near;
}
const _raw = new THREE.Vector3(); let chasing = true;
/** Seconds between two dodge rolls; shown as the thin bar under her HP. */
const DODGE_CD = 6;
/** Dodge roll: along `way` if given, else toward the least crowded direction. */
function dodge(p: THREE.Vector3, way?: { x: number; z: number }) {
  let best = 0, bs = 1e9;
  for (let k = 0; k < 16; k++) {
    const a = k / 16 * 6.283, dx = Math.cos(a), dz = Math.sin(a); let s = 0;
    for (const r of [1.5, 3, 4.5]) enemies.query(p.x + dx * r, p.z + dz * r, 0.7, () => { s++; });
    const e = Math.hypot(p.x + dx * 4, p.z + dz * 4); if (e > S.field - 3) s += (e - S.field + 3) * 4;
    if (s < bs) { bs = s; best = a; }
  }
  if (way && Math.hypot(p.x + way.x * 3.8, p.z + way.z * 3.8) < S.field) best = Math.atan2(way.z, way.x);
  const dx = Math.cos(best), dz = Math.sin(best);
  G.player.play('Roll:all', 1.7, 0, true); G.player.dash(dx, dz, 3.8, 0.42); atkT = Math.max(atkT, 0.5); chasing = false;
  sfx(['whoosh1', 'whoosh2'], { vol: 0.4, rate: 1.1 }); flat(new THREE.Vector3(p.x, 0.06, p.z), 'circle_02', 0.8, 0xffffff, 0.3, { grow: 2, alpha: 0.6 });
}
/**
 * Movement intent, kept smooth: approach with hysteresis (start chasing past 95% of reach, settle inside
 * 70%) and ease off on arrival; crowd pressure is a continuous push.
 * The raw intent is then low-passed so target switches and crowd shifts never snap her heading.
 */
function heroAI(dt: number) {
  const p = G.player.pos; const st = STYLES[G.player.style];
  target = chooseTarget(); G.aimTarget = target; if (target < 0) chasing = true; _raw.set(0, 0, 0);
  if (target >= 0) {
    const dx = enemies.x[target] - p.x, dz = enemies.z[target] - p.z; const d = Math.hypot(dx, dz) || 1;
    const reach = st.range + enemies.rad[target] * 0.8;
    if (chasing ? d < reach * 0.7 : d > reach * 0.95) chasing = !chasing;
    if (chasing) { const m = THREE.MathUtils.clamp((d - reach * 0.6) / 1.6, 0.3, 1); _raw.set(dx / d * m, 0, dz / d * m); }
    atkT -= dt;
    if (d <= reach && atkT <= 0 && G.player.fullAct == null && G.player.dashT <= 0) atkT = basicAttack(target);
  } else {
    // nothing left in sight: drift back toward the middle of the field
    const d = Math.hypot(p.x, p.z); if (d > 3) _raw.set(-p.x / d * 0.5, 0, -p.z / d * 0.5);
  }
  // crowd pressure: lean away from the densest side (grows with the crowd)
  let cx = 0, cz = 0, cn = 0; enemies.query(p.x, p.z, 1.4, (j) => { if (!enemies.agg[j]) return; cx += enemies.x[j] - p.x; cz += enemies.z[j] - p.z; cn++; });
  if (cn >= 2) { const L = Math.hypot(cx, cz) || 1, w = Math.min(0.8, (cn - 1) * 0.12); _raw.x -= cx / L * w; _raw.z -= cz / L * w; }
  // hemmed in: roll out through the widest gap, untouchable while rolling, then turn and fight again
  G.dodgeT = Math.max(0, G.dodgeT - dt); G.dodgeCd = DODGE_CD * (1 - Math.min(0.6, G.mods.dodge)); const roll = (way?: { x: number; z: number }) => { dodge(p, way); G.dodgeT = G.dodgeCd; };
  // puddles on the ground: she walks out of them
  puddles(p.x, p.z, (x, z) => { _raw.x += x * 1.6; _raw.z += z * 1.6; });
  if (G.player.dashT <= 0) {
    // about to be hit: roll at the last moment if it is ready; while it recharges she stands her ground and takes the hit
    const w = G.dodgeT <= 0 ? threat(p.x, p.z, 0.34) : null; if (w) roll(w);
  }
  if (G.dodgeT <= 0 && !(G.bossOut && cn < 7) && cn >= 5 && G.player.plant <= 0.12 && G.player.dashT <= 0 && !G.skills.some((s) => s.slot.active > 0 && (s.id === 'laser' || s.id === 'quake' || s.id === 'dash'))) roll();
  if (_raw.lengthSq() > 1) _raw.normalize();
  _wish.lerp(_raw, 1 - Math.exp(-dt * 7));
  return _wish;
}
export function updateAim(dt = 1 / 60) {
  const p = G.player.pos; let wx: number, wz: number;
  if (target >= 0 && enemies.alive[target]) { wx = enemies.x[target] - p.x; wz = enemies.z[target] - p.z; }
  else if (G.player.vel.lengthSq() > 0.5) { wx = G.player.vel.x; wz = G.player.vel.z; }
  else { wx = G.aim.x; wz = G.aim.z; }
  const L = Math.hypot(wx, wz) || 1; wx /= L; wz /= L;
  const k = 1 - Math.exp(-dt * 16);
  G.aim.set(G.aim.x + (wx - G.aim.x) * k, 0, G.aim.z + (wz - G.aim.z) * k);
  if (G.aim.lengthSq() < 1e-4) G.aim.set(wx, 0, wz); G.aim.normalize();
  G.player.hasAim = true; G.player.aimPoint.position.set(p.x + G.aim.x * 4, 1.0, p.z + G.aim.z * 4);
  // standing still while attacking: turn to face the target
  G.player.faceYaw = target >= 0 ? Math.atan2(G.aim.x, G.aim.z) : null;
}

// ---------------------------------------------------------------- per-frame
let nextRun = 0, nextStage = 0;
/** Restart the current stage (after a party/skill change) or move on; the field never leaves the screen. */
export function goStage(n: number) { nextRun = 0; startRun(n); ui.stageStart(); }
/** The defeat card is up and the same stage is about to start again. */
export const retryPending = () => nextRun > 0;
/** How fast the fight runs; ×5 is for expeditions only, and her fall is never rushed. */
export const runSpeed = () => G.exp ? (G.state === 'dead' ? Math.min(2, settings.expSpeed || settings.speed) : settings.expSpeed || settings.speed) : settings.speed;
/** One step of the fight; `rawDt` is already multiplied by the speed. */
export function updateRun(rawDt: number, last = true) {
  if (nextRun > 0) { nextRun -= rawDt; if (nextRun <= 0) { goStage(nextStage); return; } }
  let dt = rawDt;
  if (juice.hitstop > 0) { juice.hitstop -= rawDt; dt *= 0.08; }
  if (juice.slowmo < 1) { dt *= juice.slowmo; juice.slowmo = Math.min(1, juice.slowmo + rawDt * 0.6); }
  G.real += rawDt;
  pollInput();
  let wish = _v.set(0, 0, 0); if (G.state !== 'play') _wish.multiplyScalar(0.8);
  if (G.state === 'intro') {
    introT -= rawDt;
    if (introT <= 0) { G.state = 'play'; G.player.stopFull(); ui.banner(G.exp ? `第${G.exp.floor}層` : `STAGE ${stageLabel(S.n)}`, S.theme.name, 'start'); }
  }
  if (G.state === 'dead') {
    deathT += rawDt; dt = rawDt * 0.35;
    if (deathT > 2.6 && deathT - rawDt <= 2.6) finishRun(false);
  }
  if (winT > 0 && G.exp) { winT += rawDt; if (winT > 1.7 && G.state === 'play') nextFloor(); }
  else if (winT > 0) {
    winT += rawDt;
    if (winT > 0.6 && G.state === 'play') { G.state = 'win'; G.player.playFull('dance', 0.3); G.player.setFace('happy', 1, 99); music('bgm_title'); ui.banner(`${stageLabel(S.n)} クリア！`, BOSS_JP[S.boss] + ' をたおした', 'good'); input.enabled = false; clearSticks(); }
    if (winT > 4.2 && winT - rawDt <= 4.2) finishRun(true);
  }
  const active = G.state === 'play';
  if (active) {
    G.t += dt;
    director(dt); updateMobs(dt);
    wish = heroAI(dt);
    if (G.sig) { G.sig.cd = Math.max(0, G.sig.cd - dt); G.sig.slot.active = Math.max(0, G.sig.slot.active - dt); } tickBuf(dt);
    for (const s of G.skills) { s.cd = Math.max(0, s.cd - dt); s.slot.active = Math.max(0, s.slot.active - dt); }
    if (settings.auto || G.rest) autoCast(dt);
    if (G.mods.regen && (regenT += dt) >= 1) { regenT -= 1; G.hp = Math.min(G.stats.maxHp, G.hp + G.stats.maxHp * G.mods.regen); }
    if (G.mods.barrier && !G.barrier && (barrierT += dt) >= G.mods.barrier) { G.barrier = 1; glint('f_ring', new THREE.Vector3(G.player.pos.x, 1, G.player.pos.z), 1.8, 0x9fe8ff, 0.4, { grow: 0.6 }); }
  }
  for (let i = gtimers.length - 1; i >= 0; i--) { gtimers[i].t -= dt; if (gtimers[i].t <= 0) { const f = gtimers[i].fn; gtimers.splice(i, 1); f(); } }
  updatePaint(dt, G.player.pos.x, G.player.pos.z, G.t);
  G.player.update(dt, wish);
  const pp = { x: G.player.pos.x, z: G.player.pos.z }; collideObstacles(pp, 0.3);
  const d = Math.hypot(pp.x, pp.z), F = S.field - 0.6; if (d > F) { pp.x *= F / d; pp.z *= F / d; }
  G.player.pos.x = pp.x; G.player.pos.z = pp.z;
  updateAim(dt);
  if (active || G.state === 'intro' || G.state === 'win') { updateWeapons(dt); updateBasic(dt); }
  enemies.update(G.state === 'dead' || G.state === 'win' ? dt * 0.3 : dt, G.player.pos.x, G.player.pos.z, G.real);
  if (active) enemies.query(G.player.pos.x, G.player.pos.z, 0.3, (i) => { if (!enemies.boss[i] || enemies.y[i] < -0.5) return; damagePlayer(enemies.dmg[i], enemies.x[i], enemies.z[i]); return true; });
  updateBoss(dt);
  updateCamera(rawDt);
  if (last) ui.hud();
}

// ---------------------------------------------------------------- endless expedition
/** Look in on the expedition: the floor she is on is fought for real, by whoever is in the field now. */
export async function watchExpedition(pw: number) {
  await loadDungeon(0).catch((e) => console.warn('dungeon', e)); // without it she goes through the fields
  const e = meta.exp; if (!e) return; advance(e); const f = e.at + 1, hp = tripHp(e); e.char = meta.party; e.end = Math.max(e.at, reach(pw)); G.exp = { from: e.from, floor: f }; save();
  startRun(G.stage, floorDef(f)); G.hp = G.stats.maxHp * hp; ui.stageStart();
}
/** Back to the stages; the expedition goes on by the clock from this floor. */
export function leaveExpedition() {
  const e = meta.exp!; e.t = Date.now(); e.hp = Math.max(0.05, G.hp / G.stats.maxHp); e.end = Math.max(e.end, e.at); G.exp = null; save(); goStage(Math.min(MAX_STAGE, meta.cleared + 1));
}
/** The floor is cleared: note it in the save, catch her breath, go one down. Within an area the fight just goes on. */
function nextFloor() {
  const e = G.exp!, was = e.floor, boss = (S as FloorDef).bossFloor; meta.exp!.at = was; meta.exp!.t = Date.now(); save();
  G.hp = Math.min(G.stats.maxHp, G.hp + G.stats.maxHp * (boss ? 0.25 : 0.04)); const f = ++e.floor, d = floorDef(f);
  if (was % 10 === 0) startRun(G.stage, d, true);
  else {
    S = d; Object.assign(G, { kills: 0, quota: d.quota, bossOut: false, bossDown: false }); winT = 0; waveT = Math.min(waveT, 1.5); if (boss) music('bgm_game2');
    const p = G.player.pos; ui.banner(`第${f}層`, d.bossFloor ? 'この層には ボスがいる' : '', 'floor'); sfx('levelup', { vol: 0.35 }); decal(p, 5, { ring: true, color: 0x9fe8ff, add: true, life: 0.7, alpha: 1.2, follow: G.player.root });
  }
  ui.stageStart();
}
/** Defeated, or going home with what she has. */
export function endExpedition(dead = false) {
  const r = settle(meta), live = !!G.exp; G.exp = null; meta.runs++; save(); if (live) goStage(Math.min(MAX_STAGE, meta.cleared + 1)); if (r) ui.expResult(r, dead);
}

// ---------------------------------------------------------------- rewards
function finishRun(win: boolean) {
  if (G.exp) { endExpedition(true); return; }
  const first = win && S.n > meta.cleared;
  const rw: Rewards = { gold: Math.round(G.gold) + (win ? S.gold * (1 + G.mods.gold) : 0), stones: win ? (first ? S.stones : 10) : 0, first, item: win ? rollItem(meta, S.n, first, goldScale(S.n - 1)) : null, arm: win && S.n % 5 === 0 ? dropArm(meta, S.n, goldScale(S.n - 1)) : null, stage: S.n };
  meta.gold += rw.gold; meta.stones += rw.stones; if (rw.item) {
    if (rw.item.dup) meta.gold += rw.item.gold; else meta.bag.push(rw.item.id);
  }
  if (rw.arm) takeArm();
  if (first) meta.cleared = S.n; meta.runs++;
  save(); ui.results(win, rw);
  nextStage = win ? Math.min(MAX_STAGE, S.n + 1) : S.n; nextRun = win ? 2.4 : 5;
}

const lean = { x: 0, z: 0 };
function updateCamera(dt: number) {
  const p = G.player.pos; const asp = camera.aspect;
  const dist = asp < 0.81 ? 1.1 : asp < 1.2 ? 1.05 : 1;
  const boss = G.bossAlive > 0 ? 1.15 : 1;
  const off = _v.set(0, 4.2, 7.0).multiplyScalar(dist * boss);
  let fx = p.x, fz = p.z;
  if (camFocus) { camFocus.t -= dt; const k = Math.min(1, camFocus.t / 0.4, (1.6 - camFocus.t) / 0.3); fx += (camFocus.x - p.x) * 0.55 * Math.max(0, k); fz += (camFocus.z - p.z) * 0.55 * Math.max(0, k); if (camFocus.t <= 0) camFocus = null; }
  if (G.state === 'intro') { const k = Math.max(0, introT / 1.6); off.multiplyScalar(1 - k * 0.5); off.y -= k * 0.9; }
  if (G.state === 'dead' || G.state === 'win') { off.multiplyScalar(0.72); off.y += 0.3; }
  fx += G.aim.x * 0.5; fz += G.aim.z * 0.3;
  // keep the boss in the picture: lean toward it, most when it is off to the side
  let bx = 0, bz = 0; if (G.bossAlive > 0 && G.state === 'play') for (const b of bossList()) { const dx = enemies.x[b.i] - p.x, dz = enemies.z[b.i] - p.z, d = Math.hypot(dx, dz) || 1, m = Math.min(1, 7 / d); bx = dx * 0.38 * m; bz = dz * (dz > 0 ? 0.45 : 0.15) * m; break; }
  lean.x += (bx - lean.x) * Math.min(1, dt * 2.5); lean.z += (bz - lean.z) * Math.min(1, dt * 2.5); fx += lean.x; fz += lean.z;
  const want = new THREE.Vector3(fx, 0, fz).add(off);
  camPos.lerp(want, 1 - Math.exp(-dt * 4.5)); camLook.lerp(new THREE.Vector3(fx, 0.75, fz), 1 - Math.exp(-dt * 6));
  camera.position.copy(camPos);
  juice.shake = Math.max(0, juice.shake - dt * 1.4);
  if (juice.shake > 0 && settings.shake) { const s = juice.shake * juice.shake * 1.2; camera.position.x += (Math.random() - 0.5) * s; camera.position.y += (Math.random() - 0.5) * s; camera.position.z += (Math.random() - 0.5) * s * 0.5; }
  camera.lookAt(camLook); setFadeFocus(camLook);
}
/** Home screen: slow orbit around the selected character, framed to the left on wide screens. */
export function setCameraTitle(t: number) {
  const p = G.player.pos; const a = Math.sin(t * 0.15) * 0.35;
  if (camera.aspect < 1) { camera.position.set(p.x + Math.sin(a) * 4.6, 1.3, p.z + Math.cos(a) * 4.6); camera.lookAt(p.x, 0.62, p.z); }
  else { camera.position.set(p.x + Math.sin(a) * 4.4 + 1.1, 1.4, p.z + Math.cos(a) * 4.4); camera.lookAt(p.x + 1.1, 0.95, p.z); }
  setFadeFocus(null);
}
export function homeWorld() { setField(null); resetWorld(); enemies.reset(); resetBoss(); resetWeapons(); resetSigs(); resetBasic(); clearFx(); resetPaint(); if (G.player) { G.player.reset(); } }
export { renderer };
