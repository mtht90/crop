// 対局の外側: ホーム・遠征・対戦・部隊編成・図鑑・宝箱・結果。
import { DEFS, CARD_IDS, FACTIONS, FACTION_NAME, RARITY_NAME, mainAtk, type Army, type Faction, type Rarity, type Side } from "./rules.ts";
import { armyCards, autoArmy, canLead, factionPool, HAND_SLOTS, MAX_COPIES, prefersBack, score, totalCost } from "./decks.ts";
import { abilityItems, attackLine, cardHtml, patternHtml, portrait, resChips } from "./card.ts";
import { addXp, command, FREE_MS, grant, owned, ownedKinds, persist, rankName, resetSave, save, SHARD_COST, xpNeed } from "./save.ts";
import * as Snd from "./audio.ts";
import { chestSvg, coin, gem, playGacha, type ChestLook } from "./gacha.ts";
import type { Level } from "./ai.ts";
import type { BattleCfg } from "./main.ts";

interface Api {
  startBattle: (c: BattleCfg, onProgress?: (k: number) => void) => Promise<void>;
  showDiorama: (a: Army, b: Army) => Promise<void>;
  openHelp: () => void;
}
let api: Api;
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const root = () => $("meta");
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ───────── 遠征(キャンペーン)の面 ─────────
interface Stage {
  id: string;
  idx: number;
  chapter: number;
  name: string;
  faction: Faction;
  budget: number;
  maxLevel: number;
  level: Level;
  boss: boolean;
  gold: number;
  xp: number;
  /** 初回クリアの報酬: カード or 宝箱。 */
  first: { card?: string; chest?: ChestKind };
}
const CHAPTERS: { f: Faction; name: string; music: string; stages: string[] }[] = [
  { f: "horde", name: "北の荒野", music: "battle2", stages: ["斥候の野営地", "狼の谷", "族長の砦"] },
  { f: "undead", name: "死者の谷", music: "battle3", stages: ["崩れた墓所", "亡霊の行進", "死霊術師の塔"] },
  { f: "sylvan", name: "妖精の森", music: "battle1", stages: ["木漏れ日の小径", "森の守り手", "古き樹の王"] },
  { f: "dune", name: "灼熱の砂漠", music: "battle2", stages: ["砂嵐の隊商路", "オアシスの戦い", "砂の玉座"] },
  { f: "mountain", name: "鉄の山脈", music: "battle1", stages: ["坑道の入口", "鷲獅子の巣", "山の王の広間"] },
  { f: "beast", name: "魔物の沼地", music: "battle3", stages: ["霧の湿原", "深き淵", "沼の主"] },
  { f: "dragon", name: "竜の火山", music: "battle2", stages: ["溶岩の裾野", "竜騎士の砦", "炎の王座"] },
  { f: "kingdom", name: "王都決戦", music: "battle1", stages: ["城下の門", "近衛の守り", "玉座の間"] },
];
const STAGES: Stage[] = CHAPTERS.flatMap((c, ci) =>
  c.stages.map((name, si) => {
    const idx = ci * 3 + si;
    const boss = si === 2;
    const r = rng(idx * 7919 + 13);
    const rare = factionPool(c.f, 2).filter((t) => DEFS[t].rarity === (idx >= 12 ? "E" : "R") || DEFS[t].rarity === "R");
    return {
      id: `s${idx}`, idx, chapter: ci, name, faction: c.f,
      budget: Math.min(96, 34 + idx * 3 + (boss ? 4 : 0)),
      maxLevel: idx < 5 ? 1 : idx < 14 ? 2 : 3,
      level: (idx < 4 ? "easy" : idx < 14 ? "normal" : "hard") as Level,
      boss, gold: 60 + idx * 12 + (boss ? 60 : 0), xp: 60 + idx * 10 + (boss ? 40 : 0),
      first: boss ? { chest: (idx >= 12 ? "gold" : "silver") as ChestKind } : { card: rare[Math.floor(r() * rare.length)] },
    };
  }),
);
const stageUnlocked = (s: Stage) => s.idx === 0 || save.cleared[STAGES[s.idx - 1].id] !== undefined;

function stageArmy(s: Stage): Army {
  const r = rng(s.idx * 104729 + 7);
  const pool = factionPool(s.faction, s.maxLevel);
  const leaders = factionPool(s.faction, s.boss ? Math.min(4, s.maxLevel + 1) : Math.max(2, s.maxLevel)).filter(canLead).sort((a, b) => score(b) - score(a));
  const leader = s.boss ? leaders[0] : leaders[Math.min(leaders.length - 1, 1 + Math.floor(r() * 3))];
  const a = autoArmy({ name: FACTION_NAME[s.faction], pool, budget: s.budget - DEFS[leader].cost, leader, rnd: r });
  return a;
}

// ───────── 宝箱 ─────────
type ChestKind = "wood" | "silver" | "gold" | "faction";
const CHESTS: Record<ChestKind, { name: string; price: number; n: number; w: Record<Rarity, number>; min: Rarity; desc: string }> = {
  wood: { name: "木の宝箱", price: 120, n: 3, w: { C: 70, R: 25, E: 4.5, L: 0.5 }, min: "C", desc: "3 枚。手軽に戦力を補える" },
  silver: { name: "銀の宝箱", price: 360, n: 5, w: { C: 50, R: 37, E: 11, L: 2 }, min: "R", desc: "5 枚。レア以上が 1 枚確定" },
  gold: { name: "金の宝箱", price: 900, n: 6, w: { C: 28, R: 42, E: 24, L: 6 }, min: "E", desc: "6 枚。エピック以上が 1 枚確定" },
  faction: { name: "陣営の宝箱", price: 480, n: 5, w: { C: 48, R: 36, E: 13, L: 3 }, min: "R", desc: "選んだ陣営のカードだけが 5 枚" },
};
const RORDER: Rarity[] = ["C", "R", "E", "L"];

function drawChest(kind: ChestKind, faction?: Faction): string[] {
  const c = CHESTS[kind];
  const pool = CARD_IDS.filter((t) => !faction || DEFS[t].faction === faction);
  const byR = (r: Rarity) => pool.filter((t) => DEFS[t].rarity === r);
  const pick = (min: Rarity) => {
    const ok = RORDER.filter((r) => RORDER.indexOf(r) >= RORDER.indexOf(min) && byR(r).length);
    // 引き続けてもレジェンドが出ないときの天井
    if (save.pity >= 40 && byR("L").length) {
      save.pity = 0;
      const l = byR("L");
      return l[Math.floor(Math.random() * l.length)];
    }
    let tot = ok.reduce((s, r) => s + c.w[r], 0), x = Math.random() * tot;
    let r = ok[0];
    for (const k of ok) if ((x -= c.w[k]) <= 0) {
      r = k;
      break;
    }
    if (r === "L") save.pity = 0;
    else save.pity++;
    const list = byR(r);
    return list[Math.floor(Math.random() * list.length)];
  };
  const out: string[] = [];
  for (let i = 0; i < c.n; i++) out.push(pick(i === c.n - 1 ? c.min : "C"));
  return out.sort((a, b) => RORDER.indexOf(DEFS[a].rarity) - RORDER.indexOf(DEFS[b].rarity));
}

// ───────── 共通 ─────────
function topbar(title: string, back = true) {
  const need = xpNeed();
  return `<div class="mbar">
    ${back ? `<button class="mback" data-go="home" aria-label="戻る">‹</button>` : `<div class="mlogo">盤上戦記</div>`}
    <h2>${title}</h2>
    <div class="mstat rank" title="階級(勝つと上がり、指揮力が増える)"><b>${rankName()}</b><span class="xp"><i style="width:${(save.xp / need) * 100}%"></i></span></div>
    <div class="mstat cmd" title="指揮力: 部隊に使える合計コスト">指揮 <b>${command()}</b></div>
    <div class="mstat gold" title="金貨">${coin}${save.gold}</div>
    <div class="mstat shard" title="魂片: 余ったカードから。カードを作れる">${gem}${save.shards}</div>
  </div>`;
}

function bindCommon(el: HTMLElement) {
  for (const b of el.querySelectorAll<HTMLElement>("[data-go]"))
    b.addEventListener("click", () => {
      Snd.tick("click");
      go(b.dataset.go as Screen);
    });
}

type Screen = "home" | "campaign" | "versus" | "deck" | "codex" | "chest";
let screen: Screen = "home";

function go(s: Screen, arg?: unknown) {
  screen = s;
  const el = root();
  el.hidden = false;
  el.className = `meta-${s}`;
  $("result").hidden = true;
  if (s === "home") renderHome();
  else if (s === "campaign") renderCampaign(arg as number | undefined);
  else if (s === "versus") renderVersus();
  else if (s === "deck") renderDeck();
  else if (s === "codex") renderCodex();
  else if (s === "chest") renderChest();
  el.scrollTop = 0;
}

function activeDeck(): Army {
  return save.decks[save.active] ?? save.decks[0];
}

/** 部隊が今のコレクション・指揮力で使えるか。問題があれば理由。 */
function deckProblems(a: Army): string[] {
  const out: string[] = [];
  const cnt = new Map<string, number>();
  for (const t of [...armyCards(a), a.leader]) cnt.set(t, (cnt.get(t) ?? 0) + 1);
  for (const [t, n] of cnt) {
    if (n > owned(t)) out.push(`「${DEFS[t].name}」が足りない(${owned(t)}/${n})`);
    else if (n > MAX_COPIES + (t === a.leader ? 1 : 0)) out.push(`「${DEFS[t].name}」は ${MAX_COPIES} 枚まで`);
  }
  if (!canLead(a.leader)) out.push("将は Lv2 以上");
  if (totalCost(a) > command()) out.push(`コスト超過(${totalCost(a)}/${command()})`);
  if (!a.board.some((t) => t)) out.push("盤に駒が 1 体もいない");
  return out;
}

// ───────── ホーム ─────────
let dioramaKey = "";
function homeDiorama() {
  const me = activeDeck();
  const key = JSON.stringify(me);
  if (key === dioramaKey) return;
  dioramaKey = key;
  const next = STAGES.find((s) => stageUnlocked(s) && save.cleared[s.id] === undefined) ?? STAGES[STAGES.length - 1];
  api.showDiorama(me, stageArmy(next));
}

function renderHome() {
  homeDiorama();
  const ready = Date.now() >= save.freeAt;
  const d = activeDeck();
  const next = STAGES.find((s) => stageUnlocked(s) && save.cleared[s.id] === undefined);
  const total = CARD_IDS.length;
  root().innerHTML = `${topbar("", false)}
  <div class="home">
    <div class="home-hero">
      <div class="logo">盤上戦記</div>
      <p class="sub">机の上の小さな戦場。駒を集め、部隊を組み、敵の将を討て。</p>
    </div>
    <div class="home-grid">
      <button class="hbtn big h-camp" data-go="campaign"><span class="ic"><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 9l21 21M27 35l8-8M31 31l7 7"/><path d="M39 9 18 30M13 27l8 8M17 31l-7 7"/><path d="M9 9h5l16 16M9 9v5l16 16" stroke-width="1.6" opacity=".6"/><circle cx="39.5" cy="39.5" r="2" fill="currentColor"/><circle cx="8.5" cy="39.5" r="2" fill="currentColor"/></svg></span><b>遠征</b><small>${next ? `次: ${CHAPTERS[next.chapter].name} ・ ${next.name}` : "全土を制覇した！"}</small></button>
      <button class="hbtn h-vs" data-go="versus"><span class="ic"><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"><path d="M24 5 40 11V24Q40 37 24 43 8 37 8 24V11Z"/><path d="M27 12 17 27h7l-3 10 11-15h-7z" fill="currentColor" stroke-width="1.5"/></svg></span><b>対戦</b><small>好きな陣営と腕試し</small></button>
      <button class="hbtn h-deck" data-go="deck"><span class="ic"><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"><rect x="7" y="12" width="20" height="28" rx="3" transform="rotate(-12 17 26)" opacity=".55"/><rect x="20" y="8" width="20" height="28" rx="3" transform="rotate(10 30 22)" fill="currentColor" fill-opacity=".18"/><path d="M27 18l4 2-1 4" stroke-width="2.4" stroke-linecap="round"/></svg></span><b>部隊編成</b><small>${esc(d.name)} ・ ${totalCost(d)}/${command()}</small></button>
      <button class="hbtn h-codex" data-go="codex"><span class="ic"><svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"><path d="M24 13Q16 8 6 10V38Q16 36 24 40Q32 36 42 38V10Q32 8 24 13Z"/><path d="M24 13V40"/><path d="M11 17q6-1 9 1M11 23q6-1 9 1M28 18q3-2 9-1M28 24q3-2 9-1" stroke-width="2" stroke-linecap="round" opacity=".7"/></svg></span><b>図鑑</b><small>${ownedKinds()} / ${total} 種${Object.keys(save.fresh).length ? ` ・ <em>NEW ${Object.keys(save.fresh).length}</em>` : ""}</small></button>
      <button class="hbtn h-chest${ready ? " ready" : ""}" data-go="chest"><span class="ic">${chestSvg(ready ? "gold" : "wood", ready ? "peek" : "")}</span><b>宝箱</b><small>${ready ? "無料の宝箱が届いています！" : `次の無料まで ${fmtLeft(save.freeAt - Date.now())}`}</small></button>
    </div>
    <div class="home-foot">
      <div class="deckchip"><img src="${portrait(d.leader)}" alt=""><div><b>${esc(d.name)}</b><small>将: ${DEFS[d.leader].name}</small></div></div>
      <button class="ghost" id="hHelp">遊び方</button>
      <button class="ghost" id="hReset">記録を消す</button>
    </div>
    <p class="credit">ユニット・肖像画・効果音・音楽: <a href="https://www.wesnoth.org/" target="_blank" rel="noopener">Battle for Wesnoth</a>(GPL v2 以降)</p>
  </div>`;
  bindCommon(root());
  $("hHelp").addEventListener("click", () => api.openHelp());
  $("hReset").addEventListener("click", () => {
    if (!confirm("所持カード・部隊・進み具合をすべて消して最初からにしますか?")) return;
    resetSave();
    dioramaKey = "";
    go("home");
  });
}

function fmtLeft(ms: number) {
  const m = Math.max(0, Math.ceil(ms / 60000));
  return m >= 60 ? `${Math.floor(m / 60)} 時間 ${m % 60} 分` : `${m} 分`;
}

// ───────── 遠征 ─────────
function renderCampaign(focus?: number) {
  const nextIdx = STAGES.find((s) => stageUnlocked(s) && save.cleared[s.id] === undefined)?.idx ?? STAGES.length - 1;
  const ch = focus ?? STAGES[nextIdx].chapter;
  const stars = STAGES.reduce((s, x) => s + (save.cleared[x.id] ?? 0), 0);
  root().innerHTML = `${topbar(`遠征 <small>★ ${stars} / ${STAGES.length * 3}</small>`)}
  <div class="camp">
    <nav class="chapters">${CHAPTERS.map((c, i) => {
      const open = stageUnlocked(STAGES[i * 3]);
      const done = STAGES.slice(i * 3, i * 3 + 3).every((s) => save.cleared[s.id] !== undefined);
      return `<button class="chap f-${c.f}${i === ch ? " on" : ""}${open ? "" : " locked"}" data-ch="${i}" ${open ? "" : "disabled"}><span class="n">第${i + 1}章</span><b>${c.name}</b><small>${FACTION_NAME[c.f]}${done ? " ・ 制覇" : ""}</small></button>`;
    }).join("")}</nav>
    <div class="stages">${STAGES.filter((s) => s.chapter === ch).map((s) => {
      const open = stageUnlocked(s);
      const got = save.cleared[s.id];
      const L = stageArmy(s);
      return `<button class="stage f-${s.faction}${s.boss ? " boss" : ""}${open ? "" : " locked"}" data-st="${s.idx}" ${open ? "" : "disabled"}>
        <img src="${portrait(L.leader)}" alt="">
        <div class="sinfo"><span class="sn">${s.chapter + 1}-${(s.idx % 3) + 1}${s.boss ? " ・ 決戦" : ""}</span><b>${s.name}</b>
        <small>敵将 ${DEFS[L.leader].name} ・ 兵力 ${totalCost(L)} ・ ${LV_NAME[s.level]}</small>
        <span class="stars">${[1, 2, 3].map((k) => `<i class="${got !== undefined && got >= k ? "on" : ""}">★</i>`).join("")}</span></div>
        <div class="reward">${got === undefined ? firstRewardHtml(s) : `<span class="g">${coin}${s.gold}</span>`}</div>
      </button>`;
    }).join("")}</div>
  </div>`;
  bindCommon(root());
  for (const b of root().querySelectorAll<HTMLElement>("[data-ch]")) b.addEventListener("click", () => (Snd.tick("click"), renderCampaign(+b.dataset.ch!)));
  for (const b of root().querySelectorAll<HTMLElement>("[data-st]")) b.addEventListener("click", () => (Snd.tick("click"), stageModal(STAGES[+b.dataset.st!])));
}

const LV_NAME: Record<Level, string> = { easy: "やさしい", normal: "ふつう", hard: "つよい" };

function firstRewardHtml(s: Stage) {
  if (s.first.card) return `<span class="fr">初回 ${cardHtml(s.first.card, { small: true, noCost: true })}</span>`;
  return `<span class="fr">初回 <span class="mchest">${chestSvg(s.first.chest!)}</span>${CHESTS[s.first.chest!].name}</span>`;
}

function modal(html: string, cls = ""): HTMLElement {
  const m = document.createElement("div");
  m.className = `mmodal ${cls}`;
  m.innerHTML = `<div class="mbox">${html}<button class="close" aria-label="閉じる">×</button></div>`;
  document.body.appendChild(m);
  const close = () => m.remove();
  m.querySelector(".close")!.addEventListener("click", close);
  m.addEventListener("click", (e) => e.target === m && close());
  return m;
}

function armyPreview(a: Army, side: Side = 1) {
  const rows = side === 1 ? [a.board.slice(0, 5), a.board.slice(5)] : [a.board.slice(5), a.board.slice(0, 5)];
  const cell = (t: string | null, i: number, r: number) => {
    const idx = side === 1 ? r * 5 + i : (1 - r) * 5 + i;
    const lt = idx === a.leaderAt ? a.leader : t;
    return `<div class="pv${idx === a.leaderAt ? " ldr" : ""}">${lt ? `<img src="${portrait(lt)}" alt="${DEFS[lt].name}" title="${DEFS[lt].name}">` : ""}</div>`;
  };
  return `<div class="armypv">${rows.map((row, r) => row.map((t, i) => cell(t, i, r)).join("")).join("")}</div>${a.hand.length ? `<div class="pvhand">控え: ${a.hand.map((t) => DEFS[t].name).join("・")}</div>` : ""}`;
}

function stageModal(s: Stage) {
  const foe = stageArmy(s);
  const me = activeDeck();
  const probs = deckProblems(me);
  const m = modal(`<div class="stagehead f-${s.faction}"><img src="${portrait(foe.leader)}" alt=""><div><span class="sn">第${s.chapter + 1}章 ${CHAPTERS[s.chapter].name}</span><h3>${s.name}</h3>
    <p>敵将 <b>${DEFS[foe.leader].name}</b> 率いる${FACTION_NAME[s.faction]}。難しさ: ${LV_NAME[s.level]}</p></div></div>
    <div class="two"><div><h4>敵の布陣</h4>${armyPreview(foe, 1)}</div>
    <div><h4>報酬</h4><ul class="rw"><li>${coin} 金貨 ${s.gold}</li><li>経験 ${s.xp}</li>${save.cleared[s.id] === undefined ? `<li class="first">${firstRewardHtml(s)}</li>` : ""}</ul>
    <h4>星の条件</h4><ul class="cond"><li>★ 勝利</li><li>★ 「待った」を使わない</li><li>★ 失う味方 2 体以下</li></ul></div></div>
    <div class="mydeck"><span>出陣する部隊: <b>${esc(me.name)}</b> (${totalCost(me)}/${command()})</span>${probs.length ? `<em class="warn">${probs.join(" / ")}</em>` : ""}
    <button class="ghost" data-go2="deck">編成する</button></div>
    <button class="big go"${probs.length ? " disabled" : ""}>出陣する</button>`, "m-stage");
  m.querySelector("[data-go2]")!.addEventListener("click", () => (m.remove(), go("deck")));
  m.querySelector(".go")!.addEventListener("click", () => {
    m.remove();
    launch({ me, foe, level: s.level, music: CHAPTERS[s.chapter].music, title: `${s.chapter + 1}-${(s.idx % 3) + 1} ${s.name}` }, (r) => stageResult(s, r));
  });
}

type Res = Parameters<BattleCfg["onEnd"]>[0];

async function launch(c: Omit<BattleCfg, "onEnd">, after: (r: Res) => void) {
  await Snd.unlockAudio();
  Snd.sfx("chest", 0.6);
  root().hidden = true;
  const ld = $("loading");
  ld.classList.remove("out");
  $("loadText").textContent = "駒を並べています…";
  await api.startBattle({ ...c, onEnd: after }, (k) => ($("loadBar").style.width = `${Math.round(k * 100)}%`));
  ld.classList.add("out");
}

function stageResult(s: Stage, r: Res) {
  const win = r.winner === 0;
  const lines: string[] = [];
  let stars = 0;
  const firstClear = win && save.cleared[s.id] === undefined;
  let chest: ChestKind | null = null;
  if (win) {
    stars = 1 + (r.undos === 0 ? 1 : 0) + (r.kills[1] <= 2 ? 1 : 0);
    save.cleared[s.id] = Math.max(save.cleared[s.id] ?? 0, stars);
    save.gold += s.gold;
    save.wins++;
    lines.push(`<li>${coin} 金貨 +${s.gold}</li>`);
    if (firstClear && s.first.card) {
      const sh = grant(s.first.card);
      lines.push(`<li class="card">${cardHtml(s.first.card, { small: true })}<span>「${DEFS[s.first.card].name}」が仲間になった！${sh ? `(魂片 +${sh})` : ""}</span></li>`);
    }
    if (firstClear && s.first.chest) chest = s.first.chest;
  } else save.losses++;
  const xp = win ? s.xp : Math.round(s.xp / 4);
  const up = addXp(xp);
  lines.push(`<li>経験 +${xp}${up ? ` <b class="up">階級が上がった！ 指揮力 ${command()}</b>` : ""}</li>`);
  persist();
  showResult({
    win, draw: r.winner === -1, r, stars, lines,
    buttons: [
      ...(chest ? [{ label: `${CHESTS[chest].name}を開ける`, cls: "big", fn: () => openChest(chest!, undefined, true) }] : []),
      ...(win && STAGES[s.idx + 1] ? [{ label: "次の戦いへ", cls: chest ? "ghost" : "big", fn: () => (go("campaign", STAGES[s.idx + 1].chapter), stageModal(STAGES[s.idx + 1])) }] : []),
      ...(!win ? [{ label: "もう一度", cls: "big", fn: () => (go("campaign", s.chapter), stageModal(s)) }] : []),
      { label: "遠征の地図へ", cls: "ghost", fn: () => go("campaign", s.chapter) },
    ],
  });
}

function showResult(o: { win: boolean; draw: boolean; r: Res; stars: number; lines: string[]; buttons: { label: string; cls: string; fn: () => void }[] }) {
  const box = $("result");
  const t = o.draw ? "引き分け" : o.win ? "勝利" : "敗北";
  box.innerHTML = `<div class="result-box">
    <div class="result-title${o.win ? "" : " lose"}">${t}</div>
    ${o.win ? `<div class="rstars">${[1, 2, 3].map((k, i) => `<i class="${o.stars >= k ? "on" : ""}" style="animation-delay:${0.3 + i * 0.25}s">★</i>`).join("")}</div>` : ""}
    <dl class="rstats"><dt>手数</dt><dd>${o.r.ply} 手</dd><dt>倒した敵</dt><dd>${o.r.kills[0]} 体</dd><dt>失った味方</dt><dd>${o.r.kills[1]} 体</dd><dt>待った</dt><dd>${o.r.undos} 回</dd></dl>
    <ul class="rewards">${o.lines.join("")}</ul>
    <div class="title-btns">${o.buttons.map((b, i) => `<button class="${b.cls}" data-i="${i}">${b.label}</button>`).join("")}</div>
  </div>`;
  box.hidden = false;
  for (const b of box.querySelectorAll<HTMLElement>("[data-i]"))
    b.addEventListener("click", () => {
      Snd.tick("click");
      box.hidden = true;
      Snd.playMusic("title");
      o.buttons[+b.dataset.i!].fn();
    });
}

// ───────── 対戦 ─────────
let vsFaction: Faction = "undead";
function renderVersus() {
  const me = activeDeck();
  const probs = deckProblems(me);
  root().innerHTML = `${topbar("対戦")}
  <div class="versus">
    <h3>相手の陣営</h3>
    <div class="facgrid">${FACTIONS.map((f) => `<button class="fac f-${f}${f === vsFaction ? " on" : ""}" data-f="${f}"><img src="${portrait(topLeader(f))}" alt=""><b>${FACTION_NAME[f]}</b><small>${factionPool(f, 5).length} 種</small></button>`).join("")}</div>
    <h3>強さ</h3>
    <div class="seg" id="vsLevel">${(["easy", "normal", "hard"] as Level[]).map((l) => `<button data-v="${l}" aria-checked="${save.level === l}">${LV_NAME[l]}</button>`).join("")}</div>
    <p class="note">相手はあなたの部隊と同じくらいの兵力(${totalCost(me)})で、その陣営のカードから組まれます。勝つと金貨と経験がもらえます。</p>
    <div class="mydeck"><span>出陣する部隊: <b>${esc(me.name)}</b> (${totalCost(me)}/${command()})</span>${probs.length ? `<em class="warn">${probs.join(" / ")}</em>` : ""}<button class="ghost" data-go="deck">編成する</button></div>
    <button class="big" id="vsGo"${probs.length ? " disabled" : ""}>対戦開始</button>
  </div>`;
  bindCommon(root());
  for (const b of root().querySelectorAll<HTMLElement>("[data-f]")) b.addEventListener("click", () => ((vsFaction = b.dataset.f as Faction), Snd.tick("click"), renderVersus()));
  for (const b of root().querySelectorAll<HTMLElement>("#vsLevel button")) b.addEventListener("click", () => ((save.level = b.dataset.v as Level), persist(), Snd.tick("click"), renderVersus()));
  $("vsGo").addEventListener("click", () => {
    const budget = Math.max(30, totalCost(me));
    const pool = factionPool(vsFaction, 3);
    const leaders = pool.filter(canLead).sort((a, b) => score(b) - score(a));
    const leader = leaders[Math.min(leaders.length - 1, Math.floor(Math.random() * 4) + (budget < 50 ? 2 : 0))];
    const foe = autoArmy({ name: FACTION_NAME[vsFaction], pool, budget: budget - DEFS[leader].cost, leader });
    const lv = save.level;
    launch({ me, foe, level: lv, music: ["battle1", "battle2", "battle3"][Math.floor(Math.random() * 3)] }, (r) => {
      const win = r.winner === 0;
      const gold = win ? { easy: 40, normal: 80, hard: 140 }[lv] : 10;
      const xp = win ? { easy: 40, normal: 80, hard: 130 }[lv] : 15;
      save.gold += gold;
      if (win) save.wins++;
      else save.losses++;
      const up = addXp(xp);
      persist();
      showResult({
        win, draw: r.winner === -1, r, stars: win ? 1 : 0,
        lines: [`<li>${coin} 金貨 +${gold}</li>`, `<li>経験 +${xp}${up ? ` <b class="up">階級が上がった！ 指揮力 ${command()}</b>` : ""}</li>`],
        buttons: [{ label: "もう一度", cls: "big", fn: () => (go("versus"), $("vsGo").click()) }, { label: "ホームへ", cls: "ghost", fn: () => go("home") }],
      });
    });
  });
}

function topLeader(f: Faction) {
  return factionPool(f, 3).filter(canLead).sort((a, b) => score(b) - score(a))[0];
}

// ───────── 部隊編成 ─────────
type Slot = { k: "board"; i: number } | { k: "hand"; i: number };
let dsel: Slot | null = null;
const filt = { f: "all" as Faction | "all", r: "all" as Rarity | "all", lv: -1, q: "", sort: "cost" as "cost" | "atk" | "hp" | "name", ownedOnly: true };

function slotCard(a: Army, s: Slot): string | null {
  if (s.k === "hand") return a.hand[s.i] ?? null;
  return s.i === a.leaderAt ? a.leader : a.board[s.i];
}

function usedCount(a: Army, t: string) {
  return [...armyCards(a), a.leader].filter((x) => x === t).length;
}

function renderDeck() {
  const a = activeDeck();
  const cost = totalCost(a);
  const cmd = command();
  const probs = deckProblems(a);
  const slotHtml = (s: Slot) => {
    const t = slotCard(a, s);
    const isL = s.k === "board" && s.i === a.leaderAt;
    const on = dsel && dsel.k === s.k && dsel.i === s.i;
    const ok = !t || usedCount(a, t) <= owned(t);
    return `<div class="dslot${isL ? " ldr" : ""}${on ? " sel" : ""}${t ? "" : " empty"}${ok ? "" : " bad"}" data-k="${s.k}" data-i="${s.i}">${t ? cardHtml(t, { small: true }) : `<span class="ph">${s.k === "hand" ? "控え" : prefersBackSlot(s.i) ? "後衛" : "前衛"}</span>`}${isL ? `<span class="crown">将</span>` : ""}${t && !isL ? `<button class="rm" data-rm="${s.k}:${s.i}" aria-label="外す">×</button>` : ""}</div>`;
  };
  const list = collectionList();
  root().innerHTML = `${topbar("部隊編成")}
  <div class="deckb">
    <div class="dleft">
      <div class="dtabs">${save.decks.map((d, i) => `<button class="${i === save.active ? "on" : ""}" data-deck="${i}">${esc(d.name)}</button>`).join("")}${save.decks.length < 6 ? `<button class="add" id="dNew">＋ 新しい部隊</button>` : ""}</div>
      <div class="dhead"><input id="dName" value="${esc(a.name)}" maxlength="12" aria-label="部隊の名前">
        <div class="costbar${cost > cmd ? " over" : ""}"><i style="width:${Math.min(100, (cost / cmd) * 100)}%"></i><span>コスト ${cost} / 指揮力 ${cmd}</span></div></div>
      <div class="dboard"><div class="rowlbl">前の段</div>${[5, 6, 7, 8, 9].map((i) => slotHtml({ k: "board", i })).join("")}
        <div class="rowlbl">奥の段</div>${[0, 1, 2, 3, 4].map((i) => slotHtml({ k: "board", i })).join("")}</div>
      <div class="dhand"><div class="rowlbl">控え</div>${Array.from({ length: HAND_SLOTS }, (_, i) => slotHtml({ k: "hand", i })).join("")}</div>
      <p class="dtip">${dsel ? "もう 1 か所を押すと入れ替え。右のカードを押すとここに置く。" : "マスを押して選ぶ → 別のマスで入れ替え、カードを押して配置。将のマスを選んで Lv2 以上のカードを押すと将を交代。"}</p>
      ${probs.length ? `<p class="warn">${probs.join("<br>")}</p>` : `<p class="okmsg">出陣できます</p>`}
      <div class="dbtns"><button class="ghost" id="dAuto">おまかせ編成</button><button class="ghost" id="dClear">空にする</button>${save.decks.length > 1 ? `<button class="ghost warnb" id="dDel">この部隊を消す</button>` : ""}</div>
    </div>
    <div class="dright">
      ${filterBar()}
      <div class="cgrid">${list.map((t) => {
        const n = owned(t);
        const left = n - usedCount(a, t);
        return `<button class="cpick${left <= 0 ? " used" : ""}" data-t="${t}">${cardHtml(t, { count: n, small: true, isNew: !!save.fresh[t] })}<span class="left">${n ? `残り ${Math.max(0, left)}` : "未所持"}</span></button>`;
      }).join("") || `<p class="empty">条件に合うカードがありません</p>`}</div>
    </div>
  </div>`;
  bindCommon(root());
  bindFilters(renderDeck);
  for (const b of root().querySelectorAll<HTMLElement>("[data-deck]")) b.addEventListener("click", () => ((save.active = +b.dataset.deck!), (dsel = null), persist(), Snd.tick("click"), renderDeck()));
  $("dNew")?.addEventListener("click", () => {
    const pool = CARD_IDS.filter((t) => owned(t));
    const L = pool.filter(canLead).sort((x, y) => score(y) - score(x))[0] ?? "lieutenant";
    save.decks.push({ name: `部隊 ${save.decks.length + 1}`, leader: L, leaderAt: 2, board: Array(10).fill(null), hand: [] });
    save.active = save.decks.length - 1;
    persist();
    renderDeck();
  });
  $("dDel")?.addEventListener("click", () => {
    if (!confirm(`「${a.name}」を消しますか?`)) return;
    save.decks.splice(save.active, 1);
    save.active = 0;
    persist();
    renderDeck();
  });
  $("dName").addEventListener("change", (e) => {
    a.name = (e.target as HTMLInputElement).value.trim() || "部隊";
    persist();
    renderDeck();
  });
  $("dAuto").addEventListener("click", () => {
    const pool = CARD_IDS.filter((t) => owned(t));
    const L = canLead(a.leader) && owned(a.leader) ? a.leader : pool.filter(canLead).sort((x, y) => score(y) - score(x))[0];
    const b = autoArmy({ name: a.name, pool, budget: cmd - DEFS[L].cost, leader: L, units: 11, limit: (t) => owned(t) - (t === L ? 1 : 0) });
    Object.assign(a, b);
    persist();
    Snd.sfx("gold", 0.6);
    renderDeck();
  });
  $("dClear").addEventListener("click", () => {
    a.board = Array(10).fill(null);
    a.hand = [];
    persist();
    renderDeck();
  });
  for (const el of root().querySelectorAll<HTMLElement>(".dslot"))
    el.addEventListener("click", (e) => {
      const rm = (e.target as HTMLElement).closest("[data-rm]") as HTMLElement | null;
      const s: Slot = { k: el.dataset.k as "board" | "hand", i: +el.dataset.i! };
      if (rm) {
        setSlot(a, s, null);
        dsel = null;
      } else if (dsel && (dsel.k !== s.k || dsel.i !== s.i)) {
        swapSlots(a, dsel, s);
        dsel = null;
      } else dsel = dsel ? null : s;
      Snd.tick("click");
      persist();
      renderDeck();
    });
  for (const el of root().querySelectorAll<HTMLElement>(".cpick"))
    el.addEventListener("click", () => {
      const t = el.dataset.t!;
      if (save.fresh[t]) delete save.fresh[t];
      if (!owned(t)) return void cardDetail(t);
      const target = dsel ?? firstEmpty(a, t);
      if (target && target.k === "board" && target.i === a.leaderAt) {
        if (!canLead(t)) return void (Snd.tick("deny"), flash("将にできるのは Lv2 以上のカード"));
        if (usedCount(a, t) >= owned(t) && a.leader !== t) return void (Snd.tick("deny"), flash("もう残っていない"));
        a.leader = t;
      } else {
        if (usedCount(a, t) >= owned(t)) return void (Snd.tick("deny"), flash("もう残っていない"));
        if (usedCount(a, t) >= MAX_COPIES) return void (Snd.tick("deny"), flash(`同じカードは ${MAX_COPIES} 枚まで`));
        if (!target) return void (Snd.tick("deny"), flash("空いているマスがない"));
        setSlot(a, target, t);
      }
      dsel = null;
      Snd.tick("place");
      persist();
      renderDeck();
    });
  for (const el of root().querySelectorAll<HTMLElement>(".cpick")) el.addEventListener("contextmenu", (e) => (e.preventDefault(), cardDetail(el.dataset.t!)));
}

function prefersBackSlot(i: number) {
  return i < 5;
}

function setSlot(a: Army, s: Slot, t: string | null) {
  if (s.k === "hand") {
    if (t) a.hand[s.i] = t;
    else a.hand.splice(s.i, 1);
    a.hand = a.hand.filter(Boolean);
  } else if (s.i !== a.leaderAt) a.board[s.i] = t;
}

function swapSlots(a: Army, x: Slot, y: Slot) {
  const tx = slotCard(a, x), ty = slotCard(a, y);
  // 将の位置を動かす
  if (x.k === "board" && y.k === "board" && (x.i === a.leaderAt || y.i === a.leaderAt)) {
    const other = x.i === a.leaderAt ? y.i : x.i;
    const was = a.leaderAt;
    a.board[was] = a.board[other];
    a.board[other] = null;
    a.leaderAt = other;
    return;
  }
  if ((x.k === "board" && x.i === a.leaderAt) || (y.k === "board" && y.i === a.leaderAt)) return;
  setSlot(a, x, ty);
  setSlot(a, y, tx);
}

function firstEmpty(a: Army, t: string): Slot | null {
  const back = prefersBack(t);
  const order = back ? [1, 3, 0, 4, 2, 6, 8, 5, 9, 7] : [7, 6, 8, 5, 9, 1, 3, 0, 4, 2];
  for (const i of order) if (i !== a.leaderAt && !a.board[i]) return { k: "board", i };
  if (a.hand.length < HAND_SLOTS) return { k: "hand", i: a.hand.length };
  return null;
}

let flashTimer = 0;
function flash(msg: string) {
  let el = document.getElementById("mflash");
  if (!el) {
    el = document.createElement("div");
    el.id = "mflash";
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.className = "show";
  clearTimeout(flashTimer);
  flashTimer = window.setTimeout(() => (el!.className = ""), 1600);
}

function filterBar() {
  return `<div class="filters">
    <select id="fF" aria-label="陣営"><option value="all">すべての陣営</option>${FACTIONS.map((f) => `<option value="${f}"${filt.f === f ? " selected" : ""}>${FACTION_NAME[f]}</option>`).join("")}</select>
    <select id="fR" aria-label="レア度"><option value="all">すべてのレア度</option>${RORDER.map((r) => `<option value="${r}"${filt.r === r ? " selected" : ""}>${RARITY_NAME[r]}</option>`).join("")}</select>
    <select id="fL" aria-label="レベル"><option value="-1">全レベル</option>${[0, 1, 2, 3, 4].map((l) => `<option value="${l}"${filt.lv === l ? " selected" : ""}>Lv${l}${l === 4 ? "+" : ""}</option>`).join("")}</select>
    <select id="fS" aria-label="並び順">${(["cost", "atk", "hp", "name"] as const).map((k) => `<option value="${k}"${filt.sort === k ? " selected" : ""}>${{ cost: "コスト順", atk: "攻撃順", hp: "体力順", name: "名前順" }[k]}</option>`).join("")}</select>
    <input id="fQ" type="search" placeholder="名前・能力で探す" value="${esc(filt.q)}">
    <label class="chk"><input type="checkbox" id="fO"${filt.ownedOnly ? " checked" : ""}>所持のみ</label>
  </div>`;
}

function bindFilters(rerender: () => void) {
  const on = (id: string, fn: (v: string, el: HTMLInputElement) => void, ev = "change") =>
    $(id).addEventListener(ev, (e) => {
      fn((e.target as HTMLInputElement).value, e.target as HTMLInputElement);
      rerender();
    });
  on("fF", (v) => (filt.f = v as Faction | "all"));
  on("fR", (v) => (filt.r = v as Rarity | "all"));
  on("fL", (v) => (filt.lv = +v));
  on("fS", (v) => (filt.sort = v as typeof filt.sort));
  on("fO", (_v, el) => (filt.ownedOnly = el.checked));
  let qt = 0;
  $("fQ").addEventListener("input", (e) => {
    clearTimeout(qt);
    qt = window.setTimeout(() => {
      filt.q = (e.target as HTMLInputElement).value;
      rerender();
      const q = $("fQ") as HTMLInputElement;
      q.focus();
      q.setSelectionRange(q.value.length, q.value.length);
    }, 250);
  });
}

function collectionList(): string[] {
  const q = filt.q.trim().toLowerCase();
  const list = CARD_IDS.filter((t) => {
    const d = DEFS[t];
    if (filt.ownedOnly && !owned(t)) return false;
    if (filt.f !== "all" && d.faction !== filt.f) return false;
    if (filt.r !== "all" && d.rarity !== filt.r) return false;
    if (filt.lv >= 0 && (filt.lv === 4 ? d.level < 4 : d.level !== filt.lv)) return false;
    if (q) {
      const hay = [d.name, d.en, d.title, ...abilityItems(d)].join(" ").toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  const key: Record<typeof filt.sort, (t: string) => number | string> = {
    cost: (t) => DEFS[t].cost, atk: (t) => -mainAtk(t), hp: (t) => -DEFS[t].hp, name: (t) => DEFS[t].name,
  };
  const k = key[filt.sort];
  return list.sort((a, b) => {
    const x = k(a), y = k(b);
    if (x !== y) return x < y ? -1 : 1;
    return FACTIONS.indexOf(DEFS[a].faction) - FACTIONS.indexOf(DEFS[b].faction) || DEFS[a].cost - DEFS[b].cost || (a < b ? -1 : 1);
  });
}

// ───────── 図鑑 ─────────
function renderCodex() {
  const saved = filt.ownedOnly;
  filt.ownedOnly = codexOwnedOnly;
  const list = collectionList();
  filt.ownedOnly = saved;
  const perF = FACTIONS.map((f) => {
    const all = CARD_IDS.filter((t) => DEFS[t].faction === f);
    return { f, n: all.filter((t) => owned(t)).length, of: all.length };
  });
  root().innerHTML = `${topbar(`図鑑 <small>${ownedKinds()} / ${CARD_IDS.length} 種</small>`)}
  <div class="codex">
    <div class="facprog">${perF.map((p) => `<button class="fp f-${p.f}${filt.f === p.f ? " on" : ""}" data-fp="${p.f}"><b>${FACTION_NAME[p.f]}</b><span class="bar"><i style="width:${(p.n / p.of) * 100}%"></i></span><small>${p.n}/${p.of}</small></button>`).join("")}</div>
    ${filterBar().replace(`id="fO"${filt.ownedOnly ? " checked" : ""}`, `id="fO"${codexOwnedOnly ? " checked" : ""}`)}
    <div class="cgrid codexgrid">${list.map((t) => `<button class="cpick" data-t="${t}">${cardHtml(t, { count: owned(t), small: true, isNew: !!save.fresh[t] })}</button>`).join("") || `<p class="empty">条件に合うカードがありません</p>`}</div>
  </div>`;
  bindCommon(root());
  bindFilters(renderCodex);
  $("fO").addEventListener("change", (e) => ((codexOwnedOnly = (e.target as HTMLInputElement).checked), (filt.ownedOnly = saved)), { capture: true });
  for (const b of root().querySelectorAll<HTMLElement>("[data-fp]")) b.addEventListener("click", () => ((filt.f = filt.f === b.dataset.fp ? "all" : (b.dataset.fp as Faction)), renderCodex()));
  for (const b of root().querySelectorAll<HTMLElement>(".cpick")) b.addEventListener("click", () => cardDetail(b.dataset.t!));
}
let codexOwnedOnly = false;

function evoTree(t: string): string {
  const d = DEFS[t];
  const node = (x: string, cur = false) => `<button class="evo${cur ? " cur" : ""}${owned(x) ? "" : " un"}" data-evo="${x}"><img src="${portrait(x)}" alt=""><span>${owned(x) ? DEFS[x].name : "？？？"}</span><small>Lv${DEFS[x].level}</small></button>`;
  const from = (d.from ?? []).filter((x) => DEFS[x]);
  return `<div class="evotree">${from.length ? `<div class="col">${from.map((x) => node(x)).join("")}</div><span class="arr">›</span>` : ""}<div class="col">${node(t, true)}</div>${d.promo.length ? `<span class="arr">›</span><div class="col">${d.promo.map((x) => node(x)).join("")}</div>` : ""}</div>`;
}

function cardDetail(t: string) {
  const d = DEFS[t];
  const n = owned(t);
  if (save.fresh[t]) {
    delete save.fresh[t];
    persist();
  }
  const craft = SHARD_COST[d.rarity];
  const m = modal(`<div class="detail">
    <div class="dl">${cardHtml(t, { count: n })}
      <div class="own">${n ? `所持 ${n} 枚` : "未所持"}</div>
      ${n < MAX_COPIES ? `<button class="craft" ${save.shards >= craft ? "" : "disabled"}>${gem}${craft} で作る</button>` : `<div class="own max">上限まで所持</div>`}
    </div>
    <div class="dr">
      <div class="ribbon">${FACTION_NAME[d.faction]} · ${RARITY_NAME[d.rarity]} · Lv${d.level} · コスト ${d.cost}</div>
      <h3>${d.name}<small>${d.en}${d.title ? ` ・ ${d.title}` : ""}</small></h3>
      <div class="stats"><span class="hpv">体力 <b>${d.hp}</b></span>${resChips(d) ? `<span class="reslist">${resChips(d)}</span>` : ""}${attackLine(d, "melee")}${attackLine(d, "ranged")}</div>
      <div class="body"><ul class="abil">${abilityItems(d).join("") || `<li class="none">特別な能力はない</li>`}</ul>
      <div class="pattern-wrap">${patternHtml(t)}<div class="legend"><i class="lg mv"></i>移動 <i class="lg at"></i>近接 <i class="lg rg"></i>遠隔</div></div></div>
      ${d.desc ? `<p class="desc">${esc(d.desc).replace(/\n+/g, "<br>")}</p>` : ""}
      <h4>系統</h4>${evoTree(t)}
    </div></div>`, "detailm");
  m.querySelector(".craft")?.addEventListener("click", () => {
    if (save.shards < craft) return;
    save.shards -= craft;
    grant(t);
    persist();
    Snd.sfx("gold", 0.8);
    m.remove();
    cardDetail(t);
    if (screen === "codex") renderCodex();
    else if (screen === "deck") renderDeck();
  });
  for (const b of m.querySelectorAll<HTMLElement>("[data-evo]"))
    b.addEventListener("click", () => {
      if (b.dataset.evo === t) return;
      m.remove();
      cardDetail(b.dataset.evo!);
    });
}

// ───────── 宝箱 ─────────
let chestFaction: Faction = "kingdom";
let chestTimer = 0;
function oddsHtml(c: (typeof CHESTS)[ChestKind]) {
  const tot = Object.values(c.w).reduce((a, b) => a + b);
  const pct = (r: Rarity) => (c.w[r] / tot) * 100;
  return `<div class="oddbar">${RORDER.map((r) => `<i class="r-${r}" style="flex:${pct(r)}"></i>`).join("")}</div>
    <div class="odds">${RORDER.map((r) => `<span class="r-${r}"><em></em>${RARITY_NAME[r]} ${pct(r).toFixed(r === "L" ? 1 : 0)}%</span>`).join("")}</div>`;
}
function renderChest() {
  const ready = Date.now() >= save.freeAt;
  const pityLeft = Math.max(1, 40 - save.pity);
  root().innerHTML = `${topbar("宝箱")}
  <div class="shop">
    <div class="pity"><span>レジェンド確定まで あと <b>${pityLeft}</b> 枚</span><div class="pbar"><i style="width:${(save.pity / 40) * 100}%"></i></div><small>40 枚続けてレジェンドが出なかったら、次は必ずレジェンド</small></div>
    <div class="chestcard free${ready ? " ready" : ""}">
      <div class="cart idle-float">${chestSvg("free", ready ? "peek" : "")}</div>
      <b>無料の宝箱</b><small>${CHESTS.wood.n} 枚。4 時間ごとに届く</small>
      <div class="freeleft" id="cLeft">${ready ? "受け取れます！" : `あと ${fmtLeft(save.freeAt - Date.now())}`}</div>
      <button class="buy free" id="cFree"${ready ? "" : " disabled"}>${ready ? "無料で開ける" : "準備中"}</button>
    </div>
    ${(Object.keys(CHESTS) as ChestKind[]).map((k) => {
      const c = CHESTS[k];
      return `<div class="chestcard c-${k}">
        ${k === "gold" ? `<span class="cribbon">おすすめ</span>` : ""}
        <div class="cart idle-float">${chestSvg(k)}</div>
        <b>${c.name}</b><small>${c.desc}</small>
        ${k === "faction" ? `<div class="facpick">${FACTIONS.map((f) => `<button class="f-${f}${f === chestFaction ? " on" : ""}" data-cf="${f}" title="${FACTION_NAME[f]}"><img src="${portrait(topLeader(f))}" alt="${FACTION_NAME[f]}"></button>`).join("")}</div><div class="facname">${FACTION_NAME[chestFaction]}</div>` : ""}
        ${oddsHtml(c)}
        <button class="buy" data-buy="${k}"${save.gold >= c.price ? "" : " disabled"}>${coin}${c.price}</button>
      </div>`;
    }).join("")}
    <p class="note">同じカードを ${MAX_COPIES} 枚より多く引くと魂片 ${gem} に変わります(コモン 5・レア 20・エピック 80・レジェンド 300)。魂片は図鑑で好きなカードを作るのに使えます。</p>
  </div>`;
  bindCommon(root());
  for (const b of root().querySelectorAll<HTMLElement>("[data-cf]"))
    b.addEventListener("click", () => {
      chestFaction = b.dataset.cf as Faction;
      Snd.tick("click");
      renderChest();
    });
  $("cFree").addEventListener("click", () => {
    if (Date.now() < save.freeAt) return;
    save.freeAt = Date.now() + FREE_MS;
    persist();
    openChest("wood", undefined, false, true);
  });
  for (const b of root().querySelectorAll<HTMLElement>("[data-buy]"))
    b.addEventListener("click", () => buyChest(b.dataset.buy as ChestKind));
  clearInterval(chestTimer);
  if (!ready)
    chestTimer = window.setInterval(() => {
      const el = document.getElementById("cLeft");
      if (!el || screen !== "chest") return clearInterval(chestTimer);
      if (Date.now() >= save.freeAt) return renderChest();
      el.textContent = `あと ${fmtLeft(save.freeAt - Date.now())}`;
    }, 15000);
}

function buyChest(k: ChestKind) {
  if (save.gold < CHESTS[k].price) return;
  save.gold -= CHESTS[k].price;
  persist();
  void openChest(k, k === "faction" ? chestFaction : undefined);
}

/** 宝箱を開ける(演出は gacha.ts)。 */
async function openChest(kind: ChestKind, faction?: Faction, fromResult = false, free = false) {
  const cards = drawChest(kind, faction);
  const pulls = cards.map((t) => ({ t, isNew: owned(t) === 0, sh: grant(t) }));
  save.opened++;
  persist();
  const c = CHESTS[kind];
  const look: ChestLook = free ? "free" : kind;
  const canAgain = !fromResult && !free && save.gold >= c.price;
  await playGacha({
    look,
    title: free ? "無料の宝箱" : c.name,
    sub: faction ? FACTION_NAME[faction] : free ? "4 時間ごとの贈り物" : "宝箱",
    pulls,
    doneLabel: fromResult ? "続ける" : "閉じる",
    again: canAgain ? { label: `もう一度 ${coin}${c.price}`, run: () => buyChest(kind) } : undefined,
    onClose: () => {
      if (fromResult) go("campaign");
      else go(screen === "chest" ? "chest" : "home");
    },
  });
}

// ───────── 起動 ─────────
export async function init(a: Api, onProgress?: (k: number) => void) {
  api = a;
  onProgress?.(0.3);
  // 初回は歓迎の宝箱
  if (!save.opened && !save.wins && !save.losses) save.freeAt = 0;
  go("home");
  onProgress?.(1);
}

// 開発用: 全カード入手(?debug&all)
if (new URLSearchParams(location.search).has("all")) {
  for (const t of CARD_IDS) save.coll[t] = Math.max(save.coll[t] ?? 0, MAX_COPIES);
  save.gold = Math.max(save.gold, 99999);
  save.rank = Math.max(save.rank, 20);
}
