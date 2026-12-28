(function () {
  "use strict";

  // The daily builder page, at /builder/. Two ways it can be served:
  // - by builder/server.mjs on your own computer, which holds the dev
  //   password and forwards these /api/ calls to the Qwillion API;
  // - by the Worker itself (e.g. from a phone), where you unlock it with the
  //   dev password and the page calls the API directly with a dev token,
  //   kept for this tab only (sessionStorage) until it expires.
  // Until then only the password box shows: no tabs, no questions, no answers.
  // Either way the API keeps each daily hidden until midnight on its date
  // (in the API's release timezone).

  var GAME_LENGTH = 6;
  var SMALL_POOL = 15;

  var $ = function (id) { return document.getElementById(id); };
  var targetEl = $("builderTarget");
  var appEl = $("builderApp"); // all of the tools, hidden while locked
  var opened = false;          // unlocked and connected at least once
  var tabBuilder = $("devTabBuilder");
  var tabPractice = $("devTabPractice");
  var builderPanel = $("devBuilderPanel");
  var practicePanel = $("devPracticePanel");
  var dateEl = $("dailyDate");
  var dateNote = $("dailyDateNote");
  var goLiveEl = $("dailyGoLive");
  var scheduledEl = $("dailyScheduled");
  var slotsEl = $("dailySlots");
  var warningsEl = $("dailyWarnings");
  var statusEl = $("dailyStatus");
  var publishBtn = $("dailyPublish");
  var deleteBtn = $("dailyDelete");

  var quiz = null;
  var options = null;
  var specs = [];
  var publishedDates = [];
  var serverToday = null;   // today's date in the release timezone, from the API
  var releaseTz = null;

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  var tabAnswers = $("devTabAnswers");
  var answersPanel = $("devAnswersPanel");
  var answersDateEl = $("answersDate");
  var answersStatusEl = $("answersStatus");
  var answersListEl = $("answersList");

  var TABS = [[tabBuilder, builderPanel], [tabAnswers, answersPanel], [tabPractice, practicePanel]];
  function selectTab(tab) {
    TABS.forEach(function (t) {
      t[0].setAttribute("aria-selected", String(t[0] === tab));
      t[1].hidden = t[0] !== tab;
    });
    if (tab === tabAnswers) openAnswers();
  }
  TABS.forEach(function (t) { t[0].addEventListener("click", function () { selectTab(t[0]); }); });

  // ---------- Builder ----------

  // Dates are plain YYYY-MM-DD strings; adding days goes through UTC so the
  // browser's own timezone never shifts them.
  function addDays(date, n) {
    var d = new Date(date + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function daysBetween(a, b) {
    return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
  }

  // Milliseconds until the next midnight in the release timezone.
  function msToMidnight() {
    var parts = {};
    new Intl.DateTimeFormat("en-US", { timeZone: releaseTz, hourCycle: "h23", hour: "numeric", minute: "numeric", second: "numeric" })
      .formatToParts(new Date()).forEach(function (p) { parts[p.type] = Number(p.value); });
    return ((24 - parts.hour) * 3600 - parts.minute * 60 - parts.second) * 1000;
  }

  function duration(ms) {
    var mins = Math.max(1, Math.round(ms / 60000));
    var d = Math.floor(mins / 1440), h = Math.floor(mins % 1440 / 60), m = mins % 60;
    return (d ? d + "d " : "") + (d || h ? h + "h " : "") + m + "m";
  }

  function initBuilder() {
    if (quiz) return;
    try {
      quiz = new window.QwillionQuiz({
        stats: window.QWILLION_POKEMON_STATS,
        survey: window.QWILLION_SURVEY_2019,
        bulbapedia: window.QWILLION_BULBAPEDIA_2026,
        googletrends: window.QWILLION_GOOGLETRENDS
      });
    } catch (err) {
      statusEl.textContent = "Couldn't load the quiz data.";
      console.error("Qwillion: daily builder failed to load", err);
      return;
    }
    options = quiz.questionOptions();
    addSearchList("devAbilityList", options.abilities);
    addSearchList("devMoveList", options.moves);
    for (var i = 0; i < GAME_LENGTH; i++) specs.push(quiz.randomSpec());
    rollAllMasters();
    renderAllSlots();
    connect().then(function (st) {
      targetEl.textContent = "Publishing to " + st.api + (st.target === "live" ? " (the live site)"
        : st.target === "preview" ? " (preview, not the live site)" : " (local test API)");
      targetEl.classList.toggle("dev-warn", st.target === "live");
      return refreshScheduled();
    }).then(function () {
      opened = true;
      appEl.hidden = false;
      // Default to tomorrow, or the first day after it with nothing published.
      var d = addDays(serverToday, 1);
      while (publishedDates.indexOf(d) !== -1) d = addDays(d, 1);
      dateEl.value = d;
      onDateChange();
      setInterval(function () {
        renderGoLive();
        if (direct && !savedToken()) unlock(); // the session ran out: lock again
      }, 30000);
    }).catch(function (err) {
      targetEl.textContent = err.message;
      targetEl.classList.add("dev-error");
      publishBtn.disabled = true;
    });
  }

  // Searchable pickers (abilities, moves): a text box with suggestions from
  // a datalist that's built once for the whole page.
  function addSearchList(id, items) {
    var list = document.createElement("datalist");
    list.id = id;
    list.innerHTML = items.map(function (it) {
      return '<option value="' + esc(it.label) + '" label="' + it.count + ' Pokémon"></option>';
    }).join("");
    document.body.appendChild(list);
  }

  function searchHtml(role, listId, items, selected, placeholder) {
    var current = items.filter(function (it) { return String(it.key) === String(selected); })[0];
    return '<input type="search" class="quiz-input dev-input dev-search" data-role="' + role + '" list="' + listId +
      '" value="' + esc(current ? current.label : "") + '" placeholder="' + esc(placeholder) + '" aria-label="' + esc(placeholder) +
      '" autocomplete="off" />' +
      (current ? '<span class="dev-note">' + current.count + " Pokémon</span>" : "");
  }

  // The item a typed name means (case and spaces don't matter), or null.
  function findByLabel(items, text) {
    var want = String(text).toLowerCase().replace(/[^a-z0-9]/g, "");
    return items.filter(function (it) { return it.label.toLowerCase().replace(/[^a-z0-9]/g, "") === want; })[0] || null;
  }

  function selectHtml(role, items, selected) {
    return '<select class="dev-select" data-role="' + role + '">' + items.map(function (it) {
      return '<option value="' + esc(it.key) + '"' + (String(it.key) === String(selected) ? " selected" : "") + ">" + esc(it.label) + "</option>";
    }).join("") + "</select>";
  }

  function numberHtml(value, min, max, step, label) {
    return '<input type="number" class="quiz-input dev-input dev-number" data-role="value" value="' + value +
      '" min="' + min + '" max="' + max + '" step="' + step + '" aria-label="' + esc(label) + '" />';
  }

  function suggestHtml(values, min, max) {
    return '<p class="dev-suggest">Suggested: ' + values.map(function (v) {
      return '<button type="button" class="dev-chip" data-role="suggest" data-value="' + v + '">' + v + "</button>";
    }).join("") + (min !== undefined ? ' <span class="dev-note">(range ' + min + "–" + max + ")</span>" : "") + "</p>";
  }

  // A typed threshold: whole numbers, except sizes (one decimal place).
  function parseValue(spec, v) {
    var n = Number(v);
    return spec.kind === "size" ? Math.round(n * 10) / 10 : Math.round(n);
  }

  function paramsHtml(spec) {
    if (spec.kind === "stat") {
      var stat = options.stats.filter(function (s) { return s.key === spec.stat; })[0];
      return selectHtml("stat", options.stats, spec.stat) +
        selectHtml("direction", [{ key: "higher", label: "higher than" }, { key: "lower", label: "lower than" }], spec.direction) +
        '<input type="number" class="quiz-input dev-input dev-number" data-role="value" value="' + spec.value +
          '" min="' + stat.min + '" max="' + stat.max + '" step="1" aria-label="Threshold" />' +
        '<p class="dev-suggest">Suggested: ' + stat.suggested.map(function (v) {
          return '<button type="button" class="dev-chip" data-role="suggest" data-value="' + v + '">' + v + "</button>";
        }).join("") + ' <span class="dev-note">(range ' + stat.min + "–" + stat.max + ")</span></p>";
    }
    var directions = [{ key: "higher", label: "higher than" }, { key: "lower", label: "lower than" }];
    if (spec.kind === "bst") {
      return selectHtml("direction", directions, spec.direction) +
        numberHtml(spec.value, options.bst.min, options.bst.max, 1, "Base stat total") + suggestHtml(options.bst.suggested, options.bst.min, options.bst.max);
    }
    if (spec.kind === "top-stat") return selectHtml("stat", options.stats, spec.stat);
    if (spec.kind === "type-region") return selectHtml("type", options.types, spec.type) + selectHtml("region", options.regions, spec.region);
    if (spec.kind === "type-stat") {
      var st = options.stats.filter(function (s) { return s.key === spec.stat; })[0];
      return selectHtml("type", options.types, spec.type) + selectHtml("stat", options.stats, spec.stat) +
        selectHtml("direction", directions, spec.direction) +
        numberHtml(spec.value, st.min, st.max, 1, "Threshold") + suggestHtml(st.suggested, st.min, st.max);
    }
    if (spec.kind === "size") {
      var m = options.sizes.filter(function (x) { return x.key === spec.measure; })[0];
      return selectHtml("measure", options.sizes, spec.measure) +
        selectHtml("direction", [{ key: "higher", label: m.more + " than" }, { key: "lower", label: m.less + " than" }], spec.direction) +
        numberHtml(spec.value, 0.1, 1000, 0.1, m.label) + " " + m.unit + suggestHtml(m.suggested);
    }
    if (spec.kind === "ability") return searchHtml("ability", "devAbilityList", options.abilities, spec.ability, "Search abilities…");
    if (spec.kind === "move") return searchHtml("move", "devMoveList", options.moves, spec.move, "Search moves…");
    if (spec.kind === "stat-compare") {
      return selectHtml("stat", options.stats, spec.stat) + " higher than " + selectHtml("other", options.stats, spec.other);
    }
    if (spec.kind === "letter") {
      return selectHtml("letter", options.letters.map(function (l) { return { key: l.key, label: l.label + " (" + l.count + ")" }; }), spec.letter);
    }
    if (spec.kind === "color") {
      return selectHtml("color", options.colors.map(function (c) { return { key: c.key, label: c.label + " (" + c.count + ")" }; }), spec.color);
    }
    if (spec.kind === "weak" || spec.kind === "immune") {
      var matchups = spec.kind === "weak" ? options.weak[spec.times] : options.immune;
      return (spec.kind === "weak" ? selectHtml("times", [{ key: 2, label: "any weakness" }, { key: 4, label: "4x only" }], spec.times) : "") +
        selectHtml("type", matchups.map(function (t) { return { key: t.key, label: t.label + " (" + t.count + ")" }; }), spec.type);
    }
    if (spec.kind === "category") return selectHtml("category", options.categories, spec.category);
    if (spec.kind === "trainer") return selectHtml("who", options.trainers, spec.who);
    if (spec.kind === "region") return selectHtml("region", options.regions, spec.region);
    if (spec.kind === "type-has") return selectHtml("type", options.types, spec.type);
    if (spec.kind === "stage") return selectHtml("stage", options.stages, spec.stage);
    if (spec.kind === "type-exact") {
      var first = spec.types[0];
      var firstInfo = options.types.filter(function (t) { return t.key === first; })[0];
      var second = [];
      if (firstInfo.hasMonotype) second.push({ key: "", label: "(none, one type only)" });
      quiz.dualPartnersOf(first).forEach(function (t) { second.push({ key: t, label: t.charAt(0).toUpperCase() + t.slice(1) }); });
      return selectHtml("type1", options.types, first) + " / " + selectHtml("type2", second, spec.types[1] || "");
    }
    return '<p class="dev-note">No settings for this structure.</p>';
  }

  // Each question's Master Ball answer is picked here, once, and saved with
  // the daily (spec.master), so it never moves while the day is played. It's
  // picked again whenever the question changes, never the same as another
  // question's, not one from a day close to this one if it can be helped,
  // and never shown (so you can play your own dailies).
  var RECENT_DAYS = 60; // each side of the date being built
  var mastersByDate = {}; // from the API: {date: [ids]}
  var playerHistory = null; // from the API: what players have answered so far (see setAllTimePicks)

  // Nearest day first.
  function recentMasters() {
    var date = dateEl.value;
    if (!date) return [];
    var from = addDays(date, -RECENT_DAYS), to = addDays(date, RECENT_DAYS);
    return Object.keys(mastersByDate).filter(function (d) {
      return d !== date && d >= from && d <= to;
    }).sort(function (a, b) {
      return Math.abs(daysBetween(date, a)) - Math.abs(daysBetween(date, b));
    }).reduce(function (ids, d) { return ids.concat(mastersByDate[d]); }, []);
  }

  function rollMaster(i) {
    var taken = specs.filter(function (s, j) { return j !== i && s.master; }).map(function (s) { return s.master; });
    var id = null;
    // Ranked with what players really answer, or an answer everyone has
    // caught on to would still look rare. (The previews leave it out.)
    var keepAllTime = quiz.allTime;
    quiz.setAllTimePicks(playerHistory);
    try { id = quiz.pickMaster(specs[i], taken, recentMasters()); } catch (err) { /* shown as an error in the preview */ }
    quiz.allTime = keepAllTime;
    if (id) specs[i].master = id;
    else delete specs[i].master;
  }

  function rollAllMasters() {
    specs.forEach(function (s) { delete s.master; });
    for (var i = 0; i < GAME_LENGTH; i++) rollMaster(i);
  }

  // Keeps masters loaded with a published game, rolling any that are
  // missing, no longer valid, or shared with an earlier question.
  function checkMasters() {
    var seen = {};
    specs.forEach(function (s, i) {
      var ok = false;
      try { ok = s.master && !seen[s.master] && quiz.buildQuestion(s).poolIds.indexOf(s.master) !== -1; } catch (err) { ok = false; }
      if (!ok) rollMaster(i);
      if (specs[i].master) seen[specs[i].master] = true;
    });
  }

  // The question itself, without its hidden Master Ball answer.
  function questionOnly(spec) {
    var out = {};
    Object.keys(spec).forEach(function (k) { if (k !== "master") out[k] = spec[k]; });
    return out;
  }

  function previewHtml(spec) {
    var p;
    try { p = quiz.previewQuestion(spec); } catch (err) {
      return '<p class="dev-error">' + esc(err.message) + "</p>";
    }
    var tiers = window.QwillionQuiz.TIERS;
    var rows = tiers.slice().reverse().map(function (t) {
      var names = p.byTier[t.key];
      // The rare tiers stay hidden, so the dailies can be played without
      // spoilers. The rest show their most popular few.
      var hidden = t.key === "master" || t.key === "ultra";
      var sample = hidden ? [] : names.slice(0, 3);
      return '<li><img src="' + t.sprite + '" alt="" /><span class="dev-tier-count" style="color:' + t.color + '">' + names.length + "</span>" +
        '<span class="dev-tier-names">' + (hidden ? '<span class="dev-note">hidden</span>' :
          esc(sample.join(", ")) + (names.length > sample.length ? "…" : "")) + "</span></li>";
    }).join("");
    return '<p class="dev-preview-text">' + esc(p.text) + "</p>" +
      '<p class="dev-pool' + (p.poolSize === 0 ? " dev-error" : p.poolSize < SMALL_POOL ? " dev-warn" : "") + '">' +
        p.poolSize + " valid answer" + (p.poolSize === 1 ? "" : "s") + "</p>" +
      '<ul class="dev-tiers">' + rows + "</ul>";
  }

  // A day made with a structure that's since been retired still shows it.
  function kindChoices(current) {
    var kinds = options.kinds.map(function (k) { return { key: k.kind, label: k.label }; });
    if (!kinds.some(function (k) { return k.key === current; })) kinds.unshift({ key: current, label: "Retired: " + current });
    return kinds;
  }

  function slotHtml(i) {
    var spec = specs[i];
    return '<div class="dev-slot-head"><span class="quiz-kicker">Question ' + (i + 1) + "</span>" +
        '<button type="button" class="dev-chip" data-role="random" title="Randomize this question">&#8635; random</button></div>' +
      '<label class="dev-field"><span class="dev-label">Structure</span>' +
        selectHtml("kind", kindChoices(spec.kind), spec.kind) + "</label>" +
      '<div class="dev-params">' + paramsHtml(spec) + "</div>" +
      '<div class="dev-preview">' + previewHtml(spec) + "</div>";
  }

  function renderSlot(i) {
    slotsEl.children[i].innerHTML = slotHtml(i);
    renderWarnings();
  }

  function renderAllSlots() {
    slotsEl.innerHTML = "";
    for (var i = 0; i < GAME_LENGTH; i++) {
      var li = document.createElement("li");
      li.className = "quiz-card dev-slot";
      li.dataset.index = i;
      slotsEl.appendChild(li);
      li.innerHTML = slotHtml(i);
    }
    renderWarnings();
  }

  function slotIndexOf(el) {
    var li = el.closest(".dev-slot");
    return li ? Number(li.dataset.index) : -1;
  }

  slotsEl.addEventListener("change", function (e) {
    var i = slotIndexOf(e.target);
    if (i < 0) return;
    var role = e.target.dataset.role;
    var v = e.target.value;
    var spec = specs[i];
    if (role === "kind") specs[i] = quiz.randomSpec(v);
    else if (role === "stat") {
      spec.stat = v;
      if (spec.kind === "stat" || spec.kind === "type-stat") {
        var s = options.stats.filter(function (x) { return x.key === v; })[0];
        spec.value = s.suggested[Math.floor(s.suggested.length / 2)];
      }
    }
    else if (role === "measure") {
      spec.measure = v;
      var ms = options.sizes.filter(function (x) { return x.key === v; })[0];
      spec.value = ms.suggested[Math.floor(ms.suggested.length / 2)];
    }
    else if (role === "ability" || role === "move") {
      // An unknown name puts the last good choice back.
      var found = findByLabel(role === "ability" ? options.abilities : options.moves, v);
      if (found) spec[role] = found.key;
    }
    else if (role === "other") spec.other = v;
    else if (role === "letter") spec.letter = v;
    else if (role === "color") spec.color = v;
    else if (role === "category") spec.category = v;
    else if (role === "who") spec.who = v;
    else if (role === "direction") spec.direction = v;
    else if (role === "value") spec.value = parseValue(spec, v);
    else if (role === "region") spec.region = v;
    else if (role === "type") spec.type = v;
    else if (role === "times") {
      spec.times = Number(v);
      // Not every type has 4x answers: fall back to the first that does.
      var fits = options.weak[spec.times];
      if (!fits.some(function (t) { return t.key === spec.type; })) spec.type = fits[0].key;
    }
    else if (role === "stage") spec.stage = Number(v);
    else if (role === "type1") {
      var info = options.types.filter(function (t) { return t.key === v; })[0];
      var partners = quiz.dualPartnersOf(v);
      var keep = spec.types[1];
      if (keep && partners.indexOf(keep) !== -1) spec.types = [v, keep];
      else spec.types = info.hasMonotype ? [v] : [v, partners[0]];
    }
    else if (role === "type2") spec.types = v ? [spec.types[0], v] : [spec.types[0]];
    else return;
    rollMaster(i);
    renderSlot(i);
  });

  // Live preview while typing a threshold, without re-rendering the input.
  slotsEl.addEventListener("input", function (e) {
    if (e.target.dataset.role !== "value") return;
    var i = slotIndexOf(e.target);
    var n = Number(e.target.value);
    if (e.target.value === "" || !isFinite(n)) return;
    specs[i].value = parseValue(specs[i], n);
    rollMaster(i);
    slotsEl.children[i].querySelector(".dev-preview").innerHTML = previewHtml(specs[i]);
    renderWarnings();
  });

  slotsEl.addEventListener("click", function (e) {
    var btn = e.target.closest("button");
    if (!btn) return;
    var i = slotIndexOf(btn);
    if (btn.dataset.role === "random") {
      specs[i] = quiz.randomSpec(specs[i].kind);
      rollMaster(i);
      renderSlot(i);
    } else if (btn.dataset.role === "suggest") {
      specs[i].value = Number(btn.dataset.value);
      rollMaster(i);
      renderSlot(i);
    }
  });

  $("dailyRandomAll").addEventListener("click", function () {
    for (var i = 0; i < GAME_LENGTH; i++) specs[i] = quiz.randomSpec();
    rollAllMasters();
    renderAllSlots();
  });

  // For a published day whose Master Balls got out, or were picked before a
  // rule change: new ones, same questions. Still has to be published.
  $("dailyNewMasters").addEventListener("click", function () {
    rollAllMasters();
    renderAllSlots();
    statusEl.textContent = "Picked six new Master Balls. Publish to use them.";
  });

  // Problems with the current six. Errors block publishing; warnings don't.
  function problems() {
    var errors = [];
    var warnings = [];
    var seen = {};
    specs.forEach(function (spec, i) {
      var label = "Q" + (i + 1);
      var p;
      try { p = quiz.previewQuestion(spec); } catch (err) {
        errors.push(label + ": " + err.message);
        return;
      }
      if (p.poolSize === 0) errors.push(label + " has no valid answers.");
      else if (p.poolSize < SMALL_POOL) warnings.push(label + " only has " + p.poolSize + " answers.");
      var key = JSON.stringify(questionOnly(spec));
      if (seen[key] !== undefined) warnings.push(label + " is the same question as Q" + (seen[key] + 1) + ".");
      else seen[key] = i;
    });
    var date = dateEl.value;
    if (!date) errors.push("Pick a date.");
    else if (!serverToday) errors.push("Not connected to the API.");
    else if (date < serverToday) errors.push("That date is in the past.");
    else if (date === serverToday) warnings.push("That's today: publishing replaces the game players have right now.");
    return { errors: errors, warnings: warnings };
  }

  function renderWarnings() {
    var pr = problems();
    warningsEl.innerHTML = pr.errors.map(function (m) { return '<li class="dev-error">' + esc(m) + "</li>"; }).join("") +
      pr.warnings.map(function (m) { return '<li class="dev-warn">' + esc(m) + "</li>"; }).join("");
    publishBtn.disabled = pr.errors.length > 0;
    renderGoLive();
  }

  function renderGoLive() {
    var date = dateEl.value;
    if (!date || !serverToday) { goLiveEl.textContent = ""; return; }
    var days = daysBetween(serverToday, date);
    if (days < 0) goLiveEl.textContent = "";
    else if (days === 0) goLiveEl.textContent = "This date is live now.";
    else {
      goLiveEl.textContent = "Goes live at midnight " + releaseTz + " starting " + date + ", in " +
        duration(msToMidnight() + (days - 1) * 86400000) + ". Not playable before then.";
    }
  }

  // ---------- Dates and publishing ----------

  function refreshScheduled() {
    var history = api("GET", "/api/daily/current")
      .then(function (game) { playerHistory = game.allTime || null; })
      .catch(function () { /* none published yet: the lists alone rank answers */ });
    return Promise.all([api("GET", "/api/daily"), history])
      .then(function (replies) {
        var body = replies[0];
        publishedDates = body.dates || [];
        mastersByDate = body.masters || {};
        serverToday = body.today;
        releaseTz = body.releaseTimeZone;
        var upcoming = publishedDates.filter(function (d) { return d >= serverToday; });
        scheduledEl.innerHTML = upcoming.length
          ? '<span class="dev-label">Published:</span> ' + upcoming.map(function (d) {
              return '<button type="button" class="dev-chip" data-date="' + d + '">' + d +
                (d === serverToday ? " (live)" : "") + "</button>";
            }).join("")
          : '<span class="dev-note">Nothing published for today or later yet.</span>';
      });
  }

  scheduledEl.addEventListener("click", function (e) {
    var btn = e.target.closest("button[data-date]");
    if (!btn) return;
    dateEl.value = btn.dataset.date;
    onDateChange();
  });

  function onDateChange() {
    var date = dateEl.value;
    quiz.rulesDate = date || null; // previews score by the rules of the day being built
    var isPublished = publishedDates.indexOf(date) !== -1;
    deleteBtn.hidden = !isPublished;
    statusEl.textContent = "";
    if (!isPublished) {
      dateNote.textContent = date ? "Nothing published for " + date + " yet." : "";
      rollAllMasters(); // by this date's rules, away from its neighbours'
      renderAllSlots(); // the previews go by the date too
      renderWarnings();
      return;
    }
    dateNote.textContent = "Loading the published game for " + date + "…";
    api("GET", "/api/daily/" + date)
      .then(function (game) {
        if (!Array.isArray(game.questions) || game.questions.length !== GAME_LENGTH) throw new Error("bad file");
        specs = game.questions.map(function (q) { return JSON.parse(JSON.stringify(q)); });
        checkMasters();
        renderAllSlots();
        dateNote.textContent = "Editing the published game for " + date + ". Publishing again overwrites it.";
      })
      .catch(function (err) {
        dateNote.textContent = "Couldn't load the published game for " + date + " (" + err.message + ").";
      });
  }
  dateEl.addEventListener("change", onDateChange);

  // ---------- Talking to the API ----------

  var direct = false;   // true when the Worker serves this page (no builder server)
  var TOKEN_KEY = "qwillion:builderToken";
  var loginForm = $("builderLogin");
  var passwordEl = $("builderPassword");
  var loginStatus = $("builderLoginStatus");

  function savedToken() {
    try {
      var t = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || "null");
      return t && Date.parse(t.expiresAt) - 60000 > Date.now() ? t.token : null;
    } catch (e) { return null; }
  }
  function forgetToken() {
    try { sessionStorage.removeItem(TOKEN_KEY); } catch (e) { /* ignore */ }
  }

  // Resolves once there's a dev token: the saved one, or after you type the
  // password. Every call waiting on a login shares the same one.
  var unlocking = null;
  function unlock() {
    if (savedToken()) return Promise.resolve();
    if (unlocking) return unlocking;
    unlocking = new Promise(function (resolve) {
      var before = targetEl.textContent;
      appEl.hidden = true;
      loginForm.hidden = false;
      targetEl.textContent = "Locked. Type the dev password.";
      passwordEl.focus();
      loginForm.onsubmit = function (e) {
        e.preventDefault();
        loginStatus.textContent = "Checking…";
        send("POST", "/api/dev/login", { password: passwordEl.value }, null).then(function (b) {
          try { sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token: b.token, expiresAt: b.expiresAt })); } catch (e2) { /* ignore */ }
          passwordEl.value = "";
          loginStatus.textContent = "";
          loginForm.hidden = true;
          loginForm.onsubmit = null;
          targetEl.textContent = before;
          unlocking = null;
          appEl.hidden = !opened;
          resolve();
        }, function (err) {
          loginStatus.textContent = err.message;
          passwordEl.select();
        });
      };
    });
    return unlocking;
  }

  // Which API this page publishes to: the builder server says; without one,
  // it's the Worker serving this page.
  function connect() {
    return api("GET", "/api/builder/status").catch(function (err) {
      if (err.status !== 404) throw err;
      direct = true;
      return unlock().then(function () {
        var local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
        return { api: location.origin, target: local ? "local" : /^qwillion-preview\./.test(location.hostname) ? "preview" : "live" };
      });
    });
  }

  function send(method, url, body, token) {
    var headers = { "Content-Type": "application/json", "X-Qwillion-Builder": "1" };
    if (token) headers.Authorization = "Bearer " + token;
    return fetch(url, {
      cache: "no-store",
      method: method,
      headers: headers,
      body: body ? JSON.stringify(body) : undefined
    }).catch(function () {
      throw new Error(direct ? "Can't reach the API. Check your connection."
        : "The builder server isn't running. Start it with: node builder/server.mjs");
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (b) {
        if (!res.ok) {
          var err = new Error(b.error || "HTTP " + res.status);
          err.status = res.status;
          throw err;
        }
        return b;
      });
    });
  }

  function api(method, url, body) {
    if (!direct) return send(method, url, body, null);
    return unlock().then(function () {
      return send(method, url, body, savedToken());
    }).catch(function (err) {
      if (err.status !== 401) throw err;
      // The session ran out (or the password changed): unlock again, then retry once.
      forgetToken();
      return unlock().then(function () { return send(method, url, body, savedToken()); });
    });
  }

  publishBtn.addEventListener("click", function () {
    var pr = problems();
    if (pr.errors.length) return;
    checkMasters();
    var date = dateEl.value;
    var overwriting = publishedDates.indexOf(date) !== -1;
    if (date === serverToday && !window.confirm("Replace the game players have TODAY (" + date + ")?")) return;
    else if (overwriting && date !== serverToday && !window.confirm("Overwrite the published daily for " + date + "?")) return;
    statusEl.textContent = "Publishing…";
    api("POST", "/api/daily", { date: date, questions: specs })
      .then(function () {
        statusEl.textContent = date === serverToday
          ? "Published. This is now today's game."
          : "Published the daily for " + date + ". It goes live at midnight " + releaseTz + ".";
        return refreshScheduled().then(function () { deleteBtn.hidden = false; });
      })
      .catch(function (err) { statusEl.textContent = "Publish failed: " + err.message; });
  });

  deleteBtn.addEventListener("click", function () {
    var date = dateEl.value;
    if (!window.confirm("Unpublish the daily for " + date + "? Players will get the most recent earlier daily instead.")) return;
    api("DELETE", "/api/daily/" + date)
      .then(function () {
        statusEl.textContent = "Unpublished " + date + ".";
        return refreshScheduled().then(onDateChange);
      })
      .catch(function (err) { statusEl.textContent = "Unpublish failed: " + err.message; });
  });

  $("dailyDownload").addEventListener("click", function () {
    var date = dateEl.value || "undated";
    var blob = new Blob([JSON.stringify({ date: date, questions: specs }, null, 2) + "\n"], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = date + ".json";
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  });

  // ---------- Answers ----------

  // Every published day up to today, newest first. Refreshed each time the
  // tab opens so a new day shows up without reloading.
  function openAnswers() {
    if (!quiz || !serverToday) { answersStatusEl.textContent = "Not connected to the API."; return; }
    var keep = answersDateEl.value;
    refreshScheduled().then(function () {
      var days = publishedDates.filter(function (d) { return d <= serverToday; }).reverse();
      answersDateEl.innerHTML = days.map(function (d) {
        return '<option value="' + d + '">' + d + (d === serverToday ? " (today)" : "") + "</option>";
      }).join("");
      if (!days.length) {
        answersStatusEl.textContent = "No day has been played yet.";
        answersListEl.innerHTML = "";
        return;
      }
      answersDateEl.value = days.indexOf(keep) !== -1 ? keep : days[0];
      loadAnswers();
    }).catch(function (err) { answersStatusEl.textContent = err.message; });
  }

  function loadAnswers() {
    var date = answersDateEl.value;
    answersStatusEl.textContent = "Loading answers for " + date + "…";
    answersListEl.innerHTML = "";
    api("GET", "/api/daily/" + date + "/answers").then(function (day) {
      if (answersDateEl.value !== date) return;
      answersStatusEl.textContent = day.runs + " player" + (day.runs === 1 ? "" : "s") + " finished all six" +
        (date === day.today ? " so far today." : ".");
      // Each answer's ball right now, scored as players see it.
      // All-time picks only for this; the builder's previews leave them out.
      var keepAllTime = quiz.allTime;
      quiz.setAllTimePicks(day.allTime);
      var tiers = quiz.dailyTiers(day.questions, day.picks, day.runs, day.date);
      quiz.allTime = keepAllTime;
      answersListEl.innerHTML = day.questions.map(function (spec, i) {
        return '<li class="quiz-card dev-slot">' + answersHtml(i, spec, day.picks[i] || {}, tiers[i]) + "</li>";
      }).join("");
    }).catch(function (err) {
      answersStatusEl.textContent = "Couldn't load answers for " + date + " (" + err.message + ").";
    });
  }
  answersDateEl.addEventListener("change", loadAnswers);

  function answersHtml(i, spec, counts, tiers) {
    var head = '<div class="dev-slot-head"><span class="quiz-kicker">Question ' + (i + 1) + "</span></div>";
    var p;
    try { p = quiz.previewQuestion(spec); } catch (err) {
      return head + '<p class="dev-error">' + esc(err.message) + "</p>";
    }
    var rows = Object.keys(counts).map(function (id) { return { id: Number(id), count: counts[id] }; })
      .sort(function (a, b) { return b.count - a.count || a.id - b.id; });
    var total = rows.reduce(function (s, r) { return s + r.count; }, 0);
    var top = rows.length ? rows[0].count : 1;
    var summary = total + " answer" + (total === 1 ? "" : "s") + " · " + rows.length + " of " + p.poolSize +
      " valid answers picked";
    var list = rows.map(function (r, n) {
      var mon = quiz.byId.get(r.id);
      var pct = total ? (100 * r.count / total) : 0;
      var tier = tiers && tiers.get(r.id);
      return '<li><span class="dev-ans-rank">' + (n + 1) + "</span>" +
        '<img src="https://cdn.jsdelivr.net/gh/PokeAPI/sprites@master/sprites/pokemon/' + r.id + '.png" alt="" loading="lazy" />' +
        (tier ? '<img class="dev-ans-ball" src="' + tier.sprite + '" alt="' + esc(tier.label) + '" title="' + esc(tier.label) + '" />'
          : '<span class="dev-ans-ball"></span>') +
        '<span class="dev-ans-name">' + esc(mon ? mon.name : "#" + r.id) + "</span>" +
        '<span class="dev-ans-bar"><span style="width:' + (100 * r.count / top).toFixed(1) + '%"></span></span>' +
        '<span class="dev-ans-count">' + r.count + " · " + pct.toFixed(pct < 10 ? 1 : 0) + "%</span></li>";
    }).join("");
    return head +
      '<p class="dev-preview-text">' + esc(p.text) + "</p>" +
      '<p class="dev-pool">' + summary + "</p>" +
      (rows.length ? '<ol class="dev-answers">' + list + "</ol>" : '<p class="dev-note">Nobody has answered this one yet.</p>');
  }

  initBuilder();
})();
