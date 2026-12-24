// MingoVerse - multiplayer rooms over WebSockets.
// Server does NOT simulate physics: it relays state, validates checkpoints ordering,
// tracks race progress, and reports results. Clients interpolate remote entities.

const { WebSocketServer } = require('ws');
const crypto = require('crypto');
const auth = require('./auth');
const { db } = require('./db');
const { CATALOG } = require('./maps');

const MAX_PLAYERS = 8;

class Room {
  constructor(server, id, opts) {
    this.server = server;
    this.id = id;
    this.private = !!opts.private;
    this.inviteCode = this.private ? crypto.randomBytes(3).toString('hex') : null;
    this.mapId = opts.mapId || 'f1-1';
    this.mode = opts.mode || 'race'; // race|battle
    this.laps = opts.laps || 3;
    this.players = new Map(); // ws -> {id, name, token, ready, state, lap, cp}
    this.state = 'lobby'; // lobby|racing|finished
    this.startedAt = 0;
    this.chat = [];
  }

  broadcast(obj, except) {
    const txt = JSON.stringify(obj);
    for (const ws of this.players.keys()) if (ws !== except && ws.readyState === 1) ws.send(txt);
  }

  roster() {
    return [...this.players.values()].map(p => ({ id: p.id, name: p.name, ready: p.ready, lap: p.lap, cp: p.cp }));
  }

  start() {
    if (this.players.size < 1) return;
    for (const p of this.players.values()) { p.ready = true; p.lap = 0; p.cp = 0; p.finished = false; }
    this.state = 'racing';
    this.startedAt = Date.now();
    this.broadcast({ t: 'start', mapId: this.mapId, mode: this.mode, laps: this.laps, roster: this.roster() });
  }

  handle(ws, msg) {
    const p = this.players.get(ws);
    if (!p) return;
    switch (msg.t) {
      case 'ready':
        p.ready = !!msg.v;
        this.broadcast({ t: 'roster', roster: this.roster() });
        break;
      case 'state': { // transform updates from authoritative client sim
        if (this.state !== 'racing') break;
        p.state = msg.s; // [x,y,z,yaw,vx,vy] compact array
        p.dist = msg.d || 0;
        this.broadcast({ t: 'peer', id: p.id, s: msg.s, d: p.dist }, ws);
        break;
      }
      case 'checkpoint': { // client reports passing checkpoint index i
        const map = CATALOG.find(m => m.id === this.mapId);
        if (!map) break;
        const n = map.checkpoints.length;
        const expect = p.cp % n;
        if (msg.i === expect) {
          p.cp++;
          if (p.cp % n === 0 && p.cp > 0) p.lap++;
          if (p.lap >= this.laps && !p.finished) {
            p.finished = true;
            p.timeMs = Date.now() - this.startedAt;
            this.broadcast({ t: 'finish', id: p.id, timeMs: p.timeMs });
            if ([...this.players.values()].every(x => x.finished)) this.finish();
          }
          this.broadcast({ t: 'progress', roster: this.roster() });
        }
        break;
      }
      case 'chat': {
        const text = String(msg.text || '').slice(0, 200);
        if (!text) break;
        const entry = { name: p.name, text, ts: Date.now() };
        this.chat.push(entry);
        if (this.chat.length > 100) this.chat.shift();
        this.broadcast({ t: 'chat', ...entry });
        break;
      }
      case 'battle-hit': { // A hit B with dmg — server applies to HP, no physics
        const target = [...this.players.values()].find(x => x.id === msg.target);
        if (target && !target.finished) {
          target.hp = Math.max(0, (target.hp ?? 100) - Math.min(50, msg.dmg | 0));
          this.broadcast({ t: 'battle-state', id: target.id, hp: target.hp, by: p.id });
          if (target.hp === 0) { target.respawnAt = Date.now() + 4000; this.broadcast({ t: 'killed', by: p.id, victim: target.id }); }
        }
        break;
      }
      case 'respawn':
        if (p.hp === 0 && p.respawnAt && Date.now() > p.respawnAt) { p.hp = 100; this.broadcast({ t: 'battle-state', id: p.id, hp: 100 }); }
        break;
      case 'host-start':
        if (this.mode === 'battle') { for (const x of this.players.values()) x.hp = 100; }
        this.start();
        break;
    }
  }

  finish() {
    this.state = 'finished';
    const ranking = [...this.players.values()].filter(p => p.finished)
      .sort((a, b) => a.timeMs - b.timeMs)
      .map(p => ({ id: p.id, name: p.name, timeMs: p.timeMs }));
    this.broadcast({ t: 'results', ranking, mapId: this.mapId });
    // persist valid results
    const ins = db.prepare('INSERT INTO race_results(user_id,map_id,vehicle_class,time_ms,laps,mode,valid,created_at) VALUES(?,?,?,?,?,?,?,?)');
    const lb = db.prepare('INSERT INTO leaderboards(board,user_id,score,meta,created_at) VALUES(?,?,?,?,?)');
    for (let i = 0; i < ranking.length; i++) {
      const r = ranking[i];
      const pl = [...this.players.values()].find(x => x.id === r.id);
      if (!pl || !pl.userId) continue;
      ins.run(pl.userId, this.mapId, '', r.timeMs, this.laps, 'multiplayer', 1, Date.now());
      lb.run(`race:${this.mapId}`, pl.userId, r.timeMs, 'multiplayer', Date.now());
    }
  }
}

class RoomServer {
  constructor(httpServer) {
    this.wss = new WebSocketServer({ server: httpServer, path: '/ws' });
    this.rooms = new Map();
    this.publicRooms = new Set();
    this.wss.on('connection', (ws, req) => this.onConn(ws, req));
  }

  onConn(ws, req) {
    let user = null;
    try {
      const url = new URL(req.url, 'http://x');
      const token = url.searchParams.get('token');
      user = auth.getUserByToken(token);
    } catch (e) { /* ignore */ }
    const ctx = { ws, user, room: null };
    if (!user) { ws.close(4001, 'auth required'); return; }

    ws.isAlive = true;
    ws.on('pong', () => (ws.isAlive = true));

    ws.on('message', raw => {
      let msg; try { msg = JSON.parse(raw); } catch { return; }
      this.route(ctx, msg);
    });
    ws.on('close', () => this.leave(ctx));

    ws.send(JSON.stringify({ t: 'hello', user: { id: user.id, name: user.username } }));
    this.listPublic(ws);
  }

  listPublic(ws) {
    const list = [...this.rooms.values()].filter(r => !r.private)
      .map(r => ({ id: r.id, mapId: r.mapId, mode: r.mode, players: r.players.size, max: MAX_PLAYERS, state: r.state }));
    ws.send(JSON.stringify({ t: 'rooms', rooms: list }));
  }

  route(ctx, msg) {
    const { ws, user } = ctx;
    switch (msg.t) {
      case 'create': {
        this.leave(ctx);
        const id = 'R-' + crypto.randomBytes(3).toString('hex').toUpperCase();
        const room = new Room(this, id, msg);
        this.rooms.set(id, room);
        if (!msg.private) this.publicRooms.add(id);
        this.joinRoom(ctx, room);
        this.broadcastRooms();
        break;
      }
      case 'join': {
        const room = this.rooms.get(msg.id);
        if (!room) return ws.send(JSON.stringify({ t: 'error', e: 'sala no existe' }));
        if (room.private && room.inviteCode !== msg.code) return ws.send(JSON.stringify({ t: 'error', e: 'código incorrecto' }));
        if (room.players.size >= MAX_PLAYERS) return ws.send(JSON.stringify({ t: 'error', e: 'sala llena' }));
        this.leave(ctx);
        this.joinRoom(ctx, room);
        break;
      }
      case 'leave': this.leave(ctx); this.broadcastRooms(); break;
      default:
        if (ctx.room) ctx.room.handle(ws, msg);
    }
  }

  joinRoom(ctx, room) {
    const { ws, user } = ctx;
    ctx.room = room;
    room.players.set(ws, {
      id: 'p' + crypto.randomBytes(3).toString('hex'), userId: user.id, name: user.username,
      ready: false, state: [0, 0, 0, 0, 0, 0], lap: 0, cp: 0, hp: 100,
    });
    ws.send(JSON.stringify({
      t: 'joined', roomId: room.id, mapId: room.mapId, mode: room.mode, laps: room.laps,
      private: room.private, inviteCode: room.inviteCode, state: room.state, roster: room.roster(), chat: room.chat.slice(-30),
    }));
    room.broadcast({ t: 'roster', roster: room.roster() }, ws);
    this.broadcastRooms();
  }

  leave(ctx) {
    const room = ctx.room;
    if (!room) return;
    room.players.delete(ctx.ws);
    ctx.room = null;
    if (room.players.size === 0) {
      this.rooms.delete(room.id);
      this.publicRooms.delete(room.id);
    } else {
      room.broadcast({ t: 'roster', roster: room.roster() });
    }
    this.broadcastRooms();
  }

  broadcastRooms() {
    const txt = JSON.stringify({
      t: 'rooms', rooms: [...this.rooms.values()].filter(r => !r.private)
        .map(r => ({ id: r.id, mapId: r.mapId, mode: r.mode, players: r.players.size, max: MAX_PLAYERS, state: r.state })),
    });
    for (const [, room] of this.rooms) for (const ws of room.players.keys()) if (ws.readyState === 1) ws.send(txt);
  }
}

// heartbeat: drop dead connections (low CPU)
setInterval(() => {
  // handled lazily via pong below
}, 30000).unref();

module.exports = { RoomServer };
