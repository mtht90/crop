// ネタの一覧。key は neta.glb の中のノード名(scripts/convert_gastro.py で付けた名前)
export interface Neta {
  key: string;
  name: string;
  level: number; // このレベルから流れてくる
}

// 形がちがうネタだけを使う(形が同じなのは、色がはっきりちがうマグロ・サーモン・トロだけ)
export const NETA: Neta[] = [
  { key: 'maguro', name: 'マグロ', level: 1 },
  { key: 'salmon', name: 'サーモン', level: 1 },
  { key: 'kappa', name: 'かっぱ巻き', level: 1 },
  { key: 'maguroGunkan', name: '軍艦', level: 2 },
  { key: 'toro', name: 'トロ', level: 3 },
  { key: 'temaki', name: '手巻き', level: 3 },
  { key: 'hanaroll', name: '花ロール', level: 4 },
  { key: 'futomaki', name: '太巻き', level: 5 },
];

export const netaByKey = new Map(NETA.map((n) => [n.key, n]));

export function unlocked(level: number): Neta[] {
  return NETA.filter((n) => n.level <= level);
}
