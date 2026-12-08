// MingoVerse - auth: registration, login, sessions, brute-force protection
const crypto = require('crypto');
const { db } = require('./db');

const SCRYPT_N = 16384, SCRYPT_R = 8, SCRYPT_P = 1, KEYLEN = 64;
const SESSION_MS = 30 * 24 * 3600 * 1000; // 30 days

function hashPass(pass, saltHex) {
  const salt = Buffer.from(saltHex, 'hex');
  return crypto.scryptSync(pass, salt, KEYLEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P }).toString('hex');
}

function newToken() {
  return crypto.randomBytes(32).toString('hex');
}

function checkBrute(key) {
  const row = db.prepare('SELECT * FROM login_attempts WHERE key=?').get(key);
  if (row && row.locked_until > Date.now()) {
    const err = new Error('Demasiados intentos. Espera unos minutos.');
    err.status = 429;
    throw err;
  }
}

function registerFail(key) {
  const cur = db.prepare('SELECT * FROM login_attempts WHERE key=?').get(key) || { count: 0, locked_until: 0 };
  const count = cur.count + 1;
  const locked = count >= 5 ? Date.now() + 15 * 60 * 1000 : 0;
  db.prepare('INSERT INTO login_attempts(key,count,locked_until) VALUES(?,?,?) ' +
    'ON CONFLICT(key) DO UPDATE SET count=?, locked_until=?')
    .run(key, count, locked, count, locked);
}

function registerOk(key) {
  db.prepare('DELETE FROM login_attempts WHERE key=?').run(key);
}

function validEmail(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e); }
function validUser(u) { return /^[A-Za-z0-9_\-]{3,20}$/.test(u); }

function createSession(userId, device) {
  const token = newToken();
  const now = Date.now();
  db.prepare('INSERT INTO sessions(token,user_id,created_at,expires_at,device) VALUES(?,?,?,?,?)')
    .run(token, userId, now, now + SESSION_MS, String(device || '').slice(0, 60));
  return token;
}

function getUserByToken(token) {
  if (!token) return null;
  const s = db.prepare('SELECT * FROM sessions WHERE token=?').get(token);
  if (!s || s.expires_at < Date.now()) return null;
  const u = db.prepare('SELECT id,username,email,created_at FROM users WHERE id=?').get(s.user_id);
  return u || null;
}

function closeSession(token) {
  db.prepare('DELETE FROM sessions WHERE token=?').run(token);
}

function closeOtherSessions(userId, keepToken) {
  db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>?').run(userId, keepToken);
}

module.exports = {
  hashPass, newToken, checkBrute, registerFail, registerOk,
  validEmail, validUser, createSession, getUserByToken, closeSession, closeOtherSessions,
  saltOf: () => crypto.randomBytes(16).toString('hex'),
};
