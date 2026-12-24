import type { Meta } from '../core/save';
/** Presents: each can be taken once. Add new ones at the top; an id is never used again. */
export interface Gift { id: string; title: string; stones?: number; gold?: number }
export const GIFTS: Gift[] = [
  { id: 'title', title: 'タイトル画面 きねん', stones: 300 },
];
/** News, newest first. `n` counts up: everything above the last one read is new. */
export interface News { n: number; date: string; title: string; text: string }
export const NEWS: News[] = [
  { n: 7, date: '12/25', title: 'フィールドが 10種に なりました', text: '海辺・桜の里・砂漠・夜の花畑・雪原が ふえました。' },
  { n: 6, date: '12/25', title: '固有スキルが つきました', text: 'キャラごとに ひとつ。ほかのスキルは 4枠です。' },
  { n: 5, date: '12/25', title: '閉じている間も 進みます', text: '勝てるステージまで 自動で進みます（12時間まで）。' },
  { n: 4, date: '12/25', title: '+1〜+15 に なりました', text: '同じものが出るたびに +1。石も 少し多く もらえます。' },
  { n: 3, date: '12/24', title: 'タイトル画面ができました', text: 'きねんの プレゼントを おくりました。' },
  { n: 2, date: '12/24', title: '剣の持ちかたを なおしました', text: '手から ずれていた剣を しっかり にぎります。' },
  { n: 1, date: '12/24', title: '省電力モード', text: '葉っぱのボタンで 画面を休ませて 戦えます。' },
];
export const giftsLeft = (m: Meta) => GIFTS.filter((g) => !m.got.includes(g.id));
export const newsLeft = (m: Meta) => NEWS.filter((x) => x.n > m.news).length;
export function takeGift(m: Meta, id: string) {
  const g = giftsLeft(m).find((x) => x.id === id); if (!g) return null;
  m.got.push(g.id); m.stones += g.stones ?? 0; m.gold += g.gold ?? 0; return g;
}
