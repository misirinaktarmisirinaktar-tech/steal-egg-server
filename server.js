// Steal an Egg: Night Nests — multiplayer room server.
// Deploy separately (for example, Render). Paste the deployed URL into
// the game's Settings > Multiplayer server URL.
const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const cors = require("cors");

const PORT = process.env.PORT || 10000;
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || "*";
const MAX_PLAYERS_PER_ROOM = 8;
const MAX_ROOMS = 100;
const TICK_RATE_MS = 50;
const MAX_COORD = 10000;
const rooms = new Map();

const app = express();
app.use(cors({ origin: ALLOWED_ORIGIN === "*" ? true : ALLOWED_ORIGIN.split(",").map(x => x.trim()) }));
app.get("/", (_req, res) => res.json({ name: "Steal an Egg: Night Nests", status: "online" }));
app.get("/health", (_req, res) => res.status(200).json({ ok: true, rooms: rooms.size }));

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: ALLOWED_ORIGIN === "*" ? "*" : ALLOWED_ORIGIN.split(",").map(x => x.trim()), methods: ["GET", "POST"] },
  maxHttpBufferSize: 10000
});

function cleanName(value) {
  if (typeof value !== "string") return "Player";
  const name = value.replace(/[<>]/g, "").replace(/[\x00-\x1f]/g, "").trim().slice(0, 18);
  return name || "Player";
}
function cleanRoomId(value) {
  if (typeof value !== "string") return null;
  const id = value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
  return id.length >= 4 ? id : null;
}
function snapshot(room) {
  return {
    id: room.id,
    phase: room.phase,
    eggOwner: room.eggOwner,
    players: [...room.players.values()].map(p => ({
      id: p.id, name: p.name, x: p.x, y: p.y, z: p.z,
      rotation: p.rotation, score: p.score, carryingEgg: p.carryingEgg
    }))
  };
}
function broadcast(room) {
  io.to(room.id).emit("room:state", snapshot(room));
}
function leaveRoom(socket) {
  const roomId = socket.data.roomId;
  if (!roomId) return;
  const room = rooms.get(roomId);
  socket.leave(roomId);
  socket.data.roomId = null;
  if (!room) return;
  room.players.delete(socket.id);
  if (room.eggOwner === socket.id) room.eggOwner = null;
  if (room.players.size === 0) rooms.delete(roomId);
  else broadcast(room);
}
function makeRoom(id) {
  return { id, phase: "day", eggOwner: null, players: new Map(), lastPhaseChange: Date.now() };
}
function validNumber(n) {
  return typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= MAX_COORD;
}

io.on("connection", socket => {
  socket.data.lastMoveAt = 0;

  socket.on("room:join", (payload = {}, ack = () => {}) => {
    leaveRoom(socket);
    const id = cleanRoomId(payload.roomId) || Math.random().toString(36).slice(2, 8).toUpperCase();
    let room = rooms.get(id);
    if (!room) {
      if (rooms.size >= MAX_ROOMS) return ack({ ok: false, error: "Server is busy. Try again later." });
      room = makeRoom(id);
      rooms.set(id, room);
    }
    if (room.players.size >= MAX_PLAYERS_PER_ROOM) return ack({ ok: false, error: "Room is full." });

    const player = {
      id: socket.id, name: cleanName(payload.name),
      x: 0, y: 0, z: 0, rotation: 0, score: 0, carryingEgg: false
    };
    room.players.set(socket.id, player);
    socket.join(id);
    socket.data.roomId = id;
    ack({ ok: true, room: snapshot(room), playerId: socket.id });
    broadcast(room);
  });

  socket.on("player:move", (payload = {}) => {
    const room = rooms.get(socket.data.roomId);
    if (!room) return;
    const now = Date.now();
    if (now - socket.data.lastMoveAt < 40) return;
    socket.data.lastMoveAt = now;
    const p = room.players.get(socket.id);
    if (!p) return;
    if (validNumber(payload.x)) p.x = payload.x;
    if (validNumber(payload.y)) p.y = payload.y;
    if (validNumber(payload.z)) p.z = payload.z;
    if (validNumber(payload.rotation)) p.rotation = payload.rotation;
    socket.to(room.id).emit("player:moved", {
      id: p.id, x: p.x, y: p.y, z: p.z, rotation: p.rotation
    });
  });

  socket.on("egg:take", (_payload, ack = () => {}) => {
    const room = rooms.get(socket.data.roomId);
    if (!room) return ack({ ok: false, error: "Join a room first." });
    if (room.phase !== "day") return ack({ ok: false, error: "Eggs can only be taken during the day." });
    if (room.eggOwner && room.eggOwner !== socket.id) return ack({ ok: false, error: "Another player has the egg." });
    const p = room.players.get(socket.id);
    if (!p) return ack({ ok: false, error: "Player not found." });
    if (p.carryingEgg) return ack({ ok: false, error: "You already have the egg." });
    room.eggOwner = socket.id;
    p.carryingEgg = true;
    p.score += 1;
    broadcast(room);
    ack({ ok: true, score: p.score });
  });

  socket.on("egg:drop", (_payload, ack = () => {}) => {
    const room = rooms.get(socket.data.roomId);
    if (!room) return ack({ ok: false, error: "Join a room first." });
    if (room.eggOwner !== socket.id) return ack({ ok: false, error: "You do not have the egg." });
    room.eggOwner = null;
    const p = room.players.get(socket.id);
    if (p) p.carryingEgg = false;
    broadcast(room);
    ack({ ok: true });
  });

  socket.on("disconnect", () => leaveRoom(socket));
});

setInterval(() => {
  for (const room of rooms.values()) {
    if (Date.now() - room.lastPhaseChange >= 60000) {
      room.phase = room.phase === "day" ? "night" : "day";
      room.lastPhaseChange = Date.now();
      broadcast(room);
    }
  }
}, TICK_RATE_MS);

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Steal an Egg multiplayer server listening on ${PORT}`);
});
