// The Profile screen: streaks, stats and every daily team you've caught,
// for everyone. Guests' come from what this device saved; signing in with
// Google (through Firebase Auth) keeps them in an account, so they follow you
// to any device. The Firebase SDK is only loaded once someone
// signs in, so guests never talk to Google.
//
// Accounts live in the Qwillion API (worker/src/accounts.js); this file
// sends the Firebase ID token with each call. Shown from the "profiles"
// daily on (RULES_FROM in js/quiz.js).
(function () {
  "use strict";

  var API = window.QWILLION_API || "";
  // Playtest (js/playtest.js): only its own plays, and no account.
  var PLAYTEST = window.QWILLION_PLAYTEST || null;
  var FIREBASE = PLAYTEST ? null : window.QWILLION_FIREBASE;
  var FIREBASE_SDK = "https://www.gstatic.com/firebasejs/13.5.0/";
  var SIGNED_IN_KEY = "qwillion:signedIn";
  var DAY_PREFIX = PLAYTEST ? PLAYTEST.prefix + "day:" : "qwillion:daily:";
  var RUN_LENGTH = 6;
  // The first daily everyone could play: the calendar starts here. (The two
  // before it, in November, were tests.)
  var FIRST_DAILY = "2026-12-06";
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  var dialog = document.getElementById("profileDialog");
  var body = document.getElementById("profileBody");
  var trigger = document.getElementById("profileTrigger");
  var triggerImg = document.getElementById("profileTriggerImg");
  var navProfile = document.getElementById("navProfile");
  if (!dialog || !body) return;

  var state = {
    dates: null,        // every published daily up to today, oldest first
    today: null,
    user: null,         // Firebase user
    account: null,      // {player, name, avatarId, avatarShiny, createdAt}
    accountDays: {},    // date -> catches, from the account
    month: null,        // calendar month shown, "YYYY-MM"
    openDay: null,      // date tapped on the calendar
    dayStatus: "",      // while its results load, or why they couldn't
    editing: false,
    status: "",
    busy: false
  };

  function enabled() {
    return !!(window.QwillionQuiz && window.QwillionQuiz.ruleOn("profiles"));
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  // ---------- Days: date -> the catches saved for that daily ----------

  function localDays() {
    var out = {};
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var key = localStorage.key(i);
        if (key.indexOf(DAY_PREFIX) !== 0) continue;
        var saved = JSON.parse(localStorage.getItem(key) || "null");
        if (saved && Array.isArray(saved.catches) && saved.catches.length) out[key.slice(DAY_PREFIX.length)] = saved.catches;
      }
    } catch (e) { /* storage unavailable */ }
    return out;
  }

  function writeLocalDay(date, catches) {
    try { localStorage.setItem(DAY_PREFIX + date, JSON.stringify({ catches: catches })); } catch (e) {}
  }

  // This device's days and the account's together; where both have a day,
  // the one with more catches.
  function allDays() {
    var out = localDays();
    Object.keys(state.accountDays).forEach(function (date) {
      var c = state.accountDays[date];
      if (!out[date] || c.length > out[date].length) out[date] = c;
    });
    return out;
  }

  // How many of a day's six questions were caught, not timed out.
  function caughtCount(catches) { return catches.filter(function (c) { return !c.miss; }).length; }

  function isDone(catches) { return !!catches && catches.length >= RUN_LENGTH; }

  // ---------- Streaks and stats ----------

  // Streaks count dailies in a row (a day with no daily doesn't break one).
  // Today's daily only counts once it's done; until then the streak runs to
  // yesterday's.
  function streaks(days) {
    var dates = state.dates || [];
    var best = 0, run = 0, current = 0;
    dates.forEach(function (d) {
      run = isDone(days[d]) ? run + 1 : 0;
      if (run > best) best = run;
    });
    for (var i = dates.length - 1; i >= 0; i--) {
      if (isDone(days[dates[i]])) current++;
      else if (dates[i] === state.today && current === 0) continue;
      else break;
    }
    return { current: current, best: best };
  }

  function tierByKey(key) {
    var tiers = window.QwillionQuiz.TIERS;
    for (var i = 0; i < tiers.length; i++) if (tiers[i].key === key) return tiers[i];
    return tiers[0];
  }

  function dayScore(catches) {
    return catches.reduce(function (sum, c) { return sum + (c.miss ? 0 : tierByKey(c.tierKey).points); }, 0);
  }

  function stats(days) {
    var s = streaks(days);
    var finished = 0, caught = 0, master = 0, bestScore = 0;
    Object.keys(days).forEach(function (date) {
      var catches = days[date];
      caught += caughtCount(catches);
      catches.forEach(function (c) { if (c.tierKey === "master") master++; });
      if (isDone(catches)) {
        finished++;
        bestScore = Math.max(bestScore, dayScore(catches));
      }
    });
    return { current: s.current, best: s.best, finished: finished, caught: caught, master: master, bestScore: bestScore };
  }

  // The days changed, and with them the partners there are to pick from.
  function updatePartners() {
    if (window.QwillionSkins) window.QwillionSkins.refresh();
  }

  function loadDates() {
    return fetch(API + "/api/daily", { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (res) {
        if (!res || !Array.isArray(res.dates)) return;
        state.dates = res.dates;
        state.today = res.today;
        render();
      })
      .catch(function () { /* stats show without streaks */ });
  }

  // ---------- Firebase sign-in ----------

  var fb = null;          // { auth, m } once loaded
  var fbLoading = null;

  function loadFirebase() {
    if (!FIREBASE) return Promise.reject(new Error("Sign-in isn't set up."));
    if (fbLoading) return fbLoading;
    fbLoading = Promise.all([import(FIREBASE_SDK + "firebase-app.js"), import(FIREBASE_SDK + "firebase-auth.js")])
      .then(function (mods) {
        var app = mods[0].initializeApp(FIREBASE);
        var m = mods[1];
        fb = { auth: m.getAuth(app), m: m };
        // Local testing only: QWILLION_FIREBASE.emulator points at the
        // Firebase Auth emulator (see worker/README.md).
        if (FIREBASE.emulator) m.connectAuthEmulator(fb.auth, FIREBASE.emulator, { disableWarnings: true });
        m.onAuthStateChanged(fb.auth, onUser);
        return fb;
      });
    fbLoading.catch(function (err) {
      fbLoading = null;
      console.warn("Qwillion: couldn't load sign-in.", err);
    });
    return fbLoading;
  }

  function onUser(user) {
    state.user = user;
    if (user) {
      try { localStorage.setItem(SIGNED_IN_KEY, "1"); } catch (e) {}
      link();
    } else {
      try { localStorage.removeItem(SIGNED_IN_KEY); } catch (e) {}
      state.account = null;
      state.accountDays = {};
      render();
    }
  }

  function call(method, path, payload) {
    if (!state.user) return Promise.reject(new Error("Not signed in."));
    return state.user.getIdToken().then(function (token) {
      var opts = { method: method, headers: { "X-Account-Token": token }, cache: "no-store" };
      if (payload !== undefined) {
        opts.headers["Content-Type"] = "application/json";
        opts.body = JSON.stringify(payload);
      }
      return fetch(API + path, opts);
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (!r.ok) throw new Error(data.error || "Something went wrong.");
        return data;
      });
    });
  }

  function localPlayer() {
    try { return localStorage.getItem("qwillion:player"); } catch (e) { return null; }
  }

  // Signed in: fetch the account (made on first sign-in, taking this
  // device's player id), then merge its days with this device's, each way.
  function link() {
    state.busy = true;
    render();
    call("POST", "/api/me/link", { player: localPlayer() })
      .then(function (res) {
        state.account = res.account;
        if (res.account.player && res.account.player !== localPlayer() && window.QwillionRun) {
          window.QwillionRun.setPlayerId(res.account.player);
        }
        var remote = {};
        res.days.forEach(function (d) { remote[d.date] = d.catches; });
        var local = localDays();
        Object.keys(local).forEach(function (date) {
          if (!remote[date] || local[date].length > remote[date].length) {
            remote[date] = local[date];
            call("POST", "/api/me/days", { date: date, catches: local[date] }).catch(function () {});
          }
        });
        Object.keys(remote).forEach(function (date) {
          if (!local[date] || remote[date].length > local[date].length) {
            writeLocalDay(date, remote[date]);
            if (window.QwillionRun) window.QwillionRun.reloadDaily(date);
          }
        });
        state.accountDays = remote;
        state.busy = false;
        updatePartners();
        render();
      })
      .catch(function (err) {
        state.busy = false;
        setStatus("Couldn't reach your account: " + err.message);
      });
  }

  function signInGoogle() {
    setStatus("");
    loadFirebase().then(function () {
      return fb.m.signInWithPopup(fb.auth, new fb.m.GoogleAuthProvider());
    }).catch(function (err) {
      if (err && (err.code === "auth/popup-closed-by-user" || err.code === "auth/cancelled-popup-request")) return;
      setStatus(err && err.code === "auth/popup-blocked"
        ? "Your browser blocked the sign-in window. Allow pop-ups for this site and try again."
        : "Couldn't sign in with Google. Try again in a moment.");
    });
  }

  // This device goes back to being a fresh guest: the account's days stay
  // in the account, not here, so someone else signing in on this device
  // doesn't get them.
  function forgetDevice() {
    try {
      Object.keys(allDays()).forEach(function (date) { localStorage.removeItem(DAY_PREFIX + date); });
      localStorage.removeItem("qwillion:player");
      localStorage.removeItem("qwillion:bestStreak");
      localStorage.removeItem(SIGNED_IN_KEY);
    } catch (e) {}
    location.reload();
  }

  function signOut() {
    if (!window.confirm("Sign out? Your teams stay in your account, and this device starts fresh.")) return;
    fb.m.signOut(fb.auth).then(forgetDevice);
  }

  // Firebase only deletes a sign-in used in the last five minutes; a little
  // less here, to leave time for the rest.
  var RECENT_SIGN_IN_MS = 4 * 60 * 1000;

  // Signs the player in again, for deleting.
  function reauthenticate(user) {
    return fb.m.reauthenticateWithPopup(user, new fb.m.GoogleAuthProvider());
  }

  // The saved profile and teams go first, and only once the server says
  // they're gone does the Firebase sign-in: without a sign-in, a failed
  // delete could never be tried again.
  function deleteAccount() {
    if (state.busy) return;
    if (!window.confirm("Delete your account? Your streak, profile and saved teams are erased for good, on every device. This can't be undone.")) return;
    var user = state.user;
    var erased = false;
    state.busy = true;
    setStatus("Deleting…");
    user.getIdTokenResult()
      .then(function (res) {
        if (Date.now() - Date.parse(res.authTime) >= RECENT_SIGN_IN_MS) return reauthenticate(user);
      })
      .then(function () { return call("DELETE", "/api/me"); })
      .then(function () {
        erased = true;
        return fb.m.deleteUser(user);
      })
      .catch(function (err) {
        // This device's clock was off, so the sign-in was older than it looked.
        if (!erased || !err || err.code !== "auth/requires-recent-login") throw err;
        return reauthenticate(user).then(function () { return fb.m.deleteUser(user); });
      })
      .then(function () {
        window.alert("Your account is deleted.");
        forgetDevice();
      })
      .catch(function (err) {
        console.warn("Qwillion: couldn't delete the account.", err);
        state.busy = false;
        setStatus(erased ? "Your profile and teams are erased, but your sign-in isn't yet. Choose Delete account again to finish."
          : "Couldn't delete your account. Try again in a minute.");
      });
  }

  function saveProfile(changes) {
    state.busy = true;
    render();
    call("POST", "/api/me", changes)
      .then(function (res) {
        // Only the name: an avatar picked meanwhile may still be on its way.
        if (state.account) state.account.name = res.account.name;
        state.busy = false;
        state.editing = false;
        setStatus("");
      })
      .catch(function (err) {
        state.busy = false;
        setStatus(err.message);
      });
  }

  // Picking an avatar shows it straight away and stays in Edit, so you can
  // try others. One save runs at a time; if you've picked another by the time
  // it's done, that one is saved next, so the last pick always wins.
  var avatarSaving = false;
  var savedAvatar = null; // what the server has, to go back to if a save fails

  function pickAvatar(id, shiny) {
    var a = state.account;
    if (!a || (a.avatarId === id && !!a.avatarShiny === shiny)) return;
    if (!avatarSaving) savedAvatar = { id: a.avatarId, shiny: !!a.avatarShiny };
    a.avatarId = id;
    a.avatarShiny = shiny;
    setStatus("");
    if (!avatarSaving) saveAvatar();
  }

  function saveAvatar() {
    var a = state.account;
    var sent = { id: a.avatarId, shiny: !!a.avatarShiny };
    avatarSaving = true;
    call("POST", "/api/me", { avatarId: sent.id, avatarShiny: sent.shiny }).then(function () {
      avatarSaving = false;
      savedAvatar = sent;
      if (state.account === a && (a.avatarId !== sent.id || a.avatarShiny !== sent.shiny)) saveAvatar();
    }, function (err) {
      avatarSaving = false;
      if (state.account !== a) return;
      a.avatarId = savedAvatar.id;
      a.avatarShiny = savedAvatar.shiny;
      setStatus("Couldn't save that avatar: " + err.message);
    });
  }

  // A catch in today's daily: into the account too, and a partner to pick.
  document.addEventListener("qwillion:catch-saved", function (e) {
    var d = e.detail;
    if (state.account) {
      state.accountDays[d.date] = d.catches.slice();
      call("POST", "/api/me/days", { date: d.date, catches: d.catches }).catch(function () {});
    }
    updatePartners();
    if (dialog.open) render();
  });

  // ---------- Rendering ----------

  function setStatus(text) {
    state.status = text;
    render();
  }

  function pokemonName(id) {
    var list = (window.QWILLION_POKEMON_STATS && window.QWILLION_POKEMON_STATS.pokemon) || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i].name;
    return "#" + id;
  }

  function avatarUrl() {
    var a = state.account;
    if (a && a.avatarId) return a.avatarShiny ? window.QwillionQuiz.shinySpriteUrl(a.avatarId) : window.QwillionQuiz.spriteUrl(a.avatarId);
    var skins = window.QwillionSkins;
    return skins ? skins.spriteUrl(skins.current()) : "assets/qwilfish.png";
  }

  function displayName() {
    if (state.account) return state.account.name || "Trainer";
    return "Guest";
  }

  function monthLabel(ym) {
    return MONTHS[Number(ym.slice(5, 7)) - 1] + " " + ym.slice(0, 4);
  }

  function shiftMonth(ym, n) {
    var d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1));
    return d.toISOString().slice(0, 7);
  }

  function headerHtml() {
    var sub = PLAYTEST ? "Playtest plays only"
      : state.account ? "Joined " + monthLabel(state.account.createdAt.slice(0, 7))
      : state.user ? "Signing in…" : "Saved on this device only";
    var edit = state.account && !state.editing
      ? '<button type="button" class="profile-link" data-action="edit">Edit</button>' : "";
    return '<div class="profile-head">' +
      '<img class="profile-avatar" src="' + avatarUrl() + '" alt="" />' +
      '<div class="profile-who"><p class="profile-name">' + escapeHtml(displayName()) + "</p>" +
      '<p class="profile-sub">' + escapeHtml(sub) + "</p></div>" + edit + "</div>";
  }

  function editHtml(days) {
    if (!state.editing || !state.account) return "";
    var seen = {};
    var shinies = {}; // ids caught shiny at least once
    var ids = [];
    Object.keys(days).sort().reverse().forEach(function (date) {
      days[date].forEach(function (c) {
        if (c.miss) return; // ran out of time
        if (!seen[c.id]) { seen[c.id] = true; ids.push(c.id); }
        if (c.shiny) shinies[c.id] = true;
      });
    });
    var current = state.account.avatarId;
    var shown = ids.slice(0, 48);
    if (seen[current] && shown.indexOf(current) === -1) shown.push(current);
    function option(id, shiny) {
      var name = escapeHtml((shiny ? "Shiny " : "") + pokemonName(id));
      return '<button type="button" class="skin-option" role="radio" data-action="avatar" data-id="' + id + '"' + (shiny ? ' data-shiny="1"' : "") +
        ' aria-checked="' + String(current === id && !!state.account.avatarShiny === shiny) + '" title="' + name + '" aria-label="' + name + '">' +
        '<img src="' + (shiny ? window.QwillionQuiz.shinySpriteUrl(id) : window.QwillionQuiz.spriteUrl(id)) + '" alt="" loading="lazy" />' +
        (shiny ? '<span class="shiny-mark" aria-hidden="true">&#10022;</span>' : "") + "</button>";
    }
    // The one picked also offers its shiny, right after it, if you've caught it.
    var avatars = shown.map(function (id) {
      return option(id, false) + (id === current && shinies[id] ? option(id, true) : "");
    }).join("");
    return '<form class="profile-edit" data-action="save-name">' +
        '<label class="pref-label" for="profileName">Name</label>' +
        '<div class="quiz-form"><input type="text" id="profileName" class="quiz-input" maxlength="20" placeholder="Trainer" value="' +
          escapeHtml(state.account.name || "") + '" />' +
        '<button type="submit" class="quiz-submit"' + (state.busy ? " disabled" : "") + ">Save</button></div>" +
      "</form>" +
      '<p class="pref-label profile-label">Avatar</p>' +
      (ids.length
        ? '<p class="pref-desc">Any Pokémon you\'ve caught.</p><div class="skin-picker profile-avatars" role="radiogroup" aria-label="Avatar">' +
          '<button type="button" class="skin-option" role="radio" data-action="avatar" data-id="0" aria-checked="' + String(!state.account.avatarId) +
          '" title="Your partner" aria-label="Your partner"><img src="' + (window.QwillionSkins ? window.QwillionSkins.spriteUrl(window.QwillionSkins.current()) : "assets/qwilfish.png") +
          '" alt="" /></button>' + avatars + "</div>"
        : '<p class="pref-desc">Catch some Pokémon to pick one as your avatar.</p>') +
      '<button type="button" class="quiz-next" data-action="done">Done</button>';
  }

  function statsHtml(s) {
    var known = !!state.dates;
    function cell(value, label) {
      return '<div class="profile-stat"><span class="profile-stat-value">' + value + '</span><span class="profile-stat-label">' + label + "</span></div>";
    }
    return '<div class="profile-stats">' +
      cell(known ? s.current : "–", "Streak") +
      cell(known ? s.best : "–", "Best streak") +
      cell(s.finished, "Routes done") +
      cell(s.caught, "Caught") +
      cell(s.bestScore, "Best score") +
      cell(s.master, "Master Balls") +
      "</div>";
  }

  function calendarHtml(days) {
    if (!state.month) state.month = (state.today || window.qwillionReleaseToday()).slice(0, 7);
    var ym = state.month;
    var dailies = {};
    (state.dates || []).forEach(function (d) { if (d >= FIRST_DAILY) dailies[d] = true; });
    var first = new Date(ym + "-01T00:00:00Z");
    var lead = first.getUTCDay();
    var count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
    var cells = "";
    for (var i = 0; i < lead; i++) cells += '<li class="cal-day is-blank" aria-hidden="true"></li>';
    for (var n = 1; n <= count; n++) {
      var date = ym + "-" + String(n).padStart(2, "0");
      var catches = days[date];
      var cls = "cal-day";
      var label = date;
      if (isDone(catches)) { cls += " is-done"; label += ", " + (caughtCount(catches) === RUN_LENGTH ? "team caught" : "finished, " + caughtCount(catches) + " of 6 caught"); }
      else if (catches) { cls += " is-partial"; label += ", " + caughtCount(catches) + " of 6 caught"; }
      else if (dailies[date]) {
        if (date !== state.today) cls += " is-missed";
        label += ", not played";
      } else cls += " is-none";
      if (date === state.today) cls += " is-today";
      if (date === state.openDay) cls += " is-open";
      cells += catches || dailies[date]
        ? '<li class="' + cls + '"><button type="button" data-action="day" data-date="' + date + '" aria-label="' + label + '">' + n + "</button></li>"
        : '<li class="' + cls + '"><span aria-label="' + label + '">' + n + "</span></li>";
    }
    var canBack = FIRST_DAILY.slice(0, 7) < ym;
    var canNext = ym < (state.today || window.qwillionReleaseToday()).slice(0, 7);
    return '<section class="profile-history" aria-label="History">' +
      '<div class="cal-head">' +
        '<button type="button" class="dialog-close cal-nav" data-action="month" data-step="-1" aria-label="Previous month"' + (canBack ? "" : " disabled") + ">&lsaquo;</button>" +
        '<p class="pref-label">' + monthLabel(ym) + "</p>" +
        '<button type="button" class="dialog-close cal-nav" data-action="month" data-step="1" aria-label="Next month"' + (canNext ? "" : " disabled") + ">&rsaquo;</button>" +
      "</div>" +
      '<ol class="cal-week" aria-hidden="true"><li>S</li><li>M</li><li>T</li><li>W</li><li>T</li><li>F</li><li>S</li></ol>' +
      '<ol class="cal-grid">' + cells + "</ol>" +
      dayHtml(days) +
      "</section>";
  }

  // Under the calendar: why the day tapped has no results to open.
  function dayHtml(days) {
    var text = "Tap a day to see its results.";
    if (state.dayStatus) text = state.dayStatus;
    else if (state.openDay && !days[state.openDay]) {
      text = state.openDay === state.today ? "You haven't played today's daily yet." : "You didn't play this daily.";
    }
    return '<p class="pref-desc profile-hint" role="status">' + escapeHtml(text) + "</p>";
  }

  // A day tapped on the calendar: its results screen if it was played
  // (js/run-quiz-ui.js; today's goes back to the game), else dayHtml says so.
  function openDay(date) {
    var catches = allDays()[date];
    state.openDay = date;
    state.dayStatus = catches ? "Loading\u2026" : "";
    render();
    var cell = body.querySelector('[data-date="' + date + '"]');
    if (cell) cell.focus();
    if (!catches) { window.QwillionRun.cancelPast(); return; }
    window.QwillionRun.showPast(date, catches).then(function () {
      if (state.openDay === date) dialog.close();
    }, function (err) {
      if (state.openDay !== date) return;
      state.dayStatus = err.message;
      render();
    });
  }

  function accountHtml() {
    var status = '<p class="share-status profile-status" aria-live="polite">' + escapeHtml(state.status) + "</p>";
    if (state.user) {
      var who = state.user.email ? "Signed in as " + state.user.email + "." : "Signed in.";
      var off = state.busy ? " disabled" : "";
      return '<section class="profile-account">' +
        '<p class="pref-desc">' + escapeHtml(who) + "</p>" + status +
        '<div class="share-actions">' +
          '<button type="button" class="quiz-next" data-action="sign-out"' + off + '>Sign out</button>' +
          '<button type="button" class="quiz-next profile-danger" data-action="delete"' + off + '>Delete account</button>' +
        "</div></section>";
    }
    if (!FIREBASE) return "";
    return '<section class="profile-account">' +
      '<p class="pref-label">Save your progress</p>' +
      '<p class="pref-desc profile-pitch">Sign in to keep your streak and teams safe and play on any device. Optional, and free.</p>' +
      '<button type="button" class="quiz-next profile-google" data-action="google">Continue with Google</button>' +
      status +
      '<p class="pref-desc profile-fine">Your email stays with Firebase, Google\'s sign-in service; Qwillion only keeps your name, avatar and teams. <a href="privacy.html" target="_blank" rel="noopener">Privacy</a></p>' +
      "</section>";
  }

  function render() {
    paintTrigger();
    if (!dialog.open) return;
    var days = allDays();
    // While editing: a name typed but not saved, where the avatars are
    // scrolled to, and the one with the keyboard's focus.
    var keepName = document.getElementById("profileName");
    var name = keepName ? keepName.value : null;
    var keepGrid = body.querySelector(".profile-avatars");
    var gridTop = keepGrid ? keepGrid.scrollTop : 0;
    var focused = keepGrid && keepGrid.contains(document.activeElement) ? document.activeElement.dataset : null;
    body.innerHTML = headerHtml() +
      (state.editing ? editHtml(days) : statsHtml(stats(days)) + (PLAYTEST ? "" : calendarHtml(days))) +
      '<hr class="rule" />' + accountHtml();
    var nameEl = document.getElementById("profileName");
    if (nameEl && name !== null) nameEl.value = name;
    var grid = body.querySelector(".profile-avatars");
    if (grid) {
      grid.scrollTop = gridTop;
      var again = focused && grid.querySelector('[data-id="' + focused.id + '"]' + (focused.shiny ? "[data-shiny]" : ":not([data-shiny])"));
      if (again) again.focus({ preventScroll: true });
    }
  }

  function paintTrigger() {
    if (triggerImg) triggerImg.src = avatarUrl();
  }

  body.addEventListener("click", function (e) {
    var el = e.target.closest("[data-action]");
    if (!el || el.tagName === "FORM") return;
    var action = el.dataset.action;
    if (action === "google") signInGoogle();
    else if (action === "sign-out") signOut();
    else if (action === "delete") deleteAccount();
    else if (action === "edit") { state.editing = true; state.status = ""; render(); }
    else if (action === "done") {
      // A name typed but not saved is saved on the way out.
      var typed = document.getElementById("profileName").value;
      if (typed.trim() !== (state.account.name || "")) saveProfile({ name: typed });
      else { state.editing = false; render(); }
    }
    else if (action === "avatar") pickAvatar(Number(el.dataset.id) || null, el.dataset.shiny === "1");
    else if (action === "month") { state.month = shiftMonth(state.month, Number(el.dataset.step)); state.openDay = null; state.dayStatus = ""; window.QwillionRun.cancelPast(); render(); }
    else if (action === "day") openDay(el.dataset.date);
  });

  body.addEventListener("submit", function (e) {
    e.preventDefault();
    if (e.target.dataset.action === "save-name") {
      saveProfile({ name: document.getElementById("profileName").value });
    }
  });

  function open() {
    if (!enabled()) return;
    state.editing = false;
    state.openDay = null;
    state.dayStatus = "";
    state.month = null;
    if (!dialog.open) dialog.showModal();
    render();
    if (!state.dates) loadDates();
  }

  // Closed while a day was loading: it doesn't open any more.
  dialog.addEventListener("close", function () {
    state.openDay = null;
    if (window.QwillionRun) window.QwillionRun.cancelPast();
  });
  document.getElementById("profileClose").addEventListener("click", function () { dialog.close(); });
  dialog.addEventListener("click", function (e) { if (e.target === dialog) dialog.close(); });
  if (trigger) trigger.addEventListener("click", open);
  if (navProfile) {
    navProfile.addEventListener("click", function (e) {
      e.preventDefault();
      var menu = document.getElementById("menuDialog");
      if (menu) menu.close();
      open();
    });
  }

  document.addEventListener("qwillion:partner", paintTrigger); // js/skins.js

  // For js/pokedex.js: every day's catches (this device's and the account's).
  window.QwillionProfile = { open: open, days: allDays };

  // ---------- Start ----------

  if (!enabled()) return;
  if (trigger) trigger.hidden = false;
  if (navProfile) navProfile.hidden = false;
  paintTrigger();
  loadDates();
  var signedIn = false;
  try { signedIn = localStorage.getItem(SIGNED_IN_KEY) === "1"; } catch (e) {}
  if (FIREBASE && signedIn) loadFirebase().catch(function () {});
})();
