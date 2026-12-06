-- Live fastfetch readouts from Jamie's computers, one row per machine. Each reporter posts the
-- lines it is willing to publish (it filters them on the machine itself); only the latest is kept.
CREATE TABLE IF NOT EXISTS machines (
  id TEXT PRIMARY KEY,
  lines_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
