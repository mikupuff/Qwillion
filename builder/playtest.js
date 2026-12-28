// The builder's Playtest tab: opens the real game in playtest mode
// (js/playtest.js) for a chosen day, or six random questions. The game
// checks the builder's login itself, so the links only work for you.
(function () {
  "use strict";

  var tab = document.getElementById("devTabPlaytest");
  var panel = document.getElementById("devPlaytestPanel");
  var dateEl = document.getElementById("playtestDate");
  var statusEl = document.getElementById("playtestStatus");
  if (!tab || !panel) return;

  var TOKEN_KEY = "qwillion:builderToken"; // same as builder.js
  var OTHER_TABS = ["devTabBuilder", "devTabAnswers", "devTabPractice"];
  var OTHER_PANELS = ["devBuilderPanel", "devAnswersPanel", "devPracticePanel"];

  function devToken() {
    try {
      var t = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || "null");
      return t && Date.parse(t.expiresAt) - 60000 > Date.now() ? t.token : null;
    } catch (e) { return null; }
  }

  // Every published date (upcoming ones too), as the builder sees them: with
  // the dev token on the Worker, or through the local builder server.
  function loadDates() {
    var token = devToken();
    var headers = token ? { Authorization: "Bearer " + token } : { "X-Qwillion-Builder": "1" };
    statusEl.textContent = "Loading days…";
    fetch("/api/daily", { headers: headers, cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : Promise.reject(new Error("HTTP " + r.status)); })
      .then(function (res) {
        var keep = dateEl.value;
        dateEl.innerHTML = res.dates.slice().reverse().map(function (d) {
          var note = d > res.today ? " (upcoming)" : d === res.today ? " (today)" : "";
          return '<option value="' + d + '">' + d + note + "</option>";
        }).join("");
        if (keep) dateEl.value = keep;
        statusEl.textContent = res.dates.length ? "" : "No dailies published yet.";
      })
      .catch(function (err) {
        statusEl.textContent = "Couldn't load days (" + err.message + "). Unlock the builder first.";
      });
  }

  function show() {
    OTHER_TABS.forEach(function (id) { var t = document.getElementById(id); if (t) t.setAttribute("aria-selected", "false"); });
    OTHER_PANELS.forEach(function (id) { var p = document.getElementById(id); if (p) p.hidden = true; });
    tab.setAttribute("aria-selected", "true");
    panel.hidden = false;
    loadDates();
  }

  tab.addEventListener("click", show);
  // builder.js switches its own tabs; this one just steps aside.
  OTHER_TABS.forEach(function (id) {
    var t = document.getElementById(id);
    if (t) t.addEventListener("click", function () {
      tab.setAttribute("aria-selected", "false");
      panel.hidden = true;
    });
  });

  // Same tab, so the game can see the builder's login (sessionStorage).
  document.getElementById("playtestDay").addEventListener("click", function () {
    if (dateEl.value) location.href = "/?playtest=" + encodeURIComponent(dateEl.value);
  });
  document.getElementById("playtestRandom").addEventListener("click", function () {
    location.href = "/?playtest=random";
  });
  document.getElementById("playtestReset").addEventListener("click", function () {
    var n = 0;
    try {
      Object.keys(localStorage).forEach(function (k) {
        if (k.indexOf("qwillion:playtest:") === 0) { localStorage.removeItem(k); n++; }
      });
    } catch (e) {}
    statusEl.textContent = n ? "Cleared " + n + " playtest " + (n === 1 ? "play" : "plays") + "." : "No playtest catches to clear.";
  });
})();
