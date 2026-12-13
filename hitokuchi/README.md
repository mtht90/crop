# ひとくち(iPhone ウィジェット)

ためになる豆知識を、1時間ごと(または1日ごと)にホーム画面のウィジェットに出す。
App Store にアプリを出さず、無料アプリ **Scriptable** の上で動かす。

- `src/*.jsonl` … ネタの原本(20ジャンル・約1万件)。増やし方・作り方は `HOWTO.md`。
- `items.json` … `tools/build.py` が原本から作る、ウィジェット用のまとめ。GitHub Pages(`https://mtht90.github.io/crop/hitokuchi/items.json`)に置かれ、ウィジェットが読みに行く。
  **原本に足して build し、main に入れれば、iPhone 側は何もしなくても増える。**
  形: `{ "genre", "title", "reading"?, "body", "example"?, "color"?, "date"? }`。`body` は60字くらいまでが中サイズに収まる。
  - `genre` は20種類。色は系統ごと(`hitokuchi.js` の `GROUPS`):
    朱=ことわざ・漢字・語源・英語・和製英語 / 松葉=ライフハック・食べ物・体・お金・法律 /
    藍=今日は何の日・歴史・世界・生き物・科学 / 紫=心理・名言・仕事 / 茶=名前・色
  - `color`(`#rrggbb`)… 「色」のネタ。差し色の線の代わりに色見本を出す。
  - `date`(`MM-DD`)… 「今日は何の日」。ふだんの順番には入らず、その日だけ出る(1時間ごとなら8時台、1日ごとならその日ずっと)。
  - 並び順がそのまま表示順。ジャンルが続かないように混ぜて並べてある。
- `hitokuchi.js` … Scriptable に貼るスクリプト。ネタが読めないときは前回の分(端末に保存)を使う。
- `index.html` … 入れ方の説明と「スクリプトをコピー」ボタン(`https://mtht90.github.io/crop/hitokuchi/`)。

対応サイズ: ホーム画面の小・中・大、ロック画面の丸(1:1)・横長(1:2)・時計の上の1行。ロック画面は iOS が白黒で描くので、色の代わりに文字の太さで区別する。

切り替え: ウィジェットの Parameter が空なら1時間ごと、`day` なら1日ごと。同じネタは一巡するまで出ない(1時間ごとで約8日、1日ごとで約半年で一巡)。
iOS がウィジェットを書き換える時刻は iOS 任せなので、毎時ちょうどではなく数分〜十数分ずれることがある。

## 書体

見出しは「さつき源代明朝」(おたもん作、SIL Open Font License 1.1、配布元 https://okoneya.jp/font/)。
iPhone に入れて使う(手順は index.html)。入っていなければ iOS がほかの書体で代わりに表示する。
書体は `hitokuchi.js` 先頭の `TITLE_FONT` / `BODY_FONT` で切り替える(PostScript 名で書く)。
