// Builds data/pokemon-extra.js from PokeAPI's CSV tables: height, weight,
// abilities and a few yes/no facts for every Pokemon in data/pokemon-stats.js.
//
//   node builder/build-extra-data.mjs <folder with PokeAPI csv files>
//
// The CSVs come from https://github.com/PokeAPI/pokeapi/tree/master/data/v2/csv
// (pokemon, pokemon_species, pokemon_abilities, pokemon_abilities_past, abilities, ability_names,
// pokemon_colors, pokemon_moves, move_names,
// pokemon_evolution, evolution_triggers, items, pokemon_forms).
//
// Facts ("c" in the output), per Pokemon:
//   legendary, mythical               from the species
//   genderless, male-only, female-only from the species' gender rate
//   gmax                               has a Gigantamax form
//   baby                               a baby Pokemon (Pichu, Togepi, ...)
//   evolves-stone / -trade / -friendship  this Pokemon evolves into something
//     by an evolution stone, by trading, or by friendship (or affection).
// Alternate forms share their species' facts, except evolution: regional
// forms often evolve differently, so those are set by hand in EVOLUTION_BY_HAND.
//
// Abilities ("a") are current ones plus past ones; "old" lists which of them
// are past only (Gengar's Levitate), for Pokemon that have any.

import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..");
const CSV_DIR = process.argv[2];
if (!CSV_DIR) {
  console.error("Usage: node builder/build-extra-data.mjs <folder with PokeAPI csv files>");
  process.exit(1);
}

// Evolution methods for Pokemon whose regional forms evolve differently from
// the original, by game id (see data/pokemon-stats.js). These replace what the
// CSVs say for that Pokemon.
const EVOLUTION_BY_HAND = {
  27: [],                    // Sandshrew: level 22
  10101: ["stone"],          // Alolan Sandshrew: Ice Stone
  37: ["stone"],             // Vulpix: Fire Stone
  10103: ["stone"],          // Alolan Vulpix: Ice Stone
  52: [],                    // Meowth: level 28
  10107: ["friendship"],     // Alolan Meowth: friendship
  10161: [],                 // Galarian Meowth: level 28
  58: ["stone"],             // Growlithe: Fire Stone
  10229: ["stone"],          // Hisuian Growlithe: Fire Stone
  79: ["trade"],             // Slowpoke: Slowbro by level, Slowking by trading with a King's Rock
  10164: [],                 // Galarian Slowpoke: Galarica items, not stones
  75: ["trade"],             // Graveler: trade
  10110: ["trade"],          // Alolan Graveler: trade
  100: [],                   // Voltorb: level 30
  10231: ["stone"],          // Hisuian Voltorb: Leaf Stone
  554: [],                   // Darumaka: level 35
  10176: ["stone"],          // Galarian Darumaka: Ice Stone
};

// Abilities PokeAPI only lists on a separate form that isn't in our data.
const EXTRA_ABILITIES = {
  718: [211],                // Zygarde: Power Construct
  10181: [211],              // 10% Zygarde: Power Construct
};

// The ten evolution stones (not the Oval Stone, which is held, or other items).
const STONES = new Set(["fire-stone", "water-stone", "thunder-stone", "leaf-stone", "moon-stone", "sun-stone",
  "shiny-stone", "dusk-stone", "dawn-stone", "ice-stone"]);

// Species whose males and females are separate entries (Meowstic, Indeedee,
// Basculegion, Oinkologne) get no gender facts: "Oinkologne" alone could be either.
const SPLIT_GENDER_WORDS = ["male", "female"];

function readCsv(name) {
  const text = readFileSync(join(CSV_DIR, name + ".csv"), "utf8").replace(/^﻿/, "");
  const lines = text.split(/\r?\n/).filter(Boolean);
  const head = lines[0].split(",");
  return lines.slice(1).map((line) => {
    // Quoted fields with commas only appear in names; split carefully.
    const cells = [];
    let cur = "", quoted = false;
    for (const ch of line) {
      if (ch === '"') quoted = !quoted;
      else if (ch === "," && !quoted) { cells.push(cur); cur = ""; }
      else cur += ch;
    }
    cells.push(cur);
    const row = {};
    head.forEach((h, i) => { row[h] = cells[i] ?? ""; });
    return row;
  });
}

globalThis.window = globalThis;
await import(new URL("file:///" + join(ROOT, "data", "pokemon-stats.js").replace(/\\/g, "/")).href);
const ours = window.QWILLION_POKEMON_STATS.pokemon;

const pokemon = new Map(readCsv("pokemon").map((r) => [Number(r.id), r]));
const species = new Map(readCsv("pokemon_species").map((r) => [Number(r.id), r]));
const triggers = new Map(readCsv("evolution_triggers").map((r) => [Number(r.id), r.identifier]));
const items = new Map(readCsv("items").map((r) => [Number(r.id), r.identifier]));
const mainSeries = new Set(readCsv("abilities").filter((r) => r.is_main_series === "1").map((r) => Number(r.id)));
const abilityNames = {};
for (const r of readCsv("ability_names")) {
  const id = Number(r.ability_id);
  if (r.local_language_id === "9" && mainSeries.has(id)) abilityNames[id] = r.name;
}
// Current abilities, plus ones a Pokemon used to have in older games
// (Gengar's Levitate before Gen 7).
const abilitiesOf = new Map();
const currentOf = new Map();
const currentRows = readCsv("pokemon_abilities");
for (const r of currentRows) {
  const id = Number(r.pokemon_id);
  if (!currentOf.has(id)) currentOf.set(id, new Set());
  currentOf.get(id).add(Number(r.ability_id));
}
for (const r of [...currentRows, ...readCsv("pokemon_abilities_past")]) {
  const id = Number(r.pokemon_id), a = Number(r.ability_id);
  if (!abilityNames[a]) continue;
  if (!abilitiesOf.has(id)) abilitiesOf.set(id, []);
  if (!abilitiesOf.get(id).includes(a)) abilitiesOf.get(id).push(a);
}

// Evolution methods by pre-evolution species.
const evoBySpecies = new Map();
for (const r of readCsv("pokemon_evolution")) {
  const to = species.get(Number(r.evolved_species_id));
  const from = Number(to.evolves_from_species_id);
  if (!from) continue;
  const trigger = triggers.get(Number(r.evolution_trigger_id));
  const methods = [];
  if (trigger === "trade") methods.push("trade");
  if (trigger === "use-item" && STONES.has(items.get(Number(r.trigger_item_id)))) methods.push("stone");
  if (r.minimum_happiness || r.minimum_affection) methods.push("friendship");
  if (!evoBySpecies.has(from)) evoBySpecies.set(from, new Set());
  methods.forEach((m) => evoBySpecies.get(from).add(m));
}

// Gigantamax: "<name>-gmax" belongs to the Pokemon named "<name>".
const idByIdentifier = new Map([...pokemon.values()].map((r) => [r.identifier, Number(r.id)]));
const gmax = new Set();
for (const r of pokemon.values()) {
  if (!r.identifier.endsWith("-gmax")) continue;
  const base = idByIdentifier.get(r.identifier.slice(0, -5));
  if (base) gmax.add(base);
  else console.warn("No base Pokemon for " + r.identifier);
}

const colors = new Map(readCsv("pokemon_colors").map((r) => [Number(r.id), r.identifier]));

const out = {};
const usedAbilities = new Set();
for (const p of ours) {
  const row = pokemon.get(p.id);
  if (!row) throw new Error("PokeAPI has no Pokemon " + p.id + " (" + p.name + ")");
  const speciesId = Number(row.species_id);
  const sp = species.get(speciesId);
  const facts = [];
  if (sp.is_legendary === "1") facts.push("legendary");
  if (sp.is_mythical === "1") facts.push("mythical");
  const splitGender = (p.formWords || []).some((w) => SPLIT_GENDER_WORDS.includes(w));
  if (sp.gender_rate === "-1") facts.push("genderless");
  if (sp.gender_rate === "0" && !splitGender) facts.push("male-only");
  if (sp.gender_rate === "8" && !splitGender) facts.push("female-only");
  if (gmax.has(p.id)) facts.push("gmax");
  if (sp.is_baby === "1") facts.push("baby");
  const evo = EVOLUTION_BY_HAND[p.id] || (p.region ? [] : [...(evoBySpecies.get(speciesId) || [])]);
  evo.sort().forEach((m) => facts.push("evolves-" + m));
  const abilityId = abilitiesOf.has(p.id) ? p.id : idByIdentifier.get(species.get(speciesId).identifier);
  const current = new Set([...(currentOf.get(abilityId) || []), ...(EXTRA_ABILITIES[p.id] || [])]);
  const abilities = [...new Set([...(abilitiesOf.get(abilityId) || []), ...current])];
  const old = abilities.filter((a) => !current.has(a));
  abilities.forEach((a) => usedAbilities.add(a));
  out[p.id] = { h: Number(row.height), w: Number(row.weight), a: abilities, c: facts };
  if (old.length) out[p.id].old = old;
  // Pokedex colours are only given per species, so forms (Alolan Vulpix is
  // white, Vulpix brown) get none rather than a wrong one.
  if (!p.baseSpeciesId) out[p.id].col = colors.get(Number(sp.color_id));
}

const abilities = {};
[...usedAbilities].sort((a, b) => a - b).forEach((a) => { abilities[a] = abilityNames[a]; });

const header = "// Generated by builder/build-extra-data.mjs from PokeAPI data. Don't edit by hand.\n" +
  "// pokemon: {id: {h: height in decimetres, w: weight in hectograms, a: ability ids, c: facts, old: past-only ability ids}}\n";
writeFileSync(join(ROOT, "data", "pokemon-extra.js"),
  header + "window.QWILLION_POKEMON_EXTRA = " + JSON.stringify({ abilities, pokemon: out }) + ";\n");

// ---------- Moves: data/pokemon-moves.js ----------
// Every move each Pokemon can learn in any game, by any method. A form with
// no learnset of its own uses its species' default one.
const movesOf = new Map();
for (const r of readCsv("pokemon_moves")) {
  const id = Number(r.pokemon_id), m = Number(r.move_id);
  if (!movesOf.has(id)) movesOf.set(id, new Set());
  movesOf.get(id).add(m);
}
const moveNames = {};
for (const r of readCsv("move_names")) if (r.local_language_id === "9") moveNames[Number(r.move_id)] = r.name;
const learners = new Map(); // move id -> sorted Pokemon ids
for (const p of ours) {
  const row = pokemon.get(p.id);
  let set = movesOf.get(p.id);
  if (!set || !set.size) set = movesOf.get(idByIdentifier.get(species.get(Number(row.species_id)).identifier)) || new Set();
  for (const m of set) {
    if (!moveNames[m] || m >= 10000) continue;
    if (!learners.has(m)) learners.set(m, []);
    learners.get(m).push(p.id);
  }
}
// Each move's learners as ascending ids, written as base-36 gaps from the
// previous id ("1.2.3" = 1, 3, 6) to keep the file small.
const moveOut = { names: {}, learners: {} };
[...learners.keys()].sort((a, b) => a - b).forEach((m) => {
  const ids = learners.get(m).sort((a, b) => a - b);
  let prev = 0;
  moveOut.names[m] = moveNames[m];
  moveOut.learners[m] = ids.map((id) => { const d = id - prev; prev = id; return d.toString(36); }).join(".");
});
writeFileSync(join(ROOT, "data", "pokemon-moves.js"),
  "// Generated by builder/build-extra-data.mjs from PokeAPI data. Don't edit by hand.\n" +
  "// names: {move id: name}; learners: {move id: Pokemon ids as base-36 gaps, see the script}\n" +
  "window.QWILLION_POKEMON_MOVES = " + JSON.stringify(moveOut) + ";\n");
console.log("Wrote data/pokemon-moves.js: " + learners.size + " moves.");

const count = (f) => Object.values(out).filter((e) => e.c.includes(f)).length;
console.log("Wrote data/pokemon-extra.js: " + ours.length + " Pokemon, " + Object.keys(abilities).length + " abilities.");
for (const f of ["legendary", "mythical", "genderless", "male-only", "female-only", "gmax", "evolves-stone", "evolves-trade", "evolves-friendship", "baby"]) {
  console.log("  " + f + ": " + count(f));
}
