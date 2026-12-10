# photolog-push（通知サーバー）

フォトログの通知を送る Cloudflare Worker。2種類:

- **声かけ**: 9〜21時の各 30 分、その時間にまだ撮っていなければ「14時台のカットがまだです」
- **今日のログ**: 毎日決めた時刻に「今日のログができました」

写真は受け取らない。D1 に持つのはプッシュの宛先・通知の設定・タイムゾーン・最後に撮った時刻だけ。暗号化（RFC 8291）と VAPID（RFC 8292）は WebCrypto で自前実装（`src/webpush.ts`、RFC のテストベクタで検証済み）。

## 公開手順（初回だけ）

```bash
cd photolog-web/push-worker
npm install
npx wrangler login                         # Cloudflare アカウント(無料プランで可)
npx wrangler d1 create photolog-push       # 出てきた database_id を wrangler.toml に貼る
npx wrangler d1 execute photolog-push --remote --file=schema.sql
npm run keys                               # VAPID の鍵ペアを作る
#   VAPID_PUBLIC_KEY を wrangler.toml の [vars] に貼る
npx wrangler secret put VAPID_PRIVATE_KEY  # 秘密鍵を貼る(リポジトリには入れない)
npm run deploy                             # https://photolog-push.<あなた>.workers.dev
```

次に GitHub のリポジトリ設定 → Secrets and variables → Actions → **Variables** に登録して、Pages を作り直す:

- `PHOTOLOG_PUSH_API` = Worker の URL（例 `https://photolog-push.xxx.workers.dev`）
- `PHOTOLOG_VAPID_PUBLIC_KEY` = 上の公開鍵

`wrangler.toml` の `ALLOWED_ORIGINS` に、アプリを公開しているオリジン（例 `https://mtht90.github.io`）が入っていること。

## API

| | 本文 | |
|---|---|---|
| `POST /subscribe` | `{ subscription, tz, time: 'HH:MM', daily: bool, hourly: bool, from?: 0-23, to?: 0-23 }` | 登録・設定変更。両方 false なら削除 |
| `POST /shot` | `{ endpoint }` | 撮った（その時間の声かけを止める） |
| `POST /unsubscribe` | `{ endpoint }` | |
| `POST /test` | `{ endpoint, kind?: 'daily' \| 'hourly' }` | すぐ1通（1分に1回まで） |
| `GET /health` | | |
| cron 毎分 | | ログ: `next_at` を過ぎたら送って翌日へ（6時間以上遅れた分は送らない）。声かけ: `hourly_at` を過ぎたら、その時間に撮っていなければ送って次の時間へ（20分以上遅れた分は送らない）。404/410 の宛先は削除 |

宛先はブラウザのプッシュサービス（FCM / Apple / Mozilla / Windows）のみ受け付ける。

`schema.sql` は声かけの追加で列が変わった。以前のスキーマで D1 を作っていたら `DROP TABLE subs;` してから流し直す（購読はアプリを開くと1日1回登録し直される）。

## 開発

```bash
npm test          # 暗号化(RFC 8291 テストベクタ・http_ece での復号)、VAPID、時刻計算(夏時間・30分ずれのTZ含む)、
                  # 声かけ/ログの送る・送らない(偽の D1 で /subscribe → /shot → cron)
npm run typecheck
npm run dev       # ローカル(.dev.vars に VAPID_PRIVATE_KEY=...、D1 は --local)
```
