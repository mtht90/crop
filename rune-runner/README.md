# Rune Runner

スマホ縦画面向けの 3D アクションシューター(Vite + three.js)。
夕暮れの遺跡を走り続け、正面から来る魔物を魔法銃で撃つ。約75秒ごとにボス「オーク将軍ゴルドラ」。

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # dist/ に出力
```

## 操作
- 左右にドラッグで移動(PC は ← → / A D)。射撃は自動で、一番近い敵を先読みして狙う
- クリスタルを拾うとレベルアップ。3枚のカードから強化を1つ選ぶ

## 素材の作り方(`public/assets/` は作成済み。作り直すときだけ)
1. 配布元から素材をダウンロード(CREDITS.md)
2. Blender 4.5 で GLB に変換(`scripts/blender_convert.py`)。テクスチャは 1024px の WebP、法線・発光マップは残す
   - `char` キャラ(ポリゴン削減) / `merge` キャラ+衣装 / `anim` アニメだけ / `prop` 背景
3. `scripts/textures.mjs` で地面・空・色違い・エフェクトのアトラスを作る
4. `scripts/squeeze.mjs` で GLB を meshopt 圧縮する

`public/assets/props/` に Ruins の `arch / column / wall_over / wall_broken / statue` を置くと、
自動でそちらの遺跡の並びに切り替わる(無いときは Medieval Village の壁で代用)。
