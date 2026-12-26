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
  aoi: S('スカイ・ピアッサー', '巨大な光の矢が 一直線に敵をつらぬく。ボスに特に強い。', 18, 1.6, 'blast', 0.95, 0x4fc8ff, 'v_arrow v_energy v_ring v_magic'),
  lumina: S('スターライト・レイン', '星がふりつづける。その間 攻撃力アップ。', 20, 6, 'raise', 1.2, 0xff9ad8, 'v_magic v_ring v_energy'),
  nox: S('ミッドナイト・エッジ', '時を止め、まわりの敵をまとめて斬る。', 20, 1.7, 'sw4', 1.1, 0xa070ff, 'v_heavy v_arc v_energy v_ring'),
  mint: S('フォレスト・ブレス', '木の根が敵をとらえ、HPを回復する。', 18, 3, 'pound', 1.2, 0x8fe06a, 'v_ring v_magic v_heavy', 'vine'),
  nene: S('シャドウ・キャット', '影の分身が いっしょに敵を斬りまくる。', 18, 4, 'float', 1.8, 0xb88cff, 'v_arc v_heavy v_ring'),
  sora: S('ブルー・サイクロン', '回転斬りの竜巻で 敵を吸いよせて斬る。', 18, 3, 'sw4', 1.3, 0x6fc4ff, 'v_heavy v_arc v_ring'),
  gabu: S('グラトニー・バイト', '大きなアゴで かみつく。弱った敵は 一撃。', 16, 1.2, 'claw3', 1.4, 0x6fd0ff, 'v_heavy v_energy v_ring', 'jawU jawL'),
  mofi: S('ギガント・ナックル', '巨大グローブが 敵をまとめて ふきとばす。', 16, 1, 'claw2', 1.5, 0xff6a5a, 'v_heavy v_energy v_ring impact07', 'glove'),
  buzz: S('ゴールド・スティンガー', 'ハチたちが 針を連射。当たった敵は 遅くなる。', 18, 4.5, 'float', 1.6, 0xffc52f, 'v_ring v_energy', 'bee'),
  yura: S('ムーン・ララバイ', '敵をねむらせる。ねむった敵への ダメージ2倍。', 20, 4, 'raise', 1.2, 0xb79aff, 'v_magic v_ring v_energy', 'moon'),
  piko: S('ハウリング・ビート', '音の波で攻撃。攻撃スピードもアップ。', 20, 5, 'raise', 1.4, 0xff7ac0, 'v_ring v_magic v_energy', 'speaker'),
  tica: S('フィッシュ・メテオ', '魚の流れ星がふる。ゴールドもアップ。', 18, 3, 'raise', 1.3, 0x6fdcff, 'v_magic v_ring v_energy', 'fish'),
  yomi: S('カルマ・チェイン', '敵を鎖でつなぎ、ダメージを分けあわせる。', 20, 4, 'raise', 1.2, 0xff4a4a, 'v_ring v_energy v_magic', 'chain'),
  riri: S('クリムゾン・ラッシュ', 'かけぬけた あとが 燃えあがる。', 16, 1.6, 'dash', 1.8, 0xff8a3a, 'v_arc v_heavy SmallFlame01 FireBall01'),
  miya: S('ゼロ・スラッシュ', '力をためて 一刀両断。かならず会心。', 16, 1.4, 'hv3', 0.5, 0xffd060, 'v_heavy v_arc v_energy v_ring'),
  roro: S('ガーディアン・ドローン', 'ドローンが 撃ちながら HPを回復する。', 22, 8, 'raise', 1.5, 0x4fe0a0, 'v_ring v_energy v_zap', 'drone'),
  seres: S('シルバー・イージス', '少しの間 ダメージを受けない。最後に衝撃波。', 22, 4, 'float', 1.3, 0xd8d0ff, 'v_ring v_energy v_heavy v_magic'),
  haruto: S('リベンジ・ブレイク', 'HPが少ないほど強い 大ぶりの一撃。', 14, 1.1, 'hv4', 0.8, 0xff7a3a, 'v_heavy v_arc v_energy v_ring'),
  nagi: S('トリプル・スナイプ', 'いちばん強い敵を 3連射でうちぬく。', 14, 1.4, 'blast', 1.3, 0xffa050, 'v_arrow v_ring v_energy'),
  yukino: S('スノー・サイレンス', 'まわりを こおらせる。', 17, 3, 'float', 1.3, 0x9fe4ff, 'v_ring v_magic iceN iceCol'),
  kuroha: S('ファントム・ブレイド', '敵の背後に回りこみ、つぎつぎ斬る。', 15, 1.5, 'dash', 1.8, 0x6f8cff, 'v_arc v_heavy v_ring'),
  leaf: S('ヴェノム・ミスト', 'どくの霧を のこす。', 17, 6, 'toss', 1.3, 0x9fe04a, 'v_magic v_ring v_energy'),
  ren: S('トライ・スワロー', 'だんだん大きくなる 3回の斬撃を飛ばす。', 15, 1.6, 'sw1', 1.3, 0x5fc0ff, 'v_arc v_heavy v_ring'),
  meri: S('ワールド・ツリー', '地面から木が つぎつぎ突きあげる。', 16, 1.6, 'pound', 1.3, 0xb6e05a, 'v_ring v_heavy v_energy'),
  jin: S('ミリオン・バレット', 'コインを投げつける。倒した敵の ゴールド2倍。', 17, 8, 'toss', 1.6, 0xffcf4a, 'v_ring v_energy'),
  pote: S('バーニング・バースト', 'あつあつの大きなイモが 爆発する。', 16, 1.6, 'toss', 1.1, 0xff9a3a, 'v_energy v_heavy v_ring Explosion02HD FireBall01', 'potato'),
};
/** +5, +10 and +15 strengthen it: damage, and more or bigger of whatever it is. */
export const sigTier = (star: number) => Math.min(3, Math.floor(star / 5));
export const SIG_MUL = [1, 1.25, 1.55, 2];
