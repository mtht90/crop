// コインのドット絵を一から生成する(32×32)。
// スキル付きコインは本体をその色で塗り、中央の模様を「彫り込み」で表現する。
import { COINS, type CoinId, type Metal } from '../sim/coins.ts';

export interface CoinTextures {
  color: HTMLCanvasElement;
  height: HTMLCanvasElement;
  /** G=roughness, B=metalness (three.js の規約) */
  mr: HTMLCanvasElement;
  thumb: string;
}

export const PX = 32;

/** 金属ごとの 5 段階パレット(輪郭, 暗, 中, 明, ハイライト) */
const METAL_PAL: Record<Metal, string[]> = {
  bronze: ['#3a1a08', '#7a3c14', '#b8682e', '#e09656', '#ffd2a0'],
  silver: ['#23262e', '#5c6472', '#9aa3b2', '#d2d8e2', '#ffffff'],
  gold: ['#4a2a00', '#9a6200', '#dca21e', '#f6d04e', '#fff6b8'],
  iron: ['#141619', '#373b42', '#5e646d', '#878e98', '#b9c0c9'],
  enamel: ['#4a2a00', '#9a6200', '#dca21e', '#f6d04e', '#fff6b8'],
  glass: ['#2a5a78', '#6aa7c4', '#a8dcf0', '#d8f4ff', '#ffffff'],
  black: ['#08080a', '#1c1c22', '#33333c', '#55555f', '#8a8a96'],
};

const PROPS: Record<Metal, { metal: number; rough: number }> = {
  bronze: { metal: 1, rough: 0.34 },
  silver: { metal: 1, rough: 0.24 },
  gold: { metal: 1, rough: 0.22 },
  iron: { metal: 0.9, rough: 0.55 },
  enamel: { metal: 1, rough: 0.25 },
  glass: { metal: 0, rough: 0.05 },
  black: { metal: 0.8, rough: 0.35 },
};
export const metalProps = (m: Metal) => ({ ...PROPS[m], pal: METAL_PAL[m] });

/** 模様のビットマップ('#' = 彫る) */
const GLYPHS: Record<string, string[]> = {
  // "FREE - Coin Pack"(ZenthosStudio, CC BY 4.0)の $ 刻印を 14 マスに縮小してドット化したもの
  dollar: [
    '...#....', '...##...', '.#######', '###...##', '###.....', '#####...', '..#####.', '.....###', '.....###', '.######.',
    '..###...', '...#....',
  ],
  '1': ['..##..', '.###..', '..##..', '..##..', '..##..', '..##..', '..##..', '.####.'],
  '3': ['.####.', '##..##', '....##', '..###.', '....##', '....##', '##..##', '.####.'],
  '20': ['.####...####.', '##..##.##..##', '....##.##..##', '...##..##..##', '..##...##..##', '.##....##..##', '##.....##..##', '######..####.'],
  star: [
    '.....#.....', '....###....', '....###....', '###########', '.#########.', '..#######..', '..#######..', '.####.####.', '.##.....##.',
  ],
  anvil: ['##########.', '###########', '.#########.', '....###....', '....###....', '...#####...', '..#######..', '..#######..'],
  split: ['....##....', '...####...', '....##....', '..........', '.##....##.', '####..####', '.##....##.'],
  magnet: ['##.....##', '##.....##', '##.....##', '##.....##', '##.....##', '.##...##.', '..#####..'],
  bomb: ['.......#.#', '......#...', '....###.#.', '..######..', '.########.', '.########.', '.########.', '.########.', '..######..', '...####...'],
  snow: ['....#....', '.#..#..#.', '..#.#.#..', '...###...', '#########', '...###...', '..#.#.#..', '.#..#..#.', '....#....'],
  x2: ['.........####.', '#...#.....#..#', '.#.#.........#', '..#.......##..', '.#.#.....#....', '#...#....#####'],
  clover: ['..##.##..', '.###.###.', '.#######.', '..#####..', '.#######.', '.###.###.', '..##.##..', '....#....', '.....#...'],
  chain: ['.####......', '##..##.....', '#....#####.', '##..##..###', '.####....##', '.....##..##', '......####.'],
  prism: ['.....#.....', '....###....', '....#.#....', '...##.##...', '...#...#...', '..##...##..', '..#.....#..', '.#########.', '###########'],
  crown: ['#....#....#', '##..###..##', '###.###.###', '###########', '###########', '.#########.', '.#########.'],
  clone: ['.####.....', '#....#....', '#...####..', '#..#.#..#.', '.###.#...#', '...#.....#', '...#.....#', '....#####.'],
  diamond: ['..#####..', '.#..#..#.', '#########', '.#..#..#.', '..#.#.#..', '...###...', '....#....'],
  skull: ['..#####..', '.#######.', '##..#..##', '##..#..##', '#########', '.###.###.', '..#.#.#..', '..#####..'],
};

function emblemKey(id: CoinId): string {
  const e = COINS[id].art.emblem;
  if (e === 'num') return String(COINS[id].baseValue);
  if (e === 'giant') return '20';
  return e;
}

function canvas(w: number, h = w) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** 色を混ぜる */
function mix(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

/** 任意色から 5 段パレットを作る(スキルコインの本体色) */
function tintPal(hex: string): string[] {
  return [mix(hex, '#000000', 0.78), mix(hex, '#000000', 0.45), hex, mix(hex, '#ffffff', 0.35), mix(hex, '#ffffff', 0.75)];
}

type Grid = (string | null)[][];

/** 32×32 の各ピクセルを決める。戻り値: 色グリッドと高さグリッド */
function paint(id: CoinId): { col: Grid; hgt: number[][]; enamelMask: boolean[][] } {
  const def = COINS[id];
  const metal = def.art.metal;
  const rimPal = METAL_PAL[metal === 'enamel' ? (id === 'chain' || id === 'clone' ? 'silver' : 'gold') : metal];
  const skill = metal === 'enamel' || metal === 'black' || id === 'chain' || id === 'clone';
  const fieldPal = skill ? tintPal(def.art.color) : METAL_PAL[metal];
  const col: Grid = [];
  const hgt: number[][] = [];
  const enamelMask: boolean[][] = [];
  const c = (PX - 1) / 2;
  const R = PX / 2 - 0.3;
  for (let y = 0; y < PX; y++) {
    col.push([]);
    hgt.push([]);
    enamelMask.push([]);
    for (let x = 0; x < PX; x++) {
      const dx = x - c, dy = y - c;
      const d = Math.hypot(dx, dy);
      if (d > R) {
        col[y].push(null);
        hgt[y].push(0);
        enamelMask[y].push(false);
        continue;
      }
      // 左上から光
      const lit = (-dx - dy) / (Math.SQRT2 * R); // -1..1
      let color: string;
      let h: number;
      let en = false;
      if (d > R - 1.2) {
        color = rimPal[0];
        h = 0.7;
      } else if (d > R - 3.6) {
        // リム:左上が明るく右下が暗い
        color = lit > 0.45 ? rimPal[4] : lit > 0 ? rimPal[3] : lit > -0.5 ? rimPal[2] : rimPal[1];
        h = 1;
      } else if (d > R - 4.6) {
        // リム内側の段差(右下が明るい=凹み)
        color = lit > 0 ? rimPal[1] : rimPal[3];
        h = 0.55;
      } else {
        // フィールド:平らで少しディザ
        const dither = (x + y) % 2 === 0 && lit > 0.35 ? 3 : 2;
        color = fieldPal[lit < -0.55 && (x + y) % 2 === 0 ? 1 : dither];
        h = 0.6;
        en = skill;
      }
      col[y].push(color);
      hgt[y].push(h);
      enamelMask[y].push(en);
    }
  }
  // 模様を彫る
  const g = GLYPHS[emblemKey(id)] ?? GLYPHS.star;
  const gh = g.length, gw = Math.max(...g.map((r) => r.length));
  const scale = gw <= 7 && gh <= 8 ? 2 : 1;
  const ox = Math.round(c - (gw * scale) / 2 + 0.5), oy = Math.round(c - (gh * scale) / 2 + 0.5);
  const on = (x: number, y: number) => {
    const gx = Math.floor((x - ox) / scale), gy = Math.floor((y - oy) / scale);
    return gy >= 0 && gy < gh && gx >= 0 && gx < gw && g[gy][gx] === '#';
  };
  const pal = fieldPal;
  const engrave = def.art.metal === 'black' ? tintPal(def.art.accent) : null;
  for (let y = 0; y < PX; y++) {
    for (let x = 0; x < PX; x++) {
      if (!col[y][x]) continue;
      if (on(x, y)) {
        // 彫り:溝の底。左上の縁は影、右下は光が入る
        const shadowEdge = !on(x - 1, y) || !on(x, y - 1);
        if (engrave) col[y][x] = shadowEdge ? engrave[1] : engrave[2];
        else col[y][x] = shadowEdge ? pal[0] : pal[1];
        hgt[y][x] = 0.15;
        enamelMask[y][x] = false;
      } else if (on(x - 1, y - 1) || on(x - 1, y) || on(x, y - 1)) {
        // 溝の右下の縁 = ハイライト
        col[y][x] = pal[4];
      }
    }
  }
  return { col, hgt, enamelMask };
}

/** 素材パックのコインメッシュの UV 配置(coinMesh.json)に合わせたドットのアトラス */
export interface FaceUv { u: number; v: number; r: number }
export function makeCoinAtlas(id: CoinId, top: FaceUv, bottom: FaceUv): { color: HTMLCanvasElement; height: HTMLCanvasElement; mr: HTMLCanvasElement } {
  const def = COINS[id];
  const { col, hgt, enamelMask } = paint(id);
  const p = PROPS[def.art.metal];
  const cell = 4;
  // 面の直径がちょうど 32 ドット × cell になるサイズ
  const S = Math.round((PX * cell) / (top.r * 2));
  const color = canvas(S), height = canvas(S), mr = canvas(S);
  const cc = color.getContext('2d')!, hc = height.getContext('2d')!, mc = mr.getContext('2d')!;
  // 側面(残りの領域):ドットのギザ
  const pal = METAL_PAL[def.art.metal === 'enamel' ? (id === 'chain' || id === 'clone' ? 'silver' : 'gold') : def.art.metal];
  for (let x = 0; x < S; x += cell) {
    const groove = def.art.metal !== 'glass' && (x / cell) % 2 === 1;
    cc.fillStyle = groove ? pal[1] : pal[3];
    cc.fillRect(x, 0, cell, S);
    hc.fillStyle = groove ? '#404040' : '#c0c0c0';
    hc.fillRect(x, 0, cell, S);
  }
  mc.fillStyle = `rgb(0,${Math.round(p.rough * 255)},${Math.round(p.metal * 255)})`;
  mc.fillRect(0, 0, S, S);
  for (const f of [top, bottom]) {
    const ox = Math.round(f.u * S - (PX * cell) / 2), oy = Math.round(f.v * S - (PX * cell) / 2);
    for (let y = 0; y < PX; y++) {
      for (let x = 0; x < PX; x++) {
        // UV が左右反転しているので鏡像で描く
        const sx = PX - 1 - x;
        const v = col[y][sx];
        const px = ox + x * cell, py = oy + y * cell;
        if (!v) continue;
        cc.fillStyle = v;
        cc.fillRect(px, py, cell, cell);
        const h = Math.round(hgt[y][sx] * 255);
        hc.fillStyle = `rgb(${h},${h},${h})`;
        hc.fillRect(px, py, cell, cell);
        const en = enamelMask[y][sx];
        mc.fillStyle = `rgb(0,${Math.round((en ? 0.2 : p.rough) * 255)},${Math.round((en ? 0.05 : p.metal) * 255)})`;
        mc.fillRect(px, py, cell, cell);
      }
    }
  }
  return { color, height, mr };
}

export function makeCoinTextures(id: CoinId): CoinTextures {
  const def = COINS[id];
  const { col, hgt, enamelMask } = paint(id);
  const p = PROPS[def.art.metal];
  const color = canvas(PX), height = canvas(PX), mr = canvas(PX);
  const cc = color.getContext('2d')!, hc = height.getContext('2d')!, mc = mr.getContext('2d')!;
  // 円外は縁の色で埋めておく(ミップマップのにじみ対策)
  cc.fillStyle = METAL_PAL[def.art.metal][1];
  cc.fillRect(0, 0, PX, PX);
  hc.fillStyle = '#000';
  hc.fillRect(0, 0, PX, PX);
  for (let y = 0; y < PX; y++) {
    for (let x = 0; x < PX; x++) {
      const v = col[y][x];
      if (!v) continue;
      cc.fillStyle = v;
      cc.fillRect(x, y, 1, 1);
      const h = Math.round(hgt[y][x] * 255);
      hc.fillStyle = `rgb(${h},${h},${h})`;
      hc.fillRect(x, y, 1, 1);
      const en = enamelMask[y][x];
      const rough = Math.round((en ? 0.2 : p.rough) * 255);
      const metal = Math.round((en ? 0.05 : p.metal) * 255);
      mc.fillStyle = `rgb(0,${rough},${metal})`;
      mc.fillRect(x, y, 1, 1);
    }
  }
  // サムネ(4倍ドット、円の外は透明)
  const th = canvas(PX * 4);
  const tc = th.getContext('2d')!;
  for (let y = 0; y < PX; y++) {
    for (let x = 0; x < PX; x++) {
      const v = col[y][x];
      if (!v) continue;
      tc.fillStyle = v;
      tc.fillRect(x * 4, y * 4, 4, 4);
    }
  }
  return { color, height, mr, thumb: th.toDataURL('image/png') };
}

/** ドットのギザ(側面) */
export function makeEdgeTextures(metal: Metal, reeded: boolean): { color: HTMLCanvasElement; height: HTMLCanvasElement } {
  const W = 64, H = 4;
  const pal = METAL_PAL[metal];
  const color = canvas(W, H), height = canvas(W, H);
  const c = color.getContext('2d')!, h = height.getContext('2d')!;
  for (let x = 0; x < W; x++) {
    const groove = reeded && x % 2 === 1;
    for (let y = 0; y < H; y++) {
      c.fillStyle = y === 0 || y === H - 1 ? pal[1] : groove ? pal[1] : pal[3];
      c.fillRect(x, y, 1, 1);
      h.fillStyle = groove ? '#404040' : '#c0c0c0';
      h.fillRect(x, y, 1, 1);
    }
  }
  return { color, height };
}

/** 絵文字などを小さく描いてドット化したアイコン */
export function pixelIcon(text: string, size = 16, scale = 4): string {
  const s = canvas(size);
  const x = s.getContext('2d')!;
  x.font = `${size - 2}px sans-serif`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(text, size / 2, size / 2 + 1);
  // アルファを 2 値化
  const img = x.getImageData(0, 0, size, size);
  for (let i = 3; i < img.data.length; i += 4) img.data[i] = img.data[i] > 110 ? 255 : 0;
  x.putImageData(img, 0, 0);
  const big = canvas(size * scale);
  const b = big.getContext('2d')!;
  b.imageSmoothingEnabled = false;
  // 1px の黒縁
  b.filter = 'brightness(0)';
  for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) b.drawImage(s, ox * scale, oy * scale, size * scale, size * scale);
  b.filter = 'none';
  b.drawImage(s, 0, 0, size * scale, size * scale);
  return big.toDataURL('image/png');
}
