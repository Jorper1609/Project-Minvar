// MingoVerse — game session: race / battle / explore modes with 3D rendering.
import * as THREE from 'three';
import { Vehicle, AIDriver } from './physics.js';
import { Character } from './character.js';
import { buildScene, makeVehicleMesh, makeCharacterMesh, makeSaberMesh } from './world.js';
import { AudioFX } from './audio.js';

export class GameSession {
  constructor(rootEl, hudEls, opts) {
    this.root = rootEl;
    this.hud = hudEls; // {speed, lap, time, msg, exit}
    this.opts = opts;  // {map, mode:'race'|'battle'|'explore', vehicle, saber, weapon, multiplayer?, split?}
    this.onFinish = opts.onFinish || (() => {});
    this.running = true;
    this._initRenderer();
    this._initWorld();
    this._initPlayer();
    this._initControls();
    if (opts.multiplayer) this._initNet(opts.multiplayer);
    this.clock = new THREE.Clock();
    this.startTime = performance.now();
    this.checkpointLog = [];
    this.lap = 0; this.cpIndex = 0; this.finished = false;
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({ antialias: this.opts.quality !== 'low' });
    const px = Math.min(window.devicePixelRatio, this.opts.quality === 'high' ? 2 : 1);
    this.renderer.setPixelRatio(px);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.root.appendChild(this.renderer.domElement);
    this.camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, .5, 4000);
    window.addEventListener('resize', this._onResize = () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  _initWorld() {
    const built = buildScene(this.opts.map);
    this.scene = built.scene;
    this.curve = built.curve;
    this.samples = built.samples;
  }

  _vehicleParams(vdef, map) {
    const scale = map.vehicleClass === 'ship' ? 90 : map.vehicleClass === 'boat' ? 45 : 1;
    return {
      kind: vdef.class.includes('formula') ? 'car' : vdef.class === 'boat' || vdef.class === 'jetski' || vdef.class === 'hydrofoil' ? 'boat'
        : vdef.class === 'ship' ? 'ship' : vdef.class === 'kart' ? 'kart' : 'car',
      maxSpeed: (vdef.speed / 100) * (map.vehicleClass === 'ship' ? 160 : map.vehicleClass === 'boat' ? 60 : 85),
      accel: (vdef.accel / 100) * (map.vehicleClass === 'ship' ? 60 : 26),
      brake: (vdef.brake / 100) * 36,
      grip: (vdef.grip / 100) * (map.gravity < 1 ? 0.6 : 1),
      mass: vdef.mass,
      gravity: 9.81 * map.gravity,
      mode: this.opts.assist || 'arcade',
    };
  }

  _initPlayer() {
    const map = this.opts.map;
    const start = map.track[0];
    const next = map.track[1];
    const yaw = Math.atan2(next.x - start.x, next.z - start.z);

    if (this.opts.mode === 'race') {
      const vp = this._vehicleParams(this.opts.vehicle, map);
      this.player = new Vehicle(vp);
      this.player.reset(start.x, start.z, yaw);
      this.mesh = makeVehicleMesh(vp.kind, parseInt((this.opts.paint || '#ff5252').slice(1), 16));
      this.scene.add(this.mesh);
      AudioFX.startEngine(vp.kind);
      // AI opponents
      this.ai = [];
      if (!this.opts.noAI) {
        for (let i = 0; i < 3; i++) {
          const v = new Vehicle({ ...vp, maxSpeed: vp.maxSpeed * (0.86 + i * 0.05) });
          v.reset(start.x + (i - 1) * 12, start.z + 12, yaw);
          this.ai.push(new AIDriver(v, map.track, 0.8 + i * 0.06));
          const m = makeVehicleMesh(vp.kind, [0x2196f3, 0xffc107, 0x4caf50][i]);
          this.scene.add(m);
          v.mesh = m;
        }
      }
    } else { // battle / explore -> character
      this.player = new Character({ x: start.x, z: start.z, gravity: 9.81 * map.gravity });
      this.player.weapon = this.opts.weapon || null;
      this.player.saber = this.opts.saber || null;
      this.mesh = makeCharacterMesh(0x4fc3f7);
      this.scene.add(this.mesh);
      if (this.player.saber) {
        this.saberMesh = makeSaberMesh(this.player.saber.color);
        this.saberMesh.position.set(.55, 1.2, .3);
        this.mesh.add(this.saberMesh);
        AudioFX.saberHum(true);
      }
      if (this.opts.mode === 'battle') this._initBots();
      if (this.opts.mode === 'explore') this._initCollectibles();
    }
  }

  _initBots() {
    this.bots = [];
    const map = this.opts.map;
    for (let i = 0; i < 4; i++) {
      const c = new Character({ x: map.start.x + (Math.random() - .5) * 80, z: map.start.z + (Math.random() - .5) * 80 });
      c.hp = 100;
      const m = makeCharacterMesh([0xff5252, 0xffc107, 0x4caf50, 0xba68c8][i]);
      this.scene.add(m);
      this.bots.push({ c, mesh: m, target: null, fire: Math.random() });
    }
  }

  _initCollectibles() {
    this.collectibles = [];
    const map = this.opts.map;
    for (let i = 0; i < 8; i++) {
      const p = this.curve.getPointAt(i / 8);
      const m = new THREE.Mesh(new THREE.OctahedronGeometry(1.2),
        new THREE.MeshStandardMaterial({ color: 0xffe082, emissive: 0xaa8800 }));
      m.position.set(p.x + (Math.random() - .5) * 30, 2, p.z + (Math.random() - .5) * 30);
      this.scene.add(m);
      this.collectibles.push(m);
    }
    this.collected = 0;
  }

  _initControls() {
    this.keys = {};
    window.addEventListener('keydown', this._kd = e => {
      this.keys[e.code] = true;
      if (e.code === 'Escape') this.exit();
      if (e.code === 'KeyR' && this.opts.mode === 'race') this._respawn();
    });
    window.addEventListener('keyup', this._ku = e => { this.keys[e.code] = false; });
    this.mouse = { dx: 0, dy: 0, down: false };
    this.renderer.domElement.addEventListener('click', () => { this._locked = true; this.renderer.domElement.requestPointerLock?.(); });
    window.addEventListener('mousemove', this._mm = e => {
      if (document.pointerLockElement === this.renderer.domElement) { this.mouse.dx += e.movementX; this.mouse.dy += e.movementY; }
    });
    window.addEventListener('mousedown', this._mdn = () => { this.mouse.down = true; });
    window.addEventListener('mouseup', this._mup = () => { this.mouse.down = false; });
    // gamepad polling handled in loop
    this.hud.exit.onclick = () => this.exit();
  }

  _input() {
    const k = this.keys;
    const gp = navigator.getGamepads?.()[0];
    let steer = 0, throttle = 0;
    if (k.KeyA || k.ArrowLeft) steer -= 1;
    if (k.KeyD || k.ArrowRight) steer += 1;
    if (k.KeyW || k.ArrowUp) throttle += 1;
    if (k.KeyS || k.ArrowDown) throttle -= 1;
    if (gp) {
      steer += gp.axes[0];
      throttle += -(gp.buttons[7]?.value || 0) + (gp.buttons[6]?.value || 0);
      if (gp.buttons[0]?.pressed) this.keys.Space = true;
      if (gp.buttons[1]?.pressed) this.keys.ShiftLeft = true;
      if (gp.buttons[9]?.pressed) this.exit();
    }
    return { steer, throttle };
  }

  _respawn() {
    const map = this.opts.map;
    const s = map.track[Math.max(0, this.cpIndex - 1)];
    const n = map.track[this.cpIndex % map.track.length];
    this.player.reset(s.x, s.z, Math.atan2(n.x - s.x, n.z - s.z));
  }

  _checkCheckpoints() {
    const map = this.opts.map;
    const cp = map.checkpoints[this.cpIndex % map.checkpoints.length];
    const d = Math.hypot(this.player.pos.x - cp.x, this.player.pos.z - cp.z);
    if (d < 22) {
      this.checkpointLog.push(this.cpIndex % map.checkpoints.length);
      this.cpIndex++;
      if (this.cpIndex % map.checkpoints.length === 0) {
        this.lap++;
        if (this.lap >= (this.opts.laps || map.laps)) return this._finishRace();
      }
      AudioFX.checkpoint();
      if (this.net) this.net.send(JSON.stringify({ t: 'checkpoint', i: (this.cpIndex - 1) % map.checkpoints.length }));
      this.hud.lap.textContent = `Vuelta ${Math.min(this.lap + 1, this.opts.laps || map.laps)}/${this.opts.laps || map.laps}`;
    }
  }

  _finishRace() {
    if (this.finished) return;
    this.finished = true;
    const timeMs = performance.now() - this.startTime;
    this.hud.msg.textContent = '¡META!';
    AudioFX.blip(880, .3); setTimeout(() => AudioFX.blip(1320, .4), 200);
    setTimeout(() => this.onFinish({ mode: 'race', mapId: this.opts.map.id, timeMs, laps: this.opts.laps || this.opts.map.laps, checkpoints: this.checkpointLog, vehicleClass: this.opts.vehicle.class }), 1600);
  }

  _updateCamera(dt) {
    const p = this.player.pos;
    if (this.opts.mode === 'race') {
      const behind = this.player.kind === 'ship' ? 14 : 11;
      const dir = new THREE.Vector3(Math.sin(this.player.yaw), 0, Math.cos(this.player.yaw));
      const desired = new THREE.Vector3(p.x - dir.x * behind, p.y + (this.player.kind === 'ship' ? 4 : 4.5), p.z - dir.z * behind);
      this.camera.position.lerp(desired, Math.min(1, 5 * dt));
      this.camera.lookAt(p.x + dir.x * 12, p.y + 2, p.z + dir.z * 12);
    } else {
      // orbit third-person with mouse
      this.camYaw = (this.camYaw || 0) - this.mouse.dx * 0.003;
      this.camPitch = Math.max(-0.4, Math.min(1.1, (this.camPitch || 0.3) + this.mouse.dy * 0.003));
      this.mouse.dx = this.mouse.dy = 0;
      const dist = 7;
      this.camera.position.set(
        p.x + Math.sin(this.camYaw) * Math.cos(this.camPitch) * dist,
        p.y + 2 + Math.sin(this.camPitch) * dist,
        p.z + Math.cos(this.camYaw) * Math.cos(this.camPitch) * dist);
      this.camera.lookAt(p.x, p.y + 1.4, p.z);
      this.player.yaw = this.camYaw + Math.PI;
    }
  }

  _loop() {
    if (!this.running) return;
    const dt = Math.min(0.05, this.clock.getDelta());
    const inp = this._input();

    if (this.opts.mode === 'race') {
      const boost = !!this.keys.ShiftLeft;
      this.player.step(dt, { throttle: inp.throttle, steer: inp.steer, brake: this.keys.KeyS ? 1 : 0, handbrake: this.keys.Space, boost });
      this._checkCheckpoints();
      for (const a of this.ai || []) { a.step(dt); a.v.mesh.position.set(a.v.pos.x, a.v.pos.y, a.v.pos.z); a.v.mesh.rotation.y = a.v.yaw; }
      // collisions player vs AI
      for (const a of this.ai || []) {
        const d = Math.hypot(a.v.pos.x - this.player.pos.x, a.v.pos.z - this.player.pos.z);
        if (d < 3.4) {
          const push = (3.4 - d) / 3.4;
          this.player.vx += (this.player.pos.x - a.v.pos.x) * push * 4;
          if (Math.abs(this.player.speed) > 30) { this.player.applyDamage(0.02); AudioFX.crash(); }
          this.player.speed *= 0.92;
        }
      }
      this.mesh.position.set(this.player.pos.x, this.player.pos.y, this.player.pos.z);
      this.mesh.rotation.y = this.player.yaw;
      this.mesh.rotation.z = this.player.roll;
      this.mesh.rotation.x = this.player.pitch;
      AudioFX.setEngine(Math.abs(this.player.speed) / this.player.maxSpeed);
      this.hud.speed.textContent = Math.round(Math.abs(this.player.speed) * 3.6) + ' km/h';
      const el = (performance.now() - this.startTime) / 1000;
      this.hud.time.textContent = `${String(Math.floor(el / 60)).padStart(2, '0')}:${(el % 60).toFixed(2).padStart(5, '0')}`;
      // off-track detection -> slow down
      const near = nearestOnCurve(this.samples, this.player.pos);
      if (near.dist > 16 && this.player.kind !== 'ship') this.player.speed *= (1 - 1.8 * dt);
      if (this.net) this.net.send(JSON.stringify({ t: 'state', s: [r(this.player.pos.x), r(this.player.pos.y), r(this.player.pos.z), r(this.player.yaw)], d: this.cpIndex }));
    } else {
      // character modes
      const act = this.player.step(dt, {
        fwd: this.keys.KeyW || this.keys.ArrowUp, back: this.keys.KeyS || this.keys.ArrowDown,
        left: this.keys.KeyA || this.keys.ArrowLeft, right: this.keys.KeyD || this.keys.ArrowRight,
        sprint: this.keys.ShiftLeft, jump: this.keys.Space, dodge: this.keys.KeyC,
        attack: this.mouse.down || this.keys.KeyF, block: this.keys.KeyQ, crouch: this.keys.KeyCtrlLeft,
      });
      if (act?.shot) { AudioFX.shot(); this._fireRay(act.dmg, act.range); }
      if (act?.melee) { AudioFX.saberSwing(); this._meleeHit(act.dmg, act.reach); }
      this.mesh.position.set(this.player.pos.x, this.player.pos.y, this.player.pos.z);
      this.mesh.rotation.y = this.player.yaw;
      if (this.saberMesh) this.saberMesh.rotation.x = this.player.state === 'attack' ? -1.4 : 0;
      if (this.opts.mode === 'battle') this._updateBots(dt);
      if (this.opts.mode === 'explore') this._updateCollectibles();
      this.hud.speed.textContent = `HP ${this.player.hp}`;
      this.hud.lap.textContent = this.opts.mode === 'explore' ? `Coleccionables ${this.collected || 0}/8` : `Objetivo: derrota a los drones`;
      if (this.opts.mode === 'battle' && this.bots && this.bots.every(b => b.c.hp <= 0)) {
        this.hud.msg.textContent = '¡ARENA LIMPIA!';
        setTimeout(() => this.onFinish({ mode: 'battle', mapId: this.opts.map.id, won: true }), 1500);
      }
    }

    this._updateCamera(dt);
    // animate water
    const w = this.scene.userData.waterMesh;
    if (w) { const t = performance.now() * .001; const pos = w.geometry.attributes.position; for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(pos.getX(i) * .05 + t) * .8 + Math.cos(pos.getY(i) * .04 - t * 1.2) * .6); pos.needsUpdate = true; }
    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame(this._loop);
  }

  _fireRay(dmg, range) {
    const origin = new THREE.Vector3(this.player.pos.x, this.player.pos.y + 1.5, this.player.pos.z);
    const dir = new THREE.Vector3(Math.sin(this.player.yaw), 0, Math.cos(this.player.yaw));
    for (const b of this.bots || []) {
      if (b.c.hp <= 0) continue;
      const to = new THREE.Vector3(b.c.pos.x - origin.x, 0, b.c.pos.z - origin.z);
      const dist = to.length();
      if (dist > range) continue;
      to.normalize();
      if (to.dot(dir) > 0.96) {
        b.c.takeDamage(dmg);
        if (b.c.hp <= 0) b.mesh.visible = false;
        break;
      }
    }
  }

  _meleeHit(dmg, reach) {
    for (const b of this.bots || []) {
      if (b.c.hp <= 0) continue;
      const d = Math.hypot(b.c.pos.x - this.player.pos.x, b.c.pos.z - this.player.pos.z);
      if (d < reach + 1.2) { b.c.takeDamage(dmg); if (b.c.hp <= 0) b.mesh.visible = false; }
    }
  }

  _updateBots(dt) {
    for (const b of this.bots) {
      if (b.c.hp <= 0) continue;
      const dx = this.player.pos.x - b.c.pos.x, dz = this.player.pos.z - b.c.pos.z;
      const d = Math.hypot(dx, dz);
      b.c.yaw = Math.atan2(dx, dz) + Math.PI;
      if (d > 6) b.c.step(dt, { fwd: true, sprint: d > 20 });
      else {
        b.fire -= dt;
        if (b.fire <= 0) { b.fire = 1.2 + Math.random(); if (d < 14 && Math.random() < .6) this.player.takeDamage(8); }
        b.c.step(dt, {});
      }
      b.mesh.position.set(b.c.pos.x, b.c.pos.y, b.c.pos.z);
      b.mesh.rotation.y = b.c.yaw;
    }
  }

  _updateCollectibles() {
    for (let i = this.collectibles.length - 1; i >= 0; i--) {
      const m = this.collectibles[i];
      m.rotation.y += .03;
      const d = Math.hypot(m.position.x - this.player.pos.x, m.position.z - this.player.pos.z);
      if (d < 3) {
        this.scene.remove(m); this.collectibles.splice(i, 1);
        this.collected = (this.collected || 0) + 1;
        AudioFX.blip(1500, .15);
        if (this.collected >= 8) { this.hud.msg.textContent = '¡ZONA EXPLORADA!'; setTimeout(() => this.onFinish({ mode: 'explore', mapId: this.opts.map.id, collected: this.collected }), 1500); }
      }
    }
  }

  _initNet(mp) {
    this.net = mp.ws;
    this.peers = new Map();
    mp.onPeer = (id, s) => {
      let pe = this.peers.get(id);
      if (!pe) { pe = { mesh: makeVehicleMesh('car', 0x9e9e9e), label: id }; this.scene.add(pe.mesh); this.peers.set(id, pe); }
      pe.target = { x: s[0], y: s[1], z: s[2], yaw: s[3] };
    };
  }

  exit() {
    this.running = false;
    AudioFX.stopEngine(); AudioFX.saberHum(false);
    document.exitPointerLock?.();
    window.removeEventListener('resize', this._onResize);
    window.removeEventListener('keydown', this._kd);
    window.removeEventListener('keyup', this._ku);
    window.removeEventListener('mousemove', this._mm);
    window.removeEventListener('mousedown', this._mdn);
    window.removeEventListener('mouseup', this._mup);
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.opts.onExit?.();
  }
}

function nearestOnCurve(samples, pos) {
  let best = Infinity, idx = 0;
  for (let i = 0; i < samples.length; i += 4) {
    const s = samples[i];
    const d = (s.x - pos.x) ** 2 + (s.z - pos.z) ** 2;
    if (d < best) { best = d; idx = i; }
  }
  return { dist: Math.sqrt(best), idx };
}
const r = v => Math.round(v * 10) / 10;
