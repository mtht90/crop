# PULSE CORE（パルスコア）

中心に向かって迫ってくる多角形の壁を、自機を回してすり抜け続けるハイスコア（生存時間）ゲームです。ブラウザで動きます（PC・スマホ）。

## 遊び方

| 操作 | PC | スマホ |
|---|---|---|
| 回る | → で右回り、← で左回り（D / A も可） | 画面の右半分で右回り、左半分で左回り（指を滑らせて切り替えも可） |
| スタート / リトライ | Space / Enter | タップ |
| ポーズ | Esc / P | （画面を離れると自動でポーズ） |
| メニューへ | 結果画面で Esc、ポーズ中に Q | ポーズ画面の「メニューへ」 |

- スコアは**生き残った秒数**。レベルごとに自己ベストを端末に保存します
- 時間で段階が上がります：SPARK → FLARE(10秒) → NOVA(20秒) → PULSAR(30秒) → QUASAR(45秒) → SINGULARITY(60秒)
- 段階が上がるほど壁が速くなり、難しいパターンが混ざります。自機の回転も壁と同じ割合で速くなります
- 速さ以外の仕掛け（初めて出た時に画面上部で説明が出ます）

| 仕掛け | 内容 | LEVEL 1 | LEVEL 2 | LEVEL 3 |
|---|---|---|---|---|
| FORK（分かれ道） | 空きが2つ。奥の壁を見て、間に合う方を選ぶ | 30秒〜 | 10秒〜 | 最初から |
| SURGE（サージ） | 予告の0.8秒後に、壁が急に速く／遅くなる | なし | 20秒〜 | 10秒〜 |
| FLIP（フリップ） | 画面が一瞬で180度回る | なし | 45秒〜 | 20秒〜 |
| 辺の数の変化 | 多角形が5〜7角形に変わる | なし | 30秒〜 | 30秒〜 |
| WARP（ワープ） | 遠近が大きくつぶれて距離が読みにくくなる | なし | なし | 45秒〜 |

## レベル

| レベル | 名前 | 曲 |
|---|---|---|
| 1 | IGNITION（ふつう） | Raving Energy |
| 2 | OVERDRIVE（むずかしい） | Exit the Premises |
| 3 | MELTDOWN（ごくむず） | Cyborg Ninja |

## 開発

```bash
npm install
npm run dev      # 開発サーバー
npm run build    # dist/ に出力
```

- Vite + TypeScript + Canvas 2D（外部ライブラリなし）
- `src/game.ts` 壁の生成・当たり判定、`src/patterns.ts` 壁の並び、`src/levels.ts` 難易度の数値、`src/render.ts` 描画、`src/audio.ts` 音
- 壁の間隔は、前の行のどの空きレーンにいても次の空きレーンへ間に合うように、自機の回転速度と人の反応時間（0.2〜0.27秒）から自動で計算しています。サージがあるレベルでは最大の速さで計算します
- 確認用 URL パラメータ：`?god`（当たっても死なない）、`?t=45`（45秒目から始める）

## クレジット

- 音楽："Raving Energy", "Exit the Premises", "Cyborg Ninja" Kevin MacLeod (incompetech.com)
  Licensed under Creative Commons: By Attribution 4.0 License — http://creativecommons.org/licenses/by/4.0/
- ボイス：Announcer Voice Pack (General Phrases, Female) — Voice by Aimee Smith — CC BY 4.0
  https://opengameart.org/content/announcer-voice-pack-general-phrases-female
- 効果音：The Essential Retro Video Game Sound Effects Collection — Juhani Junkala — CC0
  https://opengameart.org/content/512-sound-effects-8-bit-style
- フォント：Orbitron（Matt McInerney）、M PLUS Rounded 1c（M+ Fonts Project） — SIL Open Font License

ゲーム内のタイトル画面「CREDITS」にも同じ表記があります。
