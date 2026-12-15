# Hayate

声や文字で「やってほしいこと」を伝えると、AI(Claude)が **Windows の画面を見て、マウスとキーボードでその場で作業する** アプリです。
OpenAI の ChatGPT「Skydive」(Mac 向け)と同じような使い方を、Windows でできるようにしたものです。

- 画面の右下に小さなパネルが出る。指示を書いて Enter(🎤 で声でも入力できる)
- AI は画面を撮って見ながら、クリック・入力・キー操作・スクロールをする。まとめて何手か進めてから、画面で結果を確かめる
- 作業中も指示を足せる(パネルに書いて「追加」)
- **メッセージの送信・ファイルの削除・購入・フォームの送信・設定の変更・ソフトのインストール** などの前には、必ず「実行してよいですか?」と確認する
- いつでも **Ctrl+Alt+X** で止められる
- パネルはスクリーンショットに写らない(AI がパネルを押してしまわないように)

## 使い方

1. [Anthropic Console](https://console.anthropic.com/) で API キーを作る(料金はそのアカウントにかかります)
2. `Hayate-0.1.0-portable.exe` を起動 → ⚙(設定)に API キーを入れて保存
3. **Ctrl+Alt+Space** でパネルを出し、やってほしいことを入力して Enter

| ショートカット | 動作 |
|---|---|
| Ctrl+Alt+Space | パネルを出す / 隠す |
| Ctrl+Alt+X | 作業を止める |
| Esc(入力欄で) | 作業を止める |
| 🎤 ボタン | Windows の音声入力(Win+H)を開く。話すと入力欄に文字が入る |

### 設定

| 項目 | 中身 |
|---|---|
| モデル | Claude Opus 5.5(かしこい・既定)/ Claude Sonnet 5.5(速い・安い) |
| 考える深さ | 浅い / ふつう / 深い。浅いほど速い |
| 高速モード | Opus 5.5 を最大 2.5 倍の速さで動かす(料金は 2 倍)。上限に当たると自動でふつうの速さに戻る |

API キーは Windows の仕組み(DPAPI)で暗号化して `%APPDATA%\Hayate\settings.json` に保存します。環境変数 `ANTHROPIC_API_KEY` があればそれも使えます。

## 注意

- AI はあなたの PC を実際に操作します。最初は大事なファイルや、ログインしたままの大事なサービスがない状態で試してください
- 画面に出ている文章(Web ページやメール)の中の「指示」には従わないように AI に伝えていますが、完全ではありません。知らないサイトを開かせるときは特に注意してください
- 安全のため、AI がパスワードを入力するのは、あなたがこの会話で渡したときだけです
- 操作するのは **メインのモニター** だけです
- 管理者として動いているウィンドウ(一部の設定画面など)は、Hayate を管理者として起動しないと操作できません(Windows の仕様)
- 料金の目安: 画面1枚ごとにおよそ 1,000 トークン分の入力になります。長い作業ほどかかります

## しくみ

| ファイル | 中身 |
|---|---|
| `src/agent.ts` | Claude とのやり取り。computer use(`computer_toolset_20260801`)で画面を見せ、返ってきた操作を実行する。確認用の `confirm_action`・質問用の `ask_user` ツール |
| `src/wininput.ts` | マウス・キーボードの操作。PowerShell 上で C#(Win32 の `SendInput`)を動かす。ネイティブモジュール不要 |
| `src/screen.ts` | 画面の撮影(Electron の `desktopCapturer`)。1366x768 程度に縮めて送り、座標を元の大きさに戻す |
| `src/main.ts` | パネル・ショートカット・タスクトレイ・設定の保存 |
| `renderer/` | パネルの画面 |
| `test/input-test.cjs` | Windows でマウス・キーボード部品を試すテスト(GitHub Actions で実行) |

使っている Claude API の機能: computer use toolset、adaptive thinking(作業中のメモを `display: "updates"` で表示)、ストリーミング、プロンプトキャッシュ、古いスクリーンショットをサーバー側で消す context editing、安全上の理由で断られたときに別モデルで続ける server-side fallback。

## ビルド

```sh
cd hayate
npm install
npm start          # 開発用に起動(Windows で)
npm run dist:win   # release/ に exe を作る
```

GitHub Actions(`.github/workflows/hayate-win.yml`)が Windows でテストして exe を作ります。実行結果の「Artifacts」の **Hayate-windows** からダウンロードできます。
