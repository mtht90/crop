# Nova Rogu(survivors/)の決まりごと

- 企画と実装計画は `PLAN.md`。迷ったらここに合わせる。
- **外部素材は、使う前に必ずユーザーの確認を取る。** 了承済みは次のものだけ:
  LAYERLAB 2D Minimal Characters(プレイヤー8体)/ LAYERLAB Free 2D Casual Monsters(敵)/ LAYERLAB 2D Characters - Cute Adventurers(敵)/ Ravenmore Fantasy Weapon & Armor Icons(無料版)/ MarcixLab Sci-Fi Card Frame Kit 無料サンプル(カード枠)/ PocoGamesCo Kawaii GUI Pack 無料版(UI)/ Brackeys VFX Bundle(攻撃エフェクト。白い粒子 particles/alpha だけ、CC0)/ 源泉丸ゴシック(日本語・OFL。H と B の2太さ)/ Lilita One(英語・OFL)。他のフォントは使わない。
  それ以外(Kenney などの CC0 素材、フォント、効果音、BGM を含む)は、用途・配布元 URL・ライセンスを示して OK をもらってから取り込む。候補と了承の状態は `CREDITS.md` で管理する。
- 素材は**無料のものだけ**。**AI 生成・AI 使用の表記がある素材は使わない**(例外:カード枠だけは、ポップ宇宙に合えば AI 生成も候補にしてよい)。画風は、ポップ宇宙のほか、キャラと同じかわいいカートゥーン調も可。
- 確認を取るときは**必ずプレビュー画像を添える**。質が低いもの・ポップ宇宙の世界観に合わないものは、無料や CC0 でも候補に出さない
- **絵・音・文字は基本すべて外部素材を使う。自作の SVG やコードで描いた絵は使わない**(質が足りないため)。コードで作るのは動きと演出だけ。
- 素材の PNG などはリポジトリに入れない(公開リポジトリのため)。ビルド時に取得する。
- カード(TCG 風)と演出(不時着・救難ビーコン到着など)は手を抜かない。`PLAN.md` の 3.7・3.8 を参照。
- 素材の取得は `npm run fetch-assets`(配布元から assets-src/ へ)→ `npm run setup-assets`(使うものだけ public/assets/ へ)。新しい素材は `scripts/fetch-assets.mjs` の SOURCES に足す。
- カードの文字の位置は、枠画像(512×717)の実測 px を `calc(px / 512 * 100%)` の形で書く。目分量の % にしない。
- 文字は `setup-assets` がソース中の文字だけに絞った woff2 にする。文字を足したら `npm run setup-assets` をやり直す。
