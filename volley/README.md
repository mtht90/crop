# スパイクスターズ

スマホ(横持ち)とPCで遊ぶ **2対2のインドアバレーボール** です(ブラウザで動きます)。
操作はボタン1つ。タイミングよく押して、レシーブ → トス → スパイクをつなげます。

- 1セット15点先取(14-14からは2点差がつくまで)・ラリーポイント制
- 相手はCPU(よわい / ふつう / つよい)
- キャラクターは **VRM(VRoid)**。動きは CC0 のモーション集を VRM に移して使っています
- **キャラ図鑑**:試合でコイン(勝ち150・負け50・得点×10)をもらい、キャラを解放。キャラごとに**パッシブ能力**がある

## 操作

| | スマホ | PC |
|---|---|---|
| アクション | 右下のボタン | Space |
| 打つ向き(スパイク・サーブ) | ボタンから左右に短くスワイプして離す | 押した瞬間の ← / → |

- ラリー中は、次にボールを触る選手へ操作が自動で切り替わります(足元の光る輪が操作中の選手)。選手はボールに触れる位置まで自動で寄ります
- ボタンの表示が場面に合わせて「サーブ」「レシーブ」「トス」「ジャンプ」「スパイク」「ブロック」に変わります
- 押した瞬間に判定します。押しっぱなしでは次の動作は出ません
- 判定のすぐ後に「早い」「ナイス」「遅い」が出ます。少しずれてもラリーは続きます

| 場面 | ベストのタイミング |
|---|---|
| レシーブ | ボールが腕に届く瞬間 |
| トス | 頭の上に落ちてきた瞬間 |
| スパイク | トスに合わせて1回押してジャンプ → 空中でボールが打点に来た瞬間にもう1回押して打つ。向きの入力がなければ正面へ |
| ブロック | 相手のスパイクに合わせて跳ぶ。打球がネットを越える瞬間に手が出ていれば止められる。早く跳びすぎると着地際に抜かれる(抜けた球は後ろの選手に操作が移る) |
| サーブ | 1回目でトス、落ちてきて打点に来た瞬間に2回目 |

- レシーブとトスがうまく続くほど、いつも同じ高さ・位置の読みやすいトスが上がります
- レシーブ・トス・スパイクの3つが全部「ナイス」なら、球速の上がった**パーフェクトスパイク**
- 打球の音と球速でも、うまく打てたかがわかります
- **攻撃の作戦**(クイック / オープン / バック / フェイント)は、こちらにボールが来たときに画面上のボタンで選べます(相手の作戦も表示)
- 進み具合(コイン・所持キャラ・チーム)は、その端末のブラウザに保存されます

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
| モーション(待機・走り・ジャンプ・着地・喜び など) | [Universal Animation Library 1・2](https://quaternius.com/packs/universalanimationlibrary.html)(Quaternius) | CC0 |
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
  rig.ts       VRM / 仮キャラの読み込みと、アニメーター(モーション+バレーのポーズを重ねる)
  motion.ts    モーションデータの読み込みと再生
  fx.ts        当たった瞬間の光・軌跡
  world.ts     体育館・コート・ネット・ボール
  input.ts     アクションボタン(タッチ・スワイプ)と Space / ←→
  audio.ts     効果音
  vrmStore.ts  VRM一覧(public/vrm と端末に保存したもの)
  roster.ts    キャラ図鑑(パッシブ・解放コスト)とセーブデータ
scripts/
  optimize_vrm.py   VRMのテクスチャを縮める
  retarget_ual.py   モーション集(glb)を VRM 用のデータ public/assets/anim/motions.json にする
preview.html        (開発用)モーションの確認ページ。npm run dev で /preview.html?clips=idle,jog,throw@0.4
```
