// Qwillion API (Cloudflare Worker + D1).
//
//   POST   /api/dev/login          {"password"}            -> {"token", "expiresAt"}
//   GET    /api/daily                                       -> {"dates": [...], "today", "releaseTimeZone"}
//   GET    /api/daily/current                               -> {"date", "questions", "isToday", "today", "releaseTimeZone", "picks", "runs", "allTime"} | 404
//   POST   /api/answers            {"date", "question": 0-5, "pokemonId", "player"} -> {"count", "total", "ball"}
//          409 {"error", "recorded": {"pokemonId", "ball"}} if this player already gave another answer to it
//   GET    /api/daily/YYYY-MM-DD/curve                      -> {"date", "runs", "scores": {score: runs}} | 404
//   POST   /api/scores             {"date", "player", "answered": 0-6} -> the same, plus "score"
//   /api/me, /api/me/link, /api/me/days: player accounts, see src/accounts.js
//
// Player picks: every answer is stored (one per player per question per day)
// for future games. "picks" and "runs" cover only that day's daily: per
// question {pokemonId: times picked today}, and how many players finished
// all six today. "allTime" is how often each Pokemon gets picked when it
// could be, from every day before today: {answers, rates: {pokemonId:
// [obscurity, expected picks]}}. The site decides how much they all count.
//   GET    /api/daily/YYYY-MM-DD                            -> {"date", "questions", "publishedAt"} | 404
//   GET    /api/daily/YYYY-MM-DD/results                    -> {"date", "questions", "picks", "runs", "allTime"} | 404
//   POST   /api/daily              {"date", "questions"}    (dev token)
//   DELETE /api/daily/YYYY-MM-DD                            (dev token)
//   GET    /api/daily/YYYY-MM-DD/answers                    (dev token) -> {"date", "questions", "picks", "runs", "today"}
//
// Master Balls: each stored question has a "master", its Master Ball answer.
// Until the next day it's only sent to dev tokens; everyone else gets
// "master": null, which tells the game to wait for the "ball" that
// /api/answers sends back for each throw. The field is never left out: a
// question without one makes the game choose its own.
//
// Without a dev token, nothing dated after "today" is visible. "Today" is the
// date in RELEASE_TZ (wrangler.toml), so each daily goes live for everyone at
// once, at midnight there, and can't be played (or peeked at) before then.
//
// Dev tokens are used by the builder: the local one (builder/server.mjs) logs
// in server-to-server, and the copy this Worker serves at /builder/ logs in
// from the browser with the dev password and calls the API from the same
// origin. Browsers on other sites can't send them (CORS doesn't allow the
// Authorization header).
//
// Dev tokens are stateless: "<expiry ms>.<HMAC-SHA256 of expiry>", keyed off
// DEV_PASSWORD, so changing the password logs everyone out.
//
// Abuse limits: POSTs must be JSON and, from a browser, come from an allowed
// origin or this Worker's own (so other sites can't make their visitors post). Answers and logins
// are rate-limited per network (an IPv4 address, or an IPv6 /64). Network
// addresses are only ever stored as an HMAC keyed by the IP_SALT secret.
// Per-day pick counts are kept as running totals in one row per day
// (day_stats), so reading them costs the same however many people play.

import { isValidAnswer, ballsFor, pointsFor, isTimed, emptyTotals, addToTotals, ratesFromTotals } from "./game.js";
import { isAccountPath, handleAccount } from "./accounts.js";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const GAME_LENGTH = 6;
const PLAYER_RE = /^[a-z0-9-]{16,40}$/i;
const KNOWN_KINDS = new Set(["stat", "region", "type-has", "type-exact", "stage", "no-evolve", "has-mega",
  "bst", "top-stat", "type-region", "type-stat", "size", "ability", "category", "trainer",
  "stat-compare", "letter", "color", "move", "weak", "immune", "one-weakness", "one-ability", "balanced"]);
const MAX_BODY = 64 * 1024;
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 10;
// Most players one network address can answer as, per day. This is what limits
// replays: a private window is a new player, and each one gets to find out
// one ball per question. Enough for a household; anyone past it can still
// play, but isn't counted and can't get a Master Ball.
const MAX_PLAYERS_PER_IP_PER_DAY = 6;
// Wrong dev passwords from everywhere combined, per LOGIN_WINDOW_MS, before
// logins pause (backs up the per-network limit against address rotation).
const LOGIN_MAX_FAILURES_TOTAL = 50;
// How long a worker instance reuses /api/daily/current before asking D1 again.
const CURRENT_CACHE_MS = 30 * 1000;
// How long Cloudflare's edge (Workers Cache, [cache] in wrangler.toml) may
// answer for us without running this Worker at all.
const CURRENT_EDGE_SECONDS = 15;
const CURVE_EDGE_SECONDS = 15;

export default {
  // Daily cleanup (cron in wrangler.toml): the per-network table is only
  // needed for today and yesterday, login failures only for a few minutes.
  // Answers and pick totals are kept for good.
  async scheduled(event, env) {
    const yesterday = addDays(releaseToday(env), -1);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM ip_players WHERE date < ?").bind(yesterday),
      env.DB.prepare("DELETE FROM login_failures WHERE at <= ?").bind(Date.now() - LOGIN_WINDOW_MS),
    ]);
  },

  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    // The preview Worker (wrangler.toml, env.preview) is only the builder and
    // playtests: its game page opens in playtest mode or not at all.
    if (env.PREVIEW === "true" && (url.pathname === "/" || url.pathname === "/index.html") && !url.searchParams.has("playtest")) {
      return new Response(null, { status: 302, headers: { Location: url.origin + "/builder/", "Cache-Control": "no-store" } });
    }
    if (!url.pathname.startsWith("/api/")) {
      // Locally the Worker serves the site too; anything else is a 404.
      return env.ASSETS ? env.ASSETS.fetch(request) : new Response("Not found", { status: 404 });
    }
    const cors = corsHeaders(request, env);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    let res;
    try {
      res = await route(request, env, url, ctx);
    } catch (err) {
      console.error(err);
      res = json(500, { error: "Server error." });
    }
    for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
    // The builder's replies are never shared.
    if (request.headers.has("Authorization")) res.headers.set("Cache-Control", "no-store");
    return res;
  },
};

async function route(request, env, url, ctx) {
  const path = url.pathname;
  const method = request.method;

  if (method === "POST" || method === "DELETE") {
    // Browsers can only send JSON cross-site after a CORS preflight, which
    // only allowed origins pass; and a browser POST from any other origin is
    // refused outright.
    if (method === "POST" && !(request.headers.get("Content-Type") || "").toLowerCase().startsWith("application/json")) {
      return json(415, { error: "Send JSON." });
    }
    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin && !allowedOrigins(env).includes(origin)) {
      return json(403, { error: "Origin not allowed." });
    }
  }

  if (path === "/api/dev/login" && method === "POST") return login(request, env);

  // Player accounts (src/accounts.js) use their own header, X-Account-Token,
  // so they never mix with dev tokens.
  if (isAccountPath(path)) return handleAccount(request, env, path, { json, readJson, isRealDate, releaseToday, dailyRow });

  // A token that's sent but expired or wrong is an error, not an anonymous
  // request, so the builder notices and asks to unlock again.
  if (request.headers.has("Authorization") && !(await isDev(request, env))) {
    return json(401, { error: "Dev session expired." });
  }

  if (path === "/api/daily" && method === "GET") {
    const dev = await isDev(request, env);
    const rows = dev
      ? await env.DB.prepare("SELECT date, questions FROM dailies ORDER BY date").all()
      : await env.DB.prepare("SELECT date FROM dailies WHERE date <= ? ORDER BY date").bind(releaseToday(env)).all();
    const body = { dates: rows.results.map((r) => r.date), today: releaseToday(env), releaseTimeZone: releaseTz(env) };
    // For the builder, which avoids the Master Balls of nearby days.
    if (dev) {
      body.masters = Object.fromEntries(rows.results.map((r) =>
        [r.date, JSON.parse(r.questions).map((q) => q.master).filter(Boolean)]));
    }
    return dev ? json(200, body) : shared(JSON.stringify(body), Math.min(CURRENT_EDGE_SECONDS, secondsLeftToday(env)));
  }

  if (path === "/api/daily/current" && method === "GET") {
    // Today's daily (release timezone), else the newest one before it. The
    // player's own clock doesn't matter, so a wrong clock can't unlock one early.
    // Each worker instance reuses the answer for CURRENT_CACHE_MS.
    const today = releaseToday(env);
    if (!(currentCache && currentCache.today === today && Date.now() - currentCache.at < CURRENT_CACHE_MS)) {
      const text = await currentGame(env, today);
      if (!text) return json(404, { error: "No daily published." });
      currentCache = { today, at: Date.now(), text };
    }
    return shared(currentCache.text, Math.min(CURRENT_EDGE_SECONDS, secondsLeftToday(env)));
  }

  if (path === "/api/answers" && method === "POST") return recordAnswer(request, env);
  if (path === "/api/scores" && method === "POST") return recordScore(request, env);

  // How everyone's timed runs scored on a day.
  const mc = path.match(/^\/api\/daily\/(\d{4}-\d{2}-\d{2})\/curve$/);
  if (mc && method === "GET") {
    if (!isRealDate(mc[1]) || mc[1] > releaseToday(env) || !isTimed(mc[1])) return json(404, { error: "No score curve for that date." });
    return shared(JSON.stringify(await dayCurve(env, mc[1])), CURVE_EDGE_SECONDS);
  }

  if (path === "/api/daily" && method === "POST") {
    if (!(await isDev(request, env))) return json(401, { error: "Not logged in to dev mode." });
    const body = await readJson(request);
    const error = validateGame(body);
    if (error) return json(400, { error });
    const publishedAt = new Date().toISOString();
    await env.DB.prepare(
      "INSERT INTO dailies (date, questions, published_at) VALUES (?1, ?2, ?3) " +
        "ON CONFLICT(date) DO UPDATE SET questions = excluded.questions, published_at = excluded.published_at"
    ).bind(body.date, JSON.stringify(body.questions), publishedAt).run();
    await forgetDailies(ctx);
    return json(200, { ok: true, date: body.date, publishedAt });
  }

  // A day's answer distribution, for the builder: per question
  // {pokemonId: times picked}, plus how many players finished all six.
  const ma = path.match(/^\/api\/daily\/(\d{4}-\d{2}-\d{2})\/answers$/);
  if (ma && method === "GET") {
    if (!(await isDev(request, env))) return json(401, { error: "Not logged in to dev mode." });
    const row = isRealDate(ma[1]) && await env.DB.prepare("SELECT date, questions FROM dailies WHERE date = ?").bind(ma[1]).first();
    if (!row) return json(404, { error: "No daily for that date." });
    const questions = JSON.parse(row.questions);
    const today = releaseToday(env);
    const [{ picks, runs }, allTime] = await Promise.all([dayPicks(env, row.date, questions), allTimePicks(env, today)]);
    return json(200, { date: row.date, questions, picks, runs, allTime, today });
  }

  // A past daily (not today's) with that day's numbers, for looking back at its results
  // screen from the profile. allTime is as it stood that day, so every answer
  // gets the ball it had then.
  const mr = path.match(/^\/api\/daily\/(\d{4}-\d{2}-\d{2})\/results$/);
  if (mr && method === "GET") {
    const date = mr[1];
    const today = releaseToday(env);
    const row = isRealDate(date) && date < today &&
      await env.DB.prepare("SELECT date, questions FROM dailies WHERE date = ?").bind(date).first();
    if (!row) return json(404, { error: "No daily for that date." });
    const questions = JSON.parse(row.questions);
    const [{ picks, runs }, allTime] = await Promise.all([
      dayPicks(env, date, questions),
      allTimeBefore(env, date),
    ]);
    // Days before yesterday take no more answers, so browsers and the edge
    // can keep them.
    const settled = date < addDays(today, -1);
    return shared(JSON.stringify({ date, questions, picks, runs, allTime }), settled ? 86400 : CURRENT_EDGE_SECONDS, settled ? 86400 : 0);
  }

  const m = path.match(/^\/api\/daily\/(\d{4}-\d{2}-\d{2})$/);
  if (m && !isRealDate(m[1])) return json(404, { error: "No daily for that date." });
  if (m && method === "GET") {
    const date = m[1];
    const today = releaseToday(env);
    const dev = date >= today && (await isDev(request, env));
    if (date > today && !dev) return json(404, { error: "No daily for that date." });
    const row = await env.DB.prepare("SELECT date, questions, published_at FROM dailies WHERE date = ?").bind(date).first();
    if (!row) return json(404, { error: "No daily for that date." });
    const questions = JSON.parse(row.questions);
    return json(200, { date: row.date, questions: dev ? questions : publicQuestions(questions, date, today), publishedAt: row.published_at });
  }
  if (m && method === "DELETE") {
    if (!(await isDev(request, env))) return json(401, { error: "Not logged in to dev mode." });
    await env.DB.prepare("DELETE FROM dailies WHERE date = ?").bind(m[1]).run();
    await forgetDailies(ctx);
    return json(200, { ok: true });
  }

  return json(404, { error: "Not found." });
}

// A daily's questions as players may see them: the Master Balls stay hidden
// (null, never left out; see the top of this file) until the day is over.
function publicQuestions(questions, date, today) {
  return date < today ? questions : questions.map((q) => ({ ...q, master: null }));
}

// ---------- Player picks ----------

// The same question always gets the same key, whatever order its fields or
// types were saved in.
function questionKey(spec) {
  const out = {};
  for (const k of Object.keys(spec).sort()) out[k] = Array.isArray(spec[k]) ? [...spec[k]].sort() : spec[k];
  return JSON.stringify(out);
}

let currentCache = null; // {today, at, text}: the reply as sent

// Today's game as everyone gets it, as JSON text. null if there isn't one.
async function currentGame(env, today) {
  const row = await env.DB.prepare("SELECT date, questions FROM dailies WHERE date <= ? ORDER BY date DESC LIMIT 1")
    .bind(today).first();
  if (!row) return null;
  const questions = JSON.parse(row.questions);
  const [{ picks, runs }, allTime] = await Promise.all([dayPicks(env, row.date, questions), allTimePicks(env, today)]);
  return JSON.stringify({ date: row.date, questions: publicQuestions(questions, row.date, today), isToday: row.date === today, today, releaseTimeZone: releaseTz(env), picks, runs, allTime });
}

// A day's row in dailies ({questions}: JSON text), or null. Each worker
// instance reuses it for a while, as every answer needs it; maxAge asks for
// one read more recently than that.
const dailyRows = new Map(); // date -> {at, row}

async function dailyRow(env, date, maxAge = CURRENT_CACHE_MS) {
  const kept = dailyRows.get(date);
  if (kept && Date.now() - kept.at < maxAge) return kept.row;
  const row = await env.DB.prepare("SELECT questions FROM dailies WHERE date = ?").bind(date).first();
  if (!row) return null; // not kept: it may be about to be published
  if (dailyRows.size >= 10) dailyRows.clear();
  dailyRows.set(date, { at: Date.now(), row });
  return row;
}

// After publishing or deleting a daily: drop every copy we can reach. Other
// worker instances catch up within CURRENT_CACHE_MS.
async function forgetDailies(ctx) {
  currentCache = null;
  dailyRows.clear();
  ballCache.clear();
  try {
    await ctx?.cache?.purge({ purgeEverything: true });
  } catch (err) {
    console.error("cache purge failed:", err); // short-lived copies expire by themselves
  }
}

// One day's numbers, from the running totals: for each question
// {pokemonId: times picked that day}, and runs = players who answered every
// question that day. Two rows read, however many played.
async function dayPicks(env, date, questions) {
  const keys = questions.map(questionKey);
  const [stats, finished] = await env.DB.batch([
    env.DB.prepare("SELECT picks FROM day_stats WHERE date = ?").bind(date),
    env.DB.prepare("SELECT runs FROM day_runs WHERE date = ?").bind(date),
  ]);
  const byKey = stats.results[0] ? JSON.parse(stats.results[0].picks) : {};
  const picks = keys.map((k) => {
    const out = {};
    for (const [id, count] of Object.entries(byKey[k] || {})) if (id !== "0") out[id] = count;
    return out;
  });
  return { picks, runs: finished.results[0]?.runs || 0 };
}

// A day's day_stats row as [{question, pokemon_id, count}] (pokemon_id 0 =
// the question's total), questions in key order.
function statsRows(json) {
  const byKey = JSON.parse(json);
  const rows = [];
  for (const question of Object.keys(byKey).sort()) {
    for (const [id, count] of Object.entries(byKey[question])) rows.push({ question, pokemon_id: Number(id), count });
  }
  return rows;
}

// How often each Pokemon gets picked when it could be, from every day before
// today (see allTimeRates in game.js). Today is left out, so the numbers stay
// fixed all day and everyone playing a daily is scored the same way by them;
// today's own picks reach scoring through dayPicks instead. Worked out once a
// day, the first time it's asked for, and kept in the all_time table.
//
// To keep that cheap as the history grows, all_time also keeps running
// totals ("base") for every day up to base_through, the day before yesterday:
// no more answers can arrive for those (answers are only taken for today and
// yesterday). Each day the base moves forward by the days it's missing
// (usually one row of day_stats), and yesterday is added on top.
let allTimeCache = null;

async function allTimePicks(env, today) {
  const through = addDays(today, -1);
  if (allTimeCache?.through === through) return allTimeCache.data;
  const row = await env.DB.prepare("SELECT through, answers, rates, base_through, base FROM all_time WHERE id = 1").first();
  let data;
  if (row && row.through === through) {
    data = { answers: row.answers, rates: JSON.parse(row.rates) };
  } else {
    const settled = addDays(today, -2);
    // Start over if there's no base yet (or it's somehow ahead of this one).
    const usable = row?.base_through && row.base_through <= settled;
    const baseThrough = usable ? row.base_through : "";
    const base = usable ? JSON.parse(row.base) : emptyTotals();
    const days = await env.DB.prepare("SELECT date, picks FROM day_stats WHERE date > ? AND date <= ? ORDER BY date")
      .bind(baseThrough, through).all();
    let latest = [];
    for (const day of days.results) {
      if (day.date <= settled) addToTotals(base, statsRows(day.picks));
      else latest = statsRows(day.picks); // yesterday, still taking answers
    }
    data = ratesFromTotals(addToTotals(structuredClone(base), latest));
    await env.DB.prepare(
      "INSERT INTO all_time (id, through, answers, rates, base_through, base) VALUES (1, ?1, ?2, ?3, ?4, ?5) " +
        "ON CONFLICT(id) DO UPDATE SET through = excluded.through, answers = excluded.answers, rates = excluded.rates, " +
        "base_through = excluded.base_through, base = excluded.base WHERE excluded.through >= all_time.through"
    ).bind(through, data.answers, JSON.stringify(data.rates), settled, JSON.stringify(base)).run();
  }
  allTimeCache = { through, data };
  return data;
}

// allTimePicks as it stood on a past day (up to yesterday): every day before
// it. Those days take no more answers, so it's worked out once and kept in
// all_time_days: reading the whole history again for each day looked back at
// would cost more every day. Each worker instance also keeps the last few.
const allTimeBeforeCache = new Map();

async function allTimeBefore(env, date) {
  if (allTimeBeforeCache.has(date)) return allTimeBeforeCache.get(date);
  const saved = await env.DB.prepare("SELECT data FROM all_time_days WHERE date = ?").bind(date).first();
  let data;
  if (saved) {
    data = JSON.parse(saved.data);
  } else {
    const days = await env.DB.prepare("SELECT picks FROM day_stats WHERE date < ? ORDER BY date").bind(date).all();
    const totals = emptyTotals();
    for (const day of days.results) addToTotals(totals, statsRows(day.picks));
    data = ratesFromTotals(totals);
    await env.DB.prepare("INSERT OR IGNORE INTO all_time_days (date, data) VALUES (?, ?)").bind(date, JSON.stringify(data)).run();
  }
  if (allTimeBeforeCache.size >= 10) allTimeBeforeCache.delete(allTimeBeforeCache.keys().next().value);
  allTimeBeforeCache.set(date, data);
  return data;
}

// Every answer's ball right now, per question (see ballsFor in game.js).
// Reused for CURRENT_CACHE_MS, like /api/daily/current, so throws are scored
// by the same numbers the page was loaded with, give or take.
const ballCache = new Map(); // date -> {at, stored, balls}

async function dayBalls(env, date, stored) {
  const kept = ballCache.get(date);
  if (kept && kept.stored === stored && Date.now() - kept.at < CURRENT_CACHE_MS) return kept.balls;
  const questions = JSON.parse(stored);
  const [{ picks, runs }, allTime] = await Promise.all([
    dayPicks(env, date, questions),
    date === releaseToday(env) ? allTimePicks(env, date) : allTimeBefore(env, date),
  ]);
  const balls = ballsFor(questions, picks, runs, allTime, date);
  if (ballCache.size >= 3) ballCache.clear(); // only today and yesterday take answers
  ballCache.set(date, { at: Date.now(), stored, balls });
  return balls;
}

// Whether a player may be counted on a day: caps how many player ids one
// network can play as. Counted and added in one step, so a burst of requests
// can't slip past. ?1 date, ?2 ip_hash, ?3 player, ?4 the cap.
const ADMIT = "INSERT OR IGNORE INTO ip_players (date, ip_hash, player) SELECT ?1, ?2, ?3 " +
  "WHERE (SELECT COUNT(*) FROM ip_players WHERE date = ?1 AND ip_hash = ?2) < ?4";

function ipHashFor(env, date, network) {
  return saltedHash(env, "ip:" + date + ":" + network);
}

// ---------- Score curve ----------

// A day's timed runs by score, from one row however many played.
async function dayCurve(env, date) {
  return curveOf(date, await env.DB.prepare("SELECT runs, scores FROM day_scores WHERE date = ?").bind(date).first());
}

function curveOf(date, row) {
  return { date, runs: row?.runs || 0, scores: row ? JSON.parse(row.scores) : {} };
}

// A finished timed run, once per player per day. The score isn't taken from
// the browser: it's added up from the points stored with that player's
// answers. answered is how many of the six the player caught (the rest timed
// out); if that's not how many answers arrived, some went missing on the way
// and the score would be wrong, so the run is left out. The site doesn't send
// Easy mode runs here.
async function recordScore(request, env) {
  if (!env.IP_SALT || env.PREVIEW === "true") return json(503, { error: "Scores aren't being recorded right now." });
  const network = networkOf(request);
  if (env.ANSWER_LIMITER && !(await env.ANSWER_LIMITER.limit({ key: network })).success) {
    return json(429, { error: "Slow down." });
  }
  const { date, player, answered } = (await readJson(request)) || {};
  const today = releaseToday(env);
  if (typeof date !== "string" || (date !== today && date !== addDays(today, -1)) || !isTimed(date) ||
      !Number.isInteger(answered) || answered < 0 || answered > GAME_LENGTH ||
      typeof player !== "string" || !PLAYER_RE.test(player)) {
    return json(400, { error: "Bad score." });
  }
  if (!(await dailyRow(env, date))) return json(404, { error: "No daily for that date." });

  // One batch, as in recordAnswer: each step runs only if the one before
  // changed a row. day_runs: a run with all six caught was counted at its
  // last answer; one with timed-out questions is finished now.
  const ipHash = await ipHashFor(env, date, network);
  const MINE = "SELECT COUNT(*) AS answers, COUNT(points) AS scored, COALESCE(SUM(points), 0) AS score FROM answers";
  const PATH = "(SELECT '$.\"' || score || '\"' FROM scores WHERE date = ?1 AND player = ?2)";
  const [earlier, sums, , , , , curve, admitted] = await env.DB.batch([
    env.DB.prepare("SELECT score FROM scores WHERE date = ? AND player = ?").bind(date, player),
    env.DB.prepare(MINE + " WHERE player = ? AND date = ?").bind(player, date),
    env.DB.prepare(ADMIT + " AND NOT EXISTS (SELECT 1 FROM scores WHERE date = ?1 AND player = ?3) " +
      "AND EXISTS (SELECT 1 FROM (" + MINE + " WHERE player = ?3 AND date = ?1) WHERE answers = ?5 AND scored = ?5)")
      .bind(date, ipHash, player, MAX_PLAYERS_PER_IP_PER_DAY, answered),
    env.DB.prepare(
      "INSERT OR IGNORE INTO scores (date, player, score) SELECT ?1, ?2, score FROM (" + MINE + " WHERE player = ?2 AND date = ?1) " +
        "WHERE answers = ?3 AND scored = ?3 AND EXISTS (SELECT 1 FROM ip_players WHERE date = ?1 AND ip_hash = ?4 AND player = ?2)"
    ).bind(date, player, answered, ipHash),
    env.DB.prepare(
      "INSERT INTO day_scores (date, runs, scores) SELECT ?1, 1, json_set('{}', " + PATH + ", 1) WHERE changes() > 0 " +
        "ON CONFLICT DO UPDATE SET runs = runs + 1, scores = json_set(scores, " + PATH + ", COALESCE(json_extract(scores, " + PATH + "), 0) + 1)"
    ).bind(date, player),
    env.DB.prepare(
      "INSERT INTO day_runs (date, runs) SELECT ?1, 1 WHERE changes() > 0 AND ?2 BETWEEN 1 AND ?3 " +
        "ON CONFLICT DO UPDATE SET runs = runs + 1"
    ).bind(date, answered, GAME_LENGTH - 1),
    env.DB.prepare("SELECT runs, scores FROM day_scores WHERE date = ?").bind(date),
    env.DB.prepare("SELECT 1 FROM ip_players WHERE date = ? AND ip_hash = ? AND player = ?").bind(date, ipHash, player),
  ]);
  const before = earlier.results[0];
  const sum = sums.results[0];
  if (!before && (sum.answers !== answered || sum.scored !== answered)) return json(409, { error: "Some answers from that run weren't recorded." });
  if (!before && !admitted.results.length) return json(429, { error: "Too many players from this network today." });
  return json(200, { ...curveOf(date, curve.results[0]), score: before ? before.score : sum.score });
}

async function recordAnswer(request, env) {
  // The preview Worker never records answers (see wrangler.toml).
  if (!env.IP_SALT || env.PREVIEW === "true") return json(503, { error: "Answers aren't being recorded right now." });
  const network = networkOf(request);
  if (env.ANSWER_LIMITER && !(await env.ANSWER_LIMITER.limit({ key: network })).success) {
    return json(429, { error: "Slow down." });
  }
  const body = (await readJson(request)) || {};
  const { date, question, pokemonId, player } = body;
  // Only today's daily, or yesterday's for a game started before midnight.
  const today = releaseToday(env);
  if (typeof date !== "string" || (date !== today && date !== addDays(today, -1)) ||
      !Number.isInteger(question) || question < 0 || question >= GAME_LENGTH ||
      !Number.isInteger(pokemonId) || pokemonId < 1 || pokemonId > 20000 ||
      typeof player !== "string" || !PLAYER_RE.test(player)) {
    return json(400, { error: "Bad answer." });
  }
  let row = await dailyRow(env, date);
  if (!row) return json(404, { error: "No daily for that date." });
  let key = questionKey(JSON.parse(row.questions)[question]);
  // Only real answers count: the Pokemon has to fit the question, under the
  // same rules the game uses. (Refused only by the daily as it is now, in
  // case it was republished since this instance last read it.)
  if (!isValidAnswer(key, pokemonId)) {
    row = await dailyRow(env, date, 2000);
    if (!row) return json(404, { error: "No daily for that date." });
    key = questionKey(JSON.parse(row.questions)[question]);
    if (!isValidAnswer(key, pokemonId)) return json(400, { error: "Not a valid answer to that question." });
  }

  // The ball a Pokemon gets here. null if it can't be worked out; the game
  // then makes do without (never with a Master Ball).
  const ballOf = async (id) => {
    try {
      return (await dayBalls(env, date, row.questions))[question]?.get(id)?.key || null;
    } catch (err) {
      console.error(err);
      return null;
    }
  };
  const ball = await ballOf(pokemonId);
  const usualPoints = pointsFor(ball, 0, 0, date);

  // Everything else is one batch: a single trip to the database, run as one
  // transaction, so two throws sent at once can't both count.
  //
  // One answer per player per question, so nobody can try one after another
  // until a Master Ball turns up, and no Pokemon twice in a day: with a
  // clash, or too many players on this network, nothing is stored.
  // answers: kept for good (per player, per day), with the points the throw
  // is worth, for the score curve. Sent again later, the same answer keeps
  // what it was worth. The running totals only move if the answer was new:
  // each step runs only if the one before it changed a row (changes() is 0
  // when the INSERT OR IGNORE was ignored).
  // day_stats: the day's counts, one JSON row per day,
  // {questionKey: {pokemonId: count, "0": total}}; countPath and totalPath
  // are the JSON paths to this answer's count and the question's total.
  // day_runs: bumped when this answer completes the player's six.
  // (The older picks and day_picks tables are no longer written; answers can
  // rebuild them.)
  const countPath = "$." + JSON.stringify(key) + "." + JSON.stringify(String(pokemonId));
  const totalPath = "$." + JSON.stringify(key) + '."0"';
  const ipHash = await ipHashFor(env, date, network);
  // Exactly one of the two matching: another Pokemon for this question, or
  // this Pokemon for another question.
  const clash = (p, d, q, id) => `EXISTS (SELECT 1 FROM answers WHERE player = ${p} AND date = ${d} AND (question = ${q}) != (pokemon_id = ${id}))`;
  const allKeys = new Set(JSON.parse(row.questions).map(questionKey)).size;
  const [mine, , , counted, , admitted] = await env.DB.batch([
    env.DB.prepare("SELECT question, pokemon_id FROM answers WHERE player = ? AND date = ?").bind(player, date),
    env.DB.prepare(ADMIT + " AND NOT " + clash("?3", "?1", "?5", "?6"))
      .bind(date, ipHash, player, MAX_PLAYERS_PER_IP_PER_DAY, key, pokemonId),
    env.DB.prepare(
      "INSERT OR IGNORE INTO answers (player, date, question, pokemon_id, points) SELECT ?1, ?2, ?3, ?4, ?5 " +
        "WHERE EXISTS (SELECT 1 FROM ip_players WHERE date = ?2 AND ip_hash = ?6 AND player = ?1) AND NOT " + clash("?1", "?2", "?3", "?4")
    ).bind(player, date, key, pokemonId, usualPoints, ipHash),
    env.DB.prepare(
      "INSERT INTO day_stats (date, picks) SELECT ?1, json_set('{}', ?2, 1, ?3, 1) WHERE changes() > 0 " +
        "ON CONFLICT DO UPDATE SET picks = json_set(picks, ?2, COALESCE(json_extract(picks, ?2), 0) + 1, " +
        "?3, COALESCE(json_extract(picks, ?3), 0) + 1) " +
        "RETURNING json_extract(picks, ?2) AS count, json_extract(picks, ?3) AS total"
    ).bind(date, countPath, totalPath),
    env.DB.prepare(
      "INSERT INTO day_runs (date, runs) SELECT ?1, 1 WHERE changes() > 0 AND " +
        "(SELECT COUNT(*) FROM answers WHERE player = ?2 AND date = ?1) = ?3 " +
        "ON CONFLICT DO UPDATE SET runs = runs + 1"
    ).bind(date, player, allKeys),
    env.DB.prepare("SELECT 1 FROM ip_players WHERE date = ? AND ip_hash = ? AND player = ?").bind(date, ipHash, player),
  ]);

  // mine: this player's answers from before this one. A second try at a
  // question only hears about the first.
  const before = mine.results.find((r) => r.question === key);
  if (before && before.pokemon_id !== pokemonId) {
    return json(409, { error: "Already answered that question today.", recorded: { pokemonId: before.pokemon_id, ball: await ballOf(before.pokemon_id) } });
  }
  if (mine.results.some((r) => r.question !== key && r.pokemon_id === pokemonId)) return json(400, { error: "Already used that Pokemon today." });
  if (!admitted.results.length) return json(429, { error: "Too many players from this network today." });

  // New: the counts come back with the update. Sent again: look them up.
  const isNew = counted.results.length > 0;
  const day = counted.results[0] ||
    (await env.DB.prepare("SELECT json_extract(picks, ?2) AS count, json_extract(picks, ?3) AS total FROM day_stats WHERE date = ?1")
      .bind(date, countPath, totalPath).first()) || {};
  const count = day.count || 0;
  const total = day.total || 0;
  // A first catch can be worth more than its ball.
  const points = pointsFor(ball, count, total, date);
  if (isNew && points !== usualPoints) {
    await env.DB.prepare("UPDATE answers SET points = ? WHERE player = ? AND date = ? AND question = ?")
      .bind(points, player, date, key).run();
  }
  return json(200, { count, total, ball });
}

// ---------- Auth ----------

async function login(request, env) {
  if (!env.DEV_PASSWORD || !env.IP_SALT) return json(500, { error: "The server's secrets aren't set." });
  const network = networkOf(request);
  if (env.LOGIN_LIMITER && !(await env.LOGIN_LIMITER.limit({ key: network })).success) {
    return json(429, { error: "Too many tries. Wait a minute." });
  }
  const ipHash = await saltedHash(env, "login:" + network);
  const now = Date.now();
  const since = now - LOGIN_WINDOW_MS;
  const recent = await env.DB.prepare(
    "SELECT COUNT(*) AS total, COALESCE(SUM(ip_hash = ?), 0) AS mine FROM login_failures WHERE at > ?"
  ).bind(ipHash, since).first();
  if (recent.mine >= LOGIN_MAX_FAILURES || recent.total >= LOGIN_MAX_FAILURES_TOTAL) {
    return json(429, { error: "Too many wrong passwords. Try again in 15 minutes." });
  }

  const body = (await readJson(request)) || {};
  if (typeof body.password === "string" && (await safeEqual(body.password, env.DEV_PASSWORD))) {
    const expiresAt = now + TOKEN_TTL_MS;
    const token = expiresAt + "." + (await sign(env, String(expiresAt)));
    return json(200, { token, expiresAt: new Date(expiresAt).toISOString() });
  }
  await env.DB.batch([
    env.DB.prepare("INSERT INTO login_failures (ip_hash, at) VALUES (?, ?)").bind(ipHash, now),
    env.DB.prepare("DELETE FROM login_failures WHERE at <= ?").bind(since),
  ]);
  return json(401, { error: "Wrong password." });
}

async function isDev(request, env) {
  if (!env.DEV_PASSWORD) return false;
  const header = request.headers.get("Authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  const dot = token.indexOf(".");
  if (dot < 1) return false;
  const exp = token.slice(0, dot);
  if (!/^\d+$/.test(exp) || Number(exp) < Date.now()) return false;
  return safeEqual(token.slice(dot + 1), await sign(env, exp));
}

async function sign(env, message) {
  return hmac("qwillion-dev-token:" + env.DEV_PASSWORD, message);
}

// Hash for network addresses, keyed by its own secret (not the dev password).
async function saltedHash(env, message) {
  return hmac(env.IP_SALT, message);
}

const hmacKeys = new Map(); // secret -> CryptoKey

async function hmac(secret, message) {
  let key = hmacKeys.get(secret);
  if (!key) {
    key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    hmacKeys.set(secret, key);
  }
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// The caller's network: their IPv4 address, or the /64 block of an IPv6 one
// (a single home or phone usually gets a whole /64).
function networkOf(request) {
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  if (!ip.includes(":")) return ip;
  const [head, tail = ""] = ip.split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const full = [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t];
  return full.slice(0, 4).map((x) => parseInt(x || "0", 16).toString(16)).join(":") + "::/64";
}

// Constant-time compare: hash both sides so lengths match.
async function safeEqual(a, b) {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  return crypto.subtle.timingSafeEqual(ha, hb);
}

// ---------- Helpers ----------

// YYYY-MM-DD plus n days.
function addDays(date, n) {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// A real calendar date in YYYY-MM-DD (not 2026-12-00 or 2026-02-30).
function isRealDate(s) {
  if (typeof s !== "string" || !DATE_RE.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}

function releaseTz(env) {
  return env.RELEASE_TZ || "America/Chicago";
}

// Clocks in the release timezone. Making a formatter is slow, so they're kept.
const clocks = new Map();

function clock(env) {
  const timeZone = releaseTz(env);
  if (!clocks.has(timeZone)) {
    clocks.set(timeZone, {
      date: new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }),
      time: new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }),
    });
  }
  return clocks.get(timeZone);
}

// Today's date (YYYY-MM-DD) in the release timezone.
function releaseToday(env) {
  return clock(env).date.format(new Date());
}

// Whole seconds until midnight by the release timezone's clock, so the edge
// never hands out a daily past its day.
function secondsLeftToday(env) {
  const [h, m, s] = clock(env).time.format(new Date()).split(":").map(Number);
  return 86400 - (h * 3600 + m * 60 + s);
}

// Shape check only; the browser builder validates questions fully against the
// Pokemon data before it lets you publish.
function validateGame(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return "Body must be a JSON object.";
  if (!isRealDate(body.date)) return "date must be a real date, YYYY-MM-DD.";
  const qs = body.questions;
  if (!Array.isArray(qs) || qs.length !== GAME_LENGTH) return "questions must be a list of " + GAME_LENGTH + " specs.";
  for (let i = 0; i < qs.length; i++) {
    const q = qs[i];
    if (!q || typeof q !== "object" || !KNOWN_KINDS.has(q.kind)) return "Question " + (i + 1) + " has an unknown kind.";
  }
  return null;
}

// The body as JSON, or null. Stops reading past MAX_BODY bytes, even when the
// sender gives no Content-Length.
async function readJson(request) {
  if (Number(request.headers.get("Content-Length") || 0) > MAX_BODY || !request.body) return null;
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { bytes.set(c, at); at += c.byteLength; }
  try { return JSON.parse(new TextDecoder().decode(bytes)); } catch { return null; }
}

function json(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

// A reply that's the same for everyone (text: JSON), which the edge may hand
// out for edgeSeconds and a browser reuse for browserSeconds. Only for public
// data. Vary keeps apart what does differ: the CORS headers, which depend on
// Origin, and anything asked for with a dev token.
function shared(text, edgeSeconds, browserSeconds = 0) {
  return new Response(text, {
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=" + browserSeconds + ", s-maxage=" + edgeSeconds,
      Vary: "Origin, Authorization",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function allowedOrigins(env) {
  return (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
}

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  if (!origin || !allowedOrigins(env).includes(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    // X-Account-Token carries a player's sign-in (src/accounts.js). Dev
    // tokens go in Authorization, which stays off this list.
    "Access-Control-Allow-Headers": "Content-Type, X-Account-Token",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin, Authorization",
  };
}
