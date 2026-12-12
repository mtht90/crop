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
- 段階が上がるほど壁が速くなり、難しいパターンが混ざります。LEVEL 2 以上では、後半に多角形の辺の数（5〜7）が変わります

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
- 壁の間隔は、前の行のどの空きレーンにいても次の空きレーンへ間に合うように、自機の回転速度から自動で計算しています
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
