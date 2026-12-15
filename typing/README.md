# うちこみステージ

打つたびにキャラ(VRM)がいっしょにノってくれる、Windows 向けのタイピングゲーム(Vite + TypeScript + three.js + three-vrm を Electron でアプリにしたもの)。
舞台は窓のある小さな部屋。外の空・天気・時間がゆっくり移ろって、部屋の中もずっと小さく動いている。

## 遊び方

- **1 エンドレス**: 言葉が次々に流れてくる。Esc でおしまい
- **2 タイムアタック**: 60 秒でどこまでスコアを稼げるか
- **3 スプリント**: 20 問を何秒で打ちきれるか
- 半角英数(IME オフ)で打つ。`shi / si`、`chi / ti`、`っ` は子音の重ね打ち、`ん` は次が子音なら `n` 1 回、など、いろいろな打ち方が通る
- ミスなく打ち続けるとコンボが伸びて、スコアの倍率が上がる
- F11 で全画面
- タッチ端末(スマホ・タブレット)では、画面の下にローマ字用のキーボードが出る。次に押すキーが光る。本物のキーボードで打つと自動でしまう

### お題

- 手で選んだ言葉 1,135 語(食べもの・くらし・自然・学校・趣味・場所・ことわざ・短い文)を `src/words/*.ts` に入れてある
- そのほかに「だれが・どこで・なにをした」「ようす＋もの」を組み合わせた文が 4 万通り以上
- 一度出た言葉は覚えておいて(localStorage)、なるべく別の日にも続けて出ないようにしている

### キャラ

「キャラを選ぶ」から 3 とおりで選べる。選んだキャラは次に起動したときも出る。

- **同梱**: アプリに入っている 13 体(下のクレジット参照)。オフラインでも使える
- **オンライン**: CC0(自由に使える)アバター 1,274 体の一覧から選ぶ。初回だけダウンロードして、あとはアプリ内に保存
- **自分の VRM**: VRoid Studio などで書き出した `.vrm`(VRM 0.x / 1.0)を読み込む。ドラッグ＆ドロップでも OK

### 部屋と動き

- 窓の外: 実際の時刻に合わせて朝・昼・夕方・夜が移ろう(タイトルで固定もできる)。太陽・月・星・流れ星・雲・街の明かり
- 天気: 晴れ・くもり・雨・雪を 1 時間ごとにおまかせで切りかえ(冬は雪も)。雨の日は窓ガラスに水滴が流れる
- 部屋: 揺れるカーテン、またたくガーランドライト、差しこむ光の筋と舞うほこり、湯気の立つマグ、本物の時刻をさす壁時計、机の上で寝ている猫(しっぽが揺れる、ときどき起きる、なでるとゴロゴロ)
- キャラ: 打ったキーに合わせて左右の手がそのキーまで動く(指の担当つき)、キーが沈んで光る、モニターに打った言葉が出る
  - コンボ 10・25・50 ごとにガッツポーズ、言葉を打ちきると星が飛ぶ、ミスするとびくっとする
  - 手が空いているときは、のび・マグで一口・ほおづえ・鼻歌・手をふる・猫をなでる・考えこむ・(夜は)うとうと、などを気ままにする
  - 結果画面: 自己ベストならバンザイ、いい成績なら拍手、いまいちなら頭をかく

## 動かし方

```sh
npm install
python3 scripts/fetch_vrms.py   # 同梱キャラを public/vrm/ にそろえる(要 Pillow。リポジトリには入れていない)
npm run dev        # ブラウザで確認
npm start          # Electron の窓で確認
npm run dist:win   # release/ に Windows 用インストーラー(UchikomiStage-Setup-*.exe)と zip を作る
```

インストーラー(NSIS)は Windows か wine が要るので、ふだんは GitHub Actions(`.github/workflows/typing-exe.yml`、windows-latest)で作って Artifacts に置いている。
zip の方は Linux でも作れる(展開して `UchikomiStage.exe` を起動)。

### アーティファクト版

`npm run build:artifact` で `dist-artifact/` に、外部通信なし・同梱キャラ 8 体のブラウザ版を作る(オンライン一覧は出ない)。
アーティファクトには .vrm をページのファイルとして置けないので、VRM は .glb の asset として上げて、その場所を `.artifact.json`(git 管理外)に書いておくと `vrm/index.json` に入る。

### scripts

- `fetch_vrms.py`: 同梱キャラをダウンロードし、VRM 内のライセンス情報で再配布してよいものだけ残し、大きなテクスチャを縮めて、サムネイルと `public/vrm/index.json` を作る
- `compact_vrm.py`: VRM(GLB)のテクスチャを 1024px 以下にして作り直す
- `build_artifact.py`: アーティファクト版を作る
- `make_gallery.py`: [open-source-avatars](https://github.com/ToxSam/open-source-avatars) の一覧から CC0 のものだけを `src/gallery.json` にまとめる

## クレジット・ライセンス

同梱キャラ:

| キャラ | 作者・出典 | ライセンス |
| --- | --- | --- |
| 千駄ヶ谷 篠 / 千駄ヶ谷 渋 / 桜田 フミリヤ / ヴィータ / ヴィヴィ / ヴィクトリア・ルビン / ダークネス渋 / ヘアサンプル(女性・男性) | pixiv Inc. VRoid Studio サンプルモデル | CC0 |
| Seed-san | © VirtualCast, Inc.(VRM コンソーシアム サンプル) | [VRM Public License 1.0](https://vrm.dev/licenses/1.0/)(クレジット表記が必要) |
| VRM1 サンプル(VRM1_Constraint_Twist_Sample) | pixiv Inc.(VRM コンソーシアム サンプル) | [VRM Public License 1.0](https://vrm.dev/licenses/1.0/) |
| Orion | Polygonal Mind(100Avatars) | CC0 |
| クリプトボクセル | jin(VRoid Hub) | VRoid Hub 条件: 再配布・改変 可、クレジット不要 |

オンラインの一覧は [ToxSam/open-source-avatars](https://github.com/ToxSam/open-source-avatars) のうち CC0 のコレクション(100Avatars R1–R3、Xmas Chibis、Halloween、NeonGlitch86、ToxSam、Grifters Squaddies)。

## お題を変える

`src/words/` の各ファイルに「表示|よみ」の形で 1 行ずつ足す。よみはひらがな(カタカナ・ー・、・英数字も可)。
組み合わせ文の部品は `src/words.ts` の `WHO / WHERE / DID / ADJ / THING`。
