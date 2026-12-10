// Share your team: draws a card (team, score, badges) on a canvas, then lets
// you copy it, download it, share it (where the device supports sharing
// files), or post it on X (Twitter). Every share carries a message and the game's link.
//
// Used by js/run-quiz-ui.js: window.QwillionShare.open({ team, score, date }).
(function () {
  "use strict";

  var SITE_URL = "https://mikupuff.github.io/Qwillion/";
  var W = 1200, H = 675;

  var dialog = document.getElementById("shareDialog");
  var canvas = document.getElementById("shareCanvas");
  var statusEl = document.getElementById("shareStatus");
  var nativeBtn = document.getElementById("shareNative");
  var copyBtn = document.getElementById("shareCopy");
  var downloadBtn = document.getElementById("shareDownload");
  var xBtn = document.getElementById("shareX");
  if (!dialog || !canvas) return;

  var current = null;   // { team, score, date, text }
  var pngPromise = null;

  document.getElementById("shareClose").addEventListener("click", function () { dialog.close(); });
  dialog.addEventListener("click", function (e) { if (e.target === dialog) dialog.close(); });

  function loadImage(src, cors) {
    return new Promise(function (resolve) {
      var img = new Image();
      if (cors) img.crossOrigin = "anonymous";
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = src;
    });
  }

  function shareText(info) {
    var badges = window.QwillionQuiz.badgesForScore(info.score);
    var lead = info.date ? "Here's my team for today's Qwillion!" : "Here's my Qwillion team!";
    return lead + " " + badges + "/8 badges, " + info.score + " pts.";
  }

  // Pixel-style text: a hard drop shadow under the fill.
  function text(ctx, str, x, y, size, color, align, shadow) {
    ctx.font = size + 'px "VT323", monospace';
    ctx.textAlign = align || "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = shadow || "#04101f";
    ctx.fillText(str, x + Math.max(2, size / 14), y + Math.max(2, size / 14));
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
  }

  // A panel with the site's stepped pixel frame.
  function frame(ctx, x, y, w, h, edge, fill) {
    ctx.fillStyle = "#04101f"; ctx.fillRect(x - 9, y - 9, w + 18, h + 18);
    ctx.fillStyle = edge; ctx.fillRect(x - 6, y - 6, w + 12, h + 12);
    ctx.fillStyle = "#04101f"; ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
    ctx.fillStyle = fill; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = "#ffffff14"; ctx.fillRect(x, y, w, 4);
  }

  function draw(info) {
    var badges = window.QwillionQuiz.BADGES;
    var earned = window.QwillionQuiz.badgesForScore(info.score);
    var images = [loadImage("assets/route/new-bark-route-29.png"), loadImage("assets/qwilfish.png")];
    info.team.forEach(function (m) {
      images.push(loadImage(m.spriteUrl, true));
      images.push(loadImage(m.tierSprite));
    });
    badges.forEach(function (b, i) { images.push(loadImage(i < earned ? b.sprite : b.back)); });
    var fonts = document.fonts && document.fonts.load ? document.fonts.load('40px "VT323"').catch(function () {}) : null;

    return Promise.all([Promise.all(images), fonts]).then(function (res) {
      var imgs = res[0];
      var ctx = canvas.getContext("2d");
      canvas.width = W; canvas.height = H;
      ctx.imageSmoothingEnabled = false;

      // Background: the route, darkened.
      ctx.fillStyle = "#04101f";
      ctx.fillRect(0, 0, W, H);
      var bg = imgs[0];
      if (bg) {
        var scale = Math.max(W / bg.width, H / bg.height);
        ctx.globalAlpha = 0.45;
        ctx.drawImage(bg, (W - bg.width * scale) / 2, (H - bg.height * scale) / 2, bg.width * scale, bg.height * scale);
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = "#04101f99";
      ctx.fillRect(0, 0, W, H);

      // Header.
      if (imgs[1]) ctx.drawImage(imgs[1], 44, 26, 64, 64);
      text(ctx, "QWILLION", 118, 74, 56, "#fff6dc", "left", "#ff7a6b");
      text(ctx, info.date ? "Daily route · " + info.date : "Random route", W - 48, 72, 34, "#9cc0dc", "right");

      // Team: six slots in a row.
      var slotW = 168, gap = 22, top = 118, slotH = 236;
      var left = (W - (slotW * 6 + gap * 5)) / 2;
      info.team.forEach(function (m, i) {
        var x = left + i * (slotW + gap);
        frame(ctx, x, top, slotW, slotH, "#9fd8f5", "#0b2240");
        var sprite = imgs[2 + i * 2], ball = imgs[3 + i * 2];
        if (sprite) ctx.drawImage(sprite, x + (slotW - 144) / 2, top + 4, 144, 144);
        var name = m.pokemon.name;
        var size = name.length > 12 ? 24 : 30;
        text(ctx, name, x + slotW / 2, top + 172, size, "#eef8ff", "center");
        ctx.font = '22px "VT323", monospace';
        var label = m.tierLabel.toUpperCase();
        var lw = ctx.measureText(label).width + 28;
        var lx = x + (slotW - lw) / 2;
        if (ball) ctx.drawImage(ball, lx, top + 186, 22, 22);
        text(ctx, label, lx + 28, top + 204, 22, m.tierColor, "left");
        text(ctx, "+" + m.tierPoints, x + slotW / 2, top + 228, 22, "#f0d488", "center");
      });

      // Badge case.
      var bSize = 58, bGap = 12, caseW = badges.length * bSize + (badges.length - 1) * bGap + 32;
      var cx = 48 + 9, cy = 424;
      frame(ctx, cx, cy, caseW, bSize + 32, "#f0d488", "#1a0f2e");
      text(ctx, "BADGE CASE", cx, cy - 18, 24, "#f0d488", "left");
      badges.forEach(function (b, i) {
        var bx = cx + 16 + i * (bSize + bGap), by = cy + 16;
        ctx.fillStyle = i < earned ? "#f0d488" : "#2d1e48";
        ctx.fillRect(bx - 2, by - 2, bSize + 4, bSize + 4);
        ctx.fillStyle = "#0e0820";
        ctx.fillRect(bx, by, bSize, bSize);
        var img = imgs[2 + info.team.length * 2 + i];
        if (!img) return;
        ctx.globalAlpha = i < earned ? 1 : 0.3;
        ctx.drawImage(img, bx + 7, by + 7, bSize - 14, bSize - 14);
        ctx.globalAlpha = 1;
      });

      // Score.
      var sx = W - 60;
      text(ctx, earned + " / 8 badges", sx, cy + 50, 64, "#fff6dc", "right", "#ff7a6b");
      text(ctx, info.score + " pts · " + (info.score * 10).toLocaleString() + " steps", sx, cy + 92, 32, "#eef8ff", "right");

      // Footer.
      ctx.fillStyle = "#04101fcc";
      ctx.fillRect(0, H - 62, W, 62);
      text(ctx, "one in a qwillion.", 48, H - 22, 30, "#ff7a6b", "left");
      text(ctx, SITE_URL.replace(/^https:\/\//, "").replace(/\/$/, ""), W - 48, H - 22, 30, "#5ce1f0", "right");
    });
  }

  function toPng() {
    return new Promise(function (resolve, reject) {
      try {
        canvas.toBlob(function (blob) { blob ? resolve(blob) : reject(new Error("no image")); }, "image/png");
      } catch (err) { reject(err); }
    });
  }

  function fileName() {
    return "qwillion-" + (current.date || "team") + ".png";
  }

  function say(msg) { statusEl.textContent = msg; }

  function copyImage() {
    if (!navigator.clipboard || !window.ClipboardItem) return Promise.reject(new Error("unsupported"));
    // Safari wants the ClipboardItem made right away, with a promise inside.
    return navigator.clipboard.write([new window.ClipboardItem({ "image/png": pngPromise })]);
  }

  copyBtn.addEventListener("click", function () {
    copyImage().then(function () {
      say("Image copied. Paste it anywhere!");
    }, function () {
      say("Your browser won't copy images. Try Download instead.");
    });
  });

  downloadBtn.addEventListener("click", function () {
    pngPromise.then(function (blob) {
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = fileName();
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
      say("Saved " + fileName() + ".");
    }, function () { say("Couldn't make the image, sorry."); });
  });

  // X (Twitter) can't take an image from a link, so copy it first: then it's one paste.
  xBtn.addEventListener("click", function () {
    var url = "https://x.com/intent/post?text=" + encodeURIComponent(current.text) + "&url=" + encodeURIComponent(SITE_URL);
    var win = window.open(url, "_blank", "noopener");
    copyImage().then(function () {
      say("Image copied: paste it into your post to add it.");
    }, function () {
      say(win === null ? "Your browser blocked the X (Twitter) window." : "Download the image to add it to your post.");
    });
  });

  nativeBtn.addEventListener("click", function () {
    pngPromise.then(function (blob) {
      var file = new File([blob], fileName(), { type: "image/png" });
      return navigator.share({ files: [file], text: current.text + " " + SITE_URL });
    }).catch(function (err) {
      if (err && err.name === "AbortError") return;
      say("Couldn't open sharing. Try Copy or Download.");
    });
  });

  function canShareFiles() {
    try {
      return !!(navigator.share && navigator.canShare &&
        navigator.canShare({ files: [new File([""], "t.png", { type: "image/png" })] }));
    } catch (e) { return false; }
  }

  function open(info) {
    current = { team: info.team, score: info.score, date: info.date || null };
    current.text = shareText(current);
    say("Drawing your card…");
    nativeBtn.hidden = !canShareFiles();
    [nativeBtn, copyBtn, downloadBtn, xBtn].forEach(function (b) { b.disabled = true; });
    dialog.showModal();
    var drawn = draw(current);
    pngPromise = drawn.then(toPng);
    pngPromise.catch(function () {}); // reported when a button needs it
    drawn.then(function () {
      say(current.text);
      [nativeBtn, copyBtn, downloadBtn, xBtn].forEach(function (b) { b.disabled = false; });
    }, function (err) {
      console.warn("Qwillion: couldn't draw the share card.", err);
      say("Couldn't draw your card. " + current.text);
      xBtn.disabled = false;
    });
  }

  window.QwillionShare = { open: open, SITE_URL: SITE_URL };
})();
