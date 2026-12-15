-- ランキング: 1 人 1 行(その人のベストだけ残す)
CREATE TABLE IF NOT EXISTS players (
  pid TEXT PRIMARY KEY,          -- 端末ごとのランダムな id(localStorage)
  name TEXT NOT NULL,
  score INTEGER NOT NULL,
  level INTEGER NOT NULL,
  combo INTEGER NOT NULL,
  served INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,   -- ベストを出した時刻(ms)
  last_post INTEGER NOT NULL     -- 連投よけ
);
CREATE INDEX IF NOT EXISTS players_score ON players (score DESC, updated_at ASC);
