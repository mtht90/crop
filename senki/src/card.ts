// カードの見た目(盤の情報パネル・持ち駒・図鑑・編成・宝箱で共通)。
import { asset } from "./assets.ts";
import { ABILITY_TEXT, CARD_IDS, DEFS, DMG_NAME, FACTION_NAME, RARITY_NAME, rangeOf, speedOf, type DmgType, type Special, type UnitDef } from "./rules.ts";
import { skillsOf, skillText, tokenOf, TRIGGER_NAME } from "./skills.ts";
import { hitOf, hpOf } from "./td.ts";
import attackIcons from "./attack_icons.json" with { type: "json" };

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

const ICONS = attackIcons as Record<string, { melee?: string; ranged?: string }>;
const atkIcon = (n?: string) => (n ? asset(`assets/ext/w/attacks/${n}.png`) : "");
export const typeIcon = (ty: string) => asset(`assets/ext/w/profiles/${ty}.png`);

/** 攻撃の行(絵・名前・属性・ダメージ)。 */
function attackRow(t: string, kind: "melee" | "ranged"): string {
  const d = DEFS[t];
  const a = d[kind];
  if (!a) return "";
  const ic = atkIcon(ICONS[t]?.[kind]);
  const sp = a.sp.map((x) => spText(x)[0]).filter(Boolean);
  if (kind === "ranged" && d.ranged?.magic) sp.unshift("魔法");
  return `<div class="at ${kind}">${ic ? `<img class="ai" src="${ic}" alt="" draggable="false">` : `<i class="ai"></i>`}<span class="an"><b>${a.name}</b><small><img src="${typeIcon(a.type)}" alt="">${DMG_NAME[a.type]}・${kind === "melee" ? "近接" : `射程${rangeOf(t)}`}${sp.length ? "・" + sp.join("・") : ""}</small></span><b class="dm">${hitOf(t, kind)}</b></div>`;
}

/** 弱点(受けるダメージが増える属性)と抵抗(減る属性)。 */
function resRow(d: UnitDef): string {
  const weak = Object.entries(d.res).filter(([, v]) => (v ?? 0) > 0).sort((a, b) => b[1]! - a[1]!).slice(0, 1);
  const strong = Object.entries(d.res).filter(([, v]) => (v ?? 0) < 0).sort((a, b) => a[1]! - b[1]!).slice(0, 1);
  const ic = (l: [string, number | undefined][], sign: string) =>
    l.length ? l.map(([k, v]) => `<em><img src="${typeIcon(k)}" alt="${DMG_NAME[k as DmgType]}">${sign}${Math.abs(v!) * 20}%</em>`).join("") : `<em class="none">なし</em>`;
  const spd = speedOf(d.id) > 1 ? "●●" : "●";
  return `<div class="ft"><span><small>弱点</small>${ic(weak, "+")}</span><span><small>抵抗</small>${ic(strong, "−")}</span><span><small>速さ</small><em class="spd">${spd}</em></span></div>`;
}

export function cardHtml(t: string, o: CardOpts = {}): string {
  const d = DEFS[t];
  const locked = o.count === 0;
  const max = hpOf(t);
  const hp = o.hp ?? max;
  const ty = mainType(d);
  const name = locked ? "？？？" : d.name;
  const kw = locked ? [] : keywords(d).filter(([n]) => !["魔法"].includes(n));
  const sk = locked ? [] : skillLines(t);
  const no = String(CARD_IDS.indexOf(t) + 1).padStart(3, "0");
  const main: "melee" | "ranged" | null = !d.melee && !d.ranged ? null : (d.ranged?.dmg ?? 0) > (d.melee?.dmg ?? 0) ? "ranged" : "melee";
  const from = d.from?.[0] ? DEFS[d.from[0]]?.name : "";
  const body = locked
    ? ""
    : [
        ...sk.slice(0, 1).map((k) => `<div class="ab"><span class="lab">技</span><b>${k[1]}</b><small>【${k[0]}】${k[2]}</small></div>`),
        attackRow(t, "melee"),
        attackRow(t, "ranged"),
        kw.length ? `<div class="kwl">${kw.map((k) => `<span title="${k[1]}">${k[0]}</span>`).join("")}</div>` : "",
      ].join("");
  const hpCls = o.poison ? " poison" : o.hurt || hp < max ? " hurt" : "";
  return `<div class="tcard pk f-${d.faction} r-${d.rarity}${locked ? " locked" : ""}${o.small ? " small" : ""}${o.mana !== undefined ? " hand" : ""} ${o.cls ?? ""}" data-t="${t}">
  <div class="frame"><div class="face">
    <div class="hd">
      <span class="nm" style="--nl:${nameLen(name)}"><span>${name}</span></span>
      <span class="hpv${hpCls}"><small>HP</small><b>${hp}</b></span>
      ${ty ? `<img class="tyi" src="${typeIcon(ty)}" alt="${DMG_NAME[ty]}">` : ""}
    </div>
    <div class="art"><img src="${portrait(t)}" alt="" loading="lazy" draggable="false"></div>
    <div class="strip"><span>Lv${d.level}・${FACTION_NAME[d.faction]}・${d.title || laneText(t)}${from && !locked ? `・${from}から昇格` : ""}</span></div>
    <div class="body">${body}</div>
    ${locked ? "" : resRow(d)}
    <div class="cr"><small>Illus. Wesnoth</small><i class="rg" title="${RARITY_NAME[d.rarity]}"></i><small>${no}/${CARD_IDS.length}</small></div>
    <div class="mini">${main ? `<img class="ai" src="${atkIcon(ICONS[t]?.[main])}" alt=""><b>${hitOf(t, main)}</b>${ty ? `<img class="tyi" src="${typeIcon(d[main]!.type)}" alt="">` : ""}` : ""}<span class="mhp${hpCls}"><small>HP</small>${hp}</span></div>
  </div>
  ${o.mana !== undefined ? `<span class="cost mana" title="兵糧"><b>${o.mana}</b></span>` : o.noCost ? "" : `<span class="cost" title="コスト"><b>${d.cost}</b></span>`}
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
