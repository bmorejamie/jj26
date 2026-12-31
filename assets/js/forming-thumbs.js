/* ---------------------------------------------------------------------------
   Lab, forming field thumbnails.

   Each Lab card owns a small dark canvas. At rest, particles drift in slow
   curved currents at ~15% formation. Hover, keyboard focus, or tap on touch
   pulls the field into the entry's silhouette over ~1.5 s; leaving loosens it
   over ~2.5 s. One shared animation loop drives all visible cards and pauses
   automatically when off screen, when the tab is hidden, or while Graph view
   is active.

   Flip the grain in one attribute on the list:
     <ul class="feed feed--thumbs" data-grain="dots|pixels|code">
   --------------------------------------------------------------------------- */
(function () {
  "use strict";

  var feed = document.querySelector(".feed[data-grain]");
  if (!feed) return;

  var timeline = document.getElementById("lab-timeline");
  var items = feed.querySelectorAll(":scope > li[data-thumb]");
  if (!items.length) return;

  var BG = "#0E0E10";
  var FIELD = ["#2A2A2E", "#3A3A3E", "#4C4C50", "#65635F"];
  var TONE = { near: "#EDECE8", mid: "#A6A49E", far: "#7A7975", lime: "#E4FF3C" };
  var GLYPHS = ["0", "1", "{", "}", "<", ">", "/", "=", "+", ":", "-", "*"];

  /* Logical canvas coordinates match the 1200x630 silhouette space; each
     subject is rasterised onto a 170x89 offscreen grid and thinned cleanly to
     stay well under a few thousand particles across the whole list. */
  var W = 1200;
  var H = 630;
  var GW = 170;
  var GH = 89;
  var SAMPLE_STEP = 2;                 /* regular halftone stride across the 170x89 raster */
  var MAX_PARTICLES_PER_CARD = 720;
  var MAX_LIME_RATIO = 0.009;          /* strictly under 1% lime per card */
  var RATE_IN = 0.60;                  /* 0.15 -> 1.0 in ~1.4 s */
  var RATE_OUT = 0.35;                 /* 1.0 -> 0.15 in ~2.4 s */
  var REST_DEFAULT = 0.15;

  var reducedMq = window.matchMedia("(prefers-reduced-motion: reduce)");
  var reduced = reducedMq.matches;
  var STATIC_T = 14.0;

  function clampRest() {
    var raw = parseFloat(feed.getAttribute("data-rest"));
    if (isNaN(raw)) return REST_DEFAULT;
    return Math.max(0, Math.min(1, raw));
  }

  function getGrain() {
    var g = (feed.getAttribute("data-grain") || "dots").toLowerCase();
    return (g === "pixels" || g === "code") ? g : "dots";
  }

  function ss(x) {
    return x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x);
  }

  /* Deterministic PRNG seeded from each entry slug so fields stay repeatable. */
  function hashSlug(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) || 1;
  }

  function makeRng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) >>> 0;
      var t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* --- subject silhouettes on a 170x89 grid --------------------------------
     Colour codes used only inside the offscreen rasteriser:
       #FFFFFF -> near (#EDECE8)
       #999999 -> mid  (#A6A49E)
       #555555 -> far  (#7A7975)
       #00FF00 -> lime (#E4FF3C)
  --------------------------------------------------------------------------- */
  var C_NEAR = "#FFFFFF";
  var C_MID = "#999999";
  var C_FAR = "#555555";
  var C_LIME = "#00FF00";

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function dot(ctx, x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  function line(ctx, x1, y1, x2, y2, w, color) {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  var SUBJECTS = {
    /* 007 — UX before taste: a kitchen wall-board schedule built to read
       from six feet away, with one lime "now" pip beside the active block. */
    "ux-before-taste": function (ctx) {
      /* Distant shadow frame */
      ctx.fillStyle = C_FAR;
      roundRect(ctx, 40, 15, 96, 62, 5);
      ctx.fill();

      /* Board outline */
      ctx.fillStyle = "#000000";
      roundRect(ctx, 43, 18, 90, 56, 3);
      ctx.fill();

      ctx.strokeStyle = C_MID;
      ctx.lineWidth = 3.2;
      roundRect(ctx, 37, 12, 96, 62, 5);
      ctx.stroke();

      /* Top header bar (big title strip) */
      ctx.fillStyle = C_NEAR;
      ctx.fillRect(46, 20, 44, 5);
      ctx.fillStyle = C_FAR;
      ctx.fillRect(104, 20, 20, 5);

      /* Horizontal divider */
      line(ctx, 45, 30, 125, 30, 1.8, C_FAR);

      /* Time-block rows readable from across the room */
      var rows = [
        { y: 38, tW: 13, bW: 46, tone: C_MID },
        { y: 49, tW: 13, bW: 54, tone: C_NEAR, active: true },
        { y: 60, tW: 13, bW: 38, tone: C_MID }
      ];
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i];
        ctx.fillStyle = C_FAR;
        ctx.fillRect(46, r.y, r.tW, 5);
        ctx.fillStyle = r.tone;
        ctx.fillRect(65, r.y, r.bW, 5);
        if (r.active) {
          /* One tight lime marker for the current step */
          dot(ctx, 124, r.y + 2.5, 2.2, C_LIME);
        }
      }
    },

    /* 006 — The Lab, as a lab: a floating constellation of entry & tag nodes
       connected in depth, with one lime central hub. */
    "the-lab-as-a-lab": function (ctx) {
      var pts = [
        { x: 85, y: 44, r: 7.5, tone: C_NEAR, hub: true },
        { x: 46, y: 27, r: 6.2, tone: C_NEAR },
        { x: 125, y: 25, r: 5.5, tone: C_MID },
        { x: 134, y: 58, r: 6.5, tone: C_NEAR },
        { x: 52, y: 65, r: 5.8, tone: C_MID },
        { x: 96, y: 17, r: 4.0, tone: C_FAR },
        { x: 88, y: 72, r: 4.4, tone: C_FAR },
        { x: 30, y: 47, r: 3.8, tone: C_FAR }
      ];
      var links = [
        [0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [0, 6],
        [1, 5], [1, 7], [4, 7], [4, 6], [2, 3], [2, 5], [3, 6]
      ];
      for (var i = 0; i < links.length; i++) {
        var a = pts[links[i][0]];
        var b = pts[links[i][1]];
        var edgeTone = (links[i][0] === 0) ? C_MID : C_FAR;
        line(ctx, a.x, a.y, b.x, b.y, links[i][0] === 0 ? 2.4 : 1.7, edgeTone);
      }
      for (var j = 0; j < pts.length; j++) {
        var p = pts[j];
        dot(ctx, p.x, p.y, p.r, p.tone);
        if (p.hub) {
          dot(ctx, p.x, p.y, 2.3, C_LIME);
        }
      }
    },

    /* 003 — Building Forge: a blacksmith's anvil with a bright face and a
       single lime spark lifting off the steel. */
    "building-forge": function (ctx) {
      /* Anvil base & waist (far / mid depth) */
      ctx.fillStyle = C_FAR;
      ctx.beginPath();
      ctx.moveTo(46, 72);
      ctx.lineTo(126, 72);
      ctx.lineTo(118, 63);
      ctx.lineTo(106, 61);
      ctx.lineTo(102, 47);
      ctx.lineTo(68, 47);
      ctx.lineTo(64, 61);
      ctx.lineTo(54, 63);
      ctx.closePath();
      ctx.fill();

      /* Anvil body + horn (mid tone) */
      ctx.fillStyle = C_MID;
      ctx.beginPath();
      ctx.moveTo(28, 36);
      ctx.quadraticCurveTo(42, 32, 58, 32);
      ctx.lineTo(128, 32);
      ctx.lineTo(136, 39);
      ctx.lineTo(120, 48);
      ctx.lineTo(62, 48);
      ctx.quadraticCurveTo(46, 44, 28, 36);
      ctx.closePath();
      ctx.fill();

      /* Forged steel top face (bright near edge) */
      ctx.fillStyle = C_NEAR;
      ctx.beginPath();
      ctx.moveTo(31, 35);
      ctx.quadraticCurveTo(45, 30, 58, 29);
      ctx.lineTo(127, 29);
      ctx.lineTo(131, 34);
      ctx.lineTo(58, 35);
      ctx.closePath();
      ctx.fill();

      /* Hardy hole dark notch on face */
      ctx.fillStyle = "#000000";
      ctx.fillRect(108, 34, 6, 4);

      /* One tiny lime forging spark rising above the face */
      dot(ctx, 84, 20, 2.2, C_LIME);
    },

    /* 002 — Slack for agents: three agent channel nodes talking directly in a
       peer ring (no human bus), with one lime message pulse in flight. */
    "slack-for-agents": function (ctx) {
      /* Direct peer bus lines between the three agent rooms */
      line(ctx, 52, 30, 118, 30, 2.4, C_FAR);
      line(ctx, 52, 30, 85, 65, 2.4, C_FAR);
      line(ctx, 118, 30, 85, 65, 2.4, C_FAR);

      function bubble(cx, cy, w, h, frameTone, barTone) {
        ctx.fillStyle = "#000000";
        roundRect(ctx, cx - w / 2, cy - h / 2, w, h, 4);
        ctx.fill();
        ctx.strokeStyle = frameTone;
        ctx.lineWidth = 3.0;
        roundRect(ctx, cx - w / 2, cy - h / 2, w, h, 4);
        ctx.stroke();
        ctx.fillStyle = barTone;
        ctx.fillRect(cx - w / 2 + 6, cy - 3.5, w - 14, 3);
        ctx.fillStyle = C_FAR;
        ctx.fillRect(cx - w / 2 + 6, cy + 2, w - 20, 2.6);
      }

      bubble(47, 27, 36, 20, C_NEAR, C_NEAR);
      bubble(123, 27, 36, 20, C_MID, C_NEAR);
      bubble(85, 64, 40, 21, C_NEAR, C_MID);

      /* One lime signal packet on the top peer channel */
      dot(ctx, 85, 30, 2.3, C_LIME);
    },

    /* 001 — Building this site with agents: a git commit branch merging
       directly into a published page frame, with one lime HEAD commit dot. */
    "building-this-site-with-agents": function (ctx) {
      /* Main branch rail */
      line(ctx, 26, 46, 86, 46, 3.0, C_MID);
      /* Feature branch curving in */
      ctx.strokeStyle = C_FAR;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(40, 46);
      ctx.bezierCurveTo(48, 24, 62, 24, 72, 24);
      ctx.bezierCurveTo(80, 24, 82, 36, 86, 46);
      ctx.stroke();

      /* Past commit nodes */
      dot(ctx, 32, 46, 4.2, C_FAR);
      dot(ctx, 56, 25, 4.2, C_MID);
      dot(ctx, 60, 46, 4.5, C_MID);

      /* Published browser/page frame on the right */
      ctx.strokeStyle = C_NEAR;
      ctx.lineWidth = 3.0;
      roundRect(ctx, 94, 17, 50, 56, 4);
      ctx.stroke();

      /* Page chrome & editorial lines */
      line(ctx, 96, 27, 142, 27, 2.0, C_FAR);
      ctx.fillStyle = C_NEAR;
      ctx.fillRect(102, 35, 28, 4.5);
      ctx.fillStyle = C_MID;
      ctx.fillRect(102, 45, 34, 3.5);
      ctx.fillRect(102, 53, 30, 3.5);
      ctx.fillStyle = C_FAR;
      ctx.fillRect(102, 61, 22, 3.5);

      /* Link from merge commit to live page */
      line(ctx, 86, 46, 94, 46, 2.6, C_NEAR);

      /* One lime HEAD commit dot right at the merge */
      dot(ctx, 84, 46, 2.5, C_LIME);
    }
  };

  /* Deterministic geometric fallback for any future entry slug. */
  function drawFallback(ctx, rng) {
    ctx.strokeStyle = C_MID;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(85, 44, 24, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = C_NEAR;
    ctx.lineWidth = 2.5;
    roundRect(ctx, 66, 27, 38, 34, 4);
    ctx.stroke();
    dot(ctx, 85 + (rng() - 0.5) * 14, 44 + (rng() - 0.5) * 10, 2.3, C_LIME);
  }

  /* Rasterise a subject at 170x89 and extract a balanced set of particles. */
  function buildParticles(slug) {
    var rng = makeRng(hashSlug(slug));
    var off = document.createElement("canvas");
    off.width = GW;
    off.height = GH;
    var octx = off.getContext("2d");
    octx.fillStyle = "#000000";
    octx.fillRect(0, 0, GW, GH);

    var drawer = SUBJECTS[slug];
    if (drawer) drawer(octx);
    else drawFallback(octx, rng);

    var data = octx.getImageData(0, 0, GW, GH).data;
    var normalCells = [];
    var limeCells = [];
    var x, y, idx, r, g, b, tone;

    for (y = 0; y < GH; y += SAMPLE_STEP) {
      for (x = 0; x < GW; x += SAMPLE_STEP) {
        idx = (y * GW + x) * 4;
        r = data[idx];
        g = data[idx + 1];
        b = data[idx + 2];
        if (r < 35 && g < 35 && b < 35) continue;

        /* Detect lime flag (#00FF00 in offscreen palette) */
        if (g > 180 && r < 90 && b < 90) {
          limeCells.push({ x: x, y: y, col: TONE.lime, lime: true });
        } else {
          var lum = (r + g + b) / 3;
          tone = lum > 205 ? TONE.near : (lum > 115 ? TONE.mid : TONE.far);
          normalCells.push({ x: x, y: y, col: tone, lime: false });
        }
      }
    }

    /* Guarantee at least one lime cluster if a tight dot fell between stride lines */
    if (!limeCells.length) {
      for (y = 0; y < GH; y++) {
        for (x = 0; x < GW; x++) {
          idx = (y * GW + x) * 4;
          if (data[idx + 1] > 180 && data[idx] < 90 && data[idx + 2] < 90) {
            limeCells.push({ x: x, y: y, col: TONE.lime, lime: true });
          }
        }
      }
    }

    var i, j, tmp;
    if (normalCells.length > MAX_PARTICLES_PER_CARD) {
      for (i = normalCells.length - 1; i > 0; i--) {
        j = Math.floor(rng() * (i + 1));
        tmp = normalCells[i];
        normalCells[i] = normalCells[j];
        normalCells[j] = tmp;
      }
      normalCells.length = MAX_PARTICLES_PER_CARD;
    }

    var targetNormal = normalCells.length;
    var maxLime = Math.max(1, Math.floor(targetNormal * MAX_LIME_RATIO));
    if (limeCells.length > maxLime) {
      for (i = limeCells.length - 1; i > 0; i--) {
        j = Math.floor(rng() * (i + 1));
        tmp = limeCells[i];
        limeCells[i] = limeCells[j];
        limeCells[j] = tmp;
      }
      limeCells.length = maxLime;
    }

    var chosen = normalCells.concat(limeCells);
    var cellX = W / GW;
    var cellY = H / GH;
    var particles = new Array(chosen.length);

    for (i = 0; i < chosen.length; i++) {
      var c = chosen[i];
      particles[i] = {
        tx: (c.x + 0.5) * cellX,
        ty: (c.y + 0.5) * cellY,
        col: c.col,
        lime: c.lime,
        u: rng(),
        v: rng(),
        d: rng(),
        ph: rng() * Math.PI * 2,
        gl: GLYPHS[Math.floor(rng() * GLYPHS.length)]
      };
    }

    /* Draw lime particles last so the single pop is never buried under grey. */
    return particles;
  }

  /* --- draw one card in logical 1200x630 coordinates ----------------------- */
  function drawCard(card, t, grain) {
    var ctx = card.ctx;
    var P = card.particles;
    var f = card.f;
    var scaleX = card.cw / W;
    var scaleY = card.ch / H;

    ctx.save();
    ctx.setTransform(card.dpr, 0, 0, card.dpr, 0, 0);
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, card.cw, card.ch);

    ctx.scale(scaleX, scaleY);

    /* Logical cell size matches the regular stride across the 170x89 grid. */
    var cell = (W / GW) * SAMPLE_STEP;
    if (grain === "code") {
      ctx.font = "600 " + Math.round(cell * 1.5) + "px \"IBM Plex Mono\", ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
    }

    for (var i = 0; i < P.length; i++) {
      var p = P[i];
      var k = ss((f - p.d * 0.45) / 0.55);
      var rx = p.u * (W + 100) - 50 + Math.sin(t * 0.06 + p.v * 9) * 40;
      var ry = p.v * H + Math.sin(rx * 0.006 + t * 0.11 + p.v * 5) * 34 + Math.cos(t * 0.05 + p.u * 7) * 14;
      var br = 1.6 * (1 - k) + 0.25;
      var x = rx + (p.tx - rx) * k + Math.sin(t * 0.9 + p.ph) * br;
      var y = ry + (p.ty - ry) * k + Math.cos(t * 0.7 + p.ph * 1.3) * br;

      ctx.fillStyle = (k > 0.55 || (p.lime && k > 0.35))
        ? p.col
        : FIELD[Math.min(3, Math.floor(k * 6 + p.u * 1.5))];

      if (grain === "pixels") {
        var s = Math.max(2.5, cell * (0.45 + 0.42 * k));
        ctx.fillRect(x - s / 2, y - s / 2, s, s);
      } else if (grain === "dots") {
        var rad = Math.max(1.8, cell * (0.20 + 0.20 * k));
        ctx.beginPath();
        ctx.arc(x, y, rad, 0, 6.2832);
        ctx.fill();
      } else {
        ctx.fillText(p.gl, x, y);
      }
    }

    ctx.restore();
  }

  /* --- wire up every card -------------------------------------------------- */
  var cards = [];
  var rest = clampRest();
  var activeTouchCard = null;

  function resizeCard(card) {
    var rect = card.btn.getBoundingClientRect();
    var w = Math.max(1, Math.round(rect.width));
    var h = Math.max(1, Math.round(rect.height));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (card.cw === w && card.ch === h && card.dpr === dpr) return;
    card.cw = w;
    card.ch = h;
    card.dpr = dpr;
    card.canvas.width = Math.round(w * dpr);
    card.canvas.height = Math.round(h * dpr);
    card.dirty = true;
  }

  function cardGoal(card) {
    return (card.hovered || card.focused || card.tapped) ? 1 : rest;
  }

  function syncCardState(card) {
    var active = card.tapped;
    card.btn.setAttribute("aria-pressed", active ? "true" : "false");
    card.li.classList.toggle("is-forming", cardGoal(card) > rest);
    if (reduced) {
      card.f = cardGoal(card);
      card.dirty = true;
      drawOnceIfReady(card);
    } else {
      kick();
    }
  }

  function drawOnceIfReady(card) {
    if (!card.cw || !card.ch) resizeCard(card);
    if (card.cw > 1 && card.ch > 1) {
      drawCard(card, reduced ? STATIC_T : elapsed, getGrain());
      card.dirty = false;
    }
  }

  Array.prototype.forEach.call(items, function (li) {
    var slug = li.getAttribute("data-thumb");
    var btn = li.querySelector(".feed__thumb");
    var canvas = btn ? btn.querySelector("canvas") : null;
    var link = li.querySelector("a");
    if (!slug || !btn || !canvas) return;
    var ctx = canvas.getContext("2d");
    if (!ctx) return;

    var card = {
      li: li,
      btn: btn,
      canvas: canvas,
      ctx: ctx,
      link: link,
      slug: slug,
      particles: buildParticles(slug),
      f: rest,
      cw: 0,
      ch: 0,
      dpr: 1,
      hovered: false,
      focused: false,
      tapped: false,
      visible: true,
      dirty: true,
      lastPointerType: ""
    };

    /* Hover over the entire card forms the thumbnail on fine-pointer devices */
    li.addEventListener("pointerenter", function (e) {
      if (e.pointerType === "touch") return;
      card.hovered = true;
      syncCardState(card);
    });
    li.addEventListener("pointerleave", function (e) {
      if (e.pointerType === "touch") return;
      card.hovered = false;
      syncCardState(card);
    });

    /* Keyboard focus anywhere inside the card forms the thumbnail */
    li.addEventListener("focusin", function () {
      card.focused = true;
      syncCardState(card);
    });
    li.addEventListener("focusout", function (e) {
      if (e.relatedTarget && li.contains(e.relatedTarget)) return;
      card.focused = false;
      syncCardState(card);
    });

    /* Touch tap on the thumbnail toggles formed state; mouse click opens entry */
    btn.addEventListener("pointerdown", function (e) {
      card.lastPointerType = e.pointerType || "";
    });
    btn.addEventListener("click", function (e) {
      var isMouse = card.lastPointerType === "mouse" && e.detail > 0;
      if (isMouse && card.link) {
        window.location.href = card.link.href;
        return;
      }
      var next = !card.tapped;
      if (activeTouchCard && activeTouchCard !== card) {
        activeTouchCard.tapped = false;
        syncCardState(activeTouchCard);
      }
      card.tapped = next;
      activeTouchCard = next ? card : null;
      syncCardState(card);
    });

    cards.push(card);
  });

  if (!cards.length) return;

  /* Tapping outside the active card releases a tapped thumbnail on touch */
  document.addEventListener("pointerdown", function (e) {
    if (!activeTouchCard) return;
    if (activeTouchCard.li.contains(e.target)) return;
    var prev = activeTouchCard;
    activeTouchCard = null;
    prev.tapped = false;
    syncCardState(prev);
  });

  /* --- shared animation loop & visibility pausing -------------------------- */
  var raf = 0;
  var lastTime = 0;
  var elapsed = STATIC_T;

  function timelineHidden() {
    return !!(timeline && timeline.hidden);
  }

  function anyVisible() {
    if (document.hidden || timelineHidden()) return false;
    for (var i = 0; i < cards.length; i++) {
      if (cards[i].visible) return true;
    }
    return false;
  }

  function renderAllStatic() {
    var grain = getGrain();
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      resizeCard(card);
      if (card.cw > 1 && card.ch > 1) {
        drawCard(card, STATIC_T, grain);
        card.dirty = false;
      }
    }
  }

  function tick(now) {
    raf = 0;
    if (reduced || !anyVisible()) {
      lastTime = 0;
      return;
    }
    var dt = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 0.016;
    lastTime = now;
    elapsed += dt;

    var grain = getGrain();
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      if (!card.visible) continue;
      if (card.cw <= 1 || card.ch <= 1) resizeCard(card);
      if (card.cw <= 1 || card.ch <= 1) continue;

      var goal = cardGoal(card);
      var diff = goal - card.f;
      if (Math.abs(diff) > 0.0005) {
        var rate = diff > 0 ? RATE_IN : RATE_OUT;
        var step = dt * rate;
        card.f += diff > 0 ? Math.min(diff, step) : Math.max(diff, -step);
      } else {
        card.f = goal;
      }

      drawCard(card, elapsed, grain);
      card.dirty = false;
    }

    raf = requestAnimationFrame(tick);
  }

  function kick() {
    if (reduced) {
      renderAllStatic();
      return;
    }
    if (!raf && anyVisible()) {
      lastTime = 0;
      raf = requestAnimationFrame(tick);
    }
  }

  function pause() {
    if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
    lastTime = 0;
  }

  /* Observe per-card viewport visibility */
  if ("IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        var entry = entries[i];
        for (var j = 0; j < cards.length; j++) {
          if (cards[j].li === entry.target) {
            cards[j].visible = entry.isIntersecting;
            break;
          }
        }
      }
      if (anyVisible()) kick();
      else pause();
    }, { rootMargin: "80px 0px" });

    for (var k = 0; k < cards.length; k++) {
      io.observe(cards[k].li);
    }
  }

  /* ResizeObserver for crisp DPR-aware sizing */
  if ("ResizeObserver" in window) {
    var ro = new ResizeObserver(function () {
      for (var i = 0; i < cards.length; i++) resizeCard(cards[i]);
      if (reduced) renderAllStatic();
      else kick();
    });
    for (var r = 0; r < cards.length; r++) ro.observe(cards[r].btn);
  } else {
    window.addEventListener("resize", function () {
      for (var i = 0; i < cards.length; i++) resizeCard(cards[i]);
      if (reduced) renderAllStatic();
      else kick();
    });
  }

  /* Pause when Graph view hides #lab-timeline, resume when Timeline returns */
  if (timeline && "MutationObserver" in window) {
    new MutationObserver(function () {
      if (timelineHidden()) {
        pause();
      } else {
        for (var i = 0; i < cards.length; i++) resizeCard(cards[i]);
        if (reduced) renderAllStatic();
        else kick();
      }
    }).observe(timeline, { attributes: true, attributeFilter: ["hidden"] });
  }

  /* Live-respond if data-grain or data-rest is flipped on the list */
  if ("MutationObserver" in window) {
    new MutationObserver(function () {
      rest = clampRest();
      for (var i = 0; i < cards.length; i++) {
        if (reduced) cards[i].f = cardGoal(cards[i]);
      }
      if (reduced) renderAllStatic();
      else kick();
    }).observe(feed, { attributes: true, attributeFilter: ["data-grain", "data-rest"] });
  }

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) pause();
    else if (reduced) renderAllStatic();
    else kick();
  });

  function onReduceChange() {
    reduced = reducedMq.matches;
    if (reduced) {
      pause();
      for (var i = 0; i < cards.length; i++) cards[i].f = cardGoal(cards[i]);
      renderAllStatic();
    } else {
      kick();
    }
  }
  if (reducedMq.addEventListener) reducedMq.addEventListener("change", onReduceChange);

  /* Initial sizing and paint */
  for (var m = 0; m < cards.length; m++) resizeCard(cards[m]);
  if (reduced) renderAllStatic();
  else kick();
})();
