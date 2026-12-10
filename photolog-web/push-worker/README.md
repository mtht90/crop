# photolog-push（毎日の通知サーバー）

フォトログの「毎日決まった時刻に通知」を送る Cloudflare Worker。写真は受け取らず、プッシュの宛先・時刻・タイムゾーンだけを D1 に持つ。暗号化（RFC 8291）と VAPID（RFC 8292）は WebCrypto で自前実装（`src/webpush.ts`、RFC のテストベクタで検証済み）。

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
| `POST /subscribe` | `{ subscription, time: 'HH:MM', tz }` | 登録・時刻変更 |
| `POST /unsubscribe` | `{ endpoint }` | |
| `POST /test` | `{ endpoint }` | すぐ1通（1分に1回まで） |
| `GET /health` | | |
| cron 毎分 | | `next_at` を過ぎた購読者に送り、翌日へ進める。6時間以上遅れた分は送らない。404/410 の宛先は削除 |

宛先はブラウザのプッシュサービス（FCM / Apple / Mozilla / Windows）のみ受け付ける。

## 開発

```bash
npm test          # 暗号化(RFC 8291 テストベクタ・http_ece での復号)、VAPID、時刻計算(夏時間含む)
npm run typecheck
npm run dev       # ローカル(.dev.vars に VAPID_PRIVATE_KEY=...、D1 は --local)
```
