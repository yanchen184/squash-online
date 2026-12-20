// Online 1v1: room screens and the WebSocket to /api/rooms/:code/ws (lobby tickets from game.yanchen.app, protocol in src/net/protocol.ts).
(function () {
  "use strict";

  var PING_MS = 1000;
  var CODE_RE = /^[A-Z2-9]{4}$/;
  var ERRORS = { full: "房間已滿", started: "比賽已經開始", notfound: "找不到這個房間", network: "連不上伺服器" };
  var params = new URLSearchParams(location.search);
  var auto = params.get("auto") === "1";
  var $ = function (id) { return document.getElementById(id); };
  var ui = function () { return window.__wrUI; };
  var wr = window.__wr;

  var ws = null, seat = 0, code = "", host = false, created = false, lobby = null;
  var pingTimer = 0, rtt = 0, leaving = false, matchOn = false, ready = false;

  // ---------- lobby login (SDK served by the lobby origin that /api/config reports) ----------
  var lobbySdk = null, gameId = "", user = null, authState = "pending";
  var authReady = fetch("api/config", { cache: "no-store" })
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(function (cfg) {
      gameId = cfg.gameId;
      return import(new URL(cfg.lobbyOrigin).origin + "/sdk/yc-game-auth.js");
    })
    .then(function (sdk) { lobbySdk = sdk; return sdk.session(); })
    .then(function (s) { user = s && s.user ? { id: s.user.id, name: s.user.name } : null; authState = user ? "in" : "out"; })
    .catch(function (e) { console.error("WallRally lobby login unavailable", e); authState = "error"; })
    .then(function () { wr.lobbyUser = user; renderWho(); });

  function ticket() {
    return lobbySdk.ticket(gameId).then(function (t) {
      if (!t || typeof t.ticket !== "string" || !t.ticket) throw new Error("no ticket");
      return t.ticket;
    });
  }
  function renderWho() {
    var signedIn = authState === "in";
    $("on-who").textContent = signedIn ? "以「" + user.name + "」上場"
      : authState === "out" ? "線上對戰要先在遊戲大廳登入，對電腦不用登入"
      : authState === "error" ? "連不上遊戲大廳，暫時不能線上對戰" : "確認登入中…";
    $("on-login").classList.toggle("hidden", authState !== "out");
    $("on-create").classList.toggle("hidden", !signedIn);
    $("on-join-row").classList.toggle("hidden", !signedIn);
  }
  $("on-login").addEventListener("click", function () {
    if (lobbySdk) location.href = lobbySdk.loginUrl(location.href);
  });
  function status(text) { $("on-status").textContent = text || ""; }

  // ---------- screens ----------
  function open(roomCode) {
    wr.mode = "online";
    wr.phase = "online";
    $("on-code").value = roomCode ? String(roomCode).toUpperCase() : "";
    status("");
    renderWho();
    ui().show(["online"]);
    if (roomCode) authReady.then(function () { if (authState === "in") join($("on-code").value); });
  }
  function toMenu() {
    wr.mode = "solo";
    wr.phase = "select";
    ui().send("NetEnd");
    ui().show(["select"]);
  }

  $("on-create").addEventListener("click", create);
  $("on-join").addEventListener("click", function () { join($("on-code").value.trim().toUpperCase()); });
  $("on-back").addEventListener("click", toMenu);
  $("room-leave").addEventListener("click", leave);
  $("room-ready").addEventListener("click", function () { send({ t: "ready", ready: !ready }); });
  $("room-cards").addEventListener("click", function (e) {
    var b = e.target.closest(".card");
    if (!b || ready) return;
    ui().pick.me = b.dataset.id;
    send({ t: "pick", character: b.dataset.id });
    markCards();
  });
  $("offline-menu").addEventListener("click", leave);

  function create() {
    if (authState !== "in") return;
    status("建立房間中…");
    ticket()
      .then(function (t) {
        return fetch("api/rooms", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ticket: t }) });
      })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) throw new Error(j.error || ERRORS.network);
          return j;
        });
      })
      .then(function (j) { created = true; connect(j.code); })
      .catch(function (e) { status(e && e.message && e.message !== "no ticket" ? e.message : ERRORS.network); });
  }
  function join(c) {
    if (authState !== "in") return;
    if (!CODE_RE.test(c)) { status("房號是 4 碼英數字"); return; }
    created = false;
    connect(c);
  }

  // ---------- socket ----------
  function connect(c) {
    close();
    code = c; leaving = false; matchOn = false; ready = false; lobby = null;
    status("連線中…");
    var url = (location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/api/rooms/" + c + "/ws";
    var sock = ws = new WebSocket(url);
    var welcomed = false;
    // Each connection spends a fresh one-time ticket.
    var pending = ticket();
    sock.onopen = function () {
      pending.then(function (t) {
        if (sock !== ws) return;
        sock.send(JSON.stringify({ t: "hello", ticket: t }));
        pingTimer = setInterval(ping, PING_MS);
        ping();
      }, function () { if (sock === ws) { status("取不到登入票證，請重新登入"); leaving = true; close(); } });
    };
    sock.onmessage = function (ev) {
      if (sock !== ws) return;
      var m;
      try { m = JSON.parse(ev.data); } catch (e) { console.error("WallRally bad server message", e); return; }
      if (m.t === "welcome") welcomed = true;
      onMessage(m);
    };
    sock.onclose = function (ev) {
      if (sock !== ws) return;
      clearInterval(pingTimer);
      ws = null;
      if (leaving) return;
      if (!welcomed) { status(ev.reason || ERRORS.notfound); ui().show(["online"]); wr.phase = "online"; return; }
      showOffline("連線中斷");
    };
  }
  function close() {
    clearInterval(pingTimer);
    if (ws) { var s = ws; ws = null; try { s.close(); } catch (e) { /* already closed */ } }
  }
  function send(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }
  function ping() { send({ t: "ping", c: performance.now() }); }
  function leave() { leaving = true; close(); toMenu(); }

  // ---------- server messages ----------
  function onMessage(m) {
    switch (m.t) {
      case "welcome":
        seat = m.seat; code = m.code;
        wr.online = { seat: seat, code: code };
        if (created) send({ t: "config", bestOf: 1 });
        send({ t: "pick", character: ui().pick.me });
        if (!matchOn) showRoom();
        if (auto) send({ t: "ready", ready: true });
        break;
      case "lobby": onLobby(m); break;
      case "start": onStart(m); break;
      case "state": ui().send("NetState", JSON.stringify(m)); break;
      case "peer":
        if (m.seat !== seat && !m.connected && matchOn) showOffline("對手離線");
        if (m.seat !== seat && m.connected) $("offline").classList.add("hidden");
        break;
      case "result": wr.serverResult = m; break;
      case "pong":
        var d = performance.now() - m.c;
        rtt = rtt ? rtt * 0.7 + d * 0.3 : d;
        wr.rtt = Math.round(rtt);
        $("hud-rtt").textContent = "延遲 " + Math.round(rtt) + " ms";
        break;
      case "error":
        status(ERRORS[m.code] || ("錯誤：" + m.code));
        leaving = true; close();
        wr.phase = "online"; ui().show(["online"]);
        break;
    }
  }

  function onLobby(m) {
    lobby = m;
    host = m.host === seat;
    var me = m.seats[seat];
    ready = !!(me && me.ready);
    if (m.phase === "lobby" && (wr.phase === "result" || wr.phase === "room" || wr.phase === "online")) {
      matchOn = false;
      showRoom();
    }
    renderRoom();
  }

  function onStart(m) {
    var r = ui();
    var chars = m.characters;
    var opp = lobby && lobby.seats[1 - seat];
    var mine = lobby && lobby.seats[seat];
    if (matchOn && wr.phase === "play") { r.send("NetReset"); return; }
    matchOn = true;
    $("offline").classList.add("hidden");
    r.resetMatchState();
    wr.serverResult = null;
    r.send("NetStart", [seat, chars[0], chars[1], auto ? 1 : 0].join(","));
    var meC = r.byId(chars[seat]), themC = r.byId(chars[1 - seat]);
    r.fillVersus(meC, themC, (mine && mine.name) || meC.name, (opp && opp.name) || themC.name);
    var introMs = (m.intro / 60) * 1000;
    var gap = Math.min(700, introMs / 5);
    r.countdown(Math.max(0, introMs - 3 * gap), gap, function () {});
  }

  function showRoom() {
    wr.phase = "room";
    $("room-code").textContent = code;
    var roster = ui().roster();
    $("room-cards").innerHTML = roster.map(function (c) {
      return "<button class='card' data-id='" + c.id + "' style='--c:" + c.color + "'>" +
        "<img src='" + ui().portrait(c.id) + "' alt=''><div class='nm'>" + c.name + "</div><div class='st'>" + c.style + "</div>" +
        "<div class='stats'>" + ui().statRows(c.stats) + "</div></button>";
    }).join("");
    markCards();
    renderRoom();
    ui().show(["room"]);
  }
  function markCards() {
    Array.prototype.forEach.call($("room-cards").children, function (b) {
      b.classList.toggle("on", b.dataset.id === ui().pick.me);
      b.disabled = ready;
    });
  }
  function renderRoom() {
    if (!lobby) return;
    var html = [0, 1].map(function (i) {
      var s = lobby.seats[i];
      if (!s) return "<div class='seat empty'>等待對手加入…</div>";
      var c = ui().byId(s.character);
      return "<div class='seat" + (i === seat ? " mine" : "") + "' style='--c:" + c.color + "'>" +
        "<img src='" + ui().portrait(c.id) + "' alt=''><div><div class='nm'>" + escapeHtml(s.name) + (i === seat ? "（你）" : "") + "</div>" +
        "<div class='st'>" + c.name + "・" + c.style + "</div></div>" +
        "<div class='rd" + (s.ready ? " on" : "") + "'>" + (!s.connected ? "離線" : s.ready ? "已準備" : "選角中") + "</div></div>";
    }).join("");
    $("room-seats").innerHTML = html;
    $("room-ready").textContent = ready ? "取消準備" : "準備";
    $("room-ready").classList.toggle("primary", !ready);
    markCards();
  }
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (ch) { return "&#" + ch.charCodeAt(0) + ";"; });
  }

  function showOffline(text) {
    $("offline-text").textContent = text;
    $("offline").classList.remove("hidden");
    wr.offline = text;
  }

  window.__wrNet = {
    open: open,
    leave: leave,
    rematch: function () { send({ t: "rematch" }); $("again").textContent = "等對手…"; },
    input: function (m) { send({ t: "input", seq: m.seq, bits: m.bits }); }
  };
})();
