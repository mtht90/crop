# スパイクスターズ

スマホで遊ぶ **2対2のインドアバレーボール** です(ブラウザで動きます)。
ボールが来たら輪が縮んでいくので、ぴったり重なるタイミングでタップ。レシーブ → みかたのトス → ジャンプしてスパイク、の流れを気持ちよく決めるゲームです。

- 1セット15点先取(14-14からは2点差がつくまで)・ラリーポイント制
- 相手はCPU(よわい / ふつう / つよい)。みかたもCPUが動きます
- 操作キャラはボールに近い選手へ自動で切り替わります(レシーブ・スパイク・ブロック・サーブ)
- キャラクターは **VRM(VRoid)** を使います

## 操作

| モード | 移動 | レシーブ・トス | スパイク | ブロック | 狙い |
|---|---|---|---|---|---|
| かんたん | 自動 | タップ | タップでジャンプ → 自動で打つ | タップ | スワイプの向き |
| マニュアル | 左側をドラッグ(スティック) | A | B でジャンプ → A | B | スティックの向き |

- 狙いは「画面の上 = 相手コートの奥」「左右 = コース」。何もしなければ空いている所を狙います
- サーブ:1回目のタップでトス、輪が重なったら2回目のタップで打つ
- パソコンでも遊べます:矢印キー/WASD で移動・狙い、スペース = A、K = B
- 操作モードは一時停止メニューからも切り替えられます

## キャラクター(VRM)の入れ方

1. `volley/public/vrm/` に `.vrm` ファイルを置いてコミットする(詳しくは `public/vrm/README.md`)
2. タイトル画面の「キャラクター」で、あなた・みかた・あいて1・あいて2 に割り当てる

スマホに入っている `.vrm` を「VRMを追加(この端末)」から読み込むこともできます(その端末のブラウザだけに保存されます)。
VRMが1つもないときは、仮キャラ(色つきの人形)で遊べます。

身長は約1.65mにそろえます。VRM 0.x / 1.0 どちらも読み込めます。勝つと喜んだ顔、負けると悲しい顔になります(表情が入っているモデルのみ)。

## 使っている外部素材

| 素材 | 出典 | ライセンス |
|---|---|---|
| キャラクター | プレイヤーが用意した VRM(VRoid) | 各モデルの利用条件に従う |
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
```
