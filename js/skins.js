// Your partner: the Pokémon that walks the route with you. It shows beside
// the QWILLION heading, on the menu's Partner entry and as the tab icon, and
// is picked in the Partner dialog (opened from the menu).
//
// From the dexPartners daily on (RULES_FROM in js/quiz.js) it can be any
// Pokémon in your Pokédex (js/pokedex.js), shiny if you've caught it shiny.
// Qwilfish is everyone's to start with, and the partner someone already had
// stays theirs on that device. Before that daily, it's one of OLD_PARTNERS.
(function () {
  "use strict";

  var STORAGE_KEY = "qwillion:skin";            // Pokémon id
  var SHINY_KEY = "qwillion:skinShiny";         // "1" for the shiny one
  var KEPT_KEY = "qwillion:keptPartner";
  var DEFAULT_ID = 211;
  var OLD_PARTNERS = [211, 129, 370, 118, 349, 456, 318, 746, 119, 458, 369, 320, 367, 603];

  var names = {}, species = {};
  ((window.QWILLION_POKEMON_STATS && window.QWILLION_POKEMON_STATS.pokemon) || []).forEach(function (p) {
    names[p.id] = p.name;
    species[p.id] = p.baseSpeciesId || p.id;
  });

  function partner(id, shiny) {
    return { id: id, shiny: !!shiny, name: (shiny ? "Shiny " : "") + (names[id] || "#" + id) };
  }

  function spriteUrl(p) {
    if (p.shiny) return window.QwillionQuiz.shinySpriteUrl(p.id);
    if (p.id === DEFAULT_ID) return "assets/qwilfish.png";
    return window.QwillionQuiz.spriteUrl(p.id);
  }

  function dexOn() { return window.QwillionQuiz.ruleOn("dexPartners"); }

  function read(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, value); } catch (e) { /* storage unavailable */ }
  }

  // The partner picked before they came from the Pokédex: noted once, the
  // first time this device sees the rule on (0 if none was picked).
  function keptId() {
    var noted = read(KEPT_KEY);
    if (noted === null) {
      noted = String(Number(read(STORAGE_KEY)) || 0);
      write(KEPT_KEY, noted);
    }
    return Number(noted) || 0;
  }

  // Everyone who can be picked: Qwilfish, then Pokédex order, each shiny
  // right after its usual self.
  function choices() {
    if (!dexOn()) return OLD_PARTNERS.map(function (id) { return partner(id); });
    var caught = window.QwillionPokedex ? window.QwillionPokedex.caught() : {};
    var ids = Object.keys(caught).map(Number);
    [DEFAULT_ID, keptId()].forEach(function (id) { if (names[id] && ids.indexOf(id) === -1) ids.push(id); });
    ids.sort(function (a, b) {
      return (b === DEFAULT_ID) - (a === DEFAULT_ID) || species[a] - species[b] || a - b;
    });
    var out = [];
    ids.forEach(function (id) {
      out.push(partner(id));
      if (caught[id] && caught[id].shiny) out.push(partner(id, true));
    });
    return out;
  }

  function current() {
    var id = Number(read(STORAGE_KEY)), shiny = read(SHINY_KEY) === "1";
    return choices().filter(function (p) { return p.id === id && p.shiny === shiny; })[0] || partner(DEFAULT_ID);
  }

  function apply(p) {
    var url = spriteUrl(p);
    var logo = document.getElementById("heroFish");
    if (logo) { logo.src = url; logo.title = p.name; }
    var navFish = document.getElementById("navPartnerFish");
    if (navFish) navFish.src = url;
    var icon = document.querySelector('link[rel="icon"]');
    if (icon) icon.href = url;
    var name = document.getElementById("skinCurrent");
    if (name) name.textContent = p.name;
    document.querySelectorAll("#skinPicker .skin-option").forEach(function (btn) {
      btn.setAttribute("aria-checked", String(Number(btn.dataset.id) === p.id && (btn.dataset.shiny === "1") === p.shiny));
    });
    // The profile shows the partner until an avatar is picked.
    document.dispatchEvent(new CustomEvent("qwillion:partner"));
  }

  function choose(p) {
    write(STORAGE_KEY, String(p.id));
    write(SHINY_KEY, p.shiny ? "1" : "0");
    apply(p);
  }

  function buildPicker() {
    var picker = document.getElementById("skinPicker");
    if (!picker) return;
    picker.replaceChildren.apply(picker, choices().map(function (p) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "skin-option";
      btn.dataset.id = p.id;
      if (p.shiny) btn.dataset.shiny = "1";
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-label", p.name);
      btn.title = p.name;
      var img = document.createElement("img");
      img.src = spriteUrl(p);
      img.alt = "";
      img.loading = "lazy";
      btn.appendChild(img);
      if (p.shiny) {
        var mark = document.createElement("span");
        mark.className = "shiny-mark";
        mark.setAttribute("aria-hidden", "true");
        mark.textContent = "\u2726";
        btn.appendChild(mark);
      }
      btn.addEventListener("click", function () { choose(p); });
      return btn;
    }));
    var note = document.getElementById("partnerNote");
    if (note) note.textContent = dexOn() ? "Catch a Pokémon in a daily route and it can walk with you." : "";
  }

  // After the Pokédex changes: a new catch, or an account signing in.
  function refresh() {
    buildPicker();
    apply(current());
  }

  window.QwillionSkins = { current: current, spriteUrl: spriteUrl, refresh: refresh };
  refresh();
})();
