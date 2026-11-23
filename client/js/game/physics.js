// MingoVerse — physics & vehicle dynamics (client-side, arcade + advanced).
// One architecture reused by cars/boats/ships/karts with different parameters.

export class Vehicle {
  constructor(opts = {}) {
    this.kind = opts.kind || 'car'; // car|boat|ship|kart
    this.pos = { x: opts.x || 0, y: opts.y || 0, z: opts.z || 0 };
    this.yaw = opts.yaw || 0;
    this.pitch = 0; this.roll = 0;
    this.speed = 0;           // forward m/s
    this.vy = 0;              // vertical velocity (jumps/space)
    this.vx = 0; this.vz = 0; // lateral drift velocities
    this.maxSpeed = opts.maxSpeed || 70;      // m/s (~250 km/h)
    this.accel = opts.accel || 22;
    this.brakeForce = opts.brake || 34;
    this.grip = opts.grip || 0.92;            // 0..1
    this.steerRate = opts.steer || 2.2;       // rad/s at low speed
    this.mass = opts.mass || 1000;
    this.gravity = opts.gravity ?? 9.81;
    this.onGround = true;
    this.boost = 0; this.boostFuel = 100;
    this.tireWear = 0; this.fuel = 100;
    this.mode = opts.mode || 'arcade';        // arcade|advanced
    this.damage = 0;
  }

  // input: {throttle:-1..1, steer:-1..1, brake:0..1, handbrake:bool, boost:bool}
  step(dt, input) {
    const throttle = Math.max(-1, Math.min(1, input.throttle || 0));
    const steer = Math.max(-1, Math.min(1, input.steer || 0));
    const braking = Math.max(0, Math.min(1, input.brake || 0));

    // --- longitudinal ---
    let accel = 0;
    if (this.kind === 'ship') {
      accel = throttle * this.accel;
      if (input.boost && this.boostFuel > 0) { accel *= 1.6; this.boostFuel -= dt * 25; }
      else this.boostFuel = Math.min(100, this.boostFuel + dt * 8);
    } else {
      if (throttle > 0) accel = throttle * this.accel * (input.boost && this.boostFuel > 0 ? 1.45 : 1);
      else if (throttle < 0) accel = throttle * this.accel * 0.5; // reverse/brake blend
      if (input.boost && this.boostFuel > 0 && throttle >= 0) { accel += 10; this.boostFuel -= dt * 22; }
      else this.boostFuel = Math.min(100, this.boostFuel + dt * 6);
    }
    if (this.mode === 'advanced') {
      accel *= Math.max(0.75, 1 - this.tireWear / 250);   // worn tires -> less traction
      accel *= Math.max(0.85, this.fuel / 100);           // lighter/heavier by fuel? subtle
      this.fuel = Math.max(0, this.fuel - Math.abs(accel) * dt * 0.05);
      if (this.fuel <= 0) accel = 0;
      this.tireWear = Math.min(100, this.tireWear + Math.abs(this.speed) * dt * 0.012 + Math.abs(this.vx) * dt * 0.05);
    }
    this.speed += accel * dt;

    // drag & rolling resistance
    const dragC = this.kind === 'boat' ? 0.004 : this.kind === 'ship' ? 0.0015 : 0.0028;
    this.speed -= this.speed * Math.abs(this.speed) * dragC * dt;
    if (braking > 0) this.speed -= Math.sign(this.speed) * this.brakeForce * braking * dt;
    if (!throttle && !braking) this.speed *= (1 - (this.kind === 'ship' ? 0.15 : 0.6) * dt);
    const maxS = this.maxSpeed * (this.damage > 0.7 ? 0.75 : 1);
    this.speed = Math.max(-maxS * 0.35, Math.min(maxS, this.speed));

    // --- steering ---
    const speedFactor = Math.min(1, Math.abs(this.speed) / 8);
    const steerAmt = steer * this.steerRate * speedFactor * (1 - Math.min(0.55, Math.abs(this.speed) / (this.maxSpeed * 1.8)));
    if (Math.abs(this.speed) > 0.5) this.yaw += steerAmt * dt * Math.sign(this.speed);

    // --- lateral grip / drift ---
    const desiredVx = 0;
    const grip = this.grip * (input.handbrake ? 0.35 : 1) * (this.mode === 'arcade' ? 1.25 : 1);
    this.vx += (desiredVx - this.vx) * Math.min(1, grip * 8 * dt);
    // centrifugal effect when turning adds lateral slip
    this.vx += -steerAmt * this.speed * dt * 0.55;
    this.vx = Math.max(-25, Math.min(25, this.vx));
    this.roll = -steerAmt * Math.min(1, Math.abs(this.speed) / this.maxSpeed) * 0.25;

    // --- integrate position ---
    const cosY = Math.cos(this.yaw), sinY = Math.sin(this.yaw);
    this.pos.x += (this.speed * sinY + this.vx * cosY) * dt;
    this.pos.z += (this.speed * cosY - this.vx * sinY) * dt;

    if (this.kind === 'ship') {
      // full 3D: pitch controls vertical
      this.pitch += (input.elevator || 0) * 1.5 * dt;
      this.vy += (input.up || 0) * this.accel * 0.6 * dt;
      this.vy *= (1 - 0.4 * dt);
      this.pos.y += this.vy * dt;
      this.pos.y = Math.max(2, this.pos.y);
    } else if (this.kind === 'boat') {
      // buoyancy: ride on wave surface
      const waveY = 0.35 * Math.sin(this.pos.x * 0.05 + Date.now() * 0.001) + 0.25 * Math.sin(this.pos.z * 0.04 - Date.now() * 0.0013);
      this.pos.y += (waveY - this.pos.y) * Math.min(1, 6 * dt);
      this.pitch = Math.sin(Date.now() * 0.001 + this.pos.x * 0.05) * 0.08;
    } else {
      // cars: gravity + jumps
      if (!this.onGround) {
        this.vy -= this.gravity * dt;
        this.pos.y += this.vy * dt;
        if (this.pos.y <= 0) { this.pos.y = 0; this.vy = 0; this.onGround = true; }
      } else {
        this.pos.y = 0;
        if (input.jump) { this.vy = 9; this.onGround = false; }
      }
    }
    return this;
  }

  applyDamage(amount) { this.damage = Math.min(1, this.damage + amount); }
  reset(x, z, yaw) { Object.assign(this.pos, { x, y: this.kind === 'ship' ? 30 : 0, z }); this.yaw = yaw; this.speed = 0; this.vx = 0; this.vy = 0; this.damage = 0; }
}

// Simple track following AI for opponents (no server load)
export class AIDriver {
  constructor(vehicle, waypoints, skill = 0.85) {
    this.v = vehicle; this.wp = waypoints; this.i = 0; this.skill = skill;
  }
  step(dt) {
    const t = this.wp[this.i % this.wp.length];
    const v = this.v;
    const dx = t.x - v.pos.x, dz = t.z - v.pos.z;
    const targetYaw = Math.atan2(dx, dz);
    let diff = targetYaw - v.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const steer = Math.max(-1, Math.min(1, diff * 2.2));
    const ahead = Math.hypot(dx, dz);
    const throttle = ahead > 60 ? 1 : Math.abs(diff) > 0.6 ? 0.45 : 0.85;
    v.step(dt, { throttle, steer, brake: Math.abs(diff) > 1.0 && v.speed > v.maxSpeed * 0.55 ? 0.8 : 0 });
    if (ahead < 45) this.i++;
  }
}
