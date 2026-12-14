# うたごえ録音キット

自分の声で歌うAI(DiffSinger / RVC)を作るための、学習用の歌声を録るブラウザアプリ。
ビルドなしでそのまま GitHub Pages に置く(`https://mtht90.github.io/crop/utagoe/`)。マイクを使うので https で開く。

- `index.html` … アプリ本体。ホーム → 環境チェック → 音域 → 収録 → じゆう録音 → 書き出し。
- `manual.html` … 収録マニュアル(用意するもの・部屋・マイク・歌い方・トラブル対応)。印刷もできる。
- `js/corpus.js` … 課題フレーズ。歌詞はこのキット用のオリジナル100文+発声練習23+ロングトーン9。
  同じ歌詞を「ふつう/ゆっくり/高め/はやめ/音が跳ぶ」の5周で歌う(全615フレーズ、歌う部分だけで約72分)。
  1周目(約130フレーズ)で日本語の音素がほぼすべて出る。メロディはその人の音域に合わせてその場で作る(番号ごとに毎回同じ)。
- `js/kana.js` … ひらがな → 音素(DiffSinger の日本語でよく使う記号: `a i u e o N cl k ky g gy s sh z j t ch ts d n ny h hy f b by p py m my y r ry w`)。
- `js/analysis.js` … 音量・音割れ・雑音・YIN による音の高さ・部屋の響き(RT60 のおおよそ)。
- `js/audio.js` … マイク入力(AudioWorklet、ブラウザの音声加工はすべて切る)とガイド音。
- `js/store.js` … 録音はブラウザ内(IndexedDB)だけに保存。外には送らない。

## 書き出しの形

```
utagoe_YYYYMMDD_HHMMSS/
  wavs/<番号>.wav       モノラル16bit(ブラウザのサンプリング周波数のまま。たいてい48kHz)
  labels/<番号>.json    歌詞・音素・音符(高さ・おおよその時刻)・チェック結果
  transcriptions.csv    name,text,ph_seq,note_seq,note_dur,note_slur,ok
  free/                 じゆう録音(歌詞メモつき)
  info.json             音域・環境チェックの結果
```

音符の時刻は「お手本どおりに歌った」とした時刻を、歌い出しのずれぶんだけ動かしたもの。
学習前に音素アラインメントで `ph_dur` を作る(次の段階)。

## 確かめ方

ローカルで `python3 -m http.server` を立てて `http://localhost:8000/utagoe/` を開く(localhost なら http でもマイクが使える)。
