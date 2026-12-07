-- One row per published daily game.
CREATE TABLE dailies (
  date         TEXT PRIMARY KEY,          -- YYYY-MM-DD
  questions    TEXT NOT NULL,             -- JSON array of 6 question specs
  published_at TEXT NOT NULL              -- ISO timestamp
);

-- Failed dev-login attempts, for rate limiting.
CREATE TABLE login_failures (
  ip         TEXT NOT NULL,
  at         INTEGER NOT NULL             -- unix ms
);
CREATE INDEX login_failures_ip_at ON login_failures (ip, at);
