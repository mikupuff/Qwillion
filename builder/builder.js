(function () {
  "use strict";

  // The daily builder page, served by builder/server.mjs on your own
  // computer. That server holds the dev password and forwards these /api/
  // calls to the Qwillion API, which keeps each daily hidden until midnight
  // on its date (in the API's release timezone).

  var GAME_LENGTH = 6;
  var SMALL_POOL = 15;

  var $ = function (id) { return document.getElementById(id); };
  var targetEl = $("builderTarget");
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

  function selectTab(builder) {
    tabBuilder.setAttribute("aria-selected", String(builder));
    tabPractice.setAttribute("aria-selected", String(!builder));
    builderPanel.hidden = !builder;
    practicePanel.hidden = builder;
  }
  tabBuilder.addEventListener("click", function () { selectTab(true); });
  tabPractice.addEventListener("click", function () { selectTab(false); });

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
    for (var i = 0; i < GAME_LENGTH; i++) specs.push(quiz.randomSpec());
    renderAllSlots();
    api("GET", "/api/builder/status").then(function (st) {
      targetEl.textContent = "Publishing to " + st.api + (st.target === "live" ? " (the live site)" : " (local test API)");
      targetEl.classList.toggle("dev-warn", st.target === "live");
      return refreshScheduled();
    }).then(function () {
      // Default to tomorrow, or the first day after it with nothing published.
      var d = addDays(serverToday, 1);
      while (publishedDates.indexOf(d) !== -1) d = addDays(d, 1);
      dateEl.value = d;
      onDateChange();
      setInterval(renderGoLive, 30000);
    }).catch(function (err) {
      targetEl.textContent = err.message;
      targetEl.classList.add("dev-error");
      publishBtn.disabled = true;
    });
  }

  function selectHtml(role, items, selected) {
    return '<select class="dev-select" data-role="' + role + '">' + items.map(function (it) {
      return '<option value="' + esc(it.key) + '"' + (String(it.key) === String(selected) ? " selected" : "") + ">" + esc(it.label) + "</option>";
    }).join("") + "</select>";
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
    if (spec.kind === "region") return selectHtml("region", options.regions, spec.region);
    if (spec.kind === "type-has") return selectHtml("type", options.types, spec.type);
    if (spec.kind === "stage") return selectHtml("stage", options.stages, spec.stage);
    if (spec.kind === "type-exact") {
      var first = spec.types[0];
      var firstInfo = options.types.filter(function (t) { return t.key === first; })[0];
      var second = [];
      if (firstInfo.hasMonotype) second.push({ key: "", label: "(none — mono-type)" });
      quiz.dualPartnersOf(first).forEach(function (t) { second.push({ key: t, label: t.charAt(0).toUpperCase() + t.slice(1) }); });
      return selectHtml("type1", options.types, first) + " / " + selectHtml("type2", second, spec.types[1] || "");
    }
    return '<p class="dev-note">No settings for this structure.</p>';
  }

  function previewHtml(spec) {
    var p;
    try { p = quiz.previewQuestion(spec); } catch (err) {
      return '<p class="dev-error">' + esc(err.message) + "</p>";
    }
    var tiers = window.QwillionQuiz.TIERS;
    var rows = tiers.slice().reverse().map(function (t) {
      var names = p.byTier[t.key];
      // Show the most obscure few for the rare tiers, the most popular for the rest.
      var sample = (t.key === "master" || t.key === "ultra") ? names.slice(-3).reverse() : names.slice(0, 3);
      return '<li><img src="' + t.sprite + '" alt="" /><span class="dev-tier-count" style="color:' + t.color + '">' + names.length + "</span>" +
        '<span class="dev-tier-names">' + esc(sample.join(", ")) + (names.length > sample.length ? "…" : "") + "</span></li>";
    }).join("");
    return '<p class="dev-preview-text">' + esc(p.text) + "</p>" +
      '<p class="dev-pool' + (p.poolSize === 0 ? " dev-error" : p.poolSize < SMALL_POOL ? " dev-warn" : "") + '">' +
        p.poolSize + " valid answer" + (p.poolSize === 1 ? "" : "s") + "</p>" +
      '<ul class="dev-tiers">' + rows + "</ul>";
  }

  function slotHtml(i) {
    var spec = specs[i];
    return '<div class="dev-slot-head"><span class="quiz-kicker">Question ' + (i + 1) + "</span>" +
        '<button type="button" class="dev-chip" data-role="random" title="Randomize this question">&#8635; random</button></div>' +
      '<label class="dev-field"><span class="dev-label">Structure</span>' +
        selectHtml("kind", options.kinds.map(function (k) { return { key: k.kind, label: k.label }; }), spec.kind) + "</label>" +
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
      var s = options.stats.filter(function (x) { return x.key === v; })[0];
      spec.value = s.suggested[Math.floor(s.suggested.length / 2)];
    }
    else if (role === "direction") spec.direction = v;
    else if (role === "value") spec.value = Math.round(Number(v));
    else if (role === "region") spec.region = v;
    else if (role === "type") spec.type = v;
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
    renderSlot(i);
  });

  // Live preview while typing a threshold, without re-rendering the input.
  slotsEl.addEventListener("input", function (e) {
    if (e.target.dataset.role !== "value") return;
    var i = slotIndexOf(e.target);
    var n = Number(e.target.value);
    if (e.target.value === "" || !isFinite(n)) return;
    specs[i].value = Math.round(n);
    slotsEl.children[i].querySelector(".dev-preview").innerHTML = previewHtml(specs[i]);
    renderWarnings();
  });

  slotsEl.addEventListener("click", function (e) {
    var btn = e.target.closest("button");
    if (!btn) return;
    var i = slotIndexOf(btn);
    if (btn.dataset.role === "random") {
      specs[i] = quiz.randomSpec(specs[i].kind);
      renderSlot(i);
    } else if (btn.dataset.role === "suggest") {
      specs[i].value = Number(btn.dataset.value);
      renderSlot(i);
    }
  });

  $("dailyRandomAll").addEventListener("click", function () {
    for (var i = 0; i < GAME_LENGTH; i++) specs[i] = quiz.randomSpec();
    renderAllSlots();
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
      var key = JSON.stringify(spec);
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
    return api("GET", "/api/daily")
      .then(function (body) {
        publishedDates = body.dates || [];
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
    var isPublished = publishedDates.indexOf(date) !== -1;
    deleteBtn.hidden = !isPublished;
    statusEl.textContent = "";
    if (!isPublished) {
      dateNote.textContent = date ? "Nothing published for " + date + " yet." : "";
      renderWarnings();
      return;
    }
    dateNote.textContent = "Loading the published game for " + date + "…";
    api("GET", "/api/daily/" + date)
      .then(function (game) {
        if (!Array.isArray(game.questions) || game.questions.length !== GAME_LENGTH) throw new Error("bad file");
        specs = game.questions.map(function (q) { return JSON.parse(JSON.stringify(q)); });
        renderAllSlots();
        dateNote.textContent = "Editing the published game for " + date + ". Publishing again overwrites it.";
      })
      .catch(function (err) {
        dateNote.textContent = "Couldn't load the published game for " + date + " (" + err.message + ").";
      });
  }
  dateEl.addEventListener("change", onDateChange);

  function api(method, url, body) {
    return fetch(url, {
      cache: "no-store",
      method: method,
      headers: { "Content-Type": "application/json", "X-Qwillion-Builder": "1" },
      body: body ? JSON.stringify(body) : undefined
    }).catch(function () {
      throw new Error("The builder server isn't running. Start it with: node builder/server.mjs");
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (b) {
        if (!res.ok) throw new Error(b.error || "HTTP " + res.status);
        return b;
      });
    });
  }

  publishBtn.addEventListener("click", function () {
    var pr = problems();
    if (pr.errors.length) return;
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

  initBuilder();
})();
