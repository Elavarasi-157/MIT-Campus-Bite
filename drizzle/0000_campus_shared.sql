CREATE TABLE IF NOT EXISTS campus_state (
  id INTEGER PRIMARY KEY NOT NULL,
  version INTEGER NOT NULL DEFAULT 0,
  payload TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS campus_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  role TEXT NOT NULL,
  roll TEXT,
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS campus_sessions_expiry ON campus_sessions (expires_at);
