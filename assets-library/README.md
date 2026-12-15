# 素材ライブラリ(assets-library)

ゲーム・アプリに使える **無料(＋低価格)の素材** を集めて、ブラウザでプレビューできるようにしたものです。

## 開き方

```bash
cd assets-library
python3 -m http.server 8000
```

ブラウザで http://localhost:8000 を開きます(`index.html` をダブルクリックで開くと読み込めません)。

## 中身

| 種類 | リポジトリに収録 | プレビュー可能な一覧 |
|---|---|---|
| PBR テクスチャ | ambientCG 182 セット(1K、カラー/ノーマル/ラフネス/メタル/AO/高さ/不透明度/発光) | ambientCG 全件 + Poly Haven 876 件(1K〜4K を直接読み込み) |
| HDRI・空 | — | Poly Haven 約 1000 件(直接読み込み)+ ambientCG 440 件 |
| 3D モデル | Khronos glTF サンプル 25 個 + OpenGameArt のキット(Kenney 等)約 450 個 | Poly Haven 約 520 個(直接読み込み)、Khronos 全件、Quaternius 84 パック(リンク) |
| 2D・スプライト | OpenGameArt の人気パック(タイルセット・キャラ・UI・エフェクト…) | OpenGameArt 人気 288 件 |
| 効果音・BGM | OpenGameArt の人気パック | OpenGameArt 人気 288 件 |
| アイコン | 28 セット・約 10.6 万個(Game Icons, Material Symbols, Lucide, Tabler, Phosphor, Twemoji, Noto Emoji, Fluent Emoji, OpenMoji, Pixelarticons…) | — |
| フォント | 63 書体(日本語 25: Noto Sans JP, M PLUS Rounded, DotGothic16, Zen Maru Gothic, Yusei Magic…/ 英字: Press Start 2P, VT323, Orbitron, Cinzel…) | — |
| カラーパレット | Lospec 人気 400 種(.hex / .gpl / .png で書き出し可) | — |
| 入手先リンク集 | — | 無料・低価格の配布サイト 120(日本の素材サイト、セール・バンドル情報含む) |

### 対応形式

- **テクスチャ**: PNG / JPG / WebP / AVIF / GIF / BMP / SVG / TGA / DDS / KTX / KTX2(Basis) / PVR / TIFF / EXR / HDR
  - マップ: Color(Albedo/BaseColor/Diffuse)・Normal(OpenGL/DirectX 切替)・Roughness・Metalness・AO・Height・Opacity・Emission・ARM/ORM パック
  - 自分の画像をドロップすると、ファイル名(`_Color` `_diff` `_nor_gl` `_Rough` `_arm` …)から自動で振り分けて球・立方体・床などに貼って確認できます
  - タイル数・高さ・ノーマル強さの調整、3x3 並べてのつなぎ目チェック、HDRI 照明
- **3D**: glTF / GLB / VRM / FBX / OBJ(+MTL) / STL / PLY / DAE / 3DS / 3MF / VOX / USDZ(Draco・Meshopt・KTX2 圧縮も可、アニメーション再生)
- **2D**: スプライトシートのコマ送り再生、ピクセル等倍ズーム、背景切替
- **音**: その場で再生

## フォルダ構成

```
assets-library/
  index.html, style.css, js/      … プレビュー画面
  catalog/*.json                  … 一覧データ(tools/build_catalog.py が生成)
  local/
    textures/ambientcg/<ID>/      … PBR マップ一式 + thumb.jpg
    models/khronos/<名前>/         … .glb + metadata.json(ライセンス)
    oga/<2d|3d|sfx|music|texture>/<パック>/  … 展開済みファイル + LICENSE.txt
    icons/<prefix>.json           … Iconify 形式(全アイコンの SVG 本体入り)
    fonts/<id>/                   … font.css + WOFF2 + LICENSE
  vendor/three/                   … three.js (MIT)
  tools/                          … 取得・更新スクリプト
  CREDITS.md                      … 収録素材の作者・ライセンス一覧
```

## ライセンスの注意

- **CC0**(ambientCG / Poly Haven / Kenney / Quaternius など): クレジット不要、商用・改変自由
- **CC-BY / OGA-BY**(game-icons.net、Twemoji、Font Awesome、多くの OpenGameArt 素材): 作者名とライセンスの表記が必要 → `CREDITS.md` をコピペで使えます
- **CC-BY-SA**(OpenMoji、一部 OpenGameArt): 表記＋改変した素材は同じライセンスで公開
- **OFL / MIT / Apache / ISC**(フォント・アイコン): ゲームへの同梱 OK
- OpenGameArt の各パックには `LICENSE.txt`(作者・ライセンス・配布元)を入れてあります。GPL のみの素材は収録していません。
- 入手先リンク集のサイトは規約が変わることがあるので、使う前に必ず確認してください。

## 更新・追加の取得

```bash
cd assets-library
python3 tools/fetch_indexes.py            # 配布元の一覧を取り直す(tools/.cache/)
python3 tools/build_catalog.py            # catalog/*.json と CREDITS.md を作り直す
```

- 高解像度テクスチャ: `echo Bricks090 > ids.txt && RES=4K tools/fetch_ambientcg.sh ids.txt /tmp/dl local/textures/ambientcg`
- OpenGameArt を増やす: `tools/oga_list.sh 5 > tools/.cache/oga_list.txt && python3 tools/oga_meta.py tools/.cache/oga_list.txt tools/.cache/oga_meta.json && python3 tools/oga_fetch.py tools/.cache/oga_meta.json local/oga`(容量の上限は oga_fetch.py の `BUDGET`)
- フォントを増やす: `tools/fonts.txt` に Fontsource の ID を足して `tools/fetch_fonts.sh local/fonts /tmp/fonts < tools/fonts.txt`
- 3D サムネイル: `node tools/make_thumbs.js`(Playwright が必要、http.server を 8765 番で起動しておく)
