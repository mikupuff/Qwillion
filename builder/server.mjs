// Qwillion daily builder: a small server you run on your own computer.
//
//   node builder/server.mjs            publish to the API in builder/config.json
//   node builder/server.mjs --local    publish to the local Worker (npm run dev
//                                      in worker/, http://localhost:8787)
//
// Then open http://127.0.0.1:8790. Build tomorrow's game and press Publish:
// it's sent to the API, which keeps it hidden until midnight in its release
// timezone (RELEASE_TZ in worker/wrangler.toml).
//
// The dev password never reaches the browser. This server logs in to the API
// itself and forwards the builder's requests with the token. It only listens
// on 127.0.0.1 and only accepts requests from its own page.
//
// builder/config.json (gitignored), created on first run:
//   { "api": "https://qwillion-api.<you>.workers.dev", "password": "..." }
// QWILLION_API and QWILLION_DEV_PASSWORD override it. With --local, the
// password comes from worker/.dev.vars.

import { createServer } from "node:http";
import { readFileSync, writeFileSync, existsSync, statSync, createReadStream } from "node:fs";
import { join, dirname, extname, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const CONFIG_FILE = join(HERE, "config.json");
const PORT = Number(process.env.PORT) || 8790;
const HOST = "127.0.0.1";
const LOCAL = process.argv.includes("--local");

// ---------- Config ----------

function readDevVars() {
  const file = join(ROOT, "worker", ".dev.vars");
  if (!existsSync(file)) return "";
  const line = readFileSync(file, "utf8").split(/\r?\n/).find((l) => l.startsWith("DEV_PASSWORD="));
  return line ? line.slice("DEV_PASSWORD=".length).trim() : "";
}

function loadConfig() {
  if (LOCAL) {
    return { api: "http://localhost:8787", password: process.env.QWILLION_DEV_PASSWORD || readDevVars(), target: "local" };
  }
  let file = {};
  if (existsSync(CONFIG_FILE)) {
    try { file = JSON.parse(readFileSync(CONFIG_FILE, "utf8")); } catch (err) {
      console.error("builder/config.json isn't valid JSON: " + err.message);
      process.exit(1);
    }
  } else {
    writeFileSync(CONFIG_FILE, JSON.stringify({ api: "https://qwillion-api.REPLACE-ME.workers.dev", password: "" }, null, 2) + "\n");
    console.log("Created builder/config.json. Put the live API URL and dev password in it, then start again.");
    console.log("(Or run with --local to publish to the local Worker.)");
    process.exit(1);
  }
  const api = (process.env.QWILLION_API || file.api || "").replace(/\/+$/, "");
  const password = process.env.QWILLION_DEV_PASSWORD || file.password || "";
  if (!api || api.includes("REPLACE-ME")) {
    console.error("Set \"api\" in builder/config.json to the live Worker URL (or run with --local).");
    process.exit(1);
  }
  if (!password) {
    console.error("Set \"password\" in builder/config.json to the dev password (or run with --local).");
    process.exit(1);
  }
  return { api, password, target: "live" };
}

const config = loadConfig();
if (!config.password) {
  console.error("No DEV_PASSWORD in worker/.dev.vars. See worker/README.md.");
  process.exit(1);
}

// ---------- API session ----------

let token = null;
let tokenExpires = 0;

async function login() {
  const res = await fetch(config.api + "/api/dev/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password: config.password }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || "Login failed (HTTP " + res.status + ").");
  token = body.token;
  // Renew a bit before it actually runs out.
  tokenExpires = Date.parse(body.expiresAt) - 5 * 60 * 1000;
}

async function callApi(method, path, bodyText) {
  if (!token || Date.now() > tokenExpires) await login();
  const send = () => fetch(config.api + path, {
    method,
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
    body: bodyText || undefined,
  });
  let res = await send();
  if (res.status === 401) {
    await login();
    res = await send();
  }
  return res;
}

// ---------- HTTP ----------

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

// What the builder page may load from the repo. Everything else (dotfiles,
// worker/, this folder's config.json) is never served.
const STATIC_DIRS = ["css", "js", "data", "assets"];

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(payload));
}

function serveFile(res, file) {
  if (!existsSync(file) || !statSync(file).isFile()) return sendJson(res, 404, { error: "Not found." });
  res.writeHead(200, { "Content-Type": TYPES[extname(file)] || "application/octet-stream", "Cache-Control": "no-store" });
  createReadStream(file).pipe(res);
}

function staticPath(pathname) {
  if (pathname === "/") return join(HERE, "index.html");
  if (pathname === "/builder.js" || pathname === "/practice.js") return join(HERE, pathname.slice(1));
  const parts = pathname.split("/").filter(Boolean);
  if (!STATIC_DIRS.includes(parts[0]) || parts.some((p) => p.startsWith("."))) return null;
  const file = normalize(join(ROOT, ...parts));
  return file.startsWith(ROOT + sep) ? file : null;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > 64 * 1024) { reject(new Error("Body too large.")); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

const server = createServer(async (req, res) => {
  // Only this machine, by name: stops other sites reaching it through DNS tricks.
  const host = (req.headers.host || "").replace(/:\d+$/, "");
  if (host !== "127.0.0.1" && host !== "localhost") return sendJson(res, 403, { error: "Forbidden." });

  const url = new URL(req.url, "http://127.0.0.1");
  const path = url.pathname;

  if (!path.startsWith("/api/")) {
    if (req.method !== "GET") return sendJson(res, 405, { error: "Method not allowed." });
    const file = staticPath(decodeURIComponent(path));
    return file ? serveFile(res, file) : sendJson(res, 404, { error: "Not found." });
  }

  // The builder page sends this header; a page on another site can't without
  // a CORS preflight, which this server never approves.
  if (req.headers["x-qwillion-builder"] !== "1") return sendJson(res, 403, { error: "Forbidden." });

  try {
    if (path === "/api/builder/status") {
      await login();
      return sendJson(res, 200, { api: config.api, target: config.target });
    }
    const allowed =
      (path === "/api/daily" && (req.method === "GET" || req.method === "POST")) ||
      (/^\/api\/daily\/\d{4}-\d{2}-\d{2}$/.test(path) && (req.method === "GET" || req.method === "DELETE"));
    if (!allowed) return sendJson(res, 404, { error: "Not found." });

    const body = req.method === "POST" ? await readBody(req) : null;
    const upstream = await callApi(req.method, path, body);
    const text = await upstream.text();
    res.writeHead(upstream.status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(text);
  } catch (err) {
    sendJson(res, 502, { error: "Can't reach the API at " + config.api + ": " + err.message });
  }
});

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error("Port " + PORT + " is already in use. Is the builder already running? (Or set PORT=...)");
    process.exit(1);
  }
  throw err;
});

server.listen(PORT, HOST, () => {
  console.log("Qwillion builder: http://" + HOST + ":" + PORT);
  console.log("Publishing to " + config.api + " (" + config.target + ")");
});
