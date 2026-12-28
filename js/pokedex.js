// The Pokédex: every Pokémon you've caught in a daily, a generation at a
// time. Caught ones show their sprite and name; the rest are shadows named
// "? ? ?". Selecting one shows its full artwork and Pokédex data beside the
// grid (on a phone, in place of it). Shinies you've caught can be shown
// shiny. Regional forms count toward their species. Searching shows every
// Pokémon whose name starts with what's typed, from every generation, in
// Pokédex order.
//
// Catches come from js/profile.js (this device's days and a signed-in
// account's). Shown from the "pokedex" daily on (RULES_FROM in js/quiz.js).
(function () {
  "use strict";

  var dialog = document.getElementById("pokedexDialog");
  var body = document.getElementById("pokedexBody");
  var nav = document.getElementById("navPokedex");
  if (!dialog || !body) return;

  var GENS = [
    { n: "I", region: "Kanto", first: 1, last: 151 },
    { n: "II", region: "Johto", first: 152, last: 251 },
    { n: "III", region: "Hoenn", first: 252, last: 386 },
    { n: "IV", region: "Sinnoh", first: 387, last: 493 },
    { n: "V", region: "Unova", first: 494, last: 649 },
    { n: "VI", region: "Kalos", first: 650, last: 721 },
    { n: "VII", region: "Alola", first: 722, last: 809 },
    { n: "VIII", region: "Galar", first: 810, last: 905 },
    { n: "IX", region: "Paldea", first: 906, last: 1025 }
  ];
  var ART = "https://cdn.jsdelivr.net/gh/PokeAPI/sprites@master/sprites/pokemon/other/official-artwork/";

  var all = (window.QWILLION_POKEMON_STATS && window.QWILLION_POKEMON_STATS.pokemon) || [];
  var byId = {};
  all.forEach(function (p) { byId[p.id] = p; });

  var state = { gen: 0, selected: null, shinyView: false, dex: {}, query: "" };

  function enabled() {
    return !!(window.QwillionQuiz && window.QwillionQuiz.ruleOn("pokedex"));
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function num(id) { return "#" + String(id).padStart(4, "0"); }

  function speciesOf(id) {
    var p = byId[id];
    return (p && p.baseSpeciesId) || id;
  }

  function tierIndex(key) {
    var tiers = window.QwillionQuiz.TIERS;
    for (var i = 0; i < tiers.length; i++) if (tiers[i].key === key) return i;
    return 0;
  }

  // species id -> { count, shiny, first, best (tier index), forms: {id: shiny?} }
  function buildDex() {
    var days = window.QwillionProfile ? window.QwillionProfile.days() : {};
    var dex = {};
    Object.keys(days).sort().forEach(function (key) {
      var date = /^\d{4}-\d{2}-\d{2}/.test(key) ? key.slice(0, 10) : null;
      days[key].forEach(function (c) {
        if (c.miss) return; // ran out of time
        var sid = speciesOf(c.id);
        var rec = dex[sid] || (dex[sid] = { count: 0, shiny: 0, first: null, best: 0, forms: {} });
        rec.count++;
        if (c.shiny) rec.shiny++;
        if (!rec.first) rec.first = date;
        rec.best = Math.max(rec.best, tierIndex(c.tierKey));
        rec.forms[c.id] = rec.forms[c.id] || !!c.shiny;
      });
    });
    return dex;
  }

  // For the name suggestions (js/suggest.js) and partners (js/skins.js): each
  // Pokémon caught, forms on their own. Pokémon id -> { best: the rarest ball
  // it's been caught in (a TIERS entry), shiny: whether one was shiny }.
  function caught() {
    var out = {};
    if (!enabled() || !window.QwillionProfile) return out;
    var days = window.QwillionProfile.days();
    var tiers = window.QwillionQuiz.TIERS;
    Object.keys(days).forEach(function (date) {
      days[date].forEach(function (c) {
        if (c.miss) return;
        var tier = tiers[tierIndex(c.tierKey)];
        var rec = out[c.id] || (out[c.id] = { best: tier, shiny: false });
        if (tier.points > rec.best.points) rec.best = tier;
        if (c.shiny) rec.shiny = true;
      });
    });
    return out;
  }

  function spriteFor(id, shiny) {
    return shiny ? window.QwillionQuiz.shinySpriteUrl(id) : window.QwillionQuiz.spriteUrl(id);
  }

  function artUrl(id, shiny) { return ART + (shiny ? "shiny/" : "") + id + ".png"; }

  // ---------- Rendering ----------

  function headHtml() {
    var caught = 0, shiny = 0;
    Object.keys(state.dex).forEach(function (id) {
      if (Number(id) <= 1025) caught++;
      if (state.dex[id].shiny) shiny++;
    });
    var tabs = GENS.map(function (g, i) {
      var have = 0;
      for (var id = g.first; id <= g.last; id++) if (state.dex[id]) have++;
      return '<button type="button" role="tab" class="dex-gen" data-gen="' + i + '" aria-selected="' + String(i === state.gen) + '">' +
        '<span class="dex-gen-n">Gen ' + g.n + '</span><span class="dex-gen-region">' + g.region + "</span>" +
        '<span class="dex-gen-count">' + have + "/" + (g.last - g.first + 1) + "</span></button>";
    }).join("");
    return '<div class="dex-summary"><span><strong>' + caught + "</strong> / 1025 caught</span>" +
        (shiny ? '<span class="dex-shiny-count">&#10022; ' + shiny + " shiny</span>" : "") +
        '<button type="button" class="dex-toggle" data-action="shiny" aria-pressed="' + String(state.shinyView) + '"' + (shiny ? "" : " disabled") +
          '>&#10022; Shiny view</button>' +
      "</div>" +
      '<input type="search" class="quiz-input dex-search" placeholder="Search by name\u2026" aria-label="Search the Pok\u00e9dex by name" ' +
        'autocomplete="off" autocapitalize="off" spellcheck="false" value="' + escapeHtml(state.query) + '" />' +
      '<div class="dex-gens" role="tablist" aria-label="Generation">' + tabs + "</div>";
  }

  // The species shown: the search's matches, or the generation picked. A
  // form's name ("Alolan Vulpix") finds its species.
  function shownIds() {
    var ids = [];
    if (searching()) {
      window.QwillionQuiz.matchNames(all, state.query).forEach(function (p) {
        var sid = p.baseSpeciesId || p.id;
        if (ids.indexOf(sid) === -1) ids.push(sid);
      });
      return ids;
    }
    var g = GENS[state.gen];
    for (var id = g.first; id <= g.last; id++) ids.push(id);
    return ids;
  }

  function searching() { return !!window.QwillionQuiz.normalizeName(state.query); }

  function gridHtml() {
    var cells = "";
    var ids = shownIds();
    if (!ids.length) return '<p class="pref-desc dex-none">No Pokémon start with \u201c' + escapeHtml(state.query.trim()) + "\u201d.</p>";
    ids.forEach(function (id) {
      var rec = state.dex[id];
      var p = byId[id];
      var shiny = rec && rec.shiny && state.shinyView;
      var label = num(id) + ", " + (rec ? (p ? p.name : "") + (rec.shiny ? ", shiny caught" : ", caught") : "not caught");
      cells += '<li><button type="button" class="dex-cell' + (rec ? " is-caught" : " is-unknown") + (shiny ? " is-shiny" : "") +
        (state.selected === id ? " is-selected" : "") + '" data-id="' + id + '" aria-label="' + escapeHtml(label) + '">' +
        '<img src="' + spriteFor(id, shiny) + '" alt="" loading="lazy" />' +
        (rec && rec.shiny ? '<span class="shiny-mark dex-cell-shiny" aria-hidden="true">&#10022;</span>' : "") +
        '<span class="dex-cell-num">' + String(id).padStart(4, "0") + "</span></button></li>";
    });
    return '<ol class="dex-grid">' + cells + "</ol>";
  }

  function detailHtml() {
    var id = state.selected;
    if (!id) return '<div class="dex-detail is-empty"><p class="pref-desc">Pick a Pokémon to see its entry.</p></div>';
    var rec = state.dex[id];
    var p = byId[id];
    var shiny = !!(rec && rec.shiny && state.shinyView);
    var art = artUrl(id, shiny);
    var top = '<button type="button" class="profile-link dex-back" data-action="back">&lsaquo; Back</button>' +
      '<p class="dex-detail-num">' + num(id) + "</p>" +
      '<h3 class="dex-detail-name">' + (rec ? escapeHtml(p ? p.name : "#" + id) + (rec.shiny ? ' <span class="shiny-mark">&#10022;</span>' : "") : "? ? ?") + "</h3>" +
      '<div class="dex-art' + (rec ? "" : " is-shadow") + (shiny ? " is-shiny" : "") + '"><img src="' + art + '" alt="" /></div>';
    if (!rec) {
      return '<div class="dex-detail">' + top + '<p class="pref-desc dex-unknown">Not caught yet. Name it in a daily route to fill in its entry.</p></div>';
    }
    var tier = window.QwillionQuiz.TIERS[rec.best];
    var forms = Object.keys(rec.forms).map(Number).filter(function (f) { return f !== id; }).map(function (f) {
      return escapeHtml(byId[f] ? byId[f].name : "#" + f) + (rec.forms[f] ? " &#10022;" : "");
    });
    var facts = '<dl class="dex-facts">' +
      "<div><dt>Caught</dt><dd>" + rec.count + (rec.count === 1 ? " time" : " times") + "</dd></div>" +
      (rec.first ? "<div><dt>First caught</dt><dd>" + rec.first + "</dd></div>" : "") +
      '<div><dt>Best ball</dt><dd style="color:' + tier.color + '"><img src="' + tier.sprite + '" alt="" />' + tier.label + "</dd></div>" +
      (rec.shiny ? "<div><dt>Shiny</dt><dd>&#10022; " + rec.shiny + " caught</dd></div>" : "") +
      (forms.length ? "<div><dt>Forms</dt><dd>" + forms.join(", ") + "</dd></div>" : "") +
      "</dl>";
    var featured = window.QwillionFeatured ? window.QwillionFeatured.markup() : "";
    return '<div class="dex-detail">' + top + facts + featured + "</div>";
  }

  function render() {
    body.innerHTML = '<div class="dex-layout' + (state.selected ? " has-selection" : "") + '">' +
      '<div class="dex-list">' + headHtml() + gridHtml() + "</div>" + detailHtml() + "</div>";
    loadEntry();
    markSearch();
  }

  // No generation is the one shown while searching.
  function markSearch() {
    body.querySelectorAll(".dex-gen").forEach(function (tab, i) {
      tab.setAttribute("aria-selected", String(!searching() && i === state.gen));
    });
  }

  // Swaps only the grid, so the search box keeps its focus and cursor.
  function search(text) {
    state.query = text;
    if (state.selected) select(null);
    body.querySelector(".dex-grid, .dex-none").outerHTML = gridHtml();
    markSearch();
  }

  body.addEventListener("input", function (e) {
    if (e.target.classList.contains("dex-search")) search(e.target.value);
  });

  function loadEntry() {
    if (state.selected && state.dex[state.selected] && window.QwillionFeatured) {
      window.QwillionFeatured.show(state.selected, body.querySelector(".catch-dex"));
    }
  }

  // Opens an entry (or closes it, with null) and leaves the grid as it is, so
  // it stays scrolled to where you were. On a phone the entry takes the
  // grid's place, so going back scrolls to where the grid was.
  var listTop = 0;

  function select(id) {
    var layout = body.querySelector(".dex-layout");
    if (id && !state.selected) listTop = dialog.scrollTop;
    state.selected = id;
    layout.classList.toggle("has-selection", !!id);
    layout.querySelectorAll(".dex-cell").forEach(function (cell) {
      cell.classList.toggle("is-selected", Number(cell.dataset.id) === id);
    });
    layout.querySelector(".dex-detail").outerHTML = detailHtml();
    loadEntry();
    if (!id) dialog.scrollTop = listTop;
    else if (!layout.querySelector(".dex-list").offsetParent) dialog.scrollTop = 0;
  }

  // Shiny view: swaps the pictures where they are, so nothing moves.
  function setShinyView(on) {
    state.shinyView = on;
    body.querySelector(".dex-toggle").setAttribute("aria-pressed", String(on));
    body.querySelectorAll(".dex-grid .dex-cell").forEach(function (cell) {
      var id = Number(cell.dataset.id);
      if (!state.dex[id] || !state.dex[id].shiny) return;
      cell.classList.toggle("is-shiny", on);
      cell.querySelector("img").src = spriteFor(id, on);
    });
    var art = body.querySelector(".dex-art");
    var rec = state.dex[state.selected];
    if (art && rec && rec.shiny) {
      art.classList.toggle("is-shiny", on);
      art.querySelector("img").src = artUrl(state.selected, on);
    }
  }

  body.addEventListener("click", function (e) {
    var cell = e.target.closest(".dex-cell");
    if (cell) {
      select(Number(cell.dataset.id));
      var detail = body.querySelector(".dex-detail");
      if (detail && window.matchMedia("(max-width: 759px)").matches) detail.scrollIntoView({ block: "start" });
      return;
    }
    var gen = e.target.closest(".dex-gen");
    if (gen) {
      state.gen = Number(gen.dataset.gen);
      state.query = "";
      state.selected = null;
      render();
      return;
    }
    var action = e.target.closest("[data-action]");
    if (!action) return;
    if (action.dataset.action === "shiny") setShinyView(!state.shinyView);
    else if (action.dataset.action === "back") select(null);
  });

  function open() {
    if (!enabled()) return;
    state.dex = buildDex();
    state.selected = null;
    state.query = "";
    render();
    if (!dialog.open) dialog.showModal();
  }

  document.getElementById("pokedexClose").addEventListener("click", function () { dialog.close(); });
  dialog.addEventListener("click", function (e) { if (e.target === dialog) dialog.close(); });
  if (nav) {
    nav.addEventListener("click", function (e) {
      e.preventDefault();
      var menu = document.getElementById("menuDialog");
      if (menu) menu.close();
      open();
    });
    if (enabled()) nav.hidden = false;
  }

  window.QwillionPokedex = { open: open, caught: caught };
})();
