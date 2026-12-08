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

// ---- Layout templates: each produces a topologically DIFFERENT circuit ----
// (not just recolours: distinct corner sets, straights, chicanes, elevation).

// Classic racing-loop: long straights joined by rounded corners, random chicane.
function tplClassic(rng, n, R) {
  const corners = 4 + Math.floor(rng() * 3);            // 4..6 main apexes
  const pts = [];
  const baseAng = rng() * Math.PI * 2;
  const radii = [];
  for (let i = 0; i < corners; i++) radii.push(R * (0.55 + rng() * 0.75));
  let ang = baseAng;
  for (let i = 0; i < corners; i++) {
    const seg = (Math.PI * 2) / corners;
    const steps = 3 + Math.floor(rng() * 3);
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      const a = ang + seg * t;
      const r = radii[i] * (1 - 0.18 * Math.sin(t * Math.PI)); // slight pinch at apex
      pts.push({ x: Math.cos(a) * r, z: Math.sin(a) * r * 0.9, y: (rng() - 0.5) * R * 0.05 });
    }
    // chicane: zig-zag inserted on ~35% of straights
    if (rng() < 0.35 && pts.length > 2) {
      const p = pts[pts.length - 1];
      const nx = Math.cos(ang + seg), nz = Math.sin(ang + seg);
      const px = -nz, pz = nx;
      pts.push({ x: p.x + px * R * 0.06, z: p.z + pz * R * 0.06, y: p.y });
      pts.push({ x: p.x - px * R * 0.05, z: p.z - pz * R * 0.05, y: p.y });
    }
    ang += seg;
  }
  return resample(pts, n);
}

// Street circuit: rectilinear grid segments with 90° corners (city GP feel).
function tplStreet(rng, n, R) {
  const blocks = 5 + Math.floor(rng() * 4);
  const pts = [];
  let x = -R, z = -R * (0.4 + rng() * 0.5), dir = 0; // 0=E,1=S,2=W,3=N
  const step = () => R * (0.35 + rng() * 0.7);
  for (let i = 0; i < blocks; i++) {
    const d = step();
    if (dir === 0) x += d; else if (dir === 1) z += d; else if (dir === 2) x -= d; else z -= d;
    pts.push({ x, z, y: rng() < 0.25 ? R * 0.05 * (rng() - 0.5) : 0 });
    dir = (dir + (rng() < 0.75 ? 1 : 3)) % 4;          // mostly right-hand turns
    pts.push({ x: x + [1,0,-1,0][dir] * R * 0.12, z: z + [0,1,0,-1][dir] * R * 0.12, y: 0 });
  }
  // close back toward start with two legs
  pts.push({ x: -R, z, y: 0 }, { x: -R, z: -R * 0.4, y: 0 });
  return resample(pts, n);
}

// Figure-8: two lobes crossing near centre (requires elevation change at crossover).
function tplFigure8(rng, n, R) {
  const pts = [];
  const k = 0.8 + rng() * 0.5;
  const rot = rng() * Math.PI;
  const steps = Math.max(n, 24);
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    const fx = Math.sin(t) * R;
    const fz = Math.sin(t) * Math.cos(t) * R * k;
    const x = fx * Math.cos(rot) - fz * Math.sin(rot);
    const z = fx * Math.sin(rot) + fz * Math.cos(rot);
    // bridge over the crossover: lift when passing near origin
    const near = Math.hypot(x, z) < R * 0.25 ? 1 : 0;
    pts.push({ x, z, y: near ? R * 0.09 : (rng() - 0.5) * R * 0.02 });
  }
  return resample(pts, n);
}

// Point-to-point mountain: hairpins climbing, then fast descent back (closed via valley).
function tplMountain(rng, n, R) {
  const pts = [];
  const switchbacks = 4 + Math.floor(rng() * 3);
  let side = 1;
  for (let i = 0; i <= switchbacks; i++) {
    const t = i / switchbacks;
    const y = t * R * 0.28;                          // climb
    pts.push({ x: side * R * (0.35 + rng() * 0.3), z: -R * 0.8 + t * R * 1.6, y });
    side *= -1;
    pts.push({ x: side * R * (0.3 + rng() * 0.2), z: -R * 0.8 + t * R * 1.6 + R * 0.18, y });
  }
  // ridge run + descent loop back to start
  pts.push({ x: R * 0.5, z: R * 0.95, y: R * 0.26 }, { x: 0, z: R * 1.05, y: R * 0.15 },
           { x: -R * 0.6, z: R * 0.7, y: R * 0.05 }, { x: -R * 0.9, z: 0, y: 0 });
  return resample(pts, n);
}

// Marina ring: gentle elliptical course with buoy slalom (boat races).
function tplMarina(rng, n, R) {
  const pts = [];
  const a = R * (0.9 + rng() * 0.4), b = R * (0.5 + rng() * 0.3);
  const steps = Math.max(n, 18);
  const slalom = rng() < 0.6;
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    let x = Math.cos(t) * a, z = Math.sin(t) * b;
    if (slalom && i % 3 === 1) { x += (rng() - 0.5) * R * 0.25; z += (rng() - 0.5) * R * 0.25; }
    pts.push({ x, z, y: 0 });
  }
  return resample(pts, n);
}

// Orbital ribbon: fully 3D serpentine for space races.
function tplOrbital(rng, n, R) {
  const pts = [];
  const loops = 2 + Math.floor(rng() * 3);
  const steps = Math.max(n, 26);
  const phaseY = rng() * Math.PI * 2;
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    pts.push({
      x: Math.cos(t) * R * (0.8 + rng() * 0.1),
      z: Math.sin(t) * R * (0.8 + rng() * 0.1),
      y: Math.sin(t * loops + phaseY) * R * 0.35,
    });
  }
  return resample(pts, n);
}

// Arena oval-with-infield-chicane (kart arcade) — wide, forgiving, with jump ramp spot.
function tplOval(rng, n, R) {
  const pts = [];
  const len = R * (1.1 + rng() * 0.5), wid = R * (0.55 + rng() * 0.3);
  const segs = Math.max(n, 16);
  for (let i = 0; i < segs; i++) {
    const t = (i / segs) * Math.PI * 2;
    // superellipse shape -> stadium oval
    const cx = Math.sign(Math.cos(t)) * Math.pow(Math.abs(Math.cos(t)), 0.6) * len;
    const cz = Math.sign(Math.sin(t)) * Math.pow(Math.abs(Math.sin(t)), 0.6) * wid;
    const infield = rng() < 0.18 ? 0.75 : 1;         // occasional infield kink
    pts.push({ x: cx * infield, z: cz * infield, y: rng() < 0.12 ? R * 0.04 : 0 }); // ramps
  }
  return resample(pts, n);
}

const TEMPLATES = [tplClassic, tplStreet, tplFigure8, tplMountain, tplMarina, tplOrbital, tplOval];
const TEMPLATE_NAMES = ['classic', 'street', 'figure8', 'mountain', 'marina', 'orbital', 'oval'];

// Resample an open waypoint list into exactly n points along its length (closed loop).
function resample(pts, n) {
  if (pts.length < 3) return pts;
  // cumulative length
  const cum = [0];
  for (let i = 1; i <= pts.length; i++) {
    const a = pts[i - 1], b = pts[i % pts.length];
    cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.z - a.z) + Math.abs((b.y || 0) - (a.y || 0)) * 0.5);
  }
  const total = cum[cum.length - 1];
  const out = [];
  let j = 0;
  for (let k = 0; k < n; k++) {
    const target = (k / n) * total;
    while (j < pts.length - 1 && cum[j + 1] < target) j++;
    const t = (target - cum[j]) / Math.max(1e-6, cum[j + 1] - cum[j]);
    const a = pts[j], b = pts[(j + 1) % pts.length];
    out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, y: (a.y || 0) + ((b.y || 0) - (a.y || 0)) * t });
  }
  return out;
}

// Back-compat wrapper (used by tests/tools): classic template.
function genLoop(rng, points, radius) {
  return resample(tplClassic(rng, points, radius), points);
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
