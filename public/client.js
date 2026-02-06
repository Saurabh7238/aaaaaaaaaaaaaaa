(function () {
  "use strict";

  var url = window.location.origin;
  if (url === "null" || url === "file://" || !url) url = "http://localhost:3000";

  var socket = io(url, { transports: ["polling", "websocket"] });

  var $ = function (id) { return document.getElementById(id); };
  var status = $("status");
  var toasts = $("toasts");
  var nameEl = $("name");
  var roomEl = $("room");
  var createBtn = $("create");
  var joinBtn = $("join");
  var shareRow = $("shareRow");
  var linkEl = $("link");
  var copyBtn = $("copy");
  var roomErr = $("roomErr");
  var roomLabel = $("roomLabel");
  var peopleLabel = $("peopleLabel");
  var peopleList = $("peopleList");
  var questionEl = $("question");
  var answerEl = $("answer");
  var durEl = $("dur");
  var startPuzzleBtn = $("startPuzzle");
  var resetPuzzleBtn = $("resetPuzzle");
  var activeQ = $("activeQ");
  var timeLeft = $("timeLeft");
  var timeBar = $("timeBar");
  var myAnswerEl = $("myAnswer");
  var sendBtn = $("send");
  var answerResult = $("answerResult");
  var answerErr = $("answerErr");
  var localV = $("localV");
  var remoteV = $("remoteV");
  var startCamBtn = $("startCam");
  var callBtn = $("call");
  var hangupBtn = $("hangup");
  var videoErr = $("videoErr");

  var currentRoom = null;
  var roomUsers = [];
  var puzzle = null;
  var serverNow = 0;
  var timerId = null;
  var lastUrl = "";
  var localStream = null;
  var peer = null;
  var otherId = null;

  function setStatus(msg, ok) {
    if (status) {
      status.textContent = msg;
      status.className = ok === true ? "ok" : ok === false ? "bad" : "";
    }
  }

  function toast(msg, type) {
    if (!toasts) return;
    var d = document.createElement("div");
    d.className = "toast " + (type || "info");
    d.textContent = msg;
    toasts.appendChild(d);
    setTimeout(function () { d.remove(); }, 2500);
  }

  function setErr(el, msg) {
    if (el) el.textContent = msg || "";
  }

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function otherSocketId() {
    var me = socket.id;
    for (var i = 0; i < roomUsers.length; i++) {
      if (roomUsers[i].socketId !== me) return roomUsers[i].socketId;
    }
    return null;
  }

  function randomId() {
    return "room-" + Math.random().toString(36).slice(2, 6) + "-" + Math.random().toString(36).slice(2, 6);
  }

  function joinRoom(roomId) {
    setErr(roomErr, "");
    if (!socket.connected) {
      setErr(roomErr, "Not connected. Open http://localhost:3000 and run: npm start");
      return;
    }
    if (!roomId) {
      setErr(roomErr, "Enter room ID.");
      return;
    }
    var name = (nameEl && nameEl.value) ? nameEl.value.trim() : "Guest";
    socket.emit("room:join", { roomId: roomId.trim(), name: name || "Guest" });
    lastUrl = url + "/?room=" + encodeURIComponent(roomId.trim());
    if (shareRow) shareRow.classList.remove("hidden");
    if (linkEl) linkEl.value = lastUrl;
    toast("Joining " + roomId, "info");
  }

  function render(s) {
    currentRoom = s.roomId;
    roomUsers = s.users || [];
    puzzle = s.puzzle || null;
    serverNow = s.serverNowMs || Date.now();

    if (roomLabel) roomLabel.textContent = currentRoom || "—";
    if (peopleLabel) peopleLabel.textContent = roomUsers.length + "/2";
    if (peopleList) {
      peopleList.innerHTML = "";
      roomUsers.forEach(function (u) {
        var d = document.createElement("div");
        d.className = "person";
        d.innerHTML = "<b>" + esc(u.name) + "</b> " + (u.socketId === socket.id ? "(you)" : "");
        peopleList.appendChild(d);
      });
    }
    otherId = otherSocketId();
    if (callBtn) callBtn.disabled = !(localStream && otherId);

    if (!puzzle) {
      if (activeQ) activeQ.textContent = "No puzzle";
      if (timeLeft) timeLeft.textContent = "—";
      if (timeBar) timeBar.style.width = "0%";
      if (sendBtn) sendBtn.disabled = true;
      if (timerId) clearInterval(timerId);
      timerId = null;
    } else {
      if (activeQ) activeQ.textContent = puzzle.question;
      if (sendBtn) sendBtn.disabled = false;
      (function tick() {
        if (!puzzle) return;
        var now = Date.now();
        var offset = serverNow - now;
        var serverTime = now + offset;
        var elapsed = (serverTime - puzzle.startedAtMs) / 1000;
        var left = puzzle.durationSec - elapsed;
        if (timeLeft) timeLeft.textContent = Math.max(0, Math.floor(left / 60)) + ":" + String(Math.max(0, Math.floor(left % 60))).padStart(2, "0");
        if (timeBar) timeBar.style.width = Math.max(0, Math.min(100, (left / puzzle.durationSec) * 100)) + "%";
        if (left <= 0) {
          if (timerId) clearInterval(timerId);
          timerId = null;
          return;
        }
      })();
      if (!timerId) timerId = setInterval(function () {
        if (!puzzle) return;
        var now = Date.now();
        var offset = serverNow - now;
        var serverTime = now + offset;
        var elapsed = (serverTime - puzzle.startedAtMs) / 1000;
        var left = puzzle.durationSec - elapsed;
        if (timeLeft) timeLeft.textContent = Math.max(0, Math.floor(left / 60)) + ":" + String(Math.max(0, Math.floor(left % 60))).padStart(2, "0");
        if (timeBar) timeBar.style.width = Math.max(0, Math.min(100, (left / puzzle.durationSec) * 100)) + "%";
        if (left <= 0) {
          clearInterval(timerId);
          timerId = null;
        }
      }, 300);
    }

    var last = s.lastAnswer;
    if (!last) {
      if (answerResult) answerResult.textContent = "";
    } else {
      if (answerResult) answerResult.innerHTML = (last.correct ? "<b>Correct!</b> " : "<b>Wrong.</b> ") + esc(last.from.name) + ": \"" + esc(last.answer) + "\"";
      toast(last.correct ? "Correct!" : "Wrong answer.", last.correct ? "ok" : "bad");
    }
  }

  socket.on("connect", function () {
    setStatus("Connected", true);
    createBtn.disabled = false;
    joinBtn.disabled = false;
    toast("Connected");
    var room = new URLSearchParams(location.search).get("room");
    if (room) {
      if (roomEl) roomEl.value = room;
      joinRoom(room);
    }
  });

  socket.on("disconnect", function () {
    setStatus("Disconnected — refresh when server is running", false);
    createBtn.disabled = true;
    joinBtn.disabled = true;
  });

  socket.on("room:update", render);
  socket.on("room:full", function (d) { setErr(roomErr, d.message || "Room full"); });
  socket.on("room:error", function (d) { setErr(roomErr, d.message || "Error"); });
  socket.on("puzzle:error", function (d) { setErr(roomErr, d.message || "Puzzle error"); });
  socket.on("answer:error", function (d) { setErr(answerErr, d.message || "Answer error"); });

  createBtn.onclick = function () {
    var rid = randomId();
    if (roomEl) roomEl.value = rid;
    joinRoom(rid);
  };

  joinBtn.onclick = function () {
    joinRoom(roomEl ? roomEl.value.trim() : "");
  };

  copyBtn.onclick = function () {
    if (!lastUrl) return;
    navigator.clipboard.writeText(lastUrl).then(function () {
      toast("Link copied");
    }).catch(function () {
      toast("Copy failed");
    });
  };

  startPuzzleBtn.onclick = function () {
    setErr(roomErr, "");
    if (!currentRoom) { setErr(roomErr, "Join a room first."); return; }
    socket.emit("puzzle:set", {
      question: questionEl ? questionEl.value : "",
      answer: answerEl ? answerEl.value : "",
      durationSec: durEl ? durEl.value : 90
    });
    toast("Puzzle started");
  };

  resetPuzzleBtn.onclick = function () {
    setErr(roomErr, "");
    if (!currentRoom) { setErr(roomErr, "Join a room first."); return; }
    socket.emit("puzzle:reset");
    toast("Puzzle reset");
  };

  sendBtn.onclick = function () {
    setErr(answerErr, "");
    if (!currentRoom) { setErr(answerErr, "Join a room first."); return; }
    socket.emit("answer:submit", { answer: myAnswerEl ? myAnswerEl.value : "" });
  };

  function startCamera() {
    setErr(videoErr, "");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErr(videoErr, "Camera needs HTTPS or localhost.");
      return Promise.reject(new Error("No media"));
    }
    startCamBtn.disabled = true;
    startCamBtn.textContent = "Starting…";
    return navigator.mediaDevices.getUserMedia({ video: true, audio: true })
      .then(function (stream) {
        localStream = stream;
        localV.srcObject = stream;
        startCamBtn.textContent = "Camera on";
        callBtn.disabled = !(localStream && otherId);
      })
      .catch(function (e) {
        setErr(videoErr, e.name === "NotAllowedError" ? "Allow camera permission" : (e.message || "Camera error"));
        startCamBtn.textContent = "Start Camera";
        throw e;
      })
      .finally(function () {
        startCamBtn.disabled = false;
      });
  }

  function ensurePeer() {
    if (peer) return peer;
    peer = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
    peer.onicecandidate = function (e) {
      if (e.candidate && otherId) socket.emit("rtc:signal", { to: otherId, data: { type: "ice", candidate: e.candidate } });
    };
    peer.ontrack = function (e) {
      remoteV.srcObject = e.streams[0];
    };
    if (localStream) localStream.getTracks().forEach(function (t) { peer.addTrack(t, localStream); });
    return peer;
  }

  function doCall() {
    setErr(videoErr, "");
    if (!currentRoom) { setErr(videoErr, "Join a room first."); return; }
    otherId = otherSocketId();
    if (!otherId) { setErr(videoErr, "Wait for other person to join."); return; }
    if (!localStream) { setErr(videoErr, "Start camera first."); return; }
    var pc = ensurePeer();
    pc.createOffer().then(function (offer) {
      return pc.setLocalDescription(offer);
    }).then(function () {
      socket.emit("rtc:signal", { to: otherId, data: { type: "offer", sdp: pc.localDescription.sdp } });
      callBtn.disabled = true;
      hangupBtn.disabled = false;
    }).catch(function (e) {
      setErr(videoErr, e.message || "Call failed");
    });
  }

  function doHangup() {
    setErr(videoErr, "");
    if (peer) { peer.close(); peer = null; }
    if (localStream) { localStream.getTracks().forEach(function (t) { t.stop(); }); localStream = null; }
    localV.srcObject = null;
    remoteV.srcObject = null;
    callBtn.disabled = true;
    hangupBtn.disabled = true;
    if (otherId) socket.emit("rtc:signal", { to: otherId, data: { type: "hangup" } });
    startCamBtn.textContent = "Start Camera";
    toast("Call ended");
  }

  socket.on("rtc:signal", function (msg) {
    var from = msg.from;
    var data = msg.data;
    if (!data || !data.type) return;
    otherId = from;
    if (data.type === "hangup") {
      doHangup();
      return;
    }
    if (data.type === "offer") {
      var p = localStream ? Promise.resolve() : startCamera();
      p.then(function () {
        var pc = ensurePeer();
        return pc.setRemoteDescription({ type: "offer", sdp: data.sdp });
      }).then(function () {
        return peer.createAnswer();
      }).then(function (answer) {
        return peer.setLocalDescription(answer);
      }).then(function () {
        socket.emit("rtc:signal", { to: from, data: { type: "answer", sdp: peer.localDescription.sdp } });
        callBtn.disabled = true;
        hangupBtn.disabled = false;
      }).catch(function (e) {
        setErr(videoErr, e && e.message ? e.message : "Offer failed");
      });
    } else if (data.type === "answer") {
      ensurePeer();
      peer.setRemoteDescription({ type: "answer", sdp: data.sdp }).then(function () {
        callBtn.disabled = true;
        hangupBtn.disabled = false;
      }).catch(function (e) {
        setErr(videoErr, e.message || "Answer failed");
      });
    } else if (data.type === "ice" && data.candidate) {
      ensurePeer();
      peer.addIceCandidate(data.candidate).catch(function () {});
    }
  });

  startCamBtn.onclick = startCamera;
  callBtn.onclick = doCall;
  hangupBtn.onclick = doHangup;

  createBtn.disabled = true;
  joinBtn.disabled = true;
  sendBtn.disabled = true;
  hangupBtn.disabled = true;
})();
