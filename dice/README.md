# ダイスパーティ

いろんなサイコロを使って遊ぶ 3D すごろくです(あなた 1 人 + CPU 3 人)。
コインをためてスターを買い、ターンが終わったときにスターがいちばん多い人の勝ち。

- three.js + TypeScript + Vite(ブラウザだけで動きます。スマホ・PC 対応、オフラインでも遊べます)
- キャラクターはバレーゲーム(`../volley`)と同じ VRoid Hub の VRM モデル
- 絵・音・キャラクターはすべて外部素材(なるべく CC0 以外。下のクレジット参照)

## 遊び方

1. 自分の番に「サイコロ」を選んでふる。持っているサイコロから 1 つ選べます
2. 止まったマスでいろいろ起きます
   - 青 +3 コイン / 赤 −3 コイン(ラスト 5 ターンは 2 倍)
   - ! … ハプニング(つむじ風・コインの雨・入れかえ・スター移動 など)
   - クローバー … ラッキー(宝箱からコインやアイテム)
   - サイコロ(サイコロがもらえる)/ ワープ / おばけ(コインを持っていかれる)/ コイン銀行(通ると 3 コイン預け、止まると全部もらえる)
3. **スター**(20 コイン)は道の上の星の場所を通ると買えます。買うと別の場所に移動します
4. **アイテムの店**・**サイコロの店**を通ると買い物ができます
5. 分かれ道では行き先を選べます(矢印キーでも選べます)
6. 最終ターンのあとボーナススター(ダイス王・あるき王・コイン王)があり、順位が決まります

### サイコロ(12 種)

| サイコロ | 目 | 値段 |
| --- | --- | --- |
| ふつうのサイコロ | 1〜6 | 最初から |
| ちびダイス(4 面) | 1〜4 | 3 |
| ピッタリダイス | 3・4・5 だけ | 5 |
| バックダイス | −3〜−1・1〜3(マイナスはうしろへ) | 5 |
| ハチメンダイス | 1〜8 | 6 |
| コインダイス | 1〜6(出た目 ×2 のコインも) | 7 |
| バクチダイス | 1 か 10 | 8 |
| ダブルダイス | 6 面 ×2(ゾロ目で +10 コイン) | 10 |
| ジュウニメンダイス | 1〜12 | 10 |
| ニジュウメンダイス | 1〜20 | 15 |
| トリプルダイス | 6 面 ×3(ゾロ目で +30 コイン) | 18 |
| スターダイス | 1〜11 と ★(★ ならスターの目の前へワープ) | 22 |

### アイテム(9 種)

おかわりポーション・ラッキーポーション・まもりのお守り・トラバサミ・いれかえの巻物・ドロボウの手・ダイスの魔導書・スターへのとびら・おばけのランプ。
サイコロもアイテムも 3 つまで持てます。

### 保存

自分の番が始まるたびに自動で保存されます。タイトルの「つづきから」で再開できます。

## 開発

```bash
npm install
```

```bash
npm run dev
```

```bash
npm run build
```

- キャラクターの VRM・モーションは `../volley/public` のものを共有しています(ビルド時に `dist/` へコピー)
- 3D モデルは `scripts/convert_models.py`(Blender の Python)で FBX などから glb に変換しました
- 開発用 URL オプション: `?auto`(全員 CPU)、`?ts=3`(3 倍速)、`?turns=2`(ターン数)

## クレジット

すべて外部の素材を、それぞれのライセンスに従って使っています。CC BY は「作者名の表示」が条件です。
CC0 はモーションだけです(VRM 用の人型モーションで、CC0 以外の適当なものが見つからなかったため)。

### 3D モデル

| 素材 | 作者 | 配布元 | ライセンス |
| --- | --- | --- | --- |
| Ultimate Modular RPG Village(建物・木・岩・花・小物・家具) | Zsky | OpenGameArt | CC BY 4.0 |
| 3d Dice(4・6・8・12・20 面。Blender 製でないサイコロだけ) | victorzzt | OpenGameArt | CC BY 4.0 |
| Low poly, flat textured, treasure chest. | Skeleton64 | OpenGameArt | CC BY 4.0 |
| Star | JeremyWoods | OpenGameArt | CC BY 3.0 |

### キャラクター(VRoid Hub)

| キャラ | モデル | 作者 |
| --- | --- | --- |
| クロハ | FREE 5 | animefreak |
| コン | 여우녀 | 심심양이 |
| キイ | Ki | 6 |
| ネオン | Neon neko free cat girl | Just Ruchu |

各モデルの利用条件に従って使用しています。

### モーション

- Universal Animation Library 1・2 … Quaternius(CC0)

### 音楽(incompetech.com, CC BY 4.0)

Kevin MacLeod「Monkeys Spinning Monkeys」「Fluffing a Duck」「Local Forecast - Elevator」「Sneaky Snitch」「Wallpaper」
Licensed under Creative Commons: By Attribution 4.0 License — https://creativecommons.org/licenses/by/4.0/

### 効果音(OpenGameArt)

| 素材 | 作者 | ライセンス |
| --- | --- | --- |
| Multiple Dice Rolling | Justin Nichol | CC BY 3.0 |
| Bubble Pop | pokmon63 | CC BY 3.0 |
| Coins sounds | jalastram | CC BY 3.0 |
| Coin Sounds | Varkalandar | CC BY 3.0 |
| Menu Selection Click | NenadSimic | CC BY 3.0 |
| UI Accept・Decline / Jingles / Magic SFX | ViRiX (David McKee) | CC BY 3.0 |
| Won! (Orchestral winning jingle) | spuispuin | CC BY 4.0 |
| Level Up sound effects | bart | CC BY 3.0 |
| Applause | Blender Foundation | CC BY 3.0 |
| Shimmer | The Berklee College of Music | CC BY 3.0 |
| Free Crowd Cheering Sounds | Gregor Quendel | CC BY 4.0 |
| 100+ game sound effects | Damaged Panda | CC BY 3.0 |

効果音は長さ・音量をそろえ、mp3 に変換しています。

### アイコン

game-icons.net … Delapouite, Lorc, Skoll, DarkZaitzev(CC BY 3.0)

### フォント

M PLUS Rounded 1c / Dela Gothic One(SIL Open Font License 1.1)

### プログラム

three.js(MIT)、@pixiv/three-vrm(MIT)

アプリのアイコン(`public/icons`)と、`scripts/make_dice.py` で Blender から作ったサイコロ(`public/assets/models/die_*.glb`、見本 `design/dice-lineup.jpg`)は、このゲーム用に作ったものです。
