// 携帯に届くメール。話の筋(父の借金)と、そのときに合ったヒント、ひとりごと。朝に1通ずつ届く
import { DEBT, usd } from './data';
import { codeOf, label } from './keys';
import { tr } from './lang';
import { TRY, type Game } from './state';

export type From = 'bank' | 'mother' | 'shop' | 'hand';
export const NAMES: Record<From, string> = { bank: tr('銀行'), mother: tr('母'), shop: tr('店'), hand: tr('農夫') };
/** その日に起きたこと。翌朝のメールに使う */
export type Mark = 'stomp' | 'gasp' | 'late' | 'slap' | 'boom';
type Mail = { id: string; from: From; text: () => string; /** 届く条件 */ ok: (g: Game) => boolean };
const m = (id: string, from: From, text: () => string, ok: Mail['ok']): Mail => ({ id, from, text, ok });
const own = (id: string) => (g: Game) => g.own.has(id), use = () => label(codeOf('use')), days = (n: number) => (g: Game) => g.past + g.day >= n, did = (k: Mark) => (g: Game) => g.marks.includes(k);
/** 上にあるほど先に届く。話 → きのうのこと → 買った物の使いかた → ひとりごと */
export const MAILS: Mail[] = [
  m('debt', 'bank', () => tr`お父さまの借金は ${usd(DEBT)} です。農場の売上から、ご返済ください。`, () => true),
  m('start', 'mother', () => tr('お父さんの農場、たのんだよ。にんじんが、もう食べごろのはず。'), () => true),
  m('paid', 'bank', () => tr('全額、たしかに受け取りました。ありがとうございました。'), (g) => g.paid),
  m('paid2', 'mother', () => tr('おつかれさま。お父さんも、よろこんでると思う。'), (g) => g.paid),
  m('ready', 'bank', () => tr('ご返済の額がそろいました。お手続きは、小屋のスキルツリーの画面からどうぞ。'), (g) => !g.paid && g.coins >= DEBT),
  m('sold', 'mother', () => tr('お父さんの農場、売ったんだね。新しい所でも、体に気をつけて。'), (g) => g.farm > 1),

  m('hurt', 'hand', () => tr('きのうの、まだ痛いです。'), did('slap')),
  m('owed', 'hand', () => tr('けさの日当、まだもらってません。'), (g) => g.owed > 0),
  m('rot', 'mother', () => tr('抜いた野菜、置いたまま寝たでしょう。朝にはだめになるから、その日のうちに売りなさい。'), (g) => g.spilt >= 3 && !g.st.line),
  m('stomp', 'mother', () => tr('畑の中で跳ねないの。野菜がつぶれるから。'), did('stomp')),
  m('gasp', 'mother', () => tr('走りっぱなしは、だめ。息が切れたら少し休みなさい。'), did('gasp')),

  m('seeds', 'shop', () => tr('種、切れてませんか。うちで売ってます。小屋のとなりです。'), (g) => g.seeds.reduce((a, b) => a + b, 0) < 12),
  m('water', 'mother', () => tr('水をやらないと、ほとんど育たないよ。じょうろに、井戸の水をくんでね。'), days(2)),
  m('crate', 'shop', () => tr('木箱は、右クリックで持てます。持ったまま作物の上を通ると、中に入ります。'), own('b3')),
  m('fork', 'shop', () => tr('熊手フォーク、どうですか。1本ずつ抜いてたのが、うそみたいでしょう。'), own('t1')),
  m('late', 'mother', () => tr('夜まで外にいたの？ 暗くなったら、もう売れないんだから寝なさい。'), did('late')),
  m('belt', 'shop', () => tr('コンベア、玄関に置いておきました。4のキーで、好きな所に敷けます。'), own('n1')),
  m('soil', 'shop', () => tr('育ちが遅いのは、土がやせてるからです。うちで土も直せます。'), (g) => days(8)(g) && !g.own.has('f5')),
  m('over', 'shop', () => tr('夕やけ残業をとると、日が沈むまで売れます。もうひとがんばり、できますよ。'), (g) => g.own.has('n1') && !g.own.has('o1')),
  m('bot', 'shop', () => tr('ルンバは、抜くだけです。抜いた作物は、ひろってあげてください。充電台は、畑の近くがいいです。'), (g) => g.own.has('rb1') && !g.own.has('ra1')),
  m('vac', 'shop', () => tr('掃除機は、落ちてる作物も吸えます。コンベアの前で離すと、そのまま流れます。'), own('v1')),
  m('auto', 'shop', () => tr('自動で種をまくと、種もどんどん減ります。買い足しをわすれずに。'), own('a1')),
  m('arm', 'shop', () => tr('アームは、コンベアのすぐ横に置いてください。ルンバのかごを、あけてくれます。'), own('ra1')),
  m('mow', 'mother', () => tr('草刈り機、買ったの？ お父さんも、ずっとほしがってた。'), own('mw1')),
  m('dump', 'shop', () => tr('草刈り機の荷台は、左クリックでどこにでもあけられます。'), own('mw1')),
  m('spr', 'shop', () => tr('スプリンクラーは、すき間なくならべると、もう水やりはいりません。'), own('sp1')),
  m('hire', 'shop', () => tr`人手がいるなら、ひとり紹介します。日当は、本人に${use()}で話しかけて決めてください。`, own('fm1')),
  m('hired', 'hand', () => tr('やとってくれて、ありがとうございます。がんばります。'), (g) => g.hands.some((q) => q.w > 0)),
  m('rich', 'hand', () => tr('こんなにもらって、いいんですか。'), (g) => g.hands.some((q) => q.w >= 9)),
  m('boom', 'mother', () => tr('きのう、すごい音がしたって聞いたけど。畑は無事？'), did('boom')),
  m('house', 'shop', () => tr('畑で花の咲いた株を見つけたら、手で抜いて温室の鉢へ。かけ合わせると、新しい品種になります。'), own('gh1')),
  m('fair', 'shop', () => tr('もうすぐ品評会です。出す作物は、重いほど勝てます。'), (g) => days(97)(g) && !days(101)(g)),
  m('sell', 'shop', () => tr('農場ごと買いたい、という人がいます。売る気があれば、小屋の画面から。'), (g) => g.canSell),

  m('b4', 'bank', () => tr('ご返済の予定は、いかがでしょうか。'), (g) => g.earned >= 1e4),
  m('eat', 'mother', () => tr('ちゃんと食べてる？ 売り物ばかり見てないで、たまには自分でも食べなさい。'), days(7)),
  m('dad', 'mother', () => tr('お父さん、借金のことは最後まで言わなかったのよ。'), days(16)),
  m('b6', 'bank', () => tr('順調と、うかがっております。ご返済を、お待ちしております。'), (g) => g.earned >= 1e7),
  m('wide', 'mother', () => tr('畑、お父さんのころより、ずっと広くなったね。'), own('f8')),
  m('call', 'mother', () => tr('たまには電話してね。'), days(34)),
  m('b9', 'bank', () => tr('窓口の者が、みなおどろいております。'), (g) => g.earned >= 1e9),
  m('sky', 'mother', () => tr('テレビで、うちの畑が映ってたよ。空から見ても、端が見えなかった。'), own('f14')),
  m('b12', 'bank', () => tr('あと少し、とは申しませんが、見えてまいりました。'), (g) => g.earned >= 1e13),
  m('rest', 'mother', () => tr('無理しないでね。借金より、体が先だよ。'), days(70)),
];
export const MAIL = new Map(MAILS.map((q) => [q.id, q]));

/** 農場を開いたとき。前の版の記録とテストモードでは、もう合わないヒントは届いたことにする */
export function settle(g: Game) {
  if (g.mail && TRY < 0) return; if (TRY === 0) { g.mail = []; return; } if (!g.mail && TRY < 0 && g.day === 1 && g.farm === 1 && !g.picked) { g.mail = []; return; }
  g.mail = [['debt', 1], ['start', 1]]; const l = MAILS.filter((q) => q.ok(g)).map((q) => q.id); g.told = TRY > 0 ? l.filter((id) => !['crate', 'fork', 'belt', 'bot', 'vac', 'auto', 'arm', 'dump', 'spr', 'hire', 'house', 'sell'].filter((_, i) => i === TRY - 1).includes(id)) : l;
}
/** 使いかたのメール。ほかのメールがあった朝にも、いっしょに届く */
const GUIDE = new Set(MAILS.slice(MAILS.findIndex((q) => q.id === 'seeds'), MAILS.findIndex((q) => q.id === 'b4')).map((q) => q.id));
/** 朝に届く分。1通か2通 */
export function deliver(g: Game): number {
  const box = (g.mail ??= []), got = (id: string) => box.some((q) => q[0] === id) || g.told.includes(id), all = MAILS.filter((q) => !got(q.id) && q.ok(g)), l = all.slice(0, box.length ? 1 : 2); if (box.length && l[0] && !GUIDE.has(l[0].id)) { const q = all.find((e) => GUIDE.has(e.id)); if (q) l.push(q); } for (const q of l) box.push([q.id, g.past + g.day]); g.marks = []; return l.length;
}
