# 素材について

| 場所 | 素材 | 作者 | ライセンス |
|---|---|---|---|
| `assets/textures/` | Ground048(soil.jpg)を 512px に縮小。土の質感に重ねて使う | [ambientCG](https://ambientcg.com) | CC0 1.0(商用利用可・表記不要) |
| `assets/ants/`(リポジトリには入れない) | [Ants sprite sheet](https://mpandiarajan.itch.io/ants) | M.pandiarajan | 配布ページにライセンスの記載なし。ビルド時に配布元から取得する |

`assets/ants/` は `node scripts/fetch-ants.mjs` で取得します。無い場合は、アリをプログラムで描いた形で表示します。

そのほかの絵(空・草・植物・食べ物・獲物・巣穴・幼虫など)はすべてプログラムで描いています(`js/paint.js` / `js/surface.js` / `js/terrain.js`)。
