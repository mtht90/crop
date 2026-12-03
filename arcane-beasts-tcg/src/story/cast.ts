import { RIVALS } from '../engine/decks';
import type { Cast } from './types';

const TYPE_COLOR: Record<string, string> = {
  grass: '#8be26c',
  water: '#6cc4ff',
  lightning: '#ffe066',
  fighting: '#e3a36a',
  fire: '#ff8a5c',
  wolf: '#c9ced9',
  psychic: '#d79cff',
  dark: '#b79cff',
  swarm: '#a5e06c',
  troll: '#e3a36a',
  naga: '#5fe0cf',
  dragoon: '#ffc245',
  lich: '#b79cff',
  frost: '#a8e6ff',
  wyrm: '#8be26c',
  night: '#ff7a9c',
  sunfolk: '#ffb36c',
  mine: '#9cc4ff',
  horde: '#e3a36a',
  highelf: '#9be27c',
  shadow: '#d99cff',
  elder: '#c4a4ff',
  'ash-trader': '#c9b49a',
  'night-steward': '#ffe066',
  'ghost-fleet': '#b9c8ff',
  'tide-folk': '#6cc4ff',
  oasis: '#ffb36c',
  'thunder-peak': '#ffe066',
  'ashen-village': '#c9ced9',
  'young-master': '#c4a4ff',
  herald: '#9aa0c8',
};

/** looks the player can choose for their character */
export const HERO_LOOKS: { id: string; label: string; look: Record<string, string> }[] = [
  { id: 'konrad', label: '若き剣士', look: { normal: 'camp/konrad', glad: 'camp/konrad-glad', mad: 'camp/konrad-mad', worry: 'camp/konrad-concerned' } },
  { id: 'lady', label: 'エルフの姫', look: { normal: 'elves/lady' } },
];
export const DEFAULT_HERO = { name: 'あなた', look: 'konrad' };

/** every character who can appear in a scene */
export const CAST: Record<string, Cast> = {
  hero: { id: 'hero', name: DEFAULT_HERO.name, color: '#8fd0ff', look: HERO_LOOKS[0].look },
  liese: {
    id: 'liese',
    name: 'リーゼ',
    color: '#ffd27a',
    look: { normal: 'camp/lisar', glad: 'camp/lisar-glad', mad: 'camp/lisar-mad', hurt: 'camp/lisar-defeat' },
  },
  olden: {
    id: 'olden',
    name: 'オルデン',
    color: '#c4a4ff',
    look: { normal: 'camp/delfador', mad: 'camp/delfador-mad', teach: 'camp/delfador-mentoring', young: 'humans/mage-silver' },
  },
  berta: { id: 'berta', name: 'パン屋のベルタ', color: '#ffc9a0', look: { normal: 'humans/mage-white+female' } },
  bandit: { id: 'bandit', name: '野盗', color: '#c9b49a', look: { normal: 'humans/footpad' } },
  agent: { id: 'agent', name: '黒衣の女', color: '#ff7a9c', look: { normal: 'humans/assassin+female' } },
  cultist: { id: 'cultist', name: '信徒', color: '#a8b8ff', look: { normal: 'humans/dark-adept' } },
  sailor: { id: 'sailor', name: '老水夫', color: '#a8c8e8', look: { normal: 'humans/woodsman' } },
  caravan: { id: 'caravan', name: '隊商の男', color: '#e8c89a', look: { normal: 'dunefolk/rover' } },
  knight: { id: 'knight', name: '覇竜騎士', color: '#ffc245', look: { normal: 'humans/knight' } },
  // ---- 新しい物語「召喚士」の人物
  mother: { id: 'mother', name: '母', color: '#ffd0e0', look: { normal: 'humans/mage-white+female' } },
  father: { id: 'father', name: '父', color: '#c9d6ff', look: { normal: 'humans/lieutenant' } },
  sera: { id: 'sera', name: 'セラ', color: '#9fd8ff', look: { normal: 'ch6/n217' } },
  grain: { id: 'grain', name: 'グレイン', color: '#c8e6a0', look: { normal: 'ch5/crelanu' } },
  uncle: { id: 'uncle', name: 'ヴァルド', color: '#ff9a7a', look: { normal: 'ch5/darken' } },
  dragon: { id: 'dragon', name: '赤い竜', color: '#ff7a5c', look: { normal: 'monsters/fire-dragon' } },
  rio: { id: 'rio', name: 'リオ', color: '#ffe08a', look: { normal: 'humans/peasant' } },
  chancellor: { id: 'chancellor', name: '宰相モルテン', color: '#b9a0ff', look: { normal: 'ch6/n31' } },
  vera: { id: 'vera', name: 'ヴェラ', color: '#ffb37a', look: { normal: 'ch5/lady-outlaw' } },
  captain: { id: 'captain', name: '騎士団長ガレス', color: '#e8e8ff', look: { normal: 'humans/marshal' } },
  /** a voice with no face (never shown on stage) */
  voice: { id: 'voice', name: '？？？', color: '#9aa0c8', look: { normal: 'camp/asheviere' } },
};

for (const r of RIVALS) {
  if (!CAST[r.id]) CAST[r.id] = { id: r.id, name: r.name, color: TYPE_COLOR[r.deck] ?? '#e8ecff', look: { normal: r.portrait } };
}

/** the cast with the player's own character filled in */
export function castFor(hero?: { name: string; look: string }): Record<string, Cast> {
  const h = hero ?? DEFAULT_HERO;
  const look = (HERO_LOOKS.find((x) => x.id === h.look) ?? HERO_LOOKS[0]).look;
  return { ...CAST, hero: { ...CAST.hero, name: h.name, look } };
}
