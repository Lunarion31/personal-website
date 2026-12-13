-- Admin console (worker/admin.mjs). Counts only: no IPs, tokens or anything tied to a visitor.
-- kind 'view' counts visits per day; 'theme' the themes picked in the palette; 'search' what people
-- typed in the palette before running a command (lowercased, letters, digits and spaces, 32 at most).
CREATE TABLE IF NOT EXISTS tallies (
  kind TEXT NOT NULL,
  value TEXT NOT NULL,
  day INTEGER NOT NULL,          -- days since 1970-01-01 (UTC)
  n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (kind, value, day)
);
CREATE INDEX IF NOT EXISTS tallies_day ON tallies(kind, day);
-- Site-wide controls set from the console: notice, theme, weather, guestbook_locked.
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
