// public/assets/config.json の型と読み込み

export type Vec3 = [number, number, number];

export interface CharacterDef {
  id: string;
  name: string;
  vrm: string;
}

export interface GameConfig {
  characters: CharacterDef[];
  devFallbackVrm?: string;
  teams: { police: string[]; thieves: string[] };
  stage: {
    files: string[];
    scale: number | 'auto';
    offset: Vec3;
    rotationY: number;
    navCeiling: number | null;
    excludeFromCollision?: string[];
    /** 遊べる範囲 [minX, minZ, maxX, maxZ]。外には出られない */
    playArea?: [number, number, number, number] | null;
    jail: Vec3 | null;
    policeSpawn: Vec3 | null;
    thiefSpawn: Vec3 | null;
  };
  sky: { hdr: string; exposure: number; background: boolean; blur: number };
  animations: string;
  font: { family: string; files: string[] };
  audio: Record<string, string>;
  rules: {
    timeLimit: number;
    catchRadius: number;
    jailRadius: number;
    rescueInvincible: number;
    walkSpeed: number;
    runSpeed: number;
    sprintSpeed: number;
    staminaMax: number;
    staminaRegen: number;
  };
}

export const ASSET_BASE = `${import.meta.env.BASE_URL}assets/`;
export const assetUrl = (rel: string) => ASSET_BASE + rel;

export async function loadConfig(): Promise<GameConfig> {
  const res = await fetch(assetUrl('config.json'));
  if (!res.ok) throw new Error('assets/config.json が読み込めませんでした');
  return res.json();
}

/** ファイルがあるかを確かめる(Vite開発サーバーはない時にindex.htmlを返すので中身の種類も見る) */
export async function exists(rel: string): Promise<boolean> {
  try {
    const res = await fetch(assetUrl(rel), { method: 'HEAD' });
    if (!res.ok) return false;
    const type = res.headers.get('content-type') ?? '';
    return !type.includes('text/html');
  } catch {
    return false;
  }
}

export async function firstExisting(files: string[]): Promise<string | null> {
  for (const f of files) if (await exists(f)) return f;
  return null;
}
