// お題。カテゴリごとの手書きの言葉と、組み合わせで作る文。
// 「表示|よみ」の形で 1 行に 1 つ(よみが表示と同じなら「|」から後ろは省ける)。
import food from './words/food';
import life from './words/life';
import nature from './words/nature';
import school from './words/school';
import hobby from './words/hobby';
import places from './words/places';
import proverbs from './words/proverbs';
import sentences from './words/sentences';

export type Word = { text: string; kana: string };

function parse(raw: string): Word[] {
  return raw
    .trim()
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const [text, kana] = l.split('|');
      return { text, kana: kana ?? text };
    });
}

const seen = new Set<string>();
export const WORDS: Word[] = [food, life, nature, school, hobby, places, proverbs, sentences]
  .flatMap(parse)
  .filter((w) => (seen.has(w.text) ? false : (seen.add(w.text), true)));

// ---------- 組み合わせて作る文 ----------
const P = (s: string) => parse(s.replace(/,/g, '\n'));
const WHO = P(`ねこ,いぬ,うさぎ,ペンギン,先生|せんせい,勇者|ゆうしゃ,ロボット,おばあちゃん,弟|おとうと,妹|いもうと,店長|てんちょう,宇宙人|うちゅうじん,魔法使い|まほうつかい,忍者|にんじゃ,パンダ,子ぐま|こぐま,となりの人|となりのひと,社長|しゃちょう,王様|おうさま,お姫様|おひめさま,かっぱ,おばけ,名探偵|めいたんてい,料理人|りょうりにん,新入生|しんにゅうせい,子ねこ|こねこ,はりねずみ,雪だるま|ゆきだるま,海賊|かいぞく,怪獣|かいじゅう,カピバラ,しろくま,ひよこ,たぬき,きつね,おじいちゃん,転校生|てんこうせい,アイドル,宇宙飛行士|うちゅうひこうし,カメラマン`);
const WHERE = P(`公園で|こうえんで,屋上で|おくじょうで,図書館で|としょかんで,台所で|だいどころで,駅前で|えきまえで,海辺で|うみべで,森の中で|もりのなかで,宇宙で|うちゅうで,夢の中で|ゆめのなかで,教室で|きょうしつで,こたつで,雲の上で|くものうえで,商店街で|しょうてんがいで,温泉で|おんせんで,お城で|おしろで,屋台で|やたいで,ベランダで,秘密基地で|ひみつきちで,電車の中で|でんしゃのなかで,砂浜で|すなはまで,遊園地で|ゆうえんちで,山の上で|やまのうえで,月面で|げつめんで,カフェで|かふぇで,縁側で|えんがわで,屋根の上で|やねのうえで,川のほとりで|かわのほとりで,ステージで|すてーじで,コンビニで|こんびにで,お風呂で|おふろで`);
const DID = P(`ケーキを焼いた|けーきをやいた,昼寝をしている|ひるねをしている,歌っている|うたっている,ダンスを踊った|だんすをおどった,本を読んでいる|ほんをよんでいる,手紙を書いた|てがみをかいた,宝物を見つけた|たからものをみつけた,かくれんぼ中|かくれんぼちゅう,星を数えている|ほしをかぞえている,ラーメンをすすった|らーめんをすすった,おにぎりを食べた|おにぎりをたべた,空を見上げた|そらをみあげた,迷子になった|まいごになった,絵を描いている|えをかいている,ピアノを弾いた|ぴあのをひいた,魔法を唱えた|まほうをとなえた,写真を撮った|しゃしんをとった,雪だるまを作った|ゆきだるまをつくった,花を育てている|はなをそだてている,タイピングを練習中|たいぴんぐをれんしゅうちゅう,くしゃみをした,寝ぐせを直している|ねぐせをなおしている,宿題を忘れた|しゅくだいをわすれた,釣りをしている|つりをしている,お茶を飲んでいる|おちゃをのんでいる,鼻歌を歌う|はなうたをうたう,スキップした|すきっぷした,転んでしまった|ころんでしまった,笑い転げた|わらいころげた,待ち合わせ中|まちあわせちゅう,あくびをした,ひと休みしている|ひとやすみしている,手を振っている|てをふっている,こっそり踊っている|こっそりおどっている,プリンを分けてくれた|ぷりんをわけてくれた`);
const ADJ = P(`ふわふわの,ちいさな,大きな|おおきな,青い|あおい,赤い|あかい,ひみつの,伝説の|でんせつの,春色の|はるいろの,まんまるの,きらきらの,眠そうな|ねむそうな,元気な|げんきな,不思議な|ふしぎな,あったかい,つめたい,最強の|さいきょうの,夜明けの|よあけの,真夜中の|まよなかの,手作りの|てづくりの,ゆかいな,なつかしい,しましまの,ぴかぴかの,まぼろしの,おしゃべりな`);
const THING = P(`ねこ,くま,マグカップ,宝箱|たからばこ,王国|おうこく,図書館|としょかん,魔法|まほう,手紙|てがみ,雲|くも,地図|ちず,ロボット,帽子|ぼうし,ケーキ,花束|はなたば,鍵|かぎ,星|ほし,島|しま,列車|れっしゃ,傘|かさ,歌|うた,約束|やくそく,パン屋|ぱんや,灯台|とうだい,風船|ふうせん,自転車|じてんしゃ,ランプ,ほうき,オルゴール,望遠鏡|ぼうえんきょう,金魚|きんぎょ`);

const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
function generated(): Word {
  if (Math.random() < 0.65) {
    const a = pick(WHO);
    const b = pick(WHERE);
    const c = pick(DID);
    return { text: `${a.text}が${b.text}${c.text}`, kana: `${a.kana}が${b.kana}${c.kana}` };
  }
  const a = pick(ADJ);
  const b = pick(THING);
  return { text: a.text + b.text, kana: a.kana + b.kana };
}

/** 組み合わせで作れる数(表示用) */
export const GENERATED_COUNT = WHO.length * WHERE.length * DID.length + ADJ.length * THING.length;

// ---------- 出し方 ----------
// 最近出した言葉を覚えておいて(次に起動したときも)、なるべく同じものが出ないようにする
const HISTORY_KEY = 'uchikomi.history';
const HISTORY_MAX = Math.floor(WORDS.length * 0.8);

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

  next(): Word {
    // 3 回に 1 回くらいは組み合わせの文(長めのお題が混ざる)
    if (Math.random() < 0.3) {
      for (let i = 0; i < 20; i++) {
        const g = generated();
        if (!this.session.has(g.text)) return this.remember(g, false);
      }
    }
    if (this.bag.length === 0) this.refill();
    return this.remember(this.bag.pop()!, true);
  }

  private refill() {
    let pool = WORDS.filter((w) => !this.recent.has(w.text));
    if (pool.length < 50) {
      // ほとんど出しきったら、古いほうから忘れる
      this.history = this.history.slice(-Math.floor(HISTORY_MAX / 3));
      this.recent = new Set(this.history);
      pool = WORDS.filter((w) => !this.recent.has(w.text));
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
