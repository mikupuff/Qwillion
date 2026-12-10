// Partner skins: which Pokémon walks the route with you. It shows beside the QWILLION
// heading, on the menu's Partner entry and as the tab icon, and is picked
// in the Partner dialog (opened from the menu).
// Skins will unlock with a daily streak (each skin's `streak` is the days
// needed); until that's built, LOCKS_ON is false and every skin is open.
(function () {
  "use strict";

  var LOCKS_ON = false;
  var STORAGE_KEY = "qwillion:skin";
  var DEFAULT_ID = 211;

  var SKINS = [
    { id: 211, name: "Qwilfish", streak: 0 },
    { id: 129, name: "Magikarp", streak: 0 },
    { id: 370, name: "Luvdisc", streak: 2 },
    { id: 118, name: "Goldeen", streak: 3 },
    { id: 349, name: "Feebas", streak: 4 },
    { id: 456, name: "Finneon", streak: 5 },
    { id: 318, name: "Carvanha", streak: 7 },
    { id: 746, name: "Wishiwashi", streak: 10 },
    { id: 119, name: "Seaking", streak: 12 },
    { id: 458, name: "Mantyke", streak: 14 },
    { id: 369, name: "Relicanth", streak: 18 },
    { id: 320, name: "Wailmer", streak: 21 },
    { id: 367, name: "Huntail", streak: 30 },
    { id: 603, name: "Eelektrik", streak: 50 }
  ];

  function spriteUrl(skin) {
    if (skin.id === DEFAULT_ID) return "assets/qwilfish.png";
    return "https://cdn.jsdelivr.net/gh/PokeAPI/sprites@master/sprites/pokemon/" + skin.id + ".png";
  }

  function byId(id) {
    for (var i = 0; i < SKINS.length; i++) if (SKINS[i].id === id) return SKINS[i];
    return null;
  }

  // Hooks up a streak later; for now there is no streak, so 0.
  function currentStreak() { return 0; }

  function isUnlocked(skin) {
    return !LOCKS_ON || currentStreak() >= skin.streak;
  }

  function saved() {
    var id = null;
    try { id = Number(localStorage.getItem(STORAGE_KEY)); } catch (e) {}
    var skin = byId(id);
    return skin && isUnlocked(skin) ? skin : byId(DEFAULT_ID);
  }

  function apply(skin) {
    var url = spriteUrl(skin);
    var logo = document.getElementById("heroFish");
    if (logo) { logo.src = url; logo.title = skin.name; }
    var navFish = document.getElementById("navPartnerFish");
    if (navFish) navFish.src = url;
    var icon = document.querySelector('link[rel="icon"]');
    if (icon) icon.href = url;
    var picker = document.getElementById("skinPicker");
    if (picker) {
      var buttons = picker.querySelectorAll(".skin-option");
      for (var i = 0; i < buttons.length; i++) {
        buttons[i].setAttribute("aria-checked", String(Number(buttons[i].dataset.id) === skin.id));
      }
    }
    var current = document.getElementById("skinCurrent");
    if (current) current.textContent = skin.name;
  }

  function choose(skin) {
    if (!isUnlocked(skin)) return;
    try { localStorage.setItem(STORAGE_KEY, String(skin.id)); } catch (e) {}
    apply(skin);
  }

  function buildPicker() {
    var picker = document.getElementById("skinPicker");
    if (!picker) return;
    SKINS.forEach(function (skin) {
      var unlocked = isUnlocked(skin);
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "skin-option" + (unlocked ? "" : " is-locked");
      btn.dataset.id = skin.id;
      btn.setAttribute("role", "radio");
      btn.setAttribute("aria-label", skin.name + (unlocked ? "" : ", unlocks at a " + skin.streak + "-day streak"));
      btn.title = unlocked ? skin.name : skin.name + " (" + skin.streak + "-day streak)";
      btn.disabled = !unlocked;
      var img = document.createElement("img");
      img.src = spriteUrl(skin);
      img.alt = "";
      img.loading = "lazy";
      btn.appendChild(img);
      btn.addEventListener("click", function () { choose(skin); });
      picker.appendChild(btn);
    });
  }

  buildPicker();
  apply(saved());

  window.QwillionSkins = { list: SKINS, current: saved, spriteUrl: spriteUrl };
})();
