-- Per-day pick counts are read straight from answers, so index them by day.
CREATE INDEX answers_by_day ON answers (date, question, pokemon_id);
