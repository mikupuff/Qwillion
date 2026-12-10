# Qwillion API

A Cloudflare Worker with a D1 database. It stores the daily games and player picks.
The site itself stays on GitHub Pages and calls this API (`window.QWILLION_API` in `js/config.js`).

Dailies are made with the builder in `../builder/`, which runs on your own computer (see below).
Each daily goes live for every player at midnight in `RELEASE_TZ` (`wrangler.toml`, default
`America/Chicago`). Before then the API won't serve it to anyone but the builder.

## Making tomorrow's daily

```bash
node builder/server.mjs        # from the repo root; first run creates builder/config.json
```

Put the live API URL and the live dev password in `builder/config.json` (gitignored), start it
again, and open http://127.0.0.1:8790/builder/. The date defaults to tomorrow. Press **Publish daily**:
it's stored right away and unlocks at midnight. The password stays in that file and the builder
server; the page never sees it.

### From your phone

The Worker serves the same builder at `https://qwillion-api.qwillion-api.workers.dev/builder/`.
Type the dev password to unlock it; the login lasts 12 hours, for that browser tab only. Logins
are rate-limited, but this page is on the open web, so keep the dev password long and random
(`npx wrangler secret put DEV_PASSWORD` to change it; that also logs every builder out).
Its files are listed in `../.assetsignore`, which keeps `builder/config.json` and
`builder/server.mjs` from being served, and `../_headers` stops it being framed or indexed.

To try things without touching the live site: run the Worker locally (below), then
`node builder/server.mjs --local`, which publishes to http://localhost:8787 with the password
from `worker/.dev.vars`.

## Pokemon data for questions

`data/pokemon-extra.js` (heights, weights, abilities, Legendary/Mythical, gender, Gigantamax,
evolution by stone/trade/friendship) is generated from PokeAPI's CSV tables:
download them from https://github.com/PokeAPI/pokeapi/tree/master/data/v2/csv into a folder,
then `node builder/build-extra-data.mjs <that folder>`. `data/pokemon-lists.js` (starters,
fossils, pseudo-legendaries, Ash and the games' trainers) is written by hand. The Worker imports
both, so redeploy it after changing either.

## Local development

```bash
cd worker
npm install
echo DEV_PASSWORD=pick-a-password > .dev.vars
echo IP_SALT=any-long-random-string >> .dev.vars
npm run migrate:local
npm run dev            # site + API on http://localhost:8787
```

Or start the `qwillion` entry in `.claude/launch.json`. The local database lives in `worker/.wrangler/` (gitignored).

## First deploy

1. `npx wrangler login`, which opens Cloudflare in your browser.
2. `npx wrangler d1 create qwillion`, then paste the printed `database_id` into `wrangler.toml`.
3. `npm run migrate:remote`
4. `npx wrangler secret put DEV_PASSWORD`, and type the live dev password. Also `npx wrangler secret put IP_SALT`
   with a long random string (used to hash network addresses; answers aren't recorded without it).
5. `npm run deploy`, which prints the Worker URL (`https://qwillion-api.<you>.workers.dev`).
6. Put that URL in `js/config.js` in place of `REPLACE-ME`.
7. Copy over the old file-based dailies:
   `node scripts/seed-from-files.mjs > seed.sql && npx wrangler d1 execute qwillion --remote --file seed.sql`
8. Commit and push. Pages redeploys the site, which now reads dailies from the API.
9. Fill in `builder/config.json` with the Worker URL and the live dev password.

## API

| Method | Path | Auth | |
|---|---|---|---|
| POST | `/api/dev/login` | | `{password}` gives back `{token, expiresAt}` (12 h). 10 wrong tries per IP per 15 min. |
| GET | `/api/daily` | optional | `{dates, today, releaseTimeZone}`. Without a token, only dates up to today. |
| GET | `/api/daily/current` | | Today's daily, or the newest one before it, with today's `picks`/`runs` and `allTime` (how often each Pokemon is picked when it could be, from every day before today; worked out once a day). |
| GET | `/api/daily/:date` | dev for future dates | One daily. |
| POST | `/api/answers` | | `{date, question, pokemonId, player}` records a pick for today's (or yesterday's) daily, gives back that day's `{count, total}`. Must be a valid answer not already used by that player that day. Counted once per player per question; at most 20 players per network per day; rate-limited. |
| POST | `/api/daily` | dev | `{date, questions}` publishes or overwrites a daily. |
| DELETE | `/api/daily/:date` | dev | Unpublish. |
| GET | `/api/daily/:date/answers` | dev | That day's `{questions, picks, runs}`: per question `{pokemonId: times picked}`. Shown in the builder's Answers tab. |

"Today" is the date in `RELEASE_TZ`, decided by the server, so a player's clock can't unlock a daily early.
Browsers can't send dev tokens (CORS doesn't allow `Authorization`); only the local builder server uses them.
POSTs must be `application/json`, and browser POSTs from origins not in `ALLOWED_ORIGINS` are refused.
A daily cron job clears the short-lived tables (`ip_players`, `login_failures`). Answers are kept for good.
