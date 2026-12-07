-- Running per-day totals, so reading a day's picks doesn't scan its answers.
-- pokemon_id 0 holds the question's total for the day.
CREATE TABLE day_picks (
  date       TEXT NOT NULL,
  question   TEXT NOT NULL,
  pokemon_id INTEGER NOT NULL,
  count      INTEGER NOT NULL,
  PRIMARY KEY (date, question, pokemon_id)
) WITHOUT ROWID;

-- Players who answered all of a day's questions.
CREATE TABLE day_runs (
  date TEXT PRIMARY KEY,
  runs INTEGER NOT NULL
);

-- Fill them in from the answers so far.
INSERT INTO day_picks (date, question, pokemon_id, count)
  SELECT date, question, pokemon_id, COUNT(*) FROM answers GROUP BY date, question, pokemon_id;
INSERT INTO day_picks (date, question, pokemon_id, count)
  SELECT date, question, 0, COUNT(*) FROM answers GROUP BY date, question;
INSERT INTO day_runs (date, runs)
  SELECT date, COUNT(*) FROM (SELECT date, player FROM answers GROUP BY date, player HAVING COUNT(*) >= 6) GROUP BY date;

-- No longer read by day.
DROP INDEX answers_by_day;

-- Login failures keep a keyed hash of the network, not the raw address.
DROP TABLE login_failures;
CREATE TABLE login_failures (
  ip_hash TEXT NOT NULL,
  at      INTEGER NOT NULL             -- unix ms
);
CREATE INDEX login_failures_at ON login_failures (at);
