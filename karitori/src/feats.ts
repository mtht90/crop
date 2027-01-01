// 実績。3つの農場で共通。とると、木の台にのった飾りが棚にならぶ
import { CROPS, NODES, TRACKS } from './data';
import { tr } from './lang';
import { TRY, type Game } from './state';

/** 飾りの形。作物の番号か、道具の名前。gold: 金色 */
export type Figure = { k: number | string; gold?: boolean };
/** ゲームの中の出来事で決まる実績 */
export type Event = 'giant' | 'full' | 'rail' | 'back' | 'cart' | 'boom' | 'ham' | 'slap' | 'stomp' | 'gasp' | 'late';
type Feat = { id: string; name: string; desc: string; fig: Figure; /** 毎秒しらべる条件 */ ok?: (g: Game, own: number, base: number) => boolean; /** [いまの数, めざす数] */ to?: (g: Game) => [number, number]; /** とるまで、名前をかくす */ secret?: boolean };
const feat = (id: string, name: string, desc: string, k: number | string, more: Omit<Feat, 'id' | 'name' | 'desc' | 'fig'> & { gold?: boolean } = {}): Feat => { const { gold, ...r } = more; return { id, name, desc, fig: { k, gold }, ...r }; };
const all = (n: number) => (g: Game): [number, number] => [g.picked, n], hired = (g: Game) => g.hands.filter((q) => q.paid > 0).length;
/** 棚の左上から順に。9つで1段 */
export const FEATS: Feat[] = [
  feat('one', tr('はじめの一本'), tr('作物を1本抜く'), 0, { ok: (g) => g.picked > 0 }),
  feat('pick3', tr('千本抜き'), tr('作物を1,000本抜く'), 2, { to: all(1000) }),
  feat('pick5', tr('十万本の山'), tr('作物を100,000本抜く'), 3, { to: all(100000) }),
  feat('pick7', tr('大地がからっぽ'), tr('作物を10,000,000本抜く'), 0, { gold: true, to: all(1e7) }),
  feat('seeds', tr('種のコレクター'), tr('7種類の種をすべて買えるようにする'), 4, { to: (g) => [CROPS.filter((_, c) => g.has(c)).length, CROPS.length] }),
  feat('kinds', tr('なんでも屋'), tr('7種類の作物を、1日ですべて売る'), 'crop', { to: (g) => [g.rec.sold.filter((n) => n > 0).length, CROPS.length] }),
  feat('fresh', tr('朝どれ一番'), tr('とれたてを、1日に1,000個売る'), 1, { to: (g) => [g.rec.fresh, 1000] }),
  feat('gold', tr('一攫千金'), tr('金の作物を穴に入れる'), 5, { gold: true, ok: (g) => g.rec.gold > 0 }),
  feat('giant', tr('よいしょ'), tr('巨大作物を穴に落とす'), 6),

  feat('full', tr('満タン'), tr('木箱をいっぱいにして、穴へ落とす'), 'crate'),
  feat('streak', tr('流れ作業'), tr('間をあけずに、300個つづけて穴へ入れる'), 'spring', { to: (g) => [Math.floor(g.streak), 300] }),
  feat('rail', tr('穴まで直通'), tr('コンベアで、作物を穴まで届ける'), 'belt'),
  feat('bots', tr('ルンバ一家'), tr('ルンバを4台そろえる'), 'bot', { to: (g) => [g.bots, 4] }),
  feat('back', tr('小さな乗りもの'), tr('ルンバの背中に乗る'), 'back'),
  feat('arms', tr('腕の見せどころ'), tr('アームを6台ならべる'), 'arm', { to: (g) => [g.arms.length, 6] }),
  feat('cart', tr('山もり'), tr('草刈り機の荷台をいっぱいにする'), 'mower'),
  feat('comb', tr('草刈り機の王さま'), tr('コンバインを手に入れる'), 'blade', { ok: (g) => g.own.has('mw11') }),
  feat('idle', tr('なにもしない一日'), tr('自分では1本も抜かずに、1日で$1,000,000かせぐ'), 'sort', { ok: (g, own, base) => !own && g.rec.coins - g.rec.prize - base >= 1e6 }),

  feat('hands', tr('大所帯'), tr('農夫を3人いっしょに働かせる'), 'folk', { to: (g) => [hired(g), 3] }),
  feat('ham', tr('ひと振り五十本'), tr('ハンマーのひと振りで、50本抜く'), 'hammer'),
  feat('boom', tr('大漁'), tr('ボマー1つで、100本抜く'), 'bomb'),
  feat('muck', tr('土づくり'), tr('土の質をいちばん上まで上げる'), 'sack', { ok: (g) => SOILS.every((n) => g.own.has(n)) }),
  feat('land', tr('地平線まで'), tr('畑をいちばん広くする'), 'land', { to: (g) => [LANDS.filter((n) => g.own.has(n)).length, LANDS.length] }),
  feat('slap', tr('ごめんなさい'), tr('農夫をなぐる'), 'hand', { secret: true }),
  feat('stomp', tr('もったいない'), tr('跳んで、作物を踏みつぶす'), 'flat', { secret: true }),
  feat('gasp', tr('へとへと'), tr('スタミナを使い切る'), 'can', { secret: true }),
  feat('late', tr('夜ふかし'), tr('真っ暗になってから、2分外にいる'), 'lantern', { secret: true }),

  feat('breed', tr('新しい品種'), tr('自分で作った品種を、畑にまく'), 'pot', { ok: (g) => g.lab.breed.some(Boolean) }),
  feat('study', tr('研究者'), tr('1つの作物の粒を、6つとも見きわめる'), 'scope', { to: (g) => [Math.max(...g.lab.mark.map((m) => m.filter((v) => v === 2).length)), 6] }),
  feat('best', tr('最高傑作'), tr('早さも長もちも、いちばん上の品種をまく'), 'tubes', { ok: (g) => g.lab.breed.some((b, c) => !!b && g.fruit(c, b.g).every((v) => v >= 5)) }),
  feat('fair', tr('農家の誇り'), tr('品評会で1位になる'), 'cup', { ok: (g) => g.cups > 0 }),
  feat('fairs', tr('殿堂入り'), tr('7種類すべてで、品評会の1位をとる'), 'cups', { to: (g) => [g.wins.filter((n) => n > 0).length, CROPS.length] }),
  feat('rich', tr('億万長者'), tr('1日で$1,000,000,000かせぐ'), 'coin', { ok: (g) => g.rec.coins >= 1e9 }),
  feat('tree', tr('枝の先まで'), tr('スキルツリーをすべて買う'), 'board', { to: (g) => [NODES.filter((n) => g.own.has(n.id)).length, NODES.length] }),
  feat('move', tr('引っこし'), tr('農場を売る'), 'handcart', { ok: (g) => g.farm > 1 || g.moving }),
  feat('paid', tr('完済'), tr('借金を返す'), 'hut', { gold: true, ok: (g) => g.paid }),
];
const LANDS = TRACKS[0].nodes.map((n) => n.id), SOILS = TRACKS[1].nodes.map((n) => n.id), KEY = 'karitori.feats';

export class Feats {
  /** とった実績と、その順番 */ readonly got = new Map<string, number>(); private t = 0; /** きょう、自分の手や道具で抜いた数 */ own = 0; private day = -1; /** 朝いちばんの、きのうの後払いの分 */ private base = 0; private seen = new Set<Event>(); /** 夜に外にいる秒 */ private dark = 0;
  onGet: (l: Feat[]) => void = () => {};
  constructor() { try { const d = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (d && typeof d === 'object') for (const f of FEATS) if (Number.isFinite(d[f.id])) this.got.set(f.id, d[f.id]); } catch { /* 読めないときは、はじめから */ } }
  /** 取ったあとも、起きるたびに呼ばれる */ onHit: (e: Event) => void = () => {};
  hit(e: Event) { this.onHit(e); if (TRY < 0 && !this.got.has(e)) this.seen.add(e); }
  /** 毎コマ呼ぶ。1秒に1回だけしらべる */
  update(dt: number, g: Game) {
    if (g.day !== this.day) { this.own = this.day < 0 && g.rec.got.some((n) => n > 0) ? 1 : 0; this.day = g.day; this.base = g.rec.coins; this.dark = 0; }
    if (g.dark) { if ((this.dark += dt) > 120) this.hit('late'); } if ((this.t -= dt) > 0) return; this.t = 1; this.check(g);
  }
  check(g: Game) {
    if (TRY >= 0) return; // テストモードでは、とれない
    const l = FEATS.filter((f) => !this.got.has(f.id) && (this.seen.has(f.id as Event) || f.ok?.(g, this.own, this.base) || (!f.ok && f.to && f.to(g)[0] >= f.to(g)[1]))); if (!l.length) return;
    for (const f of l) this.got.set(f.id, Date.now()); this.seen.clear(); try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(this.got))); } catch { /* なし */ } this.onGet(l);
  }
}
