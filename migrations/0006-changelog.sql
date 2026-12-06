-- Plain-language changelog lines a model wrote for commits that didn't come with one.
-- line '' means the model judged the commit internal-only, so it stays hidden.
CREATE TABLE IF NOT EXISTS changelog (
  sha TEXT PRIMARY KEY,
  line TEXT NOT NULL,
  made_at INTEGER NOT NULL
);
