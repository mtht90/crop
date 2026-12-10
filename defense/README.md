# どうぶつ大戦線

3D アバター(VRM)の仲間を出撃させて、魔物の城を落とす横スクロール・タワーディフェンスです。
ブラウザだけで動きます(スマホ横持ち・PC 対応)。

## 遊び方

- お金は時間でたまります。下のボタンでキャラを出撃(PC は `1`〜`0` キー)
- **おさいふ**(左下 / `W`)を強くすると、お金の上限とたまる速さが上がります
- **どうぶつ砲**(右下 / `Space`)はたまると発射でき、前の敵をまとめてふっとばします
- 敵の城の体力を 0 にすると勝ち。自分の城が落ちると負け
- ボスステージでは、敵の城を攻撃するとボスが現れ、味方が全員ふっとばされます
- 画面のドラッグ・`←` `→` で見回し、ホイール・2本指・右の `＋` `－` で拡大縮小。`全体`(`Z`)で戦場をまるごと見わたせます。上の小さな地図を押すとそこへ飛びます。`🎥` で自動カメラの切り替え、`×2` で倍速
- 勝つと XP がもらえます。XP でキャラのレベルアップ(Lv.10 で進化)、新しい仲間の解放、研究所での強化ができます

### しくみ

- キャラは体力が減るたびに決まった回数だけ「ふっとび」ます(ノックバック)
- 範囲攻撃・遠距離攻撃(弾・魔法・ブレス)・波動・会心・ふっとばし・動きを止める、の特殊能力があります
- 敵の属性(🪽 空飛ぶ敵 / 💀 アンデッド / 😈 魔族)に「めっぽう強い」キャラは 2.5 倍のダメージを与え、受けるダメージが半分になります
- 強いキャラは数回に 1 回 **必殺技**(隕石・落雷・大斬撃・竜巻・極太ビーム・大爆発・地割れ・吹雪・火柱・百裂拳・闇の渦・大津波)をカットインつきで放ちます
- 10 章 52 ステージ(草原・ビーチ・雪原・魔王の荒野・砂漠・さくら街道・もみじの山・たそがれ渓谷・火山・月の裏側)。ステージごとに天気(雨・雪・花びら・落ち葉・火の粉・砂ぼこり・ホタル)や時間帯(昼・夕方・夜)が変わります。各章の最後はボス戦
- 仲間は全 47 体

## 開発

```sh
npm install
npm run dev        # http://localhost:5173/
npm run build      # dist/ に出力
npm run typecheck
```

- `?stage=2-3` を付けて開くと、そのステージをすぐに遊べます(開発用。`&unlock=20` で全キャラ Lv.20)
- `dev/thumbs.html` は、キャラと敵の小さな絵(`public/assets/ui/thumbs/`)を作るためのページです

### 構成

| ファイル | 内容 |
| --- | --- |
| `src/data.ts` | キャラ・敵・ステージ・研究の数値 |
| `src/battle.ts` | 戦闘(移動・攻撃・ふっとび・弾・波動・ボス・お金・どうぶつ砲・カメラ) |
| `src/world.ts` | ステージの 3D(空・地面・道・木や岩・城・光と影) |
| `src/actor.ts` | キャラ 1 体の見た目(VRM / glTF の複製とアニメーション) |
| `src/motion.ts` | 人型モーションを VRM の骨に合わせて焼き込む |
| `src/fx.ts` | 火花・煙・光の輪・ビームなどの効果 |
| `src/main.ts` | 画面(タイトル・ステージ選択・編成・研究所・バトルの操作盤) |
| `scripts/retarget_ual.py` | Universal Animation Library のモーションを `motions.json` に変換 |
| `scripts/optimize_vrm.py` | VRM のテクスチャを縮小・JPEG 化 |

## 素材とライセンス

すべて外部の素材です。作者の皆さまに感謝します。

### キャラクター(VRM)

- **100Avatars**(Polygonal Mind / VIPE) — CC0 1.0
  lilteddy, weirdcat, dogoburger, meganthefox, snailkid, coolbee, kiba, cooltiger, lilshark, cutesaurus, goodknight, two-tails, yetidude, buffedwolf, megaangel
  追加: abissaldude, agnes, anna, badbot, baosamurai, bruno, chester, coolcyclops, coolthief, crowley, cursedamy, drakethetrader, dreameater, dreamfighter, evilpendra, fireeye, juanita, kardialtheconsumer, ladyfawn, paco, piratebot, rippedjimbo, snakebot, sportmecha
- **Polygonal Mind** — CC0 1.0: Aurora, Orion
- **ToxSam** — CC0 1.0: Chubby Tubby Cat, Crustybutt da king, EYE Diviner, EYE Zealot, FrostyBoogie, MaxHax
  入手元: Open Source Avatars (https://www.opensourceavatars.com/) の公開リスト(Arweave 上の VRM)。VRM 内のライセンス情報(CC0・誰でも利用可)を確認済み。テクスチャのみ縮小しています。

### モーション

- **Universal Animation Library / Universal Animation Library 2**(Quaternius) — CC0 1.0 — https://quaternius.com/

### 敵・城・背景の 3D モデル

- **Cute Animated Monsters Pack**(Quaternius) — CC0 1.0 — https://opengameart.org/ (Quaternius のアップロード) / https://quaternius.com/
- **Animated Monster Pack**(Quaternius: Bat, Dragon, Skeleton, Slime) — CC0 1.0
- **Stylized Nature MegaKit**(Quaternius) — CC0 1.0
- **Medieval Village MegaKit / Fantasy Props MegaKit**(Quaternius) — CC0 1.0
  城・柵・荷車・木箱は、これらの部品を組み合わせて作りました(FBX → glTF に変換、テクスチャを統合・縮小)。

### 空・地面(Poly Haven、すべて CC0 1.0 — https://polyhaven.com/)

- HDRI: kloofendal_48d_partly_cloudy_puresky, kloppenheim_06_puresky, snowy_park_01, rogland_clear_night, qwantani_noon_puresky, belfast_sunset_puresky, qwantani_dusk_2_puresky(JPG に変換)
- テクスチャ: sparse_grass, aerial_beach_01, snow_02, rocky_terrain_02, forrest_ground_01, aerial_sand, dry_ground_rocks, forest_leaves_02, leaf_scattered_gravel, cracked_red_ground, burned_ground_01, dark_rock, moon_01

### 音楽

- "Flowerbed Fields" — Zane Little — CC0 1.0(タイトル)
- "Great Mission", "Flags", "Waking the Devil" — Alexander Ehlers — CC0 1.0
- "Battle Theme A" — cynicmusic — CC0 1.0
- "Determined Pursuit" — emmama — CC0 1.0
- "Happy Levels: Forest" と勝利・敗北のジングル — **Spring Spring** — **CC BY 4.0 / CC BY 3.0**(https://opengameart.org/users/spring-spring)

### 効果音

- "37 Hits/Punches" — qubodup — CC0 1.0
- "Sword Sounds" — StarNinjas — CC0 1.0
- "80 CC0 RPG SFX", "100 CC0 SFX", "Breaking" — rubberduck — CC0 1.0
- "Explosion" — **Michel Baradari**(qubodup 版) — **CC BY 3.0**
- "Monster Sound Effects" — **Michel Baradari** — **CC BY 3.0**
- "Doomsday Laser" — tad — CC0 1.0
- "Pop sounds" — wubitog — CC0 1.0
- "Level up / power up" — wobbleboxx — CC0 1.0
- "UI Audio" — Kenney — CC0 1.0

いずれも OpenGameArt.org (https://opengameart.org/) から入手し、MP3 に変換・音量をそろえています。

### フォント

- M PLUS Rounded 1c — SIL Open Font License 1.1(@fontsource 経由)
- Dela Gothic One(見出し・カットイン用)— SIL Open Font License 1.1(@fontsource 経由)

### ライブラリ

- three.js(MIT)、@pixiv/three-vrm(MIT)、Vite(MIT)
