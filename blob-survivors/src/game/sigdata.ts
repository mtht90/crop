/** Signature skills: one per hero, always there, not in the gacha. What they do is in sigs.ts, their pictures in assets/ui/sig. */
export interface SigDef {
  name: string; desc: string;
  /** recharge and duration in seconds */ cd: number; dur: number;
  /** her motion */ clip: string; sp: number;
  /** effect sheets and models (assets/sig) it needs */ fx: string[]; props?: string[];
  color: number;
}
const S = (name: string, desc: string, cd: number, dur: number, clip: string, sp: number, color: number, fx: string, props = ''): SigDef => ({ name, desc, cd, dur, clip, sp, color, fx: fx.split(' '), props: props ? props.split(' ') : [] });
export const SIG: Record<string, SigDef> = {
  aoi: S('蒼穹の一矢', '巨大な光の矢が 一直線に敵をつらぬく。ボスに特に強い。', 18, 1.6, 'blast', 0.95, 0x4fc8ff, 'v_arrow v_energy v_ring v_magic'),
  lumina: S('スターライト・レイン', '星がふりつづける。その間 攻撃力アップ。', 20, 6, 'raise', 1.2, 0xff9ad8, 'v_magic v_ring v_energy'),
  nox: S('黒夜一閃', '時を止め、まわりの敵をまとめて斬る。', 20, 1.7, 'sw4', 1.1, 0xa070ff, 'v_heavy v_arc v_energy v_ring'),
  mint: S('木漏れ日の聖域', '木の根が敵をとらえ、HPを回復する。', 18, 3, 'pound', 1.2, 0x8fe06a, 'v_ring v_magic v_heavy', 'vine'),
  nene: S('影猫乱舞', '影の分身が いっしょに敵を斬りまくる。', 18, 4, 'float', 1.8, 0xb88cff, 'v_arc v_heavy v_ring'),
  sora: S('蒼嵐旋舞', '回転斬りの竜巻で 敵を吸いよせて斬る。', 18, 3, 'sw4', 1.3, 0x6fc4ff, 'v_heavy v_arc v_ring'),
  gabu: S('暴食の牙', '大きなアゴで かみつく。弱った敵は 一撃。', 16, 1.2, 'claw3', 1.4, 0x6fd0ff, 'v_heavy v_energy v_ring', 'jawU jawL'),
  mofi: S('ギガント・ナックル', '巨大グローブが 敵をまとめて ふきとばす。', 16, 1, 'claw2', 1.5, 0xff6a5a, 'v_heavy v_energy v_ring impact07', 'glove'),
  buzz: S('ゴールドスティンガー', 'ハチたちが 針を連射。当たった敵は 遅くなる。', 18, 4.5, 'float', 1.6, 0xffc52f, 'v_ring v_energy', 'bee'),
  yura: S('月下夢幻', '敵をねむらせる。ねむった敵への ダメージ2倍。', 20, 4, 'raise', 1.2, 0xb79aff, 'v_magic v_ring v_energy', 'moon'),
  piko: S('ハウリング・ビート', '音の波で攻撃。攻撃スピードもアップ。', 20, 5, 'raise', 1.4, 0xff7ac0, 'v_ring v_magic v_energy', 'speaker'),
  tica: S('銀鱗流星群', '魚の流れ星がふる。ゴールドもアップ。', 18, 3, 'raise', 1.3, 0x6fdcff, 'v_magic v_ring v_energy', 'fish'),
  yomi: S('因果の鎖', '敵を鎖でつなぎ、ダメージを分けあわせる。', 20, 4, 'raise', 1.2, 0xff4a4a, 'v_ring v_energy v_magic', 'chain'),
  riri: S('紅蓮疾走', 'かけぬけた あとが 燃えあがる。', 16, 1.6, 'dash', 1.8, 0xff8a3a, 'v_arc v_heavy SmallFlame01 FireBall01'),
  miya: S('断空の居合', '力をためて 一刀両断。かならず会心。', 16, 1.4, 'hv3', 0.5, 0xffd060, 'v_heavy v_arc v_energy v_ring'),
  roro: S('ガーディアン・ドローン', 'ドローンが 撃ちながら HPを回復する。', 22, 8, 'raise', 1.5, 0x4fe0a0, 'v_ring v_energy v_zap', 'drone'),
  seres: S('白銀の聖盾', '少しの間 ダメージを受けない。最後に衝撃波。', 22, 4, 'float', 1.3, 0xd8d0ff, 'v_ring v_energy v_heavy v_magic'),
  haruto: S('逆境の豪剣', 'HPが少ないほど強い 大ぶりの一撃。', 14, 1.1, 'hv4', 0.8, 0xff7a3a, 'v_heavy v_arc v_energy v_ring'),
  nagi: S('必中の三射', 'いちばん強い敵を 3連射でうちぬく。', 14, 1.4, 'blast', 1.3, 0xffa050, 'v_arrow v_ring v_energy'),
  yukino: S('白雪の静寂', 'まわりを こおらせる。', 17, 3, 'float', 1.3, 0x9fe4ff, 'v_ring v_magic iceN iceCol'),
  kuroha: S('無影連刃', '敵の背後に回りこみ、つぎつぎ斬る。', 15, 1.5, 'dash', 1.8, 0x6f8cff, 'v_arc v_heavy v_ring'),
  leaf: S('ヴェノム・ミスト', 'どくの霧を のこす。', 17, 6, 'toss', 1.3, 0x9fe04a, 'v_magic v_ring v_energy'),
  ren: S('飛燕三連', 'だんだん大きくなる 3回の斬撃を飛ばす。', 15, 1.6, 'sw1', 1.3, 0x5fc0ff, 'v_arc v_heavy v_ring'),
  meri: S('大樹の目覚め', '地面から木が つぎつぎ突きあげる。', 16, 1.6, 'pound', 1.3, 0xb6e05a, 'v_ring v_heavy v_energy'),
  jin: S('黄金の弾丸', 'コインを投げつける。倒した敵の ゴールド2倍。', 17, 8, 'toss', 1.6, 0xffcf4a, 'v_ring v_energy'),
  pote: S('バーニングバースト', 'あつあつの大きなイモが 爆発する。', 16, 1.6, 'toss', 1.1, 0xff9a3a, 'v_energy v_heavy v_ring Explosion02HD FireBall01', 'potato'),
};
/** +5, +10 and +15 strengthen it: damage, and more or bigger of whatever it is. */
export const sigTier = (star: number) => Math.min(3, Math.floor(star / 5));
export const SIG_MUL = [1, 1.25, 1.55, 2];
/** Where the face is in assets/chars/<id>_c.webp (share of width and height) and how far to zoom in, for the band shown on a cast. */
const F = (s: string) => Object.fromEntries(s.split(' ').map((x) => { const [id, ...n] = x.split(','); return [id, n.map(Number)]; }));
const FACE = F('aoi,.47,.37,3.2 lumina,.53,.31,3 nox,.5,.27,3 mint,.55,.3,2.8 nene,.5,.3,2.8 sora,.5,.28,3 gabu,.5,.36,2 mofi,.5,.45,2 buzz,.5,.27,2.6 yura,.48,.48,2.3 piko,.47,.48,2.6 tica,.45,.46,2.4 yomi,.5,.62,1.6 riri,.48,.32,2.8 miya,.5,.4,2.3 roro,.45,.38,2.3 seres,.48,.22,3 haruto,.48,.3,3 nagi,.48,.36,3.1 yukino,.5,.3,3 kuroha,.5,.55,2 leaf,.55,.32,2.5 ren,.47,.32,2.6 meri,.52,.35,2.2 jin,.48,.28,2.7 pote,.5,.47,1.6');
export const faceCss = (id: string, h: number) => { const [x, y, z] = FACE[id] ?? [0.5, 0.35, 2.5], H = h * z; return `height:${H}px;top:${h / 2 - y * H}px;left:calc(24% - ${x * H * 0.96}px)`; };
