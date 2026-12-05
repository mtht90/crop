# スパイクスターズ

スマホ(横持ち。縦のままでも画面を回して横向きで表示)とPCで遊ぶ **2対2のインドアバレーボール** です(ブラウザで動きます)。
自分の選手を自分で動かし、狙った所へレシーブ → トス → スパイクをつなげます(味方1人と相手2人はCPU)。

- 1セット15点先取(14-14からは2点差がつくまで)・ラリーポイント制
- 相手はCPU(よわい / ふつう / つよい)。「つよい」では味方のCPUも相手と同じくらい強くなる
- キャラクターは **VRM(VRoid)**。動きは CC0 のモーション集を VRM に移して使っています
- **キャラ図鑑**:試合でコイン(勝ち150・負け50・得点×10)をもらい、キャラを解放。キャラごとに**パッシブ能力**がある
- **トロフィー**:勝つとチームの2人それぞれにトロフィーが貯まり、負けると減る(40未満なら減らない)。つよいほど多く、圧勝(8点差以上)・3連勝からボーナス。キャラごとにランク(ブロンズ → シルバー → ゴールド → ダイヤ → マスター → レジェンド)
- **トロフィーロード**:全キャラの合計で進み、節目でコインやキャラ(🏆100 でキイ、🏆300 でネオン)がもらえる

## 操作

| 動作 | PC | スマホ(横持ち) |
|---|---|---|
| 移動 | WASD / 矢印 | 画面の左半分を触るとスティック |
| ダッシュ(スタミナを使う) | Ctrl / W の2度押し | スティックを端まで倒す |
| 狙い(打つ先) | マウスが指す床の位置(印が出る) | 自動(印は出ない)。レシーブ・トスは味方へ、スパイク・サーブは相手のいない所へ |
| レシーブ | 地上で左クリック | 「レシーブ」ボタン |
| スパイク | 空中で左クリックを押してため、離して打つ | 空中で「スパイク」ボタン |
| トス | E(押したままなら低く速いトス) | 「トス」ボタン |
| ジャンプ | Space(押してため、離して跳ぶ) | 「ジャンプ」ボタン |
| 飛びつき / ブロック | 届かない低い球でレシーブ(自動)・地上で右クリック / 空中で右クリックを押したまま | 「ダイブ」/ 空中で「ブロック」 |
| サーブ | 左クリックでトス → 落ちてくる所で左クリック(走って跳んで空中で打てばジャンプサーブ) | 「サーブ」ボタン |

- **レシーブ**はボールが腕の所に来る瞬間、**トス**は頭の上に落ちてくる瞬間に押す。押すのが早いと少し待ってから当たる。判定のすぐ後に「早い」「ナイス」「遅い」が出て、ずれるほど狙いからそれます
- **スパイク**は、ジャンプの頂点あたりで打つと「ナイス」。ためが長いほど強く、ネットより高い所で打つほど速い。軽く押すだけならフェイント。W(前)を押しながらで強打、A/D(左右)を押しながらで曲がる球
- 空中でボタンを押しっぱなしにしておくと、ボールが一番近づいた所で自動で打ちます(少し早く離しても、すぐ来るなら打てます)
- **大ジャンプ**:スタミナ満タンで、ジャンプのためが緑になった所で離すと、スタミナを全部使って高く跳ぶ
- **飛びつき**は落下点へ向かって飛ぶ。スタミナが足りないと起き上がりが遅い
- **ブロック**はネット前で跳んで右クリックを押したまま。打球が手の真ん中に来るほどシャットアウトしやすい
- 味方はCPU。自分が1回目に触ると味方がトスを上げ、2回目に触ると味方が打ちます。味方が1回目を拾ったら、自分がトス役です
- ボールのまわりの「タイミングの輪」: 外の輪が縮んで白い線と重なった瞬間が押しどき。ずれが小さいほど 早い/遅い → グッド → ナイス(白) → ジャスト!!(金)。ジャストはレシーブ・トスが狙い通り、サーブ・スパイクは威力大(スパイクは押しっぱなしの自動打ちだとナイスまで)。色で押すボタンが分かる(オレンジ=レシーブ/緑=トス/青=ジャンプ/赤=スパイク/黄=サーブ/紫=ダイブ)
- 同じ人の2回連続のタッチ・4回目のタッチは反則
- レシーブ・トス・スパイクが全部「ナイス」なら、球速の上がった**パーフェクトスパイク**
- 進み具合(コイン・所持キャラ・チーム・トロフィー)は、その端末のブラウザに保存されます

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
| ボタン・スティック・一部アイコン | [Mobile Controls](https://kenney.nl/assets/mobile-controls)(Kenney、[OpenGameArt](https://opengameart.org/content/onscreen-controls-8-styles)) | CC0 |
| アクションのアイコン(ボール・パンチ・手・跳ぶ人) | [game-icons.net](https://game-icons.net/)(Delapouite、Lorc) | CC BY 3.0 |
| フォント M PLUS Rounded 1c | [@fontsource](https://fontsource.org/fonts/m-plus-rounded-1c) | SIL OFL |
| 3D / VRM | [three.js](https://threejs.org/)、[@pixiv/three-vrm](https://github.com/pixiv/three-vrm) | MIT |

音声は mp3 に変換、画像は縮小して `public/assets/` に入れています。UI の SVG は `src/ui/`(出典は `src/ui/CREDITS.txt`)。

## Netlify で公開する(無料)

リポジトリの一番上の `netlify.toml` に設定を書いてあるので、つなぐだけで自動でビルド・公開されます(push のたびに更新)。

1. https://app.netlify.com に GitHub でログイン
2.「Add new project」→「Import an existing project」→「GitHub」→ `mtht90/crop` を選ぶ
3. 設定は `netlify.toml` から自動で入る(Base directory: `volley`、Build command: `npm run build`、Publish directory: `volley/dist`)。Branch to deploy は `main`
4.「Deploy」→ `https://<サイト名>.netlify.app` で遊べる(サイト名は「Site configuration」→「Change site name」で変えられる)

- `public/_headers` のキャッシュ設定、スマホの「ホーム画面に追加」は Netlify でもそのまま効く
- `main` 以外のブランチや PR には、お試し版(Deploy Preview)の URL が作られる

## Cloudflare Pages で公開する(無料)

Cloudflare のダッシュボードで GitHub のリポジトリをつなぐと、push のたびに自動でビルド・公開されます。

1. Cloudflare にログイン →「Workers & Pages」→「作成」→「Pages」→「Git に接続」
2. `mtht90/crop` を選ぶ
3. ビルドの設定
   - 本番ブランチ: `main`
   - フレームワーク: なし(None)
   - ビルドコマンド: `npm run build`
   - ビルド出力ディレクトリ: `dist`
   - ルートディレクトリ(詳細設定): `volley`
4. 「保存してデプロイ」→ `https://<プロジェクト名>.pages.dev` で遊べる

- Node のバージョンは `.node-version`(22)で指定済み
- `public/_headers` … キャッシュの設定(名前に版が入るファイルは長く、ページ本体は毎回新しく)
- `public/manifest.webmanifest`・`public/sw.js` … スマホの「ホーム画面に追加」でアプリのように全画面で起動し、一度遊べばオフラインでも動く
  - `.vrm` や音など、名前に版が入らないファイルを差し替えたときは `sw.js` の `CACHE` の数字を上げる
- `main` 以外のブランチに push すると、別の URL でお試し版(プレビュー)が作られる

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
  game.ts      試合の進行、ボールの物理、味方・相手のAI、自分の操作(移動・ため・狙い・判定)
  rules.ts     コート寸法と弾道計算
  rig.ts       VRM / 仮キャラの読み込みと、アニメーター(モーション+バレーのポーズを重ねる)
  motion.ts    モーションデータの読み込みと再生
  footik.ts    足の接地(走り・歩きで床に着いた足をすべらせない 2 本骨の IK)
  fx.ts        当たった瞬間の光・軌跡
  world.ts     体育館・コート・ネット・ボール
  input.ts     入力(キーボード・マウス・タッチのスティック/ボタン)
  autopilot.ts (開発用)自分の操作を自動で行う。npm run dev で /?auto=0.05(数字はタイミングのずれ)
  audio.ts     効果音
  vrmStore.ts  VRM一覧(public/vrm と端末に保存したもの)
  roster.ts    キャラ図鑑(パッシブ・解放コスト)とセーブデータ
  trophies.ts  トロフィー(増減・ランク・トロフィーロード)
  view.ts      縦持ちのスマホで画面を 90° 回して横向きにする(タッチ位置・スクロールも変換)
scripts/
  optimize_vrm.py   VRMのテクスチャを縮める
  retarget_ual.py   モーション集(glb)を VRM 用のデータ public/assets/anim/motions.json にする
preview.html        (開発用)モーションの確認ページ。npm run dev で /preview.html?clips=idle,jog,throw@0.4
```
