# 空に浮かぶ島の村(Blender プロシージャルシーン)

外部アセットを一切使わず、**Python スクリプト 1 本(`floating_village.py`)だけ**で Blender のシーンを一から組み立て、
静止画・ターンテーブル動画・Web 用 GLB・.blend ファイルまで書き出します。

![hero](output/hero.png)

| 村の中 | 島の下から |
|---|---|
| ![village](output/village.png) | ![below](output/below.png) |

ターンテーブル動画: [`output/turntable.mp4`](output/turntable.mp4)(GIF 版: `output/turntable.gif`)

## シーンの中身

- **浮島**:アイコスフィアの上半分を地面、下半分を垂れ下がる岩に変形。`mathutils.noise` で丘・池のくぼみ・小川の溝・岩肌の凹凸を作る
- **散布(ジオメトリノード)**:頂点グループ(trees / flowers / rocks)を密度にして、Poisson 分布で木 8 種・岩・花・草を配置。家・道・池・畑・コートの周りは自動でよける
- **村**:ハーフティンバーの家 6 軒 + 納屋(窓が光る)、回る風車、井戸、石畳の広場、道、街灯(ポイントライト)
- **畑**:麦(点群にインスタンス)、柵、かかし
- **砂のバレーコート**:Wireframe モディファイアのネット、ネットを越えて行き来するボール
- **水**:揺れる池(4D ノイズのアニメ)、小川、島のふちから落ちる滝(スクロールするテクスチャ)
- **空**:Sky Texture(多重散乱)、夕日の Sun、ボリュームの雲、Displace モディファイアの雲海、小さな浮島 4 つ、周回する光の結晶、羽ばたく鳥(シェイプキー)
- **仕上げ**:Cycles、被写界深度、コンポジター(ブルーム・彩度・レンズの色収差)

アニメーション(風車・ボール・鳥・結晶・水・カメラ)はすべて 120 フレームでループします。

## 実行方法

Blender 本体でも、`pip install bpy` した Python(3.13 + bpy 5.3 で確認)でも動きます。

```bash
blender -b -P floating_village.py -- --all
```

```bash
python floating_village.py --quick --stills
```

| オプション | 内容 |
|---|---|
| `--stills` | 3 カメラ(hero / village / below)の静止画 |
| `--anim` | ターンテーブル連番 → ffmpeg で mp4 / gif |
| `--export` | `output/floating_village.glb`(雲・雲海は除外) |
| `--blend` | `output/floating_village.blend` |
| `--all` | 上の 4 つすべて |
| `--quick` | 低解像度・低サンプルの確認用 |
| `--samples N` / `--frames N` / `--out DIR` | サンプル数 / フレーム数 / 出力先 |

CPU 4 コアで、`--quick --stills` は約 1 分、`--all --samples 96` は 1 時間ほどかかります。

## ブラウザで見る(three.js)

`viewer/index.html` は書き出した GLB を three.js で表示します(ドラッグで回転、夕方 ⇄ 夜の切り替え)。

```bash
python3 -m http.server -d blender 8000
```

ブラウザで `http://localhost:8000/viewer/` を開きます。`?src=別のファイル.glb` で他の GLB も開けます。
