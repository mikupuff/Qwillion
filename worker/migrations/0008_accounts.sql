-- Optional player accounts (sign-in is handled by Firebase Auth; the Worker
-- only checks its ID tokens). An account owns one player id, the same random
-- id answers are stored under, so a player's history follows the account.
-- No email addresses are stored here.
CREATE TABLE accounts (
  uid         TEXT PRIMARY KEY,           -- Firebase user id
  player      TEXT NOT NULL UNIQUE,       -- answers.player
  name        TEXT,                       -- display name, shown on the profile
  avatar_id   INTEGER,                    -- a Pokemon id
  created_at  TEXT NOT NULL               -- ISO timestamp
);

-- Each daily an account has played: the same catches the browser saves
-- (js/run-quiz-ui.js), so a team can be shown on any device.
CREATE TABLE account_days (
  uid      TEXT NOT NULL,
  date     TEXT NOT NULL,                 -- YYYY-MM-DD
  catches  TEXT NOT NULL,                 -- JSON array, at most 6
  PRIMARY KEY (uid, date)
) WITHOUT ROWID;
