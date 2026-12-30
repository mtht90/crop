# 自動演奏ピアノ

MIDI や楽譜のファイルを渡すと、3D のグランドピアノの鍵盤がひとりでに沈んで演奏する(Vite + TypeScript + three.js)。
音符は絹のリボンになって上から落ちてきて、鍵盤に触れているあいだ、その鍵盤が沈む。

- 読めるファイル: MIDI(`.mid` `.midi` `.kar` `.rmi`)、MusicXML(`.musicxml` `.xml` `.mxl`)。ファイルはブラウザの中だけで読み、どこにも送らない
- MusicXML は、くり返し・1番2番かっこ・D.C. / D.S.・タイ・装飾音・強弱・ペダル・フェルマータも反映する
- 打楽器のパートは弾かない。88 鍵に収まらない音はオクターブずらす
- 1音ずつ打ち込まれただけのファイルや楽譜は、ピアニストの実演から学習した弾き方(テンポのゆれ・強弱・和音のずらし・音のつなぎ・ペダル)で弾く。「表情」で深さを変えられる。人が弾いた記録(強さや間がすでに入っているファイル)はそのまま弾く
- サンプル曲のうち「ピアニストの実演」は、コンクールでの演奏の記録をそのまま鳴らしている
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
| `src/music/` | ファイルを読んで音の一覧にする。`style.ts` が弾き方をつける(学習結果は `style.bin`) |
| `src/audio.ts` | 録音したピアノの音(30音 × 6段の強さ)を、離鍵・ペダルの音、弦の共鳴、ホールの響きと合わせて鳴らす |
| `src/player.ts` | 曲の位置を音の時計に合わせて進める |
| `src/scene/` | ピアノ(`piano.glb`)・ホール・リボン・カメラ・レンズのぼけ。曲の位置だけから画面が決まる |
| `tools/` | 音・ピアノの形・弾き方の学習結果・実演の曲を作り直すための Python |

## 作り直し方(`tools/`)

アプリを動かすだけなら不要。元の素材は大きいので、このリポジトリには入れていない。引数は各ファイルの先頭に書いてある。

| 作るもの | 手順 |
| --- | --- |
| 音(`public/piano/`, `src/samples.json`) | `make_samples.py`(響きは `hall.py` で計算) |
| ピアノの形(`src/scene/piano.glb`, `piano.json`, `public/model/`) | Blender の Python(`bpy`)で `build_piano.py` → `bake_piano.py`。できた `raw.glb` を `npx gltf-transform` の `weld` → `prune --keep-attributes true --keep-leaves true` → `meshopt --level medium --quantize-normal 14` で小さくする |
| 弾き方(`src/music/style.bin`) | `perf_data.py` → `perf_train.py` → `perf_export.py`。`perf_features.py` と `src/music/style.ts` の計算は同じでなければならない(テストで確かめている) |
| 実演の曲(`src/songs/`) | `make_performances.py` |

## 素材

**実演の記録と学習データが非商用ライセンスのため、このアプリは商用には使えない。** 商用にする場合は、MAESTRO の曲と `style.bin` を外す必要がある。

| 使いどころ | 素材 | ライセンス |
| --- | --- | --- |
| ピアノの音 | [Salamander Grand Piano V3](https://archive.org/details/SalamanderGrandPianoV3)(Alexander Holm)を編集 | CC BY 3.0 |
| 実演の曲 | [MAESTRO v3](https://magenta.tensorflow.org/datasets/maestro)(Google Magenta / International Piano-e-Competition)から切り出し | CC BY-NC-SA 4.0 |
| 弾き方の学習 | [ASAP](https://github.com/CPJKU/asap-dataset) / (n)ASAP | CC BY-NC-SA 4.0 |
| 楽譜の曲 | [Mutopia Project](https://www.mutopiaproject.org/) | パブリックドメイン |
| ホールの写真・木目 | [Poly Haven](https://polyhaven.com/) | CC0 |

ピアノの形は自作で、「AUTOMATA」は架空の名前。
