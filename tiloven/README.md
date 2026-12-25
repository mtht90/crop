# ティロヴェン

存在しない自然言語「ティロヴェン(潮のことば)」と、それを読んで、引いて、組み立てて、習うためのサイト。
言語の決まりは `docs/SPEC.md`。語のかたちは手で書かず、すべて `engine/` が古い形から導く。

## 動かし方

```sh
node tools/check.mjs     # データの検査
node tools/build.mjs     # 検査して site/data/ にまとめる(--force でエラーのある記録だけ外す)
python3 -m http.server   # http://localhost:8000/ (file:// では動かない)
```

ビルド道具も依存パッケージもない。置くだけで動く(パスはすべて相対)。**`data/`、`fonts/`、`engine/voice.js`、`site/views/` にファイルを足したら build し直す**(`site/data/manifest.json` に有無が入る)。

## ファイル

| 場所 | 中身 |
|---|---|
| `engine/` | 音の変化、活用、文の組み立てと読み取り、声 |
| `data/lexicon/*.jsonl` | 辞書の原本 |
| `data/texts/*.json` | 読み物 |
| `data/grammar.json` | 文法書 |
| `data/lessons/*.json` | 入門 |
| `site/data/` | build が作る。手で直さない |
| `site/main.js` | 起動、`#名前` の切り替え、`ctx` |
| `site/ui.js` | 一文の表示、吹き出し、語えらびなど共通の部品 |
| `site/views/*.js` | 画面ごとに1つ。`export default { id, title, render(root, ctx, param), update?(param) }`。render が関数を返すと、離れるときに呼ばれる |

アドレス: `#dictionary` などの画面名のほか、`#w-語のid`、`#r-読み物のid`、`#l-レッスンのid`(id の `_` は `-` にする)。

`ctx`: `lex` `parser` `words` `texts` `lessons` `grammar` / `line(記法, 訳, {size:'big', gloss, note, speak})` → 要素 / `openWord(id)` / `speak(text, opts)` / `canSpeak` / `hush()` / `go('画面名')` / `search(語)`

## 説明文の書き方(文法書とレッスン共通)

`p`、`list`、表のます目、`q`、`why` では `**強め**` と `[[組み立て記法]]` が使える。`[[tide:s]]` は「lo ven」と表示される。ローマ字は手で書かない。

かたまり(blocks)は次のどれか: `{"p":"文"}` `{"h":"見出し"}` `{"t":"記法","ja":"訳","note":"任意","gloss":true}` `{"list":["…"]}` `{"table":{"head":["…"],"rows":[["…"]]}}`

## レッスンの形

`data/lessons/01_xxx.json`。1ファイルに1課(または課の配列)。ファイル名の順に並ぶ。ほかの課があれば `"sample": true` の課は build が外す。

```json
{
  "id": "l01", "title": "短い題", "goal": "この課でできるようになること(一文)",
  "words": ["rise", "tide"],
  "blocks": [ {"p": "説明"}, {"t": "rise tide:s .", "ja": "潮が満ちる。"} ],
  "practice": [
    {"type": "order",  "t": "see.EBB child:s boat:o .", "ja": "子どもが舟を見た。", "extra": ["tide:s"], "why": "任意"},
    {"type": "choice", "q": "問い", "t": "見せる文(任意)", "options": [{"t": "記法"}, {"text": "日本語"}], "answer": 0, "why": "任意"},
    {"type": "listen", "t": "正解の文", "others": ["まぎらわしい文", "もう一つ"], "why": "任意"},
    {"type": "class",  "word": "child", "cas": "s", "shift": "dry(任意)", "q": "任意", "why": "任意"},
    {"type": "tide",   "t": "return.EBB.HEAR boat:s .", "ja": "舟は帰ったそうだ。", "why": "任意"}
  ]
}
```

- `words`: この課で覚える語の id。課の練習を終えると復習に入る。
- `order`: 並べかえ。`extra` はまぎれこませる語(記法)。
- `choice`: `answer` は 0 から数えた番号。**選択肢は書いた順に出る**ので、正解の位置を散らす。
- `listen`: 音を聞いて選ぶ(声がないときは、かなを読んで選ぶ)。並びは自動で混ざる。
- `class`: 前に立つ標を選ぶ。`cas` は s / o / g。`shift` は類を移した場合の正解。
- `tide`: 文の最初の動詞か形容詞の、潮と確かさを合わせる。`t` には正解を書く。

復習は6つの箱で、覚えていれば 1、3、7、16、35 日と間があき、忘れると初めに戻る。記録はその端末の localStorage(`tiloven.srs`)だけに残る。
