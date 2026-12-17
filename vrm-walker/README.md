# VRM Walker

デスクトップの上を、かわいいキャラが 1 体のんびり歩き回るマスコットアプリ(Windows 用 exe)。

## できること
- タスクバーの上を、のんびり自由に歩く。ほとんどの時間は近くをぶらぶらして、ときどき遠出する
- 立ち止まって、きょろきょろする・のびをする・体育座りで休む・画面の端からのぞく
- クリックすると手をふる。ドラッグでつまむと振り子のように揺れ、はなすと落ちて着地する
- マウスが近くで動くとそっちを見る。まばたき・表情・髪や服の揺れ、足元の影

### 邪魔にならないように
- キャラが描かれているピクセルの上だけクリックを受け取る。すぐ横のクリックは下のアプリに届く
- しばらくパソコンを操作しないと、ひざに顔をうずめて寝る。戻ってくると起きる
- ひとりごとは数分に 1 回くらい。メニューで「ひかえめ」「話さない」にもできる
- `Ctrl + Alt + H` でさっと隠す/出す
- 止まっているときは 30fps に落として負担を減らす

## 使い方
1. `VRM-Walker-x.x.x.exe` を起動(インストール不要)。キャラが空から降りてくる
2. キャラを右クリック、またはタスクトレイのアイコンでメニュー
   - 大きさ(ミニ〜大きめ) / キャラ(いつもの子・手元の VRM) / 行動範囲 / おしゃべり / 歩き回る / 表示する / ログイン時に起動 / 終了

## exe の作り方
GitHub に push すると Actions(`.github/workflows/vrm-walker.yml`)が Windows で exe を作る。
実行結果ページの Artifacts から `VRM-Walker` をダウンロード。

```bash
npm ci
npm run dist   # release/ に exe ができる
```

## しくみ
- Electron で画面全体を覆う透明・最前面のウィンドウを出し、three.js + @pixiv/three-vrm で描く
- 動きはボーンを直接回して作っている(`src/renderer/character.js`)。VRM 0.x と 1.0 の両方に対応

## クレジット
- いつもの子: VRoid Project「AvatarSample_E」(CC0)。VRoid Studio の初期版で CC0 として公開されたサンプルモデル
  (入手元: [OpenGameArt](https://opengameart.org/content/vroid-studio-cc0-models)、
  利用条件: [VRoid ヘルプ](https://vroid.pixiv.help/hc/en-us/articles/4402614652569))
