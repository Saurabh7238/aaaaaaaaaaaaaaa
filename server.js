const path = require("path");
const http = require("http");
const express = require("express");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" } });

const PORT = process.env.PORT || 3000;

app.use(express.static(path.join(__dirname, "public")));

const rooms = new Map();

function getRoom(roomId) {
  if (!rooms.has(roomId)) {
    rooms.set(roomId, { clients: new Map(), puzzle: null, lastAnswer: null });
  }
  return rooms.get(roomId);
}

function snapshot(roomId) {
  const r = rooms.get(roomId);
  if (!r) return null;
  return {
    roomId,
    users: Array.from(r.clients.entries()).map(([id, u]) => ({ socketId: id, name: u.name, joinedAt: u.joinedAt })),
    puzzle: r.puzzle,
    lastAnswer: r.lastAnswer,
    serverNowMs: Date.now()
  };
}

function validRoomId(s) {
  return typeof s === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(s.trim());
}

io.on("connection", (socket) => {
  socket.on("room:join", (data) => {
    const roomId = data?.roomId?.trim();
    const name = (data?.name?.trim() || "Guest").slice(0, 32);
    if (!validRoomId(roomId)) {
      socket.emit("room:error", { message: "Invalid room ID." });
      return;
    }
    const room = getRoom(roomId);
    if (room.clients.size >= 2 && !room.clients.has(socket.id)) {
      socket.emit("room:full", { message: "Room is full." });
      return;
    }
    socket.join(roomId);
    room.clients.set(socket.id, { name, joinedAt: Date.now() });
    socket.data.roomId = roomId;
    socket.data.name = name;
    io.to(roomId).emit("room:update", snapshot(roomId));
  });

  socket.on("puzzle:set", (data) => {
    const rid = socket.data.roomId;
    if (!rid) return;
    const room = getRoom(rid);
    const q = (data?.question || "").trim().slice(0, 400);
    const a = (data?.answer || "").trim().slice(0, 200);
    const dur = Math.floor(Number(data?.durationSec) || 90);
    if (!q || !a || dur < 10 || dur > 3600) {
      socket.emit("puzzle:error", { message: "Need question, answer, and 10–3600 seconds." });
      return;
    }
    room.puzzle = { question: q, answer: a, durationSec: dur, startedAtMs: Date.now(), createdBy: { name: socket.data.name || "Guest" } };
    room.lastAnswer = null;
    io.to(rid).emit("room:update", snapshot(rid));
  });

  socket.on("puzzle:reset", () => {
    const rid = socket.data.roomId;
    if (!rid) return;
    const room = getRoom(rid);
    room.puzzle = null;
    room.lastAnswer = null;
    io.to(rid).emit("room:update", snapshot(rid));
  });

  socket.on("answer:submit", (data) => {
    const rid = socket.data.roomId;
    if (!rid) return;
    const room = getRoom(rid);
    if (!room.puzzle) {
      socket.emit("answer:error", { message: "No puzzle running." });
      return;
    }
    const ans = (data?.answer || "").trim().slice(0, 200);
    if (!ans) {
      socket.emit("answer:error", { message: "Answer required." });
      return;
    }
    const now = Date.now();
    const elapsed = (now - room.puzzle.startedAtMs) / 1000;
    const correct = elapsed <= room.puzzle.durationSec && ans.localeCompare(room.puzzle.answer, undefined, { sensitivity: "accent" }) === 0;
    room.lastAnswer = { from: { name: socket.data.name || "Guest" }, answer: ans, correct, atMs: now };
    io.to(rid).emit("room:update", snapshot(rid));
  });

  socket.on("rtc:signal", (data) => {
    const to = data?.to;
    if (typeof to !== "string" || !data?.data) return;
    io.to(to).emit("rtc:signal", { from: socket.id, data: data.data });
  });

  socket.on("disconnect", () => {
    const rid = socket.data.roomId;
    if (!rid) return;
    const room = rooms.get(rid);
    if (!room) return;
    room.clients.delete(socket.id);
    if (room.clients.size === 0) {
      rooms.delete(rid);
      return;
    }
    io.to(rid).emit("room:update", snapshot(rid));
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("Server running at http://localhost:" + PORT);
});
