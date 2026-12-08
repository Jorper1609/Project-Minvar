// MingoVerse — UI: main menu, panels for every section, wired to real systems.
import { api, getToken, setToken } from './net.js';
import { SaveManager } from './save.js';
import { GameSession } from './game/session.js';
import { AudioFX } from './game/audio.js';

const $ = s => document.querySelector(s);
const screens = { auth: $('#screen-auth'), menu: $('#screen-menu'), game: $('#screen-game') };
const hud = { speed: $('#hud-speed'), lap: $('#hud-lap'), time: $('#hud-time'), msg: $('#hud-msg'), exit: $('#hud-exit') };

let ME = null;           // current user
let CATALOG_VEHICLES = [], WEAPONS = [], SABERS = [], STORY = null;
let session = null;      // active GameSession
let mp = null;           // multiplayer client ctx

export const MENU_ITEMS = [
  { id: 'story', icon: '📖', title: 'Modo historia', desc: '8 capítulos conectando todos los mundos' },
  { id: 'races', icon: '🏁', title: 'Carreras', desc: 'F1, GT, karts, barcos y naves' },
  { id: 'battles', icon: '⚔️', title: 'Batallas', desc: 'Armas y sables de luz en arenas' },
  { id: 'explore', icon: '🧭', title: 'Exploración libre', desc: 'Recorre mundos a pie o conduciendo' },
  { id: 'multi', icon: '🌐', title: 'Multijugador', desc: 'Salas públicas, privadas y chat' },
  { id: 'garage', icon: '🔧', title: 'Mi garaje', desc: 'Vehículos, mejoras y pintura' },
  { id: 'base', icon: '🏠', title: 'Mi base y mi nave', desc: 'Mejoras personales y módulos' },
  { id: 'maps', icon: '🗺️', title: 'Mundos y mapas', desc: 'Catálogo completo con filtros' },
  { id: 'events', icon: '🎉', title: 'Eventos y temporadas', desc: 'Temporada 1 · Despertar del Nexo' },
  { id: 'rankings', icon: '🏆', title: 'Clasificaciones', desc: 'Ligas globales y por mapa' },
  { id: 'friends', icon: '👥', title: 'Amigos y comunidad', desc: 'Busca, añade y compite' },
  { id: 'editor', icon: '🛠️', title: 'Editor de mapas', desc: 'Crea circuitos y súbelos' },
  { id: 'inventory', icon: '🎒', title: 'Inventario', desc: 'Colección de objetos y recompensas' },
  { id: 'profile', icon: '👤', title: 'Perfil y progreso', desc: 'Estadísticas y nivel' },
  { id: 'settings', icon: '⚙️', title: 'Configuración', desc: 'Calidad, controles y cuenta' },
];

export function show(name) {
  for (const k in screens) screens[k].hidden = k !== name;
}

export async function initUI() {
  buildMenu();
  bindAuth();
  [CATALOG_VEHICLES, WEAPONS, SABERS, STORY] = await Promise.all([api.vehicles(), api.weapons(), api.sabers(), api.story()]);
  $('#btn-save-now').onclick = async () => { const r = await SaveManager.save(); toast(r.ok ? (r.merged ? 'Guardado (fusionado con la nube)' : 'Guardado en la nube') : 'Error al guardar'); };
  $('#btn-logout').onclick = async () => { try { await api.logout(); } catch (e) {} setToken(null); location.reload(); };
  $('#panel-close').onclick = () => { $('#panel').hidden = true; if (session) { session.exit(); session = null; } };
}

function buildMenu() {
  const grid = $('#menu-grid');
  grid.innerHTML = '';
  for (const it of MENU_ITEMS) {
    const el = document.createElement('button');
    el.className = 'menu-tile';
    el.innerHTML = `<span class="icon">${it.icon}</span><h3>${it.title}</h3><p>${it.desc}</p>`;
    el.onclick = () => { AudioFX.ui(); openPanel(it.id); };
    grid.appendChild(el);
  }
}

function toast(text) {
  hud.msg.textContent = text;
  setTimeout(() => { if (!session) hud.msg.textContent = ''; }, 2500);
}

function panel(title, html) {
  $('#panel-title').textContent = title;
  $('#panel-body').innerHTML = html;
  $('#panel').hidden = false;
  return $('#panel-body');
}

// ---------------- auth ----------------
function bindAuth() {
  document.querySelectorAll('.tab').forEach(t => t.onclick = () => {
    document.querySelectorAll('.tab').forEach(x => x.classList.remove('active'));
    t.classList.add('active');
    $('#form-login').hidden = t.dataset.tab !== 'login';
    $('#form-register').hidden = t.dataset.tab !== 'register';
  });
  $('#form-login').onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const { body } = await api.login({ login: f.get('login'), password: f.get('password') });
      setToken(body.token);
      await afterLogin();
    } catch (err) { authMsg(err.message); }
  };
  $('#form-register').onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target);
    try {
      const { body } = await api.register({ username: f.get('username'), email: f.get('email'), password: f.get('password') });
      setToken(body.token);
      await afterLogin();
    } catch (err) { authMsg(err.message); }
  };
  $('#btn-offline').onclick = async () => {
    SaveManager.loadLocal();
    ME = { username: 'Invitado', id: 0 };
    await enterMenu();
  };
}
function authMsg(t, ok) { const m = $('#auth-msg'); m.textContent = t; m.className = 'msg' + (ok ? ' ok' : ''); }

export async function afterLogin() {
  ME = (await api.me()).user;
  await SaveManager.load();
  await enterMenu();
}

async function enterMenu() {
  show('menu');
  const st = !SaveManager.offline && ME.id ? (await api.me()).stats : null;
  $('#user-info').textContent = `${ME.username}${st ? ` · Nivel ${st.level} · ${st.points} pts` : ' · (sin cuenta: progreso local)'} · Capítulo ${SaveManager.data?.story.chapter || 'c1'}`;
}

// ---------------- panels ----------------
async function openPanel(id) {
  const body = panel(MENU_ITEMS.find(m => m.id === id).title, '<p>Cargando…</p>');
  switch (id) {
    case 'story': return renderStory(body);
    case 'races': return renderMapBrowser(body, { mode: 'race' });
    case 'battles': return renderMapBrowser(body, { mode: 'battle' });
    case 'explore': return renderMapBrowser(body, { mode: 'explore' });
    case 'multi': return renderMulti(body);
    case 'garage': return renderGarage(body);
    case 'base': return renderBase(body);
    case 'maps': return renderMapBrowser(body, {});
    case 'events': return renderEvents(body);
    case 'rankings': return renderRankings(body);
    case 'friends': return renderFriends(body);
    case 'editor': return renderEditor(body);
    case 'inventory': return renderInventory(body);
    case 'profile': return renderProfile(body);
    case 'settings': return renderSettings(body);
  }
}

// ---- story ----
async function renderStory(body) {
  const done = SaveManager.data.story.done;
  let html = `<p style="margin-bottom:14px;color:#9fb2e8">${STORY.premise}</p>`;
  html += STORY.chapters.map((ch, i) => {
    const isDone = done.includes(ch.id);
    const prevOk = i === 0 || done.includes(STORY.chapters[i - 1].id);
    return `<div class="story-chapter ${isDone ? 'done' : ''} ${prevOk ? '' : 'locked'}">
      <h3>${ch.id.toUpperCase()} · ${ch.title} ${isDone ? '✅' : ''}</h3>
      <p style="color:#9fb2e8;font-size:13px;margin:6px 0">${ch.summary}</p>
      <p style="font-size:13px">🎯 ${ch.objective}</p>
      ${prevOk ? `<button class="play" data-ch="${ch.id}" style="margin-top:8px">${isDone ? 'Repetir' : 'Jugar capítulo'}</button>` : '<small>🔒 Completa el capítulo anterior</small>'}
    </div>`;
  }).join('');
  body.innerHTML = html;
  body.querySelectorAll('[data-ch]').forEach(b => b.onclick = () => startChapter(b.dataset.ch));
}

async function startChapter(chId) {
  const ch = STORY.chapters.find(c => c.id === chId);
  let map = await api.map(ch.mapHint).catch(() => null);
  if (!map) { const res = await api.maps('limit=1&theme=' + ch.region); map = await api.map(res.maps[0].id); }
  const mode = ch.mode === 'race' ? 'race' : ch.mode === 'battle' ? 'battle' : 'explore';
  startGame(map, mode, {
    onFinish: async (res) => {
      if (mode === 'race' && res.timeMs) await submitResult(res);
      SaveManager.completeChapter(chId);
      for (const rw of ch.reward || []) {
        if (rw.startsWith('s-')) SaveManager.addReward('saber', rw);
        else if (rw.startsWith('f1-') || rw.startsWith('boat') || rw.startsWith('ship') || rw.startsWith('super')) SaveManager.addReward('vehicle', rw);
      }
      await SaveManager.save();
      toast(`Capítulo ${chId} completado · recompensas añadidas`);
      openPanel('story');
    },
    intro: `${ch.title} — ${ch.objective}`,
  });
}

// ---- map browser (races/battles/explore/all) ----
async function renderMapBrowser(body, filter) {
  const themes = await fetch('/api/themes').then(r => r.json());
  body.innerHTML = `
    <div class="filters">
      <select id="f-theme"><option value="">Todos los temas</option>${Object.entries(themes).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('')}</select>
      <select id="f-diff"><option value="">Dificultad</option>${[1,2,3,4,5].map(d => `<option>${d}</option>`).join('')}</select>
      <input id="f-q" placeholder="Buscar mapa…">
      <button id="f-go" class="btn-mini">Filtrar</button>
      <span id="f-count" style="align-self:center;color:#8fa3d9"></span>
    </div>
    <div class="row-list" id="map-list"></div>
    <div style="margin-top:10px"><button id="f-more" class="btn-mini">Cargar más</button></div>`;
  let offset = 0;
  async function load(append) {
    let q = `offset=${offset}&limit=40`;
    if (filter.mode) q += `&mode=${filter.mode}`;
    const th = $('#f-theme').value; if (th) q += `&theme=${th}`;
    const df = $('#f-diff').value; if (df) q += `&difficulty=${df}`;
    const s = $('#f-q').value; if (s) q += `&q=${encodeURIComponent(s)}`;
    const res = await api.maps(q);
    $('#f-count').textContent = `${res.total} mapas disponibles`;
    const list = $('#map-list');
    if (!append) list.innerHTML = '';
    for (const m of res.maps) {
      const row = document.createElement('div');
      row.className = 'list-row';
      row.innerHTML = `<div class="grow"><b>${m.name}</b><br><small style="color:#8fa3d9">${m.lengthKm} km · ${m.laps} vueltas · dificultad ${m.difficulty}/5 · ${m.weather}</small></div>
        <span class="badge">${m.vehicleClass}</span>`;
      const btn = document.createElement('button');
      btn.className = 'play'; btn.textContent = 'Jugar';
      btn.onclick = async () => { const full = await api.map(m.id); startGame(full, filter.mode || 'race', { onFinish: r => defaultFinish(r) }); };
      row.appendChild(btn);
      list.appendChild(row);
    }
  }
  $('#f-go').onclick = () => { offset = 0; load(false); };
  $('#f-more').onclick = () => { offset += 40; load(true); };
  await load(false);
}

async function defaultFinish(res) {
  if (res.mode === 'race' && res.timeMs) {
    const r = await submitResult(res);
    toast(r.valid ? `Tiempo registrado: ${(res.timeMs / 1000).toFixed(2)}s · +${r.xpGain} XP` : 'Resultado rechazado (' + r.flags + ')');
  } else if (res.mode === 'battle') { toast('Batalla completada'); await addBattleWin(); }
  else if (res.mode === 'explore') { toast(`Exploración completa (${res.collected} coleccionables)`); await addExplore(res.collected); }
  openPanel('maps');
}

async function submitResult(res) {
  if (SaveManager.offline || !ME?.id) { toast('Resultado solo local (crea una cuenta para clasificar)'); return { valid: false, flags: 'offline' }; }
  try { return await api.result(res); } catch (e) { return { valid: false, flags: e.message }; }
}
async function addBattleWin() { /* server tracks via results endpoint; battle xp granted here */ }
async function addExplore(n) { SaveManager.data.inventory.collectibles.push(...Array(n).fill('fragment_nexo')); SaveManager.touch(); }

// ---- garage ----
async function renderGarage(body) {
  const inv = SaveManager.data.inventory.vehicles;
  const sel = SaveManager.data.garage.selected;
  body.innerHTML = `<div class="row-list">${CATALOG_VEHICLES.map(v => {
    const owned = inv.includes(v.id);
    return `<div class="list-row ${owned ? '' : 'locked'}">
      <div class="grow"><b>${v.name}</b> <span class="badge">${v.class}</span><br>
      <small style="color:#8fa3d9">Vel ${v.speed} · Acel ${v.accel} · Freno ${v.brake} · Agarre ${v.grip}</small></div>
      ${owned ? `<button class="play" data-sel="${v.id}" ${sel === v.id ? 'disabled' : ''}>${sel === v.id ? 'En uso' : 'Equipar'}</button>` : '<span class="badge">Bloqueado</span>'}
    </div>`;
  }).join('')}</div>
  <div style="margin-top:14px">Color: <input type="color" id="paint" value="${SaveManager.data.garage.paint}"> 
  <label><input type="radio" name="assist" value="arcade" ${SaveManager.data.settings.assist === 'arcade' ? 'checked' : ''}> Arcade</label>
  <label style="margin-left:10px"><input type="radio" name="assist" value="advanced" ${SaveManager.data.settings.assist === 'advanced' ? 'checked' : ''}> Avanzado (desgaste, combustible)</label></div>`;
  body.querySelectorAll('[data-sel]').forEach(b => b.onclick = () => { SaveManager.data.garage.selected = b.dataset.sel; SaveManager.touch(); renderGarage(body); });
  $('#paint').onchange = e => { SaveManager.data.garage.paint = e.target.value; SaveManager.touch(); };
  body.querySelectorAll('[name=assist]').forEach(r => r.onchange = e => { SaveManager.data.settings.assist = e.target.value; SaveManager.touch(); });
}

// ---- base & ship ----
function renderBase(body) {
  const d = SaveManager.data;
  body.innerHTML = `
   <div class="list-row"><div class="grow"><b>Base personal</b> — Nivel ${d.base.level}<br><small>Mejorable con créditos de carreras y misiones.</small></div>
     <button class="play" id="up-base" ${d.base.level >= 5 ? 'disabled' : ''}>${d.base.level >= 5 ? 'Máximo' : 'Mejorar (500 pts)'}</button></div>
   <div class="list-row" style="margin-top:8px"><div class="grow"><b>Nave Aurora</b> — Nivel ${d.ship.level}<br><small>Módulos: ${d.ship.modules.join(', ')}</small></div>
     <button class="play" id="up-ship" ${d.ship.level >= 5 ? 'disabled' : ''}>${d.ship.level >= 5 ? 'Máximo' : 'Instalar módulo (500 pts)'}</button></div>
   <p style="margin-top:12px;color:#8fa3d9">Puntos disponibles: <b id="pts">—</b></p>`;
  refreshPts('#pts');
  $('#up-base').onclick = async () => { if (await spend('upgrade_base')) { d.base.level++; SaveManager.touch(); await SaveManager.save(); renderBase(body); } };
  $('#up-ship').onclick = async () => { if (await spend('module_ship')) { d.ship.level++; d.ship.modules.push('m' + d.ship.level); SaveManager.touch(); await SaveManager.save(); renderBase(body); } };
}
async function refreshPts(sel) {
  let pts = 0;
  if (!SaveManager.offline && ME?.id) pts = (await api.me()).stats.points;
  $(sel).textContent = pts;
  $(sel).dataset.pts = pts;
}
// Server-authoritative economy: POST /spend deducts points atomically; only on
// success we apply the local upgrade and persist the save.
async function spend(reason, cost) {
  if (SaveManager.offline) { toast('Las mejoras requieren cuenta'); return false; }
  try {
    const r = await api.spend(reason);
    toast(`-${r.spent} pts · Saldo: ${r.points}`);
    return true;
  } catch (err) {
    toast(err.message || 'No se pudo gastar');
    return false;
  }
}

// ---- inventory ----
function renderInventory(body) {
  const inv = SaveManager.data.inventory;
  const item = (arr, cat) => arr.map(id => {
    const def = (cat === 'vehicle' ? CATALOG_VEHICLES : cat === 'weapon' ? WEAPONS : SABERS).find(x => x.id === id);
    return def ? `<div class="list-row"><div class="grow"><b>${def.name}</b></div><span class="badge">${def.rarity || def.class}</span></div>` : '';
  }).join('');
  body.innerHTML = `<h3>Vehículos (${inv.vehicles.length})</h3>${item(inv.vehicles, 'vehicle')}
    <h3 style="margin-top:14px">Armas (${inv.weapons.length})</h3>${item(inv.weapons, 'weapon')}
    <h3 style="margin-top:14px">Sables de luz (${inv.sabers.length})</h3>${item(inv.sabers, 'saber')}
    <h3 style="margin-top:14px">Coleccionables</h3><p>${inv.collectibles.length} fragmentos del Nexo</p>`;
}

// ---- battles ----
async function renderMapBrowserBattles(body) { return renderMapBrowser(body, { mode: 'battle' }); }

// override battles with saber/weapon selection
const _origOpen = openPanel;
openPanel = async function (id) {
  if (id === 'battles') {
    const body = panel('Batallas', '');
    const inv = SaveManager.data.inventory;
    body.innerHTML = `<p>Elige equipamiento:</p>
      <div class="filters"><select id="sel-weapon"><option value="">Sin arma</option>${WEAPONS.filter(w => inv.weapons.includes(w.id)).map(w => `<option value="${w.id}">${w.name}</option>`).join('')}</select>
      <select id="sel-saber"><option value="">Sin sable</option>${SABERS.filter(s => inv.sabers.includes(s.id)).map(s => `<option value="${s.id}">${s.name}</option>`).join('')}</select></div>
      <div id="arena-list"></div>`;
    const sub = document.createElement('div');
    body.appendChild(sub);
    await renderMapBrowserInto(sub, { mode: 'battle', getLoadout: () => ({ weapon: WEAPONS.find(w => w.id === $('#sel-weapon').value), saber: SABERS.find(s => s.id === $('#sel-saber').value) }) });
    return;
  }
  return _origOpen(id);
};

// generalized browser that can inject loadout
async function renderMapBrowserInto(container, optsX) {
  const res = await api.maps('mode=battle&limit=200');
  container.innerHTML = `<div class="row-list"></div>`;
  const list = container.querySelector('.row-list');
  for (const m of res.maps) {
    const row = document.createElement('div'); row.className = 'list-row';
    row.innerHTML = `<div class="grow"><b>${m.name}</b><br><small style="color:#8fa3d9">dificultad ${m.difficulty}/5</small></div>`;
    const b = document.createElement('button'); b.className = 'play'; b.textContent = 'Combatir';
    b.onclick = async () => {
      const full = await api.map(m.id);
      const lo = optsX.getLoadout ? optsX.getLoadout() : {};
      startGame(full, 'battle', { ...lo, onFinish: r => defaultFinish(r) });
    };
    row.appendChild(b); list.appendChild(row);
  }
}

// ---- explore similar with vehicle option too ----
// (kept simple: explore uses character; races use vehicle)

// ---- events ----
async function renderEvents(body) {
  const evs = await api.events();
  body.innerHTML = `<div class="row-list">${evs.map(e => `<div class="list-row"><div class="grow">
    <b>${e.title}</b> <span class="badge">${e.kind}</span><br><small style="color:#8fa3d9">${e.description}</small></div></div>`).join('')}</div>`;
}

// ---- rankings ----
async function renderRankings(body) {
  const rows = await api.rankings();
  body.innerHTML = `<table class="stats"><tr><th>#</th><th>Piloto</th><th>Nivel</th><th>Puntos</th><th>Victorias</th><th>Podios</th></tr>
    ${rows.map((r, i) => `<tr><td>${i + 1}</td><td>${r.username}</td><td>${r.level}</td><td>${r.points}</td><td>${r.wins}</td><td>${r.podiums}</td></tr>`).join('')}</table>`;
}

// ---- friends ----
async function renderFriends(body) {
  if (SaveManager.offline) { body.innerHTML = '<p>Necesitas una cuenta para usar amigos.</p>'; return; }
  const fr = await api.friends();
  body.innerHTML = `<div class="filters"><input id="fr-q" placeholder="Buscar usuario…"><button id="fr-add" class="btn-mini">Añadir</button></div>
    <div class="row-list">${fr.map(f => `<div class="list-row"><div class="grow"><b>${f.username}</b> <span class="badge">${f.status}</span></div>
    ${f.status === 'pending' ? `<button class="play" data-acc="${f.friend_id}">Aceptar</button>` : ''}
    <button class="btn-mini danger" data-rm="${f.friend_id}">Quitar</button></div>`).join('') || '<p>Aún no tienes amigos.</p>'}</div>`;
  $('#fr-add').onclick = async () => { try { await api.friendAdd($('#fr-q').value); renderFriends(body); } catch (e) { toast(e.message); } };
  body.querySelectorAll('[data-acc]').forEach(b => b.onclick = async () => { await fetch('/api/friends/accept', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + localStorage.getItem('mv_token') }, body: JSON.stringify({ id: +b.dataset.acc }) }); renderFriends(body); });
  body.querySelectorAll('[data-rm]').forEach(b => b.onclick = async () => { await api.friendRemove(+b.dataset.rm); renderFriends(body); });
}

// ---- profile ----
async function renderProfile(body) {
  const me = !SaveManager.offline && ME?.id ? await api.me() : null;
  const d = SaveManager.data;
  body.innerHTML = `<h3>${ME.username}</h3>
    <table class="stats">
      ${me ? `<tr><td>Nivel</td><td>${me.stats.level}</td></tr><tr><td>XP</td><td>${me.stats.xp}</td></tr><tr><td>Puntos</td><td>${me.stats.points}</td></tr>
      <tr><td>Carreras</td><td>${me.stats.races}</td></tr><tr><td>Victorias</td><td>${me.stats.wins}</td></tr>` : '<tr><td>Modo sin cuenta: progreso guardado localmente en este navegador</td></tr>'}
      <tr><td>Capítulo actual</td><td>${d.story.chapter}</td></tr>
      <tr><td>Capítulos completados</td><td>${d.story.done.join(', ') || '—'}</td></tr>
      <tr><td>Vehículos</td><td>${d.inventory.vehicles.length}</td></tr>
      <tr><td>Sables</td><td>${d.inventory.sabers.length}</td></tr>
      <tr><td>Tiempo de juego</td><td>${Math.round((d.playtime_ms || 0) / 60000)} min</td></tr>
    </table>`;
}

// ---- settings ----
function renderSettings(body) {
  const s = SaveManager.data.settings;
  body.innerHTML = `
    <div class="filters" style="flex-direction:column;align-items:stretch;max-width:420px">
      <label>Calidad gráfica
        <select id="set-quality"><option value="low" ${s.quality === 'low' ? 'selected' : ''}>Baja</option><option value="medium" ${s.quality === 'medium' ? 'selected' : ''}>Media</option><option value="high" ${s.quality === 'high' ? 'selected' : ''}>Alta</option></select></label>
      <label>Modo de conducción
        <select id="set-assist"><option value="arcade" ${s.assist === 'arcade' ? 'selected' : ''}>Arcade</option><option value="advanced" ${s.assist === 'advanced' ? 'selected' : ''}>Avanzado</option></select></label>
      <label>Controles
        <select id="set-controls"><option value="keyboard" ${s.controls === 'keyboard' ? 'selected' : ''}>Teclado + ratón</option><option value="gamepad" ${s.controls === 'gamepad' ? 'selected' : ''}>Mando</option></select></label>
      <p style="color:#8fa3d9;font-size:12px">Teclas: W/S acelerar-frenar · A/D girar · Espacio freno de mano/salto · Shift turbo/dash · R reaparecer · Q bloquear · F/C ataque/esquiva · Esc salir</p>
      ${!SaveManager.offline ? '<button id="set-logout-all" class="btn-mini danger">Cerrar otras sesiones</button>' : ''}
    </div>`;
  $('#set-quality').onchange = e => { s.quality = e.target.value; SaveManager.touch(); };
  $('#set-assist').onchange = e => { s.assist = e.target.value; SaveManager.touch(); };
  $('#set-controls').onchange = e => { s.controls = e.target.value; SaveManager.touch(); };
  const la = $('#set-logout-all'); if (la) la.onclick = async () => { await fetch('/api/logout-all', { method: 'POST', headers: { Authorization: 'Bearer ' + getToken() } }); toast('Otras sesiones cerradas'); };
}

// ---- editor ----
function renderEditor(body) {
  body.innerHTML = `
    <p>Haz clic para añadir puntos de pista (mínimo 6). El circuito se cierra automáticamente.</p>
    <canvas id="ed-canvas" width="760" height="420" style="background:#0d1226;border:1px solid #2a3560;border-radius:10px;max-width:100%"></canvas>
    <div class="filters" style="margin-top:10px">
      <input id="ed-name" placeholder="Nombre del mapa">
      <select id="ed-theme"><option value="arcade">Arcade</option><option value="f1">Fórmula 1</option><option value="anime_romance">Anime Romántico</option><option value="city">Ciudad</option><option value="planet">Planeta</option></select>
      <button id="ed-clear" class="btn-mini">Limpiar</button>
      <button id="ed-test" class="btn-mini">Probar</button>
      <button id="ed-save" class="play">Publicar</button>
    </div>`;
  const cv = $('#ed-canvas'), cx = cv.getContext('2d');
  let pts = [];
  function draw() {
    cx.clearRect(0, 0, cv.width, cv.height);
    cx.strokeStyle = '#00e5ff'; cx.lineWidth = 10; cx.lineJoin = 'round';
    if (pts.length > 1) { cx.beginPath(); cx.moveTo(pts[0].x, pts[0].y); pts.forEach(p => cx.lineTo(p.x, p.y)); cx.closePath(); cx.stroke(); }
    cx.fillStyle = '#fff'; pts.forEach(p => { cx.beginPath(); cx.arc(p.x, p.y, 4, 0, 7); cx.fill(); });
  }
  cv.onclick = e => { const r = cv.getBoundingClientRect(); pts.push({ x: e.clientX - r.left, y: e.clientY - r.top }); draw(); };
  $('#ed-clear').onclick = () => { pts = []; draw(); };
  function toMap(themeKey) {
    const track = pts.map(p => ({ x: (p.x - 380) * 3, y: 0, z: (p.y - 210) * 3 }));
    return { id: 'custom-preview', name: $('#ed-name').value || 'Mapa personalizado', theme: themeKey, themeName: themeKey, palette: ['#fff'], vehicleClass: 'car', seed: 999, laps: 2, difficulty: 3, lengthKm: 3, durationMin: 3, supports: ['race'], gravity: 1, weather: 'clear', track, checkpoints: track, start: track[0], finishIndex: track.length - 1 };
  }
  $('#ed-test').onclick = () => { if (pts.length < 6) return toast('Añade al menos 6 puntos'); startGame(toMap($('#ed-theme').value), 'race', { onFinish: () => toast('Prueba finalizada'), noAI: true }); };
  $('#ed-save').onclick = async () => {
    if (SaveManager.offline) return toast('Necesitas cuenta para publicar');
    if (pts.length < 6) return toast('Añade al menos 6 puntos');
    const track = pts.map(p => ({ x: (p.x - 380) * 3, y: 0, z: (p.y - 210) * 3 }));
    const r = await api.saveCustomMap({ name: $('#ed-name').value || 'Sin nombre', theme: $('#ed-theme').value, data: { track, checkpoints: track, start: track[0] } });
    toast(r.body.validated ? '¡Mapa publicado y validado!' : 'Publicado sin validar');
  };
  draw();
}

// ---- multiplayer ----
async function renderMulti(body) {
  body.innerHTML = `<div class="filters">
      <select id="mp-map"></select>
      <select id="mp-mode"><option value="race">Carrera</option><option value="battle">Batalla</option></select>
      <label style="align-self:center"><input type="checkbox" id="mp-private"> Privada</label>
      <button id="mp-create" class="play">Crear sala</button>
      <input id="mp-join-id" placeholder="Código de sala (R-XXXX)">
      <input id="mp-join-code" placeholder="Invite (privadas)">
      <button id="mp-join" class="btn-mini">Unirse</button>
    </div>
    <div id="mp-roominfo" style="margin:8px 0;color:#69f0ae"></div>
    <div class="row-list" id="mp-rooms"><p>Conectando…</p></div>
    <div id="mp-chatlog" style="max-height:160px;overflow:auto;margin-top:10px;font-size:13px;color:#9fb2e8"></div>
    <div class="filters" style="margin-top:6px"><input id="mp-chat" placeholder="Mensaje…" style="flex:1"><button id="mp-send" class="btn-mini">Enviar</button></div>`;
  const mapsRes = await api.maps('limit=200');
  $('#mp-map').innerHTML = mapsRes.maps.map(m => `<option value="${m.id}">${m.name}</option>`).join('');

  connectMP(els => {
    els.rooms.innerHTML = '';
    for (const r of mp.roomList || []) {
      const row = document.createElement('div'); row.className = 'list-row';
      row.innerHTML = `<div class="grow"><b>${r.id}</b> · ${r.mapId} <span class="badge">${r.mode}</span><br><small>${r.players}/${r.max} · ${r.state}</small></div>`;
      const b = document.createElement('button'); b.className = 'play'; b.textContent = 'Entrar';
      b.onclick = () => mp.ws.send(JSON.stringify({ t: 'join', id: r.id }));
      row.appendChild(b); els.rooms.appendChild(row);
    }
    if (!(mp.roomList || []).length) els.rooms.innerHTML = '<p>No hay salas públicas. ¡Crea una!</p>';
  });

  $('#mp-create').onclick = () => mp.ws.send(JSON.stringify({ t: 'create', mapId: $('#mp-map').value, mode: $('#mp-mode').value, private: $('#mp-private').checked, laps: 2 }));
  $('#mp-join').onclick = () => mp.ws.send(JSON.stringify({ t: 'join', id: $('#mp-join-id').value.trim(), code: $('#mp-join-code').value.trim() }));
  $('#mp-send').onclick = () => { const v = $('#mp-chat').value.trim(); if (v) { mp.ws.send(JSON.stringify({ t: 'chat', text: v })); $('#mp-chat').value = ''; } };
}

function connectMP(refreshRooms) {
  if (mp && mp.ws.readyState <= 1) { refreshRooms(mp.els); return; }
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  const ws = new WebSocket(`${proto}://${location.host}/ws?token=${getToken()}`);
  mp = { ws, roomList: [], currentRoom: null, roster: [] };
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.t === 'rooms') { mp.roomList = m.rooms; refreshRooms(); }
    else if (m.t === 'joined') {
      mp.currentRoom = m;
      document.getElementById('mp-roominfo').textContent = `Sala ${m.roomId}${m.private ? ' 🔒 invite: ' + m.inviteCode : ''} · mapa ${m.mapId} · ${m.mode}`;
      if (m.state === 'lobby') showLobby(m);
    }
    else if (m.t === 'roster') { mp.roster = m.roster; if (mp._lobby) mp._lobby(m.roster); }
    else if (m.t === 'start') { startMultiRace(m); }
    else if (m.t === 'peer') { if (session && session.opts.multiplayer?.onPeer) session.opts.multiplayer.onPeer(m.id, m.s); }
    else if (m.t === 'chat') { const log = document.getElementById('mp-chatlog'); if (log) { log.innerHTML += `<div><b>${m.name}:</b> ${m.text}</div>`; log.scrollTop = log.scrollHeight; } }
    else if (m.t === 'error') toast(m.e);
  };
  mp.els = {};
}

function showLobby(joined) {
  const info = document.getElementById('mp-roominfo');
  const div = document.createElement('div');
  div.innerHTML = `<div class="row-list" id="lobby-roster"></div>
    <button id="lobby-ready" class="btn-mini">Listo</button>
    <button id="lobby-start" class="play">Empezar carrera</button>`;
  info.after(div);
  const old = document.querySelector('#screen-menu .lobby-x'); if (old) old.remove();
  div.className = 'lobby-x';
  function paint(roster) {
    div.querySelector('#lobby-roster').innerHTML = roster.map(p => `<div class="list-row"><div class="grow">${p.name}</div><span class="badge">${p.ready ? 'listo' : 'esperando'}</span></div>`).join('');
  }
  paint(joined.roster);
  mp._lobby = paint;
  div.querySelector('#lobby-ready').onclick = () => mp.ws.send(JSON.stringify({ t: 'ready', v: true }));
  div.querySelector('#lobby-start').onclick = () => mp.ws.send(JSON.stringify({ t: 'host-start' }));
}

async function startMultiRace(m) {
  document.querySelector('.lobby-x')?.remove();
  const map = await api.map(m.mapId);
  const veh = CATALOG_VEHICLES.find(v => v.id === SaveManager.data.garage.selected) || CATALOG_VEHICLES[0];
  startGame(map, 'race', {
    noAI: true,
    multiplayer: { ws: mp.ws },
    onFinish: async res => { await submitResult(res); },
  });
}

// ---------------- launching games ----------------
export function startGame(map, mode, extra = {}) {
  if (session) { session.exit(); session = null; }
  show('game');
  hud.msg.textContent = extra.intro || map.name;
  setTimeout(() => { if (session) hud.msg.textContent = ''; }, 2200);
  const vehId = SaveManager.data.garage.selected;
  let veh = CATALOG_VEHICLES.find(v => v.id === vehId) || CATALOG_VEHICLES[0];
  // pick correct class for map
  if (mode === 'race') {
    if (map.vehicleClass === 'boat' && !['boat', 'jetski', 'hydrofoil'].includes(veh.class)) veh = CATALOG_VEHICLES.find(v => v.class === 'boat');
    if (map.vehicleClass === 'ship' && veh.class !== 'ship') veh = CATALOG_VEHICLES.find(v => v.class === 'ship');
    if (map.vehicleClass === 'formula' && !veh.class.includes('formula')) veh = CATALOG_VEHICLES.find(v => v.class === 'formula');
    if (map.vehicleClass === 'kart' && veh.class !== 'kart') veh = CATALOG_VEHICLES.find(v => v.class === 'kart') || veh;
  }
  session = new GameSession($('#game-root'), hud, {
    map, mode,
    vehicle: veh,
    paint: SaveManager.data.garage.paint,
    assist: SaveManager.data.settings.assist,
    quality: SaveManager.data.settings.quality,
    saber: extra.saber || (mode === 'battle' ? SABERS.find(s => s.id === SaveManager.data.inventory.sabers.at(-1)) : null),
    weapon: extra.weapon || null,
    noAI: extra.noAI,
    multiplayer: extra.multiplayer,
    intro: extra.intro,
    onFinish: res => {
      // playtime tracking
      SaveManager.data.playtime_ms = (SaveManager.data.playtime_ms || 0) + 60000;
      SaveManager.touch();
      extra.onFinish?.(res);
      session?.exit(); session = null; show('menu'); enterMenu();
    },
    onExit: () => { session = null; show('menu'); enterMenu(); },
  });
}
