# 鬼祓いの札(おにばらいのふだ)

札(カード)を集めながら妖怪の山を登る、スマホ向けのローグライク・カードバトル(Vite + TypeScript)。
カードの絵・敵・背景には、葛飾北斎・月岡芳年・歌川国芳などのパブリックドメインの浮世絵を使っている。

## 遊び方

- **地図**:下から上へ進む。行き先は 妖怪 / 強敵 / できごと / 休み処 / 行商人 / 宝箱。幕の最後に「ぬし」がいる
- **2 幕構成**:1 幕目のぬしは大天狗、2 幕目(最後)は九尾の狐。1 幕目のぬしを倒すと、強いお守りを 1 つ選んで HP 全回復
- **カードを使う**:手札のカードを**上へスワイプ**して離す。敵を狙うカードは、狙う敵まで引っぱって離す(赤い矢印が出る。敵が 1 体ならどこで離してもよい)
- **カードをタップ**すると大きく表示される。傾けるとホロが光り、フレーバーテキストと絵の作者が見られる。「使う」ボタンでも使える
- 敵の頭上に次の行動が出る(剣=攻撃・盾=防御・矢印=強化・渦=弱体化)。敵や自分をタップすると状態の説明が出る
- **灯(ともしび)**:このゲーム独自のしくみ。「狐火」「灯籠の守り」などでため、「炎上斬り」「業火」「火炎障壁」でまとめて使う
- 冒険は地図の画面に戻るたびに自動で保存される(localStorage)

PC ではキーボードの 1〜9 で手札を使う(狙いが必要なら敵をクリック)、E か Enter でターン終了。

## カードのデザイン

`src/cardview.ts` と `src/style.css` の「カード」の節。カードは 63:88 の比率で、中の大きさはすべてカードの幅(`cqw`)で決まるので、手札でも拡大表示でも同じ見た目になる。

- 種類ごとの枠:攻撃札=朱と金(青海波の地紋)、術札=藍と銀(菱の地紋)、秘伝札=紫と金(亀甲の地紋)
- コストの宝珠、名前、種類のアイコン、絵の窓(右下に絵師名)、種類とレア度の帯、和紙の本文、収録番号(例 `012/042`)
- 「めずらしい」は絵の窓がホロ(虹色+きらめき)、「ときどき」は枠だけ光るリバースホロ。拡大表示では指やマウスで傾けるとホロとツヤが動く

## 中身

| ファイル | 内容 |
| --- | --- |
| `src/cards.ts` | カード 42 種(基本 3・よくある 13・ときどき 16・めずらしい 10)。説明文と効果 |
| `src/flavor.ts` | カードのフレーバーテキスト |
| `src/cardview.ts` | カードの見た目、裏面、拡大表示の傾き |
| `src/enemies.ts` | 敵 18 種(ぬし 2・強敵 5 を含む)と行動パターン、出てくる組み合わせ |
| `src/relics.ts` | お守り 18 種 |
| `src/events.ts` | できごと 6 種 |
| `src/combat.ts` | 戦闘のしくみ(ダメージ計算・状態異常・ターンの流れ) |
| `src/run.ts` | 冒険の状態、地図の生成、報酬、保存 |
| `src/main.ts` | 画面の表示と操作(スワイプ・狙い・カードが飛ぶ動き) |
| `src/vfx.ts` | 戦闘のエフェクト(canvas:斬撃・火の粉・毒の泡・墨の散り方など) |
| `src/sfx.ts` | 効果音と BGM |
| `src/icons.ts` | game-icons.net のアイコン(使う分だけ) |
| `src/artinfo.ts` | 絵の作者・題名・所蔵先(クレジット画面と拡大表示に出す) |
| `src/fonts.css`, `src/fonts/` | ゲームで使う文字だけに絞った Web フォント |
| `public/assets/` | 絵(`card/` `enemy/` `bg/`、WebP)と音(`audio/`、MP3) |

カードや敵を足すときは、それぞれの一覧に 1 件追加し、同じ id の絵を `public/assets/card/`(560×400)か `public/assets/enemy/`(420×560)に置く。新しい文字を使ったらフォントを作りなおす。

## 素材とライセンス

ゲームの中の「素材・クレジット」画面にも同じ内容がある。

- **絵**:浮世絵(パブリックドメイン)。Art Institute of Chicago(CC0)、The Metropolitan Museum of Art(Open Access, CC0)、Wikimedia Commons。トリミングと縮小をしている
- **音楽**:Kevin MacLeod(incompetech.com)「Ishikari Lore」「Asian Drums」「Crossing the Chasm」「Oppressive Gloom」— CC BY 4.0
- **効果音**:Kenney、rubberduck、starninjas、artisticdude、listener ほか(CC0)、Viktor Kraus「Magic SFX Preview Pack」・dokashiteru「3 heal spells」(CC BY 3.0)— OpenGameArt.org
- **アイコン**:game-icons.net(Lorc、Delapouite ほか)— CC BY 3.0
- **フォント**:Dela Gothic One、Shippori Mincho B1、Zen Kaku Gothic New、Yuji Syuku — SIL Open Font License 1.1

## 動かし方

```sh
npm install
npm run dev    # 開発サーバー
npm run build  # dist/ に出力
```

URL に `?debug` をつけると、ブラウザのコンソールで `__dbg()` から今の状態を見られる。

GitHub Pages では `/onibarai/` に置かれる(`.github/workflows/pages.yml`)。
