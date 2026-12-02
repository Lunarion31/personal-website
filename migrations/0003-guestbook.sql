-- Public guestbook. No IP addresses are stored: rate limiting uses a keyed hash
-- of the address that changes every day, so entries cannot be linked across days.
CREATE TABLE IF NOT EXISTS guestbook (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0,
  sender TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS guestbook_visible ON guestbook(hidden, id);
CREATE INDEX IF NOT EXISTS guestbook_sender ON guestbook(sender, created_at);
CREATE INDEX IF NOT EXISTS guestbook_created ON guestbook(created_at);
