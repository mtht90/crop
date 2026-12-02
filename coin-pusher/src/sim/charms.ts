// チャーム(ラン中ずっと効くパッシブ)。効果の実処理は game.ts 側で has() を見て分岐する。

export type CharmId =
  | 'bronzePride' | 'sideWall' | 'longStroke' | 'bell' | 'powder' | 'catPaw'
  | 'twinDrop' | 'horseshoe' | 'collector' | 'goldenRule' | 'safetyNet'
  | 'feverPlus' | 'magazine' | 'snowman' | 'glassShield' | 'comboKing'
  | 'alchemy' | 'wideChecker' | 'jpBoost' | 'midas';

export interface CharmDef {
  id: CharmId;
  name: string;
  desc: string;
  price: number;
  rarity: 0 | 1 | 2;
  icon: string;
  unlock?: string;
}

export const CHARMS: Record<CharmId, CharmDef> = {
  bronzePride: { id: 'bronzePride', name: '銅の誇り', desc: '銅貨の価値+1。', price: 6, rarity: 0, icon: '🥉' },
  sideWall: { id: 'sideWall', name: '延長サイドウォール', desc: '側壁が手前まで伸び、横落ちが大きく減る。', price: 10, rarity: 2, icon: '🧱' },
  longStroke: { id: 'longStroke', name: 'ロングストローク', desc: 'プッシャーの押し出し幅+35%。', price: 7, rarity: 1, icon: '↔️' },
  bell: { id: 'bell', name: '連鎖の鐘', desc: 'コンボ受付時間 1.2秒→2.0秒。', price: 5, rarity: 0, icon: '🔔' },
  powder: { id: 'powder', name: '火薬庫', desc: '爆弾の威力・範囲×1.6、爆発ごとに+8pt。', price: 5, rarity: 0, icon: '🧨' },
  catPaw: { id: 'catPaw', name: '招き猫', desc: '利子の上限 4→9。', price: 6, rarity: 1, icon: '🐾' },
  twinDrop: { id: 'twinDrop', name: '二連投下', desc: '5回投下するごとに、銅貨を1枚おまけで投下。', price: 6, rarity: 0, icon: '🪙' },
  horseshoe: { id: 'horseshoe', name: '蹄鉄', desc: 'スロットの当選確率アップ。', price: 6, rarity: 1, icon: '🧲' },
  collector: { id: 'collector', name: 'コレクター', desc: 'ステージ中、新しい種類のコインを払い出すたび+15pt。', price: 5, rarity: 0, icon: '📚' },
  goldenRule: { id: 'goldenRule', name: '黄金律', desc: '金貨・王冠・ジャイアントの得点×2。', price: 8, rarity: 2, icon: '👑' },
  safetyNet: { id: 'safetyNet', name: 'セーフティネット', desc: '横に落ちたコインの35%を払い出し扱いにする。', price: 7, rarity: 1, icon: '🕸️' },
  feverPlus: { id: 'feverPlus', name: 'フィーバー増幅器', desc: 'フィーバー中の倍率 ×2→×3。', price: 9, rarity: 2, icon: '🔥' },
  magazine: { id: 'magazine', name: '予備弾倉', desc: '各ステージの投下数+6。', price: 7, rarity: 1, icon: '📦' },
  snowman: { id: 'snowman', name: '雪だるま工房', desc: '雪だるまコインの成長速度×2、上限60。', price: 5, rarity: 0, icon: '⛄', unlock: 'stage4' },
  glassShield: { id: 'glassShield', name: '強化ガラス', desc: 'ガラスコインが砕けるまで12秒→30秒。', price: 5, rarity: 0, icon: '🛡️', unlock: 'win' },
  comboKing: { id: 'comboKing', name: 'コンボキング', desc: 'コンボ倍率の上限 ×3→×6。', price: 9, rarity: 2, icon: '⚡', unlock: 'stage7' },
  alchemy: { id: 'alchemy', name: '錬金術', desc: '呪いコインが払い出されると-5ではなく+15pt。', price: 6, rarity: 1, icon: '⚗️', unlock: 'stage4' },
  wideChecker: { id: 'wideChecker', name: 'ワイドチェッカー', desc: 'チェッカーの幅×1.7。', price: 6, rarity: 0, icon: '🎯' },
  jpBoost: { id: 'jpBoost', name: 'JPブースター', desc: 'JPゲージの上昇量×1.5、JP時のコイン+50%。', price: 8, rarity: 2, icon: '💎', unlock: 'stage7' },
  midas: { id: 'midas', name: 'ミダスの指', desc: 'コインレインの3枚に1枚が銀貨→金貨に。', price: 9, rarity: 2, icon: '✨', unlock: 'win' },
};

export const CHARM_IDS = Object.keys(CHARMS) as CharmId[];
export const MAX_CHARMS = 5;
