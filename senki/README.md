# 盤上戦記

将棋をベースにした、机の上のジオラマで戦うファンタジー戦術ボードゲーム(ブラウザ用)。

- 5×6 の盤、1 手で「移動・攻撃・出陣」のどれか 1 つ
- 駒は攻撃力と体力を持ち、攻撃されると反撃する
- 倒した敵は自分の**持ち駒**になり、自陣 3 段に出陣できる
- 敵陣の奥 2 段で**昇格(成り)**し、上位兵種になって体力が全回復する
- 敵の将(副官/リッチ)を倒せば勝ち
- 陣営は「王国軍」と「不死軍団」。CPU は 3 段階(やさしい/ふつう/つよい)

## 動かし方

```bash
npm install
npm run dev
```

| コマンド | 内容 |
| --- | --- |
| `npm run dev` | 開発サーバー |
| `npm run build` | 型チェックと本番ビルド(`dist/`) |
| `npm test` | CPU 同士の自己対戦でルールの整合性を確認 |
| `npm run import-assets` | Wesnoth の素材から `public/assets` と `src/assets.json` を作り直す |

`import-assets` には Battle for Wesnoth のソース一式が必要です(`python3 scripts/import_wesnoth.py /path/to/wesnoth` のようにパスを渡せます)。ffmpeg と Pillow を使います。

## 構成

- `src/rules.ts` — ルール(純粋関数)。兵種・能力・初期配置もここ
- `src/ai.ts`, `src/ai.worker.ts` — αβ探索の CPU(Web Worker で実行)
- `src/scene.ts` — Three.js の机・盤・城・小物・演出
- `src/pieces.ts` — 立ち絵の駒(ビルボード、影、バッジ、アニメーション)
- `src/ui.ts`, `src/style.css` — HUD、情報パネル、持ち駒など
- `src/main.ts` — 進行と入力
- `scripts/import_wesnoth.py` — 素材の切り出し・チーム色・縁取り・音声変換

## 素材とライセンス

ユニット画像・肖像画・効果音・音楽は [Battle for Wesnoth](https://www.wesnoth.org/) のもので、GPL v2 以降です。詳しくは [CREDITS.md](CREDITS.md)。
これらを含めて配布する場合は、ゲーム全体を GPL 互換の条件で公開する必要があります。
