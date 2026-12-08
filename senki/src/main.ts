// 盤上戦記: リアルタイムの戦い(td.ts)を毎フレーム進め、3D の駒と演出・HUD・手札の操作につなぐ進行役。
import "./style.css";
import "./cards.css";
import "./meta.css";
import "./gacha.css";
import "./skin.css";
import "./td.css";
import * as THREE from "three";
import { World } from "./scene.ts";
import { ensureSheet, ghostSprite, Piece, preloadSheets } from "./pieces.ts";
import type { Projectile } from "./scene.ts";
import * as Meta from "./meta.ts";
import { loadPacks } from "./assets.ts";
import { loadExt, worldImages, fxTex } from "./ext.ts";
import { uiImages, applyUiVars } from "./skin.ts";
import { renderChests } from "./chestart.ts";
import { armyCards } from "./decks.ts";
import { DEFS, type Army, type Side, type Unit } from "./rules.ts";
import { tokenOf } from "./skills.ts";
import * as TD from "./td.ts";
import { TER_NAME, HILL_RANGE, defMul, speedMul, hides } from "./terrain.ts";
import type { Battle, Ent, Level, TdEvent, Where } from "./td.ts";
import * as UI from "./ui.ts";
import { cardHtml, portrait } from "./card.ts";
import { onFrame, setSpeed, step, tween, wait, ease } from "./tween.ts";
import * as Snd from "./audio.ts";
import { popupCanvas } from "./textures.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const PS: Side = 0; // プレイヤー(手前)
const CS: Side = 1; // CPU(奥)

type Phase = "loading" | "title" | "battle" | "over";
export interface BattleResult {
  winner: Side | -1;
  time: number;
  kills: [number, number];
  crowns: [number, number];
  dealt: [number, number];
}
export interface BattleCfg {
  me: Army;
  foe: Army;
  level: Level;
  music?: string;
  title?: string;
  /** 戦場のマップ(省略すると毎回抽選)。 */
  map?: string;
  onEnd: (r: BattleResult) => void;
}
let cfg: BattleCfg | null = null;

let world: World;
let battle: Battle | null = null;
/** ホーム画面の背景で CPU 同士が戦っている(音は出さない)。 */
let demo = false;
let phase: Phase = "loading";
let token = 0;
let selCard: string | null = null;
let speed = 1;
const prefs = loadPrefs();

function loadPrefs(): { fast: boolean } {
  try {
    return { fast: false, ...JSON.parse(localStorage.getItem("senki-prefs") || "{}") };
  } catch {
    return { fast: false };
  }
}
function savePrefs() {
  try {
    localStorage.setItem("senki-prefs", JSON.stringify(prefs));
  } catch {
    /* 保存できなくても続行 */
  }
}

// ───────── 駒の表示 ─────────
interface View {
  p: Piece;
  /** 演出で一時的にずらす量(突き・着地)。 */
  off: THREE.Vector3;
  /** 打たれてのけぞる量。 */
  kb: THREE.Vector3;
  dying: boolean;
  lx: number;
  lz: number;
  walk: number;
  ready: boolean;
}
const views = new Map<number, View>();
const SIZE: Record<TD.Kind, number> = { troop: 0.95, fort: 0.9, keep: 1.15 };

function asUnit(e: Ent): Unit {
  return { uid: e.id, t: e.t, s: e.s, x: e.x, y: e.z, hp: Math.ceil(e.hp), mhp: e.mhp, atk: 0, poison: e.poison };
}

async function spawnView(e: Ent, animate = true) {
  if (views.has(e.id)) return;
  await ensureSheet(e.t, e.s);
  if (!battle || !battle.byId(e.id) || views.has(e.id)) return;
  const p = new Piece(world, asUnit(e));
  p.group.scale.setScalar(SIZE[e.kind]);
  p.useBar();
  p.setStats(e.mhp, 0, e.kind === "keep");
  p.setHp(Math.ceil(e.hp), e.poison);
  const v: View = { p, off: new THREE.Vector3(), kb: new THREE.Vector3(), dying: false, lx: e.x, lz: e.z, walk: Math.random() * 6, ready: true };
  views.set(e.id, v);
  placeView(v, e, 0);
  if (!animate) return;
  v.off.y = 2.2;
  const quiet = demo;
  tween(380, (k) => (v.off.y = 2.2 * (1 - k)), ease.inCubic).then(() => {
    v.off.y = 0;
    world.ringWave(p.group.position, 0xffe2a0, 1.4, 480);
    if (e.kind === "troop") void world.ringWave(p.group.position, e.s === PS ? 0x6fa8ff : 0xff6f5f, 0.9, 360);
    world.burst(p.group.position.clone().setY(0.15), 0xe8d6b0, 12, { speed: 1.2, up: 0.5, g: 2, size: 0.11, life: 0.5 });
    if (!quiet) Snd.tick("place");
  });
  if (e.kind !== "troop") void world.pillar(p.group.position, e.s === PS ? 0x6fa8ff : 0xff6f5f, 650);
}

function placeView(v: View, e: Ent, dt: number) {
  const g = v.p.group;
  const moved = Math.hypot(e.x - v.lx, e.z - v.lz);
  if (moved > 0.0005 && dt > 0) {
    v.walk += moved * 9;
    // 進む向きを向く
    if (Math.abs(e.x - v.lx) > 0.002) v.p.face(g.position.x + (e.x - v.lx) * 10);
  }
  const hop = e.kind === "troop" && moved > 0.0005 ? Math.abs(Math.sin(v.walk)) * 0.07 : 0;
  // 兵は地面の高さに(浅瀬では腰まで水に浸かる)
  const wade = e.kind === "troop" && !TD.isFlying(e.t) && battle?.terAt(e) === "water" ? 0.05 : 0;
  const base = e.kind === "troop" ? world.groundY(e.x, e.z) - wade : 0.11 + world.fortTop[e.fort];
  g.position.set(e.x + v.off.x + v.kb.x, base + hop + v.off.y, e.z + v.off.z + v.kb.z);
  v.lx = e.x;
  v.lz = e.z;
}

function syncViews(dt: number) {
  if (!battle) return;
  // 森の木は、兵のまわりで透ける
  world.tv?.setSeers(battle.ents.filter((e) => e.kind === "troop" && e.hp > 0));
  for (const e of battle.ents) {
    const v = views.get(e.id);
    if (!v || v.dying) continue;
    placeView(v, e, dt);
    const hp = Math.max(0, Math.ceil(e.hp));
    if (hp !== v.p.hp || e.poison !== v.p.poison) v.p.setHp(hp, e.poison);
    if (e.mhp !== v.p.max) v.p.setStats(e.mhp, 0, e.kind === "keep");
    // 草むらの中: 味方は半透明、敵は近くに味方がいないと見えない
    if (e.kind === "troop") {
      const hid = battle.hidden(e);
      let veil = 1;
      if (hid && e.s === PS) veil = 0.5;
      else if (hid) veil = battle.ents.some((o) => o.s === PS && o.hp > 0 && Math.hypot(o.x - e.x, o.z - e.z) <= 1.3) ? 0.8 : 0;
      v.p.setVeil(veil);
    }
    // 攻撃中の相手の方を向く
    if (e.target !== null && (e.kind !== "troop" || e.busy)) {
      const tg = battle.byId(e.target);
      if (tg && Math.abs(tg.x - e.x) > 0.05) v.p.face(tg.x);
    }
  }
}

function clearViews() {
  for (const v of views.values()) v.p.dispose();
  views.clear();
}

// ───────── 演出 ─────────
let popups = 0;
function popup(pos: THREE.Vector3, text: string, color: string, big = false) {
  if (popups > 14 && !big) return;
  popups++;
  const tex = new THREE.CanvasTexture(popupCanvas(text, color));
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.renderOrder = 20;
  const sc = big ? 0.95 : 0.55;
  s.scale.set(sc, sc / 2, 1);
  s.position.copy(pos);
  world.fxLayer.add(s);
  const y0 = pos.y;
  tween(900, (k) => {
    s.position.y = y0 + 0.15 + ease.outCubic(k) * 0.5;
    s.material.opacity = k < 0.65 ? 1 : 1 - (k - 0.65) / 0.35;
  }).then(() => {
    popups--;
    world.fxLayer.remove(s);
    tex.dispose();
    s.material.dispose();
  });
}

/** ダメージの数字: 弾けるように出て、少し跳ねて消える(絵は使い回す)。 */
const numTex = new Map<string, THREE.Texture>();
let nums = 0;
function dmgPop(pos: THREE.Vector3, n: number, k: number, color = "#ff6a55", sign = "") {
  if (nums > 10) return;
  const key = sign + n + color;
  let tex = numTex.get(key);
  if (!tex) {
    if (numTex.size > 200) {
      for (const t of numTex.values()) t.dispose();
      numTex.clear();
    }
    tex = new THREE.CanvasTexture(popupCanvas(sign + n, color));
    tex.colorSpace = THREE.SRGBColorSpace;
    numTex.set(key, tex);
  }
  nums++;
  const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true });
  const s = new THREE.Sprite(mat);
  s.renderOrder = 20;
  const sc = 0.42 + k * 0.3;
  const x0 = pos.x + (Math.random() - 0.5) * 0.25, y0 = pos.y + 0.05, z0 = pos.z;
  const dx = (Math.random() - 0.5) * 0.35;
  world.fxLayer.add(s);
  tween(650, (q) => {
    const pop = q < 0.18 ? 1.5 - (q / 0.18) * 0.5 : 1;
    s.scale.set(sc * pop, (sc * pop) / 2, 1);
    s.position.set(x0 + dx * q, y0 + Math.sin(Math.min(1, q * 1.4) * Math.PI) * 0.22 + q * 0.12, z0);
    mat.opacity = q < 0.6 ? 1 : 1 - (q - 0.6) / 0.4;
  }).then(() => {
    nums--;
    world.fxLayer.remove(s);
    mat.dispose();
  });
}

/** 効果音を鳴らしすぎない(同じ音は 80ms 空ける、全体でも 100ms に 5 つまで)。 */
const lastSfx = new Map<string, number>();
let sfxWindow: number[] = [];
function sfx(name: string, vol = 1, rate = 1) {
  if (demo) return;
  const now = performance.now();
  if ((lastSfx.get(name) ?? 0) > now - 80) return;
  sfxWindow = sfxWindow.filter((t) => t > now - 100);
  if (sfxWindow.length >= 5) return;
  sfxWindow.push(now);
  lastSfx.set(name, now);
  Snd.sfx(name, vol, rate);
}

function projectileOf(t: string): Projectile {
  const d = DEFS[t];
  const r = d.ranged!;
  const snd = d.sfx.ranged ?? "";
  if (snd === "lightning") return "lightning";
  if (snd === "bow") return "arrow";
  if (snd === "crossbow" || snd === "gun" || snd === "knife" || snd === "dragonstick") return "bolt";
  if (snd === "sling" || snd === "mud") return "stone";
  if (snd === "water" || snd === "ink") return "water";
  if (snd === "net" || snd === "entangle" || snd === "thorns") return "poison";
  if (r.type === "fire") return "fire";
  if (r.type === "cold") return snd === "wail" || d.faction === "undead" ? "dark" : "cold";
  if (r.type === "arcane") return "holy";
  if (snd === "throw") return r.type === "pierce" ? "spear" : "stone";
  return r.magic ? "magic" : "arrow";
}

const HIT_COLOR: Record<string, number> = { blade: 0xffe0b0, pierce: 0xfff4d0, impact: 0xffd09a, fire: 0xff8a3a, cold: 0xa8e4ff, arcane: 0xfff2b0 };

function fortPoint(s: Side, i: number) {
  const [x, z] = TD.FORTS[s][i];
  return new THREE.Vector3(x, 0.5, z);
}

function handleEvents() {
  if (!battle) return;
  const evs = battle.events.splice(0);
  for (const e of evs) handleEvent(e);
}

function handleEvent(ev: TdEvent) {
  const b = battle!;
  switch (ev.e) {
    case "spawn": {
      const e = b.byId(ev.id);
      if (e) void spawnView(e, true);
      if (e && e.kind === "troop" && !e.token) sfx("gold", 0.5);
      break;
    }
    case "attack": {
      const v = views.get(ev.id);
      const a = b.byId(ev.id);
      if (!v || !a || v.dying) break;
      const tgt = views.get(ev.to);
      const to = tgt ? tgt.p.chest : null;
      if (!to) break;
      const def = DEFS[a.t];
      if (ev.kind === "melee") {
        sfx(def.sfx.melee ?? "sword", 0.55);
        if (tgt) v.p.face(tgt.p.group.position.x);
        const dir = to.clone().sub(v.p.group.position).setY(0);
        const len = Math.min(0.42, dir.length() * 0.42);
        dir.normalize();
        // 構え(引いてためる) → 踏み込み(伸びて前のめり) → 戻る
        void (async () => {
          await tween(90, (k) => {
            v.off.set(-dir.x * 0.07 * k, v.off.y, -dir.z * 0.07 * k);
            v.p.pose(1 + 0.08 * k, 1 - 0.1 * k, -0.12 * k);
          }, ease.outQuad);
          void v.p.playFrames("melee", 300);
          await tween(110, (k) => {
            const d = -0.07 + (len + 0.07) * k;
            v.off.set(dir.x * d, v.off.y, dir.z * d);
            v.p.pose(1.08 - 0.14 * k, 0.9 + 0.18 * k, -0.12 + 0.34 * k);
          }, ease.inCubic);
          await wait(60);
          await tween(200, (k) => {
            v.off.set(dir.x * len * (1 - k), v.off.y, dir.z * len * (1 - k));
            v.p.pose(0.94 + 0.06 * k, 1.08 - 0.08 * k, 0.22 * (1 - k));
          }, ease.outCubic);
          v.p.pose(1, 1, 0);
        })();
      } else {
        void v.p.playFrames("ranged", 460);
        sfx(def.sfx.ranged ?? "bow", 0.5);
        if (tgt) v.p.face(tgt.p.group.position.x);
        const back = v.p.group.position.clone().sub(to).setY(0).normalize().multiplyScalar(0.06);
        void tween(260, (k) => {
          const r = Math.sin(Math.min(1, k * 2.2) * Math.PI) * (1 - k * 0.3);
          v.off.set(back.x * r, v.off.y, back.z * r);
          v.p.pose(1 - 0.05 * r, 1 + 0.06 * r, -0.1 * r);
        }).then(() => v.p.pose(1, 1, 0));
        const from = v.p.chest;
        if (def.ranged?.magic) world.impact(from.clone().lerp(to, 0.08), HIT_COLOR[def.ranged.type] ?? 0xfff2b0, 0.15);
        if (def.ranged?.breath) void world.breath(from, to);
        else void world.projectile(from, to, projectileOf(a.t));
      }
      break;
    }
    case "hit": {
      const v = views.get(ev.id);
      if (!v || v.dying) break;
      if (ev.blocked) {
        world.aura(v.p.chest, "shield");
        break;
      }
      const col = HIT_COLOR[ev.type] ?? 0xffe0b0;
      const by = views.get(ev.by);
      const src = by ? by.p.chest : v.p.chest.clone().add(new THREE.Vector3(0, 0, v.p.side === PS ? -1 : 1));
      const troop = b.byId(ev.id)?.kind === "troop";
      const k = Math.min(1, ev.dmg / 40);
      v.p.flash(ev.type === "fire" ? 0xff9a50 : ev.type === "cold" ? 0x9fdcff : 0xffffff, 200);
      void v.p.hitShake();
      world.impact(v.p.chest, col, k);
      if (ev.kind === "melee" && (ev.type === "blade" || ev.type === "impact" || ev.fx === "cleave")) world.slash(v.p.chest, src, col, 0.55 + k * 0.35, ev.fx === "cleave");
      if (ev.fx === "splash") world.blastRing(v.p.chest, 0xff8a3a);
      if (ev.fx === "pierce") world.impact(v.p.chest, 0xfff4d0, 0.3);
      // のけぞり(兵だけ)
      if (troop && !ev.fx) {
        const kd = v.p.group.position.clone().sub(src).setY(0).normalize().multiplyScalar(0.06 + k * 0.1);
        void tween(200, (q) => {
          const r = Math.sin(q * Math.PI) * (1 - q * 0.4);
          v.kb.set(kd.x * r, 0, kd.z * r);
        }).then(() => v.kb.set(0, 0, 0));
      }
      dmgPop(v.p.worldTop, ev.dmg, k);
      sfx(DEFS[v.p.t].sfx.hit, 0.5);
      break;
    }
    case "die": {
      const v = views.get(ev.id);
      if (!v || v.dying) break;
      v.dying = true;
      sfx(DEFS[v.p.t].sfx.die, 0.7);
      world.burst(v.p.chest, 0xfff0d0, 10, { speed: 1.1, up: 1.1, size: 0.11 });
      world.soul(v.p.group.position, v.p.side === PS ? 0x8fbfff : 0xff8a7a);
      views.delete(ev.id);
      void v.p.die();
      break;
    }
    case "crown": {
      world.fortFall(ev.s, ev.fort);
      const at = fortPoint(ev.s, ev.fort);
      for (let i = 0; i < 3; i++) wait(i * 140).then(() => world.burst(at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.3, 0)), 0xffd36b, 24, { speed: 2, up: 2.4, size: 0.15, life: 1.1 }));
      sfx("rumble", 0.9);
      if (!demo) {
        const mine = ev.s === CS;
        const nm = ev.fort === 2 ? "本陣" : "砦";
        if (mine) sfx("coins", 0.7); else Snd.tick("deny");
        UI.banner(mine ? `敵の${nm}を落とした！` : `${nm}を落とされた…`, `王冠 ${b.crowns[PS]} 対 ${b.crowns[CS]}`, mine ? "gold" : "foe");
        flashCastle(ev.s);
        renderCrowns();
      }
      break;
    }
    case "wake": {
      const v = views.get(ev.id);
      if (v) void world.pillar(v.p.group.position, ev.s === PS ? 0x6fa8ff : 0xff6f5f, 800);
      if (v) void world.ringWave(v.p.group.position, 0xffd36b, 2.6, 700);
      break;
    }
    case "vil": {
      world.tv?.setOwner(ev.s, PS);
      if (!demo && ev.s !== -1) {
        const mine = ev.s === PS;
        UI.banner(mine ? "村を取った" : "村を取られた", "", mine ? "gold" : "foe");
        sfx(mine ? "coins" : "rumble", 0.5);
      }
      break;
    }
    case "overtime": {
      if (!demo) {
        UI.banner("延長戦", "先に砦を落とせば勝ち", "gold");
        sfx("fanfare", 0.5);
      }
      break;
    }
    case "skill": {
      const v = views.get(ev.id);
      const pos = v ? v.p.worldTop : null;
      if (pos) {
        void world.glyph(v!.p.group.position.clone(), 0xffd36b, 700);
        world.burst(v!.p.chest, 0xffd36b, 8, { speed: 0.4, up: 1.4, g: -0.3, size: 0.1, life: 0.7, tex: "star_06" });
      }
      sfx("magic", 0.55);
      if (!demo && (ev.s === PS || ev.trig !== "turn")) UI.skillToast(ev.t, ev.name, ev.s === PS);
      break;
    }
    case "zap": {
      const d = views.get(ev.to);
      if (!d) break;
      const a = views.get(ev.from);
      const from = a ? a.p.chest : d.p.chest.clone().add(new THREE.Vector3(0, 1.4, 0));
      const fx = ev.fx;
      if (fx === "blast") world.burst(from, 0xff7a2a, 20, { speed: 1.5, up: 1, size: 0.18, life: 0.6, grow: 1 });
      const land = () => {
        if (ev.dmg === 0) return world.aura(d.p.chest, "shield");
        d.p.flash(0xfff2b0, 200);
        void d.p.hitShake();
        world.impact(d.p.chest, 0xffe6a0, Math.min(1, ev.dmg / 40));
        dmgPop(d.p.worldTop, ev.dmg, Math.min(1, ev.dmg / 40), "#ffb04a");
      };
      if (fx === "blast") land();
      else void world.projectile(from, d.p.chest, fx === "curse" ? "dark" : fx === "gust" ? "cold" : "magic").then(land);
      break;
    }
    case "heal": {
      const v = views.get(ev.id);
      if (!v || ev.amt < 4) break;
      dmgPop(v.p.worldTop, ev.amt, 0.2, "#7dff8f", "+");
      world.burst(v.p.chest, 0x9dffb0, 8, { speed: 0.4, up: 1, g: -0.6, size: 0.13, life: 0.8 });
      break;
    }
    case "push": {
      const v = views.get(ev.id);
      if (v) world.burst(v.p.group.position.clone().setY(0.15), 0xd8c4a0, 10, { speed: 1.1, up: 0.4, g: 2, size: 0.12, life: 0.45 });
      break;
    }
    case "status": {
      const v = views.get(ev.id);
      if (!v) break;
      world.aura(v.p.chest, ev.what);
      if (ev.what === "poison") sfx("poison", 0.5);
      if (ev.what === "slow") sfx("slowed", 0.5);
      break;
    }
    case "promote": {
      const v = views.get(ev.id);
      if (!v) break;
      void ensureSheet(ev.t, v.p.side).then(() => {
        if (v.dying) return;
        void v.p.promoteTo(ev.t);
        void world.pillar(v.p.group.position, 0xffd36b, 900);
        popup(v.p.worldTop.add(new THREE.Vector3(0, 0.35, 0)), "昇格", "#ffd84a", true);
        sfx("fanfare", 0.4);
      });
      break;
    }
    case "tod": {
      world.setDaylight(ev.i);
      if (!demo) {
        renderTod();
        const el = $("turn");
        el.classList.remove("pulse");
        void el.offsetWidth;
        el.classList.add("pulse");
      }
      break;
    }
    case "win":
      if (demo) {
        // 背景の戦いは決着したら、少し間をおいて最初から
        const my = token;
        wait(2500).then(() => my === token && demo && restartDemo());
      } else void endGame();
      break;
  }
}

function flashCastle(side: Side) {
  const el = $(side === PS ? "armyMe" : "armyFoe");
  el.classList.remove("hit");
  void el.offsetWidth;
  el.classList.add("hit");
}

// ───────── HUD と手札 ─────────
function renderHudStatic() {
  if (!battle) return;
  for (const [id, s] of [["armyMe", PS], ["armyFoe", CS]] as const) {
    const el = $(id);
    const lt = battle.leaders[s];
    (el.querySelector(".ldr") as HTMLImageElement).src = portrait(lt);
    el.querySelector(".nm")!.textContent = `${battle.names[s]} · ${DEFS[lt].name}`;
    if (!el.querySelector(".crowns")) {
      const c = document.createElement("span");
      c.className = "crowns";
      el.querySelector(".meta")!.appendChild(c);
    }
  }
  renderCrowns();
  renderTod();
}

/** 王冠(落とした砦の数)。 */
function renderCrowns() {
  if (!battle) return;
  for (const [id, s] of [["armyMe", PS], ["armyFoe", CS]] as const) {
    const c = $(id).querySelector(".crowns");
    if (c) c.innerHTML = [0, 1, 2].map((i) => `<i class="${battle!.crowns[s] > i ? "on" : ""}">★</i>`).join("");
  }
}

function renderTod() {
  if (!battle) return;
  const i = battle.todIndex;
  const t = TD.TOD[i];
  const nx = TD.TOD[(i + 1) % TD.TOD.length];
  const el = $("turn");
  el.className = `turn tod ${t.lawful > 0 ? "day" : t.lawful < 0 ? "night" : "twilight"}`;
  el.innerHTML = `<span class="clock" id="clock"></span><img class="todimg" src="assets/ext/w/misc/time-schedules/default/${t.img}.png" alt=""><b class="who">${t.name}</b><span class="todnext" id="todNext">次は${nx.name}</span>`;
}

let lastHudKey = "";
function updateHud() {
  if (!battle) return;
  for (const [id, s] of [["armyMe", PS], ["armyFoe", CS]] as const) {
    const el = $(id);
    // 3 つの砦の体力の合計
    const fs = battle.ents.filter((e) => e.s === s && e.kind !== "troop");
    const hp = Math.ceil(fs.reduce((a, e) => a + Math.max(0, e.hp), 0));
    const max = TD.FORT_HP * 2 + TD.KEEP_HP;
    (el.querySelector(".hpbar i") as HTMLElement).style.width = `${(hp / max) * 100}%`;
    el.querySelector(".hpbar span")!.textContent = `砦 ${hp} / ${max}`;
    const keep = battle.fortOf(s, 2);
    el.classList.toggle("danger", !!keep && keep.hp <= TD.KEEP_HP * 0.35);
  }
  const left = battle.timeLeft;
  const clock = document.getElementById("clock");
  if (clock) {
    clock.textContent = `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, "0")}`;
    clock.classList.toggle("rush", battle.rush);
    clock.classList.toggle("ot", battle.inOvertime);
  }
  const nx = document.getElementById("todNext");
  if (nx) nx.textContent = `次は${TD.TOD[(battle.todIndex + 1) % TD.TOD.length].name} ${Math.ceil(TD.PHASE_LEN - (battle.t % TD.PHASE_LEN))}秒`;
  // 兵糧
  const m = battle.mana[PS];
  ($("manaFill") as HTMLElement).style.width = `${(m / TD.MANA_MAX) * 100}%`;
  $("manaNum").textContent = String(Math.floor(m));
  $("mana").classList.toggle("rush", battle.rush);
  const key = battle.hands[PS].join(",") + "|" + battle.queue[PS][0];
  if (key !== lastHudKey) {
    lastHudKey = key;
    renderHand();
  }
  for (const b of $("handCards").querySelectorAll<HTMLElement>(".hcard[data-t]")) {
    const t = b.dataset.t!;
    const need = TD.manaCost(t);
    b.classList.toggle("poor", need > m);
    const f = b.querySelector<HTMLElement>(".fillup");
    if (f) f.style.height = `${Math.max(0, 1 - m / need) * 100}%`;
    const c = b.querySelector(".cost.mana");
    if (c) c.classList.toggle("short", need > m);
  }
}

function renderHand() {
  if (!battle) return;
  const wrap = $("handCards");
  wrap.innerHTML = "";
  battle.hands[PS].forEach((t, i) => {
    const b = document.createElement("button");
    b.className = `hcard td${selCard === t ? " sel" : ""}`;
    b.dataset.t = t;
    b.style.setProperty("--i", String(i));
    const n = TD.groupOf(t);
    b.innerHTML = cardHtml(t, { mana: TD.manaCost(t), count: n > 1 ? n : undefined }) + `<span class="fillup"></span><span class="role">${roleHint(t)}</span>`;
    b.setAttribute("aria-label", `${DEFS[t].name} 兵糧 ${TD.manaCost(t)}`);
    b.addEventListener("click", () => pickCard(t));
    b.addEventListener("pointerdown", (e) => startDrag(t, e, b));
    b.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && !selCard && UI.showInfo({ t, side: PS, inHand: true }, PS));
    b.addEventListener("pointerleave", () => !selCard && UI.showInfo(null, PS));
    wrap.appendChild(b);
  });
  const nx = battle.queue[PS][0];
  $("nextCard").innerHTML = nx ? `<small>次</small><img src="${portrait(nx)}" alt="${DEFS[nx].name}"><b>${TD.manaCost(nx)}</b>` : "";
}

/** 強い時間帯の印(昼・夜・薄明)。 */
function roleHint(t: string) {
  const al = TD.alignOf(t);
  return al === "lawful" ? "昼" : al === "chaotic" ? "夜" : al === "liminal" ? "薄" : "";
}

function pickCard(t: string) {
  if (phase !== "battle" || performance.now() < noClickUntil) return;
  Snd.tick("click");
  setSel(selCard === t ? null : t);
}

function setSel(t: string | null, quiet = false) {
  selCard = t;
  for (const b of $("handCards").querySelectorAll<HTMLElement>(".hcard")) b.classList.toggle("sel", b.dataset.t === t);
  if (t && battle) {
    if (quiet) UI.showInfo(null, PS);
    else UI.showInfo({ t, side: PS, inHand: true }, PS);
    world.showDeployHint(battle.zones(PS, t));
  } else {
    UI.showInfo(null, PS);
    world.showDeployHint(null);
    hideMarker();
    hidePreview();
  }
  renderHint();
}

/** 画面上の点に置くとしたら、どこになるか(置ける範囲の外なら一番近い所へ寄せる)。 */
function whereAt(t: string, cx: number, cy: number): { w: Where; x: number; z: number } | null {
  if (!battle) return null;
  const g = world.groundPoint(cx, cy);
  if (!g) return null;
  const w = battle.clampToZone(PS, t, g.x, g.z, 1.6);
  return w ? { w, x: w.x, z: w.z } : null;
}

// 置き場所の目印と、その地形がこの兵にどう効くかの札
let marker: THREE.Mesh | null = null;
let terTip: HTMLElement | null = null;
function showTerTip(t: string, x: number, z: number) {
  if (!battle) return;
  terTip ??= document.body.appendChild(Object.assign(document.createElement("div"), { id: "terTip" }));
  const ter = battle.ter.at(x, z);
  const d = DEFS[t], fly = TD.isFlying(t);
  const dm = defMul(d.group, ter, fly), sp = speedMul(d.group, ter, fly);
  const parts: string[] = [];
  const fmt = (v: number) => (Math.round(v * 100) / 100).toString();
  // 短い印だけ: 守 ↑↓ / 速 ↑↓ / 射 ↑ / 隠 / 癒
  const arrow = (good: boolean, strong: boolean) => (good ? (strong ? "⇧" : "↑") : strong ? "⇩" : "↓");
  if (Math.abs(dm - 1) > 0.01) parts.push(`<span class="${dm < 1 ? "good" : "bad"}" title="受けるダメージ ×${fmt(dm)}">守${arrow(dm < 1, Math.abs(dm - 1) >= 0.3)}</span>`);
  if (Math.abs(sp - 1) > 0.01) parts.push(`<span class="${sp > 1 ? "good" : "bad"}" title="速さ ×${fmt(sp)}">速${arrow(sp > 1, Math.abs(sp - 1) >= 0.3)}</span>`);
  if (ter === "hill" && d.ranged && !fly) parts.push(`<span class="good">射↑</span>`);
  if (hides(d.group, ter, fly)) parts.push(`<span class="good">隠</span>`);
  if (ter === "vil" && !fly) parts.push(`<span class="good">癒</span>`);
  if (!parts.length && ter === "plain") {
    terTip.hidden = true;
    return;
  }
  terTip.innerHTML = `<b>${TER_NAME[ter]}</b>${parts.join("")}`;
  const p = world.toScreen(world.cellPos(x, z));
  terTip.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px) translate(-50%, 18px)`;
  terTip.hidden = false;
}
function showMarker(x: number, z: number, ok: boolean, group = 1, t?: string) {
  if (t) showTerTip(t, x, z);
  if (!marker) {
    marker = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: fxTex("magic_02"), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    marker.renderOrder = 3;
    world.fxLayer.add(marker);
  }
  marker.visible = true;
  marker.position.set(x, world.groundY(x, z) + 0.04, z);
  marker.scale.setScalar(group > 1 ? 1.4 : 0.95);
  (marker.material as THREE.MeshBasicMaterial).color.setHex(ok ? 0xffd36b : 0xff5a48);
}
function hideMarker() {
  if (marker) marker.visible = false;
  if (terTip) terTip.hidden = true;
}

function tryDeploy(t: string, w: Where): boolean {
  if (!battle) return false;
  if (battle.mana[PS] < TD.manaCost(t)) {
    Snd.tick("deny");
    const m = $("mana");
    m.classList.remove("deny");
    void m.offsetWidth;
    m.classList.add("deny");
    return false;
  }
  const e = battle.deploy(PS, t, w);
  if (!e) {
    Snd.tick("deny");
    return false;
  }
  Snd.tick("click");
  deployedOnce = true;
  setSel(null);
  return true;
}

// ───────── 入力 ─────────
let noClickUntil = 0;
let deployedOnce = false;
let drag: { t: string; sx: number; sy: number; on: boolean; ghost: HTMLElement | null } | null = null;

// 置く前の下見(半透明の兵と、射程の輪)
let preview: { t: string; g: THREE.Group; sprites: THREE.Sprite[]; offs: [number, number][]; reach: THREE.Mesh | null } | null = null;
function showPreview(t: string, x: number, z: number, ok: boolean) {
  if (preview && preview.t !== t) hidePreview(true);
  if (!preview) {
    const g = new THREE.Group();
    const n = TD.groupOf(t);
    const sprites: THREE.Sprite[] = [];
    const offs: [number, number][] = [];
    for (let k = 0; k < n; k++) {
      const s = ghostSprite(t, PS);
      if (!s) continue;
      const a = (k / n) * Math.PI * 2 + 0.5, r = n > 1 ? 0.38 : 0;
      offs.push([Math.cos(a) * r, Math.sin(a) * r]);
      s.scale.multiplyScalar(SIZE.troop);
      sprites.push(s);
      g.add(s);
    }
    let reach: THREE.Mesh | null = null;
    const rr = TD.rangedReach(t);
    if (rr > 0) {
      reach = new THREE.Mesh(new THREE.RingGeometry(rr - 0.03, rr, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0.35, depthWrite: false }));
      reach.renderOrder = 3;
      g.add(reach);
    }
    world.fxLayer.add(g);
    preview = { t, g, sprites, offs, reach };
  }
  const gy = world.groundY(x, z);
  preview.g.position.set(x, gy, z);
  preview.g.visible = true;
  const tt = performance.now() / 1000;
  preview.sprites.forEach((s, i) => {
    const [ox, oz] = preview!.offs[i];
    s.position.set(ox, world.groundY(x + ox, z + oz) - gy + 0.1 + Math.sin(tt * 5 + i) * 0.03, oz);
    s.material.opacity = ok ? 0.8 : 0.4;
    s.material.color.setHex(ok ? 0xffffff : 0xff9080);
  });
  if (preview.reach) {
    preview.reach.position.y = 0.05;
    const rr = TD.rangedReach(t) + (battle?.ter.at(x, z) === "hill" && !TD.isFlying(t) ? HILL_RANGE : 0);
    preview.reach.scale.setScalar(rr / TD.rangedReach(t));
  }
}
function hidePreview(dispose = false) {
  if (!preview) return;
  preview.g.visible = false;
  if (!dispose) return;
  world.fxLayer.remove(preview.g);
  for (const s of preview.sprites) {
    s.material.map?.dispose();
    s.material.dispose();
  }
  if (preview.reach) {
    preview.reach.geometry.dispose();
    (preview.reach.material as THREE.Material).dispose();
  }
  preview = null;
}

/** 指の下に隠れないよう、タッチの時は少し上を狙う。 */
const aimY = (ev: PointerEvent) => ev.clientY - (ev.pointerType === "touch" ? 36 : 0);
const overHand = (ev: PointerEvent) => ev.clientY > $("hand").getBoundingClientRect().top - 6;

function startDrag(t: string, e: PointerEvent, el: HTMLElement) {
  if (phase !== "battle" || !e.isPrimary) return;
  drag = { t, sx: e.clientX, sy: e.clientY, on: false, ghost: null };
  void ensureSheet(t, PS);
  const move = (ev: PointerEvent) => {
    const d = drag;
    if (!d) return;
    if (!d.on) {
      if (Math.hypot(ev.clientX - d.sx, ev.clientY - d.sy) < 8) return;
      d.on = true;
      setSel(t, true);
      el.classList.add("lifted");
      const g = el.cloneNode(true) as HTMLElement;
      g.className = "hcard td dragghost";
      g.style.width = `${el.getBoundingClientRect().width}px`;
      document.body.appendChild(g);
      d.ghost = g;
    }
    const inHand = overHand(ev);
    const w = inHand ? null : whereAt(t, ev.clientX, aimY(ev));
    // 戦場の上では札は小さく薄く、兵の下見を見せる
    d.ghost!.classList.toggle("mini", !!w);
    d.ghost!.style.transform = `translate(${ev.clientX}px, ${ev.clientY}px) translate(-50%, -60%) scale(0.9)`;
    if (w) {
      const ok = battle!.mana[PS] >= TD.manaCost(t);
      showMarker(w.x, w.z, ok, TD.groupOf(t), t);
      showPreview(t, w.x, w.z, ok);
    } else {
      hideMarker();
      hidePreview();
    }
  };
  const end = (ev: PointerEvent | null) => {
    removeEventListener("pointermove", move);
    removeEventListener("pointerup", end);
    removeEventListener("pointercancel", cancel);
    const d = drag;
    drag = null;
    el.classList.remove("lifted");
    if (!d || !d.on) return;
    d.ghost?.remove();
    noClickUntil = performance.now() + 300;
    hideMarker();
    hidePreview();
    // 手札の上で離したら取りやめ
    const w = ev && !overHand(ev) ? whereAt(t, ev.clientX, aimY(ev)) : null;
    if (w && tryDeploy(t, w.w)) return;
    setSel(null);
  };
  const cancel = () => end(null);
  addEventListener("pointermove", move);
  addEventListener("pointerup", end);
  addEventListener("pointercancel", cancel);
}

function bindInput() {
  const cv = world.renderer.domElement;
  let downAt: { x: number; y: number } | null = null;
  cv.addEventListener("pointerdown", (e) => (downAt = { x: e.clientX, y: e.clientY }));
  cv.addEventListener("pointerup", (e) => {
    if (!downAt || Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 12) return;
    downAt = null;
    if (phase !== "battle" || !battle) return;
    if (selCard) {
      const w = whereAt(selCard, e.clientX, e.clientY);
      if (w) return void tryDeploy(selCard, w.w);
    }
    const id = world.pickUnit(e.clientX, e.clientY);
    const u = id !== null ? battle.byId(id) : undefined;
    if (u) {
      Snd.tick("click");
      UI.showInfo({ t: u.t, side: u.s, hp: Math.ceil(u.hp), max: u.mhp, poison: u.poison, shield: u.shield, leader: u.kind === "keep" }, PS);
    } else setSel(null);
  });
  cv.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" || !selCard || drag) return;
    const w = whereAt(selCard, e.clientX, e.clientY);
    const ok = battle!.mana[PS] >= TD.manaCost(selCard);
    if (w) {
      showMarker(w.x, w.z, ok, TD.groupOf(selCard), selCard);
      showPreview(selCard, w.x, w.z, ok);
    } else {
      hideMarker();
      hidePreview();
    }
  });
  cv.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    setSel(null);
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!$("help").hidden) return void ($("help").hidden = true);
      if (!$("menu").hidden) return void ($("menu").hidden = true);
      setSel(null);
    }
    // 1〜4 で手札を選ぶ
    if (phase === "battle" && battle && /^[1-4]$/.test(e.key)) {
      const t = battle.hands[PS][+e.key - 1];
      if (t) pickCard(t);
    }
  });
}

function renderHint() {
  const el = $("hint");
  if (phase !== "battle") {
    el.hidden = true;
    return;
  }
  // 最初に兵を出すまでだけ、短く案内する
  if (deployedOnce) {
    el.hidden = true;
    return;
  }
  el.innerHTML = `<span class="do">${selCard ? "光っている所に置く" : "カードを戦場へドラッグ"}</span>`;
  el.hidden = false;
}

// ───────── 開始・終了 ─────────
function layoutInsets(inGame: boolean) {
  const w = window.innerWidth;
  if (!inGame) world.insets = { top: 0, bottom: 0, left: 0, right: 0 };
  else if (w > 980) world.insets = { top: 100, bottom: 205, left: 0, right: 0 };
  else world.insets = { top: 150, bottom: 175, left: 0, right: 0 };
  world.resize();
}

function typesFor(armies: Army[]) {
  const out = new Set<string>();
  for (const a of armies) {
    for (const t of [...armyCards(a), a.leader]) {
      out.add(t);
      for (const p of DEFS[t].promo) if (DEFS[p]) out.add(p);
    }
    out.add(tokenOf(DEFS[a.leader].faction));
    for (const t of armyCards(a)) out.add(tokenOf(DEFS[t].faction));
  }
  out.add("walking_corpse");
  return [...out].filter((t) => DEFS[t]);
}

function newBattle(a: Army, b: Army, cpu: (Level | null)[], map?: string) {
  clearViews();
  // 試験用: ?map=valley などでマップを決める
  map ??= new URLSearchParams(location.search).get("map") ?? undefined;
  battle = new TD.Battle([a, b], { cpu, map });
  world.setMap(battle.ter.def.id);
  world.tv?.setOwner(-1, PS);
  world.setDaylight(0, true);
  for (const e of battle.ents) void spawnView(e, false);
  battle.events.length = 0;
}

let demoArmies: [Army, Army] | null = null;
function restartDemo() {
  if (!demoArmies) return;
  newBattle(demoArmies[0], demoArmies[1], ["normal", "normal"]);
}

/** ホーム画面の背景: 2 つの部隊が CPU 同士で戦い続ける(音なし、カメラはゆっくり回る)。 */
export async function showDiorama(a: Army, b: Army) {
  const my = ++token;
  phase = "title";
  renderHint();
  cfg = null;
  demo = true;
  await preloadSheets(typesFor([a, b]), undefined, false);
  if (my !== token) return;
  demoArmies = [a, b];
  restartDemo();
  world.orbit = 1;
  layoutInsets(false);
  $("hud").hidden = true;
  $("hand").hidden = true;
  UI.showInfo(null, PS);
}

/** 対局を始める(部隊の画像を読み込んでから)。 */
export async function startBattle(c: BattleCfg, onProgress?: (k: number) => void) {
  const my = ++token;
  phase = "loading";
  demo = false;
  renderHint();
  await preloadSheets(typesFor([c.me, c.foe]), onProgress);
  if (my !== token) return;
  cfg = c;
  newBattle(c.me, c.foe, [null, c.level], c.map);
  selCard = null;
  lastHudKey = "";
  world.orbit = 0;
  $("hud").hidden = false;
  $("hand").hidden = false;
  layoutInsets(true);
  renderHudStatic();
  updateHud();
  phase = "battle";
  renderHint();
  Snd.playMusic(c.music ?? "battle1");
  const mp = battle!.ter.def;
  UI.banner(c.title ?? "合戦開始", `${c.me.name} 対 ${c.foe.name} ・ 戦場「${mp.name}」`);
  wait(2600).then(() => {
    if (battle?.ter.def === mp && phase === "battle") UI.banner(`戦場「${mp.name}」`, mp.tip);
  });
}

async function endGame() {
  if (!battle || phase !== "battle") return;
  phase = "over";
  setSel(null);
  renderHint();
  const b = battle;
  const w = b.winner!;
  const win = w === PS;
  const draw = w === -1;
  if (win) {
    Snd.playMusic("victory", false);
    for (let i = 0; i < 4; i++) wait(i * 250).then(() => world.burst(fortPoint(CS, 2).add(new THREE.Vector3(-1.2 + i * 0.8, 0.4, 0)), [0xffd36b, 0x8fd3ff, 0xff8f8f, 0xa6ff9a][i], 36, { speed: 2.2, up: 3, size: 0.16, life: 1.4 }));
  } else Snd.playMusic("defeat", false);
  const fell = b.crowns[PS] === 3 || b.crowns[CS] === 3;
  const sub = draw ? "砦の守りが並んだ" : fell ? (win ? "敵の本陣を落とした！" : "本陣が落とされた…") : `王冠 ${b.crowns[PS]} 対 ${b.crowns[CS]}`;
  UI.banner(draw ? "引き分け" : win ? "勝利" : "敗北", sub, win ? "gold" : "foe");
  await wait(1900);
  const c = cfg;
  if (!c) return;
  $("hud").hidden = true;
  $("hand").hidden = true;
  UI.showInfo(null, PS);
  c.onEnd({ winner: w, time: Math.round(b.t), kills: b.kills, crowns: [b.crowns[0], b.crowns[1]], dealt: b.dealt });
}

function surrender() {
  if (!cfg || phase !== "battle" || !battle) return;
  token++;
  const c = cfg;
  cfg = null;
  phase = "over";
  setSel(null);
  renderHint();
  $("hud").hidden = true;
  $("hand").hidden = true;
  UI.showInfo(null, PS);
  c.onEnd({ winner: CS, time: Math.round(battle.t), kills: battle.kills, crowns: [battle.crowns[0], 3], dealt: battle.dealt });
}

// ───────── メニュー類 ─────────
const paused = () => !$("menu").hidden || !$("help").hidden;

function bindMenus() {
  $("helpClose").addEventListener("click", () => ($("help").hidden = true));
  $("help").addEventListener("click", (e) => e.target === $("help") && ($("help").hidden = true));
  $("infoClose").addEventListener("click", () => (selCard ? setSel(null) : UI.showInfo(null, PS)));
  const menuLabels = () => {
    $("mMusic").textContent = `BGM: ${Snd.audioPrefs.music ? "オン" : "オフ"}`;
    $("mSfx").textContent = `効果音: ${Snd.audioPrefs.sfx ? "オン" : "オフ"}`;
    $("mSpeed").textContent = `戦いの速さ: ${prefs.fast ? "速い" : "ふつう"}`;
  };
  $("menuBtn").addEventListener("click", () => {
    menuLabels();
    $("menu").hidden = false;
  });
  $("mClose").addEventListener("click", () => ($("menu").hidden = true));
  $("menu").addEventListener("click", (e) => e.target === $("menu") && ($("menu").hidden = true));
  $("mHelp").addEventListener("click", () => {
    $("menu").hidden = true;
    openHelp();
  });
  $("mMusic").addEventListener("click", () => {
    Snd.setMusic(!Snd.audioPrefs.music);
    menuLabels();
  });
  $("mSfx").addEventListener("click", () => {
    Snd.setSfx(!Snd.audioPrefs.sfx);
    menuLabels();
  });
  $("mSpeed").addEventListener("click", () => {
    prefs.fast = !prefs.fast;
    speed = prefs.fast ? 1.5 : 1;
    setSpeed(prefs.fast ? 1.3 : 1);
    savePrefs();
    menuLabels();
  });
  $("mTitle").addEventListener("click", () => {
    $("menu").hidden = true;
    surrender();
  });
  window.addEventListener("resize", () => layoutInsets(phase === "battle" || phase === "over"));
}

export function openHelp() {
  $("abilityList").innerHTML = UI.abilityListHtml();
  $("help").hidden = false;
}

// ───────── 起動 ─────────
async function boot() {
  world = new World($("gl") as HTMLCanvasElement);
  speed = prefs.fast ? 1.5 : 1;
  setSpeed(prefs.fast ? 1.3 : 1);
  const loop = (t: number) => {
    step(t);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  onFrame((dt, t) => {
    if (battle && (phase === "battle" || phase === "title") && !(phase === "battle" && paused())) {
      battle.step(dt * speed);
      handleEvents();
    }
    syncViews(dt);
    for (const v of views.values()) v.p.update(t, world.camera.position);
    if (phase === "battle") updateHud();
  });
  // 字の読み込みは待ちすぎない(外部の字が使えない所でも開くように)
  await Promise.race([document.fonts.load('900 20px "Zen Maru Gothic"').catch(() => {}), new Promise((r) => setTimeout(r, 2500))]);
  await loadPacks((k) => ($("loadBar").style.width = `${Math.round(k * 50)}%`));
  await loadExt(world.renderer, [...worldImages(), ...uiImages()], (k) => ($("loadBar").style.width = `${Math.round(50 + k * 30)}%`));
  applyUiVars();
  world.build();
  renderChests();
  bindInput();
  bindMenus();
  // 自動テスト用(?debug のときだけ)
  if (new URLSearchParams(location.search).has("debug")) {
    (window as unknown as { __senki: unknown }).__senki = {
      battle: () => battle,
      phase: () => phase,
      screen: (x: number, z: number) => world.toScreen(world.cellPos(x, z)),
      deploy: (t: string, w: Where) => battle?.deploy(PS, t, w),
      forts: TD.FORTS,
      world: () => world,
      slow: (k: number) => setSpeed(k),
      skip: (sec: number) => {
        for (let i = 0; i < sec * 10 && battle && battle.winner === null; i++) {
          battle.step(0.1);
          handleEvents();
        }
      },
    };
  }
  await Meta.init({ startBattle, showDiorama, openHelp }, (k) => ($("loadBar").style.width = `${Math.round(k * 100)}%`));
  $("loading").classList.add("out");
  window.addEventListener("pointerdown", () => Snd.unlockAudio().then(() => phase === "title" && Snd.playMusic("title")), { once: true });
}

boot().catch((e) => {
  console.error(e);
  const t = document.getElementById("loadText");
  if (t) t.textContent = `読み込みに失敗しました。再読み込みしてください(${String((e as Error)?.message ?? e).slice(0, 120)})`;
});
