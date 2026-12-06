// 盤上戦記: 入力 → ルール適用 → 演出 → CPU の手番、の進行役。
import "./style.css";
import * as THREE from "three";
import { World } from "./scene.ts";
import { Piece, preloadSheets } from "./pieces.ts";
import * as R from "./rules.ts";
import type { Action, AttackKind, Faction, GameEvent, Side, State, Unit } from "./rules.ts";
import * as UI from "./ui.ts";
import { onFrame, setSpeed, step, tween, wait, ease } from "./tween.ts";
import * as Snd from "./audio.ts";
import { popupCanvas } from "./textures.ts";
import type { Level, Think } from "./ai.ts";
import AIWorker from "./ai.worker.ts?worker";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const PS: Side = 0; // プレイヤー(手前)
const CS: Side = 1; // CPU(奥)

type Phase = "loading" | "title" | "player" | "anim" | "cpu" | "over";
type Sel = { uid: number } | { hand: string } | null;

let world: World;
const views = new Map<number, Piece>();
let st: State;
let phase: Phase = "loading";
let sel: Sel = null;
let history: State[] = [];
let undos = 0;
let lastCpu: Action | null = null;
let lastCells: [number, number][] = [];
let token = 0;
const prefs = loadPrefs();

function loadPrefs(): { faction: Faction; level: Level; fast: boolean } {
  try {
    return { faction: "kingdom", level: "normal", fast: false, ...JSON.parse(localStorage.getItem("senki-prefs") || "{}") };
  } catch {
    return { faction: "kingdom", level: "normal", fast: false };
  }
}
function savePrefs() {
  try {
    localStorage.setItem("senki-prefs", JSON.stringify(prefs));
  } catch {
    /* 保存できなくても続行 */
  }
}

// ───────── CPU(別スレッド) ─────────
const worker = new AIWorker();
let reqId = 0;
const pending = new Map<number, (t: Think) => void>();
worker.onmessage = (e: MessageEvent<Think & { id: number }>) => {
  pending.get(e.data.id)?.(e.data);
  pending.delete(e.data.id);
};
function askCpu(s: State): Promise<Think> {
  const id = ++reqId;
  return new Promise((res) => {
    pending.set(id, res);
    worker.postMessage({ id, st: s, level: prefs.level, avoid: lastCpu });
  });
}

// ───────── 駒の表示を状態に合わせる ─────────
function syncViews(s: State, rebuild = false) {
  if (rebuild) {
    for (const p of views.values()) p.dispose();
    views.clear();
  }
  const alive = new Set<number>();
  for (const u of s.units) {
    alive.add(u.uid);
    let p = views.get(u.uid);
    if (!p) {
      p = new Piece(world, u);
      views.set(u.uid, p);
    } else {
      if (p.t !== u.t) p.setType(u.t);
      p.x = u.x;
      p.y = u.y;
      p.group.position.copy(world.cellPos(u.x, u.y));
      p.group.scale.setScalar(1);
      p.setHp(u.hp, u.poison);
    }
    p.faceDefault();
    p.setBuff(R.leadershipBonus(s, u) > 0);
  }
  for (const [uid, p] of views)
    if (!alive.has(uid)) {
      p.dispose();
      views.delete(uid);
    }
}

function refreshUI() {
  UI.renderHud(st, PS, phase !== "player");
  UI.renderHand(st, PS, sel && "hand" in sel ? sel.hand : null, phase === "player", pickHand, hoverHand);
  ($("undoBtn") as HTMLButtonElement).disabled = phase !== "player" || history.length === 0;
}

function selectedUnit(): Unit | undefined {
  return sel && "uid" in sel ? R.byUid(st, sel.uid) : undefined;
}

function refreshHighlights() {
  world.clearHighlights();
  for (const [x, y] of lastCells) world.highlight(x, y, "last");
  const u = selectedUnit();
  if (u) {
    if (u.s === PS && phase === "player") {
      for (const m of R.moveOptions(st, u)) world.highlight(m.x, m.y, "move");
      const opts = R.attackOptions(st, u);
      for (const o of opts) world.highlight(o.x, o.y, opts.some((q) => q.target === o.target && q.kind === "melee") ? "attack" : "ranged");
    } else {
      // 敵(または相手番の駒)は届く範囲を表示
      const th = R.threatCells(st, u);
      for (const m of R.moveOptions(st, u)) world.highlight(m.x, m.y, "reach");
      for (const [x, y] of [...th.melee, ...th.ranged]) world.highlight(x, y, "threat");
    }
    world.highlight(u.x, u.y, "select");
  } else if (sel && "hand" in sel) {
    for (const [x, y] of R.deployCells(st, PS)) world.highlight(x, y, "deploy");
  }
}

function infoFor(u: Unit | undefined) {
  if (!u) return UI.showInfo(null, PS);
  UI.showInfo({ t: u.t, side: u.s, hp: u.hp, poison: u.poison }, PS);
}

function setSel(s: Sel) {
  sel = s;
  if (s && "uid" in s) infoFor(R.byUid(st, s.uid));
  else if (s && "hand" in s) UI.showInfo({ t: s.hand, side: PS, inHand: true }, PS);
  else UI.showInfo(null, PS);
  UI.showForecast(null);
  refreshHighlights();
  refreshUI();
}

function pickHand(t: string) {
  if (phase !== "player") return;
  Snd.tick("click");
  setSel(sel && "hand" in sel && sel.hand === t ? null : { hand: t });
}
function hoverHand(t: string | null) {
  if (sel) return;
  if (t) UI.showInfo({ t, side: PS, inHand: true }, PS);
  else UI.showInfo(null, PS);
}

// ───────── 入力 ─────────
let downAt: { x: number; y: number } | null = null;
/** 移動先などの光っているマスは、手前の立ち絵に隠れていても床を優先して選べるようにする。 */
function target(cx: number, cy: number): [number, number] | null {
  const h = world.pick(cx, cy);
  if (h.tile && phase === "player") {
    const k = world.kindAt(h.tile[0], h.tile[1]);
    if (k === "move" || k === "deploy" || k === "attack" || k === "ranged") return h.tile;
  }
  return h.cell;
}
function bindInput() {
  const cv = world.renderer.domElement;
  cv.addEventListener("pointerdown", (e) => (downAt = { x: e.clientX, y: e.clientY }));
  cv.addEventListener("pointerup", (e) => {
    if (!downAt || Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 12) return;
    downAt = null;
    onClick(target(e.clientX, e.clientY), e.clientX, e.clientY);
  });
  cv.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    onHover(target(e.clientX, e.clientY));
  });
  cv.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    if (phase === "player") setSel(null);
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!$("help").hidden) return void ($("help").hidden = true);
      if (!$("menu").hidden) return void ($("menu").hidden = true);
      if (phase === "player") setSel(null);
    }
    if ((e.key === "u" || e.key === "U") && phase === "player") undo();
  });
}

let hoverCell = "";
function onHover(cell: [number, number] | null) {
  const key = cell ? cell.join(",") : "";
  if (key === hoverCell) return;
  hoverCell = key;
  if (phase !== "player" && phase !== "cpu") return;
  world.clearHighlights(["hover"]);
  UI.showForecast(null);
  if (!cell) {
    if (!sel) UI.showInfo(null, PS);
    return;
  }
  const [x, y] = cell;
  if (!world.kindAt(x, y)) world.highlight(x, y, "hover");
  const target = R.unitAt(st, x, y);
  const me = selectedUnit();
  if (phase === "player" && me && me.s === PS && target && target.s !== PS) {
    const kinds = R.attackOptions(st, me).filter((o) => o.target === target);
    if (kinds.length) {
      const html = kinds.map((k) => UI.forecastHtml(me.t, target.t, k.kind, R.forecast(st, me, target, k.kind), target.hp, me.hp)).join("<hr style='border:0;border-top:1px solid rgba(240,207,122,.3);margin:6px 0'>");
      UI.showForecast(world.toScreen(views.get(target.uid)!.worldTop), html);
    }
  }
  if (!sel) infoFor(target);
}

async function onClick(cell: [number, number] | null, cx: number, cy: number) {
  if (phase === "title" || phase === "loading" || phase === "over") return;
  if (!cell) {
    if (phase === "player") setSel(null);
    return;
  }
  const [x, y] = cell;
  const u = R.unitAt(st, x, y);
  if (phase !== "player") {
    // 相手の番でも駒の情報は見られる
    if (u) infoFor(u);
    return;
  }
  const kind = world.kindAt(x, y);
  if (sel && "hand" in sel) {
    if (kind === "deploy") return act({ k: "deploy", t: sel.hand, x, y });
  } else if (sel && "uid" in sel) {
    const me = R.byUid(st, sel.uid)!;
    if (me.s === PS) {
      if (kind === "move") return act({ k: "move", uid: me.uid, x, y });
      if ((kind === "attack" || kind === "ranged") && u) {
        const opts = R.attackOptions(st, me).filter((o) => o.target === u);
        let k: AttackKind | null = opts[0].kind;
        if (opts.length > 1) {
          UI.showForecast(null);
          k = await UI.choose({ x: cx, y: cy }, opts.map((o) => {
            const fc = R.forecast(st, me, u, o.kind);
            const label = o.kind === "melee" ? "近接攻撃" : R.DEFS[me.t].ranged?.kind === "magic" ? "魔法攻撃" : "射撃";
            return { v: o.kind, label, sub: `与 ${fc.dealt}${fc.dealt >= u.hp ? " 撃破" : ""} / 反撃 ${fc.ret}` };
          }));
          if (!k) return;
        }
        return act({ k: "attack", uid: me.uid, x, y, kind: k });
      }
    }
  }
  if (u) {
    Snd.tick("click");
    if (sel && "uid" in sel && sel.uid === u.uid) setSel(null);
    else setSel({ uid: u.uid });
  } else {
    if (sel) Snd.tick("hover");
    setSel(null);
  }
}

// ───────── 手の実行 ─────────
async function act(a: Action) {
  if (phase !== "player") return;
  history.push(st);
  sel = null;
  UI.showForecast(null);
  UI.showInfo(null, PS);
  await perform(a);
}

function cellsOf(a: Action, before: State): [number, number][] {
  if (a.k === "deploy") return [[a.x, a.y]];
  const u = R.byUid(before, a.uid)!;
  return [[u.x, u.y], [a.x, a.y]];
}

async function perform(a: Action) {
  const my = token;
  phase = "anim";
  world.clearHighlights();
  refreshUI();
  const ev: GameEvent[] = [];
  const next = R.apply(st, a, ev);
  lastCells = cellsOf(a, st);
  for (const [x, y] of lastCells) world.highlight(x, y, "last");
  await play(ev, st, next);
  if (my !== token) return;
  st = next;
  syncViews(st);
  if (st.winner !== null) return endGame();
  if (st.turn === CS) return cpuTurn();
  phase = "player";
  refreshHighlights();
  refreshUI();
}

async function cpuTurn() {
  const my = token;
  phase = "cpu";
  refreshUI();
  await wait(250);
  UI.banner("敵の番", "", "foe");
  const t0 = performance.now();
  const r = await askCpu(st);
  const left = 900 - (performance.now() - t0);
  if (left > 0) await wait(left);
  if (my !== token) return;
  const a = r.action;
  // 何をするか一瞬見せる
  if (a.k !== "deploy") {
    const u = R.byUid(st, a.uid)!;
    world.highlight(u.x, u.y, "select");
    world.highlight(a.x, a.y, a.k === "attack" ? "attack" : "move");
    infoFor(u);
  } else {
    world.highlight(a.x, a.y, "deploy");
    UI.showInfo({ t: a.t, side: CS, inHand: true }, PS);
  }
  await wait(520);
  if (my !== token) return;
  lastCpu = a.k === "move" ? reverseOf(a) : null;
  UI.showInfo(null, PS);
  await perform(a);
  if (my !== token) return;
  if ((phase as Phase) === "player") UI.banner("あなたの番", "", "mine");
}

/** 直前の CPU の移動を打ち消す手(元のマスへ戻る)。 */
function reverseOf(a: Action): Action | null {
  if (a.k !== "move") return null;
  const u = R.byUid(st, a.uid)!;
  return { k: "move", uid: a.uid, x: u.x, y: u.y };
}

function undo() {
  if (phase !== "player" || !history.length) return;
  st = history.pop()!;
  undos++;
  lastCells = [];
  lastCpu = null;
  syncViews(st, true);
  setSel(null);
  Snd.tick("click");
  UI.banner("待った", "1 手戻しました");
}

// ───────── 演出 ─────────
function popup(pos: THREE.Vector3, text: string, color: string, big = false) {
  const tex = new THREE.CanvasTexture(popupCanvas(text, color));
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.renderOrder = 20;
  const sc = big ? 0.95 : 0.7;
  s.scale.set(sc, sc / 2, 1);
  s.position.copy(pos);
  world.fxLayer.add(s);
  const y0 = pos.y;
  tween(1000, (k) => {
    s.position.y = y0 + 0.2 + ease.outCubic(k) * 0.55;
    const pop = k < 0.15 ? k / 0.15 : 1;
    s.scale.set(sc * (0.6 + 0.4 * pop), (sc / 2) * (0.6 + 0.4 * pop), 1);
    s.material.opacity = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
  }).then(() => {
    world.fxLayer.remove(s);
    tex.dispose();
    s.material.dispose();
  });
}

const HORSE = new Set(["cavalryman", "dragoon", "horseman", "knight", "chocobone", "boneknight"]);

async function play(events: GameEvent[], before: State, after: State) {
  const hands: [string[], string[]] = [before.hands[0].slice(), before.hands[1].slice()];
  const showHands = () => {
    const tmp = { ...after, hands } as State;
    UI.renderHand(tmp, PS, null, false, pickHand, hoverHand);
    UI.renderHud(tmp, PS, true);
  };
  for (const e of events) {
    switch (e.e) {
      case "move": {
        const p = views.get(e.uid)!;
        const pts = e.path.map(([x, y]) => world.cellPos(x, y));
        if (HORSE.has(p.t)) Snd.sfx("canter", 0.6);
        if (e.jump) {
          await p.hop(pts[pts.length - 1], 520, 1.0);
        } else if (e.fly || pts.length > 3) {
          await p.hop(pts[pts.length - 1], 220 + 110 * pts.length, e.fly ? 0.55 : 0.22);
        } else {
          for (let i = 1; i < pts.length; i++) await p.hop(pts[i], 200, 0.2);
        }
        const [lx, ly] = e.path[e.path.length - 1];
        p.x = lx;
        p.y = ly;
        Snd.tick("place");
        world.ringWave(p.group.position, 0xd8c4a0, 0.9, 380);
        break;
      }
      case "strike":
        await strikeAnim(e);
        break;
      case "poisoned": {
        const p = views.get(e.uid)!;
        world.burst(p.chest, 0xa860ff, 14, { speed: 0.6, up: 1, g: -0.5, size: 0.16, life: 0.9 });
        popup(p.worldTop, "毒", "#c58bff");
        Snd.sfx("poison", 0.8);
        p.setHp(p.hp, true);
        await wait(300);
        break;
      }
      case "die": {
        const p = views.get(e.uid);
        if (!p) break;
        Snd.sfx(R.DEFS[p.t].sfx.die, 0.9);
        const scr = world.toScreen(p.chest);
        world.burst(p.chest, 0xfff0d0, 18, { speed: 1.2, up: 1.2, size: 0.12 });
        await p.die();
        views.delete(e.uid);
        if (e.toHand) {
          await UI.flyCard(e.toHand, scr, e.by === PS ? $("handCards") : $("foeHand"));
          hands[e.by].push(e.toHand);
          showHands();
        }
        break;
      }
      case "plague": {
        const u = after.units.find((x) => x.uid === e.uid)!;
        const p = new Piece(world, u);
        views.set(u.uid, p);
        world.burst(world.cellPos(e.x, e.y, 0.3), 0x7fe07a, 22, { speed: 0.8, up: 1.4, size: 0.18 });
        Snd.sfx("hit_zombie", 0.9);
        popup(p.worldTop, "疫病", "#9fe08f");
        await p.dropIn();
        break;
      }
      case "promote": {
        const p = views.get(e.uid)!;
        Snd.sfx("fanfare", 0.8);
        world.pillar(p.group.position, 0xffd36b, 1100);
        world.burst(p.chest, 0xffd36b, 30, { speed: 1.4, up: 2.2, size: 0.16, life: 1.1 });
        await p.promoteTo(e.to);
        UI.banner("昇格！", `${R.DEFS[e.from].name} → ${R.DEFS[e.to].name}`, "gold");
        await wait(400);
        break;
      }
      case "deploy": {
        const u = after.units.find((x) => x.uid === e.uid)!;
        const p = new Piece(world, u);
        views.set(u.uid, p);
        const i = hands[e.side].indexOf(e.t);
        if (i >= 0) hands[e.side].splice(i, 1);
        showHands();
        Snd.sfx("gold", 0.7);
        world.pillar(p.group.position, e.side === PS ? 0x6fa8ff : 0xff6f5f, 700);
        await p.dropIn();
        Snd.tick("place");
        world.ringWave(p.group.position, 0xffe2a0, 1.6, 520);
        world.burst(world.cellPos(e.x, e.y, 0.12), 0xe8d6b0, 16, { speed: 1.4, up: 0.6, g: 2, size: 0.12, life: 0.6 });
        break;
      }
      case "tick": {
        const p = views.get(e.uid)!;
        popup(p.worldTop, `-${e.dmg}`, "#c58bff");
        world.burst(p.chest, 0xa860ff, 10, { speed: 0.4, up: 0.8, g: -0.5, size: 0.14 });
        p.setHp(e.hpAfter, true);
        Snd.sfx("poison", 0.5);
        await wait(380);
        break;
      }
      case "heal": {
        const p = views.get(e.uid)!;
        if (e.amount) popup(p.worldTop, `+${e.amount}`, "#7dff8f");
        world.burst(p.chest, 0x9dffb0, 16, { speed: 0.4, up: 1.2, g: -0.6, size: 0.15, life: 1 });
        p.setHp(e.hpAfter, false);
        Snd.sfx("heal", 0.6);
        await wait(380);
        break;
      }
      case "win":
        break;
    }
  }
}

async function strikeAnim(e: Extract<GameEvent, { e: "strike" }>) {
  const a = views.get(e.from)!;
  const d = views.get(e.to)!;
  const def = R.DEFS[a.t];
  a.face(d.group.position.x);
  if (!e.retaliate) d.face(a.group.position.x);
  const impact = () => {
    const col = e.magic ? (def.faction === "undead" ? 0xb070ff : a.t === "whitemage" ? 0xfff2b0 : 0x8fd3ff) : 0xffe0b0;
    d.flash(e.magic ? col : 0xffffff);
    d.hitShake();
    world.burst(d.chest, col, e.dmg >= 4 ? 22 : 14, { speed: 1.6, up: 1.2, size: 0.13, life: 0.6 });
    world.shake(e.dmg >= 4 ? 0.14 : 0.07);
    popup(d.worldTop, `-${e.dmg}`, e.hpAfter <= 0 ? "#ffd84a" : "#ff6a55", e.hpAfter <= 0 || e.dmg >= 4);
    Snd.sfx(R.DEFS[d.t].sfx.hit, 0.85);
    d.setHp(e.hpAfter);
    if (e.drained) {
      popup(a.worldTop, `+${e.drained}`, "#7dff8f");
      world.burst(a.chest, 0xff5577, 10, { speed: 0.4, up: 0.8, g: -0.4, size: 0.14 });
      a.setHp(a.hp + e.drained);
    }
  };
  if (e.kind === "melee") {
    const home = a.group.position.clone();
    Snd.sfx(def.sfx.melee, 0.9);
    a.playFrames("melee", 470);
    await a.lunge(d.group.position, R.has({ t: a.t } as Unit, "charge") ? 0.55 : 0.4);
    impact();
    await a.returnTo(home);
  } else {
    a.playFrames("ranged", 560);
    await wait(170);
    Snd.sfx(def.sfx.ranged ?? "bow", 0.9);
    const kind = def.ranged?.kind === "magic" ? (a.t === "whitemage" ? "holy" : def.faction === "undead" ? "dark" : "magic") : def.sfx.ranged === "crossbow" ? "bolt" : "arrow";
    await world.projectile(a.chest, d.chest, kind);
    impact();
  }
  await wait(300);
}

// ───────── 開始・終了 ─────────
function otherFaction(f: Faction): Faction {
  return f === "kingdom" ? "undead" : "kingdom";
}

function layoutInsets(inGame: boolean) {
  const w = window.innerWidth;
  if (!inGame) world.insets = { top: 0, bottom: 0, left: 0, right: 0 };
  else if (w > 980) world.insets = { top: 84, bottom: 18, left: Math.min(360, w * 0.26), right: Math.min(240, w * 0.18) };
  else if (w > 760) world.insets = { top: 84, bottom: 250, left: 0, right: 0 };
  else world.insets = { top: 104, bottom: 150, left: 0, right: 0 };
  world.resize();
}

function showTitleScene() {
  token++;
  phase = "title";
  st = R.newGame(prefs.faction, otherFaction(prefs.faction), 0);
  history = [];
  lastCells = [];
  syncViews(st, true);
  world.clearHighlights();
  world.orbit = 1;
  layoutInsets(false);
  $("hud").hidden = true;
  $("hand").hidden = true;
  UI.showInfo(null, PS);
  $("result").hidden = true;
  $("title").hidden = false;
  renderTitle();
  Snd.playMusic("title");
}

function renderTitle() {
  const desc: Record<Faction, string> = {
    kingdom: "槍と弓、騎兵と魔術師。陣形を組んで押し上げる人間の王国軍。",
    undead: "骨は矢を通さず、霊は駒をすり抜け、屍は仲間を増やす。死者の軍勢。",
  };
  const roster: Record<Faction, string[]> = {
    kingdom: ["spearman", "bowman", "cavalryman", "heavyinfantry", "mage", "fencer", "horseman"],
    undead: ["skeleton", "skelarcher", "chocobone", "ghoul", "adept", "ghost", "zombie"],
  };
  const wrap = $("factions");
  wrap.innerHTML = "";
  for (const f of ["kingdom", "undead"] as Faction[]) {
    const b = document.createElement("button");
    b.className = `fac ${f}`;
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(prefs.faction === f));
    b.innerHTML = `<img class="p" src="${UI.portrait(R.LEADER_OF[f])}" alt=""><div><h3>${R.FACTION_NAME[f]}</h3><p>${desc[f]}</p><div class="roster">${roster[f].map((t) => `<img src="${UI.portrait(t)}" alt="${R.DEFS[t].name}" title="${R.DEFS[t].name}">`).join("")}</div></div>`;
    b.addEventListener("click", () => {
      prefs.faction = f;
      savePrefs();
      Snd.tick("click");
      st = R.newGame(f, otherFaction(f), 0);
      syncViews(st, true);
      renderTitle();
    });
    wrap.appendChild(b);
  }
  for (const b of $("levelSeg").querySelectorAll("button")) b.setAttribute("aria-checked", String(b.dataset.v === prefs.level));
}

function startGame() {
  token++;
  st = R.newGame(prefs.faction, otherFaction(prefs.faction), PS);
  history = [];
  undos = 0;
  lastCells = [];
  lastCpu = null;
  sel = null;
  syncViews(st, true);
  world.orbit = 0;
  $("title").hidden = true;
  $("result").hidden = true;
  $("hud").hidden = false;
  $("hand").hidden = false;
  layoutInsets(true);
  phase = "player";
  refreshHighlights();
  refreshUI();
  Snd.playMusic(prefs.faction === "kingdom" ? "battle1" : "battle3");
  UI.banner("対局開始", `${R.FACTION_NAME[st.factions[PS]]} 対 ${R.FACTION_NAME[st.factions[CS]]} ・ あなたの先手`);
  // 盤上の駒が一斉に立ち上がる
  let i = 0;
  for (const p of views.values()) {
    const d = i++ * 40;
    p.group.scale.setScalar(0.001);
    wait(d).then(() => tween(380, (k) => p.group.scale.setScalar(Math.max(0.001, k)), ease.outBack));
  }
}

async function endGame() {
  phase = "over";
  refreshUI();
  world.clearHighlights();
  const w = st.winner;
  const win = w === PS;
  const draw = w === -1;
  if (win) {
    Snd.playMusic("victory", false);
    const L = R.leaderOf(st, PS);
    if (L) for (let i = 0; i < 4; i++) wait(i * 250).then(() => world.burst(views.get(L.uid)!.worldTop, [0xffd36b, 0x8fd3ff, 0xff8f8f, 0xa6ff9a][i], 36, { speed: 2.2, up: 3, size: 0.16, life: 1.4 }));
  } else Snd.playMusic("defeat", false);
  UI.banner(draw ? "引き分け" : win ? "勝利" : "敗北", draw ? "決着がつかなかった" : win ? "敵の将を討ち取った！" : "将が討たれた…", win ? "gold" : "foe");
  await wait(1700);
  const t = $("resultTitle");
  t.textContent = draw ? "引き分け" : win ? "勝利" : "敗北";
  t.className = `result-title${win ? "" : " lose"}`;
  const img = $("resultImg") as HTMLImageElement;
  img.src = UI.portrait(R.LEADER_OF[st.factions[win || draw ? PS : CS]]);
  img.className = win ? "" : "lose";
  $("resultText").textContent = draw ? `${R.MAX_PLY} 手を過ぎても決着がつかなかった。` : win ? `${R.FACTION_NAME[st.factions[PS]]}の勝利。見事な采配だった。` : `${R.FACTION_NAME[st.factions[CS]]}の勝利。次こそは。`;
  const lv = { easy: "やさしい", normal: "ふつう", hard: "つよい" }[prefs.level];
  $("resultStats").innerHTML = [
    ["難易度", lv],
    ["手数", `${st.ply} 手`],
    ["倒した敵", `${st.kills[PS]} 体`],
    ["失った味方", `${st.kills[CS]} 体`],
    ["待った", `${undos} 回`],
  ].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("");
  $("result").hidden = false;
}

// ───────── メニュー類 ─────────
function bindMenus() {
  for (const b of $("levelSeg").querySelectorAll("button"))
    b.addEventListener("click", () => {
      prefs.level = (b as HTMLButtonElement).dataset.v as Level;
      savePrefs();
      Snd.tick("click");
      renderTitle();
    });
  $("startBtn").addEventListener("click", async () => {
    await Snd.unlockAudio();
    Snd.sfx("chest", 0.6);
    startGame();
  });
  $("helpBtn").addEventListener("click", () => openHelp());
  $("helpClose").addEventListener("click", () => ($("help").hidden = true));
  $("help").addEventListener("click", (e) => e.target === $("help") && ($("help").hidden = true));
  $("againBtn").addEventListener("click", () => startGame());
  $("toTitleBtn").addEventListener("click", () => showTitleScene());
  $("undoBtn").addEventListener("click", () => undo());
  $("infoClose").addEventListener("click", () => (phase === "player" ? setSel(null) : UI.showInfo(null, PS)));
  const menuLabels = () => {
    $("mMusic").textContent = `BGM: ${Snd.audioPrefs.music ? "オン" : "オフ"}`;
    $("mSfx").textContent = `効果音: ${Snd.audioPrefs.sfx ? "オン" : "オフ"}`;
    $("mSpeed").textContent = `演出の速さ: ${prefs.fast ? "速い" : "ふつう"}`;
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
    setSpeed(prefs.fast ? 1.8 : 1);
    savePrefs();
    menuLabels();
  });
  $("mTitle").addEventListener("click", () => {
    $("menu").hidden = true;
    showTitleScene();
  });
  window.addEventListener("resize", () => layoutInsets(phase !== "title" && phase !== "loading"));
}

function openHelp() {
  $("abilityList").innerHTML = UI.abilityListHtml();
  $("help").hidden = false;
}

// ───────── 起動 ─────────
async function boot() {
  world = new World($("gl") as HTMLCanvasElement);
  setSpeed(prefs.fast ? 1.8 : 1);
  const loop = (t: number) => {
    step(t);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  onFrame((_dt, t) => {
    for (const p of views.values()) p.update(t, world.camera.position);
  });
  await document.fonts.load('900 20px "Zen Maru Gothic"').catch(() => {});
  await preloadSheets((k) => {
    $("loadBar").style.width = `${Math.round(k * 100)}%`;
  });
  bindInput();
  bindMenus();
  // 自動テスト用(?debug のときだけ): マスの画面座標と局面を見られるようにする
  if (new URLSearchParams(location.search).has("debug")) {
    (window as unknown as { __senki: unknown }).__senki = { cell: (x: number, y: number) => world.toScreen(world.cellPos(x, y)),
      chest: (x: number, y: number) => {
        const u = R.unitAt(st, x, y);
        return u ? world.toScreen(views.get(u.uid)!.chest) : null;
      }, state: () => st, phase: () => phase };
  }
  showTitleScene();
  $("loading").classList.add("out");
  // 最初の操作で音を有効にする
  window.addEventListener("pointerdown", () => Snd.unlockAudio().then(() => phase === "title" && Snd.playMusic("title")), { once: true });
}

boot();
