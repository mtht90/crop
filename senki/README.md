# 盤上戦記

将棋をベースにした、机の上のジオラマで戦うファンタジー戦術ボードゲーム(ブラウザ用)。
Battle for Wesnoth の 304 種のユニットをカードとして集め、部隊を組んで戦う。

## ルール

- 5×6 の盤、1 手で「移動・攻撃・出陣」のどれか 1 つ
- 駒は攻撃力と体力を持ち、攻撃されると届くなら反撃する
- 倒した敵は自分の**持ち駒**になり、自陣 3 段に出陣できる(捕らえた駒は Lv1 の姿に戻る)
- 敵陣の奥 2 段で**昇格(成り)**し、上位兵種になって体力が全回復する(分岐があれば選ぶ)
- 敵の将(冠の駒)を倒せば勝ち

## カードと戦い方

- 8 陣営・304 種(コモン/レア/エピック/レジェンド)。能力値・動き方・攻撃範囲は Wesnoth のデータから自動で決める
- 攻撃属性(斬・突・打・火・冷・秘)と耐性、射程や魔法の届くマス
- 特殊攻撃: 先制・突撃・吸収・毒・減速・背討ち・狂戦・疫病・狙撃・群れ・強打(押し出し)・薙ぎ払い・貫通・爆炎・炎の息
- 能力: 統率・身軽・飛行・不屈・守護・隠密・癒し・治療・再生・捕食・転移

## 集める・組む

- **遠征**: 8 章 24 面のキャンペーン。星 3 つの条件、初回クリア報酬のカードと宝箱
- **対戦**: 好きな陣営・強さの CPU と対戦
- **部隊編成**: 将 1 体 + 盤の 2 段 + 控え 2 枚。合計コストは指揮力(階級で増える)まで
- **図鑑**: 全カードの能力・動き方・系統樹・説明文。魂片でカードを作れる
- **宝箱**: 金貨で買う 4 種類と、4 時間ごとの無料の宝箱。余ったカードは魂片になる

記録はブラウザの localStorage に保存されます。

## 動かし方

```bash
npm install
npm run dev
```

| コマンド | 内容 |
| --- | --- |
| `npm run dev` | 開発サーバー |
| `npm run build` | 型チェックと本番ビルド(`dist/`) |
| `npm test` | CPU 同士の自己対戦でルールの整合性を確認(`npm test -- 12 easy random` で無作為の部隊) |
| `npm run import-assets` | Wesnoth のデータからカード(`src/cards.json`)と素材(`public/assets`)を作り直す |

`import-assets` には Battle for Wesnoth のソース一式が必要です(`python3 scripts/build_cards.py /path/to/wesnoth`)。ffmpeg と Pillow を使い、10 分ほどかかります。

## 構成

- `src/rules.ts` — ルール(純粋関数)。CPU 思考とも共用
- `src/cards.json` — 304 枚のカード(`scripts/build_cards.py` が生成)
- `src/decks.ts` — 初期部隊、自動編成、コスト
- `src/ai.ts`, `src/ai.worker.ts` — αβ探索の CPU(Web Worker で実行)
- `src/scene.ts` — Three.js の机・盤・城・小物・演出(Poly Haven のモデル・Wesnoth の地形と投射物・Kenney の粒子)
- `src/ext.ts`, `src/skin.ts`, `src/skin.css`, `src/chestart.ts` — 外部素材の読み込み、UI への当てはめ、宝箱の絵の生成
- `src/pieces.ts` — 立ち絵の駒。1 倍のシートを実行時にチーム色・3 倍拡大・縁取りして使う
- `src/card.ts`, `src/ui.ts` — カードの見た目、対局中の HUD と情報パネル
- `src/meta.ts`, `src/save.ts` — ホーム・遠征・対戦・編成・図鑑・宝箱と記録
- `src/main.ts` — 対局の進行と入力
- `scripts/wml_units.py` — Wesnoth の WML(ユニット定義・マクロ・翻訳)を読む
- `scripts/build_cards.py` — ユニットをカードの数値に変換し、画像・音を切り出す
- `scripts/fetch_external.py` — Poly Haven・Kenney・Wesnoth の盤・小物・UI・効果音の素材を取得して加工する(要 `@gltf-transform/cli`)

## 素材とライセンス

ユニット画像・肖像画・効果音・音楽・ユニットの説明文・地形や UI の一部は [Battle for Wesnoth](https://www.wesnoth.org/) のもので、GPL v2 以降です。
3D モデル・テクスチャ・HDRI は [Poly Haven](https://polyhaven.com/)、粒子・UI 部品・アイコン・効果音の一部は [Kenney](https://kenney.nl/) のもの(どちらも CC0)。詳しくは [CREDITS.md](CREDITS.md)。
これらを含めて配布する場合は、ゲーム全体を GPL 互換の条件で公開する必要があります。
