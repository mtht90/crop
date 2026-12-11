// ネタの一覧。key は neta.glb の中のノード名(scripts/convert_gastro.py で付けた名前)
export interface Neta {
  key: string;
  name: string;
  level: number; // このレベルから流れてくる
}

export const NETA: Neta[] = [
  { key: 'maguro', name: 'マグロ', level: 1 },
  { key: 'salmon', name: 'サーモン', level: 1 },
  { key: 'kappa', name: 'かっぱ巻き', level: 1 },
  { key: 'toro', name: 'トロ', level: 2 },
  { key: 'oshinko', name: 'おしんこ巻き', level: 2 },
  { key: 'temaki', name: '手巻き', level: 3 },
  { key: 'salmonmaki', name: 'サーモン巻き', level: 3 },
  { key: 'maguroGunkan', name: 'マグロ軍艦', level: 4 },
  { key: 'salmonroll', name: 'サーモンロール', level: 4 },
  { key: 'toroGunkan', name: 'トロ軍艦', level: 5 },
  { key: 'kyuriroll', name: 'きゅうりロール', level: 5 },
  { key: 'hanaroll', name: '花ロール', level: 6 },
  { key: 'toroMori', name: 'トロ盛り軍艦', level: 6 },
];

export const netaByKey = new Map(NETA.map((n) => [n.key, n]));

export function unlocked(level: number): Neta[] {
  return NETA.filter((n) => n.level <= level);
}
