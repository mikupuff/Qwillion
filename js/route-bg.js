// Qwillion's background: the daily route. New Bark Town and Route 29 from
// Pokémon HeartGold/SoulSilver (maps via the Bulbagarden Archives), joined
// into one image the way they meet in the game: the town on the right, the
// route running west out of it (the town sits 74 px down so the paths line
// up, with Route 29's forest filling above and below it).
//
// Behind the questions the view drifts slowly west along the route and
// back. For the catch, backdrop() builds a ground-level view of the route
// (sky, a treeline and tall grass, cut from the same map) that
// js/catch-screen.js puts behind the throw.
//
// The map is scaled up by a whole number (2x, 3x, ...) so the pixels stay
// crisp, and drawn at a low frame rate for a retro feel. With reduced
// motion on (OS setting or the in-app toggle) it holds still on the town.
(function () {
  "use strict";

  var FPS = 15;
  var SPEED = 10;   // map pixels per second
  var PAUSE_S = 4;  // rest at each end before turning round

  // Shown around the map on screens taller than it.
  var FOREST = "#2e5a2a";
  // A dark wash over the map so the cards on top stay easy to read.
  var DIM = "rgba(4, 16, 31, 0.4)";

  // Pieces of the map the catch backdrop is cut from (x, y, w, h). Each
  // starts a little above its top edge, on open ground, so the real
  // outline of the treetops and grass tips can be cut out (keyOut).
  var TREES = [245, 318, 260, 58];      // a row of trees with the path above
  var TALL_GRASS = [312, 236, 48, 28];  // the top edge of a tall-grass patch
  var LAWN = ["#68d0a0", "#68c8a0"];    // Route 29's open ground
  // Sky bands, top to bottom, like the DS battle backgrounds.
  var SKY = ["#9ccff0", "#acd8f4", "#bde1f6", "#cde9f8", "#dcf0fa"];

  var map = new Image();
  map.src = "assets/route/new-bark-route-29.png";

  var canvas = document.createElement("canvas");
  canvas.className = "pixel-bg";
  canvas.setAttribute("aria-hidden", "true");
  document.body.insertBefore(canvas, document.body.firstChild);
  var ctx = canvas.getContext("2d");

  var strip = null; // the map, once it has loaded
  var scale = 2;
  var running = false, rafId = 0, lastFrame = 0;

  function size() {
    var dpr = window.devicePixelRatio || 1;
    var cssW = window.innerWidth, cssH = window.innerHeight;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.width = cssW + "px";
    canvas.style.height = cssH + "px";
    // Big enough to fill the screen's height, in whole steps.
    scale = strip ? Math.max(1, Math.ceil(canvas.height / strip.height)) : 1;
    ctx.imageSmoothingEnabled = false;
  }

  // How far west of the town the view is, 0 to 1, at time t (seconds):
  // walk out, rest, walk back, rest.
  function along(t) {
    var travel = Math.max(0, strip.width - canvas.width / scale);
    if (!travel) return 0;
    var walk = travel / SPEED;
    var cycle = 2 * walk + 2 * PAUSE_S;
    var p = t % cycle;
    if (p < PAUSE_S) return 0;
    p -= PAUSE_S;
    if (p < walk) return p / walk;
    p -= walk;
    if (p < PAUSE_S) return 1;
    return 1 - (p - PAUSE_S) / walk;
  }

  function draw(t) {
    if (!strip || !canvas.width || !canvas.height) return;
    var travel = Math.max(0, strip.width - canvas.width / scale);
    // Whole map pixels only, so the scroll steps like a game camera.
    var x = Math.round(travel * (1 - along(t)));
    var y = Math.round((strip.height - canvas.height / scale) / 2);
    ctx.fillStyle = FOREST;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(strip, -x * scale, -y * scale, strip.width * scale, strip.height * scale);
    ctx.fillStyle = DIM;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  function loop(now) {
    if (!running) return;
    rafId = requestAnimationFrame(loop);
    if (now - lastFrame < 1000 / FPS) return;
    lastFrame = now;
    draw(now / 1000);
  }

  function reduceMotion() {
    return document.body.getAttribute("data-reduce-motion") === "true" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function start() {
    cancelAnimationFrame(rafId);
    if (!strip) return;
    if (reduceMotion()) {
      running = false;
      draw(0);
    } else {
      running = true;
      rafId = requestAnimationFrame(loop);
    }
  }

  // ---------- Catch backdrop ----------

  // Copies a piece of the map into its own canvas, with the open ground
  // above it made see-through, working down from the top edge until the
  // outline stops it.
  // ground(r, g, b) says which colours count as open ground.
  function cutPiece(piece, ground) {
    var w = piece[2], h = piece[3];
    var c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    var x = c.getContext("2d");
    x.drawImage(strip, piece[0], piece[1], w, h, 0, 0, w, h);
    var img = x.getImageData(0, 0, w, h), d = img.data;
    var seen = new Uint8Array(w * h), stack = [];
    for (var sx = 0; sx < w; sx++) stack.push(sx);
    while (stack.length) {
      var p = stack.pop();
      if (seen[p] || !ground(d[p * 4], d[p * 4 + 1], d[p * 4 + 2])) continue;
      seen[p] = 1;
      d[p * 4 + 3] = 0;
      var px = p % w, py = (p / w) | 0;
      if (px > 0) stack.push(p - 1);
      if (px < w - 1) stack.push(p + 1);
      if (py < h - 1) stack.push(p + w);
      if (py > 0) stack.push(p - w);
    }
    // Then drop any leftover bits not joined to the bottom edge (stray
    // ground the cut couldn't reach).
    var keep = new Uint8Array(w * h);
    stack = [];
    for (var bx = 0; bx < w; bx++) stack.push((h - 1) * w + bx);
    while (stack.length) {
      var q = stack.pop();
      if (keep[q] || d[q * 4 + 3] === 0) continue;
      keep[q] = 1;
      var qx = q % w, qy = (q / w) | 0;
      if (qx > 0) stack.push(q - 1);
      if (qx < w - 1) stack.push(q + 1);
      if (qy > 0) stack.push(q - w);
      if (qy < h - 1) stack.push(q + w);
    }
    for (var k = 0; k < w * h; k++) if (!keep[k]) d[k * 4 + 3] = 0;
    x.putImageData(img, 0, 0);
    return c;
  }

  // A 256x192 (DS screen) view from the route: sky, a row of trees on the
  // horizon, open ground with the wild Pokémon on it, and the tips of tall
  // grass along the bottom, in front of you. Built once, as a data URL for
  // a CSS background. null until the map has loaded.
  var backdropUrl = null;
  function backdrop() {
    if (backdropUrl || !strip) return backdropUrl;
    var W = 256, H = 192, HORIZON = 84;
    var c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    var b = c.getContext("2d");
    b.imageSmoothingEnabled = false;

    b.fillStyle = SKY[SKY.length - 1];
    b.fillRect(0, 0, W, HORIZON);
    var band = Math.ceil(56 / SKY.length);
    SKY.forEach(function (color, i) {
      b.fillStyle = color;
      b.fillRect(0, i * band, W, band);
    });

    // Open ground from the horizon down, in two-tone stripes.
    for (var gy = HORIZON; gy < H; gy += 4) {
      b.fillStyle = LAWN[(gy / 4) % 2];
      b.fillRect(0, gy, W, 4);
    }

    // The treeline, its trunks hidden just below the horizon line.
    // Trees have almost no blue in them; the path and its edging do.
    var trees = cutPiece(TREES, function (r, g, b) { return b >= 90; });
    for (var tx = -20; tx < W; tx += TREES[2]) b.drawImage(trees, tx, HORIZON - TREES[3] + 8);
    b.fillStyle = "rgba(220, 240, 250, 0.18)"; // a touch of distance haze
    b.fillRect(0, 0, W, HORIZON + 8);

    // Tall grass tips along the bottom, twice size: right in front of you.
    // Lawn and ledges above the grass (the grass itself is bluish green).
    var grass = cutPiece(TALL_GRASS, function (r, g, b) {
      return (g > 185 && b > 140) || (r > 100 && r >= g - 5);
    }), gw = TALL_GRASS[2] * 2, gh = TALL_GRASS[3] * 2;
    for (var fx = -8; fx < W; fx += gw) b.drawImage(grass, fx, H - gh + 16, gw, gh);

    backdropUrl = c.toDataURL("image/png");
    return backdropUrl;
  }

  var resizeTimer = 0;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { size(); start(); }, 150);
  });
  new MutationObserver(start).observe(document.body, { attributes: true, attributeFilter: ["data-reduce-motion"] });
  window.matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", start);

  map.onload = function () {
    strip = map;
    size();
    start();
  };
  size();

  window.QwillionRoute = { backdrop: backdrop };
})();
