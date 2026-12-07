-- What players answered. Keyed by the question itself (its canonical JSON),
-- not by day, so a question that comes up again keeps its history.

-- One row per player per question per daily: stops replays counting twice.
CREATE TABLE answers (
  player     TEXT NOT NULL,               -- random id from the player's browser
  date       TEXT NOT NULL,
  question   TEXT NOT NULL,
  pokemon_id INTEGER NOT NULL,
  PRIMARY KEY (player, date, question)
) WITHOUT ROWID;

-- Running totals, so reading percentages never scans every answer.
-- pokemon_id 0 holds the question's total.
CREATE TABLE picks (
  question   TEXT NOT NULL,
  pokemon_id INTEGER NOT NULL,
  count      INTEGER NOT NULL,
  PRIMARY KEY (question, pokemon_id)
) WITHOUT ROWID;
