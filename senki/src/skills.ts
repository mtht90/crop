// カードの技(TCG の能力のように、決まった時に起きる効果)。
// Wesnoth の兵種データ(能力・特殊攻撃・兵種の系統・陣営)から、カードごとに決まった技を割り当てる。
import data from "./cards.json" with { type: "json" };

type Def = {
  id: string; name: string; faction: string; level: number; rarity: "C" | "R" | "E" | "L"; group: string; cost: number;
  abilities: string[]; melee?: { dmg: number; sp: string[]; name: string; type: string }; ranged?: { dmg: number; sp: string[]; name: string; type: string; magic: boolean; breath?: boolean };
};
const CARDS = data.cards as unknown as Record<string, Def>;

/** 技が起きる時。 */
export type Trigger = "deploy" | "death" | "kill" | "turn";
export const TRIGGER_NAME: Record<Trigger, string> = { deploy: "出陣時", death: "倒れた時", kill: "撃破時", turn: "10 秒ごと" };

/** 技の効果の種類。v は強さ(ダメージ量・回復量など)。 */
export type Effect =
  | "volley" // この列の一番前の敵に v
  | "quake" // 左右の列の一番前の敵に v
  | "rally" // 隣の味方の攻撃 +v(ずっと)
  | "bless" // 味方全員の体力 +v
  | "mend" // 自分の城の体力 +v
  | "summon" // 左右の列の自陣に兵を v 体呼ぶ
  | "gust" // この列の敵すべてを 1 マス押し戻し、v ダメージ
  | "shield" // 自分と隣の味方に盾(次に受けるダメージを 0 にする)
  | "haste" // すぐにもう v マス前進する
  | "curse" // 自分を倒した敵に v
  | "blast" // 周りの敵すべてに v
  | "inspire" // 隣の味方の攻撃 +v
  | "grow" // 自分の攻撃 +v
  | "surge" // もう一度行動する
  | "siege"; // 敵の城に v

export interface Skill {
  trig: Trigger;
  fx: Effect;
  v: number;
  name: string;
}

const FX_NAME: Record<Effect, string> = {
  volley: "一斉射撃", quake: "地鳴り", rally: "鬨の声", bless: "祝福", mend: "城の修繕", summon: "招集", gust: "突風", shield: "鉄壁",
  haste: "疾駆", curse: "呪詛", blast: "最期の炎", inspire: "遺志", grow: "血の昂り", surge: "追撃", siege: "攻城",
};

/** 効果の説明文。 */
export function skillText(k: Skill, tokenName?: string): string {
  const v = k.v;
  switch (k.fx) {
    case "volley": return `近くの一番手前の敵に ${12 * v} ダメージ`;
    case "quake": return `近くの敵 2 体に ${10 * v} ダメージ`;
    case "rally": return `近くの味方の攻撃 +${3 * v}(10 秒)`;
    case "bless": return `味方全員の体力 +${10 * v}`;
    case "mend": return `自分の城の体力 +${25 * v}`;
    case "summon": return `そばの道に${tokenName ?? "兵"}を ${v} 体呼ぶ`;
    case "gust": return `周りの敵を押し戻し、${6 * v} ダメージ`;
    case "shield": return `自分と近くの味方に盾(次に受けるダメージを 0 に)`;
    case "haste": return `${3 + v} 秒間、足が速くなる`;
    case "curse": return `自分を倒した敵に ${12 * v} ダメージ`;
    case "blast": return `周りの敵すべてに ${12 * v} ダメージ`;
    case "inspire": return `近くの味方の攻撃 +${2 * v}(ずっと)`;
    case "grow": return `自分の攻撃 +${3 * v}`;
    case "surge": return `すぐにもう一度攻撃し、体力 +10`;
    case "siege": return `敵の城に ${20 * v} ダメージ`;
  }
}

/** 陣営ごとの呼び出される兵(一番安い低レベルの兵)。 */
const TOKEN_CACHE = new Map<string, string>();
export function tokenOf(faction: string): string {
  let t = TOKEN_CACHE.get(faction);
  if (!t) {
    const cands = Object.values(CARDS).filter((c) => c.faction === faction && c.level <= 1 && c.id !== "walking_corpse");
    cands.sort((a, b) => a.level - b.level || a.cost - b.cost || a.id.localeCompare(b.id));
    t = faction === "undead" ? "walking_corpse" : (cands[0]?.id ?? "peasant");
    TOKEN_CACHE.set(faction, t);
  }
  return t;
}

function hash(s: string) {
  let h = 2166136261;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** 兵種の性格から技を選ぶ。 */
function pick(d: Def): [Trigger, Effect][] {
  const ab = d.abilities, sp = [...(d.melee?.sp ?? []), ...(d.ranged?.sp ?? [])];
  const out: [Trigger, Effect][] = [];
  if (ab.includes("heal1") || ab.includes("heal2") || ab.includes("cures")) out.push(["deploy", "bless"], ["turn", "mend"]);
  if (ab.includes("leadership")) out.push(["deploy", "rally"], ["death", "inspire"]);
  if (d.ranged?.breath) out.push(["deploy", "gust"], ["death", "blast"]);
  if (d.ranged?.magic) out.push(["deploy", "volley"], ["deploy", "quake"], ["turn", "siege"]);
  if (d.ranged && !d.ranged.magic && !d.ranged.breath) out.push(["deploy", "volley"]);
  if (ab.includes("steadfast") || d.group === "heavy" || d.group === "dwarf") out.push(["deploy", "shield"]);
  if (d.group === "horse" || ab.includes("skirmish")) out.push(["deploy", "haste"], ["kill", "surge"]);
  if (d.faction === "undead") out.push(["deploy", "summon"], ["death", "curse"]);
  if (d.faction === "dragon" || d.ranged?.type === "fire") out.push(["death", "blast"]);
  if (d.faction === "beast" || ab.includes("feed") || sp.includes("berserk")) out.push(["kill", "grow"]);
  if (d.group === "big" || sp.includes("knockback")) out.push(["deploy", "gust"]);
  if (d.group === "fly") out.push(["deploy", "haste"]);
  if (!out.length) out.push(["deploy", "summon"], ["kill", "grow"], ["death", "curse"], ["deploy", "volley"]);
  return out;
}

/** 強さの目安(レア度ごと)。 */
const POWER = { C: 0, R: 1, E: 2, L: 3 } as const;
function value(fx: Effect, p: number): number {
  switch (fx) {
    case "rally": case "inspire": case "grow": case "haste": return Math.min(2, Math.max(1, p - 1));
    case "summon": return p >= 3 ? 2 : 1;
    case "shield": case "surge": return 1;
    case "mend": return p + 1;
    case "siege": return Math.max(1, p - 1);
    case "gust": return Math.max(1, p - 1);
    default: return p;
  }
}

const cache = new Map<string, Skill[]>();
/** カードの技(コモンはなし、レア 1 つ、エピック 1 つ、レジェンド 2 つ)。 */
export function skillsOf(id: string): Skill[] {
  let s = cache.get(id);
  if (s) return s;
  const d = CARDS[id];
  s = [];
  const p = POWER[d.rarity];
  if (p > 0) {
    const opts = pick(d);
    const h = hash(id);
    const n = p >= 3 ? 2 : 1;
    const used = new Set<string>();
    for (let i = 0; i < opts.length && s.length < n; i++) {
      const [trig, fx] = opts[(h + i) % opts.length];
      if (used.has(fx) || used.has(trig)) continue;
      used.add(fx);
      used.add(trig);
      // 毎ターンの攻城・修繕は強いので、エピック以上だけ
      if (trig === "turn" && p < 2) continue;
      s.push({ trig, fx, v: value(fx, p), name: (p >= 3 && s.length === 0 ? "奥義・" : "") + FX_NAME[fx] });
    }
  }
  cache.set(id, s);
  return s;
}
