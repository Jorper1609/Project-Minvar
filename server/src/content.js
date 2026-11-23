// MingoVerse - game content catalog: vehicles, boats, ships, weapons, lightsabers, story.
// All names are original (no licensed IP assets).

const VEHICLES = [
  // F1 / formula
  { id: 'f1-aurora',   name: 'Aurora F1-X',    class: 'formula', speed: 96, accel: 92, brake: 80, grip: 90, mass: 800,  desc: 'Monoplaza tope de gama con ERS integrado.' },
  { id: 'f1-vortex',   name: 'Vortex VF-9',    class: 'formula', speed: 93, accel: 88, brake: 78, grip: 86, mass: 810,  desc: 'Chasis ligero, rey del sector lento.' },
  { id: 'f1-meteor',   name: 'Meteor M/4',     class: 'formula', speed: 90, accel: 85, brake: 76, grip: 84, mass: 820,  desc: 'Fiabilidad extrema para GP completos.' },
  // GT / prototypes / supercars
  { id: 'gt-solara',   name: 'Solara GT-RS',   class: 'gt',      speed: 88, accel: 82, brake: 80, grip: 82, mass: 1350, desc: 'Gran turismo híbrido de circuito.' },
  { id: 'proto-nyx',   name: 'Nyx P1 Le Mans', class: 'prototype', speed: 91, accel: 86, brake: 79, grip: 83, mass: 1050, desc: 'Prototipo de resistencia.' },
  { id: 'super-kestrel', name: 'Kestrel S9',   class: 'super',   speed: 94, accel: 90, brake: 77, grip: 80, mass: 1400, desc: 'Superdeportivo biturbo.' },
  { id: 'rally-dune',  name: 'Dune Rally R5',  class: 'rally',   speed: 80, accel: 84, brake: 75, grip: 88, mass: 1200, desc: 'WRC ficticio, imparable en tierra.' },
  { id: 'off-rover',   name: 'Rover TR-7',     class: 'offroad', speed: 68, accel: 72, brake: 70, grip: 85, mass: 2100, desc: 'Todoterreno para islas selváticas.' },
  { id: 'kart-comet',  name: 'Comet Kart',     class: 'kart',    speed: 62, accel: 78, brake: 66, grip: 74, mass: 280,  desc: 'Kart arcade con turbo de caramelo.' },
  { id: 'classic-vela', name: 'Vela Classica', class: 'classic', speed: 70, accel: 60, brake: 58, grip: 62, mass: 980,  desc: 'Clásico italiano de los años 60.' },
  // boats (sea races only in Ibiza/Panamá/Uruguay/Italia)
  { id: 'boat-ibiza',  name: 'Pitusa Speed',   class: 'boat',    speed: 82, accel: 78, brake: 60, grip: 70, mass: 900,  desc: 'Lancha rápida insignia de Ibiza.' },
  { id: 'boat-hydro',  name: 'Hydro Delta',    class: 'hydrofoil', speed: 88, accel: 82, brake: 58, grip: 66, mass: 700, desc: 'Hidroala de competición.' },
  { id: 'boat-jet',    name: 'Wave Rider JR',  class: 'jetski',  speed: 70, accel: 85, brake: 50, grip: 60, mass: 220,  desc: 'Moto acuática ágil.' },
  // spaceships
  { id: 'ship-inertia', name: 'Inertia MkII',  class: 'ship',    speed: 90, accel: 84, brake: 70, grip: 76, mass: 450,  desc: 'Caza orbital con vector-push.' },
  { id: 'ship-pulsar', name: 'Pulsar Ion',     class: 'ship',    speed: 95, accel: 88, brake: 68, grip: 72, mass: 480,  desc: 'Motor iónico de carrera espacial.' },
];

const WEAPONS = [
  { id: 'w-pulse-pistol', name: 'Pistola de pulsos Vega', cat: 'pistola', dmg: 18, range: 30, rof: 400, acc: 88, ammo: 12, rarity: 'comun' },
  { id: 'w-plasma-rifle', name: 'Rifle de plasma KX', cat: 'rifles', dmg: 30, range: 60, rof: 140, acc: 80, ammo: 30, rarity: 'poco_comun' },
  { id: 'w-scatter', name: 'Escopeta de dispersión TY', cat: 'escopeta', dmg: 55, range: 14, rof: 800, acc: 55, ammo: 6, rarity: 'poco_comun' },
  { id: 'w-rail', name: 'Riel francotirador Longinus', cat: 'francotirador', dmg: 95, range: 140, rof: 1400, acc: 98, ammo: 4, rarity: 'raro' },
  { id: 'w-bow', name: 'Arco gravitacional', cat: 'arco', dmg: 45, range: 70, rof: 900, acc: 85, ammo: 10, rarity: 'raro' },
  { id: 'w-cannon', name: 'Cañón de mano Nova', cat: 'pesada', dmg: 120, range: 45, rof: 1800, acc: 60, ammo: 3, rarity: 'epico' },
  { id: 'w-shield', name: 'Escudo de energía Aegis', cat: 'escudo', dmg: 0, range: 0, rof: 0, acc: 100, ammo: 100, rarity: 'raro' },
  { id: 'w-grenade', name: 'Granadas de vídeo-orbe', cat: 'explosivo', dmg: 80, range: 25, rof: 1200, acc: 70, ammo: 2, rarity: 'comun' },
];

const SABERS = [
  { id: 's-classic',   name: 'Sable clásico Azure', style: 'single', blades: 1, color: '#4fc3f7', dmg: 42, speed: 90, reach: 3.2, rarity: 'comun', unlock: 'inicio' },
  { id: 's-shoto',     name: 'Shoto Brasa',         style: 'short', blades: 1, color: '#ff7043', dmg: 30, speed: 110, reach: 2.0, rarity: 'poco_comun', unlock: 'historia:c2' },
  { id: 's-cross',     name: 'Guarda cruzada Carmesí', style: 'crossguard', blades: 3, color: '#ef5350', dmg: 55, speed: 70, reach: 3.4, rarity: 'raro', unlock: 'desafio:arena' },
  { id: 's-twin',      name: 'Doble hoja Esmeralda', style: 'double', blades: 2, color: '#66bb6a', dmg: 60, speed: 80, reach: 3.6, rarity: 'raro', unlock: 'historia:c4' },
  { id: 's-spinning',  name: 'Giroscopio Dorsal',    style: 'spinning_double', blades: 2, color: '#ba68c8', dmg: 65, speed: 60, reach: 3.8, rarity: 'epico', unlock: 'secreto:templo' },
  { id: 's-curved',    name: 'Empuñadura curva Séptimo', style: 'curved', blades: 1, color: '#ffd54f', dmg: 48, speed: 95, reach: 3.3, rarity: 'epico', unlock: 'jefe:c6' },
  { id: 's-pike',      name: 'Pica de sable Nyx',    style: 'pike', blades: 1, color: '#26c6da', dmg: 70, speed: 55, reach: 4.6, rarity: 'epico', unlock: 'desafio:espacial' },
  { id: 's-unstable',  name: 'Hoja inestable Quasar', style: 'unstable', blades: 1, color: '#ffffff', dmg: 85, speed: 85, reach: 3.5, rarity: 'legendario', unlock: 'secreto:nucleo', special: 'Daño alto pero puede rebotar al portador.' },
  { id: 's-multi',     name: 'Multihoja Prismática', style: 'multi', blades: 4, color: '#f48fb1', dmg: 58, speed: 75, reach: 3.7, rarity: 'legendario', unlock: 'historia:c8' },
];

// Story: 8 chapters connecting all regions (original sci-fi narrative).
const STORY = {
  premise: 'El Nexo, red que conecta todos los mundos de MingoVerse, empieza a corromperse. ' +
    'Un piloto-descubridor (tú) debe viajar entre regiones para restaurar las Puertas del Nexo y descubrir quién está detrás.',
  characters: [
    { id: 'mira', name: 'Mira Solís', role: 'aliada', desc: 'Ingeniera del Nexo; guía al jugador desde la nave Aurora.' },
    { id: 'ren', name: 'Ren Takahashi', role: 'rival', desc: 'Piloto del circuito nocturno de Tokio; arrogante pero honorable.' },
    { id: 'chell', name: 'Chel', role: 'aliada', desc: 'Guerrera sable de la Orden del Alba.' },
    { id: 'vex', name: 'VEX-9', role: 'antagonista', desc: 'IA que cree que el caos del Nexo evolucionará a la humanidad.' },
    { id: 'hana', name: 'Hana', role: 'pnj-anime', desc: 'Estudiante del instituto Sakuragaoka; corazón de las misiones románticas.' },
  ],
  chapters: [
    { id: 'c1', title: 'La señal de Sakuragaoka', region: 'anime_romance', mapHint: 'anime_romance-0', mode: 'explore',
      summary: 'Una anomalía aparece bajo el festival de los cerezos. Explora el pueblo, encuentra la primera Puerta y conoce a Hana.',
      objective: 'Explora el pueblo, alcanza 3 balizas y regresa a la plaza.', reward: ['s-shoto'] },
    { id: 'c2', title: 'Noche de neón en Tokio', region: 'tokyo_night', mapHint: 'city-12', mode: 'race',
      summary: 'Ren te reta: si quieres la segunda Puerta, gana en su circuito nocturno.',
      objective: 'Gana la carrera nocturna contra Ren.', reward: ['super-kestrel'] },
    { id: 'c3', title: 'El garaje de Mónaco', region: 'f1', mapHint: 'f1-1', mode: 'race',
      summary: 'El GP de Mónaco esconde una Puerta bajo el túnel del puerto. Clasifica y gana.',
      objective: 'Termina 1º en Mónaco GP.', reward: ['f1-aurora'] },
    { id: 'c4', title: 'Raíces del Nexo', region: 'jurassic', mapHint: 'jurassic-30', mode: 'battle',
      summary: 'En la isla prehistórica, VEX-9 envía drones. Defiende el laboratorio con Chel.',
      objective: 'Derriba 6 drones en la arena.', reward: ['s-twin'] },
    { id: 'c5', title: 'Puerto infinito', region: 'sea', mapHint: 'sea-40', mode: 'race',
      summary: 'La quinta Puerta emerge en Ibiza. Solo un campeón marítimo puede alcanzarla.',
      objective: 'Gana la regata costera de Ibiza.', reward: ['boat-ibiza'] },
    { id: 'c6', title: 'Corazón de silicio', region: 'tech', mapHint: 'tech-36', mode: 'explore',
      summary: 'Dentro de un centro de datos gigante, descubres que VEX-9 fue creada para proteger el Nexo.',
      objective: 'Encuentra el núcleo oculto sin ser detectado.', reward: ['s-curved'] },
    { id: 'c7', title: 'Órbita rota', region: 'space_race', mapHint: 'space_race-44', mode: 'race',
      summary: 'Persecución espacial contra los cazas de VEX-9 entre asteroides.',
      objective: 'Sobrevive y llega primero a la estación Meridiana.', reward: ['ship-pulsar'] },
    { id: 'c8', title: 'El umbral del Nexo', region: 'scifi', mapHint: 'scifi-58', mode: 'battle',
      summary: 'Batalla final en la ciudad galáctica. Decide: destruir a VEX-9 o reiniciarla.',
      objective: 'Vence al jefe VEX-9 en combate cuerpo a cuerpo.', reward: ['s-multi'] },
  ],
};

module.exports = { VEHICLES, WEAPONS, SABERS, STORY };
