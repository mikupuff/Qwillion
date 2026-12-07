// The site's own quiz engine and Pokemon data, so the Worker checks answers
// with exactly the same rules as the game. (Import order matters: the shim
// must run before the scripts that use `window`.)
import "./window-shim.js";
import "../../data/pokemon-stats.js";
import "../../data/popularity-survey-2019.js";
import "../../data/popularity-bulbapedia-2026.js";
import "../../data/popularity-googletrends.js";
import "../../js/quiz.js";

let quiz = null;
const pools = new Map(); // question spec (canonical JSON) -> Set of valid Pokemon ids

// True if pokemonId is a valid answer to the question described by spec.
export function isValidAnswer(spec, key, pokemonId) {
  if (!pools.has(key)) {
    quiz ||= new globalThis.QwillionQuiz({
      stats: globalThis.QWILLION_POKEMON_STATS,
      survey: globalThis.QWILLION_SURVEY_2019,
      bulbapedia: globalThis.QWILLION_BULBAPEDIA_2026,
      googletrends: globalThis.QWILLION_GOOGLETRENDS,
    });
    let ids = [];
    try { ids = quiz.buildQuestion(spec).poolIds; } catch { /* a broken spec accepts nothing */ }
    pools.set(key, new Set(ids));
  }
  return pools.get(key).has(pokemonId);
}
