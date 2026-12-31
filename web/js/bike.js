// The scooter: two wheels on springs, tyres with limited grip, a body that leans, dives and squats.
import { KERB } from './surface.js';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), G = 9.81;
const FRONT = .8, REAR = .62, BASE = FRONT + REAR, STEP = 1 / 120;
const near = (a, b, k) => a + (b - a) * Math.min(1, k);

export class Bike {
  constructor(surface) { this.surf = surface; this.P = { x: 0, z: 0, h: 0, v: 0, y: 0, steer: 0 }; this.a = {}; this.b = {}; this.c = {}; this.events = []; this.reset(); }
  reset() {
    const p = this.surf.probe(this.P.x, this.P.z);
    Object.assign(this, { side: 0, yaw: 0, lean: 0, leanV: 0, thr: 0, brk: 0, acc: 0, wf: p.y, wr: p.y, bf: p.y, br: p.y, vf: 0, vr: 0, fall: 0, fallDir: 1, skid: 0, kind: p.kind, inHole: null, onHump: null, t: 0, left: 0, wet: 0, water: 0, mud: 0, rough: 0, grip: 1, squash: 0 });
    this.P.y = p.y;
  }
  emit(type, power, extra) { this.events.push({ type, power, ...extra }); }

  /** in: { up, down, hard, want } with want = -1 left .. 1 right. T: the garage tuning. */
  update(dt, input, T) { this.left = Math.min(.1, this.left + dt); while (this.left >= STEP) { this.left -= STEP; this.step(STEP, input, T); } }

  step(dt, input, T) {
    const P = this.P, S = this.surf, wet = S.wet, down = this.fall > 0; this.t += dt; if (down) this.fall -= dt;
    const fx = Math.sin(P.h), fz = -Math.cos(P.h), up = input.up && !down, brake = input.down && !down, hard = input.hard && !down;
    const f = S.probe(P.x + fx * FRONT, P.z + fz * FRONT, this.a), r = S.probe(P.x - fx * REAR, P.z - fz * REAR, this.b), ahead = S.probe(P.x + fx * (FRONT + .13), P.z + fz * (FRONT + .13), this.c);
    const v0 = P.v, speed = Math.abs(P.v), mud = Math.max(f.mud, r.mud), water = Math.max(f.water, r.water), rough = (f.rough + r.rough) / 2;
    // ---- grip ----
    let mu = f.kind === 'soil' || r.kind === 'soil' ? .68 : f.kind === 'walk' ? .92 : f.style === 'concrete' ? 1.03 : f.style === 'paver' ? .9 : 1;
    mu *= 1 - wet * (1 - T.wet) * .95; mu *= 1 - mud * (.38 + wet * .2); if (water > .015) mu *= 1 - Math.min(.35, water * 2.6 + speed * .008);
    this.grip = mu; this.water = water; this.mud = mud; this.rough = rough;
    // ---- engine and brakes ----
    const top = (r.kind === 'walk' ? 6.2 : r.kind === 'soil' ? 5 : T.top * (1 - Math.max(0, rough - .25) * .1)) * (1 - mud * .45) * (1 - Math.min(.55, water * 3.4));
    this.thr = near(this.thr, up ? 1 : 0, dt * (up ? 4.5 : 10)); this.brk = near(this.brk, brake || hard ? 1 : 0, dt * 7);
    let a = 0;
    if (up) a += P.v < 0 ? 9 : Math.min(mu * 7.5, T.pull * this.thr * (1 - clamp(P.v, 0, 99) / (top + 1.4)));
    if (P.v > top) a -= (P.v - top) * 1.7;
    a -= Math.sign(P.v) * (.3 + (1 - this.thr) * 1.15 + speed * speed * .0022 + water * speed * 4 + mud * speed * .28);
    this.skid = near(this.skid, hard && speed > 2.5 ? 1 : 0, dt * 9);
    if (hard || (brake && P.v > .3)) a -= Math.sign(P.v) * Math.min(hard ? T.brake * 1.2 : T.brake, mu * (hard ? 8.3 : 9)) * this.brk; else if (brake) a = P.v > -2.3 ? -2.6 : 0;
    if (down) a = -Math.sign(P.v) * 6.5;
    P.v += a * dt; if (!up && !(brake && !hard) && (Math.sign(P.v) !== Math.sign(v0) || Math.abs(P.v) < .02)) P.v = 0;
    this.acc = near(this.acc, (P.v - v0) / dt, dt * 9);
    // ---- steering: slow means handlebar, fast means lean ----
    P.steer = near(P.steer, down ? 0 : input.want, dt * (input.want ? 5.2 : 8));
    const lat = Math.min(T.turn * 3.65, mu * 8.6), max = Math.min(speed / 1.95, lat / Math.max(speed, .6)) * (1 - this.skid * .45);
    this.yaw = near(this.yaw, P.steer * max * (P.v < 0 ? -1 : 1), dt * (4.5 + mu * 2.5));
    const shiver = Math.sin(this.t * 23) + Math.sin(this.t * 37 + 1); P.h += (this.yaw + shiver * (rough * .012 + mud * .11) * Math.min(1, speed / 5)) * dt;
    const pull = P.v * this.yaw, hold = mu * 7; if (Math.abs(pull) > hold) this.side -= Math.sign(pull) * (Math.abs(pull) - hold) * 1.5 * dt; this.side -= Math.sign(this.side) * Math.min(Math.abs(this.side), mu * 5.5 * dt);
    P.x += (Math.sin(P.h) * P.v + Math.cos(P.h) * this.side) * dt; P.z += (-Math.cos(P.h) * P.v + Math.sin(P.h) * this.side) * dt;
    const tilt = down && this.fall > .55 ? this.fallDir * 1.28 : clamp(Math.atan(pull / G) - this.side * .05 + shiver * mud * .02, -.72, .72);
    this.leanV += ((tilt - this.lean) * (down ? 34 : 78) - this.leanV * (down ? 9 : 14)) * dt; this.lean += this.leanV * dt;
    // ---- wheels follow the ground, the body hangs on springs above them ----
    const gf = Math.max(f.y, ahead.y - .03), gr = r.y, lift = (1.6 + speed * 1.05) * dt, drop = (1.1 + speed * .28) * dt, wf0 = this.wf, wr0 = this.wr;
    this.wf += clamp(gf - this.wf, -drop, lift); this.wr += clamp(gr - this.wr, -drop, lift);
    const K = 165, C = 8.2, dive = clamp(this.acc, -9, 7) * .95, wfv = (this.wf - wf0) / dt, wrv = (this.wr - wr0) / dt;
    this.vf += (K * (this.wf - this.bf) - C * (this.vf - wfv) + dive) * dt; this.vr += (K * (this.wr - this.br) - C * (this.vr - wrv) - dive) * dt; this.bf += this.vf * dt; this.br += this.vr * dt;
    for (const [w, b, v] of [['wf', 'bf', 'vf'], ['wr', 'br', 'vr']]) { const d = this[w] - this[b]; if (d > .095) { this[b] = this[w] - .095; this[v] = Math.max(this[v], 0); } else if (d < -.075) { this[b] = this[w] + .075; this[v] = Math.min(this[v], .2); } }
    const squash = this.wr - this.br; this.squash = Math.max(this.squash * (1 - dt * 5), squash);
    // ---- what just happened, for sound, spray, shake and spills ----
    const on = f.ramp || r.ramp ? 'ramp' : f.kind;
    if (f.kind !== this.kind) {
      if (f.kind === 'walk' && this.kind === 'road' && !f.ramp && !ahead.ramp) { // up the kerb: the shallower the angle, the more it throws you
        const px = S.near(P.x + fx * FRONT + .1, P.z + fz * FRONT).sd - f.sd, pz = S.near(P.x + fx * FRONT, P.z + fz * FRONT + .1).sd - f.sd, l = Math.hypot(px, pz) || 1, square = (fx * px + fz * pz) / l, along = Math.sign(fx * pz - fz * px) || 1;
        P.v *= 1 - .2 * Math.min(1, .45 + speed / 14); this.yaw -= along * (1 - Math.abs(square)) * Math.min(1, speed / 5) * 1.1; this.leanV += along * (1 - Math.abs(square)) * 2.2; this.emit('kerb', speed, { up: true });
      } else if (this.kind === 'walk' && f.kind === 'road' && !this.b.ramp) this.emit('kerb', speed * .7, { up: false }); else if (f.ramp || ahead.ramp) this.emit('ramp', speed);
      this.kind = f.kind;
    }
    if (f.hole && f.hole !== this.inHole && speed > 1.5) { P.v *= 1 - Math.min(.12, f.hole.depth * 1.3); this.leanV += (((P.x - f.hole.x) * Math.cos(P.h) + (P.z - f.hole.z) * Math.sin(P.h)) > 0 ? -1 : 1) * f.hole.depth * 11; this.emit('hole', speed * f.hole.depth * 12); } this.inHole = f.hole;
    if (f.hump && f.hump !== this.onHump && speed > 1.5) this.emit('hump', speed * f.hump.h * 10); this.onHump = f.hump;
    if (r.hole !== this.rHole) { if (r.hole && speed > 3) this.emit('spill', speed * r.hole.depth * 10); this.rHole = r.hole; }
    if (r.hump !== this.rHump) { if (r.hump && speed > 6.5) this.emit('spill', (speed - 5.5) * r.hump.h * 14); this.rHump = r.hump; }
    P.y = (this.wf + this.wr) / 2;
  }
  /** A knock with outward normal (nx, nz) from something moving at (ox, oz). Returns how hard it was, in m/s. */
  bump(nx, nz, ox = 0, oz = 0, share = 1, spring = .25) {
    const P = this.P, s = Math.sin(P.h), c = Math.cos(P.h); let vx = s * P.v + c * this.side - ox, vz = -c * P.v + s * this.side - oz; const vn = vx * nx + vz * nz; if (vn >= 0) return 0;
    const j = -(1 + spring) * vn * share; vx += j * nx + ox; vz += j * nz + oz; const rub = Math.min(1, -vn * .05), tx = -nz, tz = nx, vt = vx * tx + vz * tz; vx -= tx * vt * rub; vz -= tz * vt * rub;
    P.v = vx * s - vz * c; this.side = clamp(vx * c + vz * s, -4, 4); const across = nx * c + nz * s; // glancing blows swing the front wheel away
    this.yaw += across * Math.min(2.4, -vn * .55); this.leanV += across * Math.min(5, -vn * .9); const hard = -vn * share;
    if (hard > 7.5 && !(this.fall > 0)) { this.fall = 1.7; this.fallDir = Math.sign(across) || 1; this.emit('fall', hard); } return hard;
  }
  /** For drawing: chassis pitch from the ground, then the body moving on its springs. */
  pose() { const df = this.bf - this.wf, dr = this.br - this.wr; return { pitch: Math.atan2(this.wf - this.wr, BASE), heave: (df + dr) / 2, dive: (df - dr) / BASE, lean: this.lean, df, dr }; }
}
export { KERB };
