// Qwillion API (Cloudflare Worker + D1).
//
//   POST   /api/dev/login          {"password"}            -> {"token", "expiresAt"}
//   GET    /api/daily                                       -> {"dates": [...], "today", "releaseTimeZone"}
//   GET    /api/daily/current                               -> {"date", "questions", "isToday", "today", "releaseTimeZone", "picks", "runs", "allTime"} | 404
//   POST   /api/answers            {"date", "question": 0-5, "pokemonId", "player"} -> {"count", "total"}
//
// Player picks: every answer is stored (one per player per question per day)
// for future games. "picks" and "runs" cover only that day's daily: per
// question {pokemonId: times picked today}, and how many players finished
// all six today. "allTime" is how often each Pokemon gets picked when it
// could be, from every day before today: {answers, rates: {pokemonId:
// [obscurity, expected picks]}}. The site decides how much they all count.
//   GET    /api/daily/YYYY-MM-DD                            -> {"date", "questions", "publishedAt"} | 404
//   POST   /api/daily              {"date", "questions"}    (dev token)
//   DELETE /api/daily/YYYY-MM-DD                            (dev token)
//   GET    /api/daily/YYYY-MM-DD/answers                    (dev token) -> {"date", "questions", "picks", "runs", "today"}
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

import { isValidAnswer, emptyTotals, addToTotals, ratesFromTotals } from "./game.js";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const GAME_LENGTH = 6;
const KNOWN_KINDS = new Set(["stat", "region", "type-has", "type-exact", "stage", "no-evolve", "has-mega",
  "bst", "top-stat", "type-region", "type-stat", "size", "ability", "category", "trainer",
  "stat-compare", "letter", "color", "move"]);
const MAX_BODY = 64 * 1024;
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 10;
// Most players one network address can answer as, per day. Generous, because
// a whole dorm or campus can share one address.
const MAX_PLAYERS_PER_IP_PER_DAY = 20;
// Wrong dev passwords from everywhere combined, per LOGIN_WINDOW_MS, before
// logins pause (backs up the per-network limit against address rotation).
const LOGIN_MAX_FAILURES_TOTAL = 50;
// How long a worker instance reuses /api/daily/current before asking D1 again.
const CURRENT_CACHE_MS = 30 * 1000;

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

  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) {
      // Locally the Worker serves the site too; anything else is a 404.
      return env.ASSETS ? env.ASSETS.fetch(request) : new Response("Not found", { status: 404 });
    }
    const cors = corsHeaders(request, env);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    let res;
    try {
      res = await route(request, env, url);
    } catch (err) {
      console.error(err);
      res = json(500, { error: "Server error." });
    }
    for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
    return res;
  },
};

async function route(request, env, url) {
  const path = url.pathname;
  const method = request.method;

  if (method === "POST") {
    // Browsers can only send JSON cross-site after a CORS preflight, which
    // only allowed origins pass; and a browser POST from any other origin is
    // refused outright.
    if (!(request.headers.get("Content-Type") || "").toLowerCase().startsWith("application/json")) {
      return json(415, { error: "Send JSON." });
    }
    const origin = request.headers.get("Origin");
    if (origin && origin !== url.origin && !allowedOrigins(env).includes(origin)) {
      return json(403, { error: "Origin not allowed." });
    }
  }

  if (path === "/api/dev/login" && method === "POST") return login(request, env);

  // A token that's sent but expired or wrong is an error, not an anonymous
  // request, so the builder notices and asks to unlock again.
  if (request.headers.has("Authorization") && !(await isDev(request, env))) {
    return json(401, { error: "Dev session expired." });
  }

  if (path === "/api/daily" && method === "GET") {
    const dev = await isDev(request, env);
    const rows = dev
      ? await env.DB.prepare("SELECT date FROM dailies ORDER BY date").all()
      : await env.DB.prepare("SELECT date FROM dailies WHERE date <= ? ORDER BY date").bind(releaseToday(env)).all();
    return json(200, { dates: rows.results.map((r) => r.date), today: releaseToday(env), releaseTimeZone: releaseTz(env) });
  }

  if (path === "/api/daily/current" && method === "GET") {
    // Today's daily (release timezone), else the newest one before it. The
    // player's own clock doesn't matter, so a wrong clock can't unlock one early.
    // Each worker instance reuses the answer for CURRENT_CACHE_MS.
    const today = releaseToday(env);
    if (currentCache && currentCache.today === today && Date.now() - currentCache.at < CURRENT_CACHE_MS) {
      return json(200, currentCache.body);
    }
    const row = await env.DB.prepare("SELECT date, questions FROM dailies WHERE date <= ? ORDER BY date DESC LIMIT 1")
      .bind(today).first();
    if (!row) return json(404, { error: "No daily published." });
    const questions = JSON.parse(row.questions);
    const [{ picks, runs }, allTime] = await Promise.all([dayPicks(env, row.date, questions), allTimePicks(env, today)]);
    const body = { date: row.date, questions, isToday: row.date === today, today, releaseTimeZone: releaseTz(env), picks, runs, allTime };
    currentCache = { today, at: Date.now(), body };
    return json(200, body);
  }

  if (path === "/api/answers" && method === "POST") return recordAnswer(request, env);

  if (path === "/api/daily" && method === "POST") {
    if (!(await isDev(request, env))) return json(401, { error: "Not logged in to dev mode." });
    const body = await readJson(request);
    const error = validateGame(body);
    if (error) return json(400, { error });
    currentCache = null;
    const publishedAt = new Date().toISOString();
    await env.DB.prepare(
      "INSERT INTO dailies (date, questions, published_at) VALUES (?1, ?2, ?3) " +
        "ON CONFLICT(date) DO UPDATE SET questions = excluded.questions, published_at = excluded.published_at"
    ).bind(body.date, JSON.stringify(body.questions), publishedAt).run();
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

  const m = path.match(/^\/api\/daily\/(\d{4}-\d{2}-\d{2})$/);
  if (m && !isRealDate(m[1])) return json(404, { error: "No daily for that date." });
  if (m && method === "GET") {
    const date = m[1];
    if (date > releaseToday(env) && !(await isDev(request, env))) return json(404, { error: "No daily for that date." });
    const row = await env.DB.prepare("SELECT date, questions, published_at FROM dailies WHERE date = ?").bind(date).first();
    if (!row) return json(404, { error: "No daily for that date." });
    return json(200, { date: row.date, questions: JSON.parse(row.questions), publishedAt: row.published_at });
  }
  if (m && method === "DELETE") {
    if (!(await isDev(request, env))) return json(401, { error: "Not logged in to dev mode." });
    await env.DB.prepare("DELETE FROM dailies WHERE date = ?").bind(m[1]).run();
    currentCache = null;
    return json(200, { ok: true });
  }

  return json(404, { error: "Not found." });
}

// ---------- Player picks ----------

// The same question always gets the same key, whatever order its fields or
// types were saved in.
function questionKey(spec) {
  const out = {};
  for (const k of Object.keys(spec).sort()) out[k] = Array.isArray(spec[k]) ? [...spec[k]].sort() : spec[k];
  return JSON.stringify(out);
}

let currentCache = null;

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

async function recordAnswer(request, env) {
  if (!env.IP_SALT) return json(503, { error: "Answers aren't being recorded right now." });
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
      typeof player !== "string" || !/^[a-z0-9-]{16,40}$/i.test(player)) {
    return json(400, { error: "Bad answer." });
  }
  const row = await env.DB.prepare("SELECT questions FROM dailies WHERE date = ?").bind(date).first();
  if (!row) return json(404, { error: "No daily for that date." });
  const questions = JSON.parse(row.questions);
  const spec = questions[question];
  const key = questionKey(spec);

  // Only real answers count: the Pokemon has to fit the question, under the
  // same rules the game uses, and not be one this player already used today.
  if (!isValidAnswer(key, pokemonId)) return json(400, { error: "Not a valid answer to that question." });
  const reused = await env.DB.prepare("SELECT 1 FROM answers WHERE player = ? AND date = ? AND pokemon_id = ? AND question != ?")
    .bind(player, date, pokemonId, key).first();
  if (reused) return json(400, { error: "Already used that Pokemon today." });

  // Cap how many player ids one network can answer as each day.
  const ipHash = await saltedHash(env, "ip:" + date + ":" + network);
  const known = await env.DB.prepare("SELECT 1 FROM ip_players WHERE date = ? AND ip_hash = ? AND player = ?")
    .bind(date, ipHash, player).first();
  if (!known) {
    const seen = await env.DB.prepare("SELECT COUNT(*) AS n FROM ip_players WHERE date = ? AND ip_hash = ?")
      .bind(date, ipHash).first();
    if (seen.n >= MAX_PLAYERS_PER_IP_PER_DAY) return json(429, { error: "Too many players from this network today." });
    await env.DB.prepare("INSERT OR IGNORE INTO ip_players (date, ip_hash, player) VALUES (?, ?, ?)")
      .bind(date, ipHash, player).run();
  }

  // Stored for good in answers (per player, per day). The running totals only
  // move if the answer was new: each step runs only if the one before it
  // changed a row (changes() is 0 when the INSERT OR IGNORE was ignored).
  // day_stats: the day's counts, one JSON row per day,
  // {questionKey: {pokemonId: count, "0": total}}; countPath and totalPath
  // are the JSON paths to this answer's count and the question's total.
  // day_runs: bumped when this answer completes the player's six.
  // (The older picks and day_picks tables are no longer written; answers can
  // rebuild them.)
  const countPath = "$." + JSON.stringify(key) + "." + JSON.stringify(String(pokemonId));
  const totalPath = "$." + JSON.stringify(key) + '."0"';
  const results = await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO answers (player, date, question, pokemon_id) VALUES (?, ?, ?, ?)")
      .bind(player, date, key, pokemonId),
    env.DB.prepare(
      "INSERT INTO day_stats (date, picks) SELECT ?1, json_set('{}', ?2, 1, ?3, 1) WHERE changes() > 0 " +
        "ON CONFLICT DO UPDATE SET picks = json_set(picks, ?2, COALESCE(json_extract(picks, ?2), 0) + 1, " +
        "?3, COALESCE(json_extract(picks, ?3), 0) + 1)"
    ).bind(date, countPath, totalPath),
    env.DB.prepare(
      "INSERT INTO day_runs (date, runs) SELECT ?1, 1 WHERE changes() > 0 AND " +
        "(SELECT COUNT(*) FROM answers WHERE player = ?2 AND date = ?1) = ?3 " +
        "ON CONFLICT DO UPDATE SET runs = runs + 1"
    ).bind(date, player, new Set(questions.map(questionKey)).size),
    env.DB.prepare("SELECT json_extract(picks, ?2) AS count, json_extract(picks, ?3) AS total FROM day_stats WHERE date = ?1")
      .bind(date, countPath, totalPath),
  ]);
  const day = results[3].results[0] || {};
  return json(200, { count: day.count || 0, total: day.total || 0 });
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

async function hmacKey(env) {
  const raw = new TextEncoder().encode("qwillion-dev-token:" + env.DEV_PASSWORD);
  return crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}

async function sign(env, message) {
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(env), new TextEncoder().encode(message));
  return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// Hash for network addresses, keyed by its own secret (not the dev password).
async function saltedHash(env, message) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.IP_SALT), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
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

// Today's date (YYYY-MM-DD) in the release timezone.
function releaseToday(env) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: releaseTz(env), year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date());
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
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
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
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}
