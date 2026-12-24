// MingoVerse — third-person character controller (exploration & combat).
export class Character {
  constructor(opts = {}) {
    this.pos = { x: opts.x || 0, y: 0, z: opts.z || 0 };
    this.yaw = 0;
    this.vy = 0;
    this.speed = 0;
    this.hp = 100;
    this.state = 'idle'; // idle|run|jump|dodge|attack|block
    this.cooldown = 0;
    this.weapon = opts.weapon || null;   // {dmg, range, cat}
    this.saber = opts.saber || null;     // {dmg, reach, style}
    this.gravity = opts.gravity ?? 9.81;
    this.onGround = true;
    this.crouch = false;
    this.ammo = opts.ammo ?? 30;
    this.reloading = 0;
  }

  step(dt, input) {
    const sprint = input.sprint && !this.crouch;
    const base = this.crouch ? 2 : 5.2 * (sprint ? 1.7 : 1);
    let mx = 0, mz = 0;
    if (input.fwd) mz += 1; if (input.back) mz -= 1;
    if (input.left) mx -= 1; if (input.right) mx += 1;
    const len = Math.hypot(mx, mz);
    this.cooldown = Math.max(0, this.cooldown - dt);
    this.reloading = Math.max(0, this.reloading - dt);

    if (len > 0) {
      mx /= len; mz /= len;
      const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
      const wx = mx * c + mz * s, wz = mz * c - mx * s;
      const spd = this.state === 'dodge' ? base * 2.4 : base;
      this.pos.x += wx * spd * dt;
      this.pos.z += wz * spd * dt;
      this.speed = spd;
      if (this.state === 'idle') this.state = sprint ? 'run' : 'walk';
    } else {
      this.speed = 0;
      if (this.state === 'walk' || this.state === 'run') this.state = 'idle';
    }

    // jump / gravity
    if (input.jump && this.onGround) { this.vy = 6.5; this.onGround = false; }
    if (!this.onGround) {
      this.vy -= this.gravity * dt;
      this.pos.y += this.vy * dt;
      if (this.pos.y <= 0) { this.pos.y = 0; this.vy = 0; this.onGround = true; }
    }
    // dodge roll
    if (input.dodge && this.cooldown <= 0 && this.onGround) { this.state = 'dodge'; this.cooldown = 0.7; setTimeout(() => { if (this.state === 'dodge') this.state = 'idle'; }, 450); }
    // camera-relative yaw handled by caller setting this.yaw

    // attacks
    if (input.attack && this.cooldown <= 0) {
      if (this.saber) { this.state = 'attack'; this.cooldown = 0.55 / (this.saber.speed / 90); return { melee: true, dmg: this.saber.dmg, reach: this.saber.reach }; }
      if (this.weapon && this.weapon.cat !== 'escudo') {
        if (this.reloading > 0) return null;
        if (this.ammo <= 0) { this.reloading = 1.6; this.ammo = 30; return null; }
        this.ammo--;
        this.state = 'attack'; this.cooldown = Math.max(0.12, (this.weapon.rof || 300) / 1000);
        return { shot: true, dmg: this.weapon.dmg, range: this.weapon.range };
      }
    }
    if (input.block) this.state = 'block';
    else if (this.state === 'block') this.state = 'idle';
    return null;
  }

  takeDamage(n) {
    if (this.state === 'block') n *= 0.25;
    this.hp = Math.max(0, this.hp - n);
    return this.hp === 0;
  }
}
