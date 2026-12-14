// 「❓ できごと」のマス
import { CARDS } from './cards';
import { RELICS } from './relics';
import { addCard, addRelic, randomRelic, type CardInst, type Run } from './run';
import { pick, shuffle } from './rng';

export interface EventApi {
  run: Run;
  /** デッキからカードを 1 枚選ばせる。選ばなければ null */
  pickCard: (title: string, filter: (c: CardInst) => boolean, mode: 'upgrade' | 'remove', cb: (c: CardInst | null) => void) => void;
  /** 結果の文を出して、先へ進めるようにする */
  done: (text: string) => void;
}

export interface EventOption {
  label: string;
  sub: string;
  can?: (r: Run) => boolean;
  go: (api: EventApi) => void;
}

export interface EventDef {
  id: string;
  title: string;
  art: string;
  text: string;
  options: EventOption[];
}

const leave: EventOption = { label: '立ち去る', sub: 'なにもしない', go: (a) => a.done('あなたは静かにその場をあとにした。') };

export const EVENTS: EventDef[] = [
  {
    id: 'hokora', title: '苔むした祠', art: '⛩️',
    text: '道ばたに小さな祠がある。供え物はとうに朽ち、かわりに何かが光っている。\n祈れば何かを授かりそうだが、ただでは済まなそうだ。',
    options: [
      {
        label: '祈る', sub: 'HP を 8 失い、お守りを 1 つ得る',
        can: (r) => r.hp > 8,
        go: (a) => {
          a.run.hp -= 8;
          const id = randomRelic(a.run);
          if (id) { addRelic(a.run, id); a.done(`体から力が抜けていく……。\nかわりに「${RELICS[id].icon} ${RELICS[id].name}」を授かった。`); }
          else { a.run.gold += 50; a.done('祠はもう何も持っていなかった。足元に金 50 が落ちていた。'); }
        },
      },
      leave,
    ],
  },
  {
    id: 'kitsune', title: '迷い狐', art: '🦊',
    text: 'やせた子狐が、じっとこちらを見ている。腹をすかせているようだ。',
    options: [
      {
        label: '油揚げを分ける', sub: '金 30 を払い、ランダムなカード 2 枚を強化',
        can: (r) => r.gold >= 30,
        go: (a) => {
          a.run.gold -= 30;
          const cs = shuffle(a.run.deck.filter((c) => !c.up)).slice(0, 2);
          cs.forEach((c) => (c.up = true));
          a.done(cs.length
            ? `子狐はうれしそうに油揚げを食べ、尾をひと振りした。\n「${cs.map((c) => CARDS[c.id].name).join('」「')}」が強化された!`
            : '子狐はうれしそうに油揚げを食べて去っていった。');
        },
      },
      {
        label: '追い払う', sub: '金 25 を得る(子狐が落としていった)',
        go: (a) => { a.run.gold += 25; a.done('子狐はあわてて逃げていった。くわえていた小銭が残っている。'); },
      },
    ],
  },
  {
    id: 'izumi', title: '霊験の湧き水', art: '💧',
    text: '岩の間から澄んだ水が湧いている。ひんやりとした気が満ちている。',
    options: [
      {
        label: '飲む', sub: '最大 HP の 30% 回復',
        go: (a) => {
          const h = Math.floor(a.run.maxHp * 0.3);
          a.run.hp = Math.min(a.run.maxHp, a.run.hp + h);
          a.done(`体の芯から力がわいてくる。HP を ${h} 回復した。`);
        },
      },
      {
        label: '身を清める', sub: 'デッキからカードを 1 枚取りのぞく',
        go: (a) => a.pickCard('取りのぞくカードを選ぶ', () => true, 'remove', (c) => {
          if (!c) return a.done('あなたは水面を見つめるだけにした。');
          a.run.deck = a.run.deck.filter((x) => x.uid !== c.uid);
          a.done(`「${CARDS[c.id].name}」を水に流した。心が軽くなった気がする。`);
        }),
      },
    ],
  },
  {
    id: 'bakuchi', title: '狸の賭場', art: '🎲',
    text: '藪の奥で狸たちがサイコロを転がしている。\n「お客さん、ひと勝負どうだい? 丁か半か、当たれば倍だよ」',
    options: [
      {
        label: '金 40 を賭ける', sub: '半々で 金 +40 か 金 -40',
        can: (r) => r.gold >= 40,
        go: (a) => {
          if (Math.random() < 0.5) { a.run.gold += 40; a.done('「丁!」……当たりだ! 金 40 を手に入れた。'); }
          else { a.run.gold -= 40; a.done('「半!」……外れた。狸たちがにやにや笑っている。'); }
        },
      },
      {
        label: 'イカサマを見破る', sub: 'HP を 6 失い、金 70 を得る',
        can: (r) => r.hp > 6,
        go: (a) => { a.run.hp -= 6; a.run.gold += 70; a.done('サイコロの細工を指摘すると、狸たちと取っ組み合いになった。\n傷は負ったが、場の金 70 を巻き上げた。'); },
      },
      leave,
    ],
  },
  {
    id: 'kaji', title: '鍛冶屋の幽霊', art: '🔨',
    text: '廃れた鍛冶場で、半透明の老人が槌をふるっている。\n「……打たせてくれ。最後に、もう一振りだけ」',
    options: [
      {
        label: '刀を預ける', sub: 'カードを 1 枚選んで強化',
        can: (r) => r.deck.some((c) => !c.up),
        go: (a) => a.pickCard('強化するカードを選ぶ', (c) => !c.up, 'upgrade', (c) => {
          if (!c) return a.done('あなたは何も預けずに立ち去った。');
          c.up = true;
          a.done(`老人は満足そうに笑い、消えていった。\n「${CARDS[c.id].name}+」になった!`);
        }),
      },
      {
        label: '鍛冶場で休む', sub: '最大 HP +5',
        go: (a) => { a.run.maxHp += 5; a.run.hp += 5; a.done('槌の音を子守唄に、ぐっすり眠った。最大 HP が 5 増えた。'); },
      },
    ],
  },
  {
    id: 'shugyo', title: '山伏の試練', art: '🧘',
    text: '滝に打たれていた山伏が目を開けた。\n「お主、鬼を祓う者か。ならば一つ、技を授けよう」',
    options: [
      {
        label: '教えを乞う', sub: 'ランダムな「めずらしい」カードを得る。最大 HP -6',
        go: (a) => {
          const id = pick(Object.values(CARDS).filter((c) => c.rarity === 'rare')).id;
          addCard(a.run, id);
          a.run.maxHp -= 6;
          a.run.hp = Math.min(a.run.hp, a.run.maxHp);
          a.done(`厳しい修行の末、「${CARDS[id].name}」を身につけた。`);
        },
      },
      {
        label: '滝に打たれる', sub: '「斬撃」か「守り」を 1 枚取りのぞく',
        can: (r) => r.deck.some((c) => c.id === 'slash' || c.id === 'guard'),
        go: (a) => a.pickCard('取りのぞくカードを選ぶ', (c) => c.id === 'slash' || c.id === 'guard', 'remove', (c) => {
          if (!c) return a.done('あなたは滝を見上げるだけにした。');
          a.run.deck = a.run.deck.filter((x) => x.uid !== c.uid);
          a.done(`冷たい水が迷いを洗い流した。「${CARDS[c.id].name}」を取りのぞいた。`);
        }),
      },
      leave,
    ],
  },
];
