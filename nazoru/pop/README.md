# なぞってバトル POP 版

同じ色を 8 方向につないで離すと、キャラが斬る。つなぐほど強い(威力 n(n+1)/2。3〜4 個=一太刀、5〜7=二連、8〜=四連+跳び斬り)。みどりは回復。
なぞりは止まらず、つないだ分は `main.js` の `queue` にたまって順に出る。

- 敵はリアルタイム。攻撃ゲージが `cd` 秒でたまると殴ってくる。ボスは体力が半分を切ると 1.4 倍はやい
- 1 ステージ 3 戦(雑魚→雑魚→ボス)、HP は持ち越し
- 必殺技: 玉 45 個ぶんでたまる(得意な色は 2 倍)。コン=炎・大ダメージ 80、キイ=雷・45 ダメージ+敵を 6 秒とめる
- 世界(のはら・おかし・おばけ)は `worlds.js`、敵は `foelist.js` に 1 行ずつ

キャラは `chars/kitsune.glb` と `chars/ki.glb` から読む(中身は VRM)。重複させず `volley/public/vrm/` のものを使う:

```sh
mkdir -p chars && cp ../../volley/public/vrm/kitsune.vrm chars/kitsune.glb && cp ../../volley/public/vrm/ki.vrm chars/ki.glb
python3 -m http.server
```

利用条件(VRM 内の設定を確認): コン・キイとも、誰でも利用可・暴力表現可・改変可・再配布可・商用可・クレジット不要。

## 素材(すべて CC0)

- `foes/`: Quaternius「Textured Cute Monster Pack」 opengameart.org/content/textured-cute-monster-pack 。色を鮮やかにして `tools/monsters.py`(Blender)で glTF に
- `sets/`: Quaternius「Ultimate Nature Pack」「Ultimate Food Pack」 opengameart.org/content/low-poly-nature-pack-1 , low-poly-food-pack 。`tools/scenery.py` で世界ごとに 1 ファイルへ
- `gems/glass.webp`: `gems/make/r.html` で作成。映り込みは Poly Haven `studio_small_09`

廃墟版(サソリ・岩巨人・森の主など)はコミット d4e8408 の `nazoru/look/` にある。
