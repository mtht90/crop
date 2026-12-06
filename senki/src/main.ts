// 盤上戦記: 入力 → ルール適用 → 演出 → CPU の手番、の進行役。
import "./style.css";
import "./cards.css";
import "./meta.css";
import "./gacha.css";
import "./skin.css";
import * as THREE from "three";
import { World } from "./scene.ts";
import { ensureSheet, Piece, preloadSheets } from "./pieces.ts";
import type { Projectile } from "./scene.ts";
import * as Meta from "./meta.ts";
import { loadPacks } from "./assets.ts";
import { loadExt, worldImages } from "./ext.ts";
import { uiImages, applyUiVars } from "./skin.ts";
import { renderChests } from "./chestart.ts";
import { armyCards } from "./decks.ts";
import * as R from "./rules.ts";
import type { Action, Army, AttackKind, GameEvent, Side, State, Unit } from "./rules.ts";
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
export interface BattleCfg {
  me: Army;
  foe: Army;
  level: Level;
  music?: string;
  title?: string;
  onEnd: (r: { winner: Side | -1; ply: number; kills: [number, number]; undos: number }) => void;
}
let cfg: BattleCfg | null = null;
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
    worker.postMessage({ id, st: s, level: cfg?.level ?? "normal", avoid: lastCpu });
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
    p.setSlow(!!u.slow);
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
  UI.renderHand(st, PS, sel && "hand" in sel ? sel.hand : null, phase === "player", pickHand, hoverHand, startHandDrag);
  renderHint();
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
  UI.showInfo({ t: u.t, side: u.s, hp: u.hp, poison: u.poison, slow: u.slow, leader: u.leader }, PS);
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
  if (phase !== "player" || performance.now() < noClickUntil) return;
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
  cv.addEventListener("pointerdown", (e) => {
    downAt = { x: e.clientX, y: e.clientY };
    if (phase !== "player" || !e.isPrimary) return;
    // 自分の駒を押したらドラッグの準備(動かさなければ普通のタップ)
    const h = world.pick(e.clientX, e.clientY);
    const u = h.uid !== null ? R.byUid(st, h.uid) : undefined;
    if (u && u.s === PS) {
      drag = { kind: "unit", uid: u.uid, sx: e.clientX, sy: e.clientY, on: false };
      cv.setPointerCapture(e.pointerId);
    }
  });
  cv.addEventListener("pointerup", (e) => {
    if (drag?.kind === "unit") {
      const d = drag;
      drag = null;
      if (d.on) {
        downAt = null;
        return void endUnitDrag(d.uid, e.clientX, e.clientY);
      }
    }
    if (!downAt || Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 12) return;
    downAt = null;
    onClick(target(e.clientX, e.clientY), e.clientX, e.clientY);
  });
  cv.addEventListener("pointercancel", () => {
    if (drag?.kind === "unit") cancelUnitDrag(drag.uid);
    drag = null;
  });
  cv.addEventListener("pointermove", (e) => {
    if (drag?.kind === "unit") return void moveUnitDrag(e);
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

// ───────── ドラッグで動かす・置く ─────────
type Drag = { kind: "unit"; uid: number; sx: number; sy: number; on: boolean } | { kind: "hand"; t: string; sx: number; sy: number; on: boolean; ghost: HTMLElement | null };
let drag: Drag | null = null;
let noClickUntil = 0;
const DRAG_START = 10;

function dropKind(cell: [number, number] | null) {
  return cell ? world.kindAt(cell[0], cell[1]) : null;
}

/** ドラッグ中: 指の下のマスを光らせ、攻撃先なら予想を出す。 */
function dragHover(cx: number, cy: number) {
  const cell = world.tileAt(cx, cy);
  const key = cell ? cell.join(",") : "";
  if (key === hoverCell) return;
  hoverCell = key;
  world.clearHighlights(["hover"]);
  UI.showForecast(null);
  if (!cell) return;
  const k = world.kindAt(cell[0], cell[1]);
  if (!k) world.highlight(cell[0], cell[1], "hover");
  const me = selectedUnit();
  const tg = R.unitAt(st, cell[0], cell[1]);
  if (me && tg && (k === "attack" || k === "ranged")) {
    const html = R.attackOptions(st, me).filter((o) => o.target === tg).map((o) => UI.forecastHtml(me.t, tg.t, o.kind, R.forecast(st, me, tg, o.kind), tg.hp, me.hp)).join("<hr style='border:0;border-top:1px solid rgba(240,207,122,.3);margin:6px 0'>");
    if (html) UI.showForecast(world.toScreen(views.get(tg.uid)!.worldTop), html);
  }
}

function moveUnitDrag(e: PointerEvent) {
  const d = drag as Extract<Drag, { kind: "unit" }>;
  if (!d.on) {
    if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < DRAG_START) return;
    d.on = true;
    if (!(sel && "uid" in sel && sel.uid === d.uid)) setSel({ uid: d.uid });
    Snd.tick("click");
    $("gl").classList.add("dragging");
  }
  const p = views.get(d.uid);
  const g = world.groundPoint(e.clientX, e.clientY);
  if (p && g) p.group.position.set(g.x, 0.28, g.z);
  dragHover(e.clientX, e.clientY);
}

function cancelUnitDrag(uid: number) {
  const u = R.byUid(st, uid);
  const p = views.get(uid);
  if (u && p) p.group.position.copy(world.cellPos(u.x, u.y));
  $("gl").classList.remove("dragging");
  world.clearHighlights(["hover"]);
  hoverCell = "";
}

async function endUnitDrag(uid: number, cx: number, cy: number) {
  const cell = world.tileAt(cx, cy);
  const k = dropKind(cell);
  cancelUnitDrag(uid);
  if (cell && (k === "move" || k === "attack" || k === "ranged")) return onClick(cell, cx, cy);
  if (k !== "select") Snd.tick("deny");
}

/** 持ち駒のカードを押した: 上へ(またはマウスで)引き出すとドラッグ開始。横に動かすと手札のスクロール。 */
function startHandDrag(t: string, e: PointerEvent, el: HTMLElement) {
  if (phase !== "player" || !e.isPrimary) return;
  drag = { kind: "hand", t, sx: e.clientX, sy: e.clientY, on: false, ghost: null };
  const move = (ev: PointerEvent) => {
    const d = drag;
    if (!d || d.kind !== "hand") return;
    if (!d.on) {
      const dx = ev.clientX - d.sx, dy = ev.clientY - d.sy;
      if (Math.hypot(dx, dy) < DRAG_START) return;
      if (ev.pointerType !== "mouse" && Math.abs(dx) > Math.abs(dy) * 1.2) return void end(null);
      d.on = true;
      setSel({ hand: t });
      Snd.tick("click");
      const g = el.cloneNode(true) as HTMLElement;
      g.className = "hcard dragghost";
      const r = el.getBoundingClientRect();
      g.style.width = `${r.width}px`;
      document.body.appendChild(g);
      d.ghost = g;
    }
    d.ghost!.style.transform = `translate(${ev.clientX}px, ${ev.clientY}px) translate(-50%, -70%) rotate(-4deg)`;
    dragHover(ev.clientX, ev.clientY);
  };
  const end = (ev: PointerEvent | null) => {
    removeEventListener("pointermove", move);
    removeEventListener("pointerup", end);
    removeEventListener("pointercancel", cancel);
    const d = drag;
    drag = null;
    if (!d || d.kind !== "hand" || !d.on) return;
    d.ghost?.remove();
    noClickUntil = performance.now() + 300;
    world.clearHighlights(["hover"]);
    hoverCell = "";
    const cell = ev ? world.tileAt(ev.clientX, ev.clientY) : null;
    if (cell && dropKind(cell) === "deploy") return void act({ k: "deploy", t, x: cell[0], y: cell[1] });
    Snd.tick("deny");
  };
  const cancel = () => end(null);
  addEventListener("pointermove", move);
  addEventListener("pointerup", end);
  addEventListener("pointercancel", cancel);
}

// ───────── いま何をすればいいか ─────────
function renderHint() {
  const el = $("hint");
  let h = "";
  if (phase === "player") {
    const u = selectedUnit();
    if (sel && "hand" in sel) h = "光るマス(自陣の手前 3 段)へ置くと出陣";
    else if (u && u.s === PS) h = "<i class='hm'></i>青い輪へ移動 ・ <i class='ha'></i>赤い印の敵を攻撃(ドラッグでも OK)";
    else if (u) h = "赤いマス = この敵の攻撃が届く範囲";
    else h = "駒をドラッグして移動・攻撃 ・ 持ち駒は盤へドラッグして出陣";
  } else if (phase === "cpu") h = "敵が考えています…";
  el.innerHTML = h ? `<span class="goal"><b>勝利条件</b>敵の将<i class="hc"></i>を倒す</span><span class="do">${h}</span>` : "";
  el.hidden = !h;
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
      if (kind === "move") {
        const promo = await pickPromo({ k: "move", uid: me.uid, x, y }, cx, cy);
        if (promo === null) return;
        return act({ k: "move", uid: me.uid, x, y, promo });
      }
      if ((kind === "attack" || kind === "ranged") && u) {
        const opts = R.attackOptions(st, me).filter((o) => o.target === u);
        let k: AttackKind | null = opts[0].kind;
        if (opts.length > 1) {
          UI.showForecast(null);
          k = await UI.choose({ x: cx, y: cy }, opts.map((o) => {
            const fc = R.forecast(st, me, u, o.kind);
            const label = o.kind === "melee" ? "近接攻撃" : R.DEFS[me.t].ranged?.magic ? "魔法攻撃" : R.DEFS[me.t].ranged?.breath ? "炎の息" : "遠隔攻撃";
            return { v: o.kind, label, sub: `与 ${fc.dealt}${fc.dealt >= u.hp ? " 撃破" : ""} / 反撃 ${fc.ret}` };
          }));
          if (!k) return;
        }
        let promo: string | undefined = undefined;
        if (R.forecast(st, me, u, k).kills) {
          const p = await pickPromo({ k: "attack", uid: me.uid, x, y, kind: k }, cx, cy);
          if (p === null) return;
          promo = p;
        }
        return act({ k: "attack", uid: me.uid, x, y, kind: k, promo });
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

/** 昇格先が複数あるなら選ばせる。null は取り消し。 */
async function pickPromo(a: Action, cx: number, cy: number): Promise<string | undefined | null> {
  if (a.k === "deploy") return undefined;
  const list = R.legalActions(st)
    .filter((l) => l.k === a.k && l.uid === a.uid && l.x === a.x && l.y === a.y && (l.k !== "attack" || a.k !== "attack" || l.kind === a.kind))
    .map((l) => (l as { promo?: string }).promo)
    .filter((p): p is string => !!p);
  if (list.length <= 1) return list[0];
  UI.showForecast(null);
  Snd.sfx("fanfare", 0.35);
  return UI.choose({ x: cx, y: cy }, list.map((t) => ({ v: t, img: UI.portrait(t), label: R.DEFS[t].name, sub: `${R.DEFS[t].title} · 体力 ${R.DEFS[t].hp} · 攻 ${R.mainAtk(t)}` })), "昇格先を選ぶ");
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
  renderHint();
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

async function play(events: GameEvent[], before: State, after: State) {
  const hands: [string[], string[]] = [before.hands[0].slice(), before.hands[1].slice()];
  const showHands = () => {
    const tmp = { ...after, hands } as State;
    UI.renderHand(tmp, PS, null, false, pickHand, hoverHand);
    UI.renderHud(tmp, PS, true);
  };
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    switch (e.e) {
      case "move": {
        const p = views.get(e.uid)!;
        const pts = e.path.map(([x, y]) => world.cellPos(x, y));
        if (R.DEFS[p.t].group === "horse") Snd.sfx("canter", 0.6);
        if (e.tele) {
          Snd.sfx("magic", 0.6);
          world.glyph(p.group.position.clone(), 0xb48cff, 600);
          await tween(260, (k) => p.group.scale.set(1 - k * 0.9, 1 + k * 0.6, 1 - k * 0.9), ease.inCubic);
          p.group.position.copy(pts[pts.length - 1]);
          world.glyph(p.group.position.clone(), 0xb48cff, 600);
          world.burst(p.chest, 0xc9a8ff, 16, { speed: 0.6, up: 1.2, size: 0.14 });
          await tween(300, (k) => p.group.scale.set(0.1 + k * 0.9, 1.6 - k * 0.6, 0.1 + k * 0.9), ease.outBack);
          p.group.scale.setScalar(1);
        } else if (e.jump) {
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
      case "strike": {
        // 炎の息は、同じ攻撃で巻き込む一番遠い敵まで吹く
        let reach: number | null = null;
        if (!e.secondary)
          for (let j = i + 1; j < events.length; j++) {
            const f = events[j];
            if (f.e !== "strike" || !f.secondary) break;
            if (f.effect === "breath") reach = f.to;
          }
        await strikeAnim(e, reach);
        break;
      }
      case "push": {
        const p = views.get(e.uid)!;
        world.burst(p.group.position.clone().setY(0.15), 0xd8c4a0, 14, { speed: 1.2, up: 0.5, g: 2, size: 0.14, life: 0.5 });
        if (e.to) {
          Snd.sfx("club", 0.5, 0.8);
          const to = world.cellPos(e.to[0], e.to[1]);
          const from = p.group.position.clone();
          await tween(260, (k) => {
            p.group.position.lerpVectors(from, to, k);
            p.group.position.y = from.y + Math.sin(k * Math.PI) * 0.12;
          }, ease.outCubic);
          p.x = e.to[0];
          p.y = e.to[1];
          world.ringWave(p.group.position, 0xd8c4a0, 0.9, 380);
          popup(p.worldTop, "押し出し", "#ffd9a0");
        } else {
          Snd.sfx("rumble", 0.6);
          world.shake(0.12);
          p.hitShake();
          popup(p.worldTop, `-${e.dmg}`, "#ff6a55");
          p.setHp(e.hpAfter);
        }
        await wait(220);
        break;
      }
      case "slowed": {
        const p = views.get(e.uid)!;
        world.burst(p.chest, 0x9fdcff, 16, { speed: 0.5, up: 0.4, g: 0.6, size: 0.14, life: 0.9 });
        world.glyph(p.group.position.clone(), 0x8fd0ff, 700);
        popup(p.worldTop, "減速", "#9fdcff");
        Snd.sfx("slowed", 0.8);
        p.setSlow(true);
        await wait(260);
        break;
      }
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
        await ensureSheet(u.t, u.s);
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
        await ensureSheet(e.to, p.side);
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
        await ensureSheet(u.t, u.s);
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
        else if (e.cured) popup(p.worldTop, "解毒", "#7dff8f");
        world.burst(p.chest, e.self ? 0xc8ff7a : 0x9dffb0, 16, { speed: 0.4, up: 1.2, g: -0.6, size: 0.15, life: 1 });
        if (!e.self) {
          const h = views.get(e.by);
          if (h && h !== p) world.burst(h.chest, 0xfff2b0, 8, { speed: 0.3, up: 0.8, g: -0.4, size: 0.12, life: 0.7 });
        }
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

function projectileOf(t: string): Projectile {
  const d = R.DEFS[t];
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
const EFFECT_TEXT: Record<string, [string, string]> = {
  pierce: ["貫通", "#ffe6a0"], cleave: ["薙ぎ払い", "#ffe6a0"], splash: ["爆炎", "#ffb070"], breath: ["", ""], backstab: ["背討ち！", "#ffd84a"], crash: ["", ""],
};

async function strikeAnim(e: Extract<GameEvent, { e: "strike" }>, breathTo: number | null) {
  const a = views.get(e.from)!;
  const d = views.get(e.to)!;
  if (!a || !d) return;
  const def = R.DEFS[a.t];
  const spec = e.kind === "melee" ? def.melee : def.ranged;
  const type = spec?.type ?? "blade";
  const impact = () => {
    const col = HIT_COLOR[type] ?? 0xffe0b0;
    d.flash(type === "fire" ? 0xff9a50 : type === "cold" ? 0x9fdcff : type === "arcane" ? 0xfff2b0 : 0xffffff);
    d.hitShake();
    const big = e.dmg >= 4;
    world.burst(d.chest, col, big ? 22 : 14, { speed: 1.6, up: 1.2, size: 0.13, life: 0.6 });
    if (type === "fire") world.burst(d.chest, 0xff6a20, 12, { speed: 0.5, up: 1.6, g: -1, size: 0.22, life: 0.7, grow: 1 });
    if (type === "cold") world.burst(d.chest, 0xe8f8ff, 10, { speed: 0.9, up: 0.4, g: 1.5, size: 0.1, life: 0.9 });
    world.shake(big ? 0.14 : 0.07);
    popup(d.worldTop, `-${e.dmg}`, e.hpAfter <= 0 ? "#ffd84a" : "#ff6a55", e.hpAfter <= 0 || big);
    const fx = e.effect && EFFECT_TEXT[e.effect];
    if (fx && fx[0]) wait(120).then(() => popup(d.worldTop.add(new THREE.Vector3(0, 0.28, 0)), fx[0], fx[1]));
    Snd.sfx(R.DEFS[d.t].sfx.hit, 0.85);
    d.setHp(e.hpAfter);
    if (e.drained) {
      popup(a.worldTop, `+${e.drained}`, "#7dff8f");
      world.burst(a.chest, 0xff5577, 10, { speed: 0.4, up: 0.8, g: -0.4, size: 0.14 });
      a.setHp(a.hp + e.drained);
    }
  };
  // 巻き込み: 攻撃側は動かず、当たりだけ見せる
  if (e.secondary) {
    if (e.effect === "pierce") {
      world.burst(d.chest, 0xfff4d0, 10, { speed: 2.4, up: 0.3, g: 0, size: 0.1, life: 0.35 });
    } else if (e.effect === "cleave") {
      world.burst(d.chest, 0xfff0c0, 12, { speed: 2, up: 0.6, g: 0, size: 0.12, life: 0.4, spread: 0.5 });
    } else if (e.effect === "splash") {
      world.burst(d.chest, 0xff7a2a, 14, { speed: 1.2, up: 1.4, g: -0.5, size: 0.2, life: 0.6, grow: 1 });
      Snd.sfx("fire", 0.4);
    }
    impact();
    await wait(e.effect === "breath" ? 120 : 260);
    return;
  }
  a.face(d.group.position.x);
  if (!e.retaliate) d.face(a.group.position.x);
  if (e.round && e.round > 1 && !e.retaliate) popup(a.worldTop.add(new THREE.Vector3(0, 0.3, 0)), `狂戦 ${e.round} 合目`, "#ff9a7a");
  const quick = !!e.round && e.round > 1;
  if (e.kind === "melee") {
    const home = a.group.position.clone();
    Snd.sfx(def.sfx.melee ?? "sword", 0.9);
    a.playFrames("melee", quick ? 330 : 470);
    const charge = spec?.sp.includes("charge");
    if (charge && !e.retaliate) {
      // 助走をつけて突っ込む
      Snd.sfx("canter", 0.5);
      world.burst(a.group.position.clone().setY(0.12), 0xd8c4a0, 10, { speed: 1, up: 0.3, g: 2, size: 0.12, life: 0.5 });
    }
    await a.lunge(d.group.position, charge ? 0.6 : 0.4);
    impact();
    if (spec?.type === "impact" && e.dmg >= 4) world.ringWave(d.group.position, 0xffe2a0, 1.2, 420);
    await a.returnTo(home);
  } else {
    a.playFrames("ranged", 560);
    await wait(170);
    Snd.sfx(def.sfx.ranged ?? "bow", 0.9);
    if (def.ranged?.breath) {
      const far = (breathTo !== null && views.get(breathTo)) || d;
      const to = far.chest.clone().add(far.chest.clone().sub(a.chest).normalize().multiplyScalar(0.3));
      world.breath(a.chest, to);
      await wait(260);
    } else {
      await world.projectile(a.chest, d.chest, projectileOf(a.t));
    }
    impact();
  }
  await wait(quick ? 160 : 300);
}

// ───────── 開始・終了 ─────────
function layoutInsets(inGame: boolean) {
  const w = window.innerWidth;
  if (!inGame) world.insets = { top: 0, bottom: 0, left: 0, right: 0 };
  else if (w > 980) world.insets = { top: 128, bottom: 18, left: Math.min(360, w * 0.26), right: Math.min(240, w * 0.18) };
  else if (w > 760) world.insets = { top: 128, bottom: 250, left: 0, right: 0 };
  else world.insets = { top: 150, bottom: 150, left: 0, right: 0 };
  world.resize();
}

/** ホーム画面の背景: 2 つの部隊を並べた盤がゆっくり回る。 */
export async function showDiorama(a: Army, b: Army) {
  const my = ++token;
  phase = "title";
  renderHint();
  cfg = null;
  await preloadSheets([...armyCards(a), ...armyCards(b), a.leader, b.leader], undefined, false);
  if (my !== token) return;
  st = R.newGame([a, b], 0);
  history = [];
  lastCells = [];
  syncViews(st, true);
  world.clearHighlights();
  world.orbit = 1;
  layoutInsets(false);
  $("hud").hidden = true;
  $("hand").hidden = true;
  UI.showInfo(null, PS);
  UI.showForecast(null);
}

/** 対局を始める(部隊の画像を読み込んでから)。 */
export async function startBattle(c: BattleCfg, onProgress?: (k: number) => void) {
  const my = ++token;
  phase = "loading";
  renderHint();
  await preloadSheets([...armyCards(c.me), ...armyCards(c.foe), c.me.leader, c.foe.leader], onProgress);
  if (my !== token) return;
  cfg = c;
  st = R.newGame([c.me, c.foe], PS);
  history = [];
  undos = 0;
  lastCells = [];
  lastCpu = null;
  sel = null;
  syncViews(st, true);
  world.orbit = 0;
  $("hud").hidden = false;
  $("hand").hidden = false;
  layoutInsets(true);
  phase = "player";
  refreshHighlights();
  refreshUI();
  Snd.playMusic(c.music ?? "battle1");
  UI.banner(c.title ?? "対局開始", `${c.me.name} 対 ${c.foe.name} ・ あなたの先手`);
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
  renderHint();
  refreshUI();
  world.clearHighlights();
  const w = st.winner!;
  const win = w === PS;
  const draw = w === -1;
  if (win) {
    Snd.playMusic("victory", false);
    const L = R.leaderOf(st, PS);
    if (L) for (let i = 0; i < 4; i++) wait(i * 250).then(() => world.burst(views.get(L.uid)!.worldTop, [0xffd36b, 0x8fd3ff, 0xff8f8f, 0xa6ff9a][i], 36, { speed: 2.2, up: 3, size: 0.16, life: 1.4 }));
  } else Snd.playMusic("defeat", false);
  UI.banner(draw ? "引き分け" : win ? "勝利" : "敗北", draw ? "決着がつかなかった" : win ? "敵の将を討ち取った！" : "将が討たれた…", win ? "gold" : "foe");
  await wait(1700);
  const c = cfg;
  if (!c) return;
  $("hud").hidden = true;
  $("hand").hidden = true;
  UI.showInfo(null, PS);
  c.onEnd({ winner: w, ply: st.ply, kills: st.kills, undos });
}

function surrender() {
  if (!cfg || phase === "title" || phase === "loading") return;
  token++;
  const c = cfg;
  cfg = null;
  phase = "over";
  renderHint();
  $("hud").hidden = true;
  $("hand").hidden = true;
  UI.showInfo(null, PS);
  UI.showForecast(null);
  world.clearHighlights();
  c.onEnd({ winner: CS, ply: st.ply, kills: st.kills, undos });
}

// ───────── メニュー類 ─────────
function bindMenus() {
  $("helpClose").addEventListener("click", () => ($("help").hidden = true));
  $("help").addEventListener("click", (e) => e.target === $("help") && ($("help").hidden = true));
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
    surrender();
  });
  window.addEventListener("resize", () => layoutInsets(phase !== "title" && phase !== "loading"));
}

export function openHelp() {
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
  await loadPacks((k) => ($("loadBar").style.width = `${Math.round(k * 50)}%`));
  await loadExt(world.renderer, [...worldImages(), ...uiImages()], (k) => ($("loadBar").style.width = `${Math.round(50 + k * 30)}%`));
  applyUiVars();
  world.build();
  renderChests();
  bindInput();
  bindMenus();
  // 自動テスト用(?debug のときだけ): マスの画面座標と局面を見られるようにする
  if (new URLSearchParams(location.search).has("debug")) {
    (window as unknown as { __senki: unknown }).__senki = { cell: (x: number, y: number) => world.toScreen(world.cellPos(x, y)),
      chest: (x: number, y: number) => {
        const u = R.unitAt(st, x, y);
        return u ? world.toScreen(views.get(u.uid)!.chest) : null;
      }, state: () => st, phase: () => phase, legal: () => R.legalActions(st), act: (a: Action) => act(a), info: (x: number, y: number) => infoFor(R.unitAt(st, x, y)) };
  }
  await Meta.init({ startBattle, showDiorama, openHelp }, (k) => ($("loadBar").style.width = `${Math.round(k * 100)}%`));
  $("loading").classList.add("out");
  // 最初の操作で音を有効にする
  window.addEventListener("pointerdown", () => Snd.unlockAudio().then(() => phase === "title" && Snd.playMusic("title")), { once: true });
}

boot();
