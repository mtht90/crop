# 素材について

ゲームの絵はすべて外部の素材です(プログラムで描いているのは、巣穴を暗くする色・夜の暗さ・土くずの点だけ)。
どれも CC0(商用利用可・表示も不要)ですが、感謝をこめて作者を載せています。

| 場所 | 素材 | 作者 | ライセンス |
|---|---|---|---|
| `assets/pixel/tiles.png`・`bg.png` | [Pixel Platformer](https://kenney.nl/assets/pixel-platformer)(地面・草・木・キノコ・空) | Kenney | CC0 1.0 |
| `assets/pixel/food.png` | [Pixel Platformer Food Expansion](https://kenney.nl/assets/pixel-platformer-food-expansion)(餌・貯蔵の粒・幼虫) | Kenney | CC0 1.0 |
| `assets/pixel/farm.png` | [Pixel Platformer Farm Expansion](https://kenney.nl/assets/pixel-platformer-farm-expansion)(アリ塚・草花・作物) | Kenney | CC0 1.0 |
| `assets/pixel/creatures.png` | [Tiny Creatures](https://opengameart.org/content/tiny-creatures)(獲物・甲虫・ハチなど) | Clint Bellanger | CC0 1.0 |
| `assets/ants/red.png`・`grey.png` | [16x16 Ant Enemies](https://opengameart.org/content/16x16-ant-enemies)(16×16、歩くこま2つ) | ARoac | CC0 1.0 |

## 手を加えたところ

- アリの色(10種)は、赤と灰色の絵の色をゲームの中で変えて作っている(`js/pixel.js` の `SKINS`)。
- 小さな粒・卵などは、Kenney の食べ物タイルを 2×2 ドットずつまとめた半分の大きさの版をゲームの中で作って使う。
- ドットの大きさをそろえるため、絵は 1 倍か整数倍でだけ描く。
- `assets/pixel/creatures.png`:Tiny Creatures の `Tilemap/tilemap_packed.png` をそのまま使用。
