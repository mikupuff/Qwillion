(function () {
  "use strict";

  var RUN_LENGTH = 6;
  var REVEAL_STAGGER_MS = 900;
  var REVEAL_SHAKE_MS = 450;
  var BALL_POKE = "assets/balls/poke-ball.png";

  var card = document.getElementById("runQuizCard");
  var progressEl = document.getElementById("runProgress");
  var questionEl = document.getElementById("runQuestion");
  var formEl = document.getElementById("runForm");
  var inputEl = document.getElementById("runInput");
  var feedbackEl = document.getElementById("runFeedback");
  // The Throw button turns into Continue after a catch (setContinue).
  var submitBtn = document.getElementById("runSubmit");

  var ballKeyEl = document.getElementById("ballKey");
  var teamRailSlots = document.getElementById("teamRailSlots");

  var teamReveal = document.getElementById("teamReveal");
  var teamGrid = document.getElementById("teamGrid");
  var playAgainBtn = document.getElementById("playAgainBtn");

  var nextDiveEl = document.getElementById("nextDive");
  var shareBtn = document.getElementById("shareBtn");
  var shareInfo = null; // the finished team, for the Share button

  var answersEl = document.getElementById("runAnswers");
  var answersTabs = document.getElementById("answersTabs");
  var answersQuestion = document.getElementById("answersQuestion");
  var answersSub = document.getElementById("answersSub");
  var answersTop = document.getElementById("answersTop");
  var answersModes = document.getElementById("answersModes");
  var answersSearch = document.getElementById("answersSearch");
  var answersInput = document.getElementById("answersInput");
  var answersNames = document.getElementById("answersNames");
  var answersResult = document.getElementById("answersResult");

  var quiz = null;
  var awaitingContinue = false;
  var dailyDate = null; // date of the daily being played; null in a random route
  var currentDaily = null;

  // ---------- One daily team per day: each catch in a daily is saved on
  // this device, so a reload picks up where you were, and a finished team is
  // shown again instead of a new game. ----------

  function savedKey(date) { return "qwillion:daily:" + date; }

  // Playtest (js/playtest.js): nothing is saved, so every play starts fresh
  // and your real game for that day is left alone.
  var PLAYTEST = window.QWILLION_PLAYTEST || null;

  function loadSaved(date) {
    if (PLAYTEST) return null;
    try {
      var saved = JSON.parse(localStorage.getItem(savedKey(date)) || "null");
      return saved && Array.isArray(saved.catches) ? saved : null;
    } catch (e) { return null; }
  }

  function saveCatch(caught) {
    if (!dailyDate || PLAYTEST) return;
    var saved = loadSaved(dailyDate) || { catches: [] };
    saved.catches.push({ id: caught.pokemon.id, tierKey: caught.tierKey, detail: caught.detail, firstCatch: caught.firstCatch || undefined });
    try { localStorage.setItem(savedKey(dailyDate), JSON.stringify(saved)); } catch (e) { /* storage unavailable */ }
  }

  // Milliseconds until midnight in the timezone dailies are released in.
  function msToMidnight(timeZone) {
    var parts = {};
    new Intl.DateTimeFormat("en-US", { timeZone: timeZone, hourCycle: "h23", hour: "numeric", minute: "numeric", second: "numeric" })
      .formatToParts(new Date()).forEach(function (p) { parts[p.type] = Number(p.value); });
    return ((24 - parts.hour) * 3600 - parts.minute * 60 - parts.second) * 1000;
  }

  var nextDiveTimer = null;
  function showNextDive() {
    clearInterval(nextDiveTimer);
    if (!currentDaily || PLAYTEST) { nextDiveEl.hidden = true; return; }
    nextDiveEl.hidden = false;
    if (!currentDaily.isToday || !currentDaily.timeZone) {
      nextDiveEl.textContent = "Route complete. Check back for the next daily route.";
      return;
    }
    function paint() {
      var mins = Math.max(1, Math.ceil(msToMidnight(currentDaily.timeZone) / 60000));
      nextDiveEl.textContent = "Today's route complete. Come back in " +
        (mins >= 60 ? Math.floor(mins / 60) + "h " : "") + (mins % 60) + "m to play tomorrow's route!";
    }
    paint();
    nextDiveTimer = setInterval(paint, 30000);
  }

  // ---------- Player picks: each daily answer is sent to the API, which
  // replies with how many players gave the same one. ----------

  var PLAYER_KEY = "qwillion:player";
  var playerId = null;

  function getPlayerId() {
    if (playerId) return playerId;
    try { playerId = localStorage.getItem(PLAYER_KEY); } catch (e) { /* storage unavailable */ }
    if (!playerId) {
      playerId = Array.from(crypto.getRandomValues(new Uint8Array(16)), function (b) {
        return b.toString(16).padStart(2, "0");
      }).join("");
      try { localStorage.setItem(PLAYER_KEY, playerId); } catch (e) { /* new id next load */ }
    }
    return playerId;
  }

  function pickText(count, total) {
    if (!total || !count) return "";
    if (total === 1) return "First player to answer this!";
    var pct = 100 * count / total;
    return (pct < 1 ? "<1" : Math.round(pct)) + "% of players picked this";
  }

  // Resolves to the API's { count, total } for this answer, or {} in a
  // random route or if the API is down.
  function sendAnswer(caught, questionIndex) {
    if (!dailyDate || PLAYTEST) return Promise.resolve({});
    return fetch((window.QWILLION_API || "") + "/api/answers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date: dailyDate, question: questionIndex, pokemonId: caught.pokemon.id, player: getPlayerId() })
    }).then(function (r) { return r.ok ? r.json() : {}; })
      .catch(function () { return {}; });
  }

  // How long a catch waits for the API before playing without it (a first
  // catch can change the ball, so it's worth a short wait).
  var ANSWER_WAIT_MS = 1500;
  function sendAnswerQuickly(caught, questionIndex) {
    var timedOut = new Promise(function (resolve) { setTimeout(function () { resolve(null); }, ANSWER_WAIT_MS); });
    var sent = sendAnswer(caught, questionIndex);
    return Promise.race([sent, timedOut]).then(function (r) { return { now: r, later: sent }; });
  }

  // Latest percentages for the answers list on the end screen, refreshed when you come back to
  // the tab.
  function refreshTeamPicks() {
    if (!dailyDate || teamReveal.hidden || PLAYTEST) return;
    fetch((window.QWILLION_API || "") + "/api/daily/current?date=" + dailyDate, { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (game) {
        if (!game || !game.picks || game.date !== dailyDate) return;
        answerPicks = game.picks;
        renderAnswers();
      })
      .catch(function () { /* keep what's shown */ });
  }
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) refreshTeamPicks();
  });

  // ---------- Answers (end screen): for each question, the ten answers
  // players gave most (or, with no picks yet, the most popular ones), or,
  // from the answerModes daily on, the ten rarest (Master Ball first), and a
  // search to see which ball any Pokemon would have been. ----------

  var ANSWERS_TOP = 10;
  var answerPicks = null;   // today's picks per question, in a daily
  var answerIndex = 0;      // question shown
  var answerMode = "common"; // "common" or "rare"

  // Most common / Rarest and search as you type (answerModes rule).
  function answerModesOn() {
    return window.QwillionQuiz.ruleOn("answerModes", dailyDate);
  }

  function picksTotal(picks) {
    return Object.keys(picks || {}).reduce(function (sum, id) { return sum + picks[id]; }, 0);
  }

  function pctText(count, total) {
    if (!total) return "";
    var pct = 100 * (count || 0) / total;
    return (count && pct < 1 ? "<1" : Math.round(pct)) + "%";
  }

  function ballHtml(tier) {
    return '<span class="answers-ball" style="color:' + tier.color + '">' +
      '<img src="' + tier.sprite + '" alt="" />' + tier.label + "</span>";
  }

  function answerRowHtml(id, rank, tier, pct, mine) {
    var mon = quiz.byId.get(id);
    return '<li class="answers-row' + (mine ? " is-mine" : "") + '">' +
      (rank ? '<span class="answers-rank">' + rank + "</span>" : "") +
      '<img class="answers-sprite" src="' + window.QwillionQuiz.spriteUrl(id) + '" alt="" loading="lazy" />' +
      '<span class="answers-name">' + escapeHtml(mon ? mon.name : "#" + id) + (mine ? ' <span class="answers-mine">yours</span>' : "") + "</span>" +
      (pct ? '<span class="answers-pct">' + pct + "</span>" : "") +
      ballHtml(tier) + "</li>";
  }

  // Before answerModes: the search box suggests every Pokemon's name.
  function fillAnswerNames() {
    if (answersNames.options.length) return;
    var names = [];
    quiz.byId.forEach(function (p) { names.push(p.name); });
    answersNames.innerHTML = names.sort().map(function (n) { return '<option value="' + escapeHtml(n) + '"></option>'; }).join("");
  }

  function showAnswers() {
    if (!window.QwillionQuiz.ruleOn("answersReveal", dailyDate)) return;
    var modes = answerModesOn();
    answersModes.hidden = !modes;
    answerMode = "common";
    if (modes) {
      answersInput.removeAttribute("list");
      answersInput.placeholder = "Search the answers\u2026";
    } else {
      answersInput.setAttribute("list", "answersNames");
      answersInput.placeholder = "Check any Pok\u00e9mon\u2026";
      fillAnswerNames();
    }
    // The freshest picks: from refreshTeamPicks if it's back, else the ones
    // the game started with.
    answerPicks = dailyDate ? answerPicks || (currentDaily && currentDaily.picks) || null : null;
    answerIndex = 0;
    answersTabs.innerHTML = quiz.run.questions.map(function (q, i) {
      return '<button type="button" role="tab" class="answers-tab" data-index="' + i + '">Q' + (i + 1) + "</button>";
    }).join("");
    answersResult.innerHTML = "";
    answersInput.value = "";
    answersEl.hidden = false;
    renderAnswers();
  }

  // Every valid answer to the question shown, in the order of the list
  // being shown, and each one's number. Numbers are its place in Most
  // common in both lists: Rarest is Most common read from the bottom up, so
  // it counts down from the highest. The Master Ball answer is set when the
  // question is made, so it's always the rarest: last in Most common, with
  // the highest number, and on top of Rarest. { ids, rank(id), sub, pct(id), picked(id) or undefined }.
  function rankedAnswers(info, picks, total) {
    var pct = function (id) { return total ? pctText(picks[id], total) : ""; };
    var common = info.popular.slice();
    var sub = "Most popular answers";
    var picked;
    if (total) {
      // Most picked by players today, then by popularity score.
      var order = new Map(info.popular.map(function (id, i) { return [id, i]; }));
      common.sort(function (a, b) { return (picks[b] || 0) - (picks[a] || 0) || order.get(a) - order.get(b); });
      sub = "Most answered by players today";
      picked = function (id) { return !!picks[id]; };
    }
    var isMaster = function (id) { var t = info.tierOf(id); return t && t.key === "master" ? 1 : 0; };
    common.sort(function (a, b) { return isMaster(a) - isMaster(b); }); // stable: only moves the Master Ball last
    var place = new Map(common.map(function (id, i) { return [id, i + 1]; }));
    var rank = function (id) { return place.get(id) || 0; };
    if (answerMode === "rare") return { ids: common.slice().reverse(), rank: rank, sub: "Rarest answers", pct: pct };
    return { ids: common, rank: rank, sub: sub, pct: pct, picked: picked };
  }

  function renderAnswers() {
    if (answersEl.hidden || !quiz.run) return;
    var info = quiz.runAnswers(answerIndex);
    if (!info) return;
    answersTabs.querySelectorAll(".answers-tab").forEach(function (tab, i) {
      tab.setAttribute("aria-selected", String(i === answerIndex));
    });
    answersQuestion.textContent = info.text;
    answersModes.querySelectorAll(".answers-tab").forEach(function (tab) {
      tab.setAttribute("aria-selected", String(tab.dataset.mode === answerMode));
    });
    if (answerModesOn() && window.QwillionQuiz.normalizeName(answersInput.value)) { searchAnswers(answersInput.value); return; }
    answersResult.innerHTML = "";
    var mine = quiz.run.team[answerIndex] ? quiz.run.team[answerIndex].pokemon.id : null;
    var picks = answerPicks && answerPicks[answerIndex];
    var ranked = rankedAnswers(info, picks, picksTotal(picks));
    answersSub.textContent = ranked.sub + " · " + info.poolSize + " valid answers";
    var top = ranked.ids.slice(0, ANSWERS_TOP);
    if (ranked.picked) top = top.filter(ranked.picked);
    answersTop.innerHTML = top.map(function (id) {
      return answerRowHtml(id, ranked.rank(id), info.tierOf(id), ranked.pct(id), id === mine);
    }).join("");
    if (!answerModesOn() && answersInput.value.trim()) checkAnswer(answersInput.value);
  }

  // Live search as you type (answerModes rule): the table above the search
  // shows every valid answer to the question whose name (or any word of it)
  // starts with what's typed, each with its number (see rankedAnswers), in
  // the order of the list being shown (Most common or Rarest). Only when none does is the text
  // looked up as a whole name (typos forgiven): a Pokemon that isn't an
  // answer says why, and "Never heard of" is kept for text that isn't the
  // start of any Pokemon's name. Clearing the search brings the top ten back.
  var ANSWERS_SEARCH_MAX = 10;

  function nameStarts(name, key) {
    var norm = window.QwillionQuiz.normalizeName;
    if (norm(name).indexOf(key) === 0) return true;
    return name.split(/[\s-]+/).some(function (word, i) { return i > 0 && norm(word).indexOf(key) === 0; });
  }

  function searchAnswers(raw) {
    var key = window.QwillionQuiz.normalizeName(raw || "");
    if (!key) { renderAnswers(); return; }
    answersResult.innerHTML = "";
    var info = quiz.runAnswers(answerIndex);
    var picks = answerPicks && answerPicks[answerIndex];
    var ranked = rankedAnswers(info, picks, picksTotal(picks));
    var mineId = quiz.run.team[answerIndex] ? quiz.run.team[answerIndex].pokemon.id : null;
    var row = function (id) {
      return answerRowHtml(id, ranked.rank(id), info.tierOf(id), ranked.pct(id), id === mineId);
    };
    var shown = "“" + raw.trim() + "”";
    var matches = ranked.ids.filter(function (id) {
      var mon = quiz.byId.get(id);
      return mon && nameStarts(mon.name, key);
    });
    if (!matches.length) {
      var found = quiz.findPokemon(raw);
      if (found && info.tierOf(found.pokemon.id)) matches = [found.pokemon.id];
      else {
        var miss;
        if (found) miss = info.missMessage(found.pokemon);
        else {
          var anyStarts = false;
          quiz.byId.forEach(function (p) { if (!anyStarts && nameStarts(p.name, key)) anyStarts = true; });
          miss = anyStarts ? "No answers start with " + shown + "." : "Never heard of " + shown + ".";
        }
        answersSub.textContent = "Searching " + ranked.sub.toLowerCase() + " · " + info.poolSize + " valid answers";
        answersTop.innerHTML = '<li class="answers-row answers-miss">' + escapeHtml(miss) + "</li>";
        return;
      }
    }
    answersSub.textContent = matches.length + (matches.length === 1 ? " answer" : " answers") +
      " matching " + shown + " · " + ranked.sub.toLowerCase();
    var more = matches.length - ANSWERS_SEARCH_MAX;
    answersTop.innerHTML = matches.slice(0, ANSWERS_SEARCH_MAX).map(row).join("") +
      (more > 0 ? '<li class="answers-row answers-miss">+' + more + " more. Keep typing…</li>" : "");
  }

  // Before answerModes: check one Pokemon by name.
  function checkAnswer(raw) {
    var info = quiz.runAnswers(answerIndex);
    var found = quiz.findPokemon(raw);
    if (!found) {
      answersResult.innerHTML = '<p class="answers-miss">Never heard of “' + escapeHtml(raw) + "”.</p>";
      return;
    }
    var mon = found.pokemon;
    var tier = info.tierOf(mon.id);
    if (!tier) {
      answersResult.innerHTML = '<p class="answers-miss">' + escapeHtml(info.missMessage(mon)) + "</p>";
      return;
    }
    var picks = answerPicks && answerPicks[answerIndex];
    var total = picksTotal(picks);
    var mine = quiz.run.team[answerIndex] && quiz.run.team[answerIndex].pokemon.id === mon.id;
    answersResult.innerHTML = '<ol class="answers-top">' +
      answerRowHtml(mon.id, 0, tier, total ? pctText(picks[mon.id], total) : "", mine) + "</ol>";
  }

  answersTabs.addEventListener("click", function (e) {
    var tab = e.target.closest(".answers-tab");
    if (!tab) return;
    answerIndex = Number(tab.dataset.index);
    renderAnswers();
  });
  answersModes.addEventListener("click", function (e) {
    var tab = e.target.closest(".answers-tab");
    if (!tab) return;
    answerMode = tab.dataset.mode;
    renderAnswers();
  });
  answersSearch.addEventListener("submit", function (e) {
    e.preventDefault();
    if (answerModesOn()) { searchAnswers(answersInput.value); return; }
    var raw = answersInput.value.trim();
    if (raw) checkAnswer(raw);
  });
  // Search as you type; before answerModes, picking a name from the
  // suggestions checks it straight away.
  answersInput.addEventListener("input", function () {
    if (answerModesOn()) { searchAnswers(answersInput.value); return; }
    var raw = answersInput.value.trim();
    var found = raw && quiz.findPokemon(raw);
    if (found && !found.corrected && found.pokemon.name.toLowerCase() === raw.toLowerCase()) checkAnswer(raw);
  });

  // ---------- Ball key: every tier in rarity order, joined by a line; the
  // tier you just caught lights up, with its name and description. ----------

  function buildBallKey() {
    var tiers = window.QwillionQuiz.TIERS;
    var items = tiers.map(function (t) {
      return '<li class="ball-key-item" data-tier="' + t.key + '" style="--tier-color:' + t.color + '">' +
        '<img src="' + t.sprite + '" alt="' + t.label + '" title="' + t.label + '" />' +
        '<span class="ball-key-points">' + t.points + "</span>" +
      "</li>";
    }).join("");
    ballKeyEl.innerHTML =
      '<ol class="ball-key-row">' + items + "</ol>" +
      '<p class="ball-key-caption"><span class="ball-key-label"></span><span class="ball-key-gain"></span><span class="ball-key-desc"></span></p>';
    setBallKey(null);
  }

  function setBallKey(tierKey) {
    var tiers = window.QwillionQuiz.TIERS;
    var litIndex = -1;
    tiers.forEach(function (t, i) { if (t.key === tierKey) litIndex = i; });
    ballKeyEl.querySelectorAll(".ball-key-item").forEach(function (item, i) {
      item.classList.toggle("is-lit", i === litIndex);
      item.classList.toggle("is-passed", litIndex >= 0 && i < litIndex);
    });
    // How far the connecting line fills: up to the lit ball.
    var row = ballKeyEl.querySelector(".ball-key-row");
    row.style.setProperty("--fill", litIndex < 0 ? "0" : String(litIndex / (tiers.length - 1)));
    var label = ballKeyEl.querySelector(".ball-key-label");
    var desc = ballKeyEl.querySelector(".ball-key-desc");
    var gain = ballKeyEl.querySelector(".ball-key-gain");
    if (litIndex < 0) {
      gain.textContent = "";
      ballKeyEl.classList.remove("has-lit");
      label.textContent = "Catch rarity";
      label.style.color = "";
      desc.textContent = "common → rarest";
    } else {
      var tier = tiers[litIndex];
      ballKeyEl.classList.add("has-lit");
      label.textContent = tier.label;
      label.style.color = tier.color;
      gain.textContent = "+" + tier.points;
      desc.textContent = tier.description;
    }
  }

  // ---------- Team rail: six slots that fill in as you catch. ----------

  function resetTeamRail() {
    var html = "";
    for (var i = 0; i < RUN_LENGTH; i++) {
      html += '<li class="team-rail-slot is-empty"><span class="team-rail-placeholder" aria-hidden="true"></span>' +
        '<span class="visually-hidden">Empty slot</span></li>';
    }
    teamRailSlots.innerHTML = html;
  }

  function addToTeamRail(member, index) {
    var slot = teamRailSlots.children[index];
    if (!slot) return;
    slot.className = "team-rail-slot is-filled";
    slot.innerHTML =
      '<img class="team-rail-sprite" src="' + member.spriteUrl + '" alt="" />' +
      '<span class="team-rail-text">' +
        '<span class="team-rail-name">' + member.pokemon.name + "</span>" +
        '<span class="team-rail-tier" style="color:' + member.tierColor + '">' +
          '<img src="' + member.tierSprite + '" alt="" />' + member.tierLabel + " +" + member.tierPoints +
        "</span>" +
      "</span>";
  }

  function setProgress(index, total) {
    progressEl.innerHTML = "Question " + index + " of " + total +
      '<span class="run-score">' + quiz.getRunScore() + " pts</span>";
  }

  function renderQuestion(q) {
    setBallKey(null);
    setProgress(q.index, q.total);
    questionEl.textContent = q.text;
    feedbackEl.innerHTML = "";
    feedbackEl.removeAttribute("data-state");
    inputEl.value = "";
    inputEl.disabled = false;
    setContinue(null);
    inputEl.focus();
  }

  // label: "Continue →" / "See my team →" to turn Throw into Continue, or
  // null to turn it back.
  function setContinue(label) {
    awaitingContinue = !!label;
    submitBtn.textContent = label || "Throw";
    submitBtn.classList.toggle("is-continue", awaitingContinue);
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
  }

  // "Read “pikahcu” as Pikachu." when autocorrect fixed a typo, else "".
  function correctedNote(result, pokemon, className) {
    if (!result.correctedFrom) return "";
    return '<p class="' + className + '">Read “' + escapeHtml(result.correctedFrom) + '” as ' + pokemon.name + ".</p>";
  }

  function renderUnknown(guess) {
    feedbackEl.setAttribute("data-state", "wrong");
    var msg = document.createElement("p");
    msg.className = "feedback-message";
    msg.textContent = "No Pokémon called “" + guess + "”. Try another.";
    feedbackEl.replaceChildren(msg);
  }

  // The throw plays full-screen (js/catch-screen.js), and the card below
  // keeps the result. With motion reduced it plays in the card instead.
  // onShown runs when the result is in; onBack once the page is back.
  function playCatch(resultEl, opts, onShown, onBack) {
    var stage = resultEl.querySelector(".catch-stage");
    var shown = window.QwillionCatchScreen && window.QwillionCatchScreen.show(opts, function () {
      stage.classList.add(opts.caught ? "is-caught" : "is-missed", "is-static");
      resultEl.classList.add("is-revealed");
      onShown();
    }, onBack);
    if (shown) return;
    window.QwillionCatchAnim.play(stage, opts.caught, function () {
      resultEl.classList.add("is-revealed");
      onShown();
      onBack();
    });
  }

  function renderMiss(result) {
    feedbackEl.setAttribute("data-state", "wrong");
    feedbackEl.innerHTML =
      '<div class="catch-result catch-result-miss">' +
        window.QwillionCatchAnim.stageMarkup(result.spriteUrl, result.pokemon.name, BALL_POKE) +
        '<div class="catch-info"><p class="feedback-message">' + result.message + "</p>" +
          correctedNote(result, result.pokemon, "catch-corrected") + "</div>" +
      "</div>";
    inputEl.disabled = true;
    playCatch(feedbackEl.firstElementChild, {
      caught: false,
      name: result.pokemon.name,
      spriteUrl: result.spriteUrl,
      ballUrl: BALL_POKE,
      infoHtml: '<p class="catch-screen-name">' + result.pokemon.name + "</p>" +
        '<p class="catch-screen-miss">' + result.message + "</p>" +
        correctedNote(result, result.pokemon, "catch-screen-corrected")
    }, function () {}, function () {
      inputEl.disabled = false;
      inputEl.value = "";
      inputEl.focus();
    });
  }

  // Sends the answer first (briefly): a first catch is labelled, and can
  // become an Ultra Ball, before the catch plays.
  function renderCaught(caught, isLastQuestion, correctedFrom) {
    inputEl.disabled = true;
    submitBtn.disabled = true;
    var questionIndex = quiz.run.index;
    sendAnswerQuickly(caught, questionIndex).then(function (res) {
      var r = res.now;
      var picks = "";
      if (r) {
        var first = window.QwillionQuiz.firstCatch(r.count, r.total, dailyDate);
        if (first.label) caught = quiz.markFirstCatch(first.ultra);
        // From the quietPicks daily, how many players picked it waits for the end screen.
        var quiet = window.QwillionQuiz.ruleOn("quietPicks", dailyDate);
        picks = first.label ? "First catch!" : quiet ? "" : pickText(r.count, r.total);
      }
      showCaught(caught, isLastQuestion, correctedFrom, picks, r ? null : res.later);
    });
  }

  function showCaught(caught, isLastQuestion, correctedFrom, picksText, picksLater) {
    var corrected = { correctedFrom: correctedFrom };
    var teamIndex = quiz.run.team.length - 1;
    feedbackEl.setAttribute("data-state", "correct");
    feedbackEl.innerHTML =
      '<div class="catch-result">' +
        window.QwillionCatchAnim.stageMarkup(caught.spriteUrl, caught.pokemon.name, caught.tierSprite) +
        '<div class="catch-info">' +
          '<p class="catch-name">' + caught.pokemon.name + '</p>' +
          '<p class="catch-stat">' + caught.detail + "</p>" +
          '<p class="catch-stat catch-picks"></p>' +
          correctedNote(corrected, caught.pokemon, "catch-corrected") +
        "</div>" +
        (window.QwillionFeatured ? window.QwillionFeatured.markup() : "") +
      "</div>";
    inputEl.disabled = true;
    submitBtn.disabled = true;
    setContinue(null);

    var resultEl = feedbackEl.firstElementChild;
    if (window.QwillionFeatured) window.QwillionFeatured.show(caught.pokemon.id, resultEl.querySelector(".catch-dex"));
    saveCatch(caught);
    var picksEl = resultEl.querySelector(".catch-picks");
    picksEl.textContent = picksText;
    // The API was slow: show the percentage when it comes (no first-catch bonus).
    if (picksLater && !window.QwillionQuiz.ruleOn("quietPicks", dailyDate)) {
      picksLater.then(function (r) { picksEl.textContent = pickText(r.count, r.total); });
    }
    playCatch(resultEl, {
      caught: true,
      name: caught.pokemon.name,
      spriteUrl: caught.spriteUrl,
      ballUrl: caught.tierSprite,
      infoHtml: '<p class="catch-screen-name">' + caught.pokemon.name + "</p>" +
        '<p class="catch-screen-tier" style="color:' + caught.tierColor + '">' +
          '<img src="' + caught.tierSprite + '" alt="" />' + caught.tierLabel +
          ' <span class="catch-screen-points">+' + caught.tierPoints + "</span></p>" +
        '<p class="catch-screen-desc">' + caught.tierDescription + "</p>" +
        correctedNote(corrected, caught.pokemon, "catch-screen-corrected")
    }, function () {
      setBallKey(caught.tierKey);
      setProgress(quiz.run.index + 1, quiz.run.length);
      addToTeamRail(caught, teamIndex);
      submitBtn.disabled = false;
      setContinue(isLastQuestion ? "See my team →" : "Continue →");
    }, function () {
      submitBtn.focus();
    });
  }

  formEl.addEventListener("submit", function (e) {
    e.preventDefault();
    if (!quiz) return;
    if (awaitingContinue) { advance(); return; }
    if (inputEl.disabled) return;
    var guess = inputEl.value.trim();
    if (!guess) return;

    var result = quiz.submitRunGuess(guess);
    if (result.ok) {
      renderCaught(result.caught, result.isLastQuestion, result.correctedFrom);
      return;
    }

    if (result.reason === "unknown") {
      renderUnknown(result.guess);
    } else if (result.reason === "wrong" || result.reason === "used") {
      renderMiss(result);
    }
  });

  function advance() {
    var adv = quiz.advanceRun();
    if (adv.done) {
      showTeamReveal(adv.team, adv.score);
    } else {
      renderQuestion(adv);
    }
  }

  function buildTeamSlot(member) {
    var slot = document.createElement("div");
    slot.className = "team-slot";
    slot.innerHTML =
      '<div class="team-slot-art">' +
        '<img class="team-ball" src="' + member.tierSprite + '" alt="" />' +
        '<img class="team-pokemon" src="' + member.spriteUrl + '" alt="' + member.pokemon.name + '" />' +
      "</div>" +
      '<p class="team-slot-name">' + member.pokemon.name + "</p>" +
      '<p class="team-slot-tier" style="color:' + member.tierColor + '">' + member.tierLabel + "</p>" +
      '<p class="team-slot-points">+' + member.tierPoints + "</p>" +
      '<p class="team-slot-picks">' + (member.firstCatch ? "First catch!" : "") + "</p>";
    return slot;
  }

  // ---------- Badge case (end screen) ----------
  // Eight empty slots; once the team is revealed, the points count up and
  // each badge you earned pops into its slot one at a time.
  var BADGE_POP_MS = 420;
  var revealTimers = [];

  function later(fn, ms) { revealTimers.push(setTimeout(fn, ms)); }
  function clearRevealTimers() {
    revealTimers.forEach(clearTimeout);
    revealTimers = [];
  }

  function preloadBadges() {
    window.QwillionQuiz.BADGES.forEach(function (b) {
      new Image().src = b.sprite;
      new Image().src = b.back;
    });
  }

  function resetBadgeCase() {
    var badges = window.QwillionQuiz.BADGES;
    document.getElementById("badgeCase").innerHTML = badges.map(function (b) {
      return '<li class="badge-slot" title="' + b.name + " \u2014 " + b.minScore + ' pts">' +
        '<img src="' + b.back + '" alt="' + b.name + ' (not earned)" />' +
      "</li>";
    }).join("");
    document.getElementById("teamBadgeCount").textContent = "0";
    document.getElementById("teamScoreValue").textContent = "0";
    document.getElementById("teamScoreDepth").textContent = "0 steps";
    document.getElementById("teamScoreNext").textContent = "";
  }

  function nextBadgeText(score) {
    var next = window.QwillionQuiz.BADGES.filter(function (b) { return score < b.minScore; })[0];
    if (!next) return "All eight badges, you're a Champion!";
    return (next.minScore - score) + " more pts for the " + next.name + ".";
  }

  function showScore(score) {
    var earned = window.QwillionQuiz.badgesForScore(score);
    var slots = document.querySelectorAll("#badgeCase .badge-slot");
    var valueEl = document.getElementById("teamScoreValue");
    var depthEl = document.getElementById("teamScoreDepth");
    var countEl = document.getElementById("teamBadgeCount");
    var nextEl = document.getElementById("teamScoreNext");

    function paintScore(v) {
      valueEl.textContent = v;
      depthEl.textContent = (v * 10).toLocaleString() + " steps";
    }
    var badges = window.QwillionQuiz.BADGES;
    function earn(i) {
      var img = slots[i].querySelector("img");
      img.src = badges[i].sprite;
      img.alt = badges[i].name;
      slots[i].classList.add("is-earned");
      countEl.textContent = i + 1;
    }

    var reduce = document.body.getAttribute("data-reduce-motion") === "true" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      paintScore(score);
      for (var i = 0; i < earned; i++) earn(i);
      nextEl.textContent = nextBadgeText(score);
      return;
    }

    // Points count up in chunky steps while the badges pop in one by one.
    var steps = 16;
    for (var s = 1; s <= steps; s++) {
      (function (s) { later(function () { paintScore(Math.round(score * s / steps)); }, s * 40); })(s);
    }
    for (var b = 0; b < earned; b++) {
      (function (b) { later(function () { earn(b); }, 500 + b * BADGE_POP_MS); })(b);
    }
    later(function () { nextEl.textContent = nextBadgeText(score); }, 500 + earned * BADGE_POP_MS);
  }

  function showTeamReveal(team, score) {
    card.hidden = true;
    clearRevealTimers();
    resetBadgeCase();
    teamGrid.innerHTML = "";
    answersEl.hidden = true;
    answerPicks = null;
    var slots = team.map(function (member) {
      var slot = buildTeamSlot(member);
      teamGrid.appendChild(slot);
      return slot;
    });
    teamReveal.hidden = false;
    refreshTeamPicks();
    // A daily is one team per day: no replay, just when the next one comes.
    playAgainBtn.hidden = !!dailyDate && !PLAYTEST;
    if (dailyDate) showNextDive(); else nextDiveEl.hidden = true;

    slots.forEach(function (slot, index) {
      var startAt = index * REVEAL_STAGGER_MS;
      later(function () { slot.classList.add("shaking"); }, startAt);
      later(function () {
        slot.classList.remove("shaking");
        slot.classList.add("revealed");
      }, startAt + REVEAL_SHAKE_MS);
    });
    later(function () { showScore(score); }, team.length * REVEAL_STAGGER_MS + 200);
    shareInfo = { team: team, score: score, date: dailyDate };
    shareBtn.hidden = true;
    if (window.QwillionShare && window.QwillionQuiz.ruleOn("shareCard", dailyDate)) {
      later(function () { shareBtn.hidden = false; }, team.length * REVEAL_STAGGER_MS + 600);
    }
    later(showAnswers, team.length * REVEAL_STAGGER_MS + 600);
  }

  shareBtn.addEventListener("click", function () {
    if (shareInfo && window.QwillionShare) window.QwillionShare.open(shareInfo);
  });

  // Only shown in a random route (no daily available), and in a playtest,
  // where it plays the same day again.
  playAgainBtn.addEventListener("click", function () {
    clearRevealTimers();
    teamReveal.hidden = true;
    answersEl.hidden = true;
    shareBtn.hidden = true;
    card.hidden = false;
    startNewRun(PLAYTEST ? currentDaily : null);
  });

  // Playtest Autocomplete (the button in the playtest bar): a random valid
  // answer for every question left, no throws, straight to the end screen.
  // Does nothing mid-throw or once the team is shown.
  function autocomplete() {
    if (!quiz || !quiz.run || !teamReveal.hidden || card.hidden) return;
    // A throw on the full-screen catch screen: skip to its result and close
    // it, as two taps would.
    var screen = document.querySelector(".catch-screen");
    for (var tap = 0; tap < 2 && screen && document.body.classList.contains("is-catch-screen"); tap++) {
      screen.dispatchEvent(new Event("pointerdown"));
    }
    if (inputEl.disabled && !awaitingContinue) return;
    while (true) {
      if (!awaitingContinue) {
        var res = quiz.autoCatchRun();
        if (!res) {
          feedbackEl.setAttribute("data-state", "wrong");
          feedbackEl.innerHTML = '<p class="feedback-message">Autocomplete: every answer to this one is already on the team.</p>';
          return;
        }
        addToTeamRail(res.caught, quiz.run.team.length - 1);
      }
      setContinue(null);
      var adv = quiz.advanceRun();
      if (adv.done) {
        setProgress(adv.team.length, adv.team.length);
        submitBtn.disabled = false;
        showTeamReveal(adv.team, adv.score);
        return;
      }
    }
  }
  if (PLAYTEST) PLAYTEST.autocomplete = autocomplete;

  // daily: the daily game to play, or null for a random route. A daily picks
  // up from what's saved on this device: the questions you already answered,
  // or your finished team.
  function startNewRun(daily) {
    resetTeamRail();
    dailyDate = daily ? daily.date : null;
    var q = daily ? quiz.startRun(RUN_LENGTH, daily.questions, daily.picks, daily.runs, daily.date) : quiz.startRun(RUN_LENGTH);
    var saved = daily && loadSaved(daily.date);
    if (saved && saved.catches.length) {
      try {
        var adv = null;
        saved.catches.slice(0, RUN_LENGTH).forEach(function (c, i) {
          addToTeamRail(quiz.restoreCatch(c), i);
          adv = quiz.advanceRun();
        });
        if (adv.done) {
          setModeLine(daily, true);
          showTeamReveal(adv.team, adv.score);
          return;
        }
        q = adv;
      } catch (err) {
        console.warn("Qwillion: couldn't restore your saved route.", err);
        resetTeamRail();
        q = quiz.startRun(RUN_LENGTH, daily.questions, daily.picks, daily.runs, daily.date);
      }
    }
    renderQuestion(q);
  }

  function setModeLine(daily, finished) {
    var el = document.getElementById("diveSub");
    if (!el) return;
    if (daily && finished) el.textContent = (daily.isToday ? "You've done today's route (" : "You've done the latest route (") + daily.date + "). Here's your team.";
    else if (!daily) el.textContent = "Catch six Pokémon to build a team. No repeats.";
    else if (daily.isToday) el.textContent = "Today's daily route (" + daily.date + "). Catch six Pokémon to build your team. No repeats.";
    else el.textContent = "Latest daily route (" + daily.date + "). Catch six Pokémon to build your team. No repeats.";
  }

  // The game the site opens with, from the API: today's published daily, else
  // the most recent one before today. "Today" is decided by the server (each
  // daily unlocks at midnight in its release timezone), not this device's
  // clock. Resolves to null (a random route) if none is published, the API is
  // unreachable, or the game doesn't validate against the Pokemon data.
  function fetchOpeningDaily() {
    if (PLAYTEST) return fetchPlaytestDaily();
    return fetch((window.QWILLION_API || "") + "/api/daily/current", { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (game) {
        if (game && game.allTime) quiz.setAllTimePicks(game.allTime); // counts for random routes too
        if (!game || !Array.isArray(game.questions) || game.questions.length !== RUN_LENGTH) return null;
        game.questions.forEach(function (spec) { quiz.buildQuestion(spec); }); // throws if invalid
        return { date: game.date, questions: game.questions, picks: game.picks, runs: game.runs, isToday: !!game.isToday, timeZone: game.releaseTimeZone };
      })
      .catch(function (err) {
        console.warn("Qwillion: couldn't load the daily.", err);
        return null;
      });
  }

  // Playtest: the chosen day's daily (upcoming ones too), with that day's
  // real picks so it scores as players see it, or null for six random
  // questions.
  function fetchPlaytestDaily() {
    return PLAYTEST.ready.then(function (ok) {
      if (!ok) return null;
      PLAYTEST.api("/api/daily/current")
        .then(function (game) { if (game && game.allTime) quiz.setAllTimePicks(game.allTime); })
        .catch(function () {});
      if (PLAYTEST.mode !== "day") return null;
      return Promise.all([
        PLAYTEST.api("/api/daily/" + PLAYTEST.date),
        PLAYTEST.api("/api/daily/" + PLAYTEST.date + "/answers").catch(function () { return null; })
      ]).then(function (res) {
        var game = res[0];
        var day = res[1] || {};
        game.questions.forEach(function (spec) { quiz.buildQuestion(spec); });
        return { date: game.date, questions: game.questions, picks: day.picks || [], runs: day.runs || 0, isToday: false, timeZone: null };
      });
    }).catch(function (err) {
      console.warn("Qwillion: couldn't load the playtest daily.", err);
      return null;
    });
  }

  function loadQuiz() {
    try {
      var stats = window.QWILLION_POKEMON_STATS;
      var survey = window.QWILLION_SURVEY_2019;
      var bulbapedia = window.QWILLION_BULBAPEDIA_2026;
      var googletrends = window.QWILLION_GOOGLETRENDS;
      if (!stats || !survey || !bulbapedia || !googletrends) throw new Error("quiz data scripts not loaded");

      quiz = new window.QwillionQuiz({ stats: stats, survey: survey, bulbapedia: bulbapedia, googletrends: googletrends });
      buildBallKey();
      preloadBadges();
      fetchOpeningDaily().then(function (daily) {
        card.removeAttribute("aria-busy");
        currentDaily = daily;
        setModeLine(daily);
        startNewRun(daily);
      });
    } catch (err) {
      questionEl.textContent = "Couldn't load the quiz data. Try reloading the page.";
      card.removeAttribute("aria-busy");
      console.error("Qwillion: failed to load run quiz data", err);
    }
  }

  loadQuiz();
})();
