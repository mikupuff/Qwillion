// The site's own quiz engine and Pokemon data, so the Worker checks answers
// with exactly the same rules as the game. (Import order matters: the shim
// must run before the scripts that use `window`.)
import "./window-shim.js";
import "../../data/pokemon-stats.js";
import "../../data/popularity-survey-2019.js";
import "../../data/popularity-bulbapedia-2026.js";
import "../../data/popularity-googletrends.js";
import "../../data/pokemon-extra.js";
import "../../data/pokemon-lists.js";
import "../../data/pokemon-moves.js";
import "../../js/quiz.js";

let quiz = null;
const pools = new Map(); // question spec (canonical JSON) -> Set of valid Pokemon ids

function getQuiz() {
  return (quiz ||= new globalThis.QwillionQuiz({
    stats: globalThis.QWILLION_POKEMON_STATS,
    survey: globalThis.QWILLION_SURVEY_2019,
    bulbapedia: globalThis.QWILLION_BULBAPEDIA_2026,
    googletrends: globalThis.QWILLION_GOOGLETRENDS,
    extra: globalThis.QWILLION_POKEMON_EXTRA,
    lists: globalThis.QWILLION_POKEMON_LISTS,
    moves: globalThis.QWILLION_POKEMON_MOVES,
  }));
}

// Each question's ball for every answer, scored exactly as the game would
// with the Master Balls known: one Map (pokemonId -> {key, ...}) per
// question. questions are the stored ones, with their "master".
export function ballsFor(questions, picks, runs, allTime, date) {
  const q = getQuiz();
  q.setAllTimePicks(allTime);
  return q.dailyTiers(questions, picks, runs, date);
}

// Points a stored answer is worth: its ball's, or at least an Ultra Ball's for
// a first catch that earns one. count and total are as /api/answers replies
// (see QwillionQuiz.firstCatch). null if the ball isn't known.
export function pointsFor(ballKey, count, total, date) {
  const Quiz = globalThis.QwillionQuiz;
  const points = (key) => Quiz.TIERS.find((t) => t.key === key)?.points ?? null;
  const own = points(ballKey);
  return own !== null && Quiz.firstCatch(count, total, date).ultra ? Math.max(own, points("ultra")) : own;
}

// Whether a daily has the timer, and so a score curve (see RULES_FROM in quiz.js).
export function isTimed(date) {
  return globalThis.QwillionQuiz.ruleOn("timedRuns", date);
}

// Valid Pokemon ids for a question, by its canonical key.
function poolFor(key) {
  if (!pools.has(key)) {
    let ids = [];
    try { ids = getQuiz().buildQuestion(JSON.parse(key)).poolIds; } catch { /* a broken spec accepts nothing */ }
    pools.set(key, new Set(ids));
  }
  return pools.get(key);
}

// True if pokemonId is a valid answer to the question with this key.
export function isValidAnswer(key, pokemonId) {
  return poolFor(key).has(pokemonId);
}

// Shrinks each Pokemon's rate toward "picked as often as expected" until it
// has this many expected picks behind it, so a couple of lucky picks don't
// swing it.
const PRIOR_PICKS = 2;

// How often each Pokemon gets picked when it could have been, across every
// question ever asked. rows: [{question, pokemon_id, count}], pokemon_id 0
// holding each question's total.
//
// Each answer to a question is one chance for every Pokemon in its pool, so a
// Pokemon "expects" total / poolSize picks from it. Its rate is picked /
// expected (above 1: picked more than an even split would give it). Ranking
// those rates gives each Pokemon an obscurity from 0 (most picked) to 1
// (least), the same scale as the popularity lists.
// Returns {answers, rates: {pokemonId: [obscurity, expected picks]}}.
export function allTimeRates(rows) {
  return ratesFromTotals(addToTotals(emptyTotals(), rows));
}

// The same numbers kept as running totals, so they can be rolled forward a
// day at a time instead of re-read from the start. Only whole numbers are
// kept (each question's total answers, each Pokemon's picks), and expected
// picks are worked out from them in the same order as before, so the result
// is exactly what reading every row at once would give.
export function emptyTotals() {
  return { questions: {}, picked: {} };
}

// Adds rows ([{question, pokemon_id, count}], pokemon_id 0 = the question's
// total) into totals, and returns totals.
export function addToTotals(totals, rows) {
  for (const r of rows) {
    const pool = poolFor(r.question);
    if (!pool.size) continue;
    if (r.pokemon_id === 0) totals.questions[r.question] = (totals.questions[r.question] || 0) + r.count;
    else if (pool.has(r.pokemon_id)) totals.picked[r.pokemon_id] = (totals.picked[r.pokemon_id] || 0) + r.count;
  }
  return totals;
}

// {answers, rates} from running totals (see allTimeRates).
export function ratesFromTotals(totals) {
  const expected = new Map();
  let answers = 0;
  for (const key of Object.keys(totals.questions).sort()) {
    const pool = poolFor(key);
    const total = totals.questions[key];
    if (!pool.size || !total) continue;
    answers += total;
    const share = total / pool.size;
    for (const id of pool) expected.set(id, (expected.get(id) || 0) + share);
  }
  const ranked = [...expected.keys()]
    .map((id) => ({ id, rate: ((totals.picked[id] || 0) + PRIOR_PICKS) / (expected.get(id) + PRIOR_PICKS) }))
    .sort((a, b) => b.rate - a.rate);
  const rates = {};
  const last = Math.max(1, ranked.length - 1);
  for (let i = 0; i < ranked.length; ) {
    let j = i; // equal rates share their average rank
    while (j + 1 < ranked.length && ranked[j + 1].rate === ranked[i].rate) j++;
    const obscurity = Math.round(((i + j) / 2 / last) * 1000) / 1000;
    for (let k = i; k <= j; k++) {
      rates[ranked[k].id] = [obscurity, Math.round(expected.get(ranked[k].id) * 100) / 100];
    }
    i = j + 1;
  }
  return { answers, rates };
}
