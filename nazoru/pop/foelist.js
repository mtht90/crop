// h=背の高さ(m) hp=体力 cd=何秒ごとに殴るか pow=攻撃力。ボスは体力が半分を切ると早くなる。3D は Quaternius(CC0)
const F = (file, name, o = {}) => ({ name, url: `foes/${file}.glb`, idle: 'Idle', attack: 'Bite_Front', hit: 'HitRecieve', death: 'Death', h: 1.5, hp: 110, cd: 7, pow: 10, ...o });
const fly = { idle: 'Flying', float: .35 }, boss = { h: 2.25, hp: 380, cd: 6, pow: 17, boss: true };
export const FOES = {
  mushroom: F('mushroom', 'きのこん'), bee: F('bee', 'ぶんぶん', { ...fly, hp: 160, cd: 5.5, pow: 8 }), greendemon: F('greendemon', 'モリオーガ', boss),
  alien: F('alien', 'ぶどうグミ'), yeti: F('yeti', 'ソーダもち', { hp: 170, cd: 7, pow: 12 }), yellowdragon: F('yellowdragon', 'プリンドラゴ', { ...boss, ...fly, h: 2, float: .25 }),
  ghost: F('ghost', 'ヒュードロ'), bat: F('bat', 'バサバサ', { ...fly, hp: 160, cd: 5.5, pow: 8 }), demon: F('demon', 'あかまおう', boss),
};
