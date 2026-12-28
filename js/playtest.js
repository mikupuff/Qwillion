// Playtest mode: the game, opened from the builder's Playtest tab as
// /?playtest=YYYY-MM-DD (that day's daily) or /?playtest=random (six random
// questions). It previews every rule in RULES_FROM (js/quiz.js) and every
// patch note (data/updates.js) whatever its date, so an update can be tried
// as soon as it's deployed, hours before it goes live. It can be replayed as
// often as you like and never counts: no answers are sent and nothing is
// saved over your real game or account: its catches are kept apart
// (under PREFIX), so the Profile and Pokédex show only playtests.
// Autocomplete (in the bar at the top) catches a random valid answer for
// every question left, straight to the end screen.
//
// Only for you: it needs the builder's login. On the Worker that's the dev
// token the builder keeps for its tab (sessionStorage); on the local builder
// server (node builder/server.mjs), the server itself. Anyone else is sent
// back to the normal game.
(function () {
  "use strict";

  var match = /[?&]playtest=([^&]+)/.exec(location.search);
  if (!match) return;
  var value = decodeURIComponent(match[1]);
  var mode = value === "random" ? "random" : /^\d{4}-\d{2}-\d{2}$/.test(value) ? "day" : null;
  if (!mode) return;

  var TOKEN_KEY = "qwillion:builderToken"; // same as builder/builder.js
  var PREFIX = "qwillion:playtest:";

  function devToken() {
    try {
      var t = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || "null");
      return t && Date.parse(t.expiresAt) - 60000 > Date.now() ? t.token : null;
    } catch (e) { return null; }
  }

  // GET from the API as the builder: with its dev token, or through the
  // local builder server, which adds its own.
  function api(path) {
    var token = devToken();
    var headers = token ? { Authorization: "Bearer " + token } : { "X-Qwillion-Builder": "1" };
    return fetch((window.QWILLION_API || "") + path, { headers: headers, cache: "no-store" }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (body) {
        if (!r.ok) throw new Error(body.error || "HTTP " + r.status);
        return body;
      });
    });
  }

  // A wrong or expired dev token gets a 401; without one, only the local
  // builder server answers /api/builder/status.
  var ready = api(devToken() ? "/api/daily" : "/api/builder/status").then(function () { return true; }, function () {
    location.replace(location.pathname);
    return false;
  });

  // run-quiz-ui.js sets autocomplete once the game is up.
  var playtest = window.QWILLION_PLAYTEST = { mode: mode, date: mode === "day" ? value : null, api: api, ready: ready, prefix: PREFIX, autocomplete: null };

  function banner() {
    var bar = document.createElement("div");
    bar.className = "playtest-bar";
    bar.setAttribute("role", "note");
    bar.innerHTML = "<strong>Playtest</strong> <span>" + (mode === "day" ? value + " daily" : "random six") +
      " · every upcoming update on · nothing counts</span>" +
      ' <button type="button" class="playtest-auto" id="playtestAuto">Autocomplete</button>' +
      ' <a href="builder/">Builder</a>';
    bar.querySelector("#playtestAuto").addEventListener("click", function () {
      if (playtest.autocomplete) playtest.autocomplete();
    });
    document.body.prepend(bar);
    document.body.classList.add("is-playtest");
  }
  if (document.body) banner();
  else document.addEventListener("DOMContentLoaded", banner);
})();
