// 作物と畑(ステージ)の一覧

export interface Crop {
  id: string;
  name: string;
  model: string; // 畑に生えている姿
  fruit: string; // 刈ったときに飛ぶ実
  leaf: string; // 刈ったときに散る葉
  hp: number;
  value: number;
  scale: number;
  sink: number; // 根菜を土に埋める深さ
}

const c = (id: string, name: string, hp: number, value: number, o: Partial<Crop> = {}): Crop => ({
  id, name, hp, value, model: id, fruit: 'p_' + id, leaf: 'l_' + id, scale: 1, sink: 0, ...o,
});

export const CROPS: Crop[] = [
  c('grass', '草', 1, 1, { fruit: 'grass', leaf: 'l_corn', scale: 1.25 }),
  c('grassGold', '穂草', 3, 4, { fruit: 'grassGold', leaf: 'l_wheat', scale: 1.25 }),
  c('wheat', '小麦', 14, 10),
  c('onion', '玉ねぎ', 30, 24, { leaf: 'l_corn', sink: 0.12 }),
  c('carrot', 'にんじん', 160, 80, { sink: 0.38 }),
  c('tomato', 'トマト', 260, 140),
  c('potato', 'じゃがいも', 420, 240, { leaf: 'l_tomato', sink: 0.1 }),
  c('corn', 'とうもろこし', 4500, 950),
  c('watermelon', 'スイカ', 9000, 2000, { fruit: 'watermelon', leaf: 'l_pumpkin' }),
  c('pumpkin', 'かぼちゃ', 45000, 8500),
  c('pineapple', 'パイナップル', 90000, 18000, { fruit: 'pineapple', leaf: 'l_corn' }),
];

export interface Boss {
  name: string;
  model: string;
  hp: number;
  value: number; // 倒したときのコイン
  seeds: number; // 初めて倒したときの金の種
  radius: number;
  scale: number;
  sink: number;
}

export interface Field {
  name: string;
  crops: [number, number][]; // [作物の番号, 出やすさ]
  gauge: number; // ぬしが出るまでに刈る数
  boss: Boss;
  sky: [string, string]; // 背景(昼・夕方)
  soil: string; // 土の色み
  grass: string; // まわりの草の色
}

export const FIELDS: Field[] = [
  {
    name: 'はらっぱ', crops: [[0, 7], [1, 3]], gauge: 770,
    boss: { name: '大切りかぶ', model: 'stump', hp: 430, value: 1800, seeds: 3, radius: 1.35, scale: 3.4, sink: 0 },
    sky: ['#a9dcc3', '#f3b48c'], soil: '#c9b08a', grass: '#8fcb5b',
  },
  {
    name: '麦畑', crops: [[2, 7], [3, 3]], gauge: 5200,
    boss: { name: '大わら山', model: 'haystack', hp: 3400, value: 400000, seeds: 5, radius: 1.35, scale: 2.9, sink: 0 },
    sky: ['#bfe3ee', '#f7b377'], soil: '#dcb27c', grass: '#b7cf5c',
  },
  {
    name: '野菜畑', crops: [[4, 5], [5, 3], [6, 2]], gauge: 30000,
    boss: { name: '大にんじん', model: 'p_carrot', hp: 640000, value: 86000000, seeds: 8, radius: 1.3, scale: 8, sink: 1.5 },
    sky: ['#b9e2c9', '#f0a48b'], soil: '#a9754f', grass: '#6fbf5a',
  },
  {
    name: '夏の畑', crops: [[7, 6], [8, 4]], gauge: 95000,
    boss: { name: '大スイカ', model: 'watermelon', hp: 3500000, value: 7600000000, seeds: 12, radius: 1.7, scale: 4.6, sink: 0.15 },
    sky: ['#8fd6ea', '#ffa77a'], soil: '#c98f5a', grass: '#52b863',
  },
  {
    name: 'みのりの丘', crops: [[9, 6], [10, 4]], gauge: 240000,
    boss: { name: '黄金の大かぼちゃ', model: 'p_pumpkin', hp: 1800000000, value: 910000000000, seeds: 30, radius: 2.0, scale: 7.2, sink: 0.2 },
    sky: ['#f2cf9a', '#e58a86'], soil: '#a8623f', grass: '#d59a45',
  },
];

// 畑の広さ(横・奥行き)
export const SIZES: [number, number][] = [[8, 6], [10, 7], [12, 8], [15, 10], [18, 12], [21, 14], [24, 16]];
