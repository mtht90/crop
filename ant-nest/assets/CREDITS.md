# 素材について

ゲームの絵はすべて外部の素材です(プログラムで描いているのは、巣穴を暗くする色・夜の暗さ・土くずの点だけ)。
どれも商用利用できます。CC-BY / OGA-BY のものは、下の表示が必要です。

| 場所 | 素材 | 作者 | ライセンス |
|---|---|---|---|
| `assets/pixel/tiles.png`・`bg.png` | [Pixel Platformer](https://kenney.nl/assets/pixel-platformer)(地面・草・木・キノコ・空) | Kenney | CC0 1.0 |
| `assets/pixel/food.png` | [Pixel Platformer Food Expansion](https://kenney.nl/assets/pixel-platformer-food-expansion)(餌・貯蔵の粒・幼虫) | Kenney | CC0 1.0 |
| `assets/pixel/farm.png` | [Pixel Platformer Farm Expansion](https://kenney.nl/assets/pixel-platformer-farm-expansion)(アリ塚・草花・作物) | Kenney | CC0 1.0 |
| `assets/pixel/creatures.png` | [Tiny Creatures](https://opengameart.org/content/tiny-creatures)(獲物・甲虫・ハチなど) | Clint Bellanger | CC0 1.0 |
| `assets/pixel/worm.png` | [Small Monsters Animation](https://opengameart.org/content/small-monsters-animation) のミミズ | hansolo | [CC-BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| `assets/ants/*.png` | [Ant art](https://opengameart.org/content/ant-art)(10色。1枚に歩くこま4つを切り出したもの) | Dan Norder | [OGA-BY 3.0](https://static.opengameart.org/OGA-BY-3.0.txt) |

## 手を加えたところ

- `assets/ants/`:Dan Norder の1枚絵から、色ごとに横向きのこま4つ(55×42)を切り出して並べた。
  黒・灰色のアリは、ゲームの中で茶色の絵を暗く/灰色にして作っている(`js/pixel.js` の `SKINS`)。
- `assets/pixel/creatures.png`:Tiny Creatures の `Tilemap/tilemap_packed.png` をそのまま使用。
