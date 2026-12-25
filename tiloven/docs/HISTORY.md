# 音の歴史(姉妹語と時代)

- `engine/dialects.js` … 姉妹語2つ。`traceIsle(proto)` / `traceRiver(proto)` は `phon.js` の `trace` と同じ `[{step, form}]`。`isle(p)` `river(p)` `cognates(p)` でつづり。`mergers(lex, 'river')` は同じ音になった語、`falseFriends(lex, 'isle'|'river')` は本土の別の語に聞こえる語。
- `engine/history.js` … `eraForm(proto, era)` と `composeEra(lex, 記法, era)`。era は proto / old / mid / now。
- 文書・時代の説明・対応表の語は `data/history.json`。

## 三つのちがいを一言で

語の終わりの p t k が、**本土では沈み、島では残り、川上では高い声(á)になった**。*yak「水」→ ya / yak / yá。

| 祖語 | 島 | 本土 | 川上 |
|---|---|---|---|
| 語末 p t k | そのまま | 消える(語尾がつくと出る) | 高い声 |
| 母音間 p t k | p t k | v d g | v r なし |
| 語頭 s(a e o u の前) | h | s | s |
| t(i の前) | s | t | ch |
| 語頭 w | w | v | g |
| 語頭 k(a o u の前)・p | k p | k p | h f |
| 音節末 l | l | l | u になって前の母音ととける |
| 語末 n m | n | n | ng |

段の順序は意味を持つ。島では「h が消える → s が h になる → ti が si になる」の順なので、新しい h と新しい s が残る。

## 時代(本土)

- 約1300年前まで: 子音の出会い、i の前ぶれ、母音間のにごり
- 約600年前まで: w > v、h の弱り、ch と sh の誕生
- 約300年前から: まん中の母音の脱落、語末の子音が沈む

機能語は `OLD_FUNC` に古い形がある。`*` は規則どおりなら今の形にならないもの(毎日使うのですり減った、前の語にくっついて言われた)。機能語を足したらここにも足す(テストが見ている)。標(na, lo, te)は昔から同じ。

検査: `node --test test/history.test.mjs`
