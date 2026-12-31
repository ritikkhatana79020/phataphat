// Collecting and delivering. There is one parcel, and somebody or something is always holding it:
// the counter, the employee, the box on the scooter, the rider's hand, then the customer.
import * as THREE from 'three';
import { Figure, makeParcel, smooth } from './figure.js';
import { WALK } from './surface.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), near = (a, b, k) => a + clamp(b - a, -k, k), pick = (a, n) => a[Math.abs(n) % a.length];
const REST = V(0, 1.095, .58), ABOVE = V(0, 1.6, .56), SHIRTS = ['#e3b04b', '#c2334f', '#6f8fae', '#5f7f5a', '#e8e4da', '#7a5c9c', '#b85a45'];

export class Handover {
  constructor({ scene, bike, shops, solids, surf, sounds, P }) {
    Object.assign(this, { scene, bike, shops, solids, surf, sounds, P, order: null, act: null, holder: null, lid: 0, lidTo: 0, lidV: 0, shopNow: null, people: [], cam: 0, side: 1, busyUntil: 0 }); this.bag = makeParcel(); scene.add(this.bag); this.a = V(); this.b = V(); this.c = V(); this.q1 = new THREE.Quaternion(); this.q2 = new THREE.Quaternion(); this.eu = new THREE.Euler(0, 0, 0, 'YXZ');
  }
  /** Everyone here who might be standing in the road. */
  get guests() { return [...this.people.map(p => p.f), ...(this.shopNow ? [this.shopNow.staff] : [])]; }
  get locked() { return !!this.act; }
  get closeup() { return !!this.act && this.act.step !== 'come' || !!this.act && this.act.u > .5; }

  /** The game tells us which order is on. Called with null when it is over or given back. */
  set(o) {
    const was = this.order; this.order = o; if (o && was?.id === o.id && was.state === o.state) return;
    if (o?.state === 'accepted') { this.end(); const s = this.shops.get(o.store.id); if (this.shopNow && this.shopNow !== s) this.home(this.shopNow); this.shopNow = s; this.holder = 'under'; this.scene.add(this.bag); this.bag.visible = false; this.lift = 0; s.task = 'pack'; }
    else if (o?.state === 'picked_up') { if (this.holder !== 'box') { this.end(); this.stow(); if (this.shopNow) this.home(this.shopNow); } this.customer(o); }
    else { this.end(); if (was?.state === 'accepted') { this.holder = null; this.bag.visible = false; if (this.shopNow) this.home(this.shopNow); } else if (this.holder === 'box') { this.holder = null; this.bag.visible = false; } }
  }
  end() { this.act = null; this.lidTo = 0; }
  home(s) { s.task = 'home'; s.leg = s.leg ?? 0; }
  stow() { this.holder = 'box'; this.scene.remove(this.bag); this.bike.lean.add(this.bag); this.bag.position.copy(REST); this.bag.quaternion.setFromEuler(this.eu.set(0, this.restYaw ?? Math.PI / 2, 0)); this.bag.visible = true; }
  /** Out of the box and into the world, without moving. */
  free() { this.scene.attach(this.bag); }

  customer(o) {
    const g = o.drop, n = [...String(o.id)].reduce((s, c) => s * 31 + c.charCodeAt(0) | 0, 7), l = Math.hypot(g.stop[0] - g.door[0], g.stop[1] - g.door[1]), dx = (g.stop[0] - g.door[0]) / l, dz = (g.stop[1] - g.door[1]) / l, h = Math.atan2(dx, -dz);
    const f = new Figure({ shirt: pick(SHIRTS, n), body: n & 1 ? 'kurta' : 'shirt', bun: !!(n & 2), leg: pick(['#2b3350', '#4a4038', '#cfc5b0', '#1f2226'], n >> 2), skin: pick(['#8a5a3c', '#a9744f', '#6e4630', '#94623f'], n >> 4), size: n & 2 ? .95 : 1 }); f.place(...g.door, h); this.scene.add(f.root); this.people.push({ f, door: g.door, h, kerb: [g.door[0] + dx * .7, g.door[1] + dz * .7], id: o.id, task: 'wait' }); this.who = this.people.at(-1);
  }

  /** A place beside the scooter, on this side of it: x to the right, z behind the rider. */
  beside(x, z, out = this.a) { const { P } = this, s = Math.sin(P.h), c = Math.cos(P.h); return out.set(P.x + c * x - s * z, 0, P.z + s * x + c * z); }
  sideOf(f) { const { P } = this; return (f.x - P.x) * Math.cos(P.h) + (f.z - P.z) * Math.sin(P.h) >= 0 ? 1 : -1; }
  chooseSide(f, x, z) { const s = this.sideOf(f), ok = k => { const p = this.beside(k * x, z); return this.solids.free(p.x, p.z, .22); }; return ok(s) || !ok(-s) ? s : -s; }

  /** Start when the rider has stopped by the ring. `done` runs once the parcel has really changed hands. */
  begin(what, done) {
    if (this.act || performance.now() < this.busyUntil) return false; const f = what === 'pickup' ? this.shopNow?.staff : this.who?.f; if (!f || what === 'pickup' && this.holder !== 'staff' || what === 'deliver' && this.holder !== 'box') return false;
    const spot = what === 'pickup' ? [.68, .56] : [1.04, .1]; this.side = this.chooseSide(f, ...spot); this.act = { what, f, spot, done, step: 'come', u: 0, t: 0, x: this.P.x, z: this.P.z, round: this.side !== this.sideOf(f) }; return true;
  }
  /** Riding off before the parcel has moved is fine: they simply wait. */
  cancel() { if (this.act?.step !== 'come') return false; const A = this.act; this.act = null; this.lidTo = 0; if (A.what === 'deliver') this.who.task = 'wait'; return true; }

  update(dt, t) {
    const { P, bike, act: A } = this, body = bike.body, order = this.order;
    // ---- shops nearby are open for business ----
    for (const s of this.shops.values()) { const d = Math.hypot(s.s.door[0] - P.x, s.s.door[1] - P.z), on = d < 75; s.staff.root.visible = on; if (s.cook) s.cook.root.visible = on && d < 55; if (!on && s !== this.shopNow) { if (s.task) { s.task = null; s.leg = null; s.staff.place(...s.post, s.road); } continue; }
      if (s.cook?.root.visible) { const c = s.cook, a = c.arms[1]; a.w = 1; a.at.set(s.pan[0] + Math.sin(t * 3.1) * .07, WALK + 1.2, s.pan[1] + Math.cos(t * 3.1) * .07); c.bend = .14; c.look = Math.sin(t * .4) * .3; c.update(dt); }
      this.staff(s, dt, d); }
    // ---- customers who have been served go home with their food ----
    this.people = this.people.filter(p => { const f = p.f, d = Math.hypot(f.x - P.x, f.z - P.z); f.root.visible = d < 130; if (p !== this.who && d > 70) { this.scene.remove(f.root); if (p.bag) this.scene.remove(p.bag); return false; }
      if (p.task === 'home') { if (p.rest > 0) { p.rest -= dt; f.nod = Math.sin(clamp(p.rest * 4, 0, 3.14)) * .3; f.v = 0; } else if (f.walk(...p.kerb, dt, 1.3, false) || p.past) { p.past = true; if (f.walk(...p.door, dt, 1.3)) { p.task = 'in'; } } f.look = 0; f.bend = 0; }
      else if (p.task === 'wait' && !(A && A.f === f)) { const close = d < 24 && Math.abs(P.v) < 9, to = close ? p.kerb : p.door; if (f.walk(...to, dt, 1.3)) f.face(d < 60 ? Math.atan2(P.x - f.x, -(P.z - f.z)) : p.h, dt); f.look = 0; f.bend = 0; const a = f.arms[1], hail = d < 45 && d > 7 && order?.state === 'picked_up'; a.w = near(a.w, hail ? 1 : 0, dt * 2.5); f.ahead(.34 + Math.sin(t * 6.5) * .13, 1.83, .12, a.at); }
      if (p.bag) this.carry(f, p.bag); f.update(dt, this.surf); return true; });
    // ---- the lid ----
    this.lidV = near(this.lidV, (this.lidTo - this.lid) * 6, dt * 22); this.lid = clamp(this.lid + this.lidV * dt, 0, 1); if (this.lidTo === 0 && this.lid < .02 && this.lid > 0) { this.lid = 0; this.lidV = 0; this.sounds?.lid?.(P.x, P.z); } bike.lid.rotation.x = this.lid * 1.85;
    let twist = 0, dip = 0, look = 0, hand = 0; const h = body.hands[this.side], o = body.hands[-this.side];
    if (A) ({ twist, dip, look, hand } = this.play(A, dt, h)); const k = Math.min(1, dt * 6); body.twist += (twist * this.side - body.twist) * k; body.dip += (dip - body.dip) * k; body.look += (look * this.side - body.look) * k; h.w = near(h.w, hand, dt * 3.4); o.w = near(o.w, Math.abs(body.twist) > .5 ? .001 : 0, dt * 3);
    this.cam += ((this.closeup ? 1 : 0) - this.cam) * Math.min(1, dt * 2.4);
  }

  /** Bag held in both hands at the chest. */
  carry(f, bag) { f.ahead(0, 1.1, .3, bag.position); bag.quaternion.setFromEuler(this.eu.set(0, -f.h, 0)); this.hold(f, bag, 1); }
  hold(f, bag, w) { for (const a of f.arms) { a.w = w; a.at.set(a.s * .148, -.05, .02).applyQuaternion(bag.quaternion).add(bag.position); } }

  /** The employee: packs at the counter, comes to the kerb with the order, and goes back in afterwards. */
  staff(s, dt, d) {
    const f = s.staff, mine = s === this.shopNow, ready = mine && this.order?.state === 'accepted' && this.order.readyAt <= this.now(), bag = this.bag; if (mine && ['counter', 'staff'].includes(this.holder)) bag.visible = d < 90; if (this.act?.f === f) return; f.bend = 0; f.look = 0;
    if (mine && s.task === 'pack') { // the bag comes up from under the counter and gets filled
      const [cx, cy, cz] = s.counter, at = s.at(cx, cz), back = f.walk(...(s.leg > 0 ? s.way[s.leg - 1] : s.post), dt, 1.5, !(s.leg > 0)); if (back && s.leg > 0) s.leg--; else if (back && f.face(s.road, dt)) {
        this.lift = Math.min(1, this.lift + dt * .8); const u = smooth(0, 1, this.lift); if (this.holder === 'under' || this.holder === 'counter') { this.holder = 'counter'; bag.position.set(at[0], WALK + cy - (1 - u) * .42, at[1]); bag.quaternion.setFromEuler(this.eu.set(0, -s.road, 0)); }
        if (!ready) { const a = f.t * 2.2; f.arms.forEach(q => { q.w = near(q.w, 1, dt * 2); const r = q.s > 0 ? Math.max(0, Math.sin(a)) : Math.max(0, -Math.sin(a)); q.at.set(q.s * (.1 + r * .24), .13 - r * .16 + (1 - r) * .02, 0).applyQuaternion(bag.quaternion).add(bag.position); }); f.bend = .16; }
        else { s.grab = Math.min(1, (s.grab || 0) + dt * 1.3); const g = smooth(.25, 1, s.grab), to = f.ahead(0, 1.1, .3, this.a), from = this.b.set(at[0], WALK + cy, at[1]); this.hold(f, bag, Math.max(f.arms[0].w, smooth(0, .3, s.grab))); bag.position.lerpVectors(from, to, g); bag.position.y += Math.sin(g * Math.PI) * .07; if (s.grab >= 1) { s.task = 'out'; s.leg = 0; s.grab = 0; this.holder = 'staff'; } } } }
    else if (s.task === 'out') { const go = d < 60, L = s.way.length; if (go && s.leg < L) { if (f.walk(...s.way[s.leg], dt, 1.5, false)) s.leg++; } else if (go ? f.walk(...s.kerb, dt, 1.4) : true) f.face(d < 40 && go ? Math.atan2(this.P.x - f.x, -(this.P.z - f.z)) : s.road, dt); this.carry(f, bag); }
    else if (s.task === 'home') { for (const a of f.arms) a.w = near(a.w, 0, dt * 2.5); if (s.rest > 0) { s.rest -= dt; f.nod = Math.sin(clamp(s.rest * 4, 0, 3.14)) * .28; f.v = 0; } else if (s.leg > 0) { if (f.walk(...s.way[s.leg - 1], dt, 1.4, false)) s.leg--; } else if (f.walk(...s.post, dt, 1.4) && f.face(s.road, dt)) { s.task = null; if (this.shopNow === s && this.order?.store?.id !== s.s.id) this.shopNow = null; } }
    else { for (const a of f.arms) a.w = near(a.w, 0, dt * 2.5); f.look = Math.sin(f.t * .37) * .5; }
    f.update(dt, s.leg === s.way.length && s.task !== 'pack' ? this.surf : null); if (mine && s.task === 'out') this.carry(f, bag);
  }
  now() { return Date.now(); }

  /** The scene itself, one step after another. Returns what the rider's body should be doing. */
  play(A, dt, h) {
    const { P, bike, side, bag } = this, f = A.f, pickup = A.what === 'pickup', spot = this.beside(side * A.spot[0], A.spot[1], this.c), S = this.beside(-side, 0, this.b), facing = Math.atan2(S.x - P.x, -(S.z - P.z)), L = bike.lean.matrixWorld, world = (v, out) => out.copy(v).applyMatrix4(L); A.t += dt; const R = { twist: 0, dip: 0, look: .3, hand: 0 }, next = s => { A.step = s; A.u = 0; };
    const lidEdge = () => h.at.set(side * .3, .02, -.42).applyMatrix4(bike.lid.matrixWorld);
    if (A.step === 'come') {
      const D = Math.hypot(spot.x - f.x, spot.z - f.z); let there = false; f.look = 0; f.bend = 0;
      if (A.round) { const r = this.beside(0, 2.1, this.a); if (f.walk(r.x, r.z, dt, 1.6, false)) A.round = false; } else if (pickup && this.shopNow.leg < this.shopNow.way.length) { const s = this.shopNow; if (f.walk(...s.way[s.leg], dt, 1.6, false)) s.leg++; } else there = f.walk(spot.x, spot.z, dt, 1.55) && f.face(facing, dt);
      if (pickup) this.carry(f, bag); else for (const a of f.arms) a.w = near(a.w, 0, dt * 2.5);
      if (D < 2.8 && !A.round) { A.u = Math.min(1, A.u + dt * 1.5); R.twist = 1.15; R.look = .45; if (A.u > .45) { R.hand = this.lid < .5 || !pickup ? 1 : 0; lidEdge(); if (this.lid > .35) h.at.lerp(world(this.over ??= V(0, 1.68, .46), this.b), smooth(.35, .8, this.lid)); if (h.w > .85) this.lidTo = 1; } } if (there && this.lid > .93) next('move');
      f.update(dt, this.surf); if (pickup) this.carry(f, bag);
    } else if (pickup) {
      if (A.step === 'move') { // over the rim, then down inside
        A.u = Math.min(1, A.u + dt / 1.7); R.twist = 1; R.look = .5; const u = A.u, from = f.ahead(0, 1.1, .3, this.a); this.q1.setFromEuler(this.eu.set(0, -f.h, 0)); this.restYaw = side * Math.PI / 2; bike.lean.getWorldQuaternion(this.q2); this.q2.multiply(new THREE.Quaternion().setFromEuler(this.eu.set(0, this.restYaw, 0)));
        bag.position.copy(from).lerp(world(ABOVE, this.b), smooth(0, .5, u)).lerp(world(REST, this.b), smooth(.5, 1, u)); bag.quaternion.slerpQuaternions(this.q1, this.q2, smooth(.1, .5, u)); f.bend = smooth(.15, .5, u) * .3 + smooth(.5, .9, u) * .22; f.nod = -.2; f.update(dt, this.surf); this.hold(f, bag, 1); f.update(0); if (u > .97 && !A.set) { A.set = true; this.sounds?.rustle?.(P.x, P.z); }
        if (u >= 1) { this.stow(); next('off'); } }
      else if (A.step === 'off') { A.u += dt; this.hold(f, this.tmp(world(REST, this.b)), 1); for (const a of f.arms) a.w = 1 - smooth(0, .55, A.u); f.bend = .5 * (1 - smooth(0, .5, A.u)); f.nod = 0; f.update(dt, this.surf); R.twist = 1; R.look = .4; if (A.u > .3) { R.hand = 1; h.at.copy(this.b.set(side * .2, 1.95, .5)).applyMatrix4(L); } if (A.u > .6) next('shut'); }
      else this.shut(A, dt, R, h, lidEdge, () => { const s = this.shopNow; s.task = 'home'; s.leg = s.way.length; s.rest = .8; }, f);
    } else {
      const offer = this.a.set(side * .6, 1.24, .1).applyMatrix4(L), hand = () => h.at.set(0, .15, 0).applyQuaternion(bag.quaternion).add(bag.position);
      if (A.step === 'move') { // the rider reaches in, lifts it clear, and holds it out
        A.u += dt; R.twist = 1.15; R.dip = .12; R.look = .45; R.hand = 1; const u = clamp((A.u - .55) / 1.55, 0, 1); if (u > 0 && this.holder === 'box') { this.free(); this.holder = 'rider'; this.sounds?.rustle?.(P.x, P.z); }
        if (u > 0) { bag.position.copy(world(REST, this.b)).lerp(world(ABOVE, this.b), smooth(0, .5, u)).lerp(offer, smooth(.45, 1, u)); bike.lean.getWorldQuaternion(this.q1); this.q2.copy(this.q1).multiply(new THREE.Quaternion().setFromEuler(this.eu.set(0, side * Math.PI / 2, 0))); this.q1.multiply(new THREE.Quaternion().setFromEuler(this.eu.set(0, this.restYaw ?? Math.PI / 2, 0))); bag.quaternion.slerpQuaternions(this.q1, this.q2, smooth(.5, 1, u)); R.twist = 1.15 - smooth(.5, 1, u) * .15; R.look = .3; }
        else { bag.updateWorldMatrix(true, false); h.at.set(0, .15, 0).applyMatrix4(bag.matrixWorld).lerp(world(this.over, this.b), 1 - smooth(.12, .5, A.u)); } if (u > 0) { hand(); h.w = 1; } for (const a of f.arms) { a.w = smooth(.55, 1, u); a.at.set(a.s * .148, -.05, .02).applyQuaternion(bag.quaternion).add(u > 0 ? bag.position : offer); } f.bend = smooth(.6, 1, u) * .08; f.update(dt, this.surf); if (u >= 1) next('take'); }
      else if (A.step === 'take') { // both have it, then only the customer does
        A.u += dt; R.twist = 1; R.look = .3; const u = smooth(.35, .95, A.u); f.bend = .08 * (1 - u); f.update(dt, this.surf); this.q1.setFromEuler(this.eu.set(0, -f.h, 0)); if (A.u > .3) this.holder = 'customer'; bag.position.copy(offer).lerp(f.ahead(0, 1.1, .3, this.b), u); bag.quaternion.slerp(this.q1, u); this.hold(f, bag, 1); f.update(0); if (A.u < .38) { R.hand = 1; hand(); h.w = 1; } else R.hand = 0;
        if (A.u >= 1) { const p = this.who; p.bag = bag; p.task = 'home'; p.rest = .9; p.past = false; this.who = null; this.bag = makeParcel(); this.scene.add(this.bag); this.sounds?.murmur(f.x, f.z); A.done?.(); A.done = null; next('shut'); } }
      else this.shut(A, dt, R, h, lidEdge, () => { this.holder = null; });
    }
    return R;
  }
  tmp(p) { this.fake ??= new THREE.Object3D(); this.fake.position.copy(p); this.fake.quaternion.copy(this.q2); return this.fake; }
  /** The rider closes the lid and turns back to the road. */
  shut(A, dt, R, h, edge, after, f) {
    A.u += dt; R.twist = 1; R.look = .3; if (f) { for (const a of f.arms) a.w = near(a.w, 0, dt * 3); f.bend = 0; f.update(dt, this.surf); } if (A.u > .1) this.lidTo = 0; if (this.lid > .02 || A.u < .35) { R.hand = this.lid < .62 || h.w > .4 ? 1 : 0; if (this.lid < .62) edge(); }
    else { R.twist = 0; this.act = null; this.busyUntil = performance.now() + 700; after(); A.done?.(); }
  }
  /** Where to look from while the parcel changes hands: across the scooter, towards whoever is there. */
  view(eye, look) { const s = this.side; if (this.act) this.angle = this.act.what === 'deliver' ? 1 : 0; const f = this.angle || 0; this.beside(-s * (3.1 - f * 1.5), .75 - f * 3.5, eye); this.beside(s * (.4 + f * .1), .3 - f * .1, look); look.y = this.P.y + 1.22;
    let crowd = 0; for (const c of this.traffic?.cars || []) if (!c.dead) { const x = c.x - eye.x, z = c.z - eye.z, d = Math.hypot(x, z); if (d < 12) crowd = Math.max(crowd, 1 - clamp((d - 5) / 5, 0, 1)); } this.high = (this.high || 0) + (crowd - (this.high || 0)) * .05; eye.lerp(look, this.high * .3); eye.y = this.P.y + 2.3 + this.high * 1.5; }
}
