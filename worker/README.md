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

The local database lives in `worker/.wrangler/` (gitignored).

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

## Preview Worker (playtesting unreleased features)

`https://qwillion-preview.qwillion-api.workers.dev/builder/` is a second Worker (`[env.preview]` in
`wrangler.toml`) for trying features before release. It's the builder, unlocked with the dev
password, whose **Playtest** tab plays any day (or six random questions) with every unreleased
rule on. It has its own database (`qwillion-preview`), so publishing there never touches the live
game. It records no answers, and its game page only opens in playtest.

First time: `npx wrangler d1 create qwillion-preview`, paste the printed `database_id` into
`[[env.preview.d1_databases]]`, then `npx wrangler d1 migrations apply qwillion-preview --remote --env preview`.

Deploy it from the branch being tested (`updates`), from a clean checkout (so half-finished files aren't
uploaded): `npx wrangler deploy --env preview`. Its secrets are its own:
`npx wrangler secret put DEV_PASSWORD --env preview` (and `IP_SALT`, any long random string).

## Player accounts (Firebase sign-in)

Accounts are optional. Firebase Auth handles signing in (Google only for now); the
Worker only checks Firebase's ID tokens (`src/accounts.js`) and keeps the profile and saved teams
in D1 (`migrations/0008_accounts.sql`). No email addresses reach D1. To turn them on:

1. In the [Firebase console](https://console.firebase.google.com/), create a project (Analytics not needed).
2. **Authentication → Sign-in method**: enable **Google**, and nothing else.
   (Email links were left out of 1.0: Firebase's free plan sends only 5 a day.)
3. **Authentication → Settings → Authorized domains**: add `mikupuff.github.io` (`localhost` is there already).
4. **Project settings → Your apps**: add a Web app and copy its config (`apiKey`, `authDomain`,
   `projectId`, `appId`) into `QWILLION_FIREBASE` in `../js/config.js`.
5. Put the same project ID in `FIREBASE_PROJECT_ID` in `wrangler.toml`.
6. `npm run migrate:remote`, then `npm run deploy`.

Locally, `.dev.vars` can set `FIREBASE_PROJECT_ID`, and `FIREBASE_AUTH_EMULATOR=true` to accept
unsigned tokens from the Firebase Auth emulator (never set that on the live Worker). The site
points at the emulator when `QWILLION_FIREBASE.emulator` is set, e.g. `"http://127.0.0.1:9099"`
(add that address to `connect-src` in `index.html`'s CSP while testing).

## API

| Method | Path | Auth | |
|---|---|---|---|
| POST | `/api/dev/login` | | `{password}` gives back `{token, expiresAt}` (12 h). 10 wrong tries per IP per 15 min. |
| GET | `/api/daily` | optional | `{dates, today, releaseTimeZone}`. Without a token, only dates up to today; with one, also `masters`, each day's Master Ball ids. |
| GET | `/api/daily/current` | | Today's daily, or the newest one before it, with today's `picks`/`runs` and `allTime` (how often each Pokemon is picked when it could be, from every day before today; worked out once a day). Until the next day each question's `master` (its Master Ball answer) is `null`: hidden, but never left out, or the game would choose its own. |
| GET | `/api/daily/:date` | dev for future dates | One daily. Without a token, today's has every `master` as `null` too. |
| POST | `/api/answers` | | `{date, question, pokemonId, player}` records a pick for today's (or yesterday's) daily, gives back that day's `{count, total, ball}`, `ball` being the ball it was caught in. Only a player's first answer to a question counts: another one gets a 409 with `recorded: {pokemonId, ball}`, the first. Must be a valid answer not already used by that player that day. Counted once per player per question; at most 6 players per network per day (this limits replays in private windows); rate-limited. |
| POST | `/api/scores` | | `{date, player, answered}` counts a finished timed run (today's or yesterday's) in the score curve, once per player. The score is added up from the points stored with that player's answers, never taken from the browser. `answered` is how many of the six were caught; a 409 means some of them never arrived, and the run isn't counted. Easy mode runs aren't sent. Gives back the curve plus `score`. |
| GET | `/api/daily/:date/curve` | | `{date, runs, scores: {score: runs}}`, every timed run that day. 404 before the timer came in. |
| POST | `/api/daily` | dev | `{date, questions}` publishes or overwrites a daily. |
| DELETE | `/api/daily/:date` | dev | Unpublish. |
| GET | `/api/daily/:date/answers` | dev | That day's `{questions, picks, runs}`: per question `{pokemonId: times picked}`. Shown in the builder's Answers tab. |
| POST | `/api/me/link` | account | `{player}`: makes the account on first sign-in (taking that player id if free) and gives back `{account, days}`. |
| GET | `/api/me` | account | `{account, days}`, or 404 before the first link. |
| POST | `/api/me` | account | `{name?, avatarId?, avatarShiny?}` updates the profile. `avatarShiny` goes with `avatarId`; without it the avatar isn't shiny. |
| POST | `/api/me/days` | account | `{date, catches}` saves a daily's team (only ever grows). |
| DELETE | `/api/me` | account | Deletes the account and its saved teams. |

"account" means a Firebase ID token in the `X-Account-Token` header.

"Today" is the date in `RELEASE_TZ`, decided by the server, so a player's clock can't unlock a daily early.
Browsers can't send dev tokens (CORS doesn't allow `Authorization`); only the local builder server uses them.
POSTs must be `application/json`, and browser POSTs from origins not in `ALLOWED_ORIGINS` are refused.
A daily cron job clears the short-lived tables (`ip_players`, `login_failures`). Answers are kept for good.
