// Qwillion API (Cloudflare Worker + D1).
//
//   POST   /api/dev/login          {"password"}            -> {"token", "expiresAt"}
//   GET    /api/daily                                       -> {"dates": [...], "today", "releaseTimeZone"}
//   GET    /api/daily/current                               -> {"date", "questions", "isToday", "today", "releaseTimeZone", "picks", "runs"} | 404
//   POST   /api/answers            {"date", "question": 0-5, "pokemonId", "player"} -> {"count", "total"}
//
// Player picks: every answer is stored (one per player per question per day)
// for future games. "picks" and "runs" cover only that day's daily: per
// question {pokemonId: times picked today}, and how many players finished
// all six today. The site decides how much they count towards scoring.
//   GET    /api/daily/YYYY-MM-DD                            -> {"date", "questions", "publishedAt"} | 404
//   POST   /api/daily              {"date", "questions"}    (dev token)
//   DELETE /api/daily/YYYY-MM-DD                            (dev token)
//
// Without a dev token, nothing dated after "today" is visible. "Today" is the
// date in RELEASE_TZ (wrangler.toml), so each daily goes live for everyone at
// once, at midnight there, and can't be played (or peeked at) before then.
//
// Dev tokens are only used by the local builder (builder/server.mjs), which
// logs in server-to-server; browsers on other sites can't send them (CORS
// doesn't allow the Authorization header).
//
// Dev tokens are stateless: "<expiry ms>.<HMAC-SHA256 of expiry>", keyed off
// DEV_PASSWORD, so changing the password logs everyone out.

import { isValidAnswer } from "./game.js";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const GAME_LENGTH = 6;
const KNOWN_KINDS = new Set(["stat", "region", "type-has", "type-exact", "stage", "no-evolve", "has-mega"]);
const MAX_BODY = 64 * 1024;
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 10;
// Most players one network address can answer as, per day. Generous, because
// a whole dorm or campus can share one address.
const MAX_PLAYERS_PER_IP_PER_DAY = 20;

export default {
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
    const today = releaseToday(env);
    const row = await env.DB.prepare("SELECT date, questions FROM dailies WHERE date <= ? ORDER BY date DESC LIMIT 1")
      .bind(today).first();
    if (!row) return json(404, { error: "No daily published." });
    const questions = JSON.parse(row.questions);
    const { picks, runs } = await dayPicks(env, row.date, questions);
    return json(200, { date: row.date, questions, isToday: row.date === today, today, releaseTimeZone: releaseTz(env), picks, runs });
  }

  if (path === "/api/answers" && method === "POST") return recordAnswer(request, env);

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
    return json(200, { ok: true, date: body.date, publishedAt });
  }

  const m = path.match(/^\/api\/daily\/(\d{4}-\d{2}-\d{2})$/);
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

// One day's answers: for each question {pokemonId: times picked that day},
// and runs = players who answered every question that day.
async function dayPicks(env, date, questions) {
  const keys = questions.map(questionKey);
  const [counts, finished] = await env.DB.batch([
    env.DB.prepare("SELECT question, pokemon_id, COUNT(*) AS n FROM answers WHERE date = ? GROUP BY question, pokemon_id")
      .bind(date),
    env.DB.prepare("SELECT COUNT(*) AS n FROM (SELECT player FROM answers WHERE date = ? GROUP BY player HAVING COUNT(*) >= ?)")
      .bind(date, new Set(keys).size),
  ]);
  const byKey = {};
  for (const r of counts.results) (byKey[r.question] ||= {})[r.pokemon_id] = r.n;
  return { picks: keys.map((k) => byKey[k] || {}), runs: finished.results[0].n };
}

async function recordAnswer(request, env) {
  const body = (await readJson(request)) || {};
  const { date, question, pokemonId, player } = body;
  if (typeof date !== "string" || !DATE_RE.test(date) || date > releaseToday(env) ||
      !Number.isInteger(question) || question < 0 || question >= GAME_LENGTH ||
      !Number.isInteger(pokemonId) || pokemonId < 1 || pokemonId > 20000 ||
      typeof player !== "string" || !/^[a-z0-9-]{16,40}$/i.test(player)) {
    return json(400, { error: "Bad answer." });
  }
  const row = await env.DB.prepare("SELECT questions FROM dailies WHERE date = ?").bind(date).first();
  if (!row) return json(404, { error: "No daily for that date." });
  const spec = JSON.parse(row.questions)[question];
  const key = questionKey(spec);

  // Only real answers count: the Pokemon has to fit the question, under the
  // same rules the game uses, and not be one this player already used today.
  if (!isValidAnswer(spec, key, pokemonId)) return json(400, { error: "Not a valid answer to that question." });
  const reused = await env.DB.prepare("SELECT 1 FROM answers WHERE player = ? AND date = ? AND pokemon_id = ? AND question != ?")
    .bind(player, date, pokemonId, key).first();
  if (reused) return json(400, { error: "Already used that Pokemon today." });

  // Cap how many player ids one network address can answer as each day.
  const ipHash = await sign(env, "ip:" + date + ":" + (request.headers.get("CF-Connecting-IP") || "local"));
  const known = await env.DB.prepare("SELECT 1 FROM ip_players WHERE date = ? AND ip_hash = ? AND player = ?")
    .bind(date, ipHash, player).first();
  if (!known) {
    const seen = await env.DB.prepare("SELECT COUNT(*) AS n FROM ip_players WHERE date = ? AND ip_hash = ?")
      .bind(date, ipHash).first();
    if (seen.n >= MAX_PLAYERS_PER_IP_PER_DAY) return json(429, { error: "Too many players from this network today." });
    await env.DB.prepare("INSERT OR IGNORE INTO ip_players (date, ip_hash, player) VALUES (?, ?, ?)")
      .bind(date, ipHash, player).run();
  }

  // Stored for good in answers (per player, per day). The all-time totals in
  // picks only move if the answer was new: changes() is 0 when the INSERT OR
  // IGNORE before it was ignored. The reply is that day's numbers.
  const add = env.DB.prepare(
    "INSERT INTO picks (question, pokemon_id, count) SELECT ?1, ?2, 1 WHERE changes() > 0 " +
      "ON CONFLICT(question, pokemon_id) DO UPDATE SET count = count + 1"
  );
  const results = await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO answers (player, date, question, pokemon_id) VALUES (?, ?, ?, ?)")
      .bind(player, date, key, pokemonId),
    add.bind(key, pokemonId),
    add.bind(key, 0),
    env.DB.prepare("SELECT SUM(pokemon_id = ?3) AS count, COUNT(*) AS total FROM answers WHERE date = ?1 AND question = ?2")
      .bind(date, key, pokemonId),
  ]);
  const day = results[3].results[0];
  return json(200, { count: day.count || 0, total: day.total || 0 });
}

// ---------- Auth ----------

async function login(request, env) {
  if (!env.DEV_PASSWORD) return json(500, { error: "DEV_PASSWORD isn't set on the server." });
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  const now = Date.now();
  const since = now - LOGIN_WINDOW_MS;
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM login_failures WHERE ip = ? AND at > ?")
    .bind(ip, since).first();
  if (recent.n >= LOGIN_MAX_FAILURES) return json(429, { error: "Too many wrong passwords. Try again in 15 minutes." });

  const body = (await readJson(request)) || {};
  if (typeof body.password === "string" && (await safeEqual(body.password, env.DEV_PASSWORD))) {
    const expiresAt = now + TOKEN_TTL_MS;
    const token = expiresAt + "." + (await sign(env, String(expiresAt)));
    return json(200, { token, expiresAt: new Date(expiresAt).toISOString() });
  }
  await env.DB.batch([
    env.DB.prepare("INSERT INTO login_failures (ip, at) VALUES (?, ?)").bind(ip, now),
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
  if (typeof body.date !== "string" || !DATE_RE.test(body.date)) return "date must be YYYY-MM-DD.";
  const qs = body.questions;
  if (!Array.isArray(qs) || qs.length !== GAME_LENGTH) return "questions must be a list of " + GAME_LENGTH + " specs.";
  for (let i = 0; i < qs.length; i++) {
    const q = qs[i];
    if (!q || typeof q !== "object" || !KNOWN_KINDS.has(q.kind)) return "Question " + (i + 1) + " has an unknown kind.";
  }
  return null;
}

async function readJson(request) {
  const len = Number(request.headers.get("Content-Length") || 0);
  if (len > MAX_BODY) return null;
  const text = await request.text();
  if (!text || text.length > MAX_BODY) return null;
  try { return JSON.parse(text); } catch { return null; }
}

function json(status, payload) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  const allowed = (env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}
