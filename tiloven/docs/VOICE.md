# 声(engine/voice.js)

録音も外部の部品も使わず、計算だけで声を作る Klatt 型のフォルマント合成。

## 使い方
```js
import { synth, synthDetailed, speak, stopSpeaking, toWav, VOICES } from './engine/voice.js';
synth('Legidu ri nar chinuvi.', { voice: 'low', rate: 1, pitch: 1, sampleRate: 24000 }); // Float32Array
synthDetailed(text, opts);  // { samples, sampleRate, duration, words:[{index,text,start,end,t0,t1}], segments:[{p,long,t0,t1}] }
const h = speak(text, { voice: 'high', onWord: w => {/* w.index, w.start, w.end で光らせる */}, onEnd: ({ stopped }) => {} });
h.stop(); await h.done;     // speak を続けて呼ぶと前の声は止まる
```
- `voice`: `low` / `high` / `child`(または `VOICES` と同じ形のオブジェクト)。`rate` 0.4〜2.5、`pitch` 0.5〜2。
- 渡すのは**ローマ字のつづり**(`compose().text`)。日本語や記号は読み飛ばす。
- `speak` は必ずクリックなどの操作の中で呼ぶ(ブラウザの決まり)。
- `start` / `end` は渡した文字列での位置、`t0` / `t1` は秒。
- `speak` は一句ずつ合成し、6秒先までしか作らない。Worker は使わない。

## しくみ
声門の波と息の雑音 →(鼻音の極と零)→ 縦続の F1〜F5。摩擦と破裂は並列の帯域雑音。有声の閉鎖には低い響きを足す。

## この言語の読み方の決まり
- 強勢は第一音節: 長く、強く、高い。標・代名詞・前置詞・つなぎは弱く短く、次の語に寄りかかる。
- 文の先頭の強い語(ふつうは動詞)がいちばん高く、そこから潮が引くように下がる。
- 「.」深く沈んで終わる。「,」浅く上がり、まだ続くことを示す。
- 問いは**頭が高い**(vo や疑問詞)。文末は上げず、浅く着地する。「!」は強勢の山が大きい。
- 長い句(8語を過ぎたあたり)では、前置詞やつなぎの前で短く息をつぐ。
- つまる音は閉じを2倍に、その前の母音は少し短く。母音で始まる強い語は、前の母音とのあいだを軽く区切る。

## 確かめ方
```bash
node --test test/voice.test.mjs
```
```bash
node tools/voice-render.mjs /tmp/out "Legidu ri nar chinuvi." low 1
```
後者は WAV とスペクトログラムの PNG を書き出す(赤線=音の境目、青線=1kHz ごと)。

自動検査が見るのは物理的な量(フォルマント、帯域、長さ、高さ、直流、クリップ)だけ。**聞いて自然か、語が聞き分けられるかは、人の耳での確認がまだ要る。**
