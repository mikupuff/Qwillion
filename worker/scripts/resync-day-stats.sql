-- Rebuilds the last few days of day_stats from answers (the source of truth).
-- Run once right after deploying the Worker that reads day_stats, to pick up
-- answers the old Worker recorded between `migrate:remote` and `deploy`:
--   npx wrangler d1 execute qwillion --remote --file scripts/resync-day-stats.sql
-- Safe to run again at any time. Reads about one row per answer in those days.
DELETE FROM day_stats WHERE date >= date('now', '-3 days');
INSERT INTO day_stats (date, picks)
  SELECT date, json_group_object(question, json(counts))
  FROM (
    SELECT date, question, json_group_object(id, n) AS counts
    FROM (
      SELECT date, question, CAST(pokemon_id AS TEXT) AS id, COUNT(*) AS n
        FROM answers WHERE date >= date('now', '-3 days') GROUP BY date, question, pokemon_id
      UNION ALL
      SELECT date, question, '0', COUNT(*)
        FROM answers WHERE date >= date('now', '-3 days') GROUP BY date, question
    )
    GROUP BY date, question
  )
  GROUP BY date;
-- Worked out from day_stats; made again when next needed.
DELETE FROM all_time_days;
