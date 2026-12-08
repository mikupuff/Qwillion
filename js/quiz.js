(function () {
  "use strict";

  var STAT_LABELS = {
    "hp": "HP",
    "attack": "Attack",
    "defense": "Defense",
    "special-attack": "Sp. Atk",
    "special-defense": "Sp. Def",
    "speed": "Speed"
  };
  var STAT_KEYS = Object.keys(STAT_LABELS);

  // Where each Pokemon originated, by National Dex number (the last dex
  // number of each region's generation). Regional forms (Alolan Rattata,
  // Hisuian Growlithe, ...) originated in their form's region instead.
  var REGION_DEX_RANGES = [
    { key: "kanto", name: "Kanto", lastId: 151 },
    { key: "johto", name: "Johto", lastId: 251 },
    { key: "hoenn", name: "Hoenn", lastId: 386 },
    { key: "sinnoh", name: "Sinnoh", lastId: 493 },
    { key: "unova", name: "Unova", lastId: 649 },
    { key: "kalos", name: "Kalos", lastId: 721 },
    { key: "alola", name: "Alola", lastId: 809 },
    { key: "galar", name: "Galar", lastId: 898 },
    { key: "hisui", name: "Hisui", lastId: 905 },
    { key: "paldea", name: "Paldea", lastId: 1025 }
  ];
  // Meltan and Melmetal are Gen 7 Pokemon but were first found in Kanto
  // (Let's Go), so either answer counts.
  var EXTRA_ORIGINS = { 808: ["kanto"], 809: ["kanto"] };

  function regionName(key) {
    for (var i = 0; i < REGION_DEX_RANGES.length; i++) {
      if (REGION_DEX_RANGES[i].key === key) return REGION_DEX_RANGES[i].name;
    }
    return key;
  }

  // Region keys this Pokemon counts as originating in (usually just one).
  // Alternate forms (Heat Rotom, ...) go by their base species' dex number.
  function originsOf(p) {
    if (p.region) return [p.region];
    var dexId = p.baseSpeciesId || p.id;
    var origins = [];
    for (var i = 0; i < REGION_DEX_RANGES.length; i++) {
      if (dexId <= REGION_DEX_RANGES[i].lastId) { origins.push(REGION_DEX_RANGES[i].key); break; }
    }
    return origins.concat(EXTRA_ORIGINS[dexId] || []);
  }

  var ORDINAL_WORDS = ["", "first", "second", "third", "fourth", "fifth", "sixth"];

  // Regional-form entries (region + baseName set in the data) accept their
  // base name with the region prefix/suffix in either noun or adjective
  // form: "Raichu-Alola", "Raichu-Alolan", "Alola Raichu", "Alolan Raichu".
  var REGION_ADJECTIVE = {
    "alola": "alolan",
    "galar": "galarian",
    "hisui": "hisuian",
    "paldea": "paldean"
  };

  // Alternate forms (and default forms that have a name of their own) carry
  // formWords in the data: "wash" for Wash Rotom, "therian" for Therian
  // Landorus, "incarnate" for plain Landorus. Each is accepted before or
  // after the base name, alone or with one of these words: "Rotom-Wash",
  // "Wash Rotom", "Landorus Therian Forme", "Ogerpon Wellspring Mask".
  // regionFormWords do the same on top of a regional name ("Paldean Tauros
  // Blaze Breed", "Tauros-Paldea-Aqua").
  var FORM_SUFFIXES = ["", "forme", "form", "style", "cloak", "mask", "mode", "breed", "rider", "size"];

  function formAliases(baseNames, words) {
    var out = [];
    baseNames.forEach(function (base) {
      words.forEach(function (w) {
        FORM_SUFFIXES.forEach(function (s) {
          out.push(base + " " + w + " " + s, w + " " + s + " " + base);
        });
      });
    });
    return out;
  }

  function regionAliases(p) {
    var adjective = REGION_ADJECTIVE[p.region];
    return [
      p.baseName + "-" + p.region,
      p.baseName + "-" + adjective,
      p.region + " " + p.baseName,
      adjective + " " + p.baseName
    ];
  }

  // Every name a player may type for p, its own name first.
  function namesFor(p) {
    var names = [p.name];
    if (p.region) names = names.concat(regionAliases(p));
    if (p.formWords) names = names.concat(formAliases([p.baseName || p.name], p.formWords));
    if (p.regionFormWords) {
      names = names.concat(formAliases(regionAliases(p).concat([p.baseName]), p.regionFormWords));
    }
    return names;
  }

  // Higher/lower stat questions stay the most common. Exact type match
  // ("is X/Y type") is kept intentionally light since most types have far
  // more valid dual-type partners than a single monotype option, which
  // otherwise buries monotype questions under dual-type ones; "has X type"
  // (any Pokemon containing that type, mono or dual) covers that simpler,
  // more common case instead.
  // Question structures, as offered in the dev-mode daily builder.
  var QUESTION_KINDS = [
    { kind: "stat", label: "Stat higher/lower than" },
    { kind: "region", label: "Originated in region" },
    { kind: "type-has", label: "Has type" },
    { kind: "type-exact", label: "Is exactly type(s)" },
    { kind: "stage", label: "Evolution stage" },
    { kind: "no-evolve", label: "Does not evolve" },
    { kind: "has-mega", label: "Has a Mega Evolution" }
  ];

  var QUESTION_KIND_WEIGHTS = [
    { kind: "stat", weight: 0.20 },
    { kind: "region", weight: 0.18 },
    { kind: "type-has", weight: 0.20 },
    { kind: "type-exact", weight: 0.15 },
    { kind: "stage", weight: 0.20 },
    { kind: "no-evolve", weight: 0.10 },
    { kind: "has-mega", weight: 0.12 }
  ];

  // Three popularity signals, blended by weight. Bulbapedia's 2026 ranking is
  // the current site-engagement signal (partial coverage so far, ~400/1028).
  // Google Trends search interest (poke-trends.com) is the most complete
  // (1,025/1,025) and continuous, with a generation-bias correction already
  // applied upstream (newer Pokemon get less raw search volume simply for
  // having existed for less of the 2004-2026 window). The 2019 favorite-
  // Pokemon survey is the oldest and least complete (dex #1-809 only), so it
  // gets the smallest weight.
  var BULBAPEDIA_WEIGHT = 0.40;
  var GOOGLETRENDS_WEIGHT = 0.35;
  var SURVEY_WEIGHT = 0.25;
  var UNRANKED_POPULARITY = 0.95; // not in any list -> treat as obscure

  // What players answer in today's daily blends into the three lists above,
  // based on how many runs were finished today. Under PLAYER_MIN_RUNS it
  // counts for nothing. From there its share grows with the runs:
  // PLAYER_WEIGHT_MAX * runs / (runs + PLAYER_WEIGHT_HALFWAY), so about 12% at
  // 10 runs, 37% at 50, 60% at 200, never more than 75%.
  var PLAYER_MIN_RUNS = 10;
  var PLAYER_WEIGHT_MAX = 0.75;
  var PLAYER_WEIGHT_HALFWAY = 50; // runs at which players count for half of the max

  // All-time picks: how often each Pokemon gets picked when it's a valid
  // answer, over every past daily (worked out by the API). This blends into
  // the three lists for every question, daily or random, before today's
  // picks do. It counts for nothing until ALL_TIME_MIN_ANSWERS answers are
  // in; from there its share grows with them:
  // ALL_TIME_WEIGHT_MAX * answers / (answers + ALL_TIME_WEIGHT_HALFWAY), so
  // about 12% at 5,000 answers, 30% at 20,000, 50% at 100,000, never more
  // than 60%. Each Pokemon's share is scaled down again by how much evidence
  // it has: expected / (expected + ALL_TIME_EVIDENCE_HALFWAY), where expected
  // is the picks it would have had if every valid answer were equally likely.
  var ALL_TIME_MIN_ANSWERS = 5000;
  var ALL_TIME_WEIGHT_MAX = 0.6;
  var ALL_TIME_WEIGHT_HALFWAY = 20000;
  var ALL_TIME_EVIDENCE_HALFWAY = 5;

  // Tiers are assigned per-question, relative only to the Pokemon that
  // actually satisfy that question's condition (not against the whole
  // roster). Within that pool, sorted from most to least popular, each tier
  // is a cumulative slice measured from the obscure end: Master Ball is the
  // most-obscure 5% of the pool (rounded up, at least one guaranteed), Ultra
  // Ball the next slice up to 12%, Great Ball up to 25%, Premier Ball up to
  // 50%, and Poké Ball the remaining (most popular) half.
  // Points per ball, in the spirit of Krillion's rarity scoring
  // (10 / 30 / 60 / 85 / 100). Each point is also 10 m of "depth".
  var TIER_DEFS = [
    { key: "poke", points: 10, label: "Poké Ball", sprite: "assets/balls/poke-ball.png", description: "common answer.", color: "#ff4444" },
    { key: "premier", points: 30, label: "Premier Ball", sprite: "assets/balls/premier-ball.png", description: "solid pick.", color: "#ffb3c6" },
    { key: "great", points: 60, label: "Great Ball", sprite: "assets/balls/great-ball.png", description: "good find.", color: "#4fa3e3" },
    { key: "ultra", points: 85, label: "Ultra Ball", sprite: "assets/balls/ultra-ball.png", description: "rare pull.", color: "#ffcc33" },
    { key: "master", points: 100, label: "Master Ball", sprite: "assets/balls/master-ball.png", description: "one in a Qwillion.", color: "#c77dff" }
  ];
  var MASTER_BALL_FRACTION = 0.05;
  var CUMULATIVE_CEILING = { ultra: 0.12, great: 0.25, premier: 0.50 };

  function randInt(n) {
    return Math.floor(Math.random() * n);
  }

  function pickWeightedKind() {
    var total = QUESTION_KIND_WEIGHTS.reduce(function (sum, e) { return sum + e.weight; }, 0);
    var roll = Math.random() * total;
    var cumulative = 0;
    for (var i = 0; i < QUESTION_KIND_WEIGHTS.length; i++) {
      cumulative += QUESTION_KIND_WEIGHTS[i].weight;
      if (roll < cumulative) return QUESTION_KIND_WEIGHTS[i].kind;
    }
    return QUESTION_KIND_WEIGHTS[QUESTION_KIND_WEIGHTS.length - 1].kind;
  }

  function titleCase(word) {
    return word.charAt(0).toUpperCase() + word.slice(1);
  }

  function ordinalWord(stage) {
    return ORDINAL_WORDS[stage] || (stage + "th");
  }

  function normalizeName(name) {
    return name
      .replace(/♂/g, "m")
      .replace(/♀/g, "f")
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
  }

  // ---------- Autocorrect ----------
  // A guess that matches no name is read as the closest name, if it's close
  // enough to be a typo: no AI, just counting edits. An edit is one letter
  // added, dropped or changed, or two neighbours swapped ("pikahcu"). How
  // many edits are allowed grows with the guess's length, and none for three
  // letters or fewer, so spam and short words don't turn into Pokémon. If two
  // different Pokémon are equally close, nothing is corrected.
  function maxTypoEdits(length) {
    if (length <= 3) return 0;
    if (length <= 5) return 1;
    if (length <= 9) return 2;
    return 3;
  }

  // Edits between a and b (optimal string alignment distance), or limit + 1
  // as soon as it's clear they're further apart than limit.
  function editDistance(a, b, limit) {
    if (Math.abs(a.length - b.length) > limit) return limit + 1;
    var prev2 = null, prev = [], cur;
    for (var j = 0; j <= b.length; j++) prev.push(j);
    for (var i = 1; i <= a.length; i++) {
      cur = [i];
      var rowMin = i;
      for (j = 1; j <= b.length; j++) {
        var cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
        var d = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        if (prev2 && i > 1 && j > 1 && a.charCodeAt(i - 1) === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === b.charCodeAt(j - 1)) {
          d = Math.min(d, prev2[j - 2] + 1);
        }
        cur.push(d);
        if (d < rowMin) rowMin = d;
      }
      if (rowMin > limit) return limit + 1;
      prev2 = prev;
      prev = cur;
    }
    return prev[b.length];
  }

  function spriteUrl(id) {
    // jsDelivr's mirror of the same PokeAPI/sprites repo - raw.githubusercontent.com
    // is commonly blocked by firewalls/antivirus/ad-blockers (it's a frequent
    // malware-hosting flag target), which silently breaks every sprite <img>
    // with no visible error. jsDelivr is the CDN PokeAPI itself recommends.
    return "https://cdn.jsdelivr.net/gh/PokeAPI/sprites@master/sprites/pokemon/" + id + ".png";
  }

  function tierDefByKey(key) {
    for (var i = 0; i < TIER_DEFS.length; i++) {
      if (TIER_DEFS[i].key === key) return TIER_DEFS[i];
    }
    return TIER_DEFS[0];
  }

  // pool: array of { id, popularityScore } for every Pokemon that satisfies
  // the current question. Returns a Map of id -> tier def, rebalanced
  // relative only to this pool.
  function assignPoolTiers(pool) {
    var sorted = pool.slice().sort(function (a, b) { return b.popularityScore - a.popularityScore; });
    var n = sorted.length;
    var masterCount = Math.max(1, Math.ceil(MASTER_BALL_FRACTION * n));

    var byId = new Map();
    sorted.forEach(function (entry, index) {
      var rank = index + 1; // 1 = most obscure
      var rarityFraction = rank / n;
      var key;
      if (rank <= masterCount) key = "master";
      else if (rarityFraction <= CUMULATIVE_CEILING.ultra) key = "ultra";
      else if (rarityFraction <= CUMULATIVE_CEILING.great) key = "great";
      else if (rarityFraction <= CUMULATIVE_CEILING.premier) key = "premier";
      else key = "poke";
      byId.set(entry.id, tierDefByKey(key));
    });
    return byId;
  }

  // Blends today's player picks ({ pokemonId: count }) into a question's
  // pool. The most-picked answer counts as fully popular (0), an unpicked one
  // as fully obscure (1). runs: runs finished today. Without picks, or with
  // fewer than PLAYER_MIN_RUNS runs, the pool is returned unchanged.
  function playerWeight(runs) {
    if (!runs || runs < PLAYER_MIN_RUNS) return 0;
    return PLAYER_WEIGHT_MAX * runs / (runs + PLAYER_WEIGHT_HALFWAY);
  }

  function allTimeWeight(answers) {
    if (!answers || answers < ALL_TIME_MIN_ANSWERS) return 0;
    return ALL_TIME_WEIGHT_MAX * answers / (answers + ALL_TIME_WEIGHT_HALFWAY);
  }

  // allTime: {answers, rates: {pokemonId: [obscurity 0-1, expected picks]}}
  // from the API. Returns the Pokemon's popularity score with it blended in.
  function blendAllTime(id, score, allTime) {
    var w = allTime ? allTimeWeight(allTime.answers) : 0;
    var rate = w && allTime.rates && allTime.rates[id];
    if (!rate) return score;
    var share = w * rate[1] / (rate[1] + ALL_TIME_EVIDENCE_HALFWAY);
    return share * rate[0] + (1 - share) * score;
  }

  function blendPicks(pool, picks, runs) {
    var w = playerWeight(runs);
    if (!picks || !w) return pool;
    var total = 0, most = 0;
    pool.forEach(function (e) {
      var n = picks[e.id] || 0;
      total += n;
      most = Math.max(most, n);
    });
    if (!total) return pool;
    return pool.map(function (e) {
      var obscurity = 1 - (picks[e.id] || 0) / most;
      return { id: e.id, popularityScore: w * obscurity + (1 - w) * e.popularityScore };
    });
  }

  function QwillionQuiz(dataset) {
    this.byId = new Map();
    this.byNormalizedName = new Map();
    // Real names go in first, so an alias can never take one over.
    dataset.stats.pokemon.forEach(function (p) {
      this.byId.set(p.id, p);
      this.byNormalizedName.set(normalizeName(p.name), p);
    }, this);
    dataset.stats.pokemon.forEach(function (p) {
      namesFor(p).forEach(function (alias) {
        var key = normalizeName(alias);
        if (!this.byNormalizedName.has(key)) this.byNormalizedName.set(key, p);
      }, this);
    }, this);

    this.statSummary = dataset.stats.statSummary;
    this.popularity = this._buildPopularity(dataset.survey, dataset.bulbapedia, dataset.googletrends);
    this._buildTypeIndex();
    this._buildStageIndex();
    this.current = null;
    this.allTime = null;
  }

  // The Pokémon a typed name means: { pokemon, corrected } (corrected: true
  // if it was a typo, see Autocorrect above), or null.
  QwillionQuiz.prototype.findPokemon = function (rawName) {
    var key = normalizeName(rawName);
    if (!key) return null;
    var exact = this.byNormalizedName.get(key);
    if (exact) return { pokemon: exact, corrected: false };
    var limit = maxTypoEdits(key.length);
    if (!limit) return null;
    var best = null, bestDistance = limit + 1, tied = false;
    this.byNormalizedName.forEach(function (p, name) {
      var d = editDistance(key, name, Math.min(limit, bestDistance));
      if (d < bestDistance) { best = p; bestDistance = d; tied = false; }
      else if (d === bestDistance && best && p !== best) tied = true;
    });
    if (!best || tied || bestDistance > limit) return null;
    return { pokemon: best, corrected: true };
  };

  function percentileMap(entries) {
    var total = entries.length;
    var map = new Map();
    entries.forEach(function (e) {
      map.set(e.id, (e.rank - 1) / Math.max(1, total - 1));
    });
    return map;
  }

  QwillionQuiz.prototype._buildPopularity = function (survey, bulbapedia, googletrends) {
    var surveyPercentile = percentileMap(survey);
    var bulbaPercentile = percentileMap(bulbapedia);
    var trendsPercentile = percentileMap(googletrends);

    var sources = [
      { map: bulbaPercentile, weight: BULBAPEDIA_WEIGHT },
      { map: trendsPercentile, weight: GOOGLETRENDS_WEIGHT },
      { map: surveyPercentile, weight: SURVEY_WEIGHT }
    ];

    // Regional-form Pokemon aren't tracked separately by any of the three
    // popularity sources (they're all keyed by base species), so a regional
    // form inherits its base species' popularity score rather than falling
    // back to "unranked/obscure" by default.
    var scores = new Map();
    this.byId.forEach(function (p, id) {
      var lookupId = p.baseSpeciesId || id;
      var weightedSum = 0;
      var weightTotal = 0;
      sources.forEach(function (source) {
        if (source.map.has(lookupId)) {
          weightedSum += source.map.get(lookupId) * source.weight;
          weightTotal += source.weight;
        }
      });
      scores.set(id, weightTotal > 0 ? weightedSum / weightTotal : UNRANKED_POPULARITY);
    });
    return scores;
  };

  // Builds the set of type signatures that actually exist among real
  // Pokemon: which single types have at least one monotype Pokemon, and
  // which unordered type pairs have at least one dual-type Pokemon. Type
  // questions only ever draw from these - no combo is ever asked about
  // unless a real Pokemon has it.
  QwillionQuiz.prototype._buildTypeIndex = function () {
    var typesSeen = new Set();
    var monotypeSet = new Set();
    var dualPairSet = new Set();

    this.byId.forEach(function (p) {
      p.types.forEach(function (t) { typesSeen.add(t); });
      if (p.types.length === 1) {
        monotypeSet.add(p.types[0]);
      } else if (p.types.length === 2) {
        dualPairSet.add(p.types.slice().sort().join("|"));
      }
    });

    this.allTypes = Array.from(typesSeen).sort();
    this.monotypeSet = monotypeSet;
    this.dualPairSet = dualPairSet;
  };

  QwillionQuiz.prototype._buildStageIndex = function () {
    var stages = new Set();
    this.byId.forEach(function (p) {
      if (p.stage) stages.add(p.stage);
    });
    this.stageNumbers = Array.from(stages).sort(function (a, b) { return a - b; });
  };

  QwillionQuiz.prototype._tiersForStat = function (statKey) {
    var summary = this.statSummary[statKey];
    var mean = summary.mean;
    var stdev = summary.stdev;
    var round = Math.round;
    return [
      round(mean),
      round(mean + 0.5 * stdev),
      round(mean - 0.5 * stdev),
      round(mean + 1.0 * stdev),
      round(mean - 1.0 * stdev)
    ];
  };

  QwillionQuiz.prototype._idsWhere = function (predicate) {
    var ids = [];
    this.byId.forEach(function (pokemon, id) {
      if (predicate(pokemon)) ids.push(id);
    });
    return ids;
  };

  // --- Question specs ---
  // Every question is fully described by a plain, JSON-safe spec:
  //   { kind: "stat", stat: "speed", direction: "higher", value: 96 }
  //   { kind: "region", region: "johto" }
  //   { kind: "type-has", type: "fire" }
  //   { kind: "type-exact", types: ["water"] }  or  ["bug", "steel"]
  //   { kind: "stage", stage: 2 }
  //   { kind: "no-evolve" }, { kind: "has-mega" }
  // Random questions pick a spec first and then build from it, so a daily
  // game (a list of six hand-picked specs) runs through exactly the same
  // code as a random run.

  QwillionQuiz.prototype._randomSpec = function (kind) {
    kind = kind || pickWeightedKind();
    if (kind === "stat") {
      var spec, attempts = 0;
      do {
        var statKey = STAT_KEYS[randInt(STAT_KEYS.length)];
        var tiers = this._tiersForStat(statKey);
        spec = {
          kind: "stat",
          stat: statKey,
          direction: Math.random() < 0.5 ? "higher" : "lower",
          value: tiers[randInt(tiers.length)]
        };
        attempts++;
      } while (this._statQuestion(spec).poolIds.length === 0 && attempts < 20);
      return spec;
    }
    if (kind === "type-exact") return { kind: kind, types: this._randomExactTypes() };
    if (kind === "type-has") return { kind: kind, type: this.allTypes[randInt(this.allTypes.length)] };
    if (kind === "stage") return { kind: kind, stage: this.stageNumbers[randInt(this.stageNumbers.length)] };
    if (kind === "region") return { kind: kind, region: REGION_DEX_RANGES[randInt(REGION_DEX_RANGES.length)].key };
    if (kind === "has-mega") return { kind: kind };
    return { kind: "no-evolve" };
  };

  // When a type has both a monotype Pokemon and dual-type partners, it's a
  // fair coin flip between the two - otherwise it's whichever actually exists.
  QwillionQuiz.prototype._randomExactTypes = function () {
    var x, y, dualPartners;
    var attempts = 0;
    do {
      x = this.allTypes[randInt(this.allTypes.length)];
      var hasMonotype = this.monotypeSet.has(x);
      dualPartners = this._dualPartnersOf(x);
      if (hasMonotype && dualPartners.length > 0) {
        y = Math.random() < 0.5 ? null : dualPartners[randInt(dualPartners.length)];
      } else if (hasMonotype) {
        y = null;
      } else if (dualPartners.length > 0) {
        y = dualPartners[randInt(dualPartners.length)];
      } else {
        y = undefined;
      }
      attempts++;
    } while (y === undefined && attempts < 20);
    return y ? [x, y] : [x];
  };

  // Builds a question from a spec. Throws on a spec it can't make sense of,
  // so a bad daily file fails loudly instead of asking a broken question.
  QwillionQuiz.prototype.buildQuestion = function (spec) {
    if (!spec || typeof spec !== "object") throw new Error("Question spec missing");
    var generated;
    switch (spec.kind) {
      case "stat":
        if (!STAT_LABELS[spec.stat]) throw new Error("Unknown stat: " + spec.stat);
        if (spec.direction !== "higher" && spec.direction !== "lower") throw new Error("Bad stat direction: " + spec.direction);
        if (typeof spec.value !== "number" || !isFinite(spec.value)) throw new Error("Bad stat value: " + spec.value);
        generated = this._statQuestion(spec); break;
      case "type-exact":
        if (!Array.isArray(spec.types) || spec.types.length < 1 || spec.types.length > 2 ||
            !spec.types.every(function (t) { return this.allTypes.indexOf(t) !== -1; }, this) ||
            (spec.types.length === 2 && spec.types[0] === spec.types[1])) {
          throw new Error("Bad exact types: " + JSON.stringify(spec.types));
        }
        generated = this._typeExactQuestion(spec); break;
      case "type-has":
        if (this.allTypes.indexOf(spec.type) === -1) throw new Error("Unknown type: " + spec.type);
        generated = this._typeHasQuestion(spec); break;
      case "stage":
        if (this.stageNumbers.indexOf(spec.stage) === -1) throw new Error("Unknown stage: " + spec.stage);
        generated = this._stageQuestion(spec); break;
      case "region":
        if (!REGION_DEX_RANGES.some(function (r) { return r.key === spec.region; })) throw new Error("Unknown region: " + spec.region);
        generated = this._regionQuestion(spec); break;
      case "has-mega": generated = this._hasMegaQuestion(); break;
      case "no-evolve": generated = this._noEvolveQuestion(); break;
      default: throw new Error("Unknown question kind: " + spec.kind);
    }
    generated.kind = spec.kind;
    generated.spec = spec;
    return generated;
  };

  QwillionQuiz.prototype._statQuestion = function (spec) {
    var statKey = spec.stat;
    var x = spec.value;
    var direction = spec.direction;
    var statLabel = STAT_LABELS[statKey];

    function matchesStat(p) {
      var v = p.stats[statKey];
      return direction === "higher" ? v > x : v < x;
    }

    return {
      text: "Name a Pokémon with " + direction + " than " + x + " " + statLabel + ".",
      poolIds: this._idsWhere(matchesStat),
      checker: matchesStat,
      detail: function (p) { return statLabel + ": " + p.stats[statKey]; },
      wrongMessage: function (p) {
        return p.name + "'s " + statLabel + " is " + p.stats[statKey] +
          " — not " + direction + " than " + x + ". Try again.";
      }
    };
  };

  QwillionQuiz.prototype._dualPartnersOf = function (x) {
    var self = this;
    return this.allTypes.filter(function (t) {
      return t !== x && self.dualPairSet.has([x, t].sort().join("|"));
    });
  };

  // Exact type-match question: "is X/Y type" (or monotype "is X type").
  QwillionQuiz.prototype._typeExactQuestion = function (spec) {
    var x = spec.types[0];
    var y = spec.types.length > 1 ? spec.types[1] : null;

    var targetSet = y === null ? new Set([x]) : new Set([x, y]);
    // Single-type questions read "mono-Psychic type", so it's clear a
    // Psychic/Flying Pokemon doesn't count.
    var label = y === null ? "mono-" + titleCase(x) + " type" : titleCase(x) + "/" + titleCase(y) + " type";

    function matchesType(p) {
      if (p.types.length !== targetSet.size) return false;
      for (var i = 0; i < p.types.length; i++) {
        if (!targetSet.has(p.types[i])) return false;
      }
      return true;
    }

    return {
      text: "Name a Pokémon that is " + label + ".",
      poolIds: this._idsWhere(matchesType),
      checker: matchesType,
      detail: function (p) { return p.types.map(titleCase).join("/") + " type"; },
      wrongMessage: function (p) {
        return p.name + " is " + p.types.map(titleCase).join("/") +
          " type — not " + label + ". Try again.";
      }
    };
  };

  // Looser type question: "has X type" - any Pokemon carrying that type,
  // whether it's their only type or one of two.
  QwillionQuiz.prototype._typeHasQuestion = function (spec) {
    var x = spec.type;
    var label = titleCase(x) + " type";

    function matchesHas(p) { return p.types.indexOf(x) !== -1; }

    return {
      text: "Name a Pokémon that has " + label + ".",
      poolIds: this._idsWhere(matchesHas),
      checker: matchesHas,
      detail: function (p) { return p.types.map(titleCase).join("/") + " type"; },
      wrongMessage: function (p) {
        return p.name + " is " + p.types.map(titleCase).join("/") +
          " type — it doesn't have " + label + ". Try again.";
      }
    };
  };

  QwillionQuiz.prototype._stageQuestion = function (spec) {
    var stageNumber = spec.stage;
    var ordinal = ordinalWord(stageNumber);

    function matchesStage(p) { return p.stage === stageNumber; }

    return {
      text: "Name a " + ordinal + "-stage Pokémon.",
      poolIds: this._idsWhere(matchesStage),
      checker: matchesStage,
      detail: function (p) { return titleCase(ordinalWord(p.stage)) + "-stage"; },
      wrongMessage: function (p) {
        if (p.doesNotEvolve) {
          return p.name + " doesn't evolve at all — it's not a " + ordinal + "-stage Pokémon. Try again.";
        }
        return p.name + " is a " + ordinalWord(p.stage) + "-stage Pokémon — not " + ordinal + ". Try again.";
      }
    };
  };

  QwillionQuiz.prototype._noEvolveQuestion = function () {
    function matchesNoEvolve(p) { return p.doesNotEvolve === true; }

    return {
      text: "Name a Pokémon that does not evolve (Mega Evolutions don't count).",
      poolIds: this._idsWhere(matchesNoEvolve),
      checker: matchesNoEvolve,
      detail: function () { return "Doesn't evolve"; },
      wrongMessage: function (p) {
        return p.name + " is part of an evolution line — it's not a stand-alone Pokémon. Try again.";
      }
    };
  };

  QwillionQuiz.prototype._regionQuestion = function (spec) {
    var region = REGION_DEX_RANGES.filter(function (r) { return r.key === spec.region; })[0];
    var name = region.name;
    function matchesRegion(p) { return originsOf(p).indexOf(region.key) !== -1; }

    return {
      text: "Name a Pokémon that originated in the " + name + " region.",
      poolIds: this._idsWhere(matchesRegion),
      checker: matchesRegion,
      detail: function () { return "From " + name; },
      wrongMessage: function (p) {
        return p.name + " originated in " + originsOf(p).map(regionName).join("/") +
          " — not " + name + ". Try again.";
      }
    };
  };

  QwillionQuiz.prototype._hasMegaQuestion = function () {
    function matchesHasMega(p) { return p.hasMegaEvolution === true; }

    return {
      text: "Name a Pokémon that has a Mega Evolution.",
      poolIds: this._idsWhere(matchesHasMega),
      checker: matchesHasMega,
      detail: function () { return "Has a Mega Evolution"; },
      wrongMessage: function (p) {
        return p.name + " doesn't have a Mega Evolution. Try again.";
      }
    };
  };

  QwillionQuiz.prototype._generateWithKind = function () {
    return this.buildQuestion(this._randomSpec());
  };

  // --- Daily builder helpers (dev mode) ---

  // Everything the builder needs to offer valid choices for each kind.
  QwillionQuiz.prototype.questionOptions = function () {
    var self = this;
    return {
      kinds: QUESTION_KINDS,
      stats: STAT_KEYS.map(function (key) {
        var s = self.statSummary[key];
        return { key: key, label: STAT_LABELS[key], suggested: self._tiersForStat(key).slice().sort(function (a, b) { return a - b; }), min: s.min, max: s.max };
      }),
      regions: REGION_DEX_RANGES.map(function (r) { return { key: r.key, label: r.name }; }),
      types: this.allTypes.map(function (t) { return { key: t, label: titleCase(t), hasMonotype: self.monotypeSet.has(t) }; }),
      stages: this.stageNumbers.map(function (n) { return { key: n, label: titleCase(ordinalWord(n)) + " stage" }; })
    };
  };

  QwillionQuiz.prototype.dualPartnersOf = function (type) {
    return this._dualPartnersOf(type);
  };

  QwillionQuiz.prototype.randomSpec = function (kind) {
    return this._randomSpec(kind);
  };

  // Preview of a spec for the builder: the question text, how many answers
  // it has, how those split across ball tiers, and sample answers from the
  // common and rare ends.
  QwillionQuiz.prototype.previewQuestion = function (spec) {
    var state = this._toQuestionState(this.buildQuestion(spec));
    var byTier = {};
    TIER_DEFS.forEach(function (t) { byTier[t.key] = []; });
    var popularity = this.popularity;
    var byId = this.byId;
    state.poolIds
      .slice()
      .sort(function (a, b) { return popularity.get(a) - popularity.get(b); }) // most popular first
      .forEach(function (id) { byTier[state.tierByPokemonId.get(id).key].push(byId.get(id).name); });
    return { text: state.text, poolSize: state.poolSize, poolIds: state.poolIds, byTier: byTier };
  };

  // All-time pick rates from the API ({answers, rates}), used by every
  // question from now on. See ALL_TIME_MIN_ANSWERS for when they count.
  QwillionQuiz.prototype.setAllTimePicks = function (allTime) {
    this.allTime = allTime && typeof allTime === "object" ? allTime : null;
  };

  QwillionQuiz.prototype._toQuestionState = function (generated, picks, runs) {
    var popularity = this.popularity;
    var allTime = this.allTime;
    var pool = generated.poolIds.map(function (id) {
      var score = popularity.get(id);
      score = score === undefined ? UNRANKED_POPULARITY : score;
      return { id: id, popularityScore: blendAllTime(id, score, allTime) };
    });
    return {
      kind: generated.kind,
      text: generated.text,
      poolIds: generated.poolIds,
      checker: generated.checker,
      detail: generated.detail,
      wrongMessage: generated.wrongMessage,
      tierByPokemonId: assignPoolTiers(blendPicks(pool, picks, runs)),
      poolSize: pool.length
    };
  };

  QwillionQuiz.prototype.nextQuestion = function () {
    this.current = this._toQuestionState(this._generateWithKind());
    return { text: this.current.text, poolSize: this.current.poolSize, kind: this.current.kind };
  };

  QwillionQuiz.prototype._checkGuess = function (rawName, state) {
    if (!normalizeName(rawName)) {
      return { ok: false, reason: "empty" };
    }
    var found = this.findPokemon(rawName);
    if (!found) {
      return { ok: false, reason: "unknown", guess: rawName };
    }
    var pokemon = found.pokemon;
    var correctedFrom = found.corrected ? rawName : null;
    if (!state.checker(pokemon)) {
      return {
        ok: false,
        reason: "wrong",
        message: state.wrongMessage(pokemon),
        pokemon: pokemon,
        spriteUrl: spriteUrl(pokemon.id),
        correctedFrom: correctedFrom
      };
    }
    return { ok: true, pokemon: pokemon, state: state, correctedFrom: correctedFrom };
  };

  QwillionQuiz.prototype.submitGuess = function (rawName) {
    if (!this.current) throw new Error("No active question");
    var result = this._checkGuess(rawName, this.current);
    if (!result.ok) return result;

    var pokemon = result.pokemon;
    var tier = this.current.tierByPokemonId.get(pokemon.id);
    return {
      ok: true,
      pokemon: pokemon,
      detail: this.current.detail(pokemon),
      tierKey: tier.key,
      tierPoints: tier.points,
      tierLabel: tier.label,
      tierSprite: tier.sprite,
      tierDescription: tier.description,
      tierColor: tier.color,
      poolSize: this.current.poolSize,
      spriteUrl: spriteUrl(pokemon.id)
    };
  };

  // --- Run mode: a fixed-length quiz (e.g. 6 questions) where no Pokemon
  // can be used as an answer more than once across the whole run. ---

  // specs (optional): a fixed list of question specs, e.g. today's daily
  // game. Without it, each question is picked at random.
  // picks (optional): per question, how often players gave each answer today.
  // runs (optional): runs finished today; picks count only from 10 runs up.
  QwillionQuiz.prototype.startRun = function (length, specs, picks, runs) {
    if (specs) length = specs.length;
    length = length || 6;
    var usedIds = new Set();
    var questions = [];
    for (var i = 0; i < length; i++) {
      if (specs) {
        questions.push(this._toQuestionState(this.buildQuestion(specs[i]), picks && picks[i], runs));
        continue;
      }
      var attempts = 0;
      var generated;
      do {
        generated = this._generateWithKind();
        attempts++;
        // generated.poolIds.every(...) is vacuously true for an empty pool
        // too, so this single check covers both "no valid answers at all"
        // and "every valid answer is already caught earlier this run".
      } while (
        generated.poolIds.every(function (id) { return usedIds.has(id); }) &&
        attempts < 30
      );
      questions.push(this._toQuestionState(generated));
    }

    this.run = {
      questions: questions,
      usedPokemonIds: usedIds,
      team: [],
      score: 0,
      index: 0,
      length: length
    };

    var first = questions[0];
    return { text: first.text, poolSize: first.poolSize, kind: first.kind, index: 1, total: length };
  };

  QwillionQuiz.prototype.submitRunGuess = function (rawName) {
    if (!this.run) throw new Error("No active run");
    var state = this.run.questions[this.run.index];
    if (!normalizeName(rawName)) return { ok: false, reason: "empty" };

    var found = this.findPokemon(rawName);
    if (!found) return { ok: false, reason: "unknown", guess: rawName };
    var pokemon = found.pokemon;

    if (this.run.usedPokemonIds.has(pokemon.id)) {
      return {
        ok: false,
        reason: "used",
        pokemon: pokemon,
        spriteUrl: spriteUrl(pokemon.id),
        correctedFrom: found.corrected ? rawName : null,
        message: pokemon.name + " is already on your team this run — try a different Pokémon."
      };
    }

    var result = this._checkGuess(rawName, state);
    if (!result.ok) return result;

    var tier = state.tierByPokemonId.get(pokemon.id);
    var caught = {
      pokemon: pokemon,
      detail: state.detail(pokemon),
      tierKey: tier.key,
      tierPoints: tier.points,
      tierLabel: tier.label,
      tierSprite: tier.sprite,
      tierDescription: tier.description,
      tierColor: tier.color,
      spriteUrl: spriteUrl(pokemon.id)
    };

    this.run.usedPokemonIds.add(pokemon.id);
    this.run.team.push(caught);
    this.run.score += tier.points;

    return {
      ok: true,
      caught: caught,
      correctedFrom: result.correctedFrom,
      poolSize: state.poolSize,
      isLastQuestion: this.run.index === this.run.length - 1
    };
  };

  QwillionQuiz.prototype.advanceRun = function () {
    if (!this.run) throw new Error("No active run");
    this.run.index++;
    if (this.run.index >= this.run.length) {
      return { done: true, team: this.run.team.slice(), score: this.run.score, maxScore: this.run.length * TIER_DEFS[TIER_DEFS.length - 1].points };
    }
    var state = this.run.questions[this.run.index];
    return {
      done: false,
      text: state.text,
      poolSize: state.poolSize,
      kind: state.kind,
      index: this.run.index + 1,
      total: this.run.length
    };
  };

  // Puts back a catch saved from an earlier visit (today's daily, after a
  // reload), keeping the ball it was caught in: { id, tierKey, detail }.
  // Call advanceRun() after it, as after a guess.
  QwillionQuiz.prototype.restoreCatch = function (saved) {
    if (!this.run) throw new Error("No active run");
    var pokemon = this.byId.get(saved.id);
    var tier = TIER_DEFS.filter(function (t) { return t.key === saved.tierKey; })[0];
    if (!pokemon || !tier) throw new Error("Bad saved catch");
    var caught = {
      pokemon: pokemon,
      detail: saved.detail || "",
      tierKey: tier.key,
      tierPoints: tier.points,
      tierLabel: tier.label,
      tierSprite: tier.sprite,
      tierDescription: tier.description,
      tierColor: tier.color,
      spriteUrl: spriteUrl(pokemon.id)
    };
    this.run.usedPokemonIds.add(pokemon.id);
    this.run.team.push(caught);
    this.run.score += tier.points;
    return caught;
  };

  QwillionQuiz.prototype.getRunScore = function () {
    return this.run ? this.run.score : 0;
  };

  QwillionQuiz.prototype.getRunTeam = function () {
    return this.run ? this.run.team.slice() : [];
  };

  // Ball tiers in rarity order (common -> rarest), for the UI's ball key.
  QwillionQuiz.TIERS = TIER_DEFS;

  // Gym badges earned from a run's total points (max 600). Each step is a
  // little bigger than the last (35 -> 80 pts), topping out at 450. Tuned
  // against simulated runs: a typical player leaning on popular answers lands
  // around 100 points (2 badges); picking valid answers at random lands
  // around 185 (4); all eight needs mostly Ultra/Master Ball answers.
  // Badge art: the Kanto badges from the Pokemon HeartGold/SoulSilver badge
  // case, ripped by Kyo Wolf (The Spriters Resource, asset 29323). `sprite`
  // is the badge's face; `back` is its plain back, shown dimmed in an empty
  // slot.
  QwillionQuiz.BADGES = [
    { name: "Boulder Badge", sprite: "assets/badges/boulder.png", back: "assets/badges/boulder-back.png", minScore: 35 },
    { name: "Cascade Badge", sprite: "assets/badges/cascade.png", back: "assets/badges/cascade-back.png", minScore: 70 },
    { name: "Thunder Badge", sprite: "assets/badges/thunder.png", back: "assets/badges/thunder-back.png", minScore: 115 },
    { name: "Rainbow Badge", sprite: "assets/badges/rainbow.png", back: "assets/badges/rainbow-back.png", minScore: 170 },
    { name: "Soul Badge", sprite: "assets/badges/soul.png", back: "assets/badges/soul-back.png", minScore: 230 },
    { name: "Marsh Badge", sprite: "assets/badges/marsh.png", back: "assets/badges/marsh-back.png", minScore: 295 },
    { name: "Volcano Badge", sprite: "assets/badges/volcano.png", back: "assets/badges/volcano-back.png", minScore: 370 },
    { name: "Earth Badge", sprite: "assets/badges/earth.png", back: "assets/badges/earth-back.png", minScore: 450 }
  ];

  QwillionQuiz.badgesForScore = function (score) {
    return QwillionQuiz.BADGES.filter(function (b) { return score >= b.minScore; }).length;
  };
  QwillionQuiz.playerWeight = playerWeight; // share of scoring given to player picks
  QwillionQuiz.allTimeWeight = allTimeWeight; // share of scoring given to all-time picks, before evidence
  window.QwillionQuiz = QwillionQuiz;
})();
