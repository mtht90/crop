// 画面の DOM 部分(情報パネル・持ち駒・HUD・告知・攻撃予測)。
import { DEFS, MAX_PLY, CASTLE_HP, type AttackKind, type Side, type State } from "./rules.ts";
import { abilityItems, attackLine, cardHtml, laneText, portrait, resChips, skillLines, spText } from "./card.ts";

export { portrait };
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export interface InfoTarget {
  t: string;
  side: Side;
  hp?: number;
  poison?: boolean;
  slow?: boolean;
  shield?: boolean;
  leader?: boolean;
  inHand?: boolean;
  max?: number;
  atk?: number;
}

export function showInfo(it: InfoTarget | null, playerSide: Side) {
  const box = $("info");
  if (!it) {
    box.hidden = true;
    delete box.dataset.t;
    return;
  }
  // スマホでは盤を隠さないよう、まず 1 行だけ出す(タップで全体を開く)
  if (box.dataset.t !== it.t) box.classList.add("mini");
  box.dataset.t = it.t;
  if (!box.dataset.bound) {
    box.dataset.bound = "1";
    box.addEventListener("click", (e) => {
      if (!(e.target as HTMLElement).closest(".close")) box.classList.toggle("mini");
    });
  }
  const d = DEFS[it.t];
  const max = it.max ?? d.hp;
  const hp = it.hp ?? max;
  box.hidden = false;
  $("infoCard").innerHTML = cardHtml(it.t, { hp, poison: it.poison, hurt: hp < max });
  const rib = $("infoRibbon");
  const mine = it.side === playerSide;
  rib.className = `ribbon ${mine ? "" : "foe"}`;
  rib.textContent = `${mine ? "味方" : "敵"} · ${d.title || "Lv" + d.level} · ${laneText(it.t)}${it.leader ? " · 将" : ""}${it.inHand ? " · 手札" : ""}`;
  $("infoName").innerHTML = `${d.name}<small>${d.en}</small>`;
  const st = [`<span class="hpv">体力 <b>${hp}</b>/${max}</span>`];
  if (it.poison) st.push(`<span class="cond poison">毒</span>`);
  if (it.slow) st.push(`<span class="cond slow">足止め</span>`);
  if (it.shield) st.push(`<span class="cond shield">盾</span>`);
  if (it.atk) st.push(`<span class="cond buff">攻撃 +${it.atk}</span>`);
  const rc = resChips(d);
  if (rc) st.push(`<span class="reslist">${rc}</span>`);
  $("infoStats").innerHTML = st.join("") + attackLine(d, "melee") + attackLine(d, "ranged") + (!d.melee && !d.ranged ? `<div class="atkrow"><span class="k">攻撃</span>なし</div>` : "");
  const ab = abilityItems(d);
  if (!d.melee) ab.push(`<li><b>非力</b>近接攻撃も近接の反撃もできない</li>`);
  if (!ab.length) ab.push(`<li class="none">特別な能力はない</li>`);
  $("infoAbil").innerHTML = ab.join("");
  const sk = skillLines(it.t);
  $("infoSkills").innerHTML = sk.length ? sk.map((k) => `<li><b>【${k[0]}】${k[1]}</b>${k[2]}</li>`).join("") : `<li class="none">技はない(レア以上のカードにある)</li>`;
  $("infoFlavor").textContent = d.flavor || d.desc.split("\n")[0] || "";
}

export function renderHand(st: State, playerSide: Side, selected: string | null, enabled: boolean, onPick: (t: string) => void, onHover: (t: string | null) => void, onDrag?: (t: string, e: PointerEvent, el: HTMLElement) => void) {
  const wrap = $("handCards");
  const hand = st.hands[playerSide];
  const counts = new Map<string, number>();
  for (const t of hand) counts.set(t, (counts.get(t) ?? 0) + 1);
  const waits = st.waits[playerSide];
  if (!counts.size && !waits.length) {
    wrap.innerHTML = `<div class="empty">手札はすべて出陣中</div>`;
    return;
  }
  wrap.innerHTML = "";
  wrap.style.setProperty("--n", String(counts.size));
  let i = 0;
  for (const [t, n] of counts) {
    const b = document.createElement("button");
    const d = DEFS[t];
    b.className = `hcard${selected === t ? " sel" : ""}`;
    b.disabled = !enabled;
    b.dataset.t = t;
    // 手札のように扇形に広げる位置
    b.style.setProperty("--i", String(i++));
    b.innerHTML = cardHtml(t, { count: n, small: true, noCost: true });
    b.setAttribute("aria-label", `持ち駒 ${d.name}${n > 1 ? ` ${n} 枚` : ""}`);
    b.addEventListener("click", () => onPick(t));
    if (onDrag) b.addEventListener("pointerdown", (e) => enabled && onDrag(t, e, b));
    b.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && onHover(t));
    b.addEventListener("pointerleave", () => onHover(null));
    wrap.appendChild(b);
  }
  // 戻ってくるのを待っているカード
  for (const w of waits) {
    const b = document.createElement("div");
    b.className = "hcard wait";
    b.style.setProperty("--i", String(i++));
    b.innerHTML = cardHtml(w.t, { small: true, noCost: true }) + `<span class="back">あと ${w.n} 手番</span>`;
    wrap.appendChild(b);
  }
  wrap.style.setProperty("--n", String(i));
}

export function renderHud(st: State, playerSide: Side, busy: boolean) {
  const foe = (1 - playerSide) as Side;
  for (const [id, s] of [["armyMe", playerSide], ["armyFoe", foe]] as const) {
    const el = $(id);
    const lt = st.leaders[s];
    const hp = st.castle[s];
    (el.querySelector(".ldr") as HTMLImageElement).src = portrait(lt);
    el.querySelector(".nm")!.textContent = `${st.names[s]} · ${DEFS[lt].name}`;
    (el.querySelector(".hpbar i") as HTMLElement).style.width = `${(hp / CASTLE_HP) * 100}%`;
    el.querySelector(".hpbar span")!.textContent = `城 ${hp} / ${CASTLE_HP}`;
    el.classList.toggle("danger", hp <= 5);
  }
  const fh = $("foeHand");
  fh.innerHTML = st.hands[foe].map((t) => `<img src="${portrait(t)}" alt="${DEFS[t].name}" title="${DEFS[t].name}">`).join("");
  const turn = $("turn");
  const mine = st.turn === playerSide;
  turn.className = `turn ${mine ? "mine" : "foe"}`;
  turn.querySelector(".ply")!.textContent = `残り ${Math.ceil((MAX_PLY - st.ply) / 2)} 手番`;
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

export interface Fc {
  dealt: number;
  ret: number;
  kills: boolean;
}

export function forecastHtml(attacker: string, target: string, kind: AttackKind, fc: Fc, targetHp: number, attackerHp: number): string {
  const a = DEFS[attacker], d = DEFS[target];
  const label = kind === "melee" ? "近接" : a.ranged?.magic ? "魔法" : a.ranged?.breath ? "炎の息" : "遠隔";
  const kill = fc.dealt >= targetHp;
  const dies = fc.ret >= attackerHp;
  const lines = [`<b>${a.name}</b> の${label} → <b>${d.name}</b>`];
  lines.push(`与える <span class="k">${fc.dealt}</span> ダメージ${kill ? ` <span class="kill">撃破！</span>` : ` (残り ${targetHp - fc.dealt})`}`);
  lines.push(fc.ret > 0 ? `<span class="r">反撃 ${fc.ret}${dies ? " ・ やられる！" : ""}</span>` : `<span class="r">反撃なし</span>`);
  return lines.join("<br>");
}

export function choose<V>(pos: { x: number; y: number }, opts: { label: string; sub: string; v: V; img?: string }[], head = ""): Promise<V | null> {
  const c = $("choice");
  c.hidden = false;
  c.className = opts.some((o) => o.img) ? "wide" : "";
  const half = opts.some((o) => o.img) ? 150 : 110;
  c.style.left = `${Math.min(window.innerWidth - half, Math.max(half, pos.x))}px`;
  c.style.top = `${Math.max(120, Math.min(window.innerHeight - 60 * opts.length - 40, pos.y))}px`;
  c.innerHTML = head ? `<div class="head">${head}</div>` : "";
  return new Promise((res) => {
    const done = (v: V | null) => {
      c.hidden = true;
      window.removeEventListener("pointerdown", outside, true);
      res(v);
    };
    const outside = (e: Event) => {
      if (!c.contains(e.target as Node)) done(null);
    };
    for (const o of opts) {
      const b = document.createElement("button");
      b.innerHTML = `${o.img ? `<img src="${o.img}" alt="">` : ""}<span><b>${o.label}</b>${o.sub}</span>`;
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
  el.innerHTML = cardHtml(t, { small: true, noCost: true });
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
  const keys = ["leadership", "skirmish", "fly", "teleport", "steadfast", "guard", "conceal", "heal1", "heal2", "cures", "regen1", "regen2", "feed",
    "firststrike", "charge", "backstab", "berserk", "drain", "poison", "slow", "plague", "marksman", "swarm", "knockback", "cleave", "pierce", "splash", "breath", "magic"];
  return keys.map((k) => spText(k)).map(([n, d]) => `<div><dt>${n}</dt><dd>${d}</dd></div>`).join("");
}

/** 技が起きたことを、カードの絵と技の名前で知らせる(画面の端に積み重なる)。 */
export function skillToast(t: string, text: string, mine: boolean) {
  // 味方は左、敵は右に小さく(顔と技の名前だけ)
  const id = mine ? "skillToasts" : "skillToastsFoe";
  let box = document.getElementById(id);
  if (!box) {
    box = document.createElement("div");
    box.id = id;
    box.className = "stoasts";
    document.body.appendChild(box);
  }
  const el = document.createElement("div");
  el.className = `stoast ${mine ? "mine" : "foe"} f-${DEFS[t].faction}`;
  el.innerHTML = `<img src="${portrait(t)}" alt="${DEFS[t].name}"><b>${text}</b>`;
  box.appendChild(el);
  while (box.children.length > 2) box.firstElementChild!.remove();
  setTimeout(() => el.classList.add("out"), 1800);
  setTimeout(() => el.remove(), 2300);
}
