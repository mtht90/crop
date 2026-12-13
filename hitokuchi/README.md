# ひとくち(iPhone ウィジェット)

雑学・ことば・カタカナ語を、1時間ごと(または1日ごと)にホーム画面のウィジェットに出す。
App Store にアプリを出さず、無料アプリ **Scriptable** の上で動かす。

- `items.json` … ネタ。GitHub Pages(`https://mtht90.github.io/crop/hitokuchi/items.json`)に置かれ、ウィジェットが読みに行く。
  **ここに足して main に入れれば、iPhone 側は何もしなくても増える。**
  形: `{ "type": "雑学" | "ことば" | "カタカナ語", "title", "reading"?, "body", "example"? }`。`body` は70字くらいまでが中サイズに収まる。
- `hitokuchi.js` … Scriptable に貼るスクリプト。ネタが読めないときは前回の分(端末に保存)を使う。
- `index.html` … 入れ方の説明と「スクリプトをコピー」ボタン(`https://mtht90.github.io/crop/hitokuchi/`)。

切り替え: ウィジェットの Parameter が空なら1時間ごと、`day` なら1日ごと。同じネタは一巡するまで出ない。
iOS がウィジェットを書き換える時刻は iOS 任せなので、毎時ちょうどではなく数分〜十数分ずれることがある。
