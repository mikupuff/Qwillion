-- All-time pick rates per Pokemon, worked out once a day from day_picks
-- (every day before "through"+1). One row; rates is JSON:
-- {pokemonId: [obscurity 0-1, expected picks]}.
CREATE TABLE all_time (
  id       INTEGER PRIMARY KEY CHECK (id = 1),
  through  TEXT NOT NULL,                -- last day included, YYYY-MM-DD
  answers  INTEGER NOT NULL,             -- answers it was built from
  rates    TEXT NOT NULL
);
