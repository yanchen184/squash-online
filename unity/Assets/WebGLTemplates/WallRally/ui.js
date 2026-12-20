(function () {
  "use strict";

  var STAT_NAMES = ["速度", "力量", "準度", "體力"];
  var REASONS = { Tin: "打到 Tin", Out: "出界", Double: "二跳", NotFront: "沒打到前牆", ServeFault: "發球失誤", Stroke: "判讓分", Forfeit: "棄權" };
  var params = new URLSearchParams(location.search);
  var auto = params.get("auto") === "1";
  var speed = Number(params.get("speed")) || 1;

  var $ = function (id) { return document.getElementById(id); };
  var roster = [];
  var pick = { me: "dada", them: "jimmy", diff: "normal" };
  var unityReady = false, gameReady = false;

  // Read by automated tests.
  var wr = window.__wr = { phase: "loading", mode: "solo", score: { me: 0, them: 0 }, result: null, calls: [], points: [], swings: 0 };

  function send(method, arg) {
    if (window.unityInstance) window.unityInstance.SendMessage("Director", method, arg == null ? "" : String(arg));
  }
  function show(id) {
    ["select", "versus", "hud", "result", "banner", "online", "room", "offline"].forEach(function (k) { $(k).classList.toggle("hidden", id.indexOf(k) < 0); });
  }
  function byId(id) { return roster.filter(function (c) { return c.id === id; })[0] || roster[0]; }
  function portrait(id) { return "portraits/" + id + ".png"; }

  // ---------- messages from Unity ----------
  // Called from inside Unity's frame (WR_Send); an exception thrown here would abort the Unity player.
  window.__wrOnMessage = function (m) {
    try {
      if (m.type === "ready") { roster = m.roster; gameReady = true; boot(); }
      else if (!gameReady) return;
      else if (m.type === "netstats") addNetStats(m);
      else if (m.type === "score") onScore(m);
      else if (m.type === "point") onPoint(m);
      else if (m.type === "call") onCall(m);
      else if (m.type === "result") onResult(m);
      else if (m.type === "input" && window.__wrNet) window.__wrNet.input(m);
    } catch (e) {
      console.error("WallRally UI message " + m.type + " failed", e);
    }
  };
  window.__wrBoot = function () { unityReady = true; boot(); };

  function boot() {
    if (!unityReady || !gameReady || wr.phase !== "loading") return;
    $("loading").remove();
    fetch("version.txt", { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : ""; })
      .then(function (v) { wr.version = v.trim(); $("ver").textContent = v.trim().slice(0, 7); }).catch(function () {});
    resize();
    buildSelect();
    if (params.get("room") || params.get("online")) {
      pick.me = params.get("me") || pick.me;
      window.__wrNet.open(params.get("room"));
    } else if (auto) {
      pick.me = params.get("me") || "dada";
      pick.them = params.get("them") || otherThan(pick.me);
      pick.diff = params.get("diff") || "normal";
      startMatch();
    } else {
      wr.phase = "select";
      show(["select"]);
    }
  }

  function otherThan(id) {
    var others = roster.filter(function (c) { return c.id !== id; });
    return others[Math.floor(Math.random() * others.length)].id;
  }

  // ---------- select ----------
  function statRows(stats, color) {
    return stats.map(function (v, i) {
      return "<i>" + STAT_NAMES[i] + "</i><div class='pip'><span style='width:" + v * 10 + "%'></span></div><b>" + v + "</b>";
    }).join("");
  }
  function buildSelect() {
    $("cards").innerHTML = roster.map(function (c) {
      return "<button class='card' data-id='" + c.id + "' style='--c:" + c.color + "'>" +
        "<img src='" + portrait(c.id) + "' alt=''><div class='nm'>" + c.name + "</div><div class='st'>" + c.style + "</div>" +
        "<div class='stats'>" + statRows(c.stats) + "</div></button>";
    }).join("");
    markSelect();
  }
  function markSelect() {
    Array.prototype.forEach.call($("cards").children, function (b) { b.classList.toggle("on", b.dataset.id === pick.me); });
    Array.prototype.forEach.call($("diff").children, function (b) { b.classList.toggle("on", b.dataset.d === pick.diff); });
  }
  $("cards").addEventListener("click", function (e) {
    var b = e.target.closest(".card");
    if (b) { pick.me = b.dataset.id; markSelect(); }
  });
  $("diff").addEventListener("click", function (e) {
    var b = e.target.closest("button");
    if (b) { pick.diff = b.dataset.d; markSelect(); }
  });
  $("play").addEventListener("click", function () { pick.them = otherThan(pick.me); startMatch(); });
  $("again").addEventListener("click", function () { if (wr.mode === "online") window.__wrNet.rematch(); else startMatch(); });
  $("change").addEventListener("click", function () {
    if (wr.mode === "online") window.__wrNet.leave();
    else { wr.phase = "select"; show(["select"]); }
  });

  // ---------- versus + countdown ----------
  var names = { me: "", them: "" };
  function resetMatchState() { wr.result = null; wr.calls = []; wr.points = []; wr.swings = 0; wr.score = { me: 0, them: 0 }; wr.net = { frames: 0, teleports: 0, snaps: 0, oppMaxExcess: 0, ballMaxExcess: 0 }; }
  function addNetStats(m) {
    var n = wr.net;
    if (!n) return;
    n.frames += m.frames; n.teleports += m.teleports; n.snaps += m.snaps;
    n.oppMaxExcess = Math.max(n.oppMaxExcess, m.oppMaxExcess); n.ballMaxExcess = Math.max(n.ballMaxExcess, m.ballMaxExcess);
  }

  function startMatch() {
    var me = byId(pick.me), them = byId(pick.them);
    var seed = Number(params.get("seed")) || (Date.now() % 1000000000);
    wr.mode = "solo";
    resetMatchState();
    send("StartMatch", [me.id, them.id, pick.diff, seed, auto ? 1 : 0].join(","));
    send("SetSpeed", speed);
    fillVersus(me, them, me.name, them.name + "（電腦）");
    countdown(auto ? 400 : 1600, auto ? 250 : 700, function () { send("Go"); });
  }

  /** Versus screen: portraits, names and the 1-10 stat comparison. */
  function fillVersus(me, them, meName, themName) {
    names = { me: meName, them: themName.replace("（電腦）", "") };
    $("vs-me-img").src = portrait(me.id); $("vs-them-img").src = portrait(them.id);
    $("vs-me-name").textContent = meName; $("vs-them-name").textContent = themName;
    $("vs-me-style").textContent = me.style; $("vs-me-style").style.color = me.color;
    $("vs-them-style").textContent = them.style; $("vs-them-style").style.color = them.color;
    $("hud-me-name").textContent = names.me; $("hud-them-name").textContent = names.them;
    $("vs-stats").innerHTML = STAT_NAMES.map(function (n, i) {
      var a = me.stats[i], b = them.stats[i];
      return "<div class='v" + (a > b ? " win" : "") + "'>" + a + "</div>" +
        "<div class='bar2 l'><span style='width:" + a * 10 + "%;--c:" + me.color + ";--o:right'></span></div>" +
        "<div class='k'>" + n + "</div>" +
        "<div class='bar2'><span style='width:" + b * 10 + "%;--c:" + them.color + ";--o:left'></span></div>" +
        "<div class='v" + (b > a ? " win" : "") + "'>" + b + "</div>";
    }).join("");
    $("count").textContent = "";
    wr.phase = "versus";
    show(["versus"]);
  }

  /** "3, 2, 1, 開始！" starting after `first` ms, `gap` ms apart; then shows the HUD and calls onGo. */
  function countdown(first, gap, onGo) {
    var steps = ["3", "2", "1", "開始！"], i = 0;
    setTimeout(function tick() {
      if (wr.phase !== "versus") return;
      if (i < steps.length) {
        var c = $("count");
        c.textContent = steps[i++]; c.classList.remove("pop"); void c.offsetWidth; c.classList.add("pop");
        setTimeout(tick, gap);
      } else {
        wr.phase = "play";
        show(["hud"]);
        onGo();
      }
    }, first);
  }

  // ---------- in game ----------
  function onScore(m) {
    wr.score = { me: m.me, them: m.them };
    $("hud-me").textContent = m.me; $("hud-them").textContent = m.them;
    $("serve").textContent = (m.server === 0 ? names.me : names.them) + " 發球";
  }
  var bannerTimer = 0;
  function onPoint(m) {
    wr.points.push(m);
    var mine = m.winner === 0;
    var b = $("banner");
    b.textContent = (mine ? "得分！" : "失分") + (REASONS[m.reason] ? "・" + REASONS[m.reason] : "");
    b.style.color = mine ? "#40e0ff" : "#ff6a13";
    b.classList.remove("hidden");
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(function () { b.classList.add("hidden"); }, 1100 / speed);
  }
  function onCall(m) {
    wr.calls.push(m.text);
    var el = document.createElement("div");
    el.className = "call " + m.side + (m.heavy ? " heavy" : "");
    el.textContent = m.text;
    el.style.left = (m.x * 100) + "%";
    el.style.top = (m.y * 100) + "%";
    $("calls").appendChild(el);
    setTimeout(function () { el.remove(); }, 950);
  }
  function onResult(m) {
    wr.result = m;
    wr.phase = "result";
    var win = m.winner === 0;
    $("result-title").textContent = win ? "你贏了" : "你輸了";
    $("result-title").style.color = win ? "#ffd23f" : "#ff6a13";
    $("result").dataset.winner = win ? "you" : "opponent";
    $("result-score").textContent = names.me + " " + m.me + " : " + m.them + " " + names.them;
    $("again").textContent = "再來一場";
    $("change").textContent = wr.mode === "online" ? "回到選單" : "換角色";
    setTimeout(function () { show(["result"]); }, 900 / speed);
  }

  window.__wrUI = {
    send: send, show: show, byId: byId, portrait: portrait, statRows: statRows, pick: pick,
    fillVersus: fillVersus, countdown: countdown, resetMatchState: resetMatchState,
    roster: function () { return roster; }
  };
  $("online-open").addEventListener("click", function () { window.__wrNet.open(); });

  // ---------- pointer → Unity, swipe trail ----------
  var canvas = $("unity-canvas"), trail = $("trail"), ctx = trail.getContext("2d");
  var pts = [], down = false, dpr = 1, activeId = -1;
  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    trail.width = innerWidth * dpr; trail.height = innerHeight * dpr;
    send("SetPullRadius", Math.max(90, Math.min(140, Math.min(innerWidth, innerHeight) * 0.3)));
  }
  window.addEventListener("resize", resize);
  function arg(e) {
    var r = canvas.getBoundingClientRect();
    return [e.clientX, e.clientY, performance.now().toFixed(1),
      ((e.clientX - r.left) / r.width).toFixed(4), ((e.clientY - r.top) / r.height).toFixed(4)].join(",");
  }
  canvas.addEventListener("pointerdown", function (e) {
    if (wr.phase !== "play" || down) return;
    down = true; activeId = e.pointerId; canvas.setPointerCapture(e.pointerId);
    pts = [{ x: e.clientX, y: e.clientY, t: performance.now() }];
    send("PointerDown", arg(e));
  });
  canvas.addEventListener("pointermove", function (e) {
    if (!down || e.pointerId !== activeId) return;
    pts.push({ x: e.clientX, y: e.clientY, t: performance.now() });
    send("PointerMove", arg(e));
  });
  canvas.addEventListener("pointerup", function (e) {
    if (!down || e.pointerId !== activeId) return;
    down = false; wr.swings++;
    send("PointerUp", arg(e));
  });
  canvas.addEventListener("pointercancel", function (e) {
    if (!down || e.pointerId !== activeId) return;
    down = false; pts = []; send("PointerCancel");
  });

  // ---------- no page scroll, pinch zoom or pull-to-refresh outside scrollable menus ----------
  function inScroller(t) { return t && t.closest && t.closest(".ui"); }
  document.addEventListener("touchmove", function (e) {
    if (e.touches.length > 1 || !inScroller(e.target)) e.preventDefault();
  }, { passive: false });
  ["gesturestart", "gesturechange", "dblclick"].forEach(function (type) {
    document.addEventListener(type, function (e) { e.preventDefault(); }, { passive: false });
  });

  // ---------- phone held sideways ----------
  var sideways = window.matchMedia("(orientation: landscape) and (max-height: 500px) and (pointer: coarse)");
  var rotateDismissed = false;
  function checkRotate() { $("rotate").classList.toggle("hidden", !sideways.matches || rotateDismissed); }
  $("rotate-ok").addEventListener("click", function () { rotateDismissed = true; checkRotate(); });
  if (sideways.addEventListener) sideways.addEventListener("change", function () { rotateDismissed = false; checkRotate(); });
  checkRotate();

  var TRAIL_MS = 220;
  (function draw() {
    var now = performance.now();
    ctx.clearRect(0, 0, trail.width, trail.height);
    if (!down) pts = pts.filter(function (p) { return now - p.t < TRAIL_MS; });
    var live = down ? pts.filter(function (p) { return now - p.t < TRAIL_MS; }) : pts;
    if (down && live.length === 0 && pts.length) live = [pts[pts.length - 1]];
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    for (var i = 1; i < live.length; i++) {
      var a = live[i - 1], b = live[i], k = 1 - (now - b.t) / TRAIL_MS;
      ctx.strokeStyle = "rgba(220, 250, 255," + (0.9 * k).toFixed(3) + ")";
      ctx.lineWidth = (4 + 10 * k) * dpr;
      ctx.beginPath(); ctx.moveTo(a.x * dpr, a.y * dpr); ctx.lineTo(b.x * dpr, b.y * dpr); ctx.stroke();
    }
    requestAnimationFrame(draw);
  })();
})();
