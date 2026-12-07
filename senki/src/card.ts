// カードの見た目(盤の情報パネル・持ち駒・図鑑・編成・宝箱で共通)。
import { asset } from "./assets.ts";
import { ABILITY_TEXT, CARD_IDS, DEFS, DMG_NAME, FACTION_NAME, RARITY_NAME, mainAtk, rangeOf, speedOf, type DmgType, type Special, type UnitDef } from "./rules.ts";
import { skillsOf, skillText, tokenOf, TRIGGER_NAME } from "./skills.ts";

export const portrait = (t: string) => asset(`assets/portraits/${t}.webp`);

export const SPECIAL_EXTRA: Record<string, [string, string]> = {
  breath: ["炎の息", "狙った敵の周りの敵にも当たる(味方は焼かない)"],
  magic: ["魔法", "射程 +1"],
};

export function spText(s: string): [string, string] {
  return (ABILITY_TEXT as Record<string, [string, string]>)[s] ?? SPECIAL_EXTRA[s] ?? [s, ""];
}

/** その兵種の主な攻撃の属性(カードの攻撃バッジに出す)。 */
export function mainType(d: UnitDef): DmgType | null {
  const m = d.melee?.dmg ?? 0, r = d.ranged?.dmg ?? 0;
  if (!m && !r) return null;
  return (r > m ? d.ranged!.type : d.melee!.type) as DmgType;
}

export interface CardOpts {
  /** 枚数(図鑑・編成)。0 なら未所持(影絵)。 */
  count?: number;
  hp?: number;
  hurt?: boolean;
  poison?: boolean;
  small?: boolean;
  cls?: string;
  /** コストを隠す。 */
  noCost?: boolean;
  isNew?: boolean;
  /** 戦いの手札: コストの宝珠に兵糧を出し、名前と技を大きく。 */
  mana?: number;
}

/** 名前の見た目の長さ(全角 1、半角 0.55)。帯の文字の大きさを決める。 */
function nameLen(n: string) {
  let k = 0;
  for (const ch of n) k += ch.charCodeAt(0) < 0x2000 ? 0.55 : 1;
  return Math.max(4, Math.round(k * 10) / 10);
}

/** カードの技(【出陣時】などの見出しと説明)。 */
export function skillLines(t: string): [string, string, string][] {
  return skillsOf(t).map((k) => [TRIGGER_NAME[k.trig], k.name, skillText(k, DEFS[tokenOf(DEFS[t].faction)]?.name)]);
}

/** 攻撃の届き方と足の速さの短い説明。 */
export function laneText(t: string): string {
  const d = DEFS[t];
  const r = rangeOf(t);
  const parts = [d.melee ? "近接" : "", r ? `射程${r}` : "", speedOf(t) > 1 ? "速足" : ""].filter(Boolean);
  return parts.join("・") || "攻撃なし";
}

/** カードの文字欄に出す能力(名前と説明、最大 3 つ)。 */
function keywords(d: UnitDef): [string, string][] {
  const out: [string, string][] = [];
  const add = (k: string) => {
    const t = spText(k);
    if (t[0] && !out.some((o) => o[0] === t[0])) out.push(t);
  };
  for (const a of d.abilities) add(a);
  if (d.ranged?.magic) add("magic");
  if (d.ranged?.breath) add("breath");
  for (const sp of [...(d.melee?.sp ?? []), ...(d.ranged?.sp ?? [])]) add(sp);
  return out.slice(0, 3);
}

export function cardHtml(t: string, o: CardOpts = {}): string {
  const d = DEFS[t];
  const locked = o.count === 0;
  const hp = o.hp ?? d.hp;
  const ty = mainType(d);
  const name = locked ? "？？？" : d.name;
  const kw = locked ? [] : keywords(d);
  const sk = locked ? [] : skillLines(t);
  const role = laneText(t);
  const no = String(CARD_IDS.indexOf(t) + 1).padStart(3, "0");
  // 技を先に、能力をその後に(小さいカードでは見出しだけ)
  const rx = [...sk.map((k) => `<span class="sk"><b>【${k[0]}】${k[1]}</b>${k[2]}</span>`), ...kw.map((k) => `<span><b>${k[0]}</b>${k[1]}</span>`)];
  const chips = [...sk.map((k) => `<em class="sk">【${k[0]}】${k[1]}</em>`), ...kw.map((k) => `<em>${k[0]}</em>`)].slice(0, 3);
  const text = rx.length
    ? `<span class="kw">${chips.join("")}</span><span class="rx">${rx.join("")}</span>`
    : `<span class="kw none">${locked ? "" : "特別な能力なし"}</span>`;
  return `<div class="tcard f-${d.faction} r-${d.rarity}${locked ? " locked" : ""}${o.small ? " small" : ""}${o.mana !== undefined ? " hand" : ""} ${o.cls ?? ""}" data-t="${t}">
  <div class="frame"><div class="face">
    <div class="art"><img src="${portrait(t)}" alt="" loading="lazy" draggable="false"></div>
    <span class="nm" style="--nl:${nameLen(name)}"><span>${name}</span></span>
    <div class="ty"><span>${FACTION_NAME[d.faction]}・${role}・Lv${d.level}</span><i class="rg" title="${RARITY_NAME[d.rarity]}"></i></div>
    <div class="txt">${text}</div>
    <span class="no">${no} / ${CARD_IDS.length}</span>
  </div>
  ${o.mana !== undefined ? `<span class="cost mana" title="兵糧"><b>${o.mana}</b></span>` : o.noCost ? "" : `<span class="cost" title="コスト"><b>${d.cost}</b></span>`}
  <span class="atk${ty ? " t-" + ty : ""}" title="攻撃${ty ? "(" + DMG_NAME[ty] + ")" : ""}"><b>${mainAtk(t)}</b></span>
  <span class="hp${o.poison ? " poison" : o.hurt || hp < d.hp ? " hurt" : ""}" title="体力"><b>${hp}</b></span>
  ${o.count && o.count > 1 ? `<span class="cnt">×${o.count}</span>` : ""}
  ${o.isNew ? `<span class="new">NEW</span>` : ""}
  </div></div>`;
}

export function rarityLabel(d: UnitDef) {
  return RARITY_NAME[d.rarity];
}

export function factionLabel(d: UnitDef) {
  return FACTION_NAME[d.faction];
}

/** 能力・特殊攻撃の説明リスト。 */
export function abilityItems(d: UnitDef): string[] {
  const out: string[] = [];
  for (const a of d.abilities) out.push(`<li><b>${spText(a)[0]}</b>${spText(a)[1]}</li>`);
  const seen = new Set<string>();
  for (const [kind, spec] of [["近接", d.melee], ["遠隔", d.ranged]] as const) {
    if (!spec) continue;
    const list: string[] = [...spec.sp];
    if (kind === "遠隔" && d.ranged?.breath) list.push("breath");
    if (kind === "遠隔" && d.ranged?.magic) list.push("magic");
    for (const s of list) {
      if (seen.has(s)) continue;
      seen.add(s);
      out.push(`<li class="sp"><b>${spText(s)[0]}</b>${spText(s)[1]}</li>`);
    }
  }
  return out;
}

export function spChips(sp: Special[], extra: string[] = []): string {
  return [...sp, ...extra].map((s) => `<em class="chip">${spText(s)[0]}</em>`).join("");
}

/** 耐性のチップ(＋は硬い、−は弱い)。 */
export function resChips(d: UnitDef): string {
  const items = (Object.entries(d.res) as [DmgType, number][]).filter(([, v]) => v);
  if (!items.length) return "";
  return items
    .sort((a, b) => a[1] - b[1])
    .map(([k, v]) => `<em class="res ${v < 0 ? "good" : "bad"} t-${k}" title="${DMG_NAME[k]}属性で受けるダメージ ${v > 0 ? "+" : ""}${v}">${DMG_NAME[k]}${v > 0 ? "+" : ""}${v}</em>`)
    .join("");
}

/** 動き方と攻撃範囲の図(上が前)。R は表示する半径。 */
export function patternHtml(t: string, R = 3): string {
  const d = DEFS[t];
  const N = R * 2 + 1;
  const cls: string[][] = Array.from({ length: N }, () => Array(N).fill(""));
  const add = (dx: number, dy: number, c: string) => {
    const gx = dx + R, gy = R - dy;
    if (gx >= 0 && gx < N && gy >= 0 && gy < N && !cls[gy][gx].includes(c)) cls[gy][gx] += ` ${c}`;
  };
  for (const s of d.move) {
    const n = Math.min(s.n, R);
    for (let i = 1; i <= n; i++) {
      const edge = i === R && s.n > R;
      add(s.dx * i, s.dy * i, s.jump ? "jp" : "mv");
      if (edge) add(s.dx * i, s.dy * i, "far");
    }
  }
  if (d.melee) for (const [dx, dy] of d.melee.cells) add(dx, dy, "at");
  if (d.ranged?.kind === "cells") for (const [dx, dy] of d.ranged.cells!) add(dx, dy, "rg");
  else if (d.ranged) for (const s of d.ranged.dirs!) for (let i = 1; i <= Math.min(s.n, R); i++) add(s.dx * i, s.dy * i, "rg");
  cls[R][R] = "me";
  return `<div class="pattern" style="--n:${N}">${cls.flat().map((c) => `<i class="${c.trim()}"></i>`).join("")}</div>`;
}

export function attackLine(d: UnitDef, kind: "melee" | "ranged"): string {
  const spec = kind === "melee" ? d.melee : d.ranged;
  if (!spec) return "";
  const label = kind === "melee" ? "近接" : d.ranged!.magic ? "魔法" : d.ranged!.breath ? "息" : "遠隔";
  const extra: string[] = [];
  if (kind === "ranged" && d.ranged!.breath) extra.push("breath");
  return `<div class="atkrow ${kind}"><span class="k">${label}</span><b class="t-${spec.type}">${spec.dmg}<i>${DMG_NAME[spec.type]}</i></b><span class="an">${spec.name}</span>${spChips(spec.sp, extra)}</div>`;
}
