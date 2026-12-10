-- npx wrangler d1 execute photolog-push --remote --file=schema.sql
CREATE TABLE IF NOT EXISTS subs (
  endpoint   TEXT PRIMARY KEY,
  p256dh     TEXT NOT NULL,
  auth       TEXT NOT NULL,
  time       TEXT NOT NULL,     -- 'HH:MM'
  tz         TEXT NOT NULL,     -- IANA 例 'Asia/Tokyo'
  next_at    INTEGER NOT NULL,  -- 次に送る時刻(UTC epoch ms)
  last_test  INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS subs_next ON subs(next_at);
