-- Lyric timing from the Cider plugin: line and word timestamps only, never lyric text.
-- Keyed by artist and song name so the lyrics route can match it to LRCLIB's text.
CREATE TABLE IF NOT EXISTS cider_timing (
  song_key TEXT PRIMARY KEY,
  lines_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
