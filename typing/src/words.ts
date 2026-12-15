// お題。ジャンルごとの手書きの言葉と、組み合わせで作る文。
// 「表示|よみ」の形で 1 行に 1 つ(よみが表示と同じなら「|」から後ろは省ける)。
import food from './words/food';
import life from './words/life';
import nature from './words/nature';
import school from './words/school';
import hobby from './words/hobby';
import places from './words/places';
import proverbs from './words/proverbs';
import sentences from './words/sentences';
import science from './words/science';
import history from './words/history';
import culture from './words/culture';
import society from './words/society';
import world from './words/world';
import trivia from './words/trivia';
import trend from './words/trend';
import kotoba from './words/kotoba';
import tech from './words/tech';

export type Word = { text: string; kana: string; tag?: string };

/** 題目の選び方(タイトルで切りかえる) */
export type Genre = 'all' | 'kyoyo' | 'trend' | 'kurashi' | 'kotoba';
export const GENRES: [Genre, string][] = [
  ['all', 'ぜんぶ'],
  ['kyoyo', '教養'],
  ['trend', '最近の言葉'],
  ['kurashi', 'くらし'],
  ['kotoba', 'ことば'],
];

// [中身, 小さく出す見出し, 入るジャンル]
const SOURCES: [string, string, Genre][] = [
  [science, '科学', 'kyoyo'],
  [history, '歴史', 'kyoyo'],
  [culture, '芸術・文学', 'kyoyo'],
  [society, '経済・社会', 'kyoyo'],
  [world, '世界・地理', 'kyoyo'],
  [trivia, '豆知識', 'kyoyo'],
  [trend, '最近の言葉', 'trend'],
  [tech, 'IT・ネット', 'trend'],
  [food, '食べもの', 'kurashi'],
  [life, 'くらし', 'kurashi'],
  [nature, '自然', 'kurashi'],
  [school, '学校', 'kurashi'],
  [hobby, '趣味', 'kurashi'],
  [places, '場所', 'kurashi'],
  [sentences, 'ひとこと', 'kurashi'],
  [proverbs, 'ことわざ', 'kotoba'],
  [kotoba, 'ことば', 'kotoba'],
];

function parse(raw: string, tag?: string): Word[] {
  return raw
    .trim()
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [text, kana] = l.split('|');
      return { text, kana: kana ?? text, tag };
    });
}

const seen = new Set<string>();
const BY_GENRE = new Map<Genre, Word[]>(GENRES.map(([g]) => [g, []]));
for (const [raw, tag, g] of SOURCES)
  for (const w of parse(raw, tag)) {
    if (seen.has(w.text)) continue;
    seen.add(w.text);
    BY_GENRE.get(g)!.push(w);
    BY_GENRE.get('all')!.push(w);
  }
export const WORDS: Word[] = BY_GENRE.get('all')!;

// ---------- 組み合わせて作る文 ----------
const P = (s: string) => parse(s.replace(/,/g, '\n'));
const WHO = P(`ねこ,いぬ,うさぎ,ペンギン,先生|せんせい,勇者|ゆうしゃ,ロボット,おばあちゃん,弟|おとうと,妹|いもうと,店長|てんちょう,宇宙人|うちゅうじん,魔法使い|まほうつかい,忍者|にんじゃ,パンダ,子ぐま|こぐま,となりの人|となりのひと,社長|しゃちょう,王様|おうさま,お姫様|おひめさま,かっぱ,おばけ,名探偵|めいたんてい,料理人|りょうりにん,新入生|しんにゅうせい,子ねこ|こねこ,はりねずみ,雪だるま|ゆきだるま,海賊|かいぞく,怪獣|かいじゅう,カピバラ,しろくま,ひよこ,たぬき,きつね,おじいちゃん,転校生|てんこうせい,アイドル,宇宙飛行士|うちゅうひこうし,カメラマン`);
const WHERE = P(`公園で|こうえんで,屋上で|おくじょうで,図書館で|としょかんで,台所で|だいどころで,駅前で|えきまえで,海辺で|うみべで,森の中で|もりのなかで,宇宙で|うちゅうで,夢の中で|ゆめのなかで,教室で|きょうしつで,こたつで,雲の上で|くものうえで,商店街で|しょうてんがいで,温泉で|おんせんで,お城で|おしろで,屋台で|やたいで,ベランダで,秘密基地で|ひみつきちで,電車の中で|でんしゃのなかで,砂浜で|すなはまで,遊園地で|ゆうえんちで,山の上で|やまのうえで,月面で|げつめんで,カフェで|かふぇで,縁側で|えんがわで,屋根の上で|やねのうえで,川のほとりで|かわのほとりで,ステージで|すてーじで,コンビニで|こんびにで,お風呂で|おふろで`);
const DID = P(`ケーキを焼いた|けーきをやいた,昼寝をしている|ひるねをしている,歌っている|うたっている,ダンスを踊った|だんすをおどった,本を読んでいる|ほんをよんでいる,手紙を書いた|てがみをかいた,宝物を見つけた|たからものをみつけた,かくれんぼ中|かくれんぼちゅう,星を数えている|ほしをかぞえている,ラーメンをすすった|らーめんをすすった,おにぎりを食べた|おにぎりをたべた,空を見上げた|そらをみあげた,迷子になった|まいごになった,絵を描いている|えをかいている,ピアノを弾いた|ぴあのをひいた,魔法を唱えた|まほうをとなえた,写真を撮った|しゃしんをとった,雪だるまを作った|ゆきだるまをつくった,花を育てている|はなをそだてている,タイピングを練習中|たいぴんぐをれんしゅうちゅう,くしゃみをした,寝ぐせを直している|ねぐせをなおしている,宿題を忘れた|しゅくだいをわすれた,釣りをしている|つりをしている,お茶を飲んでいる|おちゃをのんでいる,鼻歌を歌う|はなうたをうたう,スキップした|すきっぷした,転んでしまった|ころんでしまった,笑い転げた|わらいころげた,待ち合わせ中|まちあわせちゅう,あくびをした,ひと休みしている|ひとやすみしている,手を振っている|てをふっている,こっそり踊っている|こっそりおどっている,プリンを分けてくれた|ぷりんをわけてくれた`);
const ADJ = P(`ふわふわの,ちいさな,大きな|おおきな,青い|あおい,赤い|あかい,ひみつの,伝説の|でんせつの,春色の|はるいろの,まんまるの,きらきらの,眠そうな|ねむそうな,元気な|げんきな,不思議な|ふしぎな,あったかい,つめたい,最強の|さいきょうの,夜明けの|よあけの,真夜中の|まよなかの,手作りの|てづくりの,ゆかいな,なつかしい,しましまの,ぴかぴかの,まぼろしの,おしゃべりな`);
const THING = P(`ねこ,くま,マグカップ,宝箱|たからばこ,王国|おうこく,図書館|としょかん,魔法|まほう,手紙|てがみ,雲|くも,地図|ちず,ロボット,帽子|ぼうし,ケーキ,花束|はなたば,鍵|かぎ,星|ほし,島|しま,列車|れっしゃ,傘|かさ,歌|うた,約束|やくそく,パン屋|ぱんや,灯台|とうだい,風船|ふうせん,自転車|じてんしゃ,ランプ,ほうき,オルゴール,望遠鏡|ぼうえんきょう,金魚|きんぎょ`);
// 仕事の「〜を…する」
const DOC = P(`企画書|きかくしょ,議事録|ぎじろく,提案資料|ていあんしりょう,ロードマップ,仕様書|しようしょ,アジェンダ,見積もり|みつもり,週報|しゅうほう,プレスリリース,採用計画|さいようけいかく,予算案|よさんあん,手順書|てじゅんしょ,スライド,招待状|しょうたいじょう,あいさつ文|あいさつぶん,ブログ記事|ぶろぐきじ,企画のたたき台|きかくのたたきだい,お知らせメール|おしらせめーる,アンケート,年間計画|ねんかんけいかく,発表原稿|はっぴょうげんこう,読書感想文|どくしょかんそうぶん,旅のしおり|たびのしおり,レシピ`);
const VERB = P(`をドラフトする|をどらふとする,をレビューする|をれびゅーする,をブラッシュアップする|をぶらっしゅあっぷする,をチームに共有する|をちーむにきょうゆうする,を前倒しで仕上げる|をまえだおしでしあげる,をアップデートする|をあっぷでーとする,を見直す|をみなおす,を一から書き直す|をいちからかきなおす,をこっそり手直しする|をこっそりてなおしする,を締め切りまでに出す|をしめきりまでにだす`);
// 季節やときの景色
const WHEN = P(`春の|はるの,夏の|なつの,秋の|あきの,冬の|ふゆの,雨上がりの|あめあがりの,夜明けの|よあけの,夕暮れの|ゆうぐれの,真夜中の|まよなかの,日曜日の|にちようびの,放課後の|ほうかごの,満月の|まんげつの,雪の日の|ゆきのひの`);
const SCENE = P(`小川|おがわ,海辺|うみべ,夜空|よぞら,商店街|しょうてんがい,図書館|としょかん,屋上|おくじょう,公園|こうえん,駅のホーム|えきのほーむ,喫茶店|きっさてん,坂道|さかみち,台所|だいどころ,神社|じんじゃ,港町|みなとまち,線路沿い|せんろぞい,縁側|えんがわ,観覧車|かんらんしゃ`);

const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const join = (tag: string, ...ws: Word[]): Word => ({ text: ws.map((w) => w.text).join(''), kana: ws.map((w) => w.kana).join(''), tag });
function generated(genre: Genre): Word | null {
  const r = Math.random();
  if (genre === 'trend' || (genre === 'all' && r < 0.25)) return join('しごと', pick(DOC), pick(VERB));
  if (genre === 'kyoyo' || genre === 'kotoba') return null;
  if (r < 0.6) {
    const [a, b, c] = [pick(WHO), pick(WHERE), pick(DID)];
    return { text: `${a.text}が${b.text}${c.text}`, kana: `${a.kana}が${b.kana}${c.kana}`, tag: 'おはなし' };
  }
  if (r < 0.8) return join('けしき', pick(WHEN), pick(SCENE));
  return join('もの', pick(ADJ), pick(THING));
}

/** 組み合わせで作れる数(表示用) */
export const GENERATED_COUNT =
  WHO.length * WHERE.length * DID.length + ADJ.length * THING.length + DOC.length * VERB.length + WHEN.length * SCENE.length;

export function genreCount(g: Genre) {
  return BY_GENRE.get(g)!.length;
}
// ---------- 出し方 ----------
// 最近出した言葉を覚えておいて(次に起動したときも)、なるべく同じものが出ないようにする
const HISTORY_KEY = 'uchikomi.history';
const HISTORY_MAX = Math.floor(WORDS.length * 0.8);
// 組み合わせの文をまぜる割合
const GEN_RATE: Record<Genre, number> = { all: 0.22, kyoyo: 0, trend: 0.3, kurashi: 0.35, kotoba: 0 };

function loadHistory(): string[] {
  try {
    const h = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]');
    return Array.isArray(h) ? h : [];
  } catch {
    return [];
  }
}

export class WordBag {
  private history = loadHistory();
  private recent = new Set(this.history);
  private bag: Word[] = [];
  private session = new Set<string>();

  constructor(private genre: Genre = 'all') {}

  next(): Word {
    // ときどき組み合わせの文(長めのお題が混ざる)
    if (Math.random() < GEN_RATE[this.genre]) {
      for (let i = 0; i < 20; i++) {
        const g = generated(this.genre);
        if (g && !this.session.has(g.text)) return this.remember(g, false);
      }
    }
    if (this.bag.length === 0) this.refill();
    return this.remember(this.bag.pop()!, true);
  }

  private refill() {
    const all = BY_GENRE.get(this.genre)!;
    let pool = all.filter((w) => !this.recent.has(w.text));
    if (pool.length < Math.min(50, all.length / 4)) {
      // ほとんど出しきったら、古いほうから忘れる
      this.history = this.history.slice(-Math.floor(HISTORY_MAX / 3));
      this.recent = new Set(this.history);
      pool = all.filter((w) => !this.recent.has(w.text));
      if (pool.length < 10) pool = all.slice();
    }
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    this.bag = pool;
  }

  private remember(w: Word, track: boolean): Word {
    this.session.add(w.text);
    if (track) {
      this.history.push(w.text);
      this.recent.add(w.text);
      if (this.history.length > HISTORY_MAX) this.recent.delete(this.history.shift()!);
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(this.history));
      } catch {
        /* いっぱいなら覚えない */
      }
    }
    return w;
  }
}
