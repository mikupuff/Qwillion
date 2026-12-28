// The score curve on the end screen: how that day's timed runs scored, as a
// smooth curve. The part you beat is lit, with a line where you landed.
//
// QwillionCurve.render(el, { data, score, easy, counted, past }): data is the
// API's { runs, scores: {score: runs} }; counted says whether this run is one
// of them (Easy mode runs never are).
(function () {
  "use strict";

  var MAX = 600;      // six Master Balls
  var MIN_OTHERS = 5; // fewer than this isn't a curve yet
  var SMOOTH = 22;    // points either way each score is spread over
  var W = 600, H = 130, TOP = 10; // the drawing, stretched to fit
  var NEAR = 25;      // pointing at the curve counts runs this close

  function playersText(n) { return n.toLocaleString() + (n === 1 ? " player" : " players"); }

  // The curve's height at every 5 points, 0 to 1.
  function heights(list) {
    var out = [];
    for (var x = 0; x <= MAX; x += 5) {
      out.push(list.reduce(function (sum, s) {
        var d = (x - s.score) / SMOOTH;
        return sum + s.n * Math.exp(-d * d / 2);
      }, 0));
    }
    var most = Math.max.apply(null, out);
    return out.map(function (h) { return h / most; });
  }

  function render(el, opts) {
    var list = Object.keys(opts.data.scores || {}).map(function (key) {
      return { score: Number(key), n: opts.data.scores[key] };
    });
    var runs = 0, below = 0;
    list.forEach(function (s) {
      runs += s.n;
      if (s.score < opts.score) below += s.n;
    });
    var others = runs - (opts.counted ? 1 : 0);

    var head = '<p class="quiz-kicker" id="scoreCurveTitle">Score curve' + (opts.data.sample ? " (sample data)" : "") + "</p>";
    var note = opts.easy ? '<p class="curve-note">You played in Easy mode, so your score isn\'t counted here.</p>' : "";
    el.hidden = false;
    if (others < MIN_OTHERS) {
      el.innerHTML = head + '<p class="curve-wait">' + (opts.past ? "Not enough timed runs that day for a curve."
        : "Not enough timed runs yet. Check back later today!") + "</p>" + note;
      return;
    }

    var score = Math.max(0, Math.min(MAX, opts.score));
    var beat = Math.floor(100 * below / others);
    var who = opts.past ? "that day's players" : "today's players";
    var hs = heights(list);
    var y = function (h) { return H - h * (H - TOP); };
    var line = hs.map(function (h, i) { return (i ? "L" : "M") + (i * 5) + " " + y(h).toFixed(1); }).join(" ");
    var area = line + " L" + W + " " + H + " L0 " + H + " Z";
    // Scores are always whole fives, so the marker sits right on the curve.
    var mineY = 100 * y(hs[Math.round(score / 5)]) / H;
    var mineX = 100 * score / MAX;
    var restText = playersText(runs) + " \u00b7 " + (opts.easy ? "your score: " : "you: ") + opts.score + " pts";

    el.innerHTML = head +
      '<div class="curve-plot" aria-hidden="true">' +
        '<svg viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none">' +
          '<defs><linearGradient id="curveFill" x1="0" y1="0" x2="0" y2="1">' +
            '<stop offset="0" stop-color="var(--color-lumen-cyan)" stop-opacity="0.6" />' +
            '<stop offset="1" stop-color="var(--color-lumen-cyan)" stop-opacity="0.08" /></linearGradient>' +
            '<clipPath id="curveBeaten"><rect x="0" y="0" width="' + score + '" height="' + H + '" /></clipPath></defs>' +
          '<path d="' + area + '" fill="url(#curveFill)" opacity="0.3" />' +
          '<path d="' + area + '" fill="url(#curveFill)" clip-path="url(#curveBeaten)" />' +
          '<path class="curve-line" d="' + line + '" />' +
        "</svg>" +
        '<span class="curve-mine" style="left:' + mineX + "%;top:" + mineY + '%"></span>' +
      "</div>" +
      '<div class="curve-badges">' + window.QwillionQuiz.BADGES.map(function (b, i) {
        return '<button type="button" class="curve-badge" data-badge="' + i + '" style="left:' + 100 * b.minScore / MAX +
          '%" aria-label="' + b.name + ", " + b.minScore + ' pts"><img src="' + b.sprite + '" alt="" /></button>';
      }).join("") + '<div class="curve-tip" aria-hidden="true" hidden></div></div>' +
      '<div class="curve-you" aria-hidden="true"><span style="left:' + mineX + '%">YOU</span></div>' +
      '<p class="curve-lead">' + (opts.easy ? "Would be better" : "Better") + " than <strong>" + beat + "%</strong> of " + who + "</p>" +
      '<p class="curve-readout" aria-hidden="true">' + restText + "</p>" + note;

    // Point at (or tap) the curve to see how many landed around there.
    var plot = el.querySelector(".curve-plot");
    var readout = el.querySelector(".curve-readout");
    function point(e) {
      var box = plot.getBoundingClientRect();
      var at = Math.round(MAX * Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)) / 5) * 5;
      var lo = Math.max(0, at - NEAR), hi = Math.min(MAX, at + NEAR);
      var n = list.reduce(function (sum, s) { return sum + (s.score >= lo && s.score <= hi ? s.n : 0); }, 0);
      readout.textContent = lo + "\u2013" + hi + " pts: " + playersText(n);
    }
    plot.addEventListener("pointermove", point);
    plot.addEventListener("pointerdown", point);
    plot.addEventListener("pointerleave", function () { readout.textContent = restText; });
    badgeTips(el.querySelector(".curve-badges"));
  }

  // Hover, tap or tab to a badge for its name and points. The whole strip
  // answers for the nearest badge, as they sit close together on phones.
  function badgeTips(strip) {
    var badges = window.QwillionQuiz.BADGES;
    var buttons = strip.querySelectorAll(".curve-badge");
    var tip = strip.querySelector(".curve-tip");
    function show(at) {
      buttons.forEach(function (b, i) { b.classList.toggle("is-on", i === at); });
      tip.hidden = at < 0;
      if (at < 0) return;
      tip.innerHTML = "<strong>" + badges[at].name + "</strong>" + badges[at].minScore + " pts";
      // Over its badge, but never past the ends of the curve.
      var left = strip.clientWidth * badges[at].minScore / MAX - tip.offsetWidth / 2;
      tip.style.left = Math.max(0, Math.min(strip.clientWidth - tip.offsetWidth, left)) + "px";
    }
    function nearest(e) {
      var box = strip.getBoundingClientRect();
      var score = MAX * (e.clientX - box.left) / box.width;
      var best = 0;
      badges.forEach(function (b, i) {
        if (Math.abs(b.minScore - score) < Math.abs(badges[best].minScore - score)) best = i;
      });
      show(best);
    }
    strip.addEventListener("pointermove", nearest);
    strip.addEventListener("pointerdown", nearest);
    // A tap leaves it up until you tap somewhere else.
    strip.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") show(-1); });
    strip.addEventListener("focusin", function (e) {
      if (e.target.matches(":focus-visible")) show(Number(e.target.getAttribute("data-badge")));
    });
    strip.addEventListener("focusout", function () { show(-1); });
    hideTip = function (e) { if (!strip.contains(e.target)) show(-1); };
  }
  var hideTip = null;
  document.addEventListener("pointerdown", function (e) { if (hideTip) hideTip(e); });

  // For playtests of a day with no scores: a made-up curve, labelled as one.
  function sample() {
    var scores = {}, runs = 0;
    for (var s = 0; s <= MAX; s += 5) {
      var spread = s < 190 ? 80 : 110;
      var n = Math.round(12 * Math.exp(-Math.pow((s - 190) / spread, 2) / 2));
      if (n) { scores[s] = n; runs += n; }
    }
    return { runs: runs, scores: scores, sample: true };
  }

  window.QwillionCurve = { render: render, sample: sample };
})();
