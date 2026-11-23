// MingoVerse — world builder: turns map metadata into a Three.js scene.
// Instancing + LOD-friendly materials for mid-range PCs. On-demand per map.
import * as THREE from 'three';

const THEME_ENV = {
  anime_romance: { sky: ['#ffb3d9', '#ffe6f2'], fog: 0xffe0ee, ground: 0x8bc48a, deco: 'sakura', light: 0xfff0f5 },
  josei:         { sky: ['#d1c4e9', '#fff3e0'], fog: 0xe8dff5, ground: 0x9ccc9c, deco: 'sakura', light: 0xfff0f5 },
  shonen:        { sky: ['#ff7043', '#ffd54f'], fog: 0xffccbc, ground: 0xa5d6a7, deco: 'rock', light: 0xffffff },
  seinen:        { sky: ['#37474f', '#78909c'], fog: 0x546e7a, ground: 0x616161, deco: 'building', light: 0xcfd8dc },
  kodomo:        { sky: ['#4fc3f7', '#fff59d'], fog: 0xb3e5fc, ground: 0xaed581, deco: 'candy', light: 0xffffff },
  f1:            { sky: ['#64b5f6', '#e3f2fd'], fog: 0xbbdefb, ground: 0x90a4ae, deco: 'grandstand', light: 0xffffff },
  city:          { sky: ['#90caf9', '#eceff1'], fog: 0xcfd8dc, ground: 0x78909c, deco: 'building', light: 0xffffff },
  tokyo_night:   { sky: ['#0d1030', '#1a237e'], fog: 0x11163d, ground: 0x1a1f36, deco: 'neon', light: 0x8899ff },
  jurassic:      { sky: ['#a5d6a7', '#e8f5e9'], fog: 0xc8e6c9, ground: 0x33691e, deco: 'jungle', light: 0xf0fff0 },
  tech:          { sky: ['#020617', '#0d47a1'], fog: 0x06122e, ground: 0x0a1030, deco: 'server', light: 0x00e676 },
  sea:           { sky: ['#4fc3f7', '#b3e5fc'], fog: 0x81d4fa, ground: 0x0277bd, deco: 'buoy', light: 0xffffff, water: true },
  space_race:    { sky: ['#000006', '#0b0b22'], fog: 0x05050f, ground: 0x111127, deco: 'asteroid', light: 0x7c4dff, space: true },
  planet:        { sky: ['#3e2723', '#bf360c'], fog: 0x6d4c41, ground: 0x8d6e63, deco: 'rock', light: 0xffab40 },
  arena:         { sky: ['#455a64', '#cfd8dc'], fog: 0x90a4ae, ground: 0x5d4037, deco: 'cover', light: 0xffffff },
  arcade:        { sky: ['#ff4081', '#7c4dff'], fog: 0xff80ab, ground: 0xf48fb1, deco: 'candy', light: 0xffffff },
  scifi:         { sky: ['#10151f', '#263238'], fog: 0x182029, ground: 0x37474f, deco: 'scifi', light: 0x00e5ff },
};

export function buildScene(map) {
  const env = THEME_ENV[map.theme] || THEME_ENV.city;
  const scene = new THREE.Scene();
  scene.background = gradientTexture(env.sky);
  scene.fog = new THREE.Fog(env.fog, 200, 1400);

  const hemi = new THREE.HemisphereLight(env.light, 0x223344, 1.0);
  const sun = new THREE.DirectionalLight(0xffffff, env.space ? 0.3 : 1.1);
  sun.position.set(120, 220, 80);
  scene.add(hemi, sun);

  // track curve from waypoints
  const pts = map.track.map(p => new THREE.Vector3(p.x, p.y || 0, p.z));
  const curve = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.35);
  const samples = curve.getSpacedPoints(400);

  // road ribbon
  const roadGeo = buildRibbon(samples, map.vehicleClass === 'ship' ? 14 : 11);
  const roadMat = new THREE.MeshStandardMaterial({ color: map.theme === 'arcade' ? 0xffd54f : 0x2b2f3a, roughness: .9 });
  scene.add(new THREE.Mesh(roadGeo, roadMat));

  // ground (skip in space)
  if (!env.space && !env.water) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000),
      new THREE.MeshStandardMaterial({ color: env.ground, roughness: 1 }));
    g.rotation.x = -Math.PI / 2; g.position.y = -0.2;
    scene.add(g);
  } else if (env.water) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000, 60, 60),
      new THREE.MeshStandardMaterial({ color: 0x0288d1, roughness: .25, metalness: .4 }));
    w.rotation.x = -Math.PI / 2; w.userData.wave = true;
    scene.add(w);
    scene.userData.waterMesh = w;
  } else if (env.space) {
    addStars(scene);
  }

  // checkpoints gates
  const cpGroup = new THREE.Group();
  map.checkpoints.forEach((cp, i) => {
    const mat = new THREE.MeshBasicMaterial({ color: i === 0 ? 0xffffff : 0x00e5ff, transparent: true, opacity: .45 });
    const torus = new THREE.Mesh(new THREE.TorusGeometry(13, 0.7, 8, 24), mat);
    const v = pts[i % pts.length];
    const next = pts[(i + 1) % pts.length];
    torus.position.copy(v);
    torus.lookAt(next);
    cpGroup.add(torus);
  });
  scene.add(cpGroup);
  scene.userData.cpGroup = cpGroup;

  // start/finish line
  const finish = new THREE.Mesh(new THREE.BoxGeometry(26, 0.3, 4),
    new THREE.MeshBasicMaterial({ color: 0xffffff }));
  finish.position.copy(pts[0]);
  scene.add(finish);

  // decorations via instancing
  addDecor(scene, curve, env, map);

  return { scene, curve, samples, env };
}

function buildRibbon(points, width) {
  const geo = new THREE.BufferGeometry();
  const verts = [], idx = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const n = points[(i + 1) % points.length];
    const dir = new THREE.Vector3().subVectors(n, p).normalize();
    const side = new THREE.Vector3(dir.z, 0, -dir.x).multiplyScalar(width / 2);
    verts.push(p.x - side.x, p.y, p.z - side.z, p.x + side.x, p.y, p.z + side.z);
    if (i < points.length - 1) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function addDecor(scene, curve, env, map) {
  let proto, count = 160, scaleFn = () => 1;
  switch (env.deco) {
    case 'sakura': proto = sakuraTree(); break;
    case 'building': proto = buildingBox(); count = 90; break;
    case 'neon': proto = neonTower(); count = 80; break;
    case 'jungle': proto = palmTree(); count = 220; break;
    case 'candy': proto = candy(); break;
    case 'server': proto = serverRack(); count = 120; break;
    case 'rock': proto = rock(); count = 140; break;
    case 'asteroid': proto = rock(); count = 200; break;
    case 'buoy': proto = buoy(); count = 40; break;
    case 'cover': proto = crate(); count = 60; break;
    case 'grandstand': proto = stand(); count = 30; break;
    case 'scifi': proto = scifiPylon(); count = 70; break;
    default: proto = rock();
  }
  const mesh = new THREE.InstancedMesh(proto.geometry, proto.material, count);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const t = i / count;
    const p = curve.getPointAt(t);
    const ang = Math.random() * Math.PI * 2;
    const dist = 28 + Math.random() * 90;
    dummy.position.set(p.x + Math.cos(ang) * dist, env.space ? (Math.random() - .5) * 200 : 0, p.z + Math.sin(ang) * dist);
    const s = 0.6 + Math.random() * 1.4;
    dummy.scale.set(s, s * (env.deco === 'building' || env.deco === 'neon' ? 2 + Math.random() * 3 : 1), s);
    dummy.rotation.y = Math.random() * Math.PI * 2;
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  scene.add(mesh);
}

// small original low-poly prototypes
function mkMat(color, emissive = 0x000000) { return new THREE.MeshStandardMaterial({ color, emissive, roughness: .8 }); }
function sakuraTree() {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(.3, .5, 3), mkMat(0x6d4c41));
  trunk.position.y = 1.5;
  const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(2.2, 1), mkMat(0xffb7d5, 0x330011));
  crown.position.y = 4;
  const merged = mergeGroup([trunk, crown]);
  return merged;
}
function palmTree() { const t = new THREE.Mesh(new THREE.CylinderGeometry(.3, .6, 6), mkMat(0x795548)); t.position.y = 3; const c = new THREE.Mesh(new THREE.ConeGeometry(2.5, 2), mkMat(0x2e7d32)); c.position.y = 6.5; return mergeGroup([t, c]); }
function buildingBox() { const b = new THREE.Mesh(new THREE.BoxGeometry(8, 10, 8), mkMat(0x90a4ae)); b.position.y = 5; return b; }
function neonTower() { const b = new THREE.Mesh(new THREE.BoxGeometry(6, 14, 6), mkMat(0x1a237e, 0x0011aa)); b.position.y = 7; const l = new THREE.Mesh(new THREE.BoxGeometry(6.4, .5, .5), mkMat(0xff00ff, 0xaa0088)); l.position.y = 10; return mergeGroup([b, l]); }
function candy() { const c = new THREE.Mesh(new THREE.SphereGeometry(2, 10, 10), mkMat(0xff4081, 0x330011)); c.position.y = 2; return c; }
function serverRack() { const b = new THREE.Mesh(new THREE.BoxGeometry(2, 6, 1.5), mkMat(0x0d47a1, 0x002244)); b.position.y = 3; const led = new THREE.Mesh(new THREE.BoxGeometry(1.6, .2, .1), mkMat(0x00e676, 0x00e676)); led.position.set(0, 4, .8); return mergeGroup([b, led]); }
function rock() { const r = new THREE.Mesh(new THREE.DodecahedronGeometry(2, 0), mkMat(0x8d6e63)); r.position.y = 1; return r; }
function buoy() { const r = new THREE.Mesh(new THREE.SphereGeometry(1.5, 8, 8), mkMat(0xff5252, 0x330000)); r.position.y = .5; return r; }
function crate() { const c = new THREE.Mesh(new THREE.BoxGeometry(3, 3, 3), mkMat(0x5d4037)); c.position.y = 1.5; return c; }
function stand() { const s = new THREE.Mesh(new THREE.BoxGeometry(20, 8, 6), mkMat(0xef5350)); s.position.y = 4; return s; }
function scifiPylon() { const p = new THREE.Mesh(new THREE.CylinderGeometry(.5, 2, 12), mkMat(0x263238, 0x003344)); p.position.y = 6; return p; }

function mergeGroup(children) {
  // simple approach: return group wrapped as {geometry, material} by baking transforms
  const geos = children.map(c => { const g = c.geometry.clone(); g.applyMatrix4(c.matrixWorld || new THREE.Matrix4()); c.updateMatrix(); g.applyMatrix4(c.matrix); return g; });
  const merged = mergeGeometries(geos);
  const mat = children[0].material;
  return { geometry: merged, material: mat };
}
function mergeGeometries(geos) {
  let total = 0; const nonIndexed = geos.map(g => g.index ? g.toNonIndexed() : g);
  nonIndexed.forEach(g => total += g.attributes.position.count);
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3);
  let off = 0;
  for (const g of nonIndexed) {
    pos.set(g.attributes.position.array, off * 3);
    if (g.attributes.normal) nor.set(g.attributes.normal.array, off * 3);
    off += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.computeVertexNormals();
  return out;
}

function gradientTexture(colors) {
  const c = document.createElement('canvas'); c.width = 2; c.height = 128;
  const ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, colors[0]); grad.addColorStop(1, colors[1]);
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 2, 128);
  const tex = new THREE.CanvasTexture(c);
  return tex;
}

function addStars(scene) {
  const g = new THREE.BufferGeometry();
  const n = 1500, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = (Math.random() - .5) * 3000; arr[i * 3 + 1] = (Math.random() - .5) * 3000; arr[i * 3 + 2] = (Math.random() - .5) * 3000; }
  g.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.4 })));
}

// vehicle meshes per class (original primitives)
export function makeVehicleMesh(kind, color = 0xff5252) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: .4, metalness: .5 });
  if (kind === 'formula') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.6, .45, 4.4), bodyMat); body.position.y = .5;
    const wing = new THREE.Mesh(new THREE.BoxGeometry(2.2, .1, .8), bodyMat); wing.position.set(0, .9, -1.9);
    const fw = new THREE.Mesh(new THREE.BoxGeometry(1.6, .1, .6), bodyMat); fw.position.set(0, .45, 2.2);
    const wheels = wheelSet(0.42, [ [-0.9,.42,1.5],[0.9,.42,1.5],[-1.05,.42,-1.5],[1.05,.42,-1.5] ]);
    g.add(body, wing, fw, ...wheels);
  } else if (kind === 'boat') {
    const hull = new THREE.Mesh(new THREE.BoxGeometry(2.4, .8, 6), bodyMat); hull.position.y = .4;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.6, .8, 2), new THREE.MeshStandardMaterial({ color: 0xffffff })); cab.position.set(0, 1.1, -.8);
    g.add(hull, cab);
  } else if (kind === 'ship') {
    const hull = new THREE.Mesh(new THREE.ConeGeometry(1.2, 5, 6), bodyMat); hull.rotation.x = Math.PI / 2;
    const w1 = new THREE.Mesh(new THREE.BoxGeometry(4, .15, 1.4), bodyMat); w1.position.z = -.8;
    const eng = new THREE.Mesh(new THREE.SphereGeometry(.6, 8, 8), new THREE.MeshStandardMaterial({ color: 0x00e5ff, emissive: 0x0088aa })); eng.position.z = -2.4;
    g.add(hull, w1, eng);
  } else if (kind === 'kart') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.4, .5, 2.4), bodyMat); body.position.y = .45;
    const wheels = wheelSet(.35, [[-.8,.35,.9],[.8,.35,.9],[-.8,.35,-.9],[.8,.35,-.9]]);
    g.add(body, ...wheels);
  } else { // generic car/gt/super/rally/offroad/classic
    const body = new THREE.Mesh(new THREE.BoxGeometry(2, .8, 4.6), bodyMat); body.position.y = .8;
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.7, .7, 2.2), new THREE.MeshStandardMaterial({ color: 0x111122, roughness: .1, metalness: .8 })); top.position.set(0, 1.5, -.2);
    const wheels = wheelSet(.5, [[-1,.5,1.5],[1,.5,1.5],[-1,.5,-1.5],[1,.5,-1.5]]);
    g.add(body, top, ...wheels);
  }
  return g;
}

function wheelSet(r, positions) {
  const geo = new THREE.CylinderGeometry(r, r, .35, 10);
  const mat = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: .9 });
  return positions.map(p => { const m = new THREE.Mesh(geo, mat); m.rotation.z = Math.PI / 2; m.position.set(...p); return m; });
}

export function makeCharacterMesh(color = 0x4fc3f7) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(.4, 1, 4, 8), new THREE.MeshStandardMaterial({ color }));
  body.position.y = 1.1;
  const head = new THREE.Mesh(new THREE.SphereGeometry(.32, 10, 10), new THREE.MeshStandardMaterial({ color: 0xffe0b2 }));
  head.position.y = 2.1;
  g.add(body, head);
  return g;
}

export function makeSaberMesh(colorHex = '#4fc3f7') {
  const g = new THREE.Group();
  const hilt = new THREE.Mesh(new THREE.CylinderGeometry(.05, .06, .5, 8), new THREE.MeshStandardMaterial({ color: 0x999999, metalness: .9 }));
  const blade = new THREE.Mesh(new THREE.CylinderGeometry(.045, .045, 2.6, 8),
    new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: .85 }));
  blade.position.y = 1.55;
  const glow = new THREE.PointLight(colorHex, 1.2, 6); glow.position.y = 1.5;
  g.add(hilt, blade, glow);
  g.userData.blade = blade;
  return g;
}
