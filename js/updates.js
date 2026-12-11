// Updates board: renders window.QWILLION_UPDATES (data/updates.js) into the
// Updates dialog, opened from the menu. A dot on the menu button and the
// Updates entry marks a patch the player hasn't seen yet.
(function () {
  "use strict";

  // An entry dated after today (in the release timezone) is a patch pushed
  // ahead of its daily: it stays hidden until that daily goes live, except
  // in a playtest (js/playtest.js), which shows it marked "upcoming".
  var PLAYTEST = window.QWILLION_PLAYTEST || null;
  var today = typeof window.qwillionReleaseToday === "function" ? window.qwillionReleaseToday() : null;
  function upcoming(u) { return !!today && !!u.date && String(u.date) > today; }
  var updates = (Array.isArray(window.QWILLION_UPDATES) ? window.QWILLION_UPDATES : []).filter(function (u) {
    return PLAYTEST || !upcoming(u);
  });
  var SEEN_KEY = "qwillion:updatesSeen";
  var TAGS = {
    "new": "New",
    "fix": "Fix",
    "tweak": "Tweak",
    "behind": "Tech"
  };

  var dialog = document.getElementById("updatesDialog");
  var list = document.getElementById("updatesList");
  var nav = document.getElementById("navUpdates");
  var close = document.getElementById("updatesClose");
  var dot = document.getElementById("updatesDot");
  var menuDialog = document.getElementById("menuDialog");
  var menuTrigger = document.getElementById("menuTrigger");
  if (!dialog || !list || !nav) return;

  function formatDate(iso) {
    var parts = String(iso || "").split("-").map(Number);
    if (parts.length !== 3 || parts.some(isNaN)) return String(iso || "");
    var d = new Date(parts[0], parts[1] - 1, parts[2]);
    return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function render() {
    list.innerHTML = "";
    if (!updates.length) {
      list.appendChild(el("li", "updates-empty", "No updates posted yet."));
      return;
    }
    updates.forEach(function (u, i) {
      var item = el("li", "update" + (i === 0 ? " is-latest" : ""));

      var head = el("div", "update-head");
      head.appendChild(el("span", "update-version", "v" + u.version));
      if (upcoming(u)) head.appendChild(el("span", "update-latest update-upcoming", "upcoming"));
      else if (i === 0) head.appendChild(el("span", "update-latest", "latest"));
      var time = el("time", "update-date", formatDate(u.date));
      time.dateTime = u.date || "";
      head.appendChild(time);
      item.appendChild(head);

      if (u.title) item.appendChild(el("h3", "update-title", u.title));

      var notes = el("ul", "update-notes");
      (u.notes || []).forEach(function (n) {
        var note = typeof n === "string" ? { tag: "new", text: n } : n;
        var tag = TAGS[note.tag] ? note.tag : "new";
        var li = el("li", "update-note");
        li.appendChild(el("span", "update-tag tag-" + tag, TAGS[tag]));
        li.appendChild(el("span", "update-text", note.text));
        notes.appendChild(li);
      });
      item.appendChild(notes);
      list.appendChild(item);
    });
  }

  var latest = updates.length ? String(updates[0].version) : "";

  function seen() {
    try { return localStorage.getItem(SEEN_KEY); } catch (e) { return null; }
  }

  function showDots(on) {
    if (dot) dot.hidden = !on;
    if (menuTrigger) menuTrigger.classList.toggle("has-news", on);
  }

  // Only flag news for players who have been here before: a first visit
  // marks the current patch as seen. A playtest leaves this alone, so an
  // upcoming patch still shows its dot on your real game once it's live.
  if (latest && !PLAYTEST) {
    var last = seen();
    if (last === null) {
      try { localStorage.setItem(SEEN_KEY, latest); } catch (e) {}
    } else {
      showDots(last !== latest);
    }
  }

  render();

  nav.addEventListener("click", function (e) {
    e.preventDefault();
    if (menuDialog) menuDialog.close();
    dialog.showModal();
    list.scrollTop = 0;
    if (latest && !PLAYTEST) {
      try { localStorage.setItem(SEEN_KEY, latest); } catch (err) {}
      showDots(false);
    }
  });
  if (close) close.addEventListener("click", function () { dialog.close(); });
  dialog.addEventListener("click", function (e) {
    if (e.target === dialog) dialog.close();
  });
})();
