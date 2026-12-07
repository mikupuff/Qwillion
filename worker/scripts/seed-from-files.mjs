// Turns the old static dailies (../data/daily/<date>.json) into SQL that
// loads them into D1. Usage:
//   node scripts/seed-from-files.mjs > seed.sql
//   npx wrangler d1 execute qwillion --local  --file seed.sql
//   npx wrangler d1 execute qwillion --remote --file seed.sql
import { readdirSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "data", "daily");
const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const files = readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
for (const f of files) {
  const game = JSON.parse(readFileSync(join(dir, f), "utf8"));
  const date = f.slice(0, 10);
  console.log(
    "INSERT OR REPLACE INTO dailies (date, questions, published_at) VALUES (" +
      [q(date), q(JSON.stringify(game.questions)), q(game.publishedAt || new Date().toISOString())].join(", ") +
      ");"
  );
}
