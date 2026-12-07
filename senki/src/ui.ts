// 画面の DOM 部分(情報パネル・持ち駒・HUD・告知・攻撃予測)。
import { DEFS, maxHp, MAX_PLY, LEADER_BONUS, leaderOf, type AttackKind, type Side, type State } from "./rules.ts";
import { abilityItems, attackLine, cardHtml, patternHtml, portrait, resChips, spText } from "./card.ts";

export { portrait };
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

export interface InfoTarget {
  t: string;
  side: Side;
  hp?: number;
  poison?: boolean;
  slow?: boolean;
  leader?: boolean;
  inHand?: boolean;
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
  const max = d.hp + (it.leader ? LEADER_BONUS : 0);
  const hp = it.hp ?? max;
  box.hidden = false;
  $("infoCard").innerHTML = cardHtml(it.t, { hp, poison: it.poison, hurt: hp < max });
  const rib = $("infoRibbon");
  const mine = it.side === playerSide;
  rib.className = `ribbon ${mine ? "" : "foe"}`;
  rib.textContent = `${mine ? "味方" : "敵"} · ${d.title || "Lv" + d.level}${it.leader ? " · 将" : ""}${it.inHand ? " · 持ち駒" : ""}`;
  $("infoName").innerHTML = `${d.name}<small>${d.en}</small>`;
  const st = [`<span class="hpv">体力 <b>${hp}</b>/${max}</span>`];
  if (it.poison) st.push(`<span class="cond poison">毒</span>`);
  if (it.slow) st.push(`<span class="cond slow">減速</span>`);
  const rc = resChips(d);
  if (rc) st.push(`<span class="reslist">${rc}</span>`);
  $("infoStats").innerHTML = st.join("") + attackLine(d, "melee") + attackLine(d, "ranged") + (!d.melee && !d.ranged ? `<div class="atkrow"><span class="k">攻撃</span>なし</div>` : "");
  const ab = abilityItems(d);
  if (it.leader) ab.unshift(`<li class="ldr"><b>将</b>倒されると負け。体力 +${LEADER_BONUS}</li>`);
  if (d.promo.length) ab.push(`<li class="promo"><b>昇格</b>敵陣の奥 2 段で ${d.promo.map((p) => `「${DEFS[p].name}」`).join("か")}になる</li>`);
  if (!d.melee) ab.push(`<li><b>非力</b>近接攻撃も近接の反撃もできない</li>`);
  if (!ab.length) ab.push(`<li class="none">特別な能力はない</li>`);
  $("infoAbil").innerHTML = ab.join("");
  $("infoPattern").innerHTML = patternHtml(it.t);
  $("infoFlavor").textContent = d.flavor || d.desc.split("\n")[0] || "";
}

export function renderHand(st: State, playerSide: Side, selected: string | null, enabled: boolean, onPick: (t: string) => void, onHover: (t: string | null) => void, onDrag?: (t: string, e: PointerEvent, el: HTMLElement) => void) {
  const wrap = $("handCards");
  const hand = st.hands[playerSide];
  const counts = new Map<string, number>();
  for (const t of hand) counts.set(t, (counts.get(t) ?? 0) + 1);
  if (!counts.size) {
    wrap.innerHTML = `<div class="empty">倒した敵がここに加わります</div>`;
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
}

export function renderHud(st: State, playerSide: Side, busy: boolean) {
  const foe = (1 - playerSide) as Side;
  for (const [id, s] of [["armyMe", playerSide], ["armyFoe", foe]] as const) {
    const el = $(id);
    const L = leaderOf(st, s);
    const lt = L?.t ?? st.leaders[s];
    const max = L ? maxHp(L) : DEFS[lt].hp + LEADER_BONUS;
    const hp = L?.hp ?? 0;
    (el.querySelector(".ldr") as HTMLImageElement).src = portrait(lt);
    el.querySelector(".nm")!.textContent = `${st.names[s]} · ${DEFS[lt].name}`;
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

export interface Fc {
  dealt: number;
  ret: number;
  first: boolean;
  berserk: boolean;
  extra: string[];
  kills: boolean;
}

export function forecastHtml(attacker: string, target: string, kind: AttackKind, fc: Fc, targetHp: number, attackerHp: number): string {
  const a = DEFS[attacker], d = DEFS[target];
  const label = kind === "melee" ? "近接" : a.ranged?.magic ? "魔法" : a.ranged?.breath ? "炎の息" : "遠隔";
  const kill = fc.dealt >= targetHp;
  const dies = fc.ret >= attackerHp;
  const lines = [`<b>${a.name}</b> の${label} → <b>${d.name}</b>`];
  lines.push(`与える <span class="k">${fc.dealt}</span> ダメージ${kill ? ` <span class="kill">撃破！</span>` : ` (残り ${targetHp - fc.dealt})`}`);
  if (fc.ret > 0) lines.push(`<span class="r">${fc.first ? "先に" : ""}反撃 ${fc.ret}${dies ? " ・ やられる！" : ""}</span>`);
  else lines.push(`<span class="r">反撃なし</span>`);
  if (fc.berserk) lines.push(`<span class="x">狂戦: どちらかが倒れるまで最大 4 合</span>`);
  if (fc.extra.length) lines.push(`<span class="chips">${fc.extra.map((s) => `<em class="chip">${spText(s)[0]}</em>`).join("")}</span>`);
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
