# VRM Walker

デスクトップの上を、かわいいキャラが 1 体のんびり歩き回るマスコットアプリ(Windows 用 exe)。

## できること
- タスクバーの上を、のんびり自由に歩く。ほとんどの時間は近くをぶらぶらして、ときどき遠出する
- 立ち止まって、きょろきょろする・のびをする・体育座りで休む・画面の端からのぞく
- 歩き・手をふる・おじぎなどは、本物の人の動き(モーションキャプチャ)をキャラの骨に移したもの。歩く速さに合わせて再生するので足がすべらない
- クリックすると「はーい」と手を上げたり、手をふったりする。ドラッグでつまむと振り子のように揺れ、はなすと落ちて着地する
- マウスが近くで動くとそっちを見る。まばたき・表情・髪や服の揺れ、足元の影

### 現実の話題でおしゃべり
- 現在地の天気(気温・体感・これから雨が降るか・日の入り・あしたの天気)、最近のニュースの見出し、祝日や季節の行事、
  時間帯や曜日、ノートパソコンのバッテリー、今日の集中の記録などから、そのときに合ったひとことを話す
- ニュースのふきだしはクリックすると記事が開く
- 場所はおおまかな現在地(IP アドレスから)。設定で市区町村名を入れて固定もできる。天気・ニュースの話題はオフにもできる
- パネルの「ホーム」で、時計・天気・ニュース・今日の記録をまとめて見られる

### タイマー・ポモドーロ
- タスクトレイのアイコンをクリック(またはキャラをダブルクリック)で、パネルが開く
- **タイマー**: 1 分〜1 時間のプリセット、＋/− で 1 分ずつ調整、名前もつけられる(「カップ麺」など)
- **ポモドーロ**: 集中 25 分 → 休憩 5 分 をくり返す(4 回ごとに 15 分休憩)。今日の回数と集中した分を記録
- 動いている間はキャラの頭の上に、のこり時間のバッジが出る
- 時間になると、チャイムが鳴ってキャラが片足を上げてよろこび、ふきだしで知らせる(隠していても出てくる)
- **休憩のおしらせ**: 休まずに 60 分(30/90 分も選べる)操作し続けると「ちょっと休憩しない？」
- 右クリックのメニューの「タイマー」からもすぐ始められる

### 邪魔にならないように
- キャラが描かれているピクセルの上だけクリックを受け取る。すぐ横のクリックは下のアプリに届く
- しばらくパソコンを操作しないと、ひざに顔をうずめて寝る。戻ってくると起きる
- ひとりごとは数分に 1 回くらい。メニューで「ひかえめ」「話さない」にもできる
- `Ctrl + Alt + H` でさっと隠す/出す
- ふだんは 60fps でなめらかに描き、寝ているときだけ 30fps に落とす

## 使い方
1. [Releases の「VRM Walker（最新版）」](https://github.com/mtht90/crop/releases/tag/vrm-walker-latest) から `VRM-Walker-Setup.exe` をダウンロードして実行
   (クリック 1 回でインストールされ、そのまま起動する。キャラが空から降りてくる)
2. タスクトレイのアイコンをクリックするとパネル(タイマー・ポモドーロ・設定)
3. キャラを右クリック、またはトレイアイコンを右クリックでメニュー
   - パネルを開く / タイマー / 大きさ / キャラ(いつもの子・手元の VRM) / 行動範囲 / おしゃべり / 歩き回る / 表示する / ログイン時に起動 / 終了

## 自動更新
- `vrm-walker/` を push するたびに、Actions(`.github/workflows/vrm-walker.yml`)が版番号を `0.2.<実行回数>` に上げて
  Windows 用インストーラーを作り、GitHub Releases に公開する
- 公開先は版ごとのタグではなく、固定のリリース `vrm-walker-latest` に毎回上書きする(同じリポジトリのほかのアプリのリリースとまざらないように)
- インストールしたアプリは起動の 10 秒後と、その後 1 時間ごとに Releases を確認する。新しい版があれば裏でダウンロードし、
  キャラが「新しい版が届いたよ！」と知らせる。次に終了したときに入れかわる
  (パネルのお知らせ、または右クリックのメニューの「更新して再起動」で今すぐ更新もできる)
- 前の portable 版(`VRM-Walker-0.1.0.exe`)は自動更新できないので、一度だけインストーラー版を入れ直してください

## exe の作り方(手元で)

```bash
npm ci
npm run dist      # release/ にインストーラーができる(公開はしない)
npm run release   # 公開まで(GH_TOKEN が必要。ふだんは Actions がやる)
```

## しくみ
- Electron で画面全体を覆う透明・最前面のウィンドウを出し、three.js + @pixiv/three-vrm で描く
- 立ち方・座り方などはボーンを直接回して作っている(`src/renderer/character.js`)。VRM 0.x と 1.0 の両方に対応
- モーションキャプチャは `scripts/build-motions.mjs` で BVH から VRM の正規化ボーン用のクォータニオンに変換して
  `src/renderer/motions.json` に入れている。BVH の基本姿勢は T ポーズではないので、関節の位置から骨ごとの補正を求めている
- 日本語フォントは `scripts/build-font.py` で使う文字だけに絞って同梱(1 ウェイト約 75KB)
- 天気・ニュースはメインプロセス(`src/world.js`)が取ってきて、ひとりごとは `src/renderer/talk.js` が組み立てる
- タイマーはメインプロセス(`src/focus.js`)で数え、パネル(`src/panel/`)とキャラに「いつ終わるか」を送る

## クレジット
- いつもの子: VRoid Project「AvatarSample_E」(CC0)。VRoid Studio の初期版で CC0 として公開されたサンプルモデル
  (入手元: [OpenGameArt](https://opengameart.org/content/vroid-studio-cc0-models)、
  利用条件: [VRoid ヘルプ](https://vroid.pixiv.help/hc/en-us/articles/4402614652569))
- モーション: [Bandai Namco Research Motion Dataset](https://github.com/BandaiNamcoResearchInc/Bandai-Namco-Research-Motiondataset)
  © Bandai Namco Research Inc. [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/)
  (walk / byebye / respond / bow をキャラ用に変換して使用)。**非営利でのみ利用可**なので、このアプリを売ったりはできない
- 天気: [Open-Meteo](https://open-meteo.com/)(CC BY 4.0)/ 現在地: [ipwho.is](https://ipwho.is/) / 祝日: [holidays-jp](https://holidays-jp.github.io/)
- ニュース: Yahoo!ニュース・トピックス、NHK の RSS(見出しとリンクだけを表示)
- フォント: [Inter](https://rsms.me/inter/)・[Zen Kaku Gothic New](https://github.com/googlefonts/zen-kakugothic)(SIL Open Font License 1.1、`assets/fonts/OFL-*.txt`)
- アイコン: [Lucide](https://lucide.dev)(ISC License、`src/panel/LICENSE-lucide.txt`)
