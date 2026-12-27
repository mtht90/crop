# 世界観の見本

上半分に VRM のキャラと敵、下半分に盤。つないだ長さで技が変わる(3〜4 個=一太刀、5〜7 個=二連、8 個〜=四連+跳び斬り)。
世界は廃墟で、空気感が 3 つ(白・緑・夕)。色味・光・草・敵の色は `worlds.js` の一番下の設定だけで変わる、剣の動きは `char.js` の `S1`〜`S4`(手・足・刃の行き先をコマごとに書き、関節は IK で解く)。

キャラは `chars/kitsune.glb` と `chars/ki.glb` から読む(中身は VRM)。リポジトリでは重複させず `volley/public/vrm/` の同名 `.vrm` を使う:

```sh
mkdir -p chars && cp ../../volley/public/vrm/kitsune.vrm chars/kitsune.glb && cp ../../volley/public/vrm/ki.vrm chars/ki.glb
python3 -m http.server
```

利用条件(VRM 内の設定を確認): コン・キイとも、誰でも利用可・暴力表現可・改変可・再配布可・商用可・クレジット不要。

なぞりは止まらない。つないだ分は `main.js` の `queue` にたまり、キャラが順に繰り出す(たまるほど速い)。

玉は `gems/glass.webp`(320px 角の炎・水・雷・葉)。`gems/make/r.html` の `glass1` を撮ったもの。環境光は Poly Haven の CC0 `studio_small_09`。ほかの下書き 7 種も同じファイルに残してある(素材は 1k 版を `gems/make/a/` に置く)。

敵は `foelist.js` に 1 行ずつ。`foes/*.glb` は Blender で glTF に直し、gltf-transform で画像を 1024px の webp にしたもの。

| ファイル | 元 | 作者 | 権利 |
|---|---|---|---|
| drone | sketchfab.com/3d-models/mech-drone-8d06874aac5246c59edb4adbe3606e0e | Willy Decarpentrie | CC BY 4.0 |
| golem, lava | opengameart.org/content/fireicestone-golem | umask007(質感 yughues) | CC BY 3.0 |
| forest | opengameart.org/content/forest-monster | Alopex | CC0 |
| dragon | opengameart.org/content/cethiels-dragon-3d | Drummyfish(原案 Cethiel) | CC0 |
| bug | opengameart.org/content/alien-bug-animated | 配布ページ参照 | CC0 |

CC BY は表記が必要。画面の「素材」に出している。
