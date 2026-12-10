# まるかおポップ

VRoid(VRM)キャラの「顔」がぷにぷにの玉になって、ビンの中に積もります。
**同じ顔を指でなぞって3つ以上つなげると消える**、スマホ縦持ち向けのパズルゲームです(ブラウザで動きます)。

## あそびかた

- 制限時間は 60 秒。同じ顔をなぞって 3 つ以上つなげて離すと消える。長くつなげるほど点数が大きく増える
- **7つ以上** でボム、**10以上** で大ボム、**13以上** でスター(いちばん多い顔を全部消す)ができる。タップで爆発
- 3 秒以内に続けて消すと **コンボ**(点数アップ)
- 消した数で **フィーバー** ゲージがたまる。フィーバー中は時間が止まり、点数 2 倍
- えらんだキャラの顔を消すと **スキル** ゲージがたまる。右下のボタンで発動
- タイムアップ後、残ったボムは自動で爆発(ラストボーナス)
- しばらく触らないと、つなげられる場所が光る

## つづけたくなる仕組み

- コイン:プレイごと・ミッション達成・レベルアップ・ログインボーナス(連続ログインで増える)
- ガチャ(300コイン):新キャラが仲間になる。同じキャラが出るとスキルLv.アップ(最大5)。4回続けてハズレると次は必ず新キャラ
- ミッション 3 つ(達成すると次が出る)
- アイテム(+10秒 / ボムスタート / スコア+10%)、ベストまでの点差を常に表示、結果画面から「もう一回!」ですぐ再開(前回のアイテムを自動で買う)

## キャラと顔アイコン

顔ピースは VRM から自動で作っています。あごの下で切って頭だけを撮り、まわりを切り詰めて少しずんぐりさせ、下をまるく整えた「おもち形」(5つの表情:ふつう・まばたき・笑顔・びっくり・かなしい)。ゲームの中でキャラ色と白のふちどりを付けます。

```bash
npm run faces          # faces.config.json の全キャラを撮る → public/faces/
npm run faces -- kon   # 1キャラだけ撮り直す
```

キャラを増やすには `faces.config.json` に 1 行足して `npm run faces`。
`camera.chin`(切る高さ。頭のボーンからの差・m)、`camera.squash`(縦のつぶし具合)、`camera.widen`、`camera.back`(フードなど頭の後ろを切る)で形を調整できます。服・しっぽは自動で消えます。
スキルは `src/data.ts` の `SKILLS` に書きます(書かないキャラは「ポップ」スキル)。

| キャラ | スキル | モデル(VRoid Hub) | 作者 |
|---|---|---|---|
| クロハ | ブラックホール(まんなかを消す) | FREE 5 | animefreak |
| コン | へんげの術(まわりをコンに変える) | 여우녀 | 심심양이 |
| キイ | たてジャンプ(たて一列を消す) | Ki | 6 |
| ネオン | ネオンボム(ランダムにボムを作る) | Neon neko free cat girl | Just Ruchu |

VRM 本体はバレーゲームと共通(`../volley/public/vrm/`)。ゲームには顔の PNG だけが入ります。

## 開発

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # dist/ に出力
```

GitHub Pages では `/puzzle/` に公開されます(`.github/workflows/pages.yml`)。

## 使っている外部素材

| 素材 | 出典 | ライセンス |
|---|---|---|
| キャラクター(顔アイコンの元) | 上の表の VRoid Hub モデル | 再配布・改変可・クレジット不要 |
| BGM | Happy Adventure (Loop)(TinyWorlds)、Shop Theme(Cleyton Kauffman)— OpenGameArt | CC0 |
| 効果音 | Pop sounds(cogitollc)、Steam whistle — OpenGameArt / [SFX Kit](https://github.com/wyzowl/sfx-kit)(Wyzowl、npm `@fastmotion/sfx` から取得) | CC0 |
| アイコン(ボム・スター・時計・コイン など) | [game-icons.net](https://game-icons.net/)(Lorc、Delapouite) | CC BY 3.0 |
| ボタン・パネル・星などのUI | [Kenney UI Pack](https://opengameart.org/content/ui-pack) | CC0 |
| 一時停止アイコン | [Kenney](https://kenney.nl) Mobile Controls | CC0 |
| フォント M PLUS Rounded 1c | [Google Fonts](https://fonts.google.com/specimen/M+PLUS+Rounded+1c) | SIL OFL |
| 顔の撮影 | [three.js](https://threejs.org/)、[@pixiv/three-vrm](https://github.com/pixiv/three-vrm) | MIT |
