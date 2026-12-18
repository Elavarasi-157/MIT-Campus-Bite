CREATE TABLE IF NOT EXISTS campus_state (
  id INTEGER PRIMARY KEY,
  version INTEGER NOT NULL DEFAULT 0,
  payload TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS campus_sessions (
  token_hash TEXT PRIMARY KEY,
  role TEXT NOT NOT NULL,
  roll TEXT,
  expires_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS campus_sessions_expiry ON campus_sessions (expires_at);
