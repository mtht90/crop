# 世界観の見本

上半分に VRM のキャラと敵、下半分に盤。つないだ長さで技が変わる(3〜4 個=一太刀、5〜7 個=二連、8 個〜=四連+跳び斬り)。
世界は廃墟で、空気感が 3 つ(白・緑・夕)。色味・光・草・敵の色は `worlds.js` の一番下の設定だけで変わる、剣の動きは `char.js` の `S1`〜`S4`(手・足・刃の行き先をコマごとに書き、関節は IK で解く)。

キャラは `chars/kitsune.glb` と `chars/ki.glb` から読む(中身は VRM)。リポジトリでは重複させず `volley/public/vrm/` の同名 `.vrm` を使う:

```sh
mkdir -p chars && cp ../../volley/public/vrm/kitsune.vrm chars/kitsune.glb && cp ../../volley/public/vrm/ki.vrm chars/ki.glb
python3 -m http.server
```

利用条件(VRM 内の設定を確認): コン・キイとも、誰でも利用可・暴力表現可・改変可・再配布可・商用可・クレジット不要。

玉は 8 種の下書き。`gems/<名前>.webp` は 320px 角の 4 色(炎・水・雷・葉)横並びで、`gems/make/r.html` の three.js の場面を撮ったもの。
外部素材はすべて Poly Haven(CC0、表記不要): 環境光 `studio_small_09` `brown_photostudio_02`、質感 `rusty_metal_02` `marble_01` `metal_plate`、岩 `rock_moss_set_02`。作り直すときは 1k 版を `gems/make/a/` に置く(読み先は `r.html` を見る)。
