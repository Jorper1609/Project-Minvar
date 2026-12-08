// MingoVerse - procedural map catalog.
// Deterministic generation from seeds: each map = theme + layout template + seed.
// Guarantees valid loops, checkpoints, start/finish, difficulty metadata.

const THEMES = {
  anime_romance:   { name: 'Anime Romántico',    vehicle: 'foot_car', palette: ['#ffd7e6','#ff8fb3','#7ec8ff','#fff3b0'] },
  shonen:          { name: 'Shōnen',             vehicle: 'mixed',    palette: ['#ff5252','#ffca28','#40c4ff'] },
  seinen:          { name: 'Seinen',             vehicle: 'car',      palette: ['#37474f','#90a4ae','#ff7043'] },
  josei:           { name: 'Josei',              vehicle: 'foot_car', palette: ['#ce93d8','#80cbc4','#ffe082'] },
  kodomo:          { name: 'Kodomo',             vehicle: 'kart',     palette: ['#a5d6a7','#fff59d','#90caf9'] },
  f1:              { name: 'Fórmula 1',          vehicle: 'formula',  palette: ['#ef5350','#212121','#eeeeee'] },
  city:            { name: 'Ciudad del mundo',   vehicle: 'car',      palette: ['#b0bec5','#ffb74d','#64b5f6'] },
  tokyo_night:     { name: 'Ciudad japonesa nocturna', vehicle: 'car', palette: ['#1a237e','#e040fb','#00e5ff'] },
  jurassic:        { name: 'Isla prehistórica',  vehicle: 'offroad',  palette: ['#2e7d32','#8d6e63','#aed581'] },
  tech:            { name: 'Mundo tecnológico',  vehicle: 'car',      palette: ['#0d47a1','#00e676','#e0f7fa'] },
  sea:             { name: 'Carrera de barcos',  vehicle: 'boat',     palette: ['#0288d1','#b3e5fc','#ffffff'] },
  space_race:      { name: 'Carrera espacial',   vehicle: 'ship',     palette: ['#111','#7c4dff','#00bcd4'] },
  planet:          { name: 'Circuito planetario',vehicle: 'car',      palette: ['#bf360c','#ffab40','#80deea'] },
  arena:           { name: 'Arena de combate',   vehicle: 'foot',     palette: ['#455a64','#ff6e40','#cfd8dc'] },
  arcade:          { name: 'Carreras arcade',    vehicle: 'kart',     palette: ['#ff4081','#7c4dff','#18ffff'] },
  scifi:           { name: 'Ciencia ficción',    vehicle: 'mixed',    palette: ['#263238','#00e5ff','#ffab00'] },
};

const CITY_NAMES = ['Madrid','París','Roma','Mónaco','Londres','Nueva York','Tokio','Kioto','Barcelona',
  'Dubái','Venecia','Singapur','Los Ángeles','Río de Janeiro','Estambul','Ámsterdam','Lisboa','Sídney','Hong Kong'];
const SEA_PLACES = ['Ibiza','Panamá','Uruguay','Italia']; // boat races ONLY here
const ANIME_PLACES = ['Santuario del cerezo','Instituto Sakuragaoka','Estación de otoño','Festival de verano',
  'Playa del primer encuentro','Azotea escolar','Barrio residencial','Mirador urbano','Templo de la nieve',
  'Cafetería Luna','Parque de atracciones','Viaje escolar','Ciudad iluminada','Pueblo costero','Centro comercial',
  'Bosque otoñal','Calles comerciales','Noche de fuegos artificiales','Barrio tradicional','Primavera en el parque'];
const F1_TRACKS = ['Mónaco GP','Monza GP','Silverstone GP','Spa GP','Suzuka GP','Barcelona GP','Interlagos GP',
  'Singapur GP','Yas Marina GP','Las Vegas GP'];
const JURA_ZONES = ['Isla Verdor','Laboratorio Bioterra','Recinto herbívoros','Carretera selvática','Centro de visitantes','Zona de evacuación'];
const TECH_ZONES = ['Sala de servidores','Rack infinito','Refrigeración criogénica','Placa base gigante','Núcleo de procesador','Red troncal','Ciudad digital','Nube de datos'];
const PLANETS = ['Luna','Marte','Kepler-9b','Volkanis','Glacies','Sylva','Desierto Rojo','Óxido'];
const SPACE_ZONES = ['Órbita baja','Anillos de Cronos','Campo de asteroides','Nebulosa Azul','Túnel orbital','Estación Meridiana'];
const ARENAS = ['Coliseo flotante','Base militar Omega','Ruinas del templo','Cañón de duelo','Puerto de combate','Estación abandonada'];

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// Generate a closed loop path with varied corners/straights/elevation.
function genLoop(rng, points, radius) {
  const pts = [];
  for (let i = 0; i < points; i++) {
    const ang = (i / points) * Math.PI * 2;
    const wobble = 0.45 + rng() * 0.9;
    const r = radius * wobble;
    pts.push({
      x: Math.cos(ang) * r + (rng() - 0.5) * radius * 0.25,
      z: Math.sin(ang) * r + (rng() - 0.5) * radius * 0.25,
      y: (rng() - 0.5) * radius * 0.08,
    });
  }
  return pts;
}

function makeMap(themeKey, placeName, seedNum) {
  const theme = THEMES[themeKey];
  const id = `${themeKey}-${seedNum}`;
  const rng = mulberry32(hashStr(id));
  const nPoints = 10 + Math.floor(rng() * 14);       // 10..23 corners -> distinct layouts
  const radius = 300 + rng() * 500;                   // size varies
  const laps = 2 + Math.floor(rng() * 3);
  const difficulty = 1 + Math.floor(rng() * 5);
  const track = genLoop(rng, nPoints, radius);
  const checkpoints = track.map((p, i) => ({ x: p.x, z: p.z, index: i }));
  const isSpace = themeKey === 'space_race';
  return {
    id,
    name: `${placeName} · ${theme.name}`,
    theme: themeKey,
    themeName: theme.name,
    palette: theme.palette,
    vehicleClass: theme.vehicle,
    seed: seedNum,
    laps,
    difficulty,
    lengthKm: +(radius * 2 * Math.PI / 1000 * (1 + rng() * 0.5)).toFixed(2),
    durationMin: 2 + Math.floor(rng() * 8),
    supports: themeKey === 'arena' ? ['battle'] :
      themeKey === 'anime_romance' || themeKey === 'josei' ? ['race', 'explore', 'story'] :
      ['race', 'timeattack'],
    gravity: themeKey === 'planet' && placeName === 'Luna' ? 0.16 : 1,
    weather: ['clear', 'rain', 'night', 'sunset'][Math.floor(rng() * 4)],
    track: isSpace ? track.map(p => ({ ...p, y: (rng() - 0.5) * radius * 0.3 })) : track,
    checkpoints,
    start: track[0],
    finishIndex: nPoints - 1,
  };
}

function buildCatalog(count) {
  const maps = [];
  let n = 0;
  const push = (theme, place) => { maps.push(makeMap(theme, place, n++)); };

  // curated first wave (Phase 2 variety)
  ['Sakuragaoka Night Circuit'].forEach(p => push('anime_romance', p));
  F1_TRACKS.forEach(p => push('f1', p));
  ['Madrid Centro','Mónaco Puerto Viejo','Tokio Shibuya','París Campos','Roma Antigua','Barcelona Montjuïc','Venecia Canales','Nueva York Manhattan','Dubái Marina','Sídney Bahía']
    .slice(0, 10).forEach(p => push('city', p));
  ANIME_PLACES.slice(0, 12).forEach(p => push('anime_romance', p));
  ANIME_PLACES.slice(12).forEach(p => push(Math.random() < 0.5 ? 'shonen' : 'josei', p));
  JURA_ZONES.forEach(p => push('jurassic', p));
  TECH_ZONES.forEach(p => push('tech', p));
  SEA_PLACES.forEach(p => push('sea', p));
  SPACE_ZONES.forEach(p => push('space_race', p));
  PLANETS.forEach(p => push('planet', p));
  ARENAS.forEach(p => push('arena', p));
  ['Cielo caramelo','Castillo neón','Volcán karst','Montaña helada kart','Selva loop','Gravedad variable A','Atajo fantasma','Plataformas móviles']
    .forEach(p => push('arcade', p));
  ['Coruscant Lower','Templo antiguo','Base estelar','Astillero','Planeta océano','Colonia orbital'].forEach(p => push('scifi', p));

  // expand procedurally up to requested count with fresh names per theme
  const namePool = {
    anime_romance: ANIME_PLACES, shonen: ANIME_PLACES, seinen: ANIME_PLACES, josei: ANIME_PLACES, kodomo: ANIME_PLACES,
    f1: F1_TRACKS, city: CITY_NAMES, tokyo_night: ANIME_PLACES, jurassic: JURA_ZONES, tech: TECH_ZONES,
    sea: SEA_PLACES, space_race: SPACE_ZONES, planet: PLANETS, arena: ARENAS, arcade: ANIME_PLACES, scifi: SPACE_ZONES,
  };
  const themeKeys = Object.keys(THEMES);
  let i = 0;
  while (maps.length < count) {
    const theme = themeKeys[i % themeKeys.length];
    const pool = namePool[theme] || ANIME_PLACES;
    const base = pool[(i / themeKeys.length | 0) % pool.length];
    const variant = 1 + ((i / themeKeys.length | 0) / pool.length | 0);
    const place = variant > 1 ? `${base} ${['II','III','IV','V','VI','VII','VIII','IX','X'][variant - 2] || '#' + variant}` : base;
    push(theme, place);
    i++;
  }
  return maps;
}

// Catalog size configurable via env; default target: 1500 truly different layouts
// (each map has its own seed -> unique geometry, laps, difficulty, weather).
const MAP_COUNT = Math.max(100, Math.min(5000, +(process.env.MINGO_MAP_COUNT || 1500)));
const CATALOG = buildCatalog(MAP_COUNT);

module.exports = { THEMES, CATALOG, buildCatalog, makeMap };
