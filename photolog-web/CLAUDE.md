# フォトログ（Web / PWA 版）

写真専用ライフログ。1日を「カット」の連なりとして撮り、夜に短いログとして見る(ショートvlogアプリの考え方を、写真だけ・自分だけ用に置き換えたもの)。
起動 → 即カメラ → ボタン1つで **無音** 撮影 → 端末内に日付ごとに保存 → 1時間ごとの声かけ通知と、毎日決まった時刻の「今日のログ」通知 → タップでその日のログ(1.5秒ずつ流れる再生)→ これまでのログを月ごとに見返す。

ホーム画面に追加して使う PWA。Vite + TypeScript、フレームワークなし（`volley/` と同じ構成）。通知だけ小さなサーバー `push-worker/`（Cloudflare Worker + D1）を使う。
`../photolog/` は先に作った Expo 版（iPhone への配布の手間から Web 版に切り替えた。参照用に残している）。

UI は Design キャンバス「フォトログ UIドラフト」の v2(黒+白+黄緑 #d4ff3a、時刻は等幅数字)に合わせてある。アイコンは Lucide(ISC)を `index.html` 先頭の `<symbol>` に置いて `<use href="#i-…">` で使う。ロジック（`camera` `db` `backup` `zip` `push`）と見た目（`index.html` / `style.css`）を混ぜない。

## なぜ Web か

- **iPhone でも完全に無音**: OS のシャッター処理を使わず、カメラ映像の1コマを canvas に描いて JPEG にするだけ。日本の iPhone の強制シャッター音の対象外。
- URL を開いて「ホーム画面に追加」で入る。ストア・開発者登録が要らない。
- 弱点と対策: ①写真がブラウザ内保存で消えうる → `persist()` + ZIP バックアップ/復元 ②時刻指定のローカル通知が Web に無い → Web Push + Worker。

## 画面とルート（`location.hash`、`src/main.ts` の `route()`）

| hash | 画面 | ファイル |
|---|---|---|
| なし | カメラ（起動直後）: REC の時計・今日 N カット・6〜24時のタイムライン・「14時台はまだ」のひと言 | `camera.ts` + `main.ts` |
| `#day-YYYY-MM-DD` / `#today` | その日のログ（再生。削除もここ） | `show.ts` |
| `#calendar` / `#calendar-YYYY-MM` | これまでのログ（月の日数ぶんのマス + 撮った日のカード） | `calendar.ts` |
| `#settings` | 通知・バックアップ・保存状況 | `settingsView.ts` |

- カメラ以外を表示中・アプリが裏に回ったら `camera.stop()`（iOS の緑ランプ/電池対策）。
- ログを閉じると来た画面（これまでのログ）へ、直接来たらカメラへ戻る。
- アプリ内リマインダー: 通知時刻を過ぎ、今日の写真があり、今日まだ再生していなければカメラ上に「今日のログを再生」（通知サーバーが無くても効く）。
- ログ再生（`show.ts`）: 1カット `CUT_MS` = 1.5 秒、写真がゆっくり寄る（カットごとに向きを変える）。左1/3タップ=前、右2/3=次、長押し=一時停止、下のフィルムで好きなカットへ。最後はループせず THE END カード（もう一度 / 閉じる）。進み具合は requestAnimationFrame で数える（一時停止中は止まる）。

## 撮影（`src/camera.ts`）

- `getUserMedia({ video: { facingMode: 'environment', width/height: ideal 3840x2160 }, audio: false })`。
- `capture()`: `video` の今のコマを同じ解像度の canvas に描く → 同じ canvas からサムネイル（長辺256px）→ 本体 JPEG(0.9)。canvas は幅0にしてメモリを返す（iOS 対策）。
- プレビューは `object-fit: contain`（写る範囲 = 保存される範囲）。無音なので白フラッシュ + バイブで知らせる。
- `https` か `localhost` でないとカメラは使えない。

## 保存（`src/db.ts`）

IndexedDB `photolog`（v2）:

```ts
photos: { id /* 自動 */, dateKey: 'YYYY-MM-DD', takenAt: number, blob: Blob /* JPEG */, width, height }
        index byDate: [dateKey, takenAt]
thumbs: { id /* = photos.id */, blob }   // v2 で追加。v1 の写真はカレンダー表示時に作って補完する
```

- 日付キーは必ず `toDateKey()`（端末ローカル時刻）。`toISOString()` は UTC なので使わない。
- スキーマ変更は `DB_VERSION` を上げ、`onupgradeneeded` に `if (e.oldVersion < N)` を足す（既存手順は書き換えない）。
- `sw.js` も `photolog` DB を読む（通知の枚数表示）。DB が無いときに空で作らないよう `onupgradeneeded` で abort している。ストア名・インデックス名を変えたら `sw.js` も直す。
- カレンダーの集計は `openKeyCursor`（Blob を読まない）。書き出しは id を集めてから1枚ずつ読む（全件をメモリに載せない）。
- 小さな設定（通知時刻・オン/オフ・最後に見た日）は `localStorage`（`src/settings.ts`）。

## バックアップ（`src/backup.ts`, `src/zip.ts`）

- 無圧縮 ZIP を自前で作る（JPEG は圧縮しても縮まない。Blob を参照したまま並べるのでコピーしない）。ZIP64 非対応なので 4GB を超えたら月ごとに書き出してもらう。
- 中身: `photolog.json`（日付・撮影時刻・サイズの一覧）+ `photos/YYYY-MM-DD/HHMMSS-<takenAt>.jpg`。json が無くてもファイル名から復元できる。
- 渡し方: 共有シートが使えればそれ（iPhone は「ファイルに保存」）、無理ならダウンロード。
- 復元: 同じ `[dateKey, takenAt]` があれば飛ばす（何度復元しても重複しない）。サムネイルは復元時に作る。

## 通知（`src/push.ts`, `public/sw.js`, `push-worker/`）

2種類。設定画面のスイッチでそれぞれオン/オフ（どちらかがオンなら購読、両方オフなら購読をやめる）。

| 種類 | いつ | 本文 | タップ |
|---|---|---|---|
| 声かけ `hourly` | 9〜21時の各 **30 分**（`HOURLY_FROM/TO`）。その時間にもう撮っていれば送らない | 「14時台のカットがまだです。いまの景色を1枚。」 | カメラ |
| 今日のログ `daily` | 毎日決めた時刻 | 「今日のログができました。3カット・08:12–18:05」（0枚なら「まだ1カットもありません」） | その日のログ |

- オン → 通知許可 → `pushManager.subscribe`（VAPID）→ Worker に `{subscription, tz, time, daily, hourly, from, to}` を登録。設定変更で再登録、起動時に1日1回再登録（購読の入れ替わり対策）。
- 撮ったら `reportShot()` が Worker の `/shot` に「撮った」とだけ送る（1時間に1回、写真は送らない、失敗しても無視）。Worker はその時間の声かけを飛ばす。オフラインで撮った時間は声かけが届くことがある。
- Worker が毎分 cron で、時刻が来た購読者に送る。中身は `{ type, dateKey, hour? }`（購読者のタイムゾーンでの日付・時）。声かけは TTL 20 分・20 分以上遅れたら送らない、ログは TTL 6 時間。
- `sw.js` の `push`: ログはその日の撮影時刻を IndexedDB から読んで本文を決める（Blob は読まない）。`notificationclick`: 開いているウィンドウをその URL へ、無ければ開く。
- iPhone はホーム画面に追加したアプリだけ通知を受けられる（iOS 16.4+）。設定画面に状態を表示。
- ビルド時に `VITE_PUSH_API` と `VITE_VAPID_PUBLIC_KEY` が無いと「通知サーバー未設定」と表示してスイッチを無効にし、他は普通に動く。公開手順は `push-worker/README.md`。

## ロードマップ

1. ✅ カメラ・無音撮影・日付ごとの保存・今日の枚数・スライドショー・PWA
2. ✅ カレンダー + サムネイル、写真の削除、ZIP バックアップ/復元、保存状況
3. ✅ 通知（クライアント + Worker 実装・テスト済み）→ **Cloudflare に公開して Variables を登録すれば有効**
4. ✅ UI v2（ショートvlog風: タイムライン・1.5秒のログ再生・ログ一覧）と、1時間ごとの声かけ通知
5. 実機確認: iPhone(ホーム画面)/Android Chrome でカメラ解像度・向き・通知・共有シート

## コマンド

```bash
npm install
npm run dev        # http://localhost:5173（Service Worker と通知は本番ビルドのみ）
npm run build      # tsc --noEmit && vite build → dist/
npm run preview    # ビルドを http://localhost:4173 で
npm run icons      # public/icons/ を再生成（Pillow）
cd push-worker && npm test   # 通知サーバーのテスト
```

公開: `main` に入ると `.github/workflows/pages.yml` が GitHub Pages の `/photolog/` に出す（通知の設定はリポジトリ Variables `PHOTOLOG_PUSH_API` / `PHOTOLOG_VAPID_PUBLIC_KEY`）。`public/_headers` は Cloudflare Pages / Netlify 用。

## テスト

Playwright の Chromium に `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream` を付けると擬似カメラで動かせる。これまで通しで確認した内容:
v1 DB からの移行 → 撮影 → カレンダー（サムネイル補完）→ スライドショー・削除 → 閉じてカレンダーへ → ZIP 書き出し（Python `zipfile.testzip` で CRC 検証）→ DB 全消去 → 復元 → 再復元で重複しない → CDP `ServiceWorker.deliverPushMessage` で push を届けて通知の本文・タップ先。
ヘッドレスでは SW の通知許可が denied になるため、通知の表示は `showNotification` を差し替えて中身を確認している。
v2 で追加: 撮影 → タイムライン・ひと言 → ログ再生（長押しで止まる・離してもカットが進まない・THE END）→ これまでのログのカード → 削除シート → 声かけ/ログ通知の本文（`type: 'hourly' | 'daily'`）。
