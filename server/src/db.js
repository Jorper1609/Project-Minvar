// MingoVerse - database layer (SQLite, persistent volume)
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const DATA_DIR = process.env.MINGO_DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(path.join(DATA_DIR, 'backups'), { recursive: true });

const db = new Database(path.join(DATA_DIR, 'mingoverse.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

function migrate() {
  db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    email TEXT UNIQUE NOT NULL,
    pass_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    device TEXT DEFAULT ''
  );

  CREATE TABLE IF NOT EXISTS login_attempts (
    key TEXT PRIMARY KEY,
    count INTEGER NOT NULL DEFAULT 0,
    locked_until INTEGER NOT NULL DEFAULT 0
  );

  -- save blobs: story progress, inventory, garage, base, ship, settings...
  CREATE TABLE IF NOT EXISTS saves (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    slot TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    updated_at INTEGER NOT NULL,
    payload TEXT NOT NULL,
    PRIMARY KEY (user_id, slot)
  );

  CREATE TABLE IF NOT EXISTS save_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    slot TEXT NOT NULL,
    version INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    payload TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS stats (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    xp INTEGER NOT NULL DEFAULT 0,
    level INTEGER NOT NULL DEFAULT 1,
    points INTEGER NOT NULL DEFAULT 0,
    wins INTEGER NOT NULL DEFAULT 0,
    losses INTEGER NOT NULL DEFAULT 0,
    podiums INTEGER NOT NULL DEFAULT 0,
    races INTEGER NOT NULL DEFAULT 0,
    battles INTEGER NOT NULL DEFAULT 0,
    playtime_ms INTEGER NOT NULL DEFAULT 0,
    maps_completed INTEGER NOT NULL DEFAULT 0,
    missions_completed INTEGER NOT NULL DEFAULT 0,
    collectibles INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS leaderboards (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    board TEXT NOT NULL,          -- e.g. "race:<mapId>", "global", "season:<name>"
    user_id INTEGER NOT NULL,
    score REAL NOT NULL,
    meta TEXT DEFAULT '',
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_lb ON leaderboards(board, score DESC);

  CREATE TABLE IF NOT EXISTS race_results (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    map_id TEXT NOT NULL,
    vehicle_class TEXT NOT NULL,
    time_ms REAL NOT NULL,
    laps INTEGER NOT NULL,
    mode TEXT NOT NULL,
    valid INTEGER NOT NULL DEFAULT 1,
    flags TEXT DEFAULT '',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS friends (
    user_id INTEGER NOT NULL,
    friend_id INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending', -- pending|accepted
    PRIMARY KEY (user_id, friend_id)
  );

  CREATE TABLE IF NOT EXISTS custom_maps (
    id TEXT PRIMARY KEY,
    author_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    theme TEXT NOT NULL,
    data TEXT NOT NULL,
    validated INTEGER NOT NULL DEFAULT 0,
    rating_sum INTEGER NOT NULL DEFAULT 0,
    rating_count INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,          -- spend|earn
    reason TEXT NOT NULL,        -- e.g. upgrade_base, module_ship
    amount INTEGER NOT NULL,
    balance_after INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_tx_user ON transactions(user_id, created_at DESC);

  CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,       -- anime|competition|season
    title TEXT NOT NULL,
    description TEXT,
    starts_at INTEGER,
    ends_at INTEGER,
    rewards TEXT,
    active INTEGER NOT NULL DEFAULT 1
  );
  `);
}
migrate();

// ---- backup: keep periodic copies in DATA_DIR/backups ----
let lastBackup = 0;
function maybeBackup() {
  const now = Date.now();
  if (now - lastBackup < 10 * 60 * 1000) return; // every 10 min max
  lastBackup = now;
  try {
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    db.backup(path.join(DATA_DIR, 'backups', `mingoverse-${stamp}.db`))
      .then(() => {
        // keep only last 12 backups
        const dir = path.join(DATA_DIR, 'backups');
        const files = fs.readdirSync(dir).sort();
        while (files.length > 12) fs.unlinkSync(path.join(dir, files.shift()));
      })
      .catch(() => {});
  } catch (e) { /* non-fatal */ }
}
setInterval(maybeBackup, 5 * 60 * 1000).unref();

module.exports = { db, DATA_DIR };
