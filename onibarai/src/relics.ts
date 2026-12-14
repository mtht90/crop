// お守り(持っているだけで効く道具)
import type { Combat } from './combat';
import type { CardDef } from './cards';
import type { Run } from './run';

export interface RelicDef {
  id: string;
  name: string;
  icon: string;
  desc: string;
  pool: 'start' | 'common' | 'boss' | 'shop';
  energy?: number;
  firstTurnDraw?: number;
  onPickup?: (r: Run) => void;
  onCombatStart?: (c: Combat) => void;
  onTurnStart?: (c: Combat) => void;
  onCardPlayed?: (c: Combat, d: CardDef) => void;
  onVictory?: (c: Combat) => void;
}

const list: RelicDef[] = [
  {
    id: 'juzu', name: '赤い数珠', icon: '📿', pool: 'start', desc: '戦闘に勝つと HP を 6 回復',
    onVictory: (c) => { c.p.hp = Math.min(c.p.maxHp, c.p.hp + 6); },
  },
  {
    id: 'tsuba', name: '鉄の鍔', icon: '⚙️', pool: 'common', desc: '戦闘のはじめにブロック 10',
    onCombatStart: (c) => c.block(10),
  },
  {
    id: 'tsuno', name: '鬼の角', icon: '🦴', pool: 'common', desc: '戦闘のはじめに 力 +1',
    onCombatStart: (c) => c.applyP('str', 1),
  },
  {
    id: 'hiuchiishi', name: '火打石', icon: '🪨', pool: 'common', desc: '戦闘のはじめに 灯 +2',
    onCombatStart: (c) => c.addFlame(2),
  },
  {
    id: 'kazaguruma', name: '風車', icon: '🎐', pool: 'common', desc: '最初のターンに 2 枚多く引く',
    firstTurnDraw: 2,
  },
  {
    id: 'magatama', name: '勾玉', icon: '🟢', pool: 'common', desc: '最大 HP +10',
    onPickup: (r) => { r.maxHp += 10; r.hp += 10; },
  },
  {
    id: 'hebinome', name: '蛇の目', icon: '🐍', pool: 'common', desc: '戦闘のはじめに敵全体に 毒 3',
    onCombatStart: (c) => c.applyAll('poison', 3),
  },
  {
    id: 'kunai', name: '苦無', icon: '🔪', pool: 'common', desc: '1 ターンにアタックを 3 枚使うと敵全体に 5 ダメージ',
    onCardPlayed: (c, d) => {
      if (d.type === 'attack' && c.attacksThisTurn === 3) for (const e of c.alive) c.pure(e, 5);
    },
  },
  {
    id: 'suzu', name: '神楽鈴', icon: '🔔', pool: 'common', desc: '3 ターンごとにエネルギー +1',
    onTurnStart: (c) => { if (c.turn % 3 === 0) c.gainEnergy(1); },
  },
  {
    id: 'kusuri', name: '薬瓶', icon: '🧴', pool: 'common', desc: '休み処で休むと、さらに 15 回復',
  },
  {
    id: 'maneki', name: '招き猫', icon: '🐱', pool: 'shop', desc: '戦闘で得る金 +50%',
  },
  {
    id: 'omamori', name: '厄除け守', icon: '🧧', pool: 'common', desc: '戦闘のはじめに 敏捷 +1',
    onCombatStart: (c) => c.applyP('dex', 1),
  },
  {
    id: 'kagami', name: '八咫の鏡', icon: '🪞', pool: 'shop', desc: '戦闘のはじめに 棘 3',
    onCombatStart: (c) => c.applyP('thorns', 3),
  },
  {
    id: 'senbazuru', name: '千羽鶴', icon: '🕊️', pool: 'shop', desc: 'パワーを使うたび HP を 3 回復',
    onCardPlayed: (c, d) => { if (d.type === 'power') c.heal(3); },
  },
  // ぬしを倒したときに選べる
  {
    id: 'uchiwa', name: '天狗の団扇', icon: '🪭', pool: 'boss', desc: '毎ターン エネルギー +1', energy: 1,
  },
  {
    id: 'houju', name: '如意宝珠', icon: '🔮', pool: 'boss', desc: '毎ターン 1 枚多く引く',
    onCombatStart: (c) => { c.p.st.drawGen = (c.p.st.drawGen ?? 0) + 1; },
  },
  {
    id: 'oukaku', name: '鬼王の角', icon: '👑', pool: 'boss', desc: '戦闘のはじめに 力 +3',
    onCombatStart: (c) => c.applyP('str', 3),
  },
  {
    id: 'tourou', name: '永遠の灯籠', icon: '🏮', pool: 'boss', desc: '毎ターンのはじめに 灯 +1、戦闘のはじめにさらに +2',
    onCombatStart: (c) => c.addFlame(2),
    onTurnStart: (c) => c.addFlame(1),
  },
];

export const RELICS: Record<string, RelicDef> = Object.fromEntries(list.map((r) => [r.id, r]));
export const RELIC_LIST = list;
