// One schema for both the local file database and hosted libSQL (Turso).
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS threads (
  session_id TEXT NOT NULL,
  id TEXT NOT NULL,
  title TEXT NOT NULL,
  data TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (session_id, id)
);
CREATE INDEX IF NOT EXISTS threads_by_session ON threads (session_id, updated_at DESC);

-- One row per request that can cost money or load the service. Usage limits are sums over this.
CREATE TABLE IF NOT EXISTS request_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  usd REAL NOT NULL,
  ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS log_by_session ON request_log (session_id, ts);
CREATE INDEX IF NOT EXISTS log_by_time ON request_log (ts);

-- Generated results copied out of fal, whose links expire.
CREATE TABLE IF NOT EXISTS media (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL,
  mime TEXT NOT NULL,
  bytes BLOB NOT NULL,
  source_url TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS media_by_session ON media (session_id);

-- Accounts. An account owns one session id, so signing in on another browser brings back the
-- same history and the same usage limits.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  pass_hash TEXT NOT NULL,
  session_id TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
);
`;
