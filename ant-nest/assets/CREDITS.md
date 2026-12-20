# 素材について

ゲームの絵はすべて外部の素材です(プログラムで描いているのは、巣穴を暗くする色・夜の暗さ・土くずの点だけ)。
どれも CC0(商用利用可・表示も不要)ですが、感謝をこめて作者を載せています。

| 場所 | 素材 | 作者 | ライセンス |
|---|---|---|---|
| `assets/pixel/tiles.png`・`bg.png` | [Pixel Platformer](https://kenney.nl/assets/pixel-platformer)(地面・草・木・キノコ・空) | Kenney | CC0 1.0 |
| `assets/pixel/food.png` | [Pixel Platformer Food Expansion](https://kenney.nl/assets/pixel-platformer-food-expansion)(餌・貯蔵の粒・幼虫) | Kenney | CC0 1.0 |
| `assets/pixel/farm.png` | [Pixel Platformer Farm Expansion](https://kenney.nl/assets/pixel-platformer-farm-expansion)(アリ塚・草花・作物) | Kenney | CC0 1.0 |
| `assets/pixel/creatures.png` | [Tiny Creatures](https://opengameart.org/content/tiny-creatures)(獲物・甲虫・ハチなど) | Clint Bellanger | CC0 1.0 |
| `assets/ants/ants.png` | [Ant 3D Model + Rigging + Animated (Low-poly-ish)](https://opengameart.org/content/ant-3d-model-rigging-animated-low-poly-ish)。歩きアニメ(10コマ)を Blender で真横から撮影し、10種の色で描いたもの(1コマ 88×48) | mujtaba-io | CC0 1.0 |

## 手を加えたところ

- アリの色(10種)は、赤と灰色の絵の色をゲームの中で変えて作っている(`js/pixel.js` の `SKINS`)。
- 小さな粒・卵などは、Kenney の食べ物タイルを 2×2 ドットずつまとめた半分の大きさの版をゲームの中で作って使う。
- ドットの大きさをそろえるため、絵は 1 倍か整数倍でだけ描く。
- `assets/pixel/creatures.png`:Tiny Creatures の `Tilemap/tilemap_packed.png` をそのまま使用。
