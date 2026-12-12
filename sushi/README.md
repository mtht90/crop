# すしさばき

回転寿司のレーンを流れてくる寿司を、スワイプで仕分けるスマホ向けゲーム(Vite + TypeScript + three.js)。

- 左右のお客さんは帰らずに、注文を出し続ける。吹き出しのいちばん下(大きいネタ)が次の注文で、その上に先の注文が小さく 3 つ並ぶ(上から下へ降りてくる)
- 動かすのは**いちばん手前の皿**(黄色い輪の皿)。レーンのどこにあってもスワイプできる。手前の端まで流してしまうとコンボが切れる(ライフは減らない)
- **左 / 右にスワイプ**:そのお客さんに出す
- **下にスワイプ**:ゴミ箱に捨てる(頼まれていないネタ用)
- 次の注文じゃないネタを出す・次の注文のネタを捨てる・待たせすぎ → ライフが減る(3つでおしまい)。待たせすぎた注文はあきらめて次へ進む
- 1皿さばくごとにレーンが少しずつ速くなる(はじめの約2.2倍まで)
- 8 皿出すごとにレベルアップ。ネタが増え、皿の間かくが詰まる
- 金の皿を正しくさばくと得点 3 倍

PC では矢印キー(← → ↓、A / D / S でも)で遊べる。Enter かスペースで開始・もう一度。

## 動かし方

```sh
npm install
npm run dev        # 開発サーバー
npm run build      # dist/ に出力
npm run build:json # .glb を配信できない置き場所向け(.glb を埋め込み glTF の .gltf.json に変える)
```

## 素材

| 使いどころ | 素材 | ライセンス |
| --- | --- | --- |
| 寿司ネタ | GASTRO Sushi Food Pack FREE(CGTrader) | Royalty Free No AI(**再配布不可**) |
| 店(レーン・カウンター・壁・のれん・ちょうちん・椅子・桶など) | `scripts/build_stage.py` で Blender から作ったもの | このリポジトリ |
| 看板・のれん・品書きの文字 | Zen Antique(使う文字だけ抜き出したもの) | SIL OFL 1.1 |
| お客さん | Kenney Cube Pets | CC0 |
| 皿・アプリのアイコンの寿司 | Kenney Food Kit | CC0 |
| ボタン・星 | Kenney UI Pack / Particle Pack | CC0 |
| 効果音・ジングル | Kenney Interface Sounds / Impact Sounds / Music Jingles | CC0 |
| 文字 | M PLUS Rounded 1c(使う文字だけ抜き出したもの) | SIL OFL 1.1 |

### 寿司ネタのモデル(public/models/neta.glb)

GASTRO の素材は再配布できないので、このリポジトリには入れていない(`.gitignore` 済み)。
CGTrader から `GASTRO_Sushi_Food_Pack_FREE_v2.0.blend` を入手して、Blender(4.2 で確認)で変換する:

```sh
blender -b GASTRO_Sushi_Food_Pack_FREE_v2.0.blend --python scripts/convert_gastro.py -- public/models/neta.glb
```

使うネタを、回転・大きさを焼き込み、底面の中心を原点にして、テクスチャを 1024px の JPEG にして 1 つの GLB に書き出す。

公開サイト(GitHub Pages の `/sushi/`)のビルド用に、暗号化したもの(`private/neta.glb.enc`)だけをリポジトリに置いている。
ビルドのときに、リポジトリの Secrets `SUSHI_NETA_KEY` の合言葉で元に戻す(`.github/workflows/pages.yml`)。
neta.glb を作り直したら、同じ合言葉で暗号化しなおす:

```sh
SUSHI_NETA_KEY=合言葉 openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -in public/models/neta.glb -out private/neta.glb.enc -pass env:SUSHI_NETA_KEY
```

### PWA

`public/manifest.webmanifest`・`public/sw.js`・`public/icons/`。ビルドすると、オフライン用に保存するファイルの一覧(`precache.json`)ができ、
sw.js のキャッシュ名に全ファイルの中身から作った値が入る(中身が変わると新しい版として入れかわる)。
アイコンは Kenney の寿司を Blender で撮って(`scripts/render_icon.py`)、紺の背景に載せたもの(`scripts/make_icons.py`)。

### 店のモデル(public/models/stage.glb)

```sh
python3 scripts/make_stage_textures.py   # 木目・のれん・品書きなどのテクスチャ(scripts/stage/tex)
blender -b --python scripts/build_stage.py -- public/models/stage.glb
```

### 文字(public/fonts)

画面に出す文字を増やしたら `python3 scripts/fetch_fonts.py` で取り直す(使う文字だけの M PLUS Rounded 1c と、見出し用の Zen Antique。どちらも OFL)。
