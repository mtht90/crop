# スパイクスターズ

スマホで遊ぶ **2対2のインドアバレーボール** です(ブラウザで動きます)。
ボールが来たら輪が縮んでいくので、ぴったり重なるタイミングでタップ。レシーブ → みかたのトス → ジャンプしてスパイク、の流れを気持ちよく決めるゲームです。

- 1セット15点先取(14-14からは2点差がつくまで)・ラリーポイント制
- 相手はCPU(よわい / ふつう / つよい)。みかたもCPUが動きます
- 操作キャラはボールに近い選手へ自動で切り替わります(レシーブ・スパイク・ブロック・サーブ)
- キャラクターは **VRM(VRoid)** を使います
- **攻撃の作戦**:ボールがこちらに来たら、画面上のボタンで選ぶ(相手の作戦も表示)
  - クイック:低く速いトス。ブロックが間に合いにくい
  - オープン:高いトスで、しっかり打ち込む(標準)
  - バック:後ろから打つ。ブロックしにくい
  - フェイント:ブロックの裏にふわっと落とす
- **キャラ図鑑**:試合でコイン(勝ち150・負け50・得点×10)をもらい、キャラを解放。キャラごとに**パッシブ能力**がある
  - 進み具合(コイン・所持キャラ・チーム)は、その端末のブラウザに保存されます

## 操作

| モード | 移動 | レシーブ・トス | スパイク | ブロック | 狙い |
|---|---|---|---|---|---|
| かんたん | 自動 | タップ | タップでジャンプ → 自動で打つ | タップ | スワイプの向き |
| マニュアル | 左側をドラッグ(スティック) | A | B でジャンプ → A | B | スティックの向き |

- 狙いは「画面の上 = 相手コートの奥」「左右 = コース」。何もしなければ空いている所を狙います
- サーブ:1回目のタップでトス、輪が重なったら2回目のタップで打つ
- パソコンでも遊べます:矢印キー/WASD で移動・狙い、スペース = A、K = B
- 操作モードは一時停止メニューからも切り替えられます

## 収録キャラ

| キャラ | パッシブ | 解放 | モデル(VRoid Hub) | 作者 |
|---|---|---|---|---|
| クロハ | 鉄壁レシーブ(レシーブ範囲+0.35m) | 最初から | FREE 5 | animefreak |
| コン | キツネの読み(ブロックの幅・成功率アップ) | 最初から | 여우녀 | 심심양이 |
| キイ | ハイジャンプ(打点+0.2m・威力アップ) | 🪙300 | Ki | 6 |
| ネオン | ネコの脚(移動+15%・威力アップ) | 🪙600 | Neon neko free cat girl | Just Ruchu |

4体とも、モデルに書かれた条件で「再配布可・改変可・商用可・クレジット不要」です。
ネオンのモデルは「アバターとして演じる」のは作者のみ(avatarPermission: onlyAuthor)という設定です。ゲームのキャラとして動かす使い方とは別と考えて収録していますが、気になる場合は外してください。

## キャラクター(VRM)の追加のしかた

1. `python3 scripts/optimize_vrm.py 元の.vrm public/vrm/なまえ.vrm` でテクスチャを512pxに縮めて置く(スマホ向けに軽くする)
2. `src/roster.ts` の `KNOWN` に、名前・肩書き・パッシブ・解放コストを書く(書かなければ「パッシブなし・最初から使える」キャラになる)
3. サムネは `npm run dev` で開いたページのコンソールで `__thumb('file:なまえ.vrm')` を実行すると、ゲーム内と同じ見た目で撮れる(`public/vrm/thumbs/なまえ.jpg` に保存)

スマホに入っている `.vrm` を「VRMを追加(この端末)」から読み込むこともできます(その端末のブラウザだけに保存されます)。
VRMが1つもないときは、仮キャラ(色つきの人形)で遊べます。端末に読み込んだVRMは、最初から使えるキャラとして図鑑に並びます。

身長は約1.65mにそろえます。VRM 0.x / 1.0 どちらも読み込めます。勝つと喜んだ顔、負けると悲しい顔になります(表情が入っているモデルのみ)。

## 使っている外部素材

| 素材 | 出典 | ライセンス |
|---|---|---|
| キャラクター | VRoid Hub の配布モデル(上の表) | 各モデルの利用条件(再配布可) |
| 体育館の床 `laminate_floor_02` | [Poly Haven](https://polyhaven.com/a/laminate_floor_02) | CC0 |
| 映り込み用HDRI `gym_01` | [Poly Haven](https://polyhaven.com/a/gym_01) | CC0 |
| 打球音 | [37 hits/punches](https://opengameart.org/content/37-hitspunches)、[Punch](https://opengameart.org/content/punch) | CC0 |
| 拍手 | [Applause in a large hall](https://opengameart.org/content/applause-in-a-large-hall-or-church) | CC0 |
| 歓声 | [Crowd shouting/speaking ambience](https://opengameart.org/content/crowd-shoutingspeaking-ambience) | CC0 |
| ホイッスル | [Steam whistle](https://opengameart.org/content/steam-whistle) | CC0 |
| フォント M PLUS Rounded 1c | [@fontsource](https://fontsource.org/fonts/m-plus-rounded-1c) | SIL OFL |
| 3D / VRM | [three.js](https://threejs.org/)、[@pixiv/three-vrm](https://github.com/pixiv/three-vrm) | MIT |

音声は mp3 に変換、画像は縮小して `public/assets/` に入れています。

## 開発

```bash
cd volley
npm install
npm run dev      # スマホから同じWi-Fiで開ける(--host)
npm run build    # dist/ に公開用ファイル
```

`main` に push すると `.github/workflows/pages.yml` が GitHub Pages の `/volley/` に公開します。

## 構成

```
src/
  main.ts      画面(タイトル・HUD・一時停止・結果)、カメラ、ループ
  game.ts      試合の進行、ボールの物理、選手AI、判定(レシーブ/トス/スパイク/ブロック/サーブ)
  rules.ts     コート寸法と弾道計算
  rig.ts       VRM / 仮キャラの読み込みと、ボーンを動かすポーズアニメーション
  world.ts     体育館・コート・ネット・ボール
  input.ts     タッチ(かんたん/マニュアル)とキーボード
  audio.ts     効果音
  vrmStore.ts  VRM一覧(public/vrm と端末に保存したもの)
  roster.ts    キャラ図鑑(パッシブ・解放コスト)とセーブデータ
scripts/
  optimize_vrm.py  VRMのテクスチャを縮める
```
