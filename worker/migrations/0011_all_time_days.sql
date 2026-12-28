-- All-time pick rates as they stood on each past day (every day before it),
-- worked out the first time that day is looked back at. Safe to empty: rows
-- are made again from day_stats when they're next needed.
CREATE TABLE all_time_days (
  date  TEXT PRIMARY KEY,                -- YYYY-MM-DD
  data  TEXT NOT NULL                    -- JSON {answers, rates}
);
