-- npx wrangler d1 execute photolog-push --remote --file=schema.sql
-- 2種類の通知: 毎日のログ(daily)と、1時間ごとの声かけ(hourly)。どちらかがオンの購読だけを持つ。
CREATE TABLE IF NOT EXISTS subs (
  endpoint   TEXT PRIMARY KEY,
  p256dh     TEXT NOT NULL,
  auth       TEXT NOT NULL,
  tz         TEXT NOT NULL,     -- IANA 例 'Asia/Tokyo'
  time       TEXT NOT NULL,     -- 毎日のログの時刻 'HH:MM'
  next_at    INTEGER,           -- 次に毎日のログを送る時刻(UTC epoch ms)。オフなら NULL
  h_from     INTEGER NOT NULL DEFAULT 9,   -- 声かけをする時間帯(購読者の時計で h_from時台〜h_to時台)
  h_to       INTEGER NOT NULL DEFAULT 21,
  hourly_at  INTEGER,           -- 次に声かけを送る時刻。オフなら NULL
  last_shot  INTEGER NOT NULL DEFAULT 0,   -- 最後に撮った時刻(アプリが知らせる。写真そのものは来ない)
  last_test  INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS subs_next ON subs(next_at);
CREATE INDEX IF NOT EXISTS subs_hourly ON subs(hourly_at);
