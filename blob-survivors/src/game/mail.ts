import type { Meta } from '../core/save';
import { MAX_STAGE, stage } from './meta';
/** Presents: each can be taken once. Add new ones at the top; an id is never used again. `from`, `to`: first and last day (local date, YYYY-MM-DD). */
export interface Gift { id: string; title: string; stones?: number; gold?: number; from?: string; to?: string }
export const GIFTS: Gift[] = [
  { id: 'ny27', title: 'お年玉', stones: 1000, from: '2027-01-01', to: '2027-01-07' },
  { id: 'xmas26', title: 'クリスマス プレゼント', stones: 1000, from: '2026-12-24', to: '2026-12-31' },
  { id: 'steep2', title: '難易度アップの おうえん', stones: 1000 },
  { id: 'steep', title: '3章からの おうえん', stones: 600 },
  { id: 'sorry1', title: 'ふぐあいの おわび', stones: 300 },
  { id: 'fields', title: 'フィールド10種 きねん', stones: 300 },
  { id: 'sig', title: '固有スキル きねん', stones: 300 },
  { id: 'title', title: 'タイトル画面 きねん', stones: 300 },
];
/** News, newest first. `n` counts up: everything above the last one read is new. */
export interface News { n: number; date: string; title: string; text: string }
export const NEWS: News[] = [
  { n: 17, date: '12/26', title: 'スキルの名前を カタカナに', text: '固有スキルも ふつうのスキルも、名前を ぜんぶカタカナに そろえました。効果は 同じです。' },
  { n: 16, date: '12/26', title: '帯の剣が そうび中の剣に', text: '固有スキルの帯で、いま そうびしている剣を かまえるように なりました。' },
  { n: 15, date: '12/26', title: '固有スキルの帯が 新しくなりました', text: '筆あとの上に 剣をかまえたキャラが とびこみます。暗い服や岩が 黒くつぶれる問題も 直しました。' },
  { n: 14, date: '12/26', title: 'マジックミサイルが 流れ星に', text: 'くるくる回る星が 敵を追いかけて、当たると はじけます。' },
  { n: 13, date: '12/26', title: '敵の技が ふえました', text: 'ボスに 新しい技が 14種類。雑魚も 突進や 弓矢、爆弾で 攻めてきます。' },
  { n: 12, date: '12/26', title: '固有スキルの演出を 小さく', text: '大きいカットインを やめて、画面の上に 細く出します。' },
  { n: 11, date: '12/26', title: '3章から もっと強敵に', text: '章が進むほど 差がひらきます。5章からは ゴールドも ふえます。' },
  { n: 10, date: '12/26', title: 'メニュー中も 戦いつづけます', text: '固有スキルの名前も 新しくしました。' },
  { n: 9, date: '12/26', title: '3章から 敵がぐんと強く', text: '6章からは もらえるゴールドも ふえます。固有スキルのカットインも 新しくなりました。' },
  { n: 8, date: '12/25', title: 'プレゼントが 毎日 とどきます', text: '7日間 とっておけます。土日は 少し豪華です。' },
  { n: 7, date: '12/25', title: 'フィールドが 10種に なりました', text: '海辺・桜の里・砂漠・夜の花畑・雪原が ふえました。' },
  { n: 6, date: '12/25', title: '固有スキルが つきました', text: 'キャラごとに ひとつ。ほかのスキルは 4枠です。' },
  { n: 5, date: '12/25', title: '閉じている間も 進みます', text: '勝てるステージまで 自動で進みます（12時間まで）。' },
  { n: 4, date: '12/25', title: '+1〜+15 に なりました', text: '同じものが出るたびに +1。石も 少し多く もらえます。' },
  { n: 3, date: '12/24', title: 'タイトル画面ができました', text: 'きねんの プレゼントを おくりました。' },
  { n: 2, date: '12/24', title: '剣の持ちかたを なおしました', text: '手から ずれていた剣を しっかり にぎります。' },
  { n: 1, date: '12/24', title: '省電力モード', text: '葉っぱのボタンで 画面を休ませて 戦えます。' },
];
const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const KEEP = 7;
/** One present a day, newest first, kept for a week: stones, on Wednesday and Saturday gold worth some fights as well, more on the weekend. */
function daily(m: Meta, now: Date): Gift[] {
  const l: Gift[] = [], S = stage(Math.min(MAX_STAGE, m.cleared + 1)); if (!m.since) m.since = day(now);
  for (let k = 0; k < KEEP; k++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - k), id = day(d), w = d.getDay(); if (id < m.since) break;
    l.push({ id: 'd' + id, title: `${d.getMonth() + 1}/${d.getDate()}の プレゼント`, stones: w === 0 || w === 6 ? 300 : 150, gold: w === 3 ? S.gold * 10 : w === 6 ? S.gold * 20 : undefined });
  }
  return l;
}
export function giftsLeft(m: Meta, now = new Date()) {
  const t = day(now); return [...daily(m, now), ...GIFTS.filter((g) => (!g.from || t >= g.from) && (!g.to || t <= g.to))].filter((g) => !m.got.includes(g.id));
}
export const newsLeft = (m: Meta) => NEWS.filter((x) => x.n > m.news).length;
export function takeGift(m: Meta, id: string) {
  const g = giftsLeft(m).find((x) => x.id === id); if (!g) return null;
  // daily ones taken long ago cannot come back: no need to remember them
  const old = 'd' + day(new Date(Date.now() - 30 * 864e5)); m.got = m.got.filter((x) => !/^d\d{4}-/.test(x) || x > old); m.got.push(g.id); m.stones += g.stones ?? 0; m.gold += g.gold ?? 0; return g;
}
