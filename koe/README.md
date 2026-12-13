# こえのからくり

人の頭の中のしくみ(骨・歯・舌・のど・声帯)を 3D で見ながら、声が出るしくみを試せるブラウザアプリ(Vite + TypeScript + three.js)。
最終的には、喉と口の形から声を計算して、歌ったりしゃべったりする「人体構造から作る歌声合成」を目指す。

## いまできること

- 頭と首の骨・歯・軟骨・舌・咽頭・鼻・声帯・筋肉・靭帯を、グループごとに表示/非表示・濃さを変えて見る
- 真ん中(または好きな位置)で切って、口の中・鼻の奥・のどの断面を見る
- 部位をなぞる(スマホはタップ)と、日本語名と英語名が出る
- あごの開き・舌の位置・唇のすぼめをスライダーで動かす
- あいうえおのボタンで、口の形が変わり、声帯が閉じて震え、声が出る
- 「うたう」で、かえるのうた(ドイツ民謡)のはじめを母音で歌う

いまの声は試作で、決まった共鳴(フォルマント)のフィルターで作っている。
次の段階で、モデルの舌やあごの位置から声道(のどから唇までの管)の形を計算し、その形から声を作る方式に差しかえる。

## 動かし方

```sh
npm install
npm run dev     # 開発サーバー
npm run build   # dist/ に出力
```

## 素材

| 使いどころ | 素材 | ライセンス |
| --- | --- | --- |
| 頭部の 3D モデル(public/models/head.glb) | Z-Anatomy(もとは BodyParts3D) | CC BY-SA 4.0(BodyParts3D は CC BY-SA 2.1 JP) |
| 声帯 | このアプリの中で作った簡単な形 | このリポジトリ |
| Draco デコーダー(public/draco) | three.js 同梱 | Apache-2.0 |

モデルは継承ライセンス(CC BY-SA)なので、`head.glb` を作り変えて配るときも同じライセンスにする。
アプリ画面の「クレジット」にも表記している。

### head.glb の作り直し方

1. Blender 4.2 を用意する
2. [Z-Anatomy/Models-of-human-anatomy](https://github.com/Z-Anatomy/Models-of-human-anatomy) の `Z-Anatomy.zip` を展開して `Startup.blend` を取り出す
3. 次を実行する

```sh
blender -b Z-Anatomy/Startup.blend --python scripts/export_head.py -- public/models/head.glb
```

首から上(高さ 1.43m より上)の部位のうち、骨・歯・軟骨・声道(舌・咽頭・軟口蓋など)・声に関わる筋肉・喉頭の靭帯を選び、
重い部位は 4000 面ほどに減らして、Draco 圧縮した GLB に書き出す。ノード名は `グループ|英語名` の形。
