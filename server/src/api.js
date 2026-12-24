// MingoVerse - HTTP API: auth, saves (multi-device sync), catalog, stats, leaderboards,
// friends, events, custom maps (editor), healthcheck.
const express = require('express');
const crypto = require('crypto');
const { db } = require('./db');
const auth = require('./auth');
const { CATALOG, THEMES } = require('./maps');
const content = require('./content');

const router = express.Router();
router.use(express.json({ limit: '2mb' }));

function userFrom(req) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  return auth.getUserByToken(token);
}

function requireAuth(req, res, next) {
  const u = userFrom(req);
  if (!u) return res.status(401).json({ error: 'No autenticado' });
  req.user = u;
  next();
}

// ---------- health ----------
router.get('/health', (req, res) => res.json({ ok: true, ts: Date.now() }));

// ---------- auth ----------
router.post('/register', (req, res) => {
  const { username, email, password } = req.body || {};
  try { auth.checkBrute('r:' + (email || '')); } catch (e) { return res.status(e.status).json({ error: e.message }); }
  if (!auth.validUser(username || '')) return res.status(400).json({ error: 'Nombre de usuario inválido (3-20 chars)' });
  if (!auth.validEmail(email || '')) return res.status(400).json({ error: 'Correo inválido' });
  if (!password || password.length < 8) return res.status(400).json({ error: 'Contraseña mínima de 8 caracteres' });
  const exists = db.prepare('SELECT id FROM users WHERE username=? OR email=?').get(username, email);
  if (exists) { auth.registerFail('r:' + email); return res.status(409).json({ error: 'Usuario o correo ya registrado' }); }
  const salt = auth.saltOf();
  const hash = auth.hashPass(password, salt);
  const info = db.prepare('INSERT INTO users(username,email,pass_hash,created_at) VALUES(?,?,?,?)')
    .run(username, email.toLowerCase(), `${salt}:${hash}`, Date.now());
  db.prepare('INSERT INTO stats(user_id) VALUES(?)').run(info.lastInsertRowid);
  // starter save
  const starter = defaultSave(username);
  db.prepare('INSERT INTO saves(user_id,slot,version,updated_at,payload) VALUES(?,?,?,?,?)')
    .run(info.lastInsertRowid, 'profile', 1, Date.now(), JSON.stringify(starter));
  auth.registerOk('r:' + email);
  const token = auth.createSession(info.lastInsertRowid, req.headers['user-agent'] || '');
  res.json({ token, user: { id: info.lastInsertRowid, username, email } });
});

router.post('/login', (req, res) => {
  const { login, password } = req.body || {}; // login = username or email
  const key = 'l:' + (login || '');
  try { auth.checkBrute(key); } catch (e) { return res.status(e.status).json({ error: e.message }); }
  const u = db.prepare('SELECT * FROM users WHERE username=? OR email=?').get(login, String(login || '').toLowerCase());
  if (!u) { auth.registerFail(key); return res.status(401).json({ error: 'Credenciales incorrectas' }); }
  const [salt, hash] = u.pass_hash.split(':');
  if (auth.hashPass(password || '', salt) !== hash) { auth.registerFail(key); return res.status(401).json({ error: 'Credenciales incorrectas' }); }
  auth.registerOk(key);
  const token = auth.createSession(u.id, req.headers['user-agent'] || '');
  res.json({ token, user: { id: u.id, username: u.username, email: u.email } });
});

router.post('/logout', requireAuth, (req, res) => {
  const h = req.headers.authorization || '';
  auth.closeSession(h.slice(7));
  res.json({ ok: true });
});

router.post('/logout-all', requireAuth, (req, res) => {
  const h = req.headers.authorization || '';
  auth.closeOtherSessions(req.user.id, h.slice(7));
  res.json({ ok: true });
});

router.post('/change-password', requireAuth, (req, res) => {
  const { oldPassword, newPassword } = req.body || {};
  if (!newPassword || newPassword.length < 8) return res.status(400).json({ error: 'Nueva contraseña demasiado corta' });
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id);
  const [salt, hash] = u.pass_hash.split(':');
  if (auth.hashPass(oldPassword || '', salt) !== hash) return res.status(401).json({ error: 'Contraseña actual incorrecta' });
  const ns = auth.saltOf();
  db.prepare('UPDATE users SET pass_hash=? WHERE id=?').run(`${ns}:${auth.hashPass(newPassword, ns)}`, u.id);
  auth.closeOtherSessions(u.id, (req.headers.authorization || '').slice(7));
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  const st = db.prepare('SELECT * FROM stats WHERE user_id=?').get(req.user.id);
  res.json({ user: req.user, stats: st });
});

// ---------- saves (persistent, multi-device, conflict-safe) ----------
function defaultSave(username) {
  return {
    name: username, story: { chapter: 'c1', done: [], decisions: {} },
    inventory: { vehicles: ['kart-comet', 'f1-meteor'], weapons: ['w-pulse-pistol'], sabers: ['s-classic'], collectibles: [] },
    garage: { selected: 'kart-comet', paint: '#ff5252', rims: 'a' },
    base: { level: 1, decor: [] }, ship: { level: 1, modules: ['nav'] },
    settings: { quality: 'medium', fps: 60, controls: 'keyboard', assist: 'arcade' },
    playtime_ms: 0,
  };
}

router.get('/save/:slot', requireAuth, (req, res) => {
  const row = db.prepare('SELECT * FROM saves WHERE user_id=? AND slot=?').get(req.user.id, req.params.slot);
  if (!row) return res.json({ slot: req.params.slot, version: 0, payload: null });
  res.json({ slot: row.slot, version: row.version, updated_at: row.updated_at, payload: JSON.parse(row.payload) });
});

router.put('/save/:slot', requireAuth, (req, res) => {
  const slot = req.params.slot;
  const { version, payload } = req.body || {};
  if (!payload || typeof payload !== 'object') return res.status(400).json({ error: 'payload inválido' });
  const cur = db.prepare('SELECT * FROM saves WHERE user_id=? AND slot=?').get(req.user.id, slot);
  const curV = cur ? cur.version : 0;
  if (typeof version === 'number' && version < curV) {
    // conflict: client is stale -> refuse overwrite, return server copy
    return res.status(409).json({ error: 'conflicto', serverVersion: curV, serverPayload: JSON.parse(cur.payload) });
  }
  const newV = curV + 1;
  const now = Date.now();
  const txt = JSON.stringify(payload);
  if (cur) {
    db.prepare('INSERT INTO save_history(user_id,slot,version,updated_at,payload) VALUES(?,?,?,?,?)')
      .run(req.user.id, slot, curV, cur.updated_at, cur.payload);
    db.prepare('UPDATE saves SET version=?, updated_at=?, payload=? WHERE user_id=? AND slot=?')
      .run(newV, now, txt, req.user.id, slot);
  } else {
    db.prepare('INSERT INTO saves(user_id,slot,version,updated_at,payload) VALUES(?,?,?,?,?)')
      .run(req.user.id, slot, newV, now, txt);
  }
  // keep last 20 history rows per user/slot
  db.prepare(`DELETE FROM save_history WHERE user_id=? AND slot=? AND id NOT IN
    (SELECT id FROM save_history WHERE user_id=? AND slot=? ORDER BY version DESC LIMIT 20)`).run(req.user.id, slot, req.user.id, slot);
  res.json({ ok: true, version: newV });
});

router.get('/save-history/:slot', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT version,updated_at FROM save_history WHERE user_id=? AND slot=? ORDER BY version DESC LIMIT 20')
    .all(req.user.id, req.params.slot);
  res.json(rows);
});

// ---------- catalogs ----------
router.get('/themes', (req, res) => res.json(THEMES));
router.get('/vehicles', (req, res) => res.json(content.VEHICLES));
router.get('/weapons', (req, res) => res.json(content.WEAPONS));
router.get('/sabers', (req, res) => res.json(content.SABERS));
router.get('/story', (req, res) => res.json(content.STORY));

router.get('/maps', (req, res) => {
  const { theme, vehicle, difficulty, mode, q, sort, offset = 0, limit = 50 } = req.query;
  let list = CATALOG.map(m => ({
    id: m.id, name: m.name, theme: m.theme, themeName: m.themeName, vehicleClass: m.vehicleClass,
    laps: m.laps, difficulty: m.difficulty, lengthKm: m.lengthKm, durationMin: m.durationMin,
    supports: m.supports, weather: m.weather, seed: m.seed,
  }));
  if (theme) list = list.filter(m => m.theme === theme);
  if (vehicle) list = list.filter(m => m.vehicleClass === vehicle);
  if (difficulty) list = list.filter(m => m.difficulty === +difficulty);
  if (mode) list = list.filter(m => m.supports.includes(mode));
  if (q) { const s = q.toLowerCase(); list = list.filter(m => m.name.toLowerCase().includes(s)); }
  if (sort === 'popular') list.sort((a, b) => a.id.localeCompare(b.id));
  if (sort === 'difficulty') list.sort((a, b) => a.difficulty - b.difficulty);
  const total = list.length;
  res.json({ total, maps: list.slice(+offset, +offset + Math.min(+limit, 200)) });
});

router.get('/map/:id', (req, res) => {
  const m = CATALOG.find(x => x.id === req.params.id);
  if (!m) return res.status(404).json({ error: 'mapa no encontrado' });
  res.json(m);
});

// ---------- race validation & leaderboards ----------
router.post('/result', requireAuth, (req, res) => {
  const { mapId, timeMs, laps, mode, checkpoints, vehicleClass } = req.body || {};
  const map = CATALOG.find(x => x.id === mapId);
  if (!map) return res.status(400).json({ error: 'mapa desconocido' });
  let valid = 1, flags = '';
  // server-side sanity checks (not infallible anti-cheat, just moderation)
  const minTime = map.lengthKm * 60000 / 300; // 300 km/h average max plausible
  if (!(timeMs > 0) || timeMs < minTime * laps) { valid = 0; flags = 'impossible_time'; }
  if (!Array.isArray(checkpoints) || checkpoints.length < map.checkpoints.length * map.laps) { valid = 0; flags = 'missing_checkpoints'; }
  db.prepare('INSERT INTO race_results(user_id,map_id,vehicle_class,time_ms,laps,mode,valid,flags,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(req.user.id, mapId, vehicleClass || '', timeMs, laps, mode || 'solo', valid, flags, Date.now());
  if (valid) {
    const board = `race:${mapId}`;
    db.prepare('INSERT INTO leaderboards(board,user_id,score,meta,created_at) VALUES(?,?,?,?,?)')
      .run(board, req.user.id, timeMs, mode || 'solo', Date.now());
    const xpGain = Math.round(100 + map.difficulty * 40);
    addXp(req.user.id, xpGain);
    res.json({ ok: true, valid: true, xpGain });
  } else {
    res.json({ ok: true, valid: false, flags });
  }
});

function addXp(userId, amount) {
  const st = db.prepare('SELECT * FROM stats WHERE user_id=?').get(userId);
  const xp = st.xp + amount;
  const level = Math.max(1, Math.floor(Math.sqrt(xp / 250)) + 1);
  db.prepare('UPDATE stats SET xp=?, level=?, points=points+? WHERE user_id=?').run(xp, level, amount, userId);
}

router.get('/leaderboard/:board', (req, res) => {
  const rows = db.prepare(`SELECT l.score, l.meta, u.username FROM leaderboards l JOIN users u ON u.id=l.user_id
    WHERE l.board=? ORDER BY l.score ASC LIMIT 50`).all(req.params.board);
  res.json(rows);
});

router.get('/rankings/global', (req, res) => {
  const rows = db.prepare(`SELECT u.username, s.level, s.points, s.wins, s.podiums FROM stats s JOIN users u ON u.id=s.user_id
    ORDER BY s.points DESC LIMIT 50`).all();
  res.json(rows);
});

// ---------- economy: server-authoritative point spending (atomic) ----------
const SPEND_REASONS = {
  upgrade_base: 500, module_ship: 500, paint: 150, rims: 120, accessory: 200, decoration: 100,
};

const spendTx = db.transaction((userId, reason, cost) => {
  const st = db.prepare('SELECT points FROM stats WHERE user_id=?').get(userId);
  if (!st) return { error: 'no_stats' };
  if (st.points < cost) return { error: 'insufficient', points: st.points };
  const balance = st.points - cost;
  db.prepare('UPDATE stats SET points=? WHERE user_id=?').run(balance, userId);
  db.prepare('INSERT INTO transactions(user_id,kind,reason,amount,balance_after,created_at) VALUES(?,?,?,?,?,?)')
    .run(userId, 'spend', reason, cost, balance, Date.now());
  return { ok: true, points: balance };
});

router.post('/spend', requireAuth, (req, res) => {
  const { reason } = req.body || {};
  const cost = SPEND_REASONS[reason];
  if (!cost) return res.status(400).json({ error: 'motivo de gasto desconocido' });
  const r = spendTx(req.user.id, reason, cost);
  if (r.error === 'insufficient') return res.status(402).json({ error: 'Puntos insuficientes', points: r.points });
  if (r.error) return res.status(500).json({ error: 'error interno' });
  res.json({ ok: true, points: r.points, spent: cost });
});

router.get('/transactions', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT kind,reason,amount,balance_after,created_at FROM transactions WHERE user_id=? ORDER BY id DESC LIMIT 50')
    .all(req.user.id);
  res.json(rows);
});

// ---------- friends ----------
router.get('/friends', requireAuth, (req, res) => {
  const rows = db.prepare(`SELECT f.friend_id, f.status, u.username FROM friends f JOIN users u ON u.id=f.friend_id WHERE f.user_id=?`)
    .all(req.user.id);
  res.json(rows);
});

router.post('/friends/add', requireAuth, (req, res) => {
  const target = db.prepare('SELECT id FROM users WHERE username=?').get(req.body.username);
  if (!target) return res.status(404).json({ error: 'usuario no existe' });
  if (target.id === req.user.id) return res.status(400).json({ error: 'no puedes añadirte a ti mismo' });
  db.prepare('INSERT OR IGNORE INTO friends(user_id,friend_id,status) VALUES(?,?,?)').run(req.user.id, target.id, 'pending');
  db.prepare('INSERT OR IGNORE INTO friends(user_id,friend_id,status) VALUES(?,?,?)').run(target.id, req.user.id, 'pending');
  res.json({ ok: true });
});

router.post('/friends/accept', requireAuth, (req, res) => {
  db.prepare('UPDATE friends SET status=? WHERE user_id=? AND friend_id=?').run('accepted', req.user.id, req.body.id);
  db.prepare('UPDATE friends SET status=? WHERE user_id=? AND friend_id=?').run('accepted', req.body.id, req.user.id);
  res.json({ ok: true });
});

router.post('/friends/remove', requireAuth, (req, res) => {
  db.prepare('DELETE FROM friends WHERE user_id=? AND friend_id=?').run(req.user.id, req.body.id);
  db.prepare('DELETE FROM friends WHERE user_id=? AND friend_id=?').run(req.body.id, req.user.id);
  res.json({ ok: true });
});

router.get('/users/search', requireAuth, (req, res) => {
  const q = String(req.query.q || '').slice(0, 30);
  const rows = db.prepare('SELECT id, username FROM users WHERE username LIKE ? LIMIT 20').all(q + '%');
  res.json(rows);
});

// ---------- events & seasons ----------
router.get('/events', (req, res) => {
  const rows = db.prepare('SELECT * FROM events WHERE active=1').all();
  res.json(rows);
});

// seed default events once
(function seedEvents() {
  const n = db.prepare('SELECT COUNT(*) c FROM events').get().c;
  if (n > 0) return;
  const ins = db.prepare('INSERT INTO events(id,kind,title,description,starts_at,rewards,active) VALUES(?,?,?,?,?,?,1)');
  ins.run('ev-sakura', 'anime', 'Festival de los cerezos', 'Carreras nocturnas entre pétalos y misiones románticas en Sakuragaoka.', Date.now(), JSON.stringify(['paint:sakura', 'saber_skin:pink']));
  ins.run('ev-fireworks', 'anime', 'Noche de fuegos artificiales', 'Circuito playero bajo los fuegos del verano.', Date.now(), JSON.stringify(['boat_paint:hanabi']));
  ins.run('ev-gpstars', 'competition', 'GP de las Estrellas', 'Campeonato F1 especial con climatología dinámica.', Date.now(), JSON.stringify(['f1_paint:star']));
  ins.run('seas-1', 'season', 'Temporada 1 · Despertar del Nexo', 'Nuevos mapas, sable giroscopio y challenges semanales.', Date.now(), JSON.stringify(['xp_boost']));
})();

// ---------- custom maps (editor) ----------
router.post('/custom-map', requireAuth, (req, res) => {
  const { id, name, theme, data } = req.body || {};
  if (!name || !theme || !data) return res.status(400).json({ error: 'faltan campos' });
  const mapId = 'user-' + crypto.randomBytes(4).toString('hex');
  // technical validation: must be a loop with >=6 checkpoints and start/finish
  const ok = Array.isArray(data.track) && data.track.length >= 6 && data.checkpoints && data.start;
  db.prepare('INSERT INTO custom_maps(id,author_id,name,theme,data,validated,created_at) VALUES(?,?,?,?,?,?,?)')
    .run(mapId, req.user.id, String(name).slice(0, 60), String(theme), JSON.stringify(data), ok ? 1 : 0, Date.now());
  res.json({ id: mapId, validated: !!ok });
});

router.get('/custom-maps', (req, res) => {
  const rows = db.prepare(`SELECT cm.id, cm.name, cm.theme, cm.validated, cm.rating_sum, cm.rating_count, u.username AS author
    FROM custom_maps cm JOIN users u ON u.id=cm.author_id WHERE cm.validated=1 ORDER BY cm.created_at DESC LIMIT 100`).all();
  res.json(rows);
});

router.get('/custom-map/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM custom_maps WHERE id=?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'no existe' });
  res.json({ ...row, data: JSON.parse(row.data) });
});

router.post('/custom-map/:id/rate', requireAuth, (req, res) => {
  const r = Math.max(1, Math.min(5, +req.body.rating || 0));
  db.prepare('UPDATE custom_maps SET rating_sum=rating_sum+?, rating_count=rating_count+1 WHERE id=?').run(r, req.params.id);
  res.json({ ok: true });
});

module.exports = router;
