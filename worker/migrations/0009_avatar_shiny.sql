-- Whether an account's avatar is the shiny version (1) of avatar_id. Offered
-- only for Pokemon the player has caught shiny (js/profile.js).
ALTER TABLE accounts ADD COLUMN avatar_shiny INTEGER NOT NULL DEFAULT 0;
