// キャラクター・セーブデータ・ミッション
const BASE = import.meta.env.BASE_URL;

export const EXPRESSIONS = ['normal', 'blink', 'happy', 'wow', 'sad'] as const;
export type Expr = (typeof EXPRESSIONS)[number];

export interface Skill {
  name: string;
  desc: (lv: number) => string;
  need: (lv: number) => number; // ゲージがたまるまでに消す自分の顔の数
}

export interface CharInfo {
  id: string;
  name: string;
  color: string;
  author: string;
  model: string;
  title: string;
  skill: Skill;
  img: Record<Expr, HTMLImageElement>;
}

// スキル(キャラごと)。効果の中身は game.ts の useSkill
const SKILLS: Record<string, { title: string; skill: Skill }> = {
  kuroha: {
    title: 'まんなかの番人',
    skill: {
      name: 'ブラックホール',
      desc: (lv) => `まんなかの顔をまとめて消す(範囲 ${(2.6 + 0.35 * lv).toFixed(1)})`,
      need: (lv) => 19 - lv,
    },
  },
  kon: {
    title: '化けぎつね',
    skill: {
      name: 'へんげの術',
      desc: (lv) => `まんなか近くの顔を ${5 + 2 * lv}個 コンに変える`,
      need: (lv) => 17 - lv,
    },
  },
  kii: {
    title: 'ひとっとび',
    skill: {
      name: 'たてジャンプ',
      desc: (lv) => `たて一列をまとめて消す(はば ${(1.6 + 0.3 * lv).toFixed(1)})`,
      need: (lv) => 18 - lv,
    },
  },
  neon: {
    title: 'ネオンの爆弾魔',
    skill: {
      name: 'ネオンボム',
      desc: (lv) => `ランダムな顔を ${2 + Math.floor(lv / 2)}個 ボムに変える`,
      need: (lv) => 20 - lv,
    },
  },
};

const DEFAULT_SKILL = {
  title: 'ゲストキャラ',
  skill: { name: 'ポップ', desc: (lv: number) => `まんなかの顔を消す(範囲 ${(2.2 + 0.3 * lv).toFixed(1)})`, need: (lv: number) => 18 - lv },
};

export let CHARS: CharInfo[] = [];

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, ng) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => ng(new Error(src));
    i.src = src;
  });
}

export async function loadChars(): Promise<void> {
  const list = (await (await fetch(`${BASE}faces/index.json`)).json()) as Omit<CharInfo, 'img' | 'skill' | 'title'>[];
  CHARS = await Promise.all(
    list.map(async (c) => {
      const img = {} as Record<Expr, HTMLImageElement>;
      await Promise.all(EXPRESSIONS.map(async (e) => (img[e] = await loadImg(`${BASE}faces/${c.id}_${e}.png`))));
      const s = SKILLS[c.id] ?? DEFAULT_SKILL;
      return { ...c, img, title: s.title, skill: s.skill };
    }),
  );
}

export const charById = (id: string) => CHARS.find((c) => c.id === id) ?? CHARS[0];

// ---------- セーブ ----------
export interface Mission {
  kind: MissionKind;
  target: number;
  progress: number;
  reward: number;
  char?: string;
}
type MissionKind = 'chain' | 'score' | 'bombs' | 'fever' | 'charPop' | 'combo' | 'skill' | 'plays' | 'pops';

export interface Save {
  coins: number;
  best: number;
  exp: number;
  level: number;
  owned: Record<string, number>; // キャラID → スキルレベル(1..5)
  selected: string;
  missions: Mission[];
  lastLogin: string;
  loginStreak: number;
  plays: number;
  muted: boolean;
  pity: number;
}

const KEY = 'marukao-pop-v1';
export let save: Save;

export function loadSave() {
  let s: Partial<Save> = {};
  try {
    s = JSON.parse(localStorage.getItem(KEY) ?? '{}');
  } catch { /* 壊れていたら最初から */ }
  const first = CHARS[0]?.id ?? 'kuroha';
  save = {
    coins: 300,
    best: 0,
    exp: 0,
    level: 1,
    owned: { [first]: 1 },
    selected: first,
    missions: [],
    lastLogin: '',
    loginStreak: 0,
    plays: 0,
    muted: false,
    pity: 0,
    ...s,
  };
  if (!save.owned[save.selected]) save.selected = Object.keys(save.owned)[0] ?? first;
  while (save.missions.length < 3) save.missions.push(newMission());
  persist();
}

export function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch { /* 保存できない環境 */ }
}

// ---------- レベル ----------
export const expNeed = (lv: number) => 2000 + lv * 1500;

/** 経験値を足す。上がったレベルの数を返す */
export function addExp(n: number): number {
  save.exp += n;
  let up = 0;
  while (save.exp >= expNeed(save.level)) {
    save.exp -= expNeed(save.level);
    save.level++;
    up++;
  }
  return up;
}

// ---------- ログインボーナス ----------
export function checkLogin(): { coins: number; streak: number } | null {
  const today = new Date().toLocaleDateString('sv');
  if (save.lastLogin === today) return null;
  const y = new Date(Date.now() - 864e5).toLocaleDateString('sv');
  save.loginStreak = save.lastLogin === y ? save.loginStreak + 1 : 1;
  save.lastLogin = today;
  const coins = 100 + Math.min(save.loginStreak - 1, 6) * 50;
  save.coins += coins;
  persist();
  return { coins, streak: save.loginStreak };
}

// ---------- ガチャ ----------
export const GACHA_COST = 300;
export const MAX_LV = 5;

export interface GachaResult {
  id: string;
  isNew: boolean;
  lv: number;
  refund: number;
}

export function pullGacha(): GachaResult | null {
  if (save.coins < GACHA_COST) return null;
  save.coins -= GACHA_COST;
  // 持っていないキャラが少し出やすい。4回続けて新キャラが出なければ次は必ず新キャラ
  const notOwned = CHARS.filter((c) => !save.owned[c.id]);
  let pick: CharInfo;
  if (notOwned.length && (save.pity >= 3 || Math.random() < 0.45)) {
    pick = notOwned[Math.floor(Math.random() * notOwned.length)];
  } else {
    pick = CHARS[Math.floor(Math.random() * CHARS.length)];
  }
  const isNew = !save.owned[pick.id];
  save.pity = isNew || !notOwned.length ? 0 : save.pity + 1;
  let refund = 0;
  if (isNew) save.owned[pick.id] = 1;
  else if (save.owned[pick.id] < MAX_LV) save.owned[pick.id]++;
  else {
    refund = 150;
    save.coins += refund;
  }
  persist();
  return { id: pick.id, isNew, lv: save.owned[pick.id], refund };
}

// ---------- ミッション ----------
export function newMission(): Mission {
  const lv = save?.level ?? 1;
  const k = Math.min(lv, 30);
  const pickChar = () => CHARS[Math.floor(Math.random() * CHARS.length)]?.id;
  const opts: (() => Mission)[] = [
    () => ({ kind: 'chain', target: 8 + Math.floor(Math.random() * Math.min(4 + k / 3, 10)), progress: 0, reward: 0 }),
    () => ({ kind: 'score', target: Math.round((20000 + k * 4000 + Math.random() * 15000) / 1000) * 1000, progress: 0, reward: 0 }),
    () => ({ kind: 'bombs', target: 5 + Math.floor(Math.random() * (5 + k / 2)), progress: 0, reward: 0 }),
    () => ({ kind: 'fever', target: 2 + Math.floor(Math.random() * (2 + k / 5)), progress: 0, reward: 0 }),
    () => ({ kind: 'charPop', target: 10 * (6 + Math.floor(Math.random() * (5 + k / 2))), progress: 0, reward: 0, char: pickChar() }),
    () => ({ kind: 'combo', target: 10 + 5 * Math.floor(Math.random() * (2 + k / 4)), progress: 0, reward: 0 }),
    () => ({ kind: 'skill', target: 2 + Math.floor(Math.random() * (3 + k / 5)), progress: 0, reward: 0 }),
    () => ({ kind: 'plays', target: 3 + Math.floor(Math.random() * 3), progress: 0, reward: 0 }),
    () => ({ kind: 'pops', target: 100 * (2 + Math.floor(Math.random() * (3 + k / 4))), progress: 0, reward: 0 }),
  ];
  for (;;) {
    const m = opts[Math.floor(Math.random() * opts.length)]();
    if (save?.missions?.some((x) => x.kind === m.kind)) continue;
    m.reward = 60 + 10 * Math.floor(Math.random() * 10) + k * 5;
    return m;
  }
}

export function missionText(m: Mission): string {
  const c = m.char ? charById(m.char)?.name : '';
  switch (m.kind) {
    case 'chain': return `1回で ${m.target}個 つなげる`;
    case 'score': return `1回で ${m.target.toLocaleString()}点 とる`;
    case 'bombs': return `ボムを合計 ${m.target}個 つかう`;
    case 'fever': return `フィーバーに合計 ${m.target}回 なる`;
    case 'charPop': return `${c} を合計 ${m.target}個 消す`;
    case 'combo': return `1回で ${m.target}コンボ する`;
    case 'skill': return `スキルを合計 ${m.target}回 つかう`;
    case 'plays': return `${m.target}回 あそぶ`;
    case 'pops': return `顔を合計 ${m.target}個 消す`;
  }
}

/** 1ゲームの結果をミッションに反映。達成したミッションを返す(新しいものと入れ替える) */
export interface PlayStats {
  score: number;
  maxChain: number;
  bombs: number;
  fevers: number;
  maxCombo: number;
  skills: number;
  pops: number;
  charPops: Record<string, number>;
}

export function applyMissions(st: PlayStats): Mission[] {
  const done: Mission[] = [];
  save.missions = save.missions.map((m) => {
    switch (m.kind) {
      case 'chain': m.progress = Math.max(m.progress, st.maxChain); break;
      case 'score': m.progress = Math.max(m.progress, st.score); break;
      case 'combo': m.progress = Math.max(m.progress, st.maxCombo); break;
      case 'bombs': m.progress += st.bombs; break;
      case 'fever': m.progress += st.fevers; break;
      case 'skill': m.progress += st.skills; break;
      case 'plays': m.progress += 1; break;
      case 'pops': m.progress += st.pops; break;
      case 'charPop': m.progress += st.charPops[m.char ?? ''] ?? 0; break;
    }
    if (m.progress >= m.target) {
      done.push({ ...m, progress: m.target });
      save.coins += m.reward;
      return newMission();
    }
    return m;
  });
  persist();
  return done;
}
