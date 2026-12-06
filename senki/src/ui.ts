// 画面の DOM 部分(情報パネル・持ち駒・HUD・告知・攻撃予測)。
import { ABILITY_TEXT, DEFS, FACTION_NAME, leaderOf, MAX_PLY, type AttackKind, type Side, type State } from "./rules.ts";
import { mainAtk } from "./pieces.ts";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export const portrait = (t: string) => `assets/portraits/${t}.webp`;

export interface InfoTarget {
  t: string;
  side: Side;
  hp?: number;
  poison?: boolean;
  inHand?: boolean;
}

export function showInfo(it: InfoTarget | null, playerSide: Side) {
  const box = $("info");
  if (!it) {
    box.hidden = true;
    return;
  }
  const d = DEFS[it.t];
  const hp = it.hp ?? d.hp;
  box.hidden = false;
  const card = $("infoCard");
  card.className = `card ${d.faction}`;
  ($("infoImg") as HTMLImageElement).src = portrait(it.t);
  $("infoCardName").textContent = d.name;
  $("infoAtk").textContent = String(mainAtk(it.t));
  const hpB = $("infoHp");
  hpB.innerHTML = `<span>${hp}</span>`;
  hpB.className = `badge hp${it.poison ? " poison" : hp < d.hp ? " hurt" : ""}`;
  const rib = $("infoRibbon");
  const mine = it.side === playerSide;
  rib.className = `ribbon ${mine ? "" : "foe"}`;
  rib.textContent = `${FACTION_NAME[d.faction]} · ${d.title}${it.inHand ? " · 持ち駒" : ""}`;
  $("infoName").textContent = d.name;
  const parts = [`<span>体力 <b>${hp}</b>/${d.hp}</span>`];
  parts.push(d.melee > 0 ? `<span>近接 <b>${d.melee}</b></span>` : `<span>近接 <b>なし</b></span>`);
  if (d.ranged) parts.push(`<span>${d.ranged.kind === "magic" ? "魔法" : "射撃"} <b>${d.ranged.dmg}</b></span>`);
  if (it.poison) parts.push(`<span class="poison">毒</span>`);
  $("infoStats").innerHTML = parts.join("");
  const ab = d.abilities.map((a) => `<li><b>${ABILITY_TEXT[a][0]}</b>${ABILITY_TEXT[a][1]}</li>`);
  if (d.ranged?.kind === "magic") ab.push(`<li><b>魔法</b>間の駒を無視して届く。軽減されない</li>`);
  if (d.leader) ab.unshift(`<li><b>将</b>倒されると負け</li>`);
  if (d.promo) ab.push(`<li><b>昇格</b>敵陣の奥 2 段で「${DEFS[d.promo].name}」になる</li>`);
  if (d.melee === 0) ab.push(`<li><b>非力</b>近接攻撃も反撃もできない</li>`);
  if (!ab.length) ab.push(`<li class="none">特別な能力はない</li>`);
  $("infoAbil").innerHTML = ab.join("");
  $("infoPattern").innerHTML = patternHtml(it.t);
  $("infoFlavor").textContent = d.flavor;
}

/** 動き方と攻撃範囲の 5×5 図(上が前)。 */
function patternHtml(t: string): string {
  const d = DEFS[t];
  const cls: string[][] = Array.from({ length: 5 }, () => Array(5).fill(""));
  const add = (dx: number, dy: number, c: string) => {
    const gx = dx + 2, gy = 2 - dy;
    if (gx >= 0 && gx < 5 && gy >= 0 && gy < 5) cls[gy][gx] += ` ${c}`;
  };
  for (const s of d.move) {
    for (let i = 1; i <= Math.min(s.n, 2); i++) add(s.dx * i, s.dy * i, s.jump ? "jp" : i === 2 && s.n > 2 ? "mv far" : "mv");
  }
  for (const [dx, dy] of d.meleeCells) if (d.melee > 0) add(dx, dy, "at");
  if (d.ranged?.kind === "magic") for (const [dx, dy] of d.ranged.cells!) add(dx, dy, "rg");
  else if (d.ranged) for (const s of d.ranged.dirs!) for (let i = 1; i <= Math.min(s.n, 2); i++) add(s.dx * i, s.dy * i, "rg");
  cls[2][2] = "me";
  return cls.flat().map((c) => `<i class="${c.trim()}"></i>`).join("");
}

export function renderHand(st: State, playerSide: Side, selected: string | null, enabled: boolean, onPick: (t: string) => void, onHover: (t: string | null) => void) {
  const wrap = $("handCards");
  const hand = st.hands[playerSide];
  const counts = new Map<string, number>();
  for (const t of hand) counts.set(t, (counts.get(t) ?? 0) + 1);
  if (!counts.size) {
    wrap.innerHTML = `<div class="empty">倒した敵がここに加わります</div>`;
    return;
  }
  wrap.innerHTML = "";
  for (const [t, n] of counts) {
    const b = document.createElement("button");
    const d = DEFS[t];
    b.className = `hcard ${d.faction}${selected === t ? " sel" : ""}`;
    b.disabled = !enabled;
    b.dataset.t = t;
    b.innerHTML = `<img src="${portrait(t)}" alt=""><span class="nm">${d.name}</span>${n > 1 ? `<span class="cnt">×${n}</span>` : ""}`;
    b.setAttribute("aria-label", `持ち駒 ${d.name}${n > 1 ? ` ${n} 枚` : ""}`);
    b.addEventListener("click", () => onPick(t));
    b.addEventListener("pointerenter", () => onHover(t));
    b.addEventListener("pointerleave", () => onHover(null));
    wrap.appendChild(b);
  }
}

export function renderHud(st: State, playerSide: Side, busy: boolean) {
  const foe = (1 - playerSide) as Side;
  for (const [id, s] of [["armyMe", playerSide], ["armyFoe", foe]] as const) {
    const el = $(id);
    const L = leaderOf(st, s);
    const lt = L?.t ?? (st.factions[s] === "kingdom" ? "lieutenant" : "lich");
    const max = DEFS[lt].hp;
    const hp = L?.hp ?? 0;
    (el.querySelector(".ldr") as HTMLImageElement).src = portrait(lt);
    el.querySelector(".nm")!.textContent = `${FACTION_NAME[st.factions[s]]} · ${DEFS[lt].name}`;
    (el.querySelector(".hpbar i") as HTMLElement).style.width = `${(hp / max) * 100}%`;
    el.querySelector(".hpbar span")!.textContent = `${hp} / ${max}`;
  }
  const fh = $("foeHand");
  fh.innerHTML = st.hands[foe].map((t) => `<img src="${portrait(t)}" alt="${DEFS[t].name}" title="${DEFS[t].name}">`).join("");
  const turn = $("turn");
  const mine = st.turn === playerSide;
  turn.className = `turn ${mine ? "mine" : "foe"}`;
  turn.querySelector(".ply")!.textContent = `第 ${st.ply + 1} 手 / ${MAX_PLY}`;
  turn.querySelector(".who")!.textContent = st.winner !== null ? "決着" : mine ? (busy ? "…" : "あなたの番") : "敵の番";
}

let bannerTimer = 0;
export function banner(text: string, sub = "", cls = "") {
  const b = $("banner");
  b.className = "";
  void b.offsetWidth;
  b.innerHTML = `<span class="bt">${text}</span>${sub ? `<span class="bs">${sub}</span>` : ""}`;
  b.className = `show ${cls}`;
  clearTimeout(bannerTimer);
  bannerTimer = window.setTimeout(() => (b.className = ""), 1600);
}

export function showForecast(pos: { x: number; y: number } | null, html = "") {
  const f = $("forecast");
  if (!pos) {
    f.hidden = true;
    return;
  }
  f.hidden = false;
  f.innerHTML = html;
  f.style.left = `${Math.min(window.innerWidth - 120, Math.max(120, pos.x))}px`;
  f.style.top = `${Math.max(90, pos.y)}px`;
}

export function forecastHtml(attacker: string, target: string, kind: AttackKind, fc: { dealt: number; ret: number; first: boolean; kills: boolean }, targetHp: number, attackerHp: number): string {
  const a = DEFS[attacker], d = DEFS[target];
  const label = kind === "melee" ? "近接" : a.ranged?.kind === "magic" ? "魔法" : "射撃";
  const kill = fc.dealt >= targetHp;
  const dies = fc.ret >= attackerHp;
  const lines = [`<b>${a.name}</b> の${label} → <b>${d.name}</b>`];
  lines.push(`与える <span class="k">${fc.dealt}</span> ダメージ${kill ? ` <span class="kill">撃破！</span>` : ` (残り ${targetHp - fc.dealt})`}`);
  if (fc.ret > 0) lines.push(`<span class="r">${fc.first ? "先に" : ""}反撃 ${fc.ret}${dies ? " ・ やられる！" : ""}</span>`);
  else lines.push(`<span class="r">反撃なし</span>`);
  return lines.join("<br>");
}

export function choose(pos: { x: number; y: number }, opts: { label: string; sub: string; v: AttackKind }[]): Promise<AttackKind | null> {
  const c = $("choice");
  c.hidden = false;
  c.style.left = `${Math.min(window.innerWidth - 110, Math.max(110, pos.x))}px`;
  c.style.top = `${Math.max(120, pos.y)}px`;
  c.innerHTML = "";
  return new Promise((res) => {
    const done = (v: AttackKind | null) => {
      c.hidden = true;
      window.removeEventListener("pointerdown", outside, true);
      res(v);
    };
    const outside = (e: Event) => {
      if (!c.contains(e.target as Node)) done(null);
    };
    for (const o of opts) {
      const b = document.createElement("button");
      b.innerHTML = `<b>${o.label}</b>${o.sub}`;
      b.addEventListener("click", () => done(o.v));
      c.appendChild(b);
    }
    setTimeout(() => window.addEventListener("pointerdown", outside, true), 0);
  });
}

/** 倒された駒のカードが持ち駒置き場へ飛んでいく。 */
export function flyCard(t: string, from: { x: number; y: number }, toEl: HTMLElement): Promise<void> {
  const r = toEl.getBoundingClientRect();
  const el = document.createElement("div");
  el.className = "fly";
  el.innerHTML = `<img src="${portrait(t)}" alt="">`;
  el.style.left = `${from.x}px`;
  el.style.top = `${from.y}px`;
  el.style.transform = "scale(0.4) rotate(-12deg)";
  $("flyLayer").appendChild(el);
  return new Promise((res) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        el.style.left = `${r.left + r.width / 2}px`;
        el.style.top = `${r.top + r.height / 2}px`;
        el.style.transform = "scale(0.8) rotate(6deg)";
        el.style.opacity = "0";
      });
    });
    setTimeout(() => {
      el.remove();
      res();
    }, 900);
  });
}

export function abilityListHtml(): string {
  return Object.values(ABILITY_TEXT)
    .map(([n, d]) => `<div><dt>${n}</dt><dd>${d}</dd></div>`)
    .concat(`<div><dt>魔法</dt><dd>間の駒を無視して届き、重装・骨の体・霊体で軽減されない</dd></div>`)
    .join("");
}

