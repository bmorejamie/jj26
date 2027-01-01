/* Lab window. Reads lab/now.json and draws a small corner.
   The file is public. This script adds nothing of its own. */
(function () {
  var root = document.getElementById("lab-window");
  if (!root) return;
  var list = root.querySelector(".lab-window__list");
  var note = root.querySelector(".lab-window__note");
  var empty = root.querySelector(".lab-window__empty");
  var last = "";
  var timer = 0;
  var EVERY = 90000;
  var DENY = {
    private: 1, salary: 1, money: 1, finance: 1, career: 1, relationship: 1,
    girlfriend: 1, boyfriend: 1, wife: 1, husband: 1, bank: 1, account: 1,
    password: 1, secret: 1, balance: 1, portfolio: 1, wallet: 1
  };

  function words(s) {
    return (s.toLowerCase().match(/[a-z0-9]+/g) || []);
  }

  function allowed(item) {
    if (!item || typeof item.line !== "string" || typeof item.agent !== "string") return null;
    var line = item.line.trim();
    var agent = item.agent.trim();
    if (!line || line.length > 140 || !agent || agent.length > 24) return null;
    if (item.status !== "working" && item.status !== "done") return null;
    if (item.when !== "today" && item.when !== "this week") return null;
    var blob = line + " " + agent;
    if (/[0-9$%@]|https?:\/\/|www\.|[/\\~]/.test(blob)) return null;
    var found = words(blob);
    for (var i = 0; i < found.length; i++) if (DENY[found[i]]) return null;
    return { agent: agent, line: line, status: item.status, when: item.when };
  }

  function render(data) {
    var items = [];
    var raw = data && data.items || [];
    for (var i = 0; i < raw.length && items.length < 6; i++) {
      var clean = allowed(raw[i]);
      if (clean) items.push(clean);
    }
    var key = JSON.stringify(items);
    if (note) note.hidden = !(data && data.sample === true);
    if (key === last) return;
    last = key;
    list.replaceChildren();
    items.forEach(function (item) {
      var li = document.createElement("li");
      li.className = "lab-window__item";
      var light = document.createElement("span");
      light.className = "lab-window__light";
      light.dataset.status = item.status;
      light.setAttribute("aria-hidden", "true");
      var text = document.createElement("div");
      var who = document.createElement("p");
      who.className = "lab-window__who";
      who.textContent = item.agent + " · " + item.status + " · " + item.when;
      var line = document.createElement("p");
      line.className = "lab-window__line";
      line.textContent = item.line;
      text.append(who, line);
      li.append(light, text);
      list.append(li);
    });
    if (empty) empty.hidden = items.length > 0;
  }

  function load() {
    fetch("now.json", { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("quiet"); return r.json(); })
      .then(render)
      .catch(function () { if (!last && empty) empty.hidden = false; });
  }

  function onScreen() {
    return document.visibilityState !== "hidden" && !root.classList.contains("is-off");
  }

  function arm() {
    window.clearInterval(timer);
    timer = 0;
    if (!onScreen()) {
      root.classList.add("is-paused");
      return;
    }
    root.classList.remove("is-paused");
    load();
    timer = window.setInterval(function () { if (onScreen()) load(); }, EVERY);
  }

  if ("IntersectionObserver" in window) {
    var watch = new IntersectionObserver(function (entries) {
      root.classList.toggle("is-off", !entries[0].isIntersecting);
      arm();
    }, { threshold: 0.2 });
    watch.observe(root);
  }
  document.addEventListener("visibilitychange", arm);
  arm();
})();
