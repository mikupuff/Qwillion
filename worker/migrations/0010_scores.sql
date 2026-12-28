-- The score curve: how everyone's timed runs scored each day.

-- What each answer was worth when it was given (balls shift during the day).
-- NULL for answers from before this.
ALTER TABLE answers ADD COLUMN points INTEGER;

-- One row per player per finished timed run: stops a run counting twice.
CREATE TABLE scores (
  date    TEXT NOT NULL,                  -- YYYY-MM-DD
  player  TEXT NOT NULL,                  -- answers.player
  score   INTEGER NOT NULL,
  PRIMARY KEY (date, player)
) WITHOUT ROWID;

-- The day's curve in one row, so reading it costs the same however many
-- people played. scores is JSON: {score: runs}.
CREATE TABLE day_scores (
  date    TEXT PRIMARY KEY,
  runs    INTEGER NOT NULL,
  scores  TEXT NOT NULL
);
