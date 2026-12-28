// Player accounts. Sign-in itself is Firebase Auth (Google):
// the browser sends its Firebase ID token in the X-Account-Token
// header, and this file checks it against Google's public keys. Nothing else
// from Firebase is used, and no email addresses are stored.
//
//   POST   /api/me/link   {"player"}            -> {account, days}  (makes the account on first sign-in)
//   GET    /api/me                               -> {account, days} | 404
//   POST   /api/me        {"name"?, "avatarId"?, "avatarShiny"?} -> {account}
//   POST   /api/me/days   {"date", "catches"}   -> {ok}
//   DELETE /api/me                               -> {ok}
//
// An account owns one player id (the random id answers are stored under).
// On first sign-in it takes the browser's own id, so everything already
// played on that device becomes the account's; if another account already
// owns that id, it gets a fresh one. Days are the catches the browser saves
// for each daily, so a team, streak and history show on any device.

const JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const PLAYER_RE = /^[a-z0-9-]{16,40}$/i;
const NAME_RE = /^[\p{L}\p{N} _.'-]{1,20}$/u;
const MAX_CATCHES = 6;

export function isAccountPath(path) {
  return path === "/api/me" || path.startsWith("/api/me/");
}

export async function handleAccount(request, env, path, h) {
  const uid = await accountUid(request, env);
  if (!uid) return h.json(401, { error: "Sign in again." });
  const method = request.method;

  if (env.ANSWER_LIMITER && !(await env.ANSWER_LIMITER.limit({ key: "acct:" + uid })).success) {
    return h.json(429, { error: "Slow down." });
  }

  if (path === "/api/me/link" && method === "POST") {
    const body = (await h.readJson(request)) || {};
    let account = await getAccount(env, uid);
    if (!account) {
      let player = typeof body.player === "string" && PLAYER_RE.test(body.player) ? body.player : null;
      if (player && (await env.DB.prepare("SELECT 1 FROM accounts WHERE player = ?").bind(player).first())) player = null;
      if (!player) player = randomPlayerId();
      await env.DB.prepare("INSERT OR IGNORE INTO accounts (uid, player, created_at) VALUES (?, ?, ?)")
        .bind(uid, player, new Date().toISOString()).run();
      account = await getAccount(env, uid);
    }
    return h.json(200, { account: publicAccount(account), days: await getDays(env, uid) });
  }

  if (path === "/api/me" && method === "GET") {
    const [account, days] = await Promise.all([getAccount(env, uid), getDays(env, uid)]);
    if (!account) return h.json(404, { error: "No account yet." });
    return h.json(200, { account: publicAccount(account), days });
  }

  if (path === "/api/me" && method === "POST") {
    const body = (await h.readJson(request)) || {};
    const sets = [];
    const binds = [];
    if ("name" in body) {
      const name = typeof body.name === "string" ? body.name.trim().replace(/\s+/g, " ") : "";
      if (name && !NAME_RE.test(name)) return h.json(400, { error: "Names are up to 20 letters, numbers, spaces and . _ ' -" });
      sets.push("name = ?");
      binds.push(name || null);
    }
    if ("avatarId" in body) {
      const id = body.avatarId;
      if (id !== null && !(Number.isInteger(id) && id >= 1 && id <= 20000)) return h.json(400, { error: "Bad avatar." });
      if ("avatarShiny" in body && typeof body.avatarShiny !== "boolean") return h.json(400, { error: "Bad avatar." });
      sets.push("avatar_id = ?", "avatar_shiny = ?");
      binds.push(id, id !== null && body.avatarShiny === true ? 1 : 0);
    }
    if (sets.length) {
      await env.DB.prepare("UPDATE accounts SET " + sets.join(", ") + " WHERE uid = ?").bind(...binds, uid).run();
    }
    const account = await getAccount(env, uid);
    if (!account) return h.json(404, { error: "No account yet." });
    return h.json(200, { account: publicAccount(account) });
  }

  if (path === "/api/me/days" && method === "POST") {
    const body = (await h.readJson(request)) || {};
    const catches = cleanCatches(body.catches);
    if (!h.isRealDate(body.date) || body.date > h.releaseToday(env) || !catches) return h.json(400, { error: "Bad day." });
    if (!(await h.dailyRow(env, body.date))) return h.json(404, { error: "No daily for that date." });
    // A day only ever grows: a device with fewer catches saved can't undo
    // catches made on another.
    const [account] = await env.DB.batch([env.DB.prepare("SELECT 1 FROM accounts WHERE uid = ?").bind(uid), env.DB.prepare(
      "INSERT INTO account_days (uid, date, catches) SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM accounts WHERE uid = ?1) " +
        "ON CONFLICT(uid, date) DO UPDATE SET catches = excluded.catches " +
        "WHERE json_array_length(excluded.catches) > json_array_length(account_days.catches)"
    ).bind(uid, body.date, JSON.stringify(catches))]);
    if (!account.results.length) return h.json(404, { error: "No account yet." });
    return h.json(200, { ok: true });
  }

  if (path === "/api/me" && method === "DELETE") {
    // The account and its saved days go; the answers it gave stay, under a
    // player id nothing links to anyone any more.
    await env.DB.batch([
      env.DB.prepare("DELETE FROM account_days WHERE uid = ?").bind(uid),
      env.DB.prepare("DELETE FROM accounts WHERE uid = ?").bind(uid),
    ]);
    return h.json(200, { ok: true });
  }

  return h.json(404, { error: "Not found." });
}

async function getAccount(env, uid) {
  return env.DB.prepare("SELECT uid, player, name, avatar_id, avatar_shiny, created_at FROM accounts WHERE uid = ?").bind(uid).first();
}

async function getDays(env, uid) {
  const rows = await env.DB.prepare("SELECT date, catches FROM account_days WHERE uid = ? ORDER BY date").bind(uid).all();
  return rows.results.map((r) => ({ date: r.date, catches: JSON.parse(r.catches) }));
}

function publicAccount(a) {
  return { player: a.player, name: a.name, avatarId: a.avatar_id, avatarShiny: !!a.avatar_shiny, createdAt: a.created_at };
}

function randomPlayerId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
}

// The catches a browser saved for a daily (see saveCatch in
// js/run-quiz-ui.js), keeping only the fields it writes. null if malformed.
function cleanCatches(list) {
  if (!Array.isArray(list) || list.length < 1 || list.length > MAX_CATCHES) return null;
  const out = [];
  for (const c of list) {
    if (!c || typeof c !== "object") return null;
    // Easy mode (a run with it on stays out of the score curve on any device).
    const easy = c.easy === true ? { easy: true } : {};
    if (c.miss === true) { out.push({ miss: true, ...easy }); continue; } // ran out of time
    if (!Number.isInteger(c.id) || c.id < 1 || c.id > 20000) return null;
    if (typeof c.tierKey !== "string" || !/^[a-z]{1,20}$/i.test(c.tierKey)) return null;
    if (c.detail != null && (typeof c.detail !== "string" || c.detail.length > 300)) return null;
    const clean = { id: c.id, tierKey: c.tierKey, ...easy };
    if (c.detail) clean.detail = c.detail;
    if (c.firstCatch === true) clean.firstCatch = true;
    if (c.shiny === true) clean.shiny = true;
    out.push(clean);
  }
  return out;
}

// ---------- Firebase ID tokens ----------

// The signed-in user's Firebase uid, or null if there's no token or it
// doesn't check out.
async function accountUid(request, env) {
  const token = request.headers.get("X-Account-Token") || "";
  if (!env.FIREBASE_PROJECT_ID || !token) return null;
  try {
    return await verifyIdToken(token, env);
  } catch (err) {
    console.warn("account token rejected:", err.message);
    return null;
  }
}

// Checks a Firebase ID token the way Firebase's own server libraries do: an
// RS256 signature from one of Google's current keys, for this project,
// unexpired. With FIREBASE_AUTH_EMULATOR = "true" (only ever in a local
// .dev.vars), unsigned tokens from the Auth emulator are accepted too.
async function verifyIdToken(token, env) {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("not a JWT");
  const header = JSON.parse(b64urlText(parts[0]));
  const payload = JSON.parse(b64urlText(parts[1]));
  const project = env.FIREBASE_PROJECT_ID;
  const now = Math.floor(Date.now() / 1000);

  if (header.alg === "none" && env.FIREBASE_AUTH_EMULATOR === "true") {
    // emulator token: no signature to check
  } else {
    if (header.alg !== "RS256" || typeof header.kid !== "string") throw new Error("bad header");
    const key = await googleKey(header.kid);
    if (!key) throw new Error("unknown key");
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlBytes(parts[2]),
      new TextEncoder().encode(parts[0] + "." + parts[1]));
    if (!ok) throw new Error("bad signature");
  }
  if (payload.aud !== project || payload.iss !== "https://securetoken.google.com/" + project) throw new Error("wrong project");
  if (typeof payload.exp !== "number" || payload.exp <= now) throw new Error("expired");
  if (typeof payload.iat !== "number" || payload.iat > now + 300) throw new Error("issued in the future");
  if (typeof payload.sub !== "string" || !payload.sub || payload.sub.length > 128) throw new Error("no subject");
  return payload.sub;
}

// Google's signing keys, kept for as long as Google says they're good.
let keyCache = { until: 0, keys: new Map() };

async function googleKey(kid) {
  const now = Date.now();
  // A kid we don't know may be a newly rotated key: refetch, but at most
  // once a minute.
  if (now >= keyCache.until || (!keyCache.keys.has(kid) && now - (keyCache.fetchedAt || 0) > 60 * 1000)) await loadKeys();
  return keyCache.keys.get(kid) || null;
}

async function loadKeys() {
  const res = await fetch(JWKS_URL);
  if (!res.ok) throw new Error("couldn't fetch Google's keys");
  const maxAge = Number((/max-age=(\d+)/.exec(res.headers.get("Cache-Control") || "") || [])[1] || 3600);
  const { keys } = await res.json();
  const map = new Map();
  for (const jwk of keys) {
    map.set(jwk.kid, await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]));
  }
  keyCache = { until: Date.now() + maxAge * 1000, keys: map, fetchedAt: Date.now() };
}

function b64urlBytes(s) {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function b64urlText(s) {
  return new TextDecoder().decode(b64urlBytes(s));
}
