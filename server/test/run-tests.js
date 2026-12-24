// MingoVerse — end-to-end integration tests.
// Boots the real server on an ephemeral port with a temp data dir, then exercises:
// health, auth (register/login/brute-force), saves (multi-device + conflict 409),
// catalog, race validation (cheat reject + legit accept), economy (/spend atomic),
// friends, custom maps, leaderboards and WebSocket multiplayer room flow.
// Run: npm test   (exit code 0 = all pass)

const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'mvtest-'));
process.env.MINGO_DATA_DIR = TMP;
process.env.MINGO_MAP_COUNT = '700';

let failures = 0, passed = 0;
function ok(cond, name) {
  if (cond) { passed++; console.log('  ✔ ' + name); }
  else { failures++; console.error('  ✘ FAIL: ' + name); }
}

async function req(port, method, p, body, token) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const r = http.request({
      host: '127.0.0.1', port, path: p, method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...(data ? { 'Content-Length': Buffer.byteLength(data) } : {}),
      },
    }, res => {
      let buf = '';
      res.on('data', c => buf += c);
      res.on('end', () => {
        let parsed = null; try { parsed = JSON.parse(buf); } catch (e) {}
        resolve({ status: res.statusCode, body: parsed });
      });
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

function inbox(ws) {
  const q = [];
  ws.on('message', m => q.push(JSON.parse(m)));
  return {
    pop: (pred, ms = 3000) => new Promise((res, rej) => {
      const t0 = Date.now();
      const iv = setInterval(() => {
        const i = q.findIndex(pred);
        if (i >= 0) { clearInterval(iv); res(q.splice(i, 1)[0]); }
        else if (Date.now() - t0 > ms) { clearInterval(iv); rej(new Error('timeout esperando mensaje')); }
      }, 20);
    })
  };
}

async function main() {
  const { db } = require('../src/db');
  const express = require('express');
  const api = require('../src/api');
  const { RoomServer } = require('../src/rooms');
  const app = express();
  app.use('/api', api);
  const server = http.createServer(app);
  new RoomServer(server);
  await new Promise(res => server.listen(3499, res));
  const P = 3499;
  console.log('MingoVerse test server on :' + P + ' (data: ' + TMP + ')');

  // ---------- health & catalog ----------
  let r = await req(P, 'GET', '/api/health');
  ok(r.status === 200 && r.body.ok, 'health endpoint');

  r = await req(P, 'GET', '/api/maps?limit=1');
  const total = r.body.total;
  ok(total >= 500, `catálogo procedural >= 500 mapas (obtenido ${total})`);
  r = await req(P, 'GET', '/api/maps?theme=sea&limit=200');
  ok(r.body.total > 0 && r.body.maps.every(m => ['Ibiza','Panamá','Uruguay','Italia'].some(p => m.name.includes(p))),
     'carreras de barcos SOLO en Ibiza/Panamá/Uruguay/Italia');
  r = await req(P, 'GET', '/api/maps?mode=battle&limit=50');
  ok(r.body.total > 0 && r.body.maps.every(m => m.supports.includes('battle')), 'filtro modo batalla');

  r = await req(P, 'GET', '/api/map/' + encodeURIComponent('anime_romance-0'));
  ok(r.status === 200 && Array.isArray(r.body.track) && r.body.track.length >= 6 && r.body.start,
     'mapa individual con track/checkpoints/start válidos');

  // ---------- auth ----------
  r = await req(P, 'POST', '/api/register', { username: 'mingotest', email: 'mingo@test.dev', password: 'secreto123' });
  ok(r.status === 200 && r.body.token, 'registro devuelve token');
  const T1 = r.body.token;

  r = await req(P, 'POST', '/api/register', { username: 'mingotest', email: 'otro@test.dev', password: 'secreto123' });
  ok(r.status === 409, 'usuario duplicado rechazado');

  for (let i = 0; i < 7; i++) await req(P, 'POST', '/api/login', { login: 'mingotest', password: 'MALA' + i });
  r = await req(P, 'POST', '/api/login', { login: 'mingotest', password: 'secreto123' });
  ok(r.status === 423 || r.status === 429, 'anti fuerza-bruta: bloqueo tras intentos fallidos');

  // second device (fresh account to avoid lockout)
  r = await req(P, 'POST', '/api/register', { username: 'dispositivo2', email: 'd2@test.dev', password: 'secreto123' });
  const T2 = r.body.token;
  ok(!!T2, 'segunda cuenta registrada (otro dispositivo)');

  // ---------- saves multi-device + conflict ----------
  r = await req(P, 'GET', '/api/save/profile', null, T1);
  ok(r.status === 200 && r.body.payload.story.chapter === 'c1', 'save inicial servido');
  const v1 = r.body.version;
  const payload = r.body.payload;
  payload.story.done = ['c1'];
  payload.story.chapter = 'c2';
  r = await req(P, 'PUT', '/api/save/profile', { version: v1, payload }, T1);
  ok(r.status === 200 && r.body.version === v1 + 1, 'guardado manual incrementa versión');

  const stale = JSON.parse(JSON.stringify(payload)); stale.story.chapter = 'cX';
  r = await req(P, 'PUT', '/api/save/profile', { version: v1, payload: stale }, T1);
  ok(r.status === 409 && r.body.serverPayload.story.chapter === 'c2', 'conflicto de sincronización: 409 + copia del servidor');

  r = await req(P, 'GET', '/api/save-history/profile', null, T1);
  ok(Array.isArray(r.body) && r.body.length >= 1, 'historial de versiones de guardado');

  // ---------- race validation (anti-cheat sanity) ----------
  const map = (await req(P, 'GET', '/api/map/f1-1')).body;
  const cps = [];
  for (let lap = 0; lap < map.laps; lap++) for (const c of map.checkpoints) cps.push(c.index);
  r = await req(P, 'POST', '/api/result', { mapId: 'f1-1', timeMs: 1000, laps: map.laps, mode: 'solo', checkpoints: cps, vehicleClass: 'formula' }, T1);
  ok(r.status === 200 && r.body.valid === false && r.body.flags === 'impossible_time', 'trampa de tiempo imposible rechazada');

  const goodTime = Math.round(map.lengthKm * 60000 / 180 * map.laps); // avg 180 km/h
  r = await req(P, 'POST', '/api/result', { mapId: 'f1-1', timeMs: goodTime, laps: map.laps, mode: 'solo', checkpoints: cps, vehicleClass: 'formula' }, T1);
  ok(r.body.valid === true && r.body.xpGain > 0, 'resultado legítimo aceptado con XP');

  r = await req(P, 'GET', '/api/leaderboard/race:f1-1');
  ok(r.body.length === 1 && r.body[0].username === 'mingotest', 'leaderboard persiste el mejor tiempo');

  // ---------- economy ----------
  r = await req(P, 'GET', '/api/me', null, T1);
  const ptsBefore = r.body.stats.points;
  ok(ptsBefore > 0, 'puntos ganados con resultados (' + ptsBefore + ')');
  r = await req(P, 'POST', '/api/spend', { reason: 'upgrade_base' }, T1);
  const spendOk = r.status === 200;
  ok(spendOk || r.status === 402, 'gasto de puntos responde 200 o 402 según saldo');
  if (spendOk) {
    ok(r.body.points === ptsBefore - 500, 'descuento exacto de 500 pts');
    const me = await req(P, 'GET', '/api/me', null, T1);
    ok(me.body.stats.points >= 0, 'el saldo nunca queda negativo');
  }
  r = await req(P, 'POST', '/api/spend', { reason: 'hack_money' }, T1);
  ok(r.status === 400, 'motivo de gasto desconocido rechazado');
  r = await req(P, 'GET', '/api/transactions', null, T1);
  ok(Array.isArray(r.body), 'historial de transacciones accesible');

  // ---------- friends ----------
  r = await req(P, 'POST', '/api/friends/add', { username: 'dispositivo2' }, T1);
  ok(r.status === 200, 'solicitud de amistad creada');
  r = await req(P, 'GET', '/api/friends', null, T2);
  const pend = r.body.find(f => f.username === 'mingotest');
  ok(pend && pend.status === 'pending', 'amigo ve solicitud pendiente');
  r = await req(P, 'POST', '/api/friends/accept', { id: pend.friend_id }, T2);
  r = await req(P, 'GET', '/api/friends', null, T1);
  ok(r.body.some(f => f.status === 'accepted'), 'amistad aceptada en ambos lados');

  // ---------- custom maps (editor) ----------
  const track = Array.from({ length: 8 }, (_, i) => ({ x: Math.cos(i) * 200, z: Math.sin(i) * 200, y: 0 }));
  r = await req(P, 'POST', '/api/custom-map', { name: 'Mi circuito', theme: 'arcade', data: { track, checkpoints: track, start: track[0] } }, T1);
  ok(r.status === 200 && r.body.validated, 'mapa de usuario validado técnicamente');
  const cmId = r.body.id;
  r = await req(P, 'GET', '/api/custom-maps');
  ok(r.body.some(m => m.id === cmId), 'mapa personalizado listado públicamente');
  r = await req(P, 'POST', '/api/custom-map/' + cmId + '/rate', { rating: 5 }, T2);
  ok(r.status === 200, 'valoración de mapa compartida');

  // ---------- events ----------
  r = await req(P, 'GET', '/api/events');
  ok(r.body.length >= 4 && r.body.some(e => e.kind === 'anime'), 'eventos de anime y temporada sembrados');

  // ---------- websocket multiplayer ----------
  const WS = require('ws');
  const wsUrl = t => `ws://127.0.0.1:${P}/ws?token=${t}`;
  const a = new WS(wsUrl(T1)), b = new WS(wsUrl(T2));
  const qa = inbox(a), qb = inbox(b);
  try {
    await qa.pop(m => m.t === 'hello');
    await qb.pop(m => m.t === 'hello');
    a.send(JSON.stringify({ t: 'create', mapId: 'f1-1', mode: 'race', laps: 1 }));
    const joinedA = await qa.pop(m => m.t === 'joined');
    ok(joinedA.mapId === 'f1-1', 'jugador A crea sala y se une');
    b.send(JSON.stringify({ t: 'join', id: joinedA.roomId }));
    await qb.pop(m => m.t === 'joined');
    await qa.pop(m => m.t === 'roster');
    a.send(JSON.stringify({ t: 'host-start' }));
    const st = await qa.pop(m => m.t === 'start');
    ok(st.mapId === 'f1-1', 'carrera multijugador iniciada (broadcast start)');
    const nCp = map.checkpoints.length;
    for (let i = 0; i < nCp; i++) a.send(JSON.stringify({ t: 'checkpoint', i: i % nCp }));
    const fin = await qa.pop(m => m.t === 'finish', 5000).catch(() => null);
    ok(fin && fin.timeMs > 0, 'servidor valida checkpoints ordenados y registra meta');
    b.send(JSON.stringify({ t: 'chat', text: 'gg' }));
    const ch = await qa.pop(m => m.t === 'chat');
    ok(ch.text === 'gg', 'chat de sala retransmitido');
    a.close(); b.close();
  } catch (e) {
    ok(false, 'flujo websocket: ' + e.message);
  }

  // unauthenticated socket must be rejected
  const anon = new WS(`ws://127.0.0.1:${P}/ws`);
  const closeCode = await new Promise(res => { anon.on('close', c => res(c)); setTimeout(() => res(0), 2000); });
  ok(closeCode === 4001, 'websocket sin token rechazado (4001)');

  // ---------- persistence across restart (reopen db) ----------
  db.close();
  const Database = require('better-sqlite3');
  const db2 = new Database(path.join(TMP, 'mingoverse.db'));
  const row = db2.prepare("SELECT payload FROM saves WHERE slot='profile' AND user_id=(SELECT id FROM users WHERE username='mingotest')").get();
  ok(row && JSON.parse(row.payload).story.chapter === 'c2', 'datos sobreviven al cierre de la base (volumen persistente)');
  db2.close();

  server.close();
  console.log(`\n${passed} pasadas, ${failures} fallos`);
  process.exit(failures ? 1 : 0);
}

main().catch(e => { console.error('ERROR FATAL:', e); process.exit(1); });
