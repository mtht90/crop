// カードの見本データ(M0.5)。本番の武器・装備の表は M2 で作る。

export type Rarity = 'common' | 'rare' | 'epic' | 'legend';
export type CardKind = '武器' | '装備' | '進化' | '回復';

export interface CardData {
  id: string;
  no: number; // カード番号(NR-012 など)
  name: string;
  kind: CardKind;
  rarity: Rarity;
  icon: string; // public/assets/icons/ のファイル名
  level: { from: number; to: number } | 'new' | 'max';
  lines: { label: string; from?: string; to: string }[];
  flavor: string;
}

export const RARITY_LABEL: Record<Rarity, string> = {
  common: 'COMMON',
  rare: 'RARE',
  epic: 'EPIC',
  legend: 'LEGEND',
};

export const SAMPLE_CARDS: CardData[] = [
  {
    id: 'comet-arrow', no: 3, name: 'コメットアロー', kind: '武器', rarity: 'common', icon: 'icon_1.png',
    level: { from: 3, to: 4 },
    lines: [{ label: 'ダメージ', from: '12', to: '16' }, { label: '矢の数', from: '1', to: '2' }],
    flavor: '流れ星の尾を引いて飛ぶ矢。',
  },
  {
    id: 'meteor-mace', no: 15, name: 'メテオメイス', kind: '武器', rarity: 'common', icon: 'icon_47.png',
    level: { from: 2, to: 3 },
    lines: [{ label: '衝撃波の広さ', from: '80', to: '96' }],
    flavor: '落ちてきた隕石をそのまま柄に付けた。',
  },
  {
    id: 'orbit-shield', no: 21, name: 'オービットシールド', kind: '武器', rarity: 'rare', icon: 'icon_23.png',
    level: 'new',
    lines: [{ label: '自分のまわりを回り、触れた敵をはじく', to: '' }],
    flavor: '小惑星帯で拾われた古い盾。',
  },
  {
    id: 'pilot-helmet', no: 41, name: 'パイロットの兜', kind: '装備', rarity: 'rare', icon: 'icon_121.png',
    level: { from: 1, to: 2 },
    lines: [{ label: '最大 HP', from: '100', to: '120' }],
    flavor: '宇宙海賊から奪った紫の兜。',
  },
  {
    id: 'nebula-dagger', no: 33, name: 'ネビュラダガー', kind: '武器', rarity: 'epic', icon: 'icon_33.png',
    level: { from: 7, to: 8 },
    lines: [{ label: '連射の速さ', to: '+20%' }, { label: '貫通', from: '1', to: '2' }],
    flavor: '星雲の赤を閉じこめた刃。',
  },
  {
    id: 'star-boots', no: 52, name: 'スターブーツ', kind: '装備', rarity: 'epic', icon: 'icon_134.png',
    level: { from: 4, to: 5 },
    lines: [{ label: '移動の速さ', from: '+15%', to: '+25%' }],
    flavor: '一歩ごとに星くずがこぼれる。',
  },
  {
    id: 'supernova-blade', no: 100, name: 'スーパーノヴァ・ブレード', kind: '進化', rarity: 'legend', icon: 'icon_13.png',
    level: 'max',
    lines: [{ label: '全方向をまとめて斬る', to: '' }, { label: 'ダメージ', to: '×2' }],
    flavor: '星が生まれる瞬間の光を宿す。',
  },
];

const WEIGHT: Record<Rarity, number> = { common: 50, rare: 30, epic: 15, legend: 5 };

/** レア度の重みで、重ならないように n 枚引く */
export function drawCards(n: number, rand = Math.random): CardData[] {
  const pool = [...SAMPLE_CARDS];
  const out: CardData[] = [];
  while (out.length < n && pool.length) {
    const total = pool.reduce((s, c) => s + WEIGHT[c.rarity], 0);
    let r = rand() * total;
    const i = pool.findIndex((c) => (r -= WEIGHT[c.rarity]) < 0);
    out.push(pool.splice(i < 0 ? 0 : i, 1)[0]);
  }
  return out;
}
