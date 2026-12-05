// キャラクター名鑑(パッシブ・解放コスト)と、セーブデータ(コイン・所持キャラ)
export interface Passive {
  name: string;
  desc: string;
  speed?: number; // 移動速度の倍率 (1.15 = +15%)
  dig?: number; // レシーブで届く距離 +m
  jump?: number; // ジャンプの高さ +m
  power?: number; // スパイクの威力 +(0..0.3)
  block?: number; // ブロックの幅 +m と成功率アップ
  set?: number; // トスの正確さ (0..1 誤差を減らす)
  serve?: number; // サーブの威力 +(0..0.3)
}

export interface CharDef {
  id: string; // 'file:ki.vrm' / 'local:xxx.vrm' / 'dummy'
  name: string;
  title: string; // 肩書き
  author: string;
  license: string;
  rarity: 1 | 2 | 3;
  cost: number;
  starter?: boolean;
  passive: Passive;
  thumb?: string;
}

const NONE: Passive = { name: 'なし', desc: '特別な能力はない' };

// public/vrm/ に置いたモデルの設定。ここに無いファイルも「なし」パッシブで使える
const KNOWN: Record<string, Omit<CharDef, 'id' | 'thumb'>> = {
  'free5.vrm': {
    name: 'クロハ', title: '鉄壁のリベロ', author: 'animefreak', license: 'VRoid Hub「FREE 5」再配布可・クレジット不要',
    rarity: 1, cost: 0, starter: true,
    passive: { name: '鉄壁レシーブ', desc: 'レシーブで届く範囲が広い(+0.35m)', dig: 0.35 },
  },
  'kitsune.vrm': {
    name: 'コン', title: '読みのブロッカー', author: '심심양이', license: 'VRoid Hub「여우녀」再配布可・クレジット不要',
    rarity: 1, cost: 0, starter: true,
    passive: { name: 'キツネの読み', desc: 'ブロックの幅が広く、止めやすい', block: 0.3 },
  },
  'ki.vrm': {
    name: 'キイ', title: '跳躍のエース', author: '6', license: 'VRoid Hub「Ki」再配布可・クレジット不要',
    rarity: 2, cost: 300,
    passive: { name: 'ハイジャンプ', desc: 'ジャンプが高く、スパイクの打点が上がる', jump: 0.2, power: 0.08 },
  },
  'neon-neko.vrm': {
    name: 'ネオン', title: '神速のアタッカー', author: 'Just Ruchu', license: 'VRoid Hub「Neon neko」再配布可・クレジット不要',
    rarity: 3, cost: 600,
    passive: { name: 'ネコの脚', desc: '足が速く(+15%)、スパイクも少し強い', speed: 1.15, power: 0.06 },
  },
};

const BASE = import.meta.env.BASE_URL;

export function charFor(id: string, displayName: string): CharDef {
  if (id === 'dummy') {
    return { id, name: 'トレーニー', title: '練習相手', author: '-', license: '-', rarity: 1, cost: 0, starter: true, passive: NONE };
  }
  const file = id.replace(/^(file|local):/, '');
  const k = id.startsWith('file:') ? KNOWN[file] : undefined;
  if (k) return { ...k, id, thumb: `${BASE}vrm/thumbs/${file.replace(/\.vrm$/i, '')}.jpg` };
  return {
    id, name: displayName, title: id.startsWith('local:') ? 'この端末のキャラ' : '新顔', author: '-', license: 'モデルの利用条件に従う',
    rarity: 1, cost: 0, starter: true, passive: NONE,
  };
}

// ---------- セーブ(この端末のブラウザに保存) ----------
export interface Save {
  coins: number; owned: string[]; team: string[];
  trophies: Record<string, number>; // キャラごとのトロフィー
  road: number[]; // 受け取ったトロフィーロードの節目(番号)
  best: number; // 合計トロフィーの最高(ロードはこれで進む)
  streak: number; // 連勝
}
const KEY = 'spike-stars:save';

export function loadSave(): Save {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '') as Save;
    if (s && Array.isArray(s.owned)) {
      return {
        coins: s.coins | 0, owned: s.owned, team: s.team ?? [],
        trophies: s.trophies && typeof s.trophies === 'object' ? s.trophies : {},
        road: Array.isArray(s.road) ? s.road : [], best: s.best | 0, streak: s.streak | 0,
      };
    }
  } catch { /* はじめて */ }
  return { coins: 0, owned: [], team: [], trophies: {}, road: [], best: 0, streak: 0 };
}

export function writeSave(s: Save) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 保存できない環境 */ }
}

export function isOwned(s: Save, c: CharDef) {
  return c.starter || s.owned.includes(c.id);
}

// 試合のごほうび
export function reward(win: boolean, myPoints: number) {
  return (win ? 150 : 50) + myPoints * 10;
}
