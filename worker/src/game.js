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

// Valid Pokemon ids for a question, by its canonical key.
function poolFor(key) {
  if (!pools.has(key)) {
    quiz ||= new globalThis.QwillionQuiz({
      stats: globalThis.QWILLION_POKEMON_STATS,
      survey: globalThis.QWILLION_SURVEY_2019,
      bulbapedia: globalThis.QWILLION_BULBAPEDIA_2026,
      googletrends: globalThis.QWILLION_GOOGLETRENDS,
      extra: globalThis.QWILLION_POKEMON_EXTRA,
      lists: globalThis.QWILLION_POKEMON_LISTS,
      moves: globalThis.QWILLION_POKEMON_MOVES,
    });
    let ids = [];
    try { ids = quiz.buildQuestion(JSON.parse(key)).poolIds; } catch { /* a broken spec accepts nothing */ }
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
  const byQuestion = new Map();
  for (const r of rows) {
    if (!byQuestion.has(r.question)) byQuestion.set(r.question, { total: 0, picks: new Map() });
    const q = byQuestion.get(r.question);
    if (r.pokemon_id === 0) q.total = r.count;
    else q.picks.set(r.pokemon_id, r.count);
  }
  const picked = new Map();
  const expected = new Map();
  let answers = 0;
  for (const [key, q] of byQuestion) {
    const pool = poolFor(key);
    if (!pool.size || !q.total) continue;
    answers += q.total;
    const share = q.total / pool.size;
    for (const id of pool) {
      expected.set(id, (expected.get(id) || 0) + share);
      picked.set(id, (picked.get(id) || 0) + (q.picks.get(id) || 0));
    }
  }
  const ranked = [...expected.keys()]
    .map((id) => ({ id, rate: (picked.get(id) + PRIOR_PICKS) / (expected.get(id) + PRIOR_PICKS) }))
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
