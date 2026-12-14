// 敵(妖怪)の一覧と、その動き方
import type { Combat, EnemyInst } from './combat';

export type IntentTag = 'atk' | 'def' | 'buff' | 'debuff' | 'special';
export interface Intent {
  tags: IntentTag[];
  label: string;
  dmg?: number;
  times?: number;
  act: (c: Combat, e: EnemyInst) => void;
}

export interface EnemyDef {
  id: string;
  name: string;
  art: string;
  hp: [number, number];
  /** 2 幕目に出るときに足す HP */
  act2Bonus?: number;
  ai: (e: EnemyInst, c: Combat) => Intent;
  onDeath?: (c: Combat, e: EnemyInst) => void;
}

// ---- 動きの部品 ----
type Extra = (c: Combat, e: EnemyInst) => void;
const atk = (label: string, dmg: number, times = 1, extra?: Extra, tags: IntentTag[] = ['atk']): Intent => ({
  tags, label, dmg, times,
  act: (c, e) => { for (let i = 0; i < times; i++) c.enemyHit(e, dmg); extra?.(c, e); },
});
const def = (label: string, block: number, extra?: Extra, tags: IntentTag[] = ['def']): Intent => ({
  tags, label, act: (c, e) => { c.enemyBlock(e, block); extra?.(c, e); },
});
const buff = (label: string, fn: Extra): Intent => ({ tags: ['buff'], label, act: fn });
const debuff = (label: string, fn: Extra): Intent => ({ tags: ['debuff'], label, act: fn });
const strUp = (n: number): Extra => (c, e) => c.apply(e, 'str', n, e.uid);
const pWeak = (n: number): Extra => (c) => c.applyP('weak', n);
const pVuln = (n: number): Extra => (c) => c.applyP('vuln', n);
const pPoison = (n: number): Extra => (c) => c.applyP('poison', n);

/** 決まった順にくり返す */
const cycle = (...fs: ((e: EnemyInst, c: Combat) => Intent)[]) => (e: EnemyInst, c: Combat) => fs[e.turn % fs.length](e, c);
/** 前と同じ技を続けにくくするランダム */
const randomOf = (...fs: ((e: EnemyInst, c: Combat) => Intent)[]) => (e: EnemyInst, c: Combat) => {
  let i = Math.floor(Math.random() * fs.length);
  if (i === e.mem.last && Math.random() < 0.7) i = (i + 1) % fs.length;
  e.mem.last = i;
  return fs[i](e, c);
};
const a2 = (c: Combat, n1: number, n2: number) => (c.run.act === 2 ? n2 : n1);

const list: EnemyDef[] = [
  // ===== 1 幕目:山のふもと =====
  {
    id: 'kooni', name: '小鬼', art: '👹', hp: [13, 17], act2Bonus: 10,
    ai: randomOf(
      (_e, c) => atk('こん棒', a2(c, 6, 9)),
      (_e, c) => atk('体当たり', a2(c, 4, 6), 1, (cc, e) => cc.enemyBlock(e, 4), ['atk', 'def']),
    ),
  },
  {
    id: 'tanuki', name: '化け狸', art: '🦝', hp: [28, 32],
    ai: cycle(
      () => def('化ける', 6, strUp(2), ['def', 'buff']),
      () => atk('腹つづみ', 8),
      () => atk('ひっかき', 4, 2),
    ),
  },
  {
    id: 'hebi', name: '毒蛇', art: '🐍', hp: [22, 26],
    ai: cycle(
      () => atk('毒牙', 5, 1, pPoison(3), ['atk', 'debuff']),
      () => atk('締めつけ', 9),
    ),
  },
  {
    id: 'onibi', name: '鬼火', art: '🔥', hp: [7, 9], act2Bonus: 6,
    ai: (e, c) => {
      if (e.turn >= 2) return {
        tags: ['atk', 'special'], label: '自爆', dmg: a2(c, 9, 13), times: 1,
        act: (cc, ee) => { cc.enemyHit(ee, a2(cc, 9, 13)); ee.hp = 0; cc.checkDeath(ee); },
      };
      return atk('燃えうつる', a2(c, 3, 5));
    },
  },
  {
    id: 'kappa', name: '河童', art: '🐢', hp: [34, 38],
    ai: randomOf(
      () => atk('尻子玉ぬき', 11),
      () => atk('水かけ', 5, 1, pWeak(2), ['atk', 'debuff']),
      () => def('甲羅にこもる', 12, undefined),
    ),
  },
  {
    id: 'karasu', name: '烏天狗', art: '🐦‍⬛', hp: [18, 22],
    ai: cycle(
      () => atk('つつく', 2, 3),
      () => buff('はばたく', (c, e) => { c.apply(e, 'str', 1, e.uid); c.enemyBlock(e, 5); }),
    ),
  },
  // 1 幕目の強敵
  {
    id: 'akaoni', name: '赤鬼', art: '👹', hp: [74, 78],
    ai: (e, c) => {
      if (e.turn === 0) return buff('咆哮', strUp(3));
      return cycle(
        () => atk('金棒', 14),
        () => atk('連打', 6, 2),
        () => atk('踏みつけ', 9, 1, pVuln(2), ['atk', 'debuff']),
      )({ ...e, turn: e.turn - 1 } as EnemyInst, c);
    },
  },
  {
    id: 'yukionna', name: '雪女', art: '❄️', hp: [58, 62],
    ai: cycle(
      () => atk('吹雪', 5, 2, pWeak(1), ['atk', 'debuff']),
      () => def('凍てつく息', 10, pVuln(2), ['def', 'debuff']),
      () => atk('氷柱', 14),
    ),
  },
  {
    id: 'kamaitachi', name: '鎌鼬', art: '🌪️', hp: [40, 44],
    ai: cycle(
      () => atk('三連鎌', 4, 3),
      () => atk('つむじ風', 7, 1, (c, e) => c.enemyBlock(e, 8), ['atk', 'def']),
      () => buff('研ぐ', strUp(2)),
    ),
  },
  // 1 幕目のぬし
  {
    id: 'daitengu', name: '大天狗', art: '👺', hp: [140, 140],
    ai: cycle(
      () => atk('突風', 7, 2, pWeak(1), ['atk', 'debuff']),
      () => def('羽づくろい', 12, strUp(2), ['def', 'buff']),
      () => atk('天狗礫', 3, 5),
      () => atk('大旋風', 20),
    ),
  },

  // ===== 2 幕目:鬼の棲む山奥 =====
  {
    id: 'gaikotsu', name: '骸骨武者', art: '💀', hp: [42, 46],
    ai: randomOf(
      () => atk('袈裟斬り', 13),
      () => def('構える', 12, strUp(1), ['def', 'buff']),
      () => atk('二の太刀', 7, 2),
    ),
  },
  {
    id: 'jorougumo', name: '絡新婦', art: '🕷️', hp: [38, 42],
    ai: cycle(
      () => debuff('糸を張る', (c) => { c.applyP('weak', 2); c.applyP('vuln', 1); }),
      () => atk('毒牙', 8, 1, pPoison(4), ['atk', 'debuff']),
      () => atk('からめとる', 6, 2),
    ),
  },
  {
    id: 'ushioni', name: '牛鬼', art: '🐂', hp: [58, 64],
    ai: cycle(
      () => buff('鼻息', strUp(2)),
      () => atk('突進', 16),
      () => atk('角で突く', 9, 1, pVuln(1), ['atk', 'debuff']),
    ),
  },
  {
    id: 'chouchin', name: '化け提灯', art: '🏮', hp: [22, 26],
    ai: randomOf(
      () => atk('火の粉', 7),
      () => buff('照らす', (c) => { for (const o of c.alive) c.enemyBlock(o, 6); }),
    ),
  },
  {
    id: 'kasa', name: '唐傘', art: '☂️', hp: [30, 34],
    ai: cycle(
      () => atk('跳ねる', 6, 2),
      () => def('ひらく', 10, pWeak(1), ['def', 'debuff']),
    ),
  },
  // 2 幕目の強敵
  {
    id: 'nue', name: '鵺', art: '🐯', hp: [125, 130],
    ai: cycle(
      () => atk('雷爪', 9, 3),
      () => debuff('不吉な声', (c, e) => { c.applyP('weak', 2); c.applyP('vuln', 2); c.enemyBlock(e, 10); }),
      () => atk('喰らいつく', 24),
    ),
  },
  {
    id: 'oomukade', name: '大百足', art: '🐛', hp: [110, 116],
    ai: cycle(
      () => atk('百の脚', 3, 6),
      () => atk('毒顎', 10, 1, pPoison(6), ['atk', 'debuff']),
      () => def('とぐろ', 18, strUp(2), ['def', 'buff']),
    ),
  },
  // 最後のぬし
  {
    id: 'kyubi', name: '九尾の狐', art: '🦊', hp: [280, 280],
    ai: (e, c) => {
      if (!e.mem.rage && e.hp <= e.maxHp / 2) {
        e.mem.rage = 1;
        return buff('本性をあらわす', (cc, ee) => { cc.apply(ee, 'str', 5, ee.uid); cc.enemyBlock(ee, 25); });
      }
      return cycle(
        () => debuff('幻術', (cc) => { cc.applyP('weak', 2); cc.applyP('vuln', 2); }),
        () => atk('九尾薙ぎ', 28),
        () => atk('狐火乱舞', 5, 5),
        () => def('化かす', 20, strUp(2), ['def', 'buff']),
      )({ ...e, turn: e.turn - (e.mem.rage ? 1 : 0) } as EnemyInst, c);
    },
  },
];

export const ENEMIES: Record<string, EnemyDef> = Object.fromEntries(list.map((e) => [e.id, e]));

/** 出てくる組み合わせ */
type Pool = { easy: string[][]; normal: string[][]; elite: string[][]; boss: string[][] };
export const ENCOUNTERS: Record<1 | 2, Pool> = {
  1: {
    easy: [['kooni'], ['hebi'], ['onibi', 'onibi'], ['karasu']],
    normal: [['kooni', 'kooni'], ['tanuki'], ['onibi', 'onibi', 'onibi'], ['kappa'], ['kooni', 'hebi'], ['karasu', 'karasu'], ['tanuki', 'onibi']],
    elite: [['akaoni'], ['yukionna'], ['kamaitachi', 'onibi']],
    boss: [['daitengu']],
  },
  2: {
    easy: [['gaikotsu'], ['jorougumo'], ['chouchin', 'chouchin']],
    normal: [['ushioni'], ['gaikotsu', 'chouchin'], ['jorougumo', 'kooni'], ['kasa', 'kasa'], ['chouchin', 'chouchin', 'onibi'], ['gaikotsu', 'kasa']],
    elite: [['nue'], ['oomukade'], ['ushioni', 'chouchin', 'chouchin']],
    boss: [['kyubi']],
  },
};
