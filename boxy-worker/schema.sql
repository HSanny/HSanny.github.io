-- One row per question asked to Boxy.
CREATE TABLE IF NOT EXISTS interactions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  ts         INTEGER NOT NULL,          -- unix ms
  session    TEXT    NOT NULL,          -- random id per browser tab, not a person
  visitor    TEXT    NOT NULL,          -- salted hash of the IP, changes daily; never the raw IP
  country    TEXT,
  page       TEXT,
  question   TEXT    NOT NULL,
  answer     TEXT,
  sources    TEXT,                      -- fact ids the answer cited, comma-separated
  model      TEXT,
  in_tokens  INTEGER,
  out_tokens INTEGER,
  latency_ms INTEGER,
  status     TEXT    NOT NULL           -- ok | error | limited
);
CREATE INDEX IF NOT EXISTS idx_interactions_ts ON interactions (ts);
CREATE INDEX IF NOT EXISTS idx_interactions_session ON interactions (session);
CREATE INDEX IF NOT EXISTS idx_interactions_visitor_ts ON interactions (visitor, ts);
