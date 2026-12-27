// h=背の高さ(m) hp=体力 turn=何手ごとに殴るか pow=攻撃力。出典と権利は README
export const FOES = {
  bug: { name: 'サソリ', url: 'foes/bug.glb', idle: 'Idle', attack: 'Attack.000', h: 1.5, hp: 70, turn: 3, pow: 6 },
  golem: { name: '岩巨人', url: 'foes/golem.glb', idle: 'idle', attack: 'attack', h: 1.75, hp: 130, turn: 4, pow: 14 },
  drone: { name: '機械兵', url: 'foes/drone.glb', idle: '', yaw: Math.PI, h: 1.8, float: .15, hp: 110, turn: 3, pow: 10 },
  dragon: { name: '竜', url: 'foes/dragon.glb', idle: 'Idle', attack: 'Attack', h: 2.1, hp: 160, turn: 4, pow: 16 },
  lava: { name: '溶岩', url: 'foes/lava.glb', idle: 'idle', attack: 'attack', h: 1.75, hp: 150, turn: 3, pow: 14 },
  forest: { name: '森の主', url: 'foes/forest.glb', idle: 'Idle', attack: 'Attack', h: 2.4, hp: 240, turn: 4, pow: 20 },
};
