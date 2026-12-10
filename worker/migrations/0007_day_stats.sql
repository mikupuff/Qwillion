-- A day's pick counts in one row, so reading them costs one row however many
-- people played (day_picks costs a row per Pokemon picked). picks is JSON:
-- {questionKey: {pokemonId: count, "0": the question's total}}.
CREATE TABLE day_stats (
  date  TEXT PRIMARY KEY,
  picks TEXT NOT NULL
);

-- Fill it in from day_picks, which stops being written from here on (as does
-- picks; answers holds everything needed to rebuild either).
INSERT INTO day_stats (date, picks)
  SELECT date, json_group_object(question, json(counts))
  FROM (SELECT date, question, json_group_object(CAST(pokemon_id AS TEXT), count) AS counts
        FROM day_picks GROUP BY date, question)
  GROUP BY date;

-- Running all-time totals for every day up to base_through, so the all-time
-- rates move forward a day at a time instead of re-reading every day.
-- base is JSON: {questions: {questionKey: answers}, picked: {pokemonId: picks}}.
ALTER TABLE all_time ADD COLUMN base_through TEXT;
ALTER TABLE all_time ADD COLUMN base TEXT;
