-- Site-wide counters. 'views' counts visits: one per browser session, no IPs or tokens kept.
CREATE TABLE IF NOT EXISTS counters (
  name TEXT PRIMARY KEY,
  n INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO counters (name, n) VALUES ('views', 0);
