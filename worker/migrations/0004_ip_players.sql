-- Which players answered from which network on each day, to cap how many
-- "players" one network can be. The address is stored only as a keyed hash
-- that changes every day, never in the clear.
CREATE TABLE ip_players (
  date     TEXT NOT NULL,
  ip_hash  TEXT NOT NULL,
  player   TEXT NOT NULL,
  PRIMARY KEY (date, ip_hash, player)
) WITHOUT ROWID;
