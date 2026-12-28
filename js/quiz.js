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

  // Exact type match
  // ("is X/Y type") is kept intentionally light since most types have far
  // more valid dual-type partners than a single monotype option, which
  // otherwise buries monotype questions under dual-type ones; "has X type"
  // (any Pokemon containing that type, mono or dual) covers that simpler,
  // more common case instead.
  // Question structures, as offered in the dev-mode daily builder.
  // Retired (2026-12-26), as most fans can't know the answers: "stat",
  // "type-stat", "type-region", "stat-compare" and "balanced". buildQuestion
  // still knows them, so past dailies that used them keep their results.
  var QUESTION_KINDS = [
    { kind: "region", label: "Originated in region" },
    { kind: "type-has", label: "Has type" },
    { kind: "type-exact", label: "Is exactly type(s)" },
    { kind: "stage", label: "Evolution stage" },
    { kind: "no-evolve", label: "Does not evolve" },
    { kind: "has-mega", label: "Has a Mega Evolution" },
    { kind: "bst", label: "Base stat total higher/lower than" },
    { kind: "top-stat", label: "Highest stat is" },
    { kind: "size", label: "Height or weight" },
    { kind: "ability", label: "Can have ability" },
    { kind: "category", label: "Category (Legendary, starter, evolves by trade…)" },
    { kind: "trainer", label: "Used by a trainer (Ash, Gym Leaders…)" },
    { kind: "letter", label: "Name starts with a letter" },
    { kind: "color", label: "Pokédex colour" },
    { kind: "move", label: "Can learn move" },
    { kind: "weak", label: "Weak to a type (2x or 4x)" },
    { kind: "immune", label: "Can be immune to a type" },
    { kind: "one-weakness", label: "Has only one weakness" },
    { kind: "one-ability", label: "Has only one possible ability" }
  ];

  var QUESTION_KIND_WEIGHTS = [
    { kind: "region", weight: 0.18 },
    { kind: "type-has", weight: 0.20 },
    { kind: "type-exact", weight: 0.15 },
    { kind: "stage", weight: 0.20 },
    { kind: "no-evolve", weight: 0.10 },
    { kind: "has-mega", weight: 0.12 },
    { kind: "bst", weight: 0.08 },
    { kind: "top-stat", weight: 0.06 },
    { kind: "size", weight: 0.06 },
    { kind: "ability", weight: 0.05 },
    { kind: "category", weight: 0.14 },
    { kind: "trainer", weight: 0.08 },
    { kind: "letter", weight: 0.06 },
    { kind: "color", weight: 0.05 },
    { kind: "move", weight: 0.06 },
    { kind: "weak", weight: 0.08 },
    { kind: "immune", weight: 0.06 },
    { kind: "one-weakness", weight: 0.03 },
    { kind: "one-ability", weight: 0.03 }
  ];

  // What each attacking type does to each defending type, where it isn't 1x.
  var TYPE_CHART = {
    normal: { rock: 0.5, ghost: 0, steel: 0.5 },
    fire: { fire: 0.5, water: 0.5, grass: 2, ice: 2, bug: 2, rock: 0.5, dragon: 0.5, steel: 2 },
    water: { fire: 2, water: 0.5, grass: 0.5, ground: 2, rock: 2, dragon: 0.5 },
    electric: { water: 2, electric: 0.5, grass: 0.5, ground: 0, flying: 2, dragon: 0.5 },
    grass: { fire: 0.5, water: 2, grass: 0.5, poison: 0.5, ground: 2, flying: 0.5, bug: 0.5, rock: 2, dragon: 0.5, steel: 0.5 },
    ice: { fire: 0.5, water: 0.5, grass: 2, ice: 0.5, ground: 2, flying: 2, dragon: 2, steel: 0.5 },
    fighting: { normal: 2, ice: 2, poison: 0.5, flying: 0.5, psychic: 0.5, bug: 0.5, rock: 2, ghost: 0, dark: 2, steel: 2, fairy: 0.5 },
    poison: { grass: 2, poison: 0.5, ground: 0.5, rock: 0.5, ghost: 0.5, steel: 0, fairy: 2 },
    ground: { fire: 2, electric: 2, grass: 0.5, poison: 2, flying: 0, bug: 0.5, rock: 2, steel: 2 },
    flying: { electric: 0.5, grass: 2, fighting: 2, bug: 2, rock: 0.5, steel: 0.5 },
    psychic: { fighting: 2, poison: 2, psychic: 0.5, dark: 0, steel: 0.5 },
    bug: { fire: 0.5, grass: 2, fighting: 0.5, poison: 0.5, flying: 0.5, psychic: 2, ghost: 0.5, dark: 2, steel: 0.5, fairy: 0.5 },
    rock: { fire: 2, ice: 2, fighting: 0.5, ground: 0.5, flying: 2, bug: 2, steel: 0.5 },
    ghost: { normal: 0, psychic: 2, ghost: 2, dark: 0.5 },
    dragon: { dragon: 2, steel: 0.5, fairy: 0 },
    dark: { fighting: 0.5, psychic: 2, ghost: 2, dark: 0.5, fairy: 0.5 },
    steel: { fire: 0.5, water: 0.5, electric: 0.5, ice: 2, rock: 2, steel: 0.5, fairy: 2 },
    fairy: { fire: 0.5, fighting: 2, poison: 0.5, dragon: 2, dark: 2, steel: 0.5 }
  };

  // Damage an attacking type does to a Pokemon, by its typing alone.
  function damageTo(p, attack) {
    return p.types.reduce(function (x, t) {
      var m = TYPE_CHART[attack][t];
      return x * (m === undefined ? 1 : m);
    }, 1);
  }

  // Abilities that block every damaging move of a type, by ability id.
  // Wonder Guard (25) is worked out from the typing instead: it blocks
  // whatever isn't super effective.
  var IMMUNITY_ABILITIES = {
    ground: [26, 297],          // Levitate, Earth Eater
    fire: [18, 273],            // Flash Fire, Well-Baked Body
    water: [11, 114, 87],       // Water Absorb, Storm Drain, Dry Skin
    electric: [10, 31, 78],     // Volt Absorb, Lightning Rod, Motor Drive
    grass: [157]                // Sap Sipper
  };
  var WONDER_GUARD = 25;
  // Weakness and immunity questions are only offered with this many answers.
  var MATCHUP_POOL_MIN = 4;

  // Random move questions only use moves with a pool this size.
  var MOVE_POOL_MIN = 6;
  var MOVE_POOL_MAX = 80;
  // Random letter questions only use letters with this many answers.
  var LETTER_POOL_MIN = 6;

  // Height and weight questions: units as asked, and thresholds to suggest.
  var SIZE_MEASURES = {
    height: { label: "Height", unit: "m", more: "taller", less: "shorter", scale: 10, field: "h", suggested: [0.3, 0.5, 1, 1.5, 2, 3] },
    weight: { label: "Weight", unit: "kg", more: "heavier", less: "lighter", scale: 10, field: "w", suggested: [5, 10, 25, 50, 100, 200] }
  };

  // Random ability questions only use abilities with a pool this size.
  var ABILITY_POOL_MIN = 6;
  var ABILITY_POOL_MAX = 80;
  // Combined questions (type + region, type + stat) need at least this many answers.
  var COMBO_POOL_MIN = 4;

  // Category questions. Facts come from data/pokemon-extra.js ("fact"),
  // hand-made lists from data/pokemon-lists.js ("list"), regional forms from
  // the Pokemon data itself ("regional", optionally one region).
  var CATEGORIES = [
    { key: "legendary", label: "Legendary", fact: "legendary", text: "Name a Legendary Pokémon (Mythicals don't count).", detail: "Legendary", not: "isn't a Legendary Pokémon" },
    { key: "mythical", label: "Mythical", fact: "mythical", text: "Name a Mythical Pokémon.", detail: "Mythical", not: "isn't a Mythical Pokémon" },
    { key: "starter", label: "Starter (any stage)", list: "starter", text: "Name a starter Pokémon or one of its evolutions.", detail: "Starter line", not: "isn't in a starter's evolution line" },
    { key: "fossil", label: "Fossil (any stage)", list: "fossil", text: "Name a Pokémon revived from a fossil, or one of its evolutions.", detail: "Fossil Pokémon", not: "isn't revived from a fossil" },
    { key: "pseudo", label: "Pseudo-legendary line", list: "pseudo", text: "Name a pseudo-legendary Pokémon or a member of its evolution line.", detail: "Pseudo-legendary line", not: "isn't in a pseudo-legendary line" },
    { key: "ultra-beast", label: "Ultra Beast", list: "ultra-beast", text: "Name an Ultra Beast.", detail: "Ultra Beast", not: "isn't an Ultra Beast" },
    { key: "paradox", label: "Paradox Pokémon", list: "paradox", text: "Name a Paradox Pokémon.", detail: "Paradox Pokémon", not: "isn't a Paradox Pokémon" },
    { key: "baby", label: "Baby Pokémon", fact: "baby", text: "Name a baby Pokémon.", detail: "Baby Pokémon", not: "isn't a baby Pokémon" },
    { key: "box-art", label: "On a game's box art", list: "box-art", text: "Name a Pokémon on the box art of a main-series game.", detail: "Box art Pokémon", not: "isn't on a main-series game's box art" },
    { key: "pikachu-clone", label: "Pikachu clone", list: "pikachu-clone", text: "Name a \"Pikachu clone\" (Pikachu's own line doesn't count).", detail: "Pikachu clone", not: "isn't a Pikachu clone" },
    { key: "gmax", label: "Can Gigantamax", fact: "gmax", text: "Name a Pokémon that can Gigantamax.", detail: "Can Gigantamax", not: "can't Gigantamax" },
    { key: "regional-form", label: "Has a regional form", regional: true, text: "Name a Pokémon that has a regional form (the regional forms count too).", detail: "Has a regional form", not: "doesn't have a regional form" },
    { key: "alolan-form", label: "Has an Alolan form", regional: "alola", text: "Name a Pokémon that has an Alolan form (the Alolan forms count too).", detail: "Has an Alolan form", not: "doesn't have an Alolan form" },
    { key: "galarian-form", label: "Has a Galarian form", regional: "galar", text: "Name a Pokémon that has a Galarian form (the Galarian forms count too).", detail: "Has a Galarian form", not: "doesn't have a Galarian form" },
    { key: "hisuian-form", label: "Has a Hisuian form", regional: "hisui", text: "Name a Pokémon that has a Hisuian form (the Hisuian forms count too).", detail: "Has a Hisuian form", not: "doesn't have a Hisuian form" },
    { key: "evolves-stone", label: "Evolves with a stone", fact: "evolves-stone", text: "Name a Pokémon that can be evolved using an evolution stone (pre-evolution).", detail: "Evolves with a stone", not: "doesn't evolve with an evolution stone" },
    { key: "evolves-trade", label: "Evolves by trading", fact: "evolves-trade", text: "Name a Pokémon that evolves by trading.", detail: "Evolves by trading", not: "doesn't evolve by trading" },
    { key: "evolves-friendship", label: "Evolves by friendship", fact: "evolves-friendship", text: "Name a Pokémon that evolves through friendship.", detail: "Evolves by friendship", not: "doesn't evolve through friendship" },
    { key: "genderless", label: "Genderless", fact: "genderless", text: "Name a genderless Pokémon.", detail: "Genderless", not: "isn't genderless" },
    { key: "male-only", label: "Always male", fact: "male-only", text: "Name a Pokémon that is always male.", detail: "Always male", not: "isn't always male" },
    { key: "female-only", label: "Always female", fact: "female-only", text: "Name a Pokémon that is always female.", detail: "Always female", not: "isn't always female" }
  ];

  // Trainer questions: a whole group of trainers, or one trainer by key.
  var TRAINER_GROUPS = [
    { key: "ash", label: "Ash (anime)", text: "Name a Pokémon Ash owned or used in the anime.", not: "was never one of Ash's Pokémon" },
    { key: "gym-leader", label: "Any Gym Leader", text: "Name a Pokémon a Gym Leader uses in the main games.", not: "isn't on a Gym Leader's team" },
    { key: "elite-four", label: "Any Elite Four member", text: "Name a Pokémon an Elite Four member uses in the main games.", not: "isn't on an Elite Four member's team" },
    { key: "champion", label: "Any Champion", text: "Name a Pokémon a Champion uses in the main games.", not: "isn't on a Champion's team" }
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

  // Once COMMON_PICK_MIN_RUNS runs are in, the crowd has spoken: any answer
  // picked by at least COMMON_PICK_SHARE of today's answers to a question is
  // a Poké Ball, whatever the lists say.
  var COMMON_PICK_MIN_RUNS = 100;
  var COMMON_PICK_SHARE = 0.03;
  // ...but only on a question with more than COMMON_PICK_MIN_POOL valid
  // answers (commonPool rule). In a small pool lots of answers clear 3%
  // without being common, so there the usual tiers stand.
  var COMMON_PICK_MIN_POOL = 50;

  // Gameplay changes can be pushed any time and switch on with a daily: each
  // rule here starts with the daily of that date (YYYY-MM-DD), so a whole
  // day is always scored the same way. Give the matching Updates entry
  // (data/updates.js) the same date. Once a date has passed, the rule can be
  // folded into the code and its entry removed.
  var RULES_FROM = {
    crowdPicks: "2026-12-10", // COMMON_PICK_* above, and the square-root curve in blendPicks
    lockedMaster: "2026-12-10", // the Master Ball is chosen once, when the question is made (see pickMaster)
    answersReveal: "2026-12-10", // the answers on the end screen (js/run-quiz-ui.js)
    quietPicks: "2026-12-10", // no "% of players picked this" during a run, only on the end screen (js/run-quiz-ui.js)
    firstCatch: "2026-12-10", // first catches: the label and the Ultra Ball bonus (QwillionQuiz.firstCatch)
    shareCard: "2026-12-10", // the Share button on the end screen (js/share.js); not gameplay, just launched with it
    commonPool: "2026-12-11", // COMMON_PICK_MIN_POOL above: no crowd Poké Balls on questions with 50 or fewer answers
    ballMix: "2026-12-11", // BALL_MIX_CEILING and MIN_ULTRA_BALLS below: more Great/Ultra Balls, and always a few Ultra Balls
    profiles: "2026-12-28", // the Profile screen and sign-in (js/profile.js); not gameplay, just launched with it
    dexPartners: "2026-12-28", // your partner can be any Pokémon in your Pokédex (js/skins.js)
    shinies: "2026-12-28", // a catch can be shiny, more often the rarer its ball (shinyOdds in TIER_DEFS)
    pokedex: "2026-12-28", // the Pokédex of everything you've caught (js/pokedex.js)
    answerModes: "2026-12-11", // Most common / Rarest on the end screen's answers, and search as you type (js/run-quiz-ui.js)
    namedSlots: "2026-12-11", // assignPoolTiers' named: answers nobody has given today take up less of the ball slots
    steadyMix: "2026-12-28", // STEADY_MIX_CEILING below: answers keep their worth as the day's picks come in
    masterMix: "2026-12-28", // MASTER_MIX_* below: a wider, more even choice of Master Ball
    nameSuggest: "2026-12-28", // Pokémon names suggested as you type a guess (js/suggest.js)
    timedRuns: "2026-12-28" // QUESTION_SECONDS per question, Easy mode, and the score curve (js/run-quiz-ui.js, js/curve.js)
  };

  // Playtest mode (js/playtest.js, opened from the builder) previews every
  // rule as soon as it's deployed, released or not, except the ones listed here.
  var PLAYTEST_SKIPS = {};

  function ruleOn(rule, date) {
    var g = typeof window !== "undefined" ? window : {};
    if (g.QWILLION_PLAYTEST && !PLAYTEST_SKIPS[rule]) return true;
    return !!date && date >= RULES_FROM[rule];
  }

  function releaseToday() {
    var g = typeof window !== "undefined" ? window : {};
    return typeof g.qwillionReleaseToday === "function" ? g.qwillionReleaseToday() : null;
  }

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
  // single most-obscure answer (exactly one per question), Ultra Ball the
  // next slice up to 10% of the pool, Great Ball up to 25%, Premier Ball up
  // to 65%, and Poké Ball the remaining (most popular) 35%.
  // Points per ball, in the spirit of Krillion's rarity scoring
  // (10 / 30 / 60 / 85 / 100). Each point is also 10 "steps" along the route.
  // shinyOdds: a catch in that ball is shiny 1 time in this many (shinies rule).
  var TIER_DEFS = [
    { key: "poke", points: 10, shinyOdds: 500, label: "Poké Ball", sprite: "assets/balls/poke-ball.png", description: "common answer.", color: "#ff4444" },
    { key: "premier", points: 30, shinyOdds: 300, label: "Premier Ball", sprite: "assets/balls/premier-ball.png", description: "solid pick.", color: "#ffb3c6" },
    { key: "great", points: 60, shinyOdds: 150, label: "Great Ball", sprite: "assets/balls/great-ball.png", description: "good find.", color: "#4fa3e3" },
    { key: "ultra", points: 85, shinyOdds: 50, label: "Ultra Ball", sprite: "assets/balls/ultra-ball.png", description: "rare pull.", color: "#ffcc33" },
    { key: "master", points: 100, shinyOdds: 3, label: "Master Ball", sprite: "assets/balls/master-ball.png", description: "rarest answer.", color: "#c77dff" }
  ];
  var MASTER_BALL_COUNT = 1;
  var CUMULATIVE_CEILING = { ultra: 0.10, great: 0.25, premier: 0.65 };
  // From the ballMix rule: Ultra Ball up to 11.5%, Great Ball up to 29%,
  // Premier Ball up to 67%, Poké Ball the remaining 33%. And every question
  // has at least MIN_ULTRA_BALLS Ultra Balls, however small its pool; on a
  // tiny pool, no more than half of the answers below the Master Ball
  // (4 answers: 1, 5 or 6 answers: 2, 7 or more: 3). The extra Ultra Balls
  // push the Great Ball slice down without shrinking it, so on small pools
  // they come out of the Premier and Poké Balls.
  var BALL_MIX_CEILING = { ultra: 0.115, great: 0.29, premier: 0.67 };
  var MIN_ULTRA_BALLS = 3;
  // From the steadyMix rule, those shares widen as today's picks take over the
  // score, from BALL_MIX_CEILING with none to these at their most. Without it
  // the same answers were worth about a quarter less late in the day than
  // early on, which isn't fair on a score curve. Tuned on the dailies of
  // 2026-12-12 to 27.
  var STEADY_MIX_CEILING = { ultra: 0.30, great: 0.56, premier: 0.88 };
  var STEADY_MIX_CURVE = 3; // above 1: little widening early in the day, most of it late

  // The Master Ball answer (lockedMaster rule) is chosen once, when the
  // question is made, at random from every answer whose popularity score is
  // within MASTER_TIE_MARGIN of the most obscure one, so near-ties don't
  // always hand it to the same Pokemon. It never moves after that, however
  // players answer, and no two questions in a game share one. A daily
  // stores it in its spec as "master"; one without it (published before the
  // builder picked them) gets one from a seed made of its date, so every
  // player still gets the same one.
  // From the masterMix rule the choice is much wider, so it can't be guessed
  // from the last few days:
  // - any answer within MASTER_MIX_MARGIN of the most obscure one can be it,
  //   and at least the MASTER_MIX_MIN most obscure, but never one from the
  //   more popular half of the question's answers;
  // - Gen 7-9 Pokemon (regional forms too) crowd the obscure end, so first
  //   it's decided whether it's one of them, with a chance of their share of
  //   the answers but at most MASTER_MIX_NEW_CHANCE, and none once a game has
  //   MASTER_MIX_NEW_MAX. A question with no other rare answers (Paldea,
  //   Ultra Beasts) still gets one;
  // - the builder leaves out the Master Balls of the days around it (recent),
  //   nearest first: on a small question, where that would leave fewer than
  //   MASTER_MIX_FRESH_MIN rare answers to pick from, the furthest away come
  //   back in first;
  // - forms that share a species' name (Female Oinkologne, Therian Tornadus)
  //   aren't picked if anything else can be: typing the plain name gives the
  //   usual form, so knowing the Pokémon wouldn't be enough. Regional forms
  //   are fair game;
  // - the builder also ranks by what players really answered (setAllTimePicks),
  //   so an answer they've caught on to stops being a candidate.
  // The game itself never sees today's: the API sends master: null until the
  // next day, and says which ball each throw was (see hiddenMaster).
  var RANDOM_POOL_MIN = 12;
  var MASTER_TIE_MARGIN = 0.02;
  var MASTER_MIX_MARGIN = 0.12;
  var MASTER_MIX_MIN = 6;
  var MASTER_MIX_FRESH_MIN = 3;
  var MASTER_MIX_NEW_CHANCE = 0.25;
  var MASTER_MIX_NEW_MAX = 2;
  var LAST_OLDER_ID = 721; // the last Gen 6 Pokemon

  function randInt(n) {
    return Math.floor(Math.random() * n);
  }

  // A repeatable random number source (0 to 1) from a string.
  function seededRandom(text) {
    var h = 2166136261;
    for (var i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return function () {
      h = (h + 0x6D2B79F5) | 0;
      var t = Math.imul(h ^ (h >>> 15), 1 | h);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // pool: [{ id, popularityScore }]. The ids that could be the Master Ball,
  // leaving out taken (a Set): the most obscure left and its near-ties.
  function masterCandidates(pool, taken) {
    var left = pool.filter(function (e) { return !taken || !taken.has(e.id); });
    if (!left.length) left = pool;
    var top = -Infinity;
    left.forEach(function (e) { if (e.popularityScore > top) top = e.popularityScore; });
    return left
      .filter(function (e) { return e.popularityScore >= top - MASTER_TIE_MARGIN; })
      .map(function (e) { return e.id; })
      .sort(function (a, b) { return a - b; }); // a fixed order, so a seed always lands the same
  }

  // The masterMix version of masterCandidates. isNew(id): a Gen 7-9 Pokemon.
  // recent: ids that were Master Balls on nearby days, nearest first. rand: 0-1.
  function mixedMasterCandidates(pool, taken, recent, isNew, rand) {
    var ranked = pool.slice().sort(function (a, b) { return b.popularityScore - a.popularityScore || a.id - b.id; });
    // Never from the popular half (unless every rare answer is taken).
    var rare = ranked.slice(0, Math.max(1, Math.ceil(ranked.length / 2)));
    var without = function (list, ids) { return list.filter(function (e) { return !ids.has(e.id); }); };
    var left = without(rare, taken);
    if (!left.length) left = without(ranked, taken);
    if (!left.length) left = ranked;
    var need = Math.min(MASTER_MIX_FRESH_MIN, left.length);
    for (var keep = recent.length; keep > 0; keep = Math.floor(keep * 0.75)) {
      var fresh = without(left, new Set(recent.slice(0, keep)));
      if (fresh.length >= need) { left = fresh; break; }
    }

    var newer = left.filter(function (e) { return isNew(e.id); });
    var older = left.filter(function (e) { return !isNew(e.id); });
    var newTaken = 0;
    taken.forEach(function (id) { if (isNew(id)) newTaken++; });
    var share = pool.filter(function (e) { return isNew(e.id); }).length / pool.length;
    var chance = newTaken >= MASTER_MIX_NEW_MAX ? 0 : Math.min(share, MASTER_MIX_NEW_CHANCE);
    var roll = rand();
    var from = !older.length ? newer : !newer.length ? older : roll < chance ? newer : older;
    var top = from[0].popularityScore;
    return from
      .filter(function (e, i) { return i < MASTER_MIX_MIN || e.popularityScore >= top - MASTER_MIX_MARGIN; })
      .map(function (e) { return e.id; })
      .sort(function (a, b) { return a - b; });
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
  // enough to be a typo, by counting edits. An edit is one letter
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

  function shinySpriteUrl(id) {
    return "https://cdn.jsdelivr.net/gh/PokeAPI/sprites@master/sprites/pokemon/shiny/" + id + ".png";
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
  // forcePoke (optional): Set of ids that are Poké Balls regardless of rank.
  // masterId (optional): the Master Ball answer, whatever its rank; the rest
  // are ranked below it.
  // ballMix (optional): the ballMix rule is on.
  // hiddenMaster (optional): the Master Ball isn't known here, so nothing is
  // one: the most obscure answers are Ultra Balls.
  // named (optional, namedSlots rule): { ids: Set of the ids players have
  // given today, share: how much of a ball slot each other answer takes up,
  // ceiling: each ball's share of the slots, if not BALL_MIX_CEILING }.
  // Today's picks make the answers nobody has given look the most obscure, so
  // left alone they'd fill every rare slot and no real answer could get an
  // Ultra Ball. So the unnamed answers take up less of a slot the more
  // players have finished, and each ball keeps the same share of the slots.
  function assignPoolTiers(pool, forcePoke, masterId, ballMix, named, hiddenMaster) {
    var sorted = pool.slice().sort(function (a, b) { return b.popularityScore - a.popularityScore; });
    var n = sorted.length;
    var slotsOf = function (entry) { return named.ids.has(entry.id) || entry.id === masterId ? 1 : named.share; };
    if (named) n = sorted.reduce(function (sum, entry) { return sum + slotsOf(entry); }, 0);
    var masterCount = MASTER_BALL_COUNT;
    // The last rank (1 = most obscure) of each ball under the ballMix rule.
    var lastRank = null;
    if (ballMix) {
      var ceiling = (named && named.ceiling) || BALL_MIX_CEILING;
      var upTo = function (share) { return Math.floor(share * n + 1e-9); };
      var ultraEnd = Math.max(upTo(ceiling.ultra), masterCount + Math.min(MIN_ULTRA_BALLS, Math.floor((n - masterCount) / 2)));
      var greatEnd = Math.max(upTo(ceiling.great), ultraEnd + upTo(ceiling.great) - upTo(ceiling.ultra));
      lastRank = { ultra: ultraEnd, great: greatEnd, premier: Math.max(upTo(ceiling.premier), greatEnd) };
    }
    var locked = masterId != null && sorted.some(function (e) { return e.id === masterId; });
    if (locked) {
      sorted = sorted.filter(function (e) { return e.id === masterId; })
        .concat(sorted.filter(function (e) { return e.id !== masterId; }));
      forcePoke = forcePoke && new Set(Array.from(forcePoke).filter(function (id) { return id !== masterId; }));
    }

    var byId = new Map();
    var taken = 0; // slots used by the answers ahead of this one
    sorted.forEach(function (entry, index) {
      var rank = index + 1; // 1 = most obscure
      if (named) {
        rank = Math.floor(taken + 1e-9) + 1;
        taken += slotsOf(entry);
      }
      var rarityFraction = rank / n;
      var key;
      if (forcePoke && forcePoke.has(entry.id)) key = "poke";
      else if (rank <= masterCount) key = hiddenMaster ? "ultra" : "master";
      else if (lastRank) key = rank <= lastRank.ultra ? "ultra" : rank <= lastRank.great ? "great" : rank <= lastRank.premier ? "premier" : "poke";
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
  // as fully obscure (1), and the rest by the square root of their picks
  // against the most-picked's, so one runaway favourite (30 picks) doesn't
  // make a 5-pick answer look obscure (crowd: the crowdPicks rule is on;
  // before it, the rest were a straight share of the most-picked's). runs:
  // runs finished today. Without picks, or with fewer than PLAYER_MIN_RUNS
  // runs, the pool is returned unchanged.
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

  function blendPicks(pool, picks, runs, crowd) {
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
      var share = (picks[e.id] || 0) / most;
      var obscurity = 1 - (crowd ? Math.sqrt(share) : share);
      return { id: e.id, popularityScore: w * obscurity + (1 - w) * e.popularityScore };
    });
  }

  // Ids picked by at least COMMON_PICK_SHARE of a question's answers today,
  // once COMMON_PICK_MIN_RUNS runs are in; otherwise null. bigPoolOnly (the
  // commonPool rule): also null unless the pool is over COMMON_PICK_MIN_POOL.
  function commonPicks(pool, picks, runs, bigPoolOnly) {
    if (!picks || !runs || runs < COMMON_PICK_MIN_RUNS) return null;
    if (bigPoolOnly && pool.length <= COMMON_PICK_MIN_POOL) return null;
    var total = 0;
    pool.forEach(function (e) { total += picks[e.id] || 0; });
    if (!total) return null;
    var common = new Set();
    pool.forEach(function (e) {
      if ((picks[e.id] || 0) >= COMMON_PICK_SHARE * total) common.add(e.id);
    });
    return common;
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
    // Extra facts and hand-made lists (optional: questions that need them
    // refuse to build without them).
    var g = typeof window !== "undefined" ? window : {};
    this.extra = dataset.extra || g.QWILLION_POKEMON_EXTRA || null;
    this.lists = dataset.lists || g.QWILLION_POKEMON_LISTS || null;
    this.movesData = dataset.moves || null; // read lazily, see _needMoves
    this._bstSummary = this._buildBstSummary();
    this.popularity = this._buildPopularity(dataset.survey, dataset.bulbapedia, dataset.googletrends);
    this._buildTypeIndex();
    this._buildStageIndex();
    this.current = null;
    this.rulesDate = null; // see startRun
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
  //   { kind: "bst", direction: "higher", value: 500 }
  //   { kind: "top-stat", stat: "speed" }
  //   { kind: "type-region", type: "fire", region: "johto" }
  //   { kind: "type-stat", type: "fire", stat: "speed", direction: "higher", value: 100 }
  //   { kind: "size", measure: "height" | "weight", direction: "higher", value: 2 }   (m / kg)
  //   { kind: "ability", ability: "26" }      (ability id, see data/pokemon-extra.js)
  //   { kind: "category", category: "legendary" }   (see CATEGORIES)
  //   { kind: "trainer", who: "elite-four" }   (a TRAINER_GROUPS key or a trainer's key)
  //   { kind: "stat-compare", stat: "attack", other: "special-attack" }
  //   { kind: "letter", letter: "Q" }
  //   { kind: "color", color: "pink" }
  //   { kind: "move", move: "57" }            (move id, see data/pokemon-moves.js)
  //   { kind: "weak", type: "ice", times: 2 | 4 }   (2 = weak at all, 4 = only 4x)
  //   { kind: "immune", type: "ground" }   (by typing or by an ability)
  //   { kind: "one-weakness" }, { kind: "one-ability" }, { kind: "balanced" }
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
    if (kind === "bst") {
      var b = this._bstSummary;
      var bstTiers = [b.mean - b.stdev, b.mean - 0.5 * b.stdev, b.mean, b.mean + 0.5 * b.stdev, b.mean + b.stdev];
      return { kind: kind, direction: Math.random() < 0.5 ? "higher" : "lower", value: Math.round(bstTiers[randInt(bstTiers.length)] / 10) * 10 };
    }
    if (kind === "top-stat") return { kind: kind, stat: STAT_KEYS[randInt(STAT_KEYS.length)] };
    if (kind === "type-region" || kind === "type-stat") {
      var combo, tries = 0;
      do {
        var type = this.allTypes[randInt(this.allTypes.length)];
        if (kind === "type-region") {
          combo = { kind: kind, type: type, region: REGION_DEX_RANGES[randInt(REGION_DEX_RANGES.length)].key };
        } else {
          var stat = STAT_KEYS[randInt(STAT_KEYS.length)];
          var statTiers = this._tiersForStat(stat);
          combo = { kind: kind, type: type, stat: stat, direction: Math.random() < 0.5 ? "higher" : "lower", value: statTiers[randInt(statTiers.length)] };
        }
        tries++;
      } while (this.buildQuestion(combo).poolIds.length < COMBO_POOL_MIN && tries < 30);
      return combo;
    }
    if (kind === "size") {
      var measure = Math.random() < 0.5 ? "height" : "weight";
      var sizes = SIZE_MEASURES[measure].suggested;
      return { kind: kind, measure: measure, direction: Math.random() < 0.5 ? "higher" : "lower", value: sizes[randInt(sizes.length)] };
    }
    if (kind === "ability") {
      var abilities = this.abilityOptions().filter(function (a) { return a.count >= ABILITY_POOL_MIN && a.count <= ABILITY_POOL_MAX; });
      return { kind: kind, ability: abilities[randInt(abilities.length)].key };
    }
    if (kind === "category") return { kind: kind, category: CATEGORIES[randInt(CATEGORIES.length)].key };
    if (kind === "trainer") return { kind: kind, who: TRAINER_GROUPS[randInt(TRAINER_GROUPS.length)].key };
    if (kind === "stat-compare") {
      var a = randInt(STAT_KEYS.length), b = (a + 1 + randInt(STAT_KEYS.length - 1)) % STAT_KEYS.length;
      return { kind: kind, stat: STAT_KEYS[a], other: STAT_KEYS[b] };
    }
    if (kind === "letter") {
      var letters = this.letterOptions().filter(function (l) { return l.count >= LETTER_POOL_MIN; });
      return { kind: kind, letter: letters[randInt(letters.length)].key };
    }
    if (kind === "color") {
      var colors = this.colorOptions();
      return { kind: kind, color: colors[randInt(colors.length)].key };
    }
    if (kind === "move") {
      var moves = this.moveOptions().filter(function (m) { return m.count >= MOVE_POOL_MIN && m.count <= MOVE_POOL_MAX; });
      return { kind: kind, move: moves[randInt(moves.length)].key };
    }
    if (kind === "weak") {
      var times = Math.random() < 0.5 ? 2 : 4;
      var weakTypes = this.weakOptions(times);
      return { kind: kind, type: weakTypes[randInt(weakTypes.length)].key, times: times };
    }
    if (kind === "immune") {
      var immuneTypes = this.immuneOptions();
      return { kind: kind, type: immuneTypes[randInt(immuneTypes.length)].key };
    }
    if (kind === "one-weakness" || kind === "one-ability" || kind === "balanced") return { kind: kind };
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
      case "bst":
        if (spec.direction !== "higher" && spec.direction !== "lower") throw new Error("Bad stat direction: " + spec.direction);
        if (typeof spec.value !== "number" || !isFinite(spec.value)) throw new Error("Bad stat total: " + spec.value);
        generated = this._bstQuestion(spec); break;
      case "top-stat":
        if (!STAT_LABELS[spec.stat]) throw new Error("Unknown stat: " + spec.stat);
        generated = this._topStatQuestion(spec); break;
      case "type-region":
        if (this.allTypes.indexOf(spec.type) === -1) throw new Error("Unknown type: " + spec.type);
        if (!REGION_DEX_RANGES.some(function (r) { return r.key === spec.region; })) throw new Error("Unknown region: " + spec.region);
        generated = this._typeRegionQuestion(spec); break;
      case "type-stat":
        if (this.allTypes.indexOf(spec.type) === -1) throw new Error("Unknown type: " + spec.type);
        if (!STAT_LABELS[spec.stat]) throw new Error("Unknown stat: " + spec.stat);
        if (spec.direction !== "higher" && spec.direction !== "lower") throw new Error("Bad stat direction: " + spec.direction);
        if (typeof spec.value !== "number" || !isFinite(spec.value)) throw new Error("Bad stat value: " + spec.value);
        generated = this._typeStatQuestion(spec); break;
      case "size":
        if (!SIZE_MEASURES[spec.measure]) throw new Error("Unknown measure: " + spec.measure);
        if (spec.direction !== "higher" && spec.direction !== "lower") throw new Error("Bad direction: " + spec.direction);
        if (typeof spec.value !== "number" || !isFinite(spec.value) || spec.value <= 0) throw new Error("Bad size: " + spec.value);
        generated = this._sizeQuestion(spec); break;
      case "ability":
        if (!this._needExtra().abilities[spec.ability]) throw new Error("Unknown ability: " + spec.ability);
        generated = this._abilityQuestion(spec); break;
      case "category":
        if (!categoryDef(spec.category)) throw new Error("Unknown category: " + spec.category);
        generated = this._categoryQuestion(spec); break;
      case "trainer":
        generated = this._trainerQuestion(spec); break;
      case "stat-compare":
        if (!STAT_LABELS[spec.stat] || !STAT_LABELS[spec.other] || spec.stat === spec.other) {
          throw new Error("Bad stats to compare: " + spec.stat + ", " + spec.other);
        }
        generated = this._statCompareQuestion(spec); break;
      case "letter":
        if (typeof spec.letter !== "string" || !/^[A-Z]$/.test(spec.letter)) throw new Error("Bad letter: " + spec.letter);
        generated = this._letterQuestion(spec); break;
      case "color":
        if (!this.colorOptions().some(function (c) { return c.key === spec.color; })) throw new Error("Unknown colour: " + spec.color);
        generated = this._colorQuestion(spec); break;
      case "move":
        if (!this._needMoves().names[spec.move]) throw new Error("Unknown move: " + spec.move);
        generated = this._moveQuestion(spec); break;
      case "weak":
        if (this.allTypes.indexOf(spec.type) === -1) throw new Error("Unknown type: " + spec.type);
        if (spec.times !== 2 && spec.times !== 4) throw new Error("Bad weakness: " + spec.times);
        generated = this._weakQuestion(spec); break;
      case "immune":
        if (this.allTypes.indexOf(spec.type) === -1) throw new Error("Unknown type: " + spec.type);
        generated = this._immuneQuestion(spec); break;
      case "one-weakness": generated = this._oneWeaknessQuestion(); break;
      case "one-ability": generated = this._oneAbilityQuestion(); break;
      case "balanced": generated = this._balancedQuestion(); break;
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
          ", not " + direction + " than " + x + ". Try again.";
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
          " type, not " + label + ". Try again.";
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
          " type, not " + label + ". Try again.";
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
          return p.name + " doesn't evolve, so it isn't a " + ordinal + "-stage Pokémon. Try again.";
        }
        return p.name + " is a " + ordinalWord(p.stage) + "-stage Pokémon, not " + ordinal + ". Try again.";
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
        return p.name + " is part of an evolution line. Try again.";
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
          ", not " + name + ". Try again.";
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

  // ---------- Newer question kinds ----------

  function aOrAn(word) {
    return /^[aeiou]/i.test(word) ? "an" : "a";
  }

  function bstOf(p) {
    return STAT_KEYS.reduce(function (sum, k) { return sum + p.stats[k]; }, 0);
  }

  function categoryDef(key) {
    return CATEGORIES.filter(function (c) { return c.key === key; })[0] || null;
  }

  function trainerGroup(key) {
    return TRAINER_GROUPS.filter(function (g) { return g.key === key; })[0] || null;
  }

  QwillionQuiz.prototype._buildBstSummary = function () {
    var totals = [];
    this.byId.forEach(function (p) { totals.push(bstOf(p)); });
    var mean = totals.reduce(function (a, b) { return a + b; }, 0) / totals.length;
    var variance = totals.reduce(function (a, b) { return a + (b - mean) * (b - mean); }, 0) / totals.length;
    return { mean: mean, stdev: Math.sqrt(variance), min: Math.min.apply(null, totals), max: Math.max.apply(null, totals) };
  };

  QwillionQuiz.prototype._needExtra = function () {
    if (!this.extra) throw new Error("Extra Pokémon data (data/pokemon-extra.js) isn't loaded");
    return this.extra;
  };

  QwillionQuiz.prototype._needLists = function () {
    if (!this.lists) throw new Error("Pokémon lists (data/pokemon-lists.js) aren't loaded");
    return this.lists;
  };

  QwillionQuiz.prototype._extraOf = function (p) {
    return this._needExtra().pokemon[p.id] || { h: 0, w: 0, a: [], c: [] };
  };

  // Matches a hand-made list of ids. With anyForm, every form of a listed
  // species counts; without, a regional form counts only if listed itself,
  // and another form only if listed or its species has no named forms.
  // Either way, a species' plain name counts if any non-regional form of it
  // is listed ("Lycanroc" for Ash, who had a Dusk Lycanroc).
  QwillionQuiz.prototype._listMatcher = function (ids, anyForm) {
    var set = new Set(ids);
    var byId = this.byId;
    var formBases = new Set();
    ids.forEach(function (id) {
      var p = byId.get(id);
      if (p && p.baseSpeciesId && !p.region) formBases.add(p.baseSpeciesId);
    });
    return function (p) {
      if (set.has(p.id) || formBases.has(p.id)) return true;
      if (!p.baseSpeciesId || !set.has(p.baseSpeciesId)) return false;
      if (anyForm) return true;
      var base = byId.get(p.baseSpeciesId);
      return !p.region && !(base && base.formWords);
    };
  };

  QwillionQuiz.prototype._bstQuestion = function (spec) {
    var x = spec.value, direction = spec.direction;
    function matches(p) { var t = bstOf(p); return direction === "higher" ? t > x : t < x; }
    return {
      text: "Name a Pokémon with a base stat total " + direction + " than " + x + ".",
      poolIds: this._idsWhere(matches),
      checker: matches,
      detail: function (p) { return "Base stat total: " + bstOf(p); },
      wrongMessage: function (p) {
        return p.name + "'s base stat total is " + bstOf(p) + ", not " + direction + " than " + x + ". Try again.";
      }
    };
  };

  QwillionQuiz.prototype._topStatQuestion = function (spec) {
    var stat = spec.stat, label = STAT_LABELS[stat];
    function highest(p) { return Math.max.apply(null, STAT_KEYS.map(function (k) { return p.stats[k]; })); }
    function topStats(p) {
      var max = highest(p);
      return STAT_KEYS.filter(function (k) { return p.stats[k] === max; }).map(function (k) { return STAT_LABELS[k]; });
    }
    function matches(p) { return p.stats[stat] === highest(p); }
    return {
      text: "Name a Pokémon whose highest base stat is " + label + " (ties count).",
      poolIds: this._idsWhere(matches),
      checker: matches,
      detail: function (p) { return "Highest stat: " + topStats(p).join("/") + " (" + highest(p) + ")"; },
      wrongMessage: function (p) {
        return p.name + "'s highest stat is " + topStats(p).join("/") + " (" + highest(p) + "), not " + label +
          " (" + p.stats[stat] + "). Try again.";
      }
    };
  };

  QwillionQuiz.prototype._typeRegionQuestion = function (spec) {
    var type = spec.type, typeLabel = titleCase(type) + "-type";
    var region = REGION_DEX_RANGES.filter(function (r) { return r.key === spec.region; })[0];
    function hasType(p) { return p.types.indexOf(type) !== -1; }
    function fromRegion(p) { return originsOf(p).indexOf(region.key) !== -1; }
    function matches(p) { return hasType(p) && fromRegion(p); }
    return {
      text: "Name " + aOrAn(typeLabel) + " " + typeLabel + " Pokémon that originated in " + region.name + ".",
      poolIds: this._idsWhere(matches),
      checker: matches,
      detail: function (p) { return p.types.map(titleCase).join("/") + " type, from " + region.name; },
      wrongMessage: function (p) {
        if (!hasType(p)) return p.name + " is " + p.types.map(titleCase).join("/") + " type, not " + typeLabel + ". Try again.";
        return p.name + " originated in " + originsOf(p).map(regionName).join("/") + ", not " + region.name + ". Try again.";
      }
    };
  };

  QwillionQuiz.prototype._typeStatQuestion = function (spec) {
    var type = spec.type, typeLabel = titleCase(type) + "-type";
    var stat = spec.stat, label = STAT_LABELS[stat], x = spec.value, direction = spec.direction;
    function hasType(p) { return p.types.indexOf(type) !== -1; }
    function statOk(p) { return direction === "higher" ? p.stats[stat] > x : p.stats[stat] < x; }
    function matches(p) { return hasType(p) && statOk(p); }
    return {
      text: "Name " + aOrAn(typeLabel) + " " + typeLabel + " Pokémon with " + direction + " than " + x + " " + label + ".",
      poolIds: this._idsWhere(matches),
      checker: matches,
      detail: function (p) { return p.types.map(titleCase).join("/") + " type, " + label + ": " + p.stats[stat]; },
      wrongMessage: function (p) {
        if (!hasType(p)) return p.name + " is " + p.types.map(titleCase).join("/") + " type, not " + typeLabel + ". Try again.";
        return p.name + "'s " + label + " is " + p.stats[stat] + ", not " + direction + " than " + x + ". Try again.";
      }
    };
  };

  QwillionQuiz.prototype._sizeQuestion = function (spec) {
    var m = SIZE_MEASURES[spec.measure], x = spec.value, higher = spec.direction === "higher";
    var self = this;
    this._needExtra();
    function size(p) { return self._extraOf(p)[m.field] / m.scale; }
    function matches(p) { return higher ? size(p) > x : size(p) < x; }
    var word = higher ? m.more : m.less;
    return {
      text: "Name a Pokémon " + word + " than " + x + " " + m.unit + ".",
      poolIds: this._idsWhere(matches),
      checker: matches,
      detail: function (p) { return m.label + ": " + size(p) + " " + m.unit; },
      wrongMessage: function (p) {
        return p.name + " is " + size(p) + " " + m.unit + ", not " + word + " than " + x + " " + m.unit + ". Try again.";
      }
    };
  };

  QwillionQuiz.prototype._abilityQuestion = function (spec) {
    var extra = this._needExtra(), self = this;
    var id = Number(spec.ability), name = extra.abilities[spec.ability];
    function abilitiesOf(p) { return self._extraOf(p).a; }
    function matches(p) { return abilitiesOf(p).indexOf(id) !== -1; }
    return {
      text: "Name a Pokémon that can have the ability " + name + " (hidden and past abilities count).",
      poolIds: this._idsWhere(matches),
      checker: matches,
      detail: function () { return "Ability: " + name; },
      wrongMessage: function (p) {
        var names = abilitiesOf(p).map(function (a) { return extra.abilities[a]; });
        return p.name + " can't have " + name + (names.length ? " (its abilities: " + names.join(", ") + ")" : "") + ". Try again.";
      }
    };
  };

  function typesText(p) { return p.types.map(titleCase).join("/"); }

  QwillionQuiz.prototype._weakQuestion = function (spec) {
    var type = spec.type, label = titleCase(type), four = spec.times === 4;
    function matches(p) { return four ? damageTo(p, type) === 4 : damageTo(p, type) > 1; }
    return {
      text: four ? "Name a Pokémon that takes 4x damage from " + label + " (going by typing, not abilities)."
        : "Name a Pokémon that is weak to " + label + " (going by typing, not abilities).",
      poolIds: this._idsWhere(matches),
      checker: matches,
      detail: function (p) { return typesText(p) + " type, takes " + damageTo(p, type) + "x from " + label; },
      wrongMessage: function (p) {
        return p.name + " is " + typesText(p) + " type and takes " + damageTo(p, type) + "x damage from " + label + ". Try again.";
      }
    };
  };

  // Why p can be immune to a type: its typing, or the abilities (current or
  // past) that block it. Null if it can't be.
  QwillionQuiz.prototype._immunityOf = function (p, type) {
    var damage = damageTo(p, type);
    if (damage === 0) return { typing: true, abilities: [] };
    var blockers = IMMUNITY_ABILITIES[type] || [];
    var found = this._extraOf(p).a.filter(function (a) {
      return blockers.indexOf(a) !== -1 || (a === WONDER_GUARD && damage <= 1);
    });
    return found.length ? { typing: false, abilities: found } : null;
  };

  QwillionQuiz.prototype._immuneQuestion = function (spec) {
    var extra = this._needExtra(), self = this, type = spec.type, label = titleCase(type);
    function matches(p) { return !!self._immunityOf(p, type); }
    return {
      text: "Name a Pokémon that can be immune to " + label + " by its typing OR an ability (hidden and past abilities count, Megas don't).",
      poolIds: this._idsWhere(matches),
      checker: matches,
      detail: function (p) {
        var why = self._immunityOf(p, type);
        if (why.typing) return "Immune by typing: " + typesText(p);
        var old = self._extraOf(p).old || [];
        return "Immune by ability: " + why.abilities.map(function (a) {
          return extra.abilities[a] + (old.indexOf(a) !== -1 ? " (past games)" : "");
        }).join(", ");
      },
      wrongMessage: function (p) {
        return p.name + " is " + typesText(p) + " type and has no ability that makes it immune to " + label + ". Try again.";
      }
    };
  };

  QwillionQuiz.prototype._oneWeaknessQuestion = function () {
    var types = this.allTypes;
    function weaknesses(p) { return types.filter(function (t) { return damageTo(p, t) > 1; }); }
    function matches(p) { return weaknesses(p).length === 1; }
    return {
      text: "Name a Pokémon that is weak to only one type (going by typing, not abilities).",
      poolIds: this._idsWhere(matches),
      checker: matches,
      detail: function (p) { return "Only weak to " + titleCase(weaknesses(p)[0]); },
      wrongMessage: function (p) {
        return p.name + " is weak to " + weaknesses(p).map(titleCase).join(", ") + ". Try again.";
      }
    };
  };

  QwillionQuiz.prototype._oneAbilityQuestion = function () {
    var extra = this._needExtra(), self = this;
    function current(p) {
      var e = self._extraOf(p), old = e.old || [];
      return e.a.filter(function (a) { return old.indexOf(a) === -1; });
    }
    function matches(p) { return current(p).length === 1; }
    return {
      text: "Name a Pokémon with only one possible ability (hidden abilities count, past ones and Megas don't).",
      poolIds: this._idsWhere(matches),
      checker: matches,
      detail: function (p) { return "Only ability: " + extra.abilities[current(p)[0]]; },
      wrongMessage: function (p) {
        return p.name + " can have " + current(p).map(function (a) { return extra.abilities[a]; }).join(", ") + ". Try again.";
      }
    };
  };

  QwillionQuiz.prototype._balancedQuestion = function () {
    function matches(p) { return STAT_KEYS.every(function (k) { return p.stats[k] === p.stats.hp; }); }
    return {
      text: "Name a Pokémon whose six base stats are all the same.",
      poolIds: this._idsWhere(matches),
      checker: matches,
      detail: function (p) { return "Every base stat is " + p.stats.hp; },
      wrongMessage: function (p) {
        var v = STAT_KEYS.map(function (k) { return p.stats[k]; });
        return p.name + "'s base stats range from " + Math.min.apply(null, v) + " to " + Math.max.apply(null, v) + ". Try again.";
      }
    };
  };

  QwillionQuiz.prototype._categoryQuestion = function (spec) {
    var c = categoryDef(spec.category), self = this, matches;
    if (c.fact) {
      this._needExtra();
      matches = function (p) { return self._extraOf(p).c.indexOf(c.fact) !== -1; };
    } else if (c.list) {
      matches = this._listMatcher(this._needLists().categories[c.list], true);
    } else {
      // Species with a regional form (in one region, or any), and the forms.
      var bases = new Set();
      this.byId.forEach(function (p) {
        if (p.region && p.baseSpeciesId && (c.regional === true || p.region === c.regional)) bases.add(p.baseSpeciesId);
      });
      matches = function (p) {
        if (bases.has(p.id)) return true;
        return !!p.region && bases.has(p.baseSpeciesId) && (c.regional === true || p.region === c.regional);
      };
    }
    return {
      text: c.text,
      poolIds: this._idsWhere(matches),
      checker: matches,
      detail: function () { return c.detail; },
      wrongMessage: function (p) { return p.name + " " + c.not + ". Try again."; }
    };
  };

  // Trainers (and their teams) a "who" covers: a group key or one trainer.
  QwillionQuiz.prototype._trainerTeams = function (who) {
    var trainers = this._needLists().trainers;
    var group = trainerGroup(who);
    var teams = [];
    trainers.forEach(function (t) {
      t.teams.forEach(function (team) {
        if (group ? team.group === group.key : t.key === who) teams.push({ name: t.name, ids: team.ids });
      });
    });
    if (!teams.length) throw new Error("Unknown trainer: " + who);
    return teams;
  };

  QwillionQuiz.prototype._trainerQuestion = function (spec) {
    var group = trainerGroup(spec.who);
    var teams = this._trainerTeams(spec.who);
    var self = this;
    var matchers = teams.map(function (t) { return { name: t.name, matches: self._listMatcher(t.ids, false) }; });
    var trainerName = teams[0].name;
    function users(p) {
      var names = [];
      matchers.forEach(function (m) { if (m.matches(p) && names.indexOf(m.name) === -1) names.push(m.name); });
      return names;
    }
    function matches(p) { return matchers.some(function (m) { return m.matches(p); }); }
    return {
      text: group ? group.text : "Name a Pokémon " + trainerName + " uses in the main games.",
      poolIds: this._idsWhere(matches),
      checker: matches,
      detail: function (p) {
        if (spec.who === "ash") return "One of Ash's Pokémon";
        var names = users(p);
        return "Used by " + names.slice(0, 3).join(", ") + (names.length > 3 ? " and " + (names.length - 3) + " more" : "");
      },
      wrongMessage: function (p) {
        return p.name + " " + (group ? group.not : "isn't on " + trainerName + "'s team") + ". Try again.";
      }
    };
  };

  QwillionQuiz.prototype._statCompareQuestion = function (spec) {
    var a = spec.stat, b = spec.other, la = STAT_LABELS[a], lb = STAT_LABELS[b];
    function matches(p) { return p.stats[a] > p.stats[b]; }
    return {
      text: "Name a Pokémon with higher " + la + " than " + lb + ".",
      poolIds: this._idsWhere(matches),
      checker: matches,
      detail: function (p) { return la + " " + p.stats[a] + " vs " + lb + " " + p.stats[b]; },
      wrongMessage: function (p) {
        return p.name + "'s " + la + " (" + p.stats[a] + ") isn't higher than its " + lb + " (" + p.stats[b] + "). Try again.";
      }
    };
  };

  // The name a letter question goes by: the species' own name, so "Alolan
  // Vulpix" and "Heat Rotom" start with V and R.
  QwillionQuiz.prototype._speciesName = function (p) {
    var base = p.baseSpeciesId && this.byId.get(p.baseSpeciesId);
    return base ? base.name : p.name;
  };

  function firstLetter(name) {
    var n = normalizeName(name);
    return n ? n.charAt(0).toUpperCase() : "";
  }

  QwillionQuiz.prototype._letterQuestion = function (spec) {
    var self = this, letter = spec.letter;
    function matches(p) { return firstLetter(self._speciesName(p)) === letter; }
    return {
      text: "Name a Pokémon whose name starts with " + letter + ".",
      poolIds: this._idsWhere(matches),
      checker: matches,
      detail: function (p) { return "Starts with " + letter; },
      wrongMessage: function (p) {
        return self._speciesName(p) + " starts with " + firstLetter(self._speciesName(p)) + ", not " + letter + ". Try again.";
      }
    };
  };

  QwillionQuiz.prototype._colorQuestion = function (spec) {
    var self = this, color = spec.color, label = titleCase(color);
    this._needExtra();
    function colorOf(p) { return self._extraOf(p).col; }
    function matches(p) { return colorOf(p) === color; }
    return {
      text: "Name a Pokémon whose Pokédex colour is " + label + " (regional and other forms don't count).",
      poolIds: this._idsWhere(matches),
      checker: matches,
      detail: function () { return "Pokédex colour: " + label; },
      wrongMessage: function (p) {
        if (!colorOf(p)) return p.name + " is a form, and forms don't have a Pokédex colour of their own. Try again.";
        return p.name + "'s Pokédex colour is " + titleCase(colorOf(p)) + ", not " + label + ". Try again.";
      }
    };
  };

  QwillionQuiz.prototype._needMoves = function () {
    if (this._moves) return this._moves;
    var g = typeof window !== "undefined" ? window : {};
    var data = this.movesData || g.QWILLION_POKEMON_MOVES;
    if (!data) throw new Error("Move data (data/pokemon-moves.js) isn't loaded");
    // Learner lists are base-36 gaps between ascending ids (see the generator).
    var learners = {};
    Object.keys(data.learners).forEach(function (m) {
      var prev = 0;
      learners[m] = new Set(data.learners[m].split(".").map(function (d) { prev += parseInt(d, 36); return prev; }));
    });
    this._moves = { names: data.names, learners: learners };
    return this._moves;
  };

  QwillionQuiz.prototype._moveQuestion = function (spec) {
    var moves = this._needMoves(), name = moves.names[spec.move], learners = moves.learners[spec.move];
    function matches(p) { return learners.has(p.id); }
    return {
      text: "Name a Pokémon that can learn " + name + " (in any game).",
      poolIds: this._idsWhere(matches),
      checker: matches,
      detail: function () { return "Learns " + name; },
      wrongMessage: function (p) { return p.name + " can't learn " + name + " in any game. Try again."; }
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
      stages: this.stageNumbers.map(function (n) { return { key: n, label: titleCase(ordinalWord(n)) + " stage" }; }),
      bst: { min: this._bstSummary.min, max: this._bstSummary.max, suggested: [300, 400, 450, 500, 550, 600] },
      sizes: Object.keys(SIZE_MEASURES).map(function (k) {
        var m = SIZE_MEASURES[k];
        return { key: k, label: m.label + " (" + m.unit + ")", unit: m.unit, more: m.more, less: m.less, suggested: m.suggested };
      }),
      abilities: this.extra ? this.abilityOptions() : [],
      categories: CATEGORIES.map(function (c) { return { key: c.key, label: c.label }; }),
      trainers: this.trainerOptions(),
      letters: this.letterOptions(),
      colors: this.extra ? this.colorOptions() : [],
      moves: this._hasMoves() ? this.moveOptions() : [],
      weak: { 2: this.weakOptions(2), 4: this.weakOptions(4) },
      immune: this.extra ? this.immuneOptions() : []
    };
  };

  QwillionQuiz.prototype._hasMoves = function () {
    try { this._needMoves(); return true; } catch (err) { return false; }
  };

  // Types with enough answers for a weakness (2x or 4x) or immunity question.
  QwillionQuiz.prototype._matchupOptions = function (specFor) {
    var self = this;
    return this.allTypes.map(function (t) {
      return { key: t, label: titleCase(t), count: self.buildQuestion(specFor(t)).poolIds.length };
    }).filter(function (t) { return t.count >= MATCHUP_POOL_MIN; });
  };
  QwillionQuiz.prototype.weakOptions = function (times) {
    return this._matchupOptions(function (t) { return { kind: "weak", type: t, times: times }; });
  };
  QwillionQuiz.prototype.immuneOptions = function () {
    return this._matchupOptions(function (t) { return { kind: "immune", type: t }; });
  };

  // A to Z, with how many Pokemon start with each.
  QwillionQuiz.prototype.letterOptions = function () {
    var counts = {}, self = this;
    this.byId.forEach(function (p) { var l = firstLetter(self._speciesName(p)); counts[l] = (counts[l] || 0) + 1; });
    return "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map(function (l) { return { key: l, label: l, count: counts[l] || 0 }; })
      .filter(function (l) { return l.count > 0; });
  };

  QwillionQuiz.prototype.colorOptions = function () {
    var extra = this._needExtra(), counts = {};
    Object.keys(extra.pokemon).forEach(function (id) { var c = extra.pokemon[id].col; if (c) counts[c] = (counts[c] || 0) + 1; });
    return Object.keys(counts).sort().map(function (c) { return { key: c, label: titleCase(c), count: counts[c] }; });
  };

  // Every move with how many Pokemon can learn it, by name.
  QwillionQuiz.prototype.moveOptions = function () {
    var moves = this._needMoves(), byId = this.byId;
    return Object.keys(moves.names).map(function (m) {
      var n = 0;
      moves.learners[m].forEach(function (id) { if (byId.has(id)) n++; });
      return { key: m, label: moves.names[m], count: n };
    }).filter(function (m) { return m.count > 0; })
      .sort(function (a, b) { return a.label < b.label ? -1 : a.label > b.label ? 1 : 0; });
  };

  // Every ability with how many Pokemon can have it, by name.
  QwillionQuiz.prototype.abilityOptions = function () {
    var extra = this._needExtra();
    var counts = {};
    this.byId.forEach(function (p) {
      (extra.pokemon[p.id] ? extra.pokemon[p.id].a : []).forEach(function (a) { counts[a] = (counts[a] || 0) + 1; });
    });
    return Object.keys(extra.abilities).map(function (k) {
      return { key: k, label: extra.abilities[k], count: counts[k] || 0 };
    }).filter(function (a) { return a.count > 0; })
      .sort(function (a, b) { return a.label < b.label ? -1 : a.label > b.label ? 1 : 0; });
  };

  // Trainer choices: the groups, then every trainer by name.
  QwillionQuiz.prototype.trainerOptions = function () {
    var out = TRAINER_GROUPS.map(function (g) { return { key: g.key, label: g.label }; });
    if (!this.lists) return out;
    var people = this.lists.trainers.filter(function (t) { return !trainerGroup(t.key); })
      .map(function (t) { return { key: t.key, label: t.name }; })
      .sort(function (a, b) { return a.label < b.label ? -1 : 1; });
    return out.concat(people);
  };

  QwillionQuiz.prototype.dualPartnersOf = function (type) {
    return this._dualPartnersOf(type);
  };

  // Rolls again (the same kind) while a question has fewer than
  // RANDOM_POOL_MIN answers: on a tiny one the Master Ball is easy to hit and
  // the same few Pokémon keep coming up. The builder can still make one.
  QwillionQuiz.prototype.randomSpec = function (kind) {
    var spec = this._randomSpec(kind);
    for (var i = 0; i < 60 && this.buildQuestion(spec).poolIds.length < RANDOM_POOL_MIN; i++) spec = this._randomSpec(spec.kind);
    return spec;
  };

  // Preview of a spec for the builder: the question text, how many answers
  // it has, how those split across ball tiers, and sample answers from the
  // common and rare ends.
  QwillionQuiz.prototype.previewQuestion = function (spec) {
    var generated = this.buildQuestion(spec);
    var master = null;
    if (this._lockedMasterOn() && generated.poolIds.length) {
      master = generated.poolIds.indexOf(Number(spec.master)) !== -1 ? Number(spec.master) : this._chooseMaster(generated);
    }
    var state = this._toQuestionState(generated, null, null, master);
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

  // [{ id, popularityScore }] for poolIds: the three lists with all-time
  // picks blended in (today's picks not yet).
  QwillionQuiz.prototype._scorePool = function (poolIds) {
    var popularity = this.popularity;
    var allTime = this.allTime;
    return poolIds.map(function (id) {
      var score = popularity.get(id);
      score = score === undefined ? UNRANKED_POPULARITY : score;
      return { id: id, popularityScore: blendAllTime(id, score, allTime) };
    });
  };

  QwillionQuiz.prototype._lockedMasterOn = function () {
    return ruleOn("lockedMaster", this.rulesDate || releaseToday());
  };

  // A Master Ball answer for a built question, at random among the most
  // obscure answers and their near-ties (see MASTER_TIE_MARGIN), leaving out
  // taken (a Set or array of ids already used by other questions). rand: a
  // 0-1 random source (default Math.random). recent (optional, masterMix
  // rule): ids to avoid if there's anything else, nearest day first. Returns an id, or null for
  // an empty pool.
  QwillionQuiz.prototype._chooseMaster = function (generated, taken, rand, recent) {
    if (!generated.poolIds.length) return null;
    rand = rand || Math.random;
    var pool = this._scorePool(generated.poolIds);
    var used = taken instanceof Set ? taken : new Set(taken || []);
    var byId = this.byId;
    var isNew = function (id) {
      var p = byId.get(id);
      return !!(p && p.region) || ((p && p.baseSpeciesId) || id) > LAST_OLDER_ID;
    };
    var mix = ruleOn("masterMix", this.rulesDate || releaseToday());
    if (mix) {
      var plain = pool.filter(function (e) {
        var p = byId.get(e.id);
        return !(p && p.baseSpeciesId && p.baseSpeciesId !== p.id && !p.region) && !used.has(e.id);
      });
      if (plain.length >= MASTER_MIX_FRESH_MIN) pool = plain;
    }
    var ids = mix
      ? mixedMasterCandidates(pool, used, recent || [], isNew, rand)
      : masterCandidates(pool, used);
    return ids[Math.floor(rand() * ids.length)];
  };

  // For the builder: a fresh Master Ball answer for spec, not one of taken
  // (the other questions' masters), and not one of recent (nearby days')
  // if it can be helped. Returns an id or null.
  QwillionQuiz.prototype.pickMaster = function (spec, taken, recent) {
    return this._chooseMaster(this.buildQuestion(spec), taken, null, recent);
  };

  // Whether the API kept a question's Master Ball to itself (master: null).
  // The game never makes up its own then: it isn't the one players are
  // scored by. The ball for each throw comes from the API (setCatchBall).
  function hiddenMaster(spec) {
    return !!spec && spec.master === null;
  }

  // The Master Ball answer a question in a run uses: the one its spec
  // stores if it's still a valid answer, else one from seed (a string; a
  // daily's date and question number) or, without a seed, at random.
  QwillionQuiz.prototype._runMaster = function (generated, spec, taken, seed) {
    var stored = spec && Number(spec.master);
    if (stored && generated.poolIds.indexOf(stored) !== -1 && !taken.has(stored)) return stored;
    return this._chooseMaster(generated, taken, seed ? seededRandom(seed) : null);
  };

  // master (optional): the locked Master Ball answer; see MASTER_TIE_MARGIN.
  // Without it (and the lockedMaster rule on), one is picked at random.
  // hidden: the Master Ball isn't known here (see hiddenMaster).
  QwillionQuiz.prototype._toQuestionState = function (generated, picks, runs, master, hidden) {
    var crowd = ruleOn("crowdPicks", this.rulesDate || releaseToday());
    var bigPoolOnly = ruleOn("commonPool", this.rulesDate || releaseToday());
    var ballMix = ruleOn("ballMix", this.rulesDate || releaseToday());
    var pool = this._scorePool(generated.poolIds);
    if (master == null && !hidden && this._lockedMasterOn()) master = this._chooseMaster(generated);
    var blended = blendPicks(pool, picks, runs, crowd);
    // namedSlots: once today's picks count toward the score at all, an
    // answer nobody has given takes up 1 - (players' share of the score /
    // its most) of a slot: about 0.85 at 10 runs, 0.15 at 280, 0.05 at 1,000.
    var named = null;
    if (ballMix && blended !== pool && ruleOn("namedSlots", this.rulesDate || releaseToday())) {
      named = {
        ids: new Set(pool.filter(function (e) { return picks[e.id] > 0; }).map(function (e) { return e.id; })),
        share: 1 - playerWeight(runs) / PLAYER_WEIGHT_MAX
      };
      if (ruleOn("steadyMix", this.rulesDate || releaseToday())) {
        var full = Math.pow(playerWeight(runs) / PLAYER_WEIGHT_MAX, STEADY_MIX_CURVE);
        named.ceiling = {};
        Object.keys(BALL_MIX_CEILING).forEach(function (k) {
          named.ceiling[k] = BALL_MIX_CEILING[k] + (STEADY_MIX_CEILING[k] - BALL_MIX_CEILING[k]) * full;
        });
      }
    }
    return {
      kind: generated.kind,
      text: generated.text,
      poolIds: generated.poolIds,
      checker: generated.checker,
      detail: generated.detail,
      wrongMessage: generated.wrongMessage,
      tierByPokemonId: assignPoolTiers(blended, crowd ? commonPicks(pool, picks, runs, bigPoolOnly) : null, master, ballMix, named, hidden),
      masterHidden: !!hidden,
      scored: blended,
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
  // date (optional): the daily's date, which decides the rules it's scored
  // by (see RULES_FROM); without it, today's.
  QwillionQuiz.prototype.startRun = function (length, specs, picks, runs, date) {
    this.rulesDate = date || null;
    if (specs) length = specs.length;
    length = length || 6;
    var usedIds = new Set();
    var questions = [];
    var locked = this._lockedMasterOn();
    var masters = new Set(); // no two questions share a Master Ball answer
    for (var i = 0; i < length; i++) {
      if (specs) {
        var built = this.buildQuestion(specs[i]);
        var hidden = locked && hiddenMaster(specs[i]);
        var master = locked && !hidden ? this._runMaster(built, specs[i], masters, date ? "master:" + date + ":" + i : null) : null;
        if (master != null) masters.add(master);
        questions.push(this._toQuestionState(built, picks && picks[i], runs, master, hidden));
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
      var randomMaster = locked ? this._chooseMaster(generated, masters) : null;
      if (randomMaster != null) masters.add(randomMaster);
      questions.push(this._toQuestionState(generated, null, null, randomMaster));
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
        message: pokemon.name + " is already on your team. Try a different Pokémon."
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

  // Playtest only (Autocomplete, js/playtest.js): catches a random valid
  // answer to the current question that isn't on the team yet, exactly as if
  // it were typed. Returns submitRunGuess's result, or null if every answer
  // is already on the team.
  QwillionQuiz.prototype.autoCatchRun = function () {
    if (!this.run) throw new Error("No active run");
    var used = this.run.usedPokemonIds;
    var byId = this.byId;
    var open = Array.from(this.run.questions[this.run.index].tierByPokemonId.keys())
      .filter(function (id) { return !used.has(id) && byId.has(id); });
    while (open.length) {
      var i = Math.floor(Math.random() * open.length);
      var result = this.submitRunGuess(byId.get(open[i]).name);
      if (result.ok) return result;
      open.splice(i, 1);
    }
    return null;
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

  // Time ran out (timedRuns rule): the question scores nothing and leaves a
  // gap on the team, so every question keeps its place. Call advanceRun()
  // after it, as after a guess.
  QwillionQuiz.prototype.missRun = function () {
    if (!this.run) throw new Error("No active run");
    var missed = { miss: true, pokemon: null, tierKey: null, tierPoints: 0 };
    this.run.team.push(missed);
    return missed;
  };

  // Puts back a catch saved from an earlier visit (today's daily, after a
  // reload), keeping the ball it was caught in: { id, tierKey, detail }.
  // Call advanceRun() after it, as after a guess.
  QwillionQuiz.prototype.restoreCatch = function (saved) {
    if (!this.run) throw new Error("No active run");
    if (saved.miss) return this.missRun();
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
      spriteUrl: saved.shiny ? shinySpriteUrl(pokemon.id) : spriteUrl(pokemon.id),
      firstCatch: !!saved.firstCatch,
      shiny: !!saved.shiny
    };
    if (saved.firstCatch) caught.tierDescription = FIRST_CATCH_DESCRIPTION;
    this._noteBall(this.run.questions[this.run.index], pokemon.id, tier);
    this.run.usedPokemonIds.add(pokemon.id);
    this.run.team.push(caught);
    this.run.score += tier.points;
    return caught;
  };

  // With the Master Ball hidden, the ball a catch really got (from the API) is
  // the only one known for sure, so the end screen's answers show it.
  QwillionQuiz.prototype._noteBall = function (state, id, tier) {
    if (!state || !state.masterHidden) return;
    state.tierByPokemonId.set(id, tier);
    if (tier.key === "master") state.masterFound = true;
  };

  // Whether the question being answered needs its ball from the API.
  QwillionQuiz.prototype.ballHidden = function () {
    var state = this.run && this.run.questions[this.run.index];
    return !!(state && state.masterHidden);
  };

  // Puts the run's latest catch in the ball the API says it was. Call it
  // before markFirstCatch and advanceRun. Returns the (updated) catch.
  QwillionQuiz.prototype.setCatchBall = function (tierKey) {
    var caught = this.run && this.run.team[this.run.team.length - 1];
    var tier = TIER_DEFS.filter(function (t) { return t.key === tierKey; })[0];
    if (!caught || !tier) return caught || null;
    this.run.score += tier.points - caught.tierPoints;
    caught.tierKey = tier.key;
    caught.tierPoints = tier.points;
    caught.tierLabel = tier.label;
    caught.tierSprite = tier.sprite;
    caught.tierDescription = tier.description;
    caught.tierColor = tier.color;
    this._noteBall(this.run.questions[this.run.index], caught.pokemon.id, tier);
    return caught;
  };

  // Swaps the run's latest catch for the one the API already has for this
  // question (it was answered before, and only the first answer counts).
  // Returns the new catch, or null if that Pokemon can't go here.
  QwillionQuiz.prototype.replaceCatch = function (id, tierKey) {
    var run = this.run;
    var state = run && run.questions[run.index];
    var pokemon = this.byId.get(id);
    var last = run && run.team[run.team.length - 1];
    if (!last || !pokemon || !state.checker(pokemon)) return null;
    if (id !== last.pokemon.id && run.usedPokemonIds.has(id)) return null;
    run.team.pop();
    run.usedPokemonIds.delete(last.pokemon.id);
    run.score -= last.tierPoints;
    return this.restoreCatch({ id: id, tierKey: tierKey, detail: state.detail(pokemon) });
  };

  // For the answers on the end screen: question index (0-based) of the run
  // just played. Returns { text, poolSize, popular: ids most popular first
  // (as scored for this run), tierOf(id): tier def or null if not an answer,
  // missMessage(pokemon) }.
  QwillionQuiz.prototype.runAnswers = function (index) {
    if (!this.run || !this.run.questions[index]) return null;
    var state = this.run.questions[index];
    return {
      text: state.text,
      poolSize: state.poolSize,
      // Not known yet, and not caught by this player: say so.
      masterHidden: !!state.masterHidden && !state.masterFound,
      popular: state.scored.slice()
        .sort(function (a, b) { return a.popularityScore - b.popularityScore || a.id - b.id; })
        .map(function (e) { return e.id; }),
      tierOf: function (id) { return state.tierByPokemonId.get(id) || null; },
      missMessage: function (pokemon) { return state.wrongMessage(pokemon).replace(/\s*Try again\.?$/, ""); }
    };
  };

  // For the builder: each question's ball for every answer right now, as
  // players see it (same Master Balls, picks and rules as startRun), without
  // starting a run or changing rulesDate. Returns one Map (id -> tier) per
  // spec, or null where a question can't be built.
  QwillionQuiz.prototype.dailyTiers = function (specs, picks, runs, date) {
    var keepDate = this.rulesDate;
    this.rulesDate = date || null;
    try {
      var locked = this._lockedMasterOn();
      var masters = new Set();
      var self = this;
      return specs.map(function (spec, i) {
        try {
          var built = self.buildQuestion(spec);
          var master = locked ? self._runMaster(built, spec, masters, date ? "master:" + date + ":" + i : null) : null;
          if (master != null) masters.add(master);
          return self._toQuestionState(built, picks && picks[i], runs, master).tierByPokemonId;
        } catch (err) { return null; }
      });
    } finally {
      this.rulesDate = keepDate;
    }
  };

  QwillionQuiz.prototype.getRunScore = function () {
    return this.run ? this.run.score : 0;
  };

  QwillionQuiz.prototype.getRunTeam = function () {
    return this.run ? this.run.team.slice() : [];
  };

  // Ball tiers in rarity order (common -> rarest), for the UI's ball key.
  QwillionQuiz.TIERS = TIER_DEFS;

  // Lowercase letters and digits only, as names are matched (for the UI's
  // answer search).
  QwillionQuiz.normalizeName = normalizeName;

  // Every Pokemon in list whose name starts with what's typed, in Pokédex
  // order: "a" gives all the A's, "ar" only those starting with Ar. Forms go
  // by their own name (Alolan Raichu is an A), in their species' place.
  QwillionQuiz.matchNames = function (list, raw) {
    var key = normalizeName(raw || "");
    if (!key) return [];
    var species = function (p) { return p.baseSpeciesId || p.id; };
    return list.filter(function (p) {
      return normalizeName(p.name).indexOf(key) === 0;
    }).sort(function (a, b) { return species(a) - species(b) || a.id - b.id; });
  };

  // First catches (firstCatch rule): an answer nobody had given yet today
  // for that question. count and total come from the API after the answer
  // is recorded (that Pokemon's count, and every answer to the question,
  // both including this one). Returns { label, ultra }: label once 50
  // answers were already in, and once 100 were, the catch is at least an
  // Ultra Ball (a Master Ball stays one). Only the first player to give an
  // answer gets this; everyone after is scored as usual.
  var FIRST_CATCH_LABEL_AFTER = 50;
  var FIRST_CATCH_ULTRA_AFTER = 100;
  var FIRST_CATCH_DESCRIPTION = "first catch! Nobody had caught this one yet.";
  QwillionQuiz.firstCatch = function (count, total, date) {
    var before = (total || 0) - 1;
    var first = count === 1 && ruleOn("firstCatch", date);
    return { label: first && before >= FIRST_CATCH_LABEL_AFTER, ultra: first && before >= FIRST_CATCH_ULTRA_AFTER };
  };

  // Marks the run's latest catch as a first catch, raising it to an Ultra
  // Ball if ultra and it was below one. Returns the (updated) catch.
  QwillionQuiz.prototype.markFirstCatch = function (ultra) {
    var caught = this.run && this.run.team[this.run.team.length - 1];
    if (!caught) return null;
    caught.firstCatch = true;
    var ultraTier = TIER_DEFS.filter(function (t) { return t.key === "ultra"; })[0];
    if (ultra && caught.tierPoints < ultraTier.points) {
      this.run.score += ultraTier.points - caught.tierPoints;
      caught.tierKey = ultraTier.key;
      caught.tierPoints = ultraTier.points;
      caught.tierLabel = ultraTier.label;
      caught.tierSprite = ultraTier.sprite;
      caught.tierColor = ultraTier.color;
    }
    caught.tierDescription = FIRST_CATCH_DESCRIPTION;
    return caught;
  };
  QwillionQuiz.spriteUrl = spriteUrl;
  QwillionQuiz.shinySpriteUrl = shinySpriteUrl;

  // Shinies (shinies rule): rolls whether a catch in this ball is shiny, and
  // if so marks it and swaps in the shiny sprite. Returns the catch.
  QwillionQuiz.rollShiny = function (caught, date) {
    if (!ruleOn("shinies", date || releaseToday())) return caught;
    var tier = tierDefByKey(caught.tierKey);
    if (tier && tier.shinyOdds && Math.random() < 1 / tier.shinyOdds) {
      caught.shiny = true;
      caught.spriteUrl = shinySpriteUrl(caught.pokemon.id);
    }
    return caught;
  };
  // Whether a rule in RULES_FROM is on for a daily's date (default: today).
  QwillionQuiz.ruleOn = function (rule, date) { return ruleOn(rule, date || releaseToday()); };

  // Gym badges earned from a run's total points (max 600). Each step is a
  // little bigger than the last (35 -> 80 pts), topping out at 450. Tuned
  // against simulated runs: a typical player leaning on popular answers lands
  // around 100 points (2 badges); picking valid answers at random lands
  // around 185 (4); all eight needs mostly Ultra/Master Ball answers.
  // Badge art: the Johto badges from the Pokemon HeartGold/SoulSilver badge
  // case, ripped by Kyo Wolf (The Spriters Resource, asset 29323). `sprite`
  // is the badge's face; `back` is its plain back, shown dimmed in an empty
  // slot.
  QwillionQuiz.BADGES = [
    { name: "Zephyr Badge", sprite: "assets/badges/zephyr.png", back: "assets/badges/zephyr-back.png", minScore: 35 },
    { name: "Hive Badge", sprite: "assets/badges/hive.png", back: "assets/badges/hive-back.png", minScore: 70 },
    { name: "Plain Badge", sprite: "assets/badges/plain.png", back: "assets/badges/plain-back.png", minScore: 115 },
    { name: "Fog Badge", sprite: "assets/badges/fog.png", back: "assets/badges/fog-back.png", minScore: 170 },
    { name: "Storm Badge", sprite: "assets/badges/storm.png", back: "assets/badges/storm-back.png", minScore: 230 },
    { name: "Mineral Badge", sprite: "assets/badges/mineral.png", back: "assets/badges/mineral-back.png", minScore: 295 },
    { name: "Glacier Badge", sprite: "assets/badges/glacier.png", back: "assets/badges/glacier-back.png", minScore: 370 },
    { name: "Rising Badge", sprite: "assets/badges/rising.png", back: "assets/badges/rising-back.png", minScore: 450 }
  ];

  QwillionQuiz.badgesForScore = function (score) {
    return QwillionQuiz.BADGES.filter(function (b) { return score >= b.minScore; }).length;
  };
  // How long each question gives you (timedRuns rule), unless Easy mode is on.
  QwillionQuiz.QUESTION_SECONDS = 30;
  QwillionQuiz.playerWeight = playerWeight; // share of scoring given to player picks
  QwillionQuiz.allTimeWeight = allTimeWeight; // share of scoring given to all-time picks, before evidence
  window.QwillionQuiz = QwillionQuiz;
})();
