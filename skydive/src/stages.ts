// ステージの設定。地形・リングの並びは seed から毎回同じものが作られる
export interface Stage {
  id: string;
  name: string;
  desc: string;
  seed: number;
  exitAlt: number; // 飛び降りる高さ (m)
  rings: number; // リングの数
  ringRadius: number; // リングの半径 (m)
  wiggle: number; // リングの並びの曲がり具合 0..1
  wind: [number, number]; // 風 (x, z) m/s
  gust: number; // 突風の強さ m/s
  mountains: number; // 山の高さ (m)
  sky: { top: number; bottom: number; sun: number; fog: number; light: number; sunDir: [number, number, number] };
  sea: number;
}

export const STAGES: Stage[] = [
  {
    id: 'island',
    name: 'はじめての空',
    desc: '南の島。風はおだやか。まずはリングをくぐって、的のまん中に降りよう。',
    seed: 11,
    exitAlt: 3000,
    rings: 12,
    ringRadius: 10,
    wiggle: 0.35,
    wind: [1.5, 0.5],
    gust: 0.5,
    mountains: 260,
    sky: { top: 0x2f7fe0, bottom: 0xbfe3ff, sun: 0xfff4d6, fog: 0xcfe6ff, light: 1.0, sunDir: [0.4, 0.8, 0.3] },
    sea: 0x1d78b8,
  },
  {
    id: 'canyon',
    name: '峡谷の風',
    desc: '高い山に囲まれた谷。リングは小さく、横風が吹く。',
    seed: 47,
    exitAlt: 3500,
    rings: 16,
    ringRadius: 8,
    wiggle: 0.6,
    wind: [-3.5, 2.0],
    gust: 1.5,
    mountains: 900,
    sky: { top: 0x3a6fb8, bottom: 0xd9e8f2, sun: 0xffffff, fog: 0xd2dde8, light: 0.95, sunDir: [-0.3, 0.7, 0.6] },
    sea: 0x245f8a,
  },
  {
    id: 'sunset',
    name: '夕焼けダイブ',
    desc: '夕方の海。強い風と突風。リングはさらに小さい。上級者向け。',
    seed: 93,
    exitAlt: 4000,
    rings: 20,
    ringRadius: 6.5,
    wiggle: 0.85,
    wind: [4.5, -3.0],
    gust: 3.0,
    mountains: 420,
    sky: { top: 0x3b2f6b, bottom: 0xffa66b, sun: 0xffc27a, fog: 0xf2a77e, light: 0.8, sunDir: [0.8, 0.18, -0.5] },
    sea: 0x31406e,
  },
];
