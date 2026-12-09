// Full-screen catch: after a guess the page fades away to a view from down
// in the route's grass, and the ball throw (js/catch-anim.js) plays big in
// the middle of the screen, then the result shows under it. It closes by itself, or sooner on a tap or key press.
(function () {
  "use strict";

  var FADE_MS = 220;
  var STAY_CAUGHT_MS = 2000; // after the result shows
  var STAY_MISS_MS = 1500;

  function reducedMotion() {
    return document.body.getAttribute("data-reduce-motion") === "true" ||
      (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; });
  }

  // opts: { caught, name, spriteUrl, ballUrl, infoHtml }
  // onReveal runs when the result shows; onDone once the page is back.
  // Returns false (showing nothing) when motion is reduced.
  function show(opts, onReveal, onDone) {
    if (reducedMotion()) return false;

    var root = document.createElement("div");
    root.className = "catch-screen" + (opts.caught ? " is-caught-screen" : " is-miss-screen");
    // Down in the route's tall grass (js/route-bg.js), when the map is ready.
    var backdrop = window.QwillionRoute && window.QwillionRoute.backdrop();
    if (backdrop) {
      root.classList.add("has-backdrop");
      root.style.backgroundImage = "linear-gradient(#04101f26, #04101f99), url(" + backdrop + ")";
    }
    root.setAttribute("role", "status");
    root.innerHTML =
      '<div class="catch-screen-body">' +
        '<div class="catch-screen-stage">' +
          window.QwillionCatchAnim.stageMarkup(opts.spriteUrl, escapeHtml(opts.name), opts.ballUrl) +
        "</div>" +
        '<div class="catch-screen-info">' + opts.infoHtml + "</div>" +
      "</div>" +
      '<p class="catch-screen-hint">tap to continue</p>';
    document.body.appendChild(root);
    document.body.classList.add("is-catch-screen");

    var closed = false, revealed = false, stayTimer = null;

    function reveal() {
      if (revealed) return;
      revealed = true;
      // Lands on the throw's last frame, also when a tap skipped ahead.
      root.querySelector(".catch-stage").classList.add(opts.caught ? "is-caught" : "is-missed", "is-static");
      root.classList.add("is-revealed");
      if (onReveal) onReveal();
      stayTimer = setTimeout(close, opts.caught ? STAY_CAUGHT_MS : STAY_MISS_MS);
    }

    function close() {
      if (closed) return;
      closed = true;
      clearTimeout(stayTimer);
      root.removeEventListener("pointerdown", onTap);
      document.removeEventListener("keydown", onKey, true);
      root.classList.remove("is-in");
      document.body.classList.remove("is-catch-screen");
      setTimeout(function () { root.remove(); }, FADE_MS);
      onDone();
    }

    // A tap before the result shows skips to it; after, closes.
    function onTap() { if (revealed) close(); else reveal(); }
    function onKey(e) {
      if (e.key === "Tab") return;
      e.preventDefault();
      e.stopPropagation();
      onTap();
    }

    root.addEventListener("pointerdown", onTap);
    document.addEventListener("keydown", onKey, true);
    requestAnimationFrame(function () {
      root.classList.add("is-in");
      setTimeout(function () {
        if (revealed) return;
        window.QwillionCatchAnim.play(root.querySelector(".catch-stage"), opts.caught, reveal);
      }, FADE_MS);
    });
    return true;
  }

  window.QwillionCatchScreen = { show: show };
})();
