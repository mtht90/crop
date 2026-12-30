# 自動演奏ピアノ

MIDI や楽譜のファイルを渡すと、3D のグランドピアノの鍵盤がひとりでに沈んで演奏する(Vite + TypeScript + three.js)。
音符は絹のリボンになって上から落ちてきて、鍵盤に触れているあいだ、その鍵盤が沈む。

- 読めるファイル: MIDI(`.mid` `.midi` `.kar` `.rmi`)、MusicXML(`.musicxml` `.xml` `.mxl`)。ファイルはブラウザの中だけで読み、どこにも送らない
- MusicXML は、くり返し・1番2番かっこ・D.C. / D.S.・タイ・装飾音・強弱・ペダル・フェルマータも反映する
- 打楽器のパートは弾かない。88 鍵に収まらない音はオクターブずらす
- 強さが全部同じファイルには、メロディが浮き立つ強弱を自動でつける(「強弱をつける」で切れる)
- カメラは曲に合わせて動く。ドラッグすると手動になり、「カメラ自動」で戻る
- スペースで再生・停止、← → で 5 秒移動

## 動かし方

```sh
npm install
npm run dev     # 開発サーバー
npm test        # ファイルの読み込みのテスト
npm run build   # dist/ に出力
```

## 中身

| 場所 | 役割 |
| --- | --- |
| `src/music/` | ファイルを読んで音の一覧にする。強弱とペダルの補正 |
| `src/audio.ts` | 録音したピアノの音を鳴らす |
| `src/player.ts` | 曲の位置を音の時計に合わせて進める |
| `src/scene/` | ピアノ・リボン・カメラ。曲の位置だけから画面が決まる |

## 素材

| 使いどころ | 素材 | ライセンス |
| --- | --- | --- |
| ピアノの音(`public/piano/`) | Salamander Grand Piano V3(Alexander Holm)を短く切ったもの。`scripts/make-samples.sh` で作り直せる | CC BY 3.0 |
| サンプル曲(`src/songs/`) | [Mutopia Project](https://www.mutopiaproject.org/) | パブリックドメイン |
