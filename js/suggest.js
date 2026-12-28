// Pokémon names under a text box as you type: every name that starts with
// what's typed, in Pokédex order, to scroll through ("a" lists all the A's,
// "ar" only those starting with Ar). Choosing one fills it in; it doesn't
// throw. Arrow keys and Enter work too, and Escape closes the list.
//
// Ones already in your Pokédex have the best ball you've caught them in, and
// if you've caught a shiny, its shiny sprite and a sparkle on the ball.
//
// QwillionSuggest.attach(input, getList): getList returns the Pokémon to
// suggest from right now, or [] for none.
(function () {
  "use strict";

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function attach(input, getList) {
    var form = input.form;
    var box = document.createElement("ul");
    box.className = "suggest";
    box.id = input.id + "Suggest";
    box.setAttribute("role", "listbox");
    box.setAttribute("aria-label", "Matching Pokémon");
    box.hidden = true;
    form.classList.add("has-suggest");
    form.appendChild(box);
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-controls", box.id);
    input.setAttribute("aria-expanded", "false");

    var active = -1;
    var caught = {};

    function ballHtml(rec) {
      if (!rec) return "";
      return '<span class="suggest-ball' + (rec.shiny ? " is-shiny" : "") + '" title="' + (rec.shiny ? "Shiny caught, best ball: " : "Caught, best ball: ") + rec.best.label + '">' +
        '<img src="' + rec.best.sprite + '" alt="" width="24" height="24" />' +
        (rec.shiny ? '<span class="shiny-mark" aria-hidden="true">&#10022;</span>' : "") +
        '<span class="visually-hidden">' + (rec.shiny ? "shiny caught, " : "caught, ") + rec.best.label + "</span></span>";
    }

    function close() {
      box.hidden = true;
      active = -1;
      input.setAttribute("aria-expanded", "false");
      input.removeAttribute("aria-activedescendant");
    }

    function update() {
      var matches = input.disabled ? [] : window.QwillionQuiz.matchNames(getList(), input.value);
      // Nothing left to fill in once the only match is typed out.
      if (!matches.length || (matches.length === 1 && matches[0].name === input.value)) { close(); return; }
      active = -1;
      input.removeAttribute("aria-activedescendant");
      // Looked up as the list opens, not on every key.
      if (box.hidden) caught = window.QwillionPokedex ? window.QwillionPokedex.caught() : {};
      box.innerHTML = matches.map(function (p, i) {
        var rec = caught[p.id];
        return '<li role="option" class="suggest-row" id="' + box.id + i + '" data-name="' + escapeHtml(p.name) + '" aria-selected="false">' +
          '<img src="' + (rec && rec.shiny ? window.QwillionQuiz.shinySpriteUrl(p.id) : window.QwillionQuiz.spriteUrl(p.id)) + '" alt="" loading="lazy" width="36" height="36" />' +
          '<span class="suggest-num" aria-hidden="true">#' + String(p.baseSpeciesId || p.id).padStart(4, "0") + "</span>" +
          "<span>" + escapeHtml(p.name) + "</span>" + ballHtml(rec) + "</li>";
      }).join("");
      box.hidden = false;
      box.scrollTop = 0;
      input.setAttribute("aria-expanded", "true");
    }

    function move(step) {
      var rows = box.children;
      if (rows[active]) rows[active].setAttribute("aria-selected", "false");
      active = active < 0 && step < 0 ? rows.length - 1 : (active + step + rows.length) % rows.length;
      rows[active].setAttribute("aria-selected", "true");
      rows[active].scrollIntoView({ block: "nearest" });
      input.setAttribute("aria-activedescendant", rows[active].id);
    }

    function choose(row) {
      input.value = row.dataset.name;
      close();
      input.focus();
    }

    input.addEventListener("input", update);
    input.addEventListener("keydown", function (e) {
      if (e.isComposing) return;
      if (box.hidden) {
        if (e.key === "ArrowDown") { update(); if (!box.hidden) { e.preventDefault(); move(1); } }
        return;
      }
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); move(e.key === "ArrowDown" ? 1 : -1); }
      else if (e.key === "Enter" && active >= 0) { e.preventDefault(); choose(box.children[active]); }
      else if (e.key === "Escape") { e.preventDefault(); close(); }
    });
    // Keep the text box focused while the list is pressed or scrolled.
    box.addEventListener("mousedown", function (e) { e.preventDefault(); });
    box.addEventListener("click", function (e) {
      var row = e.target.closest(".suggest-row");
      if (row) choose(row);
    });
    input.addEventListener("blur", close);
    form.addEventListener("submit", close);
  }

  window.QwillionSuggest = { attach: attach };
})();
