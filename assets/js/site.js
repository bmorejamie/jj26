/* jj26 — the only JS on the site. Two jobs: reveal on scroll, lift the
   masthead rule once you've left the top. No dependencies, no build. */
(function () {
  "use strict";

  document.documentElement.classList.remove("no-js");

  var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* --- entrances ------------------------------------------------------- */
  var risers = document.querySelectorAll(".rise");

  if (reduced || !("IntersectionObserver" in window)) {
    Array.prototype.forEach.call(risers, function (el) { el.classList.add("is-in"); });
  } else {
    var seen = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-in");
        seen.unobserve(entry.target);
      });
    }, {
      /* Fire a little before the element arrives so the settle finishes
         roughly as it reaches comfortable reading position. */
      rootMargin: "0px 0px -12% 0px",
      threshold: 0.08
    });

    Array.prototype.forEach.call(risers, function (el) {
      /* Anything already on screen at load animates immediately in source
         order; everything else waits its turn. */
      seen.observe(el);
    });
  }

  /* --- masthead hairline ----------------------------------------------- */
  var masthead = document.querySelector(".masthead");
  if (masthead) {
    var lifted = false;
    var onScroll = function () {
      var should = window.scrollY > 12;
      if (should === lifted) return;
      lifted = should;
      masthead.setAttribute("data-lifted", String(should));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
  }

  /* --- bottom blur steps aside at the end of the page ------------------ */
  var root = document.documentElement, atEnd = null;
  var onEnd = function () {
    var end = window.innerHeight + window.scrollY >= root.scrollHeight - 2;
    if (end === atEnd) return;
    atEnd = end;
    root.classList.toggle("at-end", end);
  };
  onEnd();
  window.addEventListener("scroll", onEnd, { passive: true });
  window.addEventListener("resize", onEnd);
  window.addEventListener("load", onEnd);
})();

/* The edition switch lives in edition.js (with moonwalker.js). */

/* --- card videos: play near the viewport, pause away ----------------------
   Card loops (video.cover) carry preload="none" and no autoplay, so nothing
   downloads until they're close: an IntersectionObserver starts each one a
   little before it scrolls into view and pauses it when it leaves. Posters
   only for reduced motion, data savers, or no observer support. Case-page
   plates below the fold opt in with data-inview. */
(function () {
  "use strict";
  var videos = document.querySelectorAll("video.cover, video[data-inview]");
  if (!videos.length) return;
  var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var saveData = !!(navigator.connection && navigator.connection.saveData);
  if (reducedMotion || saveData || !("IntersectionObserver" in window)) return;

  function play(v) {
    var p = v.play();
    if (p && typeof p.catch === "function") p.catch(function () {});
  }

  var watcher = new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (entry.isIntersecting) play(entry.target);
      else entry.target.pause();
    });
  }, { rootMargin: "200px 0px" });

  Array.prototype.forEach.call(videos, function (v) { watcher.observe(v); });
})();

/* Looping video cards hold still for people who've asked for less motion. */
(function () {
  "use strict";
  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  Array.prototype.forEach.call(document.querySelectorAll("video.cover, video[data-inview]"), function (v) {
    v.removeAttribute("autoplay");
    v.pause();
  });
})();

/* --- the mark ---------------------------------------------------------
   Machine pixels spelling human gestures. A square of dots gets pulled in
   on itself, then settles into a shape from the library in
   mark-shapes.js, holds, and goes home to the square. It loops on its own;
   window.JJMark.restart() (called by name-scramble.js when the name is
   hovered, tapped or focused) interrupts it and starts a fresh move to a
   new shape that sweeps left to right. Reduced motion, or no library: the
   square stays put and restart() is a no-op. */
(function () {
  "use strict";
  var lib = window.JJ_MARK;
  var svgs = document.querySelectorAll(".mark");
  if (!lib || !svgs.length) return;

  function toPts(s) {
    if (s.pts) return s.pts;
    var out = [];
    s.grid.forEach(function (row, y) {
      for (var x = 0; x < row.length; x++) {
        if (row.charAt(x) === "#") out.push([x + (s.dx || 0), y + (s.dy || 0)]);
      }
    });
    return out;
  }
  var home = toPts(lib.home);
  var shapes = lib.shapes.map(toPts).filter(function (p) { return p.length; });
  var N = Math.max.apply(null, [home.length].concat(shapes.map(function (p) { return p.length; })));

  var DOT = 0.84, RX = 0.3;       // dot size in cells, corner radius
  var HOLD = 2400, MOVE = 1000;   // ms; slower than the prototype, it lives beside the name

  /* The site's easing, cubic-bezier(0.22, 1, 0.36, 1). */
  function easeOut(x) {
    var x1 = 0.22, y1 = 1, x2 = 0.36, y2 = 1;
    function at(t, a, b) { return ((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t * t + 3 * a * t; }
    function slope(t, a, b) { return 3 * (1 - 3 * b + 3 * a) * t * t + 2 * (3 * b - 6 * a) * t + 3 * a; }
    if (x <= 0) return 0; if (x >= 1) return 1;
    var t = x;
    for (var i = 0; i < 8; i++) { var s = slope(t, x1, x2); if (!s) break; t -= (at(t, x1, x2) - x) / s; }
    return at(t, y1, y2);
  }
  function easeIn(t) { return t * t * t; }
  function d2(a, b) { return (a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]); }

  /* Nearest dot takes nearest cell; spare dots stack on the closest cell. */
  function assign(from, to) {
    var pairs = [];
    from.forEach(function (f, i) { to.forEach(function (t, j) { pairs.push([d2(f, t), i, j]); }); });
    pairs.sort(function (p, q) { return p[0] - q[0]; });
    var dotTaken = {}, cellTaken = {}, out = new Array(from.length), n = 0;
    for (var k = 0; k < pairs.length && n < to.length; k++) {
      var p = pairs[k];
      if (dotTaken[p[1]] || cellTaken[p[2]]) continue;
      dotTaken[p[1]] = cellTaken[p[2]] = true; out[p[1]] = to[p[2]]; n++;
    }
    from.forEach(function (f, i) {
      if (out[i]) return;
      var best = to[0];
      to.forEach(function (t) { if (d2(f, t) < d2(f, best)) best = t; });
      out[i] = best;
    });
    return out;
  }

  var pos = assign(home.concat(home).slice(0, N), home).map(function (p) { return p.slice(); });

  var NS = "http://www.w3.org/2000/svg";
  var rects = Array.prototype.map.call(svgs, function (svg) {
    while (svg.firstChild) svg.removeChild(svg.firstChild);   // drop the no-JS square
    var list = [];
    for (var i = 0; i < N; i++) {
      var r = document.createElementNS(NS, "rect");
      r.setAttribute("rx", RX);
      svg.appendChild(r); list.push(r);
    }
    return list;
  });

  function draw(scales) {
    rects.forEach(function (list) {
      list.forEach(function (r, i) {
        var s = DOT * (scales ? scales[i] : 1), off = (1 - s) / 2;
        r.setAttribute("x", (pos[i][0] + off).toFixed(3));
        r.setAttribute("y", (pos[i][1] + off).toFixed(3));
        r.setAttribute("width", s.toFixed(3));
        r.setAttribute("height", s.toFixed(3));
      });
    });
  }
  draw();

  window.JJMark = { restart: function () {} };   // no-op until the loop is live
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !shapes.length) return;

  var atHome = true, last = -1;
  var phase = "hold", clock = 0, prev = null, from, to, mid, delays;

  function nextTarget() {
    if (!atHome) return home;
    var i = Math.floor(Math.random() * shapes.length);
    if (shapes.length > 1 && i === last) i = (i + 1) % shapes.length;
    last = i;
    return shapes[i];
  }

  function startMove(sweep) {
    from = pos.map(function (p) { return p.slice(); });
    to = assign(from, nextTarget());
    atHome = !atHome;
    var cx = 0, cy = 0;
    from.forEach(function (p) { cx += p[0]; cy += p[1]; });
    cx /= from.length; cy /= from.length;
    /* "Pulled into each other": every dot first heads 55% of the way in. */
    mid = from.map(function (p) { return [p[0] + (cx - p[0]) * 0.55, p[1] + (cy - p[1]) * 0.55]; });
    var dists = to.map(function (t, i) { return Math.sqrt(d2(t, from[i])); });
    var maxD = Math.max.apply(null, dists) || 1;
    delays = dists.map(function (d) { return (d / maxD) * 160; });   // farther dots leave a touch later
    if (sweep) {
      /* Restart: dots leave left to right instead, so the sweep runs on
         into the name. Same 0-160ms spread, same total duration. */
      var xs = from.map(function (p) { return p[0]; });
      var minX = Math.min.apply(null, xs), spanX = (Math.max.apply(null, xs) - minX) || 1;
      delays = xs.map(function (x) { return ((x - minX) / spanX) * 160; });
    }
    phase = "move"; clock = 0;
  }

  /* Frames run only while the dots are moving. During a hold nothing
     changes, so it waits on a timer instead of burning 60fps. */
  var raf = 0, holdT = 0;
  function run() { if (!raf) { prev = null; raf = requestAnimationFrame(tick); } }
  function hold() { clearTimeout(holdT); holdT = setTimeout(function () { startMove(); run(); }, HOLD); }

  function tick(now) {
    raf = 0;
    var dt = prev == null ? 0 : Math.min(now - prev, 100);   // no lurch after a background tab
    prev = now; clock += dt;
    if (phase === "move") {
      var scales = [];
      for (var i = 0; i < N; i++) {
        var t = Math.min(1, Math.max(0, (clock - delays[i]) / MOVE)), split = 0.32;
        if (t < split) {
          var u = easeIn(t / split);
          pos[i] = [from[i][0] + (mid[i][0] - from[i][0]) * u, from[i][1] + (mid[i][1] - from[i][1]) * u];
          scales.push(1 - 0.18 * u);
        } else {
          var v = easeOut((t - split) / (1 - split));
          pos[i] = [mid[i][0] + (to[i][0] - mid[i][0]) * v, mid[i][1] + (to[i][1] - mid[i][1]) * v];
          scales.push(0.82 + 0.18 * v);
        }
      }
      draw(scales);
      if (clock >= MOVE + 160) {
        pos = to.map(function (p) { return p.slice(); });
        draw(); phase = "hold"; clock = 0;
        hold();
        return;
      }
    }
    raf = requestAnimationFrame(tick);
  }
  hold();

  /* Interrupt wherever the loop is (mid-hold or mid-move, from the dots'
     current positions) and head for a fresh shape. Afterwards the loop
     carries on as normal: hold, home, hold, shape... */
  window.JJMark.restart = function () {
    atHome = true;            // so nextTarget() picks a shape, not home
    clearTimeout(holdT);
    startMove(true);
    run();
  };
})();

/* Site guide. Set this switch to false to restore the original pointer field. */
(function () {
  "use strict";
  const enableOrb = true;
  if (!enableOrb) return;

  const hints = {
    work: "Browse websites, mobile apps and motion work.",
    lab: "Read Jamie’s experiments with agents and interfaces.",
    about: "Find out how Jamie connects design and code.",
    contact: "Find Jamie’s contact links here.",
    "ux-before-taste": "What makes a plan easy to read across a room?",
    "the-lab-as-a-lab": "Explore the same entries as a floating graph.",
    "building-forge": "Meet Forge and see how an agent keeps memories.",
    "slack-for-agents": "How do agents talk without a human relay?",
    "building-this-site-with-agents": "See a page read its own publishing history.",
    "npf-annual-report": "Explore an annual report designed for the web.",
    "boulder-crest": "Open the website case study.",
    "action-against-hunger": "See the design of a nonprofit website.",
    "alpa-mobile-app": "Take a look inside a mobile app for pilots.",
    "ala-moments-match": "Watch a short motion spot.",
    "so-ctv": "Explore a campaign about monthly giving.",
    "prolift-toyota": "Explore the website design.",
    "manufacturers-alliance": "See the website case study."
  };
  document.querySelectorAll(".nav a, .piece__title, .feed__title").forEach(node => {
    const link = node.closest("a");
    if (!link || link.hasAttribute("data-guide")) return;
    const key = link.hash.slice(1) || link.pathname.split("/").pop().replace(/\.html$/, "");
    if (hints[key]) link.dataset.guide = hints[key];
  });

  function askGuide(question, context) {
    const q = question.toLowerCase();
    if (context && /\b(this|here|that)\b/.test(q)) return context;
    const answers = [
      [/\b(forge|memory)\b/, hints["building-forge"] + " Look for Building Forge in the Lab."],
      [/\b(graph|floating)\b/, "Open the Lab and try its graph view to explore connected entries."],
      [/\b(taste|thanksgiving)\b/, "UX before taste is about a plan that worked well enough to leave alone."],
      [/\b(slack|relay)\b/, "Slack for agents explores how agents can talk directly to each other."],
      [/\b(built|build|stack|cms|html)\b/, "The site uses plain web files with no build step. Read Building this site with agents in the Lab."],
      [/\b(lab|agents?|posts?|experiments?)\b/, hints.lab + " Try Building Forge."],
      [/\b(contact|email|reach)\b/, "Use Contact in the navigation to find Jamie’s links."],
      [/\b(work|projects?|apps?|websites?|portfolio)\b/, hints.work + " Select Work in the navigation."],
      [/\b(jamie|about|info|design)\b/, "Jamie designs websites, apps and interactive experiences. Info explains why he likes to code, too."],
      [/\b(hello|hi|help)\b/, "Ask me about Jamie, the work, or an experiment in the Lab."]
    ];
    const match = answers.find(([pattern]) => pattern.test(q));
    return match ? match[1] : "I don’t know that one yet.";
  }

  const root = document.createElement("div");
  root.className = "site-guide";
  root.innerHTML = `
    <button type="button" class="orb" aria-label="Site guide" aria-keyshortcuts="?"
      aria-controls="guide-panel" aria-expanded="false" title="Site guide (?)"><i></i></button>
    <div class="guide-note" role="status"></div>
    <section id="guide-panel" aria-label="Site guide" hidden>
      <div class="guide-bar"><span>Site guide</span>
        <button type="button" aria-pressed="false">Sound off</button>
        <button type="button" aria-label="Close guide">×</button></div>
      <p>Hi, I’m the guide to Jamie’s site.</p>
      <p role="status" aria-live="polite" aria-atomic="true"></p>
      <form><input aria-label="Ask the guide" maxlength="240" autocomplete="off"
        placeholder="Ask about the Lab…" required><button>Ask</button></form>
    </section>`;
  const [orb, sound, close] = root.querySelectorAll("button");
  const panel = root.querySelector("section");
  const input = root.querySelector("input");
  const note = root.querySelector(".guide-note");
  const reply = panel.querySelector("[role=status]");
  document.body.append(root);
  document.documentElement.setAttribute("data-orb", "");

  const follow = matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
  let frame, x, y, tx, ty, timer, context = "";
  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }
  function park() {
    stop();
    orb.style.transform = "";
    x = undefined;
  }
  function move() {
    x += (tx - x) * .18;
    y += (ty - y) * .18;
    orb.style.transform = `translate3d(${x}px,${y}px,0)`;
    frame = Math.hypot(tx-x,ty-y) > .4 ? requestAnimationFrame(move) : 0;
  }
  document.addEventListener("pointermove", e => {
    if (!follow.matches || !panel.hidden || e.pointerType !== "mouse" || document.hidden) return;
    if (orb.contains(e.target)) return stop();
    const bounds = orb.getBoundingClientRect();
    // Freeze within reach so the visitor can catch the moving button.
    if (Math.hypot(e.clientX-bounds.left-22, e.clientY-bounds.top-22) < 38) return stop();
    if (x === undefined) { x = 0; y = 0; }
    const offset = (v, limit) => v + (v > limit - 68 ? -40 : 40);
    tx = offset(e.clientX,innerWidth) - (bounds.left - x + bounds.width/2);
    ty = offset(e.clientY,innerHeight) - (bounds.top - y + bounds.height/2);
    if (!frame) frame = requestAnimationFrame(move);
  }, {passive:true});
  orb.addEventListener("pointerenter", stop);
  orb.addEventListener("focus", stop);
  follow.addEventListener("change", park);
  window.addEventListener("resize", park);
  document.documentElement.addEventListener("pointerleave", park);

  function offer(event) {
    if (event.type === "pointerover" && event.pointerType !== "mouse") return;
    const target = event.target.closest("[data-guide]");
    if (!target || target.contains(event.relatedTarget)) return;
    context = target.dataset.guide;
    clearTimeout(timer);
    note.textContent = panel.hidden ? context : "";
    if (!panel.hidden) reply.textContent = context;
    timer = setTimeout(() => { note.textContent = ""; }, 3600);
  }
  ["pointerover", "focusin", "click"].forEach(type => document.addEventListener(type, offer));

  const synth = window.speechSynthesis;
  let voice, speaking, enabled = false, previous;
  function quiet() {
    if (speaking) synth.cancel();
    speaking = null;
    orb.classList.remove("talking");
  }
  function voices() {
    voice = synth && synth.getVoices().find(v => v.localService && /^en\b/i.test(v.lang));
    sound.disabled = !voice;
    if (!voice) { enabled = false; quiet(); }
    sound.textContent = !voice ? "No local voice" : enabled ? "Sound on" : "Sound off";
    sound.setAttribute("aria-pressed", String(enabled));
  }
  voices();
  if (synth) synth.addEventListener("voiceschanged", voices);
  sound.onclick = () => {
    enabled = !enabled;
    if (!enabled) quiet();
    voices();
  };
  function toggle(open) {
    if (open) previous = document.activeElement;
    quiet();
    park();
    note.textContent = "";
    panel.hidden = !open;
    orb.setAttribute("aria-expanded", String(open));
    if (open) {
      reply.textContent = context;
      input.focus();
    } else (previous && previous !== document.body ? previous : orb).focus();
  }
  orb.onclick = () => toggle(panel.hidden);
  close.onclick = () => toggle(false);
  document.addEventListener("keydown", e => {
    if (e.defaultPrevented || e.repeat || e.isComposing) return;
    if (e.key === "Escape" && !panel.hidden) toggle(false);
    if (e.key !== "?" || e.metaKey || e.ctrlKey || e.altKey ||
        e.target.isContentEditable || e.target.closest("input,textarea,select")) return;
    e.preventDefault();
    toggle(panel.hidden);
  });
  root.querySelector("form").onsubmit = e => {
    e.preventDefault();
    if (!input.value.trim()) return;
    quiet();
    reply.textContent = askGuide(input.value, context);
    input.value = "";
    input.focus();
    if (!enabled || !voice) return;
    const utterance = speaking = new SpeechSynthesisUtterance(reply.textContent);
    utterance.voice = voice;
    utterance.onstart = () => {
      if (speaking === utterance) orb.classList.add("talking");
    };
    utterance.onend = utterance.onerror = () => {
      if (speaking === utterance) { speaking = null; orb.classList.remove("talking"); }
    };
    synth.speak(utterance);
  };
  document.addEventListener("visibilitychange", () => {
    root.hidden = document.hidden;
    if (document.hidden) { park(); quiet(); }
  });
})();
