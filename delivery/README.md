# 爆走デリバリー娘(素材)

高速・高難易度の横スクロール障害物回避ゲーム用の素材。

## 素材の作り方
- `public/assets/` の SVG は、すべて `tools/make-assets.mjs` がコードで描いたオリジナル素材(外部素材・生成画像は不使用)。
- 線の太さ(`O`)や配色(`C`)はスクリプト冒頭の定数で一括変更できる。変えたら `node tools/make-assets.mjs` で作り直す。
- 文字は M PLUS Rounded 1c ExtraBold(SIL OFL)を使い、CSS の `-webkit-text-stroke` と `paint-order: stroke fill` で太い黒フチにする(`preview.html` の `.pop`)。
- `preview.html` をブラウザで開くと、全素材とモックアップ画面を確認できる。

## 一覧
| フォルダ | 中身 |
|---|---|
| chara | girl_run1 / girl_run2(走り2コマ), girl_jump, girl_slide, girl_crash |
| obstacle | dog, bike_man, sign(吊り看板), beam + beam_shadow(落下鉄骨), wire(切れた電線), manhole + water_spout |
| fx | smoke / smoke_small(渦巻き煙), lightning / spark(紫の稲妻), starburst / star, confetti / confetti_0〜5, bubble_burst(ギザギザ吹き出し), bubble_warn(予告の「！」), speedlines(集中線) |
| bg | street(商店街、横につなげて流せる 1280x480), ground(歩道 1280x160) |
