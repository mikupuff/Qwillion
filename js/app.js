(function () {
  "use strict";

  function wireDialog(triggerId, dialogId, closeId) {
    var trigger = document.getElementById(triggerId);
    var dialog = document.getElementById(dialogId);
    var close = document.getElementById(closeId);
    if (!trigger || !dialog || !close) return;
    trigger.addEventListener("click", function () { dialog.showModal(); });
    close.addEventListener("click", function () { dialog.close(); });
    dialog.addEventListener("click", function (e) {
      if (e.target === dialog) dialog.close();
    });
  }

  wireDialog("menuTrigger", "menuDialog", "menuClose");

  // Menu entries. "Daily route" is the only view so far, so it just closes
  // the menu; Partner and Settings swap the menu for their dialog.
  (function () {
    var menuDialog = document.getElementById("menuDialog");
    function navTo(navId, dialogId) {
      var nav = document.getElementById(navId);
      if (!nav) return;
      nav.addEventListener("click", function (e) {
        e.preventDefault();
        if (menuDialog) menuDialog.close();
        var target = dialogId && document.getElementById(dialogId);
        if (target) target.showModal();
      });
    }
    navTo("navMainView", null);
    navTo("navPartner", "partnerDialog");
    navTo("navSettings", "settingsDialog");
    navTo("navCredits", "creditsDialog");

    // Close button and backdrop click for the dialogs opened from the menu.
    [["partnerDialog", "partnerClose"], ["settingsDialog", "settingsClose"],
      ["creditsDialog", "creditsClose"]].forEach(function (ids) {
      var dialog = document.getElementById(ids[0]);
      var close = document.getElementById(ids[1]);
      if (!dialog || !close) return;
      close.addEventListener("click", function () { dialog.close(); });
      dialog.addEventListener("click", function (e) { if (e.target === dialog) dialog.close(); });
    });
  })();

  var reduceMotionToggle = document.getElementById("reduceMotionToggle");
  var highContrastToggle = document.getElementById("highContrastToggle");

  try {
    if (localStorage.getItem("qwillion:reduceMotion") === "true") {
      reduceMotionToggle.checked = true;
      document.body.setAttribute("data-reduce-motion", "true");
    }
    if (localStorage.getItem("qwillion:highContrast") === "true") {
      highContrastToggle.checked = true;
      document.body.setAttribute("data-contrast", "high");
    }
  } catch (e) { /* storage unavailable, ignore */ }

  if (reduceMotionToggle) {
    reduceMotionToggle.addEventListener("change", function () {
      document.body.setAttribute("data-reduce-motion", String(reduceMotionToggle.checked));
      try { localStorage.setItem("qwillion:reduceMotion", String(reduceMotionToggle.checked)); } catch (e) {}
    });
  }
  if (highContrastToggle) {
    highContrastToggle.addEventListener("change", function () {
      document.body.setAttribute("data-contrast", highContrastToggle.checked ? "high" : "normal");
      try { localStorage.setItem("qwillion:highContrast", String(highContrastToggle.checked)); } catch (e) {}
    });
  }

  // Easy mode: no timer, and the score stays out of the curve
  // (js/run-quiz-ui.js). Offered once the timer is out (timedRuns rule).
  var easyModeToggle = document.getElementById("easyModeToggle");
  if (easyModeToggle) {
    document.getElementById("easyModePref").hidden = !window.QwillionQuiz.ruleOn("timedRuns");
    try { easyModeToggle.checked = localStorage.getItem("qwillion:easyMode") === "true"; } catch (e) {}
    easyModeToggle.addEventListener("change", function () {
      try { localStorage.setItem("qwillion:easyMode", String(easyModeToggle.checked)); } catch (e) {}
      if (window.QwillionRun) window.QwillionRun.easyChanged();
    });
  }

  function titleCase(str) {
    return str.replace(/-/g, " ").replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }

  // The Pokédex part of a catch result: number, types, entry, base stats,
  // height, weight and abilities, from PokeAPI. js/run-quiz-ui.js puts the
  // empty block (dexMarkup) in the result and calls show(id, block).
  var allPokemon = (window.QWILLION_POKEMON_STATS && window.QWILLION_POKEMON_STATS.pokemon) || [];

  function dexMarkup() {
    return '<div class="catch-dex" aria-busy="true">' +
        '<p class="dex-number">#&ndash;&ndash;&ndash;</p>' +
        '<div class="dex-types"></div>' +
        '<p class="dex-flavor">Loading the Pok&eacute;dex entry&hellip;</p>' +
        '<dl class="dex-stats"></dl>' +
        '<dl class="dex-meta">' +
          '<div><dt>Height</dt><dd class="dex-height">&ndash;</dd></div>' +
          '<div><dt>Weight</dt><dd class="dex-weight">&ndash;</dd></div>' +
          '<div><dt>Abilities</dt><dd class="dex-abilities">&ndash;</dd></div>' +
        "</dl>" +
      "</div>";
  }

  // Forms (Alolan Raichu, Heat Rotom, ...) have ids past 10000: PokeAPI has
  // them as Pokémon but not as species, so the species (Pokédex entry) and
  // dex number come from the base species.
  async function loadDex(id, block) {
    if (!block) return;
    var entry = allPokemon.find(function (p) { return p.id === id; });
    var speciesId = (entry && entry.baseSpeciesId) || id;
    function q(sel) { return block.querySelector(sel); }
    try {
      var [pokemonRes, speciesRes] = await Promise.all([
        fetch("https://pokeapi.co/api/v2/pokemon/" + id),
        fetch("https://pokeapi.co/api/v2/pokemon-species/" + speciesId)
      ]);
      if (!pokemonRes.ok || !speciesRes.ok) throw new Error("PokeAPI request failed");
      var pokemon = await pokemonRes.json();
      var species = await speciesRes.json();

      q(".dex-number").textContent = "#" + String(speciesId).padStart(3, "0");

      var typesEl = q(".dex-types");
      typesEl.innerHTML = "";
      pokemon.types.forEach(function (t) {
        var chip = document.createElement("span");
        chip.className = "type-chip";
        chip.textContent = t.type.name;
        typesEl.appendChild(chip);
      });

      var flavorEntry = species.flavor_text_entries.find(function (f) { return f.language.name === "en"; });
      q(".dex-flavor").textContent = flavorEntry
        ? flavorEntry.flavor_text.replace(/[\n\f\r]/g, " ")
        : "No Pokédex entry available.";

      var statsEl = q(".dex-stats");
      statsEl.innerHTML = "";
      pokemon.stats.forEach(function (s) {
        var row = document.createElement("div");
        row.className = "stat-row";

        var label = document.createElement("dt");
        label.className = "stat-label";
        label.textContent = titleCase(s.stat.name);

        var bar = document.createElement("dd");
        bar.className = "stat-bar";
        var fill = document.createElement("div");
        fill.className = "stat-bar-fill";
        bar.appendChild(fill);

        var value = document.createElement("dd");
        value.className = "stat-value";
        value.textContent = s.base_stat;

        row.appendChild(label);
        row.appendChild(bar);
        row.appendChild(value);
        statsEl.appendChild(row);

        requestAnimationFrame(function () {
          fill.style.width = Math.min(100, (s.base_stat / 180) * 100) + "%";
        });
      });

      q(".dex-height").textContent = (pokemon.height / 10) + " m";
      q(".dex-weight").textContent = (pokemon.weight / 10) + " kg";
      q(".dex-abilities").textContent = pokemon.abilities
        .map(function (a) { return titleCase(a.ability.name) + (a.is_hidden ? " (hidden)" : ""); })
        .join(", ");
    } catch (err) {
      q(".dex-flavor").textContent = "Couldn't reach the Pokédex right now.";
      console.error("Qwillion: failed to load Pokédex entry for #" + id, err);
    }
    block.removeAttribute("aria-busy");
  }

  window.QwillionFeatured = { markup: dexMarkup, show: loadDex };
})();
