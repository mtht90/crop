export type WeaponId = 'bolt' | 'orbit' | 'wave' | 'thunder';
export type PassiveId = 'might' | 'haste' | 'swift' | 'vital' | 'magnet' | 'regen';

export const MAX_LV = 5;

export interface WeaponDef {
  id: WeaponId;
  name: string;
  icon: string;
  color: string;
  desc: string;
  levels: string[]; // 各レベルで何が変わるか(Lv2〜)
  awaken: string;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  bolt: {
    id: 'bolt', name: '星の矢', icon: '✦', color: '#7fd8ff',
    desc: 'いちばん近い敵に光の矢を放つ',
    levels: ['', '威力アップ', '矢が2本に・貫通+1', '矢が3本に', '矢が4本に・貫通+1'],
    awaken: '肩に星の結晶が浮かび、矢が金色に',
  },
  orbit: {
    id: 'orbit', name: 'ほしのわ', icon: '◎', color: '#ffb3e6',
    desc: 'まわりを回る光の玉が敵を弾く',
    levels: ['', '玉が3つに', '威力・範囲アップ', '玉が4つに', '玉が5つに・範囲アップ'],
    awaken: '玉が大きくなり、桃色に輝く',
  },
  wave: {
    id: 'wave', name: '共鳴の波', icon: '◌', color: '#9dffb0',
    desc: '一定時間ごとに足元から衝撃波を出す',
    levels: ['', '範囲アップ', '威力アップ', '間隔が短く', '範囲・威力が大きくアップ'],
    awaken: '足元に二重の魔法陣が回る',
  },
  thunder: {
    id: 'thunder', name: '天の雷', icon: 'ϟ', color: '#ffe066',
    desc: '近くの敵にランダムで雷を落とす',
    levels: ['', '雷が2本に', '雷が3本に', '雷が4本に・範囲アップ', '雷が6本に'],
    awaken: '頭上に光の冠が現れる',
  },
};

export interface WeaponStats {
  dmg: number;
  cd: number;
  count: number;
  pierce: number;
  radius: number;
}

export function weaponStats(id: WeaponId, lv: number): WeaponStats {
  const i = Math.max(0, Math.min(MAX_LV, lv) - 1);
  const awaken = lv >= MAX_LV ? 1.25 : 1;
  switch (id) {
    case 'bolt':
      return { dmg: [12, 15, 17, 20, 25][i] * awaken, cd: [0.9, 0.8, 0.75, 0.7, 0.6][i], count: [1, 1, 2, 3, 4][i], pierce: [1, 1, 2, 2, 3][i], radius: 0.35 };
    case 'orbit':
      return { dmg: [8, 9, 12, 13, 17][i] * awaken, cd: 0.45, count: [2, 3, 3, 4, 5][i], pierce: 0, radius: [1.8, 1.9, 2.2, 2.3, 2.7][i] };
    case 'wave':
      return { dmg: [15, 17, 24, 26, 40][i] * awaken, cd: [3, 2.9, 2.8, 2.3, 2.1][i], count: 1, pierce: 0, radius: [3.2, 3.8, 3.9, 4.1, 5.4][i] };
    case 'thunder':
      return { dmg: [30, 32, 36, 40, 52][i] * awaken, cd: [2.2, 2.1, 2, 1.8, 1.5][i], count: [1, 2, 3, 4, 6][i], pierce: 0, radius: [1.2, 1.2, 1.3, 1.6, 1.8][i] };
  }
}

export interface PassiveDef {
  id: PassiveId;
  name: string;
  icon: string;
  desc: string;
}

export const PASSIVES: Record<PassiveId, PassiveDef> = {
  might: { id: 'might', name: '力のリボン', icon: '♦', desc: 'すべての攻撃の威力 +12%' },
  haste: { id: 'haste', name: '砂時計', icon: '⧗', desc: '攻撃の間隔 −7%' },
  swift: { id: 'swift', name: '羽のくつ', icon: '➶', desc: '移動の速さ +9%' },
  vital: { id: 'vital', name: '陽だまりの花', icon: '❀', desc: '最大体力 +20(回復もする)' },
  magnet: { id: 'magnet', name: '引き寄せの鈴', icon: '◍', desc: '結晶を拾う範囲 +35%' },
  regen: { id: 'regen', name: '若葉のお守り', icon: '♣', desc: '体力が毎秒 0.5 回復' },
};

export type Choice =
  | { kind: 'weapon'; id: WeaponId; next: number }
  | { kind: 'passive'; id: PassiveId; next: number }
  | { kind: 'heal' };

export const MAX_WEAPONS = 4;
export const MAX_PASSIVES = 4;

export function rollChoices(weapons: Map<WeaponId, number>, passives: Map<PassiveId, number>): Choice[] {
  const pool: { c: Choice; w: number }[] = [];
  for (const id of Object.keys(WEAPONS) as WeaponId[]) {
    const lv = weapons.get(id) ?? 0;
    if (lv >= MAX_LV) continue;
    if (lv === 0 && weapons.size >= MAX_WEAPONS) continue;
    pool.push({ c: { kind: 'weapon', id, next: lv + 1 }, w: lv === 0 ? 1.1 : 1.6 });
  }
  for (const id of Object.keys(PASSIVES) as PassiveId[]) {
    const lv = passives.get(id) ?? 0;
    if (lv >= MAX_LV) continue;
    if (lv === 0 && passives.size >= MAX_PASSIVES) continue;
    pool.push({ c: { kind: 'passive', id, next: lv + 1 }, w: 1 });
  }
  const out: Choice[] = [];
  while (out.length < 3 && pool.length) {
    const total = pool.reduce((s, p) => s + p.w, 0);
    let r = Math.random() * total;
    let idx = 0;
    for (; idx < pool.length - 1; idx++) {
      r -= pool[idx].w;
      if (r <= 0) break;
    }
    out.push(pool[idx].c);
    pool.splice(idx, 1);
  }
  if (out.length === 0) out.push({ kind: 'heal' });
  return out;
}
