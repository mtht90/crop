# クレジット

## Battle for Wesnoth

`public/assets/` 以下のユニット画像(`units/`)、肖像画(`portraits/`)、効果音(`sfx/`)、音楽(`music/`)、宝箱などの小物(`items/`)、時間帯の絵(`ext/w/misc/time-schedules/`)と、`src/cards.json` のユニット名・説明文(Wesnoth の日本語翻訳)は
[Battle for Wesnoth](https://www.wesnoth.org/) プロジェクトの素材を加工したものです。

- 著作権: Battle for Wesnoth の開発者・アーティスト・作曲者の皆さん(各作者は Wesnoth のリポジトリ内 `data/core/about.cfg` を参照)
- ライセンス: GNU General Public License v2 以降
- 入手元: https://github.com/wesnoth/wesnoth
- 加工内容: 焼き込みの影の除去、横並びシートへの結合、肖像画の WebP 化、音声の MP3 化(`scripts/build_cards.py`)。チーム色への置き換え・3 倍拡大・白い縁取りは実行時に行う(`src/pieces.ts`)

`public/assets/ext/w/`(地形・風景・アイテム・アイコン・光輪・投射物・印)、`public/assets/ext/art/`(物語の絵・大陸の地図)、
`public/assets/ext/sfx/` のうち `chest_open`・`holy_big`・`missile`・`windup`・`bell`・`gamestart`・`expand`・`select_unit`・`w_button`・`timer` も
同じく Battle for Wesnoth の素材です(加工: 余白の切り落とし、縮小、MP3 化。`scripts/fetch_external.py`)。
カードの絵の背景 `ext/cardbg/`(物語の絵を正方形に切り出し)と、カードの金の二重線 `ext/nine/`(ダイアログ枠の角・辺の部品を 1 枚にまとめたもの)、攻撃の絵 `ext/w/attacks/`(各カードの攻撃の行に、その兵の Wesnoth の攻撃の絵を出す)と、属性の印 `ext/w/profiles/`(Wesnoth の icons/profiles)も Wesnoth の素材です。`scripts/card_icons.py` で集めます。

## Poly Haven

`public/assets/world/` の 3D モデル(宝箱・燭台・百科事典・羅針盤・杯・凧形の盾・石の砦・低木・虫眼鏡・短剣・ランタン・小さな木・岩・苔むした岩・切り株・樽・シダ・枯れ木・草・たき火・崖の岩・岩・石・タンポポ)、
PBR テクスチャ(dark_wood・brown_leather・fabric_leather_02・leafy_grass・cobblestone_floor_01)、
地形の地面(rocky_terrain_02・dry_ground_rocks・brown_mud_leaves_01・aerial_grass_rock・aerial_rocks_02・river_small_rocks・grassy_cobblestone、水面のさざ波に coast_sand_01 の凹凸)、
カードの地のダマスク織(`ext/mat/floral_jacquard`)、HDRI(reading_room)は [Poly Haven](https://polyhaven.com/) の素材です。

- ライセンス: CC0(パブリックドメイン)
- 加工内容: テクスチャの縮小と JPEG 化、面数の削減と meshopt 圧縮の GLB 化(`scripts/fetch_external.py`。森に並べる木は同じ小さな木をさらに軽くしたもの)。宝箱は読み込み時に描いて UI の絵にする(`src/chestart.ts`)。地形の地面は 7 枚の地面の絵をマップの形に合わせて混ぜて塗る(`src/terrainview.ts`)

## Kenney

`public/assets/ext/` の `fx/`(パーティクル)、`ui/`(ボタン・板・ゲージ・バッジ)、`frame/`(飾り枠)、`icon/`(アイコン)と、
効果音 `ui_*`・`place`・`coins*`・`card_*`・`book_open`・`latch`・`creak`・`thud`・`chop` は [Kenney](https://kenney.nl/) の素材(OpenGameArt 経由)です。

- パック: Particle Pack、UI Pack: RPG Expansion、Fantasy UI Borders、Game Icons、Interface Sounds、RPG Audio
- ライセンス: CC0(パブリックドメイン)
- 加工内容: 粒子の明るさを不透明度に変換、飾り枠・バッジの色付け、MP3 化(`scripts/fetch_external.py`)

## フォント

Google Fonts の Kaisei Decol と Zen Maru Gothic(SIL Open Font License 1.1)を読み込んでいます。

## そのほか

画面に出る絵・形・音はすべて上記の外部素材から作っています(コードで描いた絵や合成音は使っていません)。
素材の取得と加工は `scripts/fetch_external.py` で再現できます。
