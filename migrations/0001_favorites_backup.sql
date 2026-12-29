-- お気に入りのバックアップ。idは復元キーのSHA-256で、キー自体は保存しない
CREATE TABLE favorites_backup (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  version INTEGER NOT NULL,
  used_day TEXT NOT NULL -- 最後に使われた日（YYYY-MM-DD）
) WITHOUT ROWID;
CREATE INDEX favorites_backup_used_day ON favorites_backup (used_day);
