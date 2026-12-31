// Vehicles that follow, overtake, dodge potholes, stop for people and signals, and get stuck like everyone else.
import * as THREE from 'three';
import { rng, glowMat, merge, tint } from './city3d.js';
import { KINDS, moving } from './vehicles.js';
import { paintable, B, C } from './shapes.js';
import { ROAD } from './surface.js';
import { Signals } from './signals.js';
import { dividerPlan, HALF_W } from './divider.js';
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), clamp = THREE.MathUtils.clamp;
const MIX = ['auto', 'bike', 'car', 'scoot', 'auto', 'taxi', 'bike', 'van', 'cycle', 'suv', 'auto', 'scoot', 'car', 'bike', 'bus', 'auto'];
/** How each kind of driver takes a horn from behind: how willing, how far they shift at most, and how long they take to react. */
const MANNERS = { bike: { will: .85, most: .9, wait: [.15, .9] }, scoot: { will: .8, most: .85, wait: [.2, 1.1] }, cycle: { will: .75, most: .7, wait: [.3, 1.2] }, auto: { will: .72, most: 1.15, wait: [.25, 1.6] }, taxi: { will: .6, most: 1.05, wait: [.4, 2] }, car: { will: .6, most: 1.05, wait: [.5, 2.2] }, suv: { will: .48, most: .95, wait: [.6, 2.6] }, van: { will: .5, most: .9, wait: [.7, 2.8] }, bus: { will: .3, most: .7, wait: [1.2, 3.6] } };
const CALM = { humps: [], holes: [], pools: [], works: [], park: [] };
const TILT = new THREE.Object3D(); TILT.rotation.order = 'YXZ';

/** Which streets lead nowhere: past them there is only a small dead-end pocket, so a passing driver would have to turn round. */
function culDeSacs(nav) {
  const ok = e => e.rank < 4, N = nav.nodes.length, adj = nav.adj.map(l => l.filter(([, id]) => ok(nav.edges[id]))), tin = new Int32Array(N).fill(-1), low = new Int32Array(N), size = new Int32Array(N), root = new Int32Array(N), dead = new Set(), bridges = []; let t = 0, main = -1;
  for (let r = 0; r < N; r++) {
    if (tin[r] >= 0 || !adj[r].length) continue; const st = [[r, -1, 0]]; tin[r] = low[r] = t++; size[r] = 1; root[r] = r;
    while (st.length) { const f = st.at(-1), [n, via] = f; if (f[2] < adj[n].length) { const [m, id] = adj[n][f[2]++]; if (id === via) continue; if (tin[m] >= 0) low[n] = Math.min(low[n], tin[m]); else { tin[m] = low[m] = t++; size[m] = 1; root[m] = r; st.push([m, id, 0]); } } else { st.pop(); const p = st.at(-1)?.[0]; if (p !== undefined) { size[p] += size[n]; low[p] = Math.min(low[p], low[n]); if (low[n] > tin[p]) bridges.push([via, n, r]); } } }
    if (main < 0 || size[r] > size[main]) main = r;
  }
  for (const [id, n, r] of bridges) { const far = nav.edges[id].b === n ? 1 : -1, away = size[n] * 2 <= size[r]; dead.add(id * 2 + ((away ? far : -far) > 0 ? 1 : 0)); }
  return { has: (id, dir) => dead.has(id * 2 + (dir > 0 ? 1 : 0)), main: new Set(nav.edges.filter(e => ok(e) && root[e.a] === main && tin[e.a] >= 0).map(e => e.id)) };
}

export class Traffic {
  constructor(scene, nav, surf, solids, n = 58) {
    Object.assign(this, { nav, surf, solids, r: rng(21), sets: {}, cars: [], people: null, sounds: null, spray: null, walls: [] }); this.sig = new Signals(scene, nav, surf, solids); this.div = dividerPlan(nav, surf); { const dead = culDeSacs(nav); const trap = new Set(), at = (id, dir) => id * 2 + (dir > 0 ? 1 : 0); this.blind = { main: dead.main, has: (id, dir) => dir < 0 && nav.edges[id].one || trap.has(at(id, dir)) || dead.has(id, dir) };
      // a way in whose every way out runs against a one-way street is no way at all
      for (let n = -1; n !== trap.size;) { n = trap.size; for (const e of nav.edges) if (e.rank < 4) for (const dir of [1, -1]) if (!this.blind.has(e.id, dir)) { const end = dir > 0 ? e.b : e.a, l = nav.adj[end].filter(([, id]) => id !== e.id && nav.edges[id].rank < 4); if (l.length && !l.some(([, id]) => !this.blind.has(id, nav.edges[id].a === end ? 1 : -1))) trap.add(at(e.id, dir)); } } } this.byEdge = new Map(); this.t = 0;
    const mat = paintable(); this.rims = {}; let wheels = 0;
    for (const k in KINDS) { const c = MIX.filter(q => q === k).length * Math.ceil(n / MIX.length) + 4, m = new THREE.InstancedMesh((this.rims[k] = moving(k)).geo, mat, c); wheels += c * this.rims[k].wheels.length; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.setColorAt(0, new THREE.Color()); scene.add(m); this.sets[k] = m; }
    const tyre = tint(new THREE.TorusGeometry(.8, .2, 7, 18).rotateY(Math.PI / 2).scale(2.5, 1, 1), '#1b1b1e');
    this.wheels = new THREE.InstancedMesh(merge([tyre, C(.6, .6, .7, 0, 0, 0, '#aeb3ba', 14).rotateZ(Math.PI / 2), C(.16, .16, .82, 0, 0, 0, '#5c6168', 8).rotateZ(Math.PI / 2), ...[0, 1, 2, 3, 4].map(i => B(.76, .3, .16, 0, .38, 0, '#4a4e55').rotateX(i * 1.2566))]), new THREE.MeshLambertMaterial({ vertexColors: true }), wheels); this.wheels.frustumCulled = false; this.wheels.castShadow = true; scene.add(this.wheels);
    const col = (g, c) => { g = g.toNonIndexed(); const k = new THREE.Color(c), a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) k.toArray(a, i); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
    this.glow = new THREE.InstancedMesh(merge([col(new THREE.PlaneGeometry(5, 13).rotateX(-Math.PI / 2).translate(0, .1, -7), '#6d6448'), col(new THREE.PlaneGeometry(2.4, 1.1).translate(0, .75, -.3), '#fff0c4')]), glowMat(), n); this.glow.frustumCulled = false; this.glow.visible = false; this.lights = 0; scene.add(this.glow); // lights: 0 by day, 1 after dark; each driver switches on at a different moment
    this.lamp = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ toneMapped: false }), n * 6); this.lamp.frustumCulled = false; this.lamp.setColorAt(0, new THREE.Color()); scene.add(this.lamp);
    this.flare = new THREE.InstancedMesh(col(new THREE.PlaneGeometry(1.5, 1.5), '#ffffff'), glowMat(), n * 4); this.flare.frustumCulled = false; this.flare.setColorAt(0, new THREE.Color()); scene.add(this.flare);
    this.C = { brake: new THREE.Color('#ff2413'), tail: new THREE.Color('#7d120c'), amber: new THREE.Color('#ffa21a'), glowR: new THREE.Color('#d0220f'), glowT: new THREE.Color('#5a0f08'), glowA: new THREE.Color('#b8700c') };
    for (let i = 0; i < n; i++) this.cars.push({ id: i, kind: MIX[i % MIX.length], dead: true, x: undefined, seed: this.r() * 100 });
  }
  lane(c, e = c.e) { const w = e.w / 2, K = KINDS[c.kind]; if (e.one) { const right = Math.min(w, (e.far?.find(d => d) || 99) / 2, this.div.right(e.id, 0, e.len) || 99) - K.hw - HALF_W - .35, left = w - K.hw - .3; return K.two ? -right + this.r() * (left + right - .3) : c.kind === 'bus' ? Math.min(left, w * .36) : this.r() < .5 ? left * .62 : clamp(-w * .28, -right, 0); } // a one-way half: two loose lanes and scooters anywhere between
    if (e.len < 18) return Math.min(1.1, w - K.hw - .2); // short links between two streets: keep near the middle, there is a corner at both ends
    if (K.two) return clamp(w * (.35 + this.r() * .5), .9, w - .7); if (c.kind === 'bus') return w * .52; return w >= 4.4 && this.r() < .45 ? w * .3 : clamp(w * .55, 1.15, w - K.hw - .25); }
  spawn(c, px, pz, min) {
    for (let t = 0; t < 16; t++) {
      const a = this.r() * 6.28, d = min + this.r() * (215 - min), s = this.nav.snap(px + Math.cos(a) * d, pz + Math.sin(a) * d, 2); if (!s || s.edge.len < 20 || s.edge.rank === 4 || !this.blind.main.has(s.edge.id) || Math.hypot(s.x - px, s.z - pz) < min) continue; const I = this.surf.info[s.edge.id];
      if (s.edge.rank === 3 && this.r() < .72) continue; if (this.r() > .35 + I.busy * .5 + I.jam * .5 || this.shut?.(s.edge, s.s)) continue; if (c.kind === 'bus' && (s.edge.rank > 1 || s.edge.len < 45)) continue;
      let dir = this.r() < .5 ? 1 : -1; const K = KINDS[c.kind]; if (this.blind.has(s.edge.id, dir)) dir = -dir; if (this.blind.has(s.edge.id, dir)) continue; const lat = this.lane(c, s.edge), p = this.point(c, lat, s.edge, s.s, dir); if (this.cars.some(o => o !== c && !o.dead && Math.hypot(o.x - p[0], o.z - p[1]) < KINDS[o.kind].hl + K.hl + 1.6)) continue;
      Object.assign(c, { e: s.edge, s: s.s, dir, dead: false, v: 4, top: K.top[0] + this.r() * (K.top[1] - K.top[0]), lat, latT: lat, home: lat, tint: new THREE.Color(K.tints[Math.floor(this.r() * K.tints.length)]), h: p[2], path: null, came: 0, trail: [], sum: 0, ox: 0, oz: 0, tw: 0, steer: 0, dist: this.r() * 9, y: ROAD, vy: 0, pitch: 0, roll: 0, acc: 0, yaw: 0, kx: 0, kz: 0, spin: 0, hold: 0, stuck: 0, mad: 0, turn: 0, over: 0, drift: 0, give: null, next: null, honk: 3 + this.r() * 20, bold: this.r(), gone: 0, broken: false, born: (c.born || 0) + 1 }); this.seat(c, p); this.choose(c); return;
    }
  }
  /** A place on a street, `lat` metres left of the middle. Bends are rounded, so nothing jumps at a corner in the map. */
  point(c, lat, e = c.e, s = c.s, dir = c.dir) {
    const q = v => this.nav.at(e, clamp(v, 0, e.len)), a = q(s - 2.4), b = q(s + 2.4), m = q(s); let dx = b.x - a.x, dz = b.z - a.z; const l = Math.hypot(dx, dz); if (l > .3) { dx /= l; dz /= l; } else { dx = m.dx; dz = m.dz; }
    const w = Math.min(1, s / 2.4, (e.len - s) / 2.4) * .5, o = lat * dir; return [m.x + ((a.x + b.x) / 2 - m.x) * w + dz * o, m.z + ((a.z + b.z) / 2 - m.z) * w - dx * o, Math.atan2(dx * dir, -dz * dir)];
  }
  /** Put both axles down. The front one is steered along the path; the rear one can only be towed after it. */
  seat(c, p) { const L = KINDS[c.kind].hl * 1.24; c.fx = p[0]; c.fz = p[1]; c.rx = p[0] - Math.sin(p[2]) * L; c.rz = p[1] + Math.cos(p[2]) * L; c.h = p[2]; c.x = (c.fx + c.rx) / 2; c.z = (c.fz + c.rz) / 2; }
  /** Pick the next street early, so the indicator can come on and the speed drop before the corner. */
  choose(c) {
    const node = c.dir > 0 ? c.e.b : c.e.a, here = this.nav.at(c.e, c.dir > 0 ? c.e.len : 0), h = Math.atan2(here.dx * c.dir, -here.dz * c.dir), K = KINDS[c.kind], roads = this.nav.adj[node].filter(([, id]) => id !== c.e.id && this.nav.edges[id].rank < 4), wide = roads.filter(([, id]) => c.kind !== 'bus' || this.nav.edges[id].rank <= 2);
    const opts = (wide.length ? wide : roads).map(([, id]) => { const e = this.nav.edges[id], dir = e.a === node ? 1 : -1, a = this.nav.at(e, dir > 0 ? 0 : e.len), t = wrap(Math.atan2(a.dx * dir, -a.dz * dir) - h), blind = this.blind.has(e.id, dir); return { e, dir, t, blind, w: (this.nav.toll(e) > 150 ? .03 : 1) * (4 - e.rank) * (1.6 - Math.abs(t) * .4) * (e.rank <= c.e.rank ? 2 : .8) * (e.len < 12 && e.rank === 3 ? .25 : 1) }; }), open = opts.filter(o => !o.blind), some = open.length ? open : opts, link = this.wound(c) + wrap(h - c.h), onward = o => o.e.len > 26 || this.exits(o.e, o.dir).some(t => Math.abs(o.t + link + t) < 2.3), easy = some.filter(o => Math.abs(o.t) < 2.2 && Math.abs(o.t + link) < 2.2), good = easy.filter(onward), calm = o => Math.abs(o.t + link) < 2.6 && Math.abs(o.t) < 2.6, least = [...(open.some(calm) ? open : opts)].sort((a, b) => Math.abs(a.t + link) - Math.abs(b.t + link)).filter((o, i) => !i || Math.abs(o.t + link) < 2.6 && Math.abs(o.t) < 2.6), pool = good.length ? good : easy.length ? easy : least; // no doubling back through a gap in the divider, and nobody drives into a dead end
    let q = this.r() * pool.reduce((s, o) => s + Math.max(.02, o.w), 0); c.next = pool.find(o => (q -= Math.max(.02, o.w)) <= 0) || pool[0] || { e: c.e, dir: -c.dir, t: Math.PI, back: true };
    const n = c.next, th = Math.abs(n.t), outer = c.e.w / 2 - K.hw - .3; n.halt = n.back && !K.two && c.kind !== 'auto'; n.lat = n.back ? outer : th < .6 ? this.keep(c, n.e) : this.lane(c, n.e); if (n.back) c.home = outer; const need = Math.max(Math.abs(c.lat), n.lat) * Math.tan(Math.min(th, 2.3) / 2) + 1.3, like = th < .3 ? 2.6 : Math.max(c.e.w, n.e.w) / 2 + (K.two ? 2.2 : c.kind === 'bus' ? 6 : 2.6);
    c.cut = Math.min(Math.max(like, need), c.e.len * .46); n.cut = Math.min(Math.max(like, need), n.e.len * .46); n.v = clamp(Math.sqrt((K.two ? 2.4 : c.kind === 'bus' ? 1.3 : 2) * Math.min(c.cut, n.cut) / Math.max(.05, Math.tan(Math.min(th, 2.9) / 2))), 1.7, 9);
    if (n.e.len < 16 && !n.back) { const on = this.exits(n.e, n.dir), bend = on.length ? Math.min(...on.map(Math.abs)) : 2; if (bend > .7) n.v = Math.min(n.v, Math.sqrt(4 + 1.8 * n.e.len)); } // a corner straight after this one: arrive slowly enough for both
    if (!n.back) { // some corners need an earlier start; find it now, while there is still road left
      const base = c.cut; let best = 9; for (const k of [1, 1.4, 2, 2.8]) { const cut = Math.min(base * k, c.e.len * .46), p = this.point(c, c.lat, c.e, c.dir > 0 ? c.e.len - cut : cut, c.dir), w = this.through(c, p, n, n.lat).wild; if (w < best - .06) { best = w; c.cut = cut; } if (best < .1) break; }
    }
    c.turn = th > .5 && roads.length > 1 ? Math.sign(n.t) : 0;
  }
  /** Which ways lead on from the far end of a street, as turns. A short link that only leads back is not worth entering. */
  exits(e, dir) { const k = e.id * 2 + (dir > 0 ? 1 : 0), memo = this.memo ??= new Map(); if (memo.has(k)) return memo.get(k); const n = dir > 0 ? e.b : e.a, q = this.nav.at(e, dir > 0 ? e.len : 0), h = Math.atan2(q.dx * dir, -q.dz * dir), a0 = this.nav.at(e, dir > 0 ? 0 : e.len), bend = wrap(h - Math.atan2(a0.dx * dir, -a0.dz * dir)), l = this.nav.adj[n].filter(([, id]) => id !== e.id && this.nav.edges[id].rank < 4).map(([, id]) => { const f = this.nav.edges[id], d = f.a === n ? 1 : -1, a = this.nav.at(f, d > 0 ? 0 : f.len); return this.blind.has(id, d) ? null : bend + wrap(Math.atan2(a.dx * d, -a.dz * d) - h); }).filter(t => t !== null); memo.set(k, l); return l; }
  /** How far round has it turned over the last forty metres? Keeps anyone from driving in circles. */
  wound(c) { return c.trail.length ? c.sum - c.trail[0][1] : 0; }
  /** Carrying straight on: stay in the same line on the next street, as far as its width allows. */
  keep(c, e) { const K = KINDS[c.kind], top = e.w / 2 - K.hw - .25; return clamp(c.lat, -this.reach(c, e, e.a === c.e.a || e.a === c.e.b ? 0 : e.len, 1), top); }
  /** How far right of its street's middle it may drift: up to the divider where there is one, or will be in a moment. */
  reach(c, e, s, far) { const K = KINDS[c.kind], d = this.div.right(e.id, s - K.hl * 2.2, s + far), edge = e.w / 2 - K.hw - .2; return e.one ? Math.min(edge, (d || (e.far?.[Math.round(clamp(s, 0, e.len) / 2)] || 99) / 2) - HALF_W - K.hw - .16) : edge; }
  inner(c) { return -this.reach(c, c.e, c.s, 12 + c.v * 3.4); }
  /** Leave the street and swing through the junction on one smooth curve that starts and ends in line with both roads. */
  swing(c) {
    const n = c.next, a = this.point(c, c.lat), th = Math.abs(n.t); if (th < .6 && !n.back) n.lat = this.keep(c, n.e);
    c.path = this.through(c, [c.fx, c.fz, a[2]], n, n.lat); n.cut = c.path.cut;
  }
  /** Try a few ways through a junction and take the one that swerves least. */
  through(c, a, n, lat) {
    let best = null; for (const k of [1, 1.35, 1.8, 2.5]) { const cut = Math.min(n.cut * k, n.e.len * .46); if (best && cut <= best.cut + .1) break; const p = this.curve(a, this.point(c, lat, n.e, n.dir > 0 ? cut : n.e.len - cut, n.dir), n.v); p.cut = cut; if (n.e.one || c.e.one) for (let u = .04; u < 1; u += .08) { const w = 1 - u, at = q => w * w * w * q[0] + 3 * w * w * u * q[1] + 3 * w * u * u * q[2] + u * u * u * q[3]; if (this.div.hit(at(p.x), at(p.z), KINDS[c.kind].hw + .1)) p.wild += .4; } if (!best || p.wild < best.wild - .05) best = p; if (best.wild < .12) break; }
    return best;
  }
  curve(a, b, v) {
    const [fx, fz] = a, D = Math.hypot(b[0] - fx, b[1] - fz), net = wrap(b[2] - a[2]), th = Math.max(.01, Math.abs(net)), k = D * Math.min(.72, 4 / 3 * Math.tan(th / 4) / (2 * Math.sin(th / 2)));
    const A = [Math.sin(a[2]), -Math.cos(a[2])], B = [Math.sin(b[2]), -Math.cos(b[2])], X = b[0] - fx, Z = b[1] - fz, det = A[0] * B[1] - A[1] * B[0]; let ka = k, kb = k;
    if (Math.abs(det) > .25) { const da = (X * B[1] - Z * B[0]) / det, db = (X * A[1] - Z * A[0]) / -det; if (da > 0) ka = Math.min(k, da * .92); if (db > 0) kb = Math.min(k, db * .92); v = Math.min(v, clamp(Math.sqrt(2.2 * Math.max(.8, Math.min(da, db))), 1.7, 9)); } // handles may not reach past the corner itself
    const x = [fx, fx + A[0] * ka, b[0] - B[0] * kb, b[0]], z = [fz, fz + A[1] * ka, b[1] - B[1] * kb, b[1]]; let lo = 0, hi = 0, h = 0, was = a[2];
    for (let i = 1; i <= 8; i++) { const u = i / 8 - .06, w = 1 - u, q = p => 3 * w * w * (p[1] - p[0]) + 6 * w * u * (p[2] - p[1]) + 3 * u * u * (p[3] - p[2]), t = Math.atan2(q(x), -q(z)); h += wrap(t - was); was = t; lo = Math.min(lo, h); hi = Math.max(hi, h); }
    return { u: 0, v, x, z, wild: Math.max(hi - Math.max(0, net), Math.min(0, net) - lo) };
  }
  update(dt, P, near) {
    this.t += dt; this.sig.update(dt, P, this.lights); const n = {}, cars = this.cars, blink = this.t % .74 < .4, night = this.lights > .5; let lit = 0, lamps = 0, flares = 0, rims = 0; for (const k in this.sets) n[k] = 0;
    const folk = this.people?.onRoad || [];
    for (const c of cars) {
      const far = c.dead ? 1e9 : Math.hypot(c.x - P.x, c.z - P.z); if (far > 245 || c.gone > 1) { this.spawn(c, P.x, P.z, c.x === undefined ? 22 : 105); if (c.dead) continue; }
      const K = KINDS[c.kind], road = this.surf.info[c.e.id], I = c.path ? { ...CALM, jam: road.jam, wear: road.wear } : road, nose = K.hl * .38, tail = K.hl * 1.62, fx = Math.sin(c.h), fz = -Math.cos(c.h), left = c.path ? 0 : c.dir > 0 ? c.e.len - c.s : c.s, tune = 1 - road.jam * (.62 + .25 * Math.sin(this.t * .23 + c.s * .045)); let top = c.top * (c.rush > 0 ? 1.18 : 1) * Math.max(.2, tune) * (1 - this.surf.wet * .14) * (c.e.rank === 3 ? .72 : 1), gap = 60, lead = 0, who = null, want = c.home, dodge = false, roomL = 9, roomR = 9; const G = c.give;
      if (G) { if (this.t > G.till || c.path) { if (G.lat !== null && c.id % 5 < 2 && !c.path) c.home = c.lat; c.give = null; } else if (this.t > G.from) { if (G.lat === null) { const free = this.room(c, G.way, G.who); if (free < .15) c.give = null; else G.lat = c.lat + G.way * Math.min(G.by, free); } if (G.lat !== null) want = G.lat; } }
      // who is in front of me?
      const see = (x, z, hl, hw, v, what) => { const dx = x - c.x, dz = z - c.z; if (dx * dx + dz * dz > 1200 && what !== 'event') return; const f = dx * fx + dz * fz; if (f <= 0) return; const side = dx * -fz + dz * fx, l = Math.abs(side); if (what === 'person' && f < 16 && l < hw + K.hw + .55) want = side < 0 ? Math.min(want, c.lat - (hw + K.hw + .6 - l)) : Math.max(want, Math.min(c.e.w / 2 - K.hw, c.lat + hw + K.hw + .6 - l)); if (l > hw + K.hw + (what === 'person' ? .02 : .18)) return; const g = f - hl - K.hl; if (g < gap) { gap = Math.max(0, g); lead = v; who = what; } };
      if (c.stuck < 5 || c.id % 3) for (const o of cars) if (o !== c && !o.dead) { const dx = o.x - c.x, dz = o.z - c.z; if (dx * dx + dz * dz > 1100) continue; const O = KINDS[o.kind], cs = Math.cos(o.h - c.h), sn = Math.abs(Math.sin(o.h - c.h)); if (cs > .7) { const f = dx * fx + dz * fz, l = dx * fz - dz * fx, long = K.hl + O.hl + .5 + Math.max(0, c.v - o.v) * .7, by = Math.abs(l) - K.hw - O.hw - .14; if (f < long && f > -K.hl - O.hl - .5 - Math.max(0, o.v - c.v) * .7 && by > -.6) { if (l > 0) roomL = Math.min(roomL, by); else roomR = Math.min(roomR, by); } } if (cs < -.6 && Math.abs(o.lat) + Math.abs(c.lat) > O.hw + K.hw) continue; see(o.x, o.z, O.hl * Math.abs(cs) + O.hw * sn, O.hw * Math.abs(cs) + O.hl * sn, o.v * cs, o); }
      if (far < 40) see(P.x, P.z, 1, .4, P.v * Math.cos(P.h - c.h), 'rider'); if (far < 130) for (const p of folk) see(p.x, p.z, .3, .35, 0, p.beast ? 'beast' : 'person');
      // a procession, a crowd or a barricade: slow down well before it, and stop behind it
      if (far < 170) for (const w of this.walls) { const cs = Math.abs(Math.cos(w.h - c.h)), sn = Math.abs(Math.sin(w.h - c.h)), dx = w.x - c.x, dz = w.z - c.z, f = dx * fx + dz * fz; if (f < 0 || f > 45 + w.hl || Math.abs(dx * -fz + dz * fx) > 16) continue; see(w.x, w.z, w.hl * cs + w.hw * sn, w.hw * cs + w.hl * sn, w.v * Math.cos(w.h - c.h), 'event'); if (who === 'event') top = Math.min(top, 1.6 + gap * .24); }
      // how fast does the road let me go?
      const slow = (d, v) => { if (d >= 0) top = Math.min(top, Math.sqrt(v * v + 2 * 1.9 * d)); };
      for (const h of I.humps) { const d = (h.s - c.s) * c.dir - nose; if (d > -1.5 && d < 26) slow(Math.max(0, d), K.two ? 4.2 : 3.2); }
      if (!K.two || c.bold < .7) for (const h of I.holes) { const d = (h.s - c.s) * c.dir - nose; if (d < -.5 || d > 15) continue; const o = h.o * c.dir - c.lat; if (Math.abs(o) < K.hw + h.r) { if (K.hl < 3) { want = h.o * c.dir + (h.o * c.dir > c.e.w * .3 ? -1 : 1) * (K.hw + h.r + .25); dodge = true; } slow(Math.max(0, d), 5); } }
      for (const p of I.pools) { const d = (p.s - c.s) * c.dir - nose; if (this.surf.wet > .4 && d > -p.rz && d < 14 && Math.abs(p.o * c.dir - c.lat) < p.rx + K.hw) slow(Math.max(0, d - p.rz), 4.6); }
      for (const [list, pad] of [[I.works, 11], [I.park || [], 6]]) for (const w of list) { if (w.side * c.dir < 0) continue; const a = c.dir > 0 ? w.s0 - c.s : c.s - w.s1, b = c.dir > 0 ? w.s1 - c.s : c.s - w.s0; if (b < -tail - .5 || a > pad + K.hl + 3) continue; const room = c.e.w / 2 - w.wide - K.hw - .3; if (want > room) { want = room; if (pad > 9) { c.turn ||= 0; slow(Math.max(0, a - nose), 4); } if (room < K.hw && !K.two) { // squeezing past means waiting for whoever is already coming through
        const block = cars.some(o => o !== c && !o.dead && o.e === c.e && o.dir !== c.dir && (o.s - c.s) * c.dir > 0 && (o.s - c.s) * c.dir < b + 18 && o.id < c.id && o.v > .5); if (block && a > 1) { gap = Math.min(gap, Math.max(0, a - nose - 1)); lead = 0; } } } }
      // overtake if the one ahead dawdles and nothing is coming
      if (c.over > 0) { c.over -= dt; want = Math.min(want, c.side); if (c.over <= 0) c.turn = 0; } else if (who?.kind && gap < 11 && who.v < c.top * .72 && who.v > .6 && left > 32 && c.bold > .3 && !I.works.length) { const oh = KINDS[who.kind], need = who.lat - oh.hw - K.hw - .45, clash = cars.some(o => !o.dead && o.e === c.e && o.dir !== c.dir && (o.s - c.s) * c.dir > -3 && (o.s - c.s) * c.dir < 48) || Math.cos(P.h - c.h) < -.3 && far < 50; if (need > (c.e.one ? -this.reach(c, c.e, c.s, 40) : clash ? K.hw + .1 : -c.e.w * .28)) { c.side = need; c.over = 3.2 + this.r() * 2; c.honk = Math.min(c.honk, .2); } }
      if (c.e.w >= 9 && !c.over && !dodge && !c.give && this.r() < dt * (K.two ? .045 : .02)) c.home = this.lane(c);
      if (far < 14 && Math.cos(P.h - c.h) > .5) { const dx = P.x - c.x, dz = P.z - c.z, f = dx * fx + dz * fz, l = dx * fz - dz * fx, by = Math.abs(l) - K.hw - .55; if (Math.abs(f) < K.hl + 1.5 && by > -.4) { if (l > 0) roomL = Math.min(roomL, by); else roomR = Math.min(roomR, by); } }
      want += Math.sin(this.t * .5 + c.seed) * (K.two ? .28 : .12); want = roomL < 0 && roomR < 0 ? c.lat : clamp(want, c.lat - roomR, c.lat + roomL); // never across somebody who is alongside
      c.latT = clamp(want, this.inner(c), c.e.one && c.dir < 0 ? this.reach(c, c.e, c.s, 12) : c.e.w / 2 - K.hw - .12); if (!c.path) { const go = clamp(c.latT - c.lat, -1, 1) * Math.min(1.5, c.v * (c.v < 3 ? .34 : .24)); c.drift = clamp(c.drift + clamp(go - c.drift, -2 * dt, 2 * dt), -c.v * .36, c.v * .36); c.lat += c.drift * dt; } else c.drift = 0; // sideways only as fast as steering allows, and eased in and out
      // corners, signals, stopping for a fare
      if (c.path) top = Math.min(top, c.path.v); else { slow(Math.max(0, left - c.cut), c.next.v); if (c.next.halt && left - c.cut < gap) { gap = Math.max(0, left - c.cut - .5); lead = 0; } }
      const node = this.sig.at.get(c.dir > 0 ? c.e.b : c.e.a), arm = !c.path && node?.arms.get(c.e.id); if (arm) { const d = left - arm.stop - nose; if (d > -1.2 && d < 40) { const l = this.sig.light(node, arm.group), rude = K.two && c.bold > .9 && c.id % 2 === 0; if (rude && l === 0 && d < .4 && d > -1 && c.v > 1.5 && this.sig.redFor(node, arm.group) > 1 && this.law && !(c.seen > this.t)) { c.seen = this.t + 20; this.law(node, c, 'red'); } if (l === 0 && !rude || l === 1 && d > c.v * c.v / 6) { if (Math.max(0, d) < gap) { gap = Math.max(0, d); lead = 0; who = 'signal'; } } } }
      if (c.hold > 0) { c.hold -= dt; gap = 0; lead = 0; if (c.hold <= 0) { c.home = this.lane(c); c.turn = 0; if (c.broken) c.gone = 2; } } else if ((c.kind === 'auto' || c.kind === 'taxi') && this.r() < dt * .012 && left > 25 && !c.path && !I.works.length) { c.home = c.e.w / 2 - K.hw - .3; c.turn = -1; c.pull = 2.6; } if (c.pull > 0 && (c.pull -= dt) <= 0) { c.hold = 3 + this.r() * 7; }
      if (c.mad > 0) { c.mad -= dt; gap = 0; lead = 0; }
      c.ahead = gap; c.held = who; // for anyone who asks to get past
      const shuffle = c.give && c.give.lat !== null && c.v < 1.1 && gap > .9 && who !== 'signal' && who !== 'person' && c.hold <= 0 && Math.abs(c.give.lat - c.lat) > .12; // stuck, but there is a little room to nose over
      // follow like a person: keep a time gap, brake harder when closing fast
      const v0 = Math.max(.4, top), s = 1.1 + Math.max(0, c.v * (K.two ? .55 : .85) + c.v * (c.v - lead) / (2 * Math.sqrt(K.acc * 3))), a = clamp(Math.min(c.v > v0 ? (v0 - c.v) * 4 : 9, K.acc * (1 - Math.min(4, (c.v / v0) ** 2 * (c.v > v0 ? 2 : 1)) - (s / Math.max(.35, gap)) ** 2)), -6.5, K.acc);
      const v1 = Math.max(0, c.v + (shuffle ? clamp(.95 - c.v, 0, 1) * 1.6 : a) * dt); c.acc += ((v1 - c.v) / Math.max(dt, .001) - c.acc) * Math.min(1, dt * 6); c.v = v1; c.stuck = c.v < .3 && who !== 'signal' && c.hold <= 0 ? c.stuck + dt : 0;
      if (c.stuck > 14 && far > 45) c.gone = 2;
      if (who === 'event' && c.stuck > 3.5 + c.bold * 7 && !c.path && this.turnBack(c)) c.stuck = 0;
      // the front axle goes where the path goes
      let go = c.v * dt; const wasX = c.fx, wasZ = c.fz; c.dist += go;
      if (!c.path) { c.s += go * c.dir; const p = this.point(c, c.lat); c.fx = p[0]; c.fz = p[1]; if ((c.dir > 0 ? c.e.len - c.s : c.s) <= c.cut) { if (!c.next.halt) this.swing(c); else if ((c.dir > 0 ? c.e.len - c.s : c.s) < .4) { c.s -= go * c.dir; c.v = 0; } } }
      else { const { x, z } = c.path, at = (p, u) => { const w = 1 - u; return w * w * w * p[0] + 3 * w * w * u * p[1] + 3 * w * u * u * p[2] + u * u * u * p[3]; }, rate = (p, u) => { const w = 1 - u; return 3 * w * w * (p[1] - p[0]) + 6 * w * u * (p[2] - p[1]) + 3 * u * u * (p[3] - p[2]); }; const u0 = c.path.u; for (let i = 0; i < 3; i++) c.path.u += go / 3 / Math.max(.3, Math.hypot(rate(x, c.path.u), rate(z, c.path.u)));
        for (let i = 0; i < 6 && Math.hypot(at(x, Math.min(1, c.path.u)) - wasX, at(z, Math.min(1, c.path.u)) - wasZ) > go * 1.15 + .004; i++) c.path.u = u0 + (c.path.u - u0) * .72; // the curve starts slowly; never leap along it
        const u = Math.min(1, c.path.u); c.fx = at(x, u); c.fz = at(z, u); if (u >= 1) { const q = c.next; c.path = null; c.came = q.t; c.e = q.e; c.dir = q.dir; c.s = q.dir > 0 ? q.cut : q.e.len - q.cut; c.lat = c.latT = q.lat; c.home = Math.abs(q.t) < .6 ? this.lane(c) : q.lat; c.over = 0; this.choose(c); } }
      // and the rear axle is towed behind it, which is what keeps a vehicle pointing the way it travels
      const L = K.hl * 1.24, bx = c.fx - c.rx, bz = c.fz - c.rz, bl = Math.hypot(bx, bz) || 1; c.rx = c.fx - bx / bl * L; c.rz = c.fz - bz / bl * L; const h0 = c.h - c.tw, dh = clamp(wrap(Math.atan2(bx, -bz) - h0), -3 * dt, 3 * dt), h1 = h0 + dh; c.rx = c.fx - Math.sin(h1) * L; c.rz = c.fz + Math.cos(h1) * L; if (Math.abs(dh) > 1.9 * dt) c.v *= 1 - Math.min(.5, dt * 7); c.yaw += (clamp(dh / Math.max(dt, .001), -2.5, 2.5) - c.yaw) * Math.min(1, dt * 7);
      const mx = c.fx - wasX, mz = c.fz - wasZ; if (mx * mx + mz * mz > 1e-5 && Math.abs(wrap(Math.atan2(mx, -mz) - h1)) > 1.3 && far > 60) c.gone = 2; if (mx * mx + mz * mz > 1e-5) c.steer += (clamp(wrap(Math.atan2(mx, -mz) - h1), -.62, .62) - c.steer) * Math.min(1, dt * 9);
      // a shove from a crash nudges the body, then it settles back
      c.kx *= Math.pow(.02, dt); c.kz *= Math.pow(.02, dt); c.spin *= Math.pow(.02, dt); c.ox = (c.ox + c.kx * dt) * Math.pow(.4, dt); c.oz = (c.oz + c.kz * dt) * Math.pow(.4, dt); c.tw = clamp((c.tw + c.spin * dt) * Math.pow(.3, dt), -.3, .3); c.x = (c.fx + c.rx) / 2 + c.ox; c.z = (c.fz + c.rz) / 2 + c.oz; c.h = h1 + c.tw; c.sum += dh; if (!c.trail.length || c.dist - c.trail.at(-1)[0] > 2.5) { c.trail.push([c.dist, c.sum]); while (c.dist - c.trail[0][0] > 40) c.trail.shift(); }
      // ride over the same bumps the player does
      if (far < 75) { const g = this.surf.probe(c.x + fx * K.hl * .6, c.z + fz * K.hl * .6, this.g1 ??= {}), b = this.surf.probe(c.x - fx * K.hl * .6, c.z - fz * K.hl * .6, this.g2 ??= {}), yy = g.sd < 1 && b.sd < 1 ? (g.y + b.y) / 2 : ROAD; c.vy += ((yy - c.y) * 120 - c.vy * 9) * dt; c.y += c.vy * dt; const pt = clamp(Math.atan2(g.y - b.y, K.hl * 1.2) + clamp(c.acc, -7, 3) * (K.two ? .012 : .0075), -.12, .12); c.pitch += (pt - c.pitch) * Math.min(1, dt * 9); if (g.water > .025 && c.v > 2.2 && this.spray) this.spray(c.x + fx * K.hl * .6, c.z + fz * K.hl * .6, c.h, c.v, K.hw, g.water); else if (this.spray && c.v > 5 && this.surf.wet < .3 && this.r() < dt * (road.wear * 3 + .3)) this.spray(c.x - fx * K.hl, c.z - fz * K.hl, c.h, c.v, K.hw, 0); } else { c.y = ROAD; c.pitch *= .9; }
      c.roll += ((K.two ? clamp(Math.atan(c.v * c.yaw / 9.8), -.5, .5) : clamp(c.v * c.yaw * .012, -.07, .07)) - c.roll) * Math.min(1, dt * 7);
      // horns: at whoever is in the way, not at red lights
      if (c.rush > 0) c.rush -= dt; c.honk -= dt; if (c.honk < 0) { if (c.reply && c.kind !== 'cycle') { c.reply = false; if (far < 60) this.sounds?.horn(c.kind, c.x, c.z); } else if (far < 85 && who && who !== 'signal' && (gap < 5 || c.over > 0) && c.kind !== 'cycle') { this.sounds?.horn(c.kind, c.x, c.z); if (who.kind && (who.deaf || 0) < this.t) this.ask(who, c, .55); } else if (c.kind === 'cycle' && far < 30 && gap < 6) this.sounds?.bell(c.x, c.z); c.honk = 4 + this.r() * (gap < 5 ? 9 : 26); }
      // draw
      const m = this.sets[c.kind], i = n[c.kind]; if (i >= m.instanceMatrix.count) continue; n[c.kind]++; const T = TILT; T.position.set(c.x, c.y, c.z); T.rotation.set(c.pitch, -c.h, K.two ? -c.roll : c.roll); T.updateMatrix(); m.setMatrixAt(i, T.matrix); m.setColorAt(i, c.tint); if (c.kind !== 'cycle' && this.lights > (c.id * 37 % 89) / 100) this.glow.setMatrixAt(lit++, near ? T.matrix : T.matrix);
      const Q = this.M ??= new THREE.Matrix4(), W = this.W ??= new THREE.Object3D(); W.rotation.order = 'YXZ'; for (const w of this.rims[c.kind].wheels) { W.position.set(w.x, w.y, w.z); W.rotation.set(-c.dist / w.r, w.front ? -c.steer : 0, 0); W.scale.set(w.w, w.r, w.r); W.updateMatrix(); this.wheels.setMatrixAt(rims++, Q.multiplyMatrices(T.matrix, W.matrix)); }
      if (far > 130) continue; const braking = c.acc < -.7 || c.v < .15, put = (x, y, z, w, h, col, glow) => { Q.makeScale(w, h, .03).setPosition(x, y, z).premultiply(T.matrix); this.lamp.setMatrixAt(lamps, Q); this.lamp.setColorAt(lamps++, col); if (glow && flares < this.flare.instanceMatrix.count) { Q.makeScale(1, 1, 1).setPosition(x, y, z + Math.sign(z) * .05).premultiply(T.matrix); this.flare.setMatrixAt(flares, Q); this.flare.setColorAt(flares++, night ? glow : (this.dim ??= new THREE.Color()).copy(glow).multiplyScalar(.3)); } };
      if (lamps > this.lamp.instanceMatrix.count - 6) continue; for (const [x, y, z] of K.brake) for (const sd of x ? [-x, x] : [0]) put(sd, y, z + .035, K.two ? .17 : .26, K.two ? .08 : .13, braking ? this.C.brake : this.C.tail, braking ? this.C.glowR : night ? this.C.glowT : null);
      if (K.sig && blink && (c.turn || c.broken)) for (const sd of c.broken ? [-1, 1] : [c.turn]) for (const z of [K.sig[2] + .04, K.sig[3] - .04]) put(K.sig[0] * sd, K.sig[1], z, .13, .1, this.C.amber, z > 0 ? this.C.glowA : null);
    }
    this.wheels.count = rims; this.wheels.instanceMatrix.needsUpdate = true; this.glow.count = lit; this.glow.instanceMatrix.needsUpdate = true; for (const [m, k] of [[this.lamp, lamps], [this.flare, flares]]) { m.count = k; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
    for (const k in this.sets) { const m = this.sets[k]; m.count = n[k]; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
  }
  /** Tired of waiting behind a crowd: small vehicles swing round and go back the way they came, if the road is two-way and clear. */
  turnBack(c) {
    const K = KINDS[c.kind], e = c.e, dir = -c.dir; if (e.one || K.hl > 2.2 || this.blind.has(e.id, dir) || c.s < 9 || c.s > e.len - 9) return false; const lat = Math.min(e.w / 2 - K.hw - .3, 3.2); if (lat + c.lat < (K.two ? 1.6 : 2.6)) return false;
    const s = c.s + dir * (K.two ? 1.5 : 3), b = this.point(c, lat, e, s, dir); if (this.cars.some(o => o !== c && !o.dead && Math.hypot(o.x - b[0], o.z - b[1]) < KINDS[o.kind].hl + K.hl + 1.2) || !this.safe(b[0], b[1], 3)) return false;
    const p = this.curve([c.fx, c.fz, c.h], b, 2.6); c.path = p; p.v = K.two ? 3 : 2.2; c.next = { e, dir, t: Math.PI, lat, cut: dir > 0 ? s : e.len - s, v: 2.4, turned: true }; c.trail = []; c.turn = -1; c.honk = Math.min(c.honk, .4); return true;
  }
  /** Metres free beside a vehicle, to its left (1) or right (-1): kerb, divider, parked cars, roadworks and whoever is alongside. */
  room(c, way, P) {
    const K = KINDS[c.kind], I = this.surf.info[c.e.id]; let free = way > 0 ? c.e.w / 2 - K.hw - .15 - c.lat : c.lat - this.inner(c);
    if (way > 0) for (const list of [I.works, I.park || []]) for (const w of list) { if (w.side * c.dir < 0) continue; const a = c.dir > 0 ? w.s0 - c.s : c.s - w.s1, b = c.dir > 0 ? w.s1 - c.s : c.s - w.s0; if (b > -K.hl * 2 && a < 9 + c.v * 1.6) free = Math.min(free, c.e.w / 2 - w.wide - K.hw - .35 - c.lat); }
    const fx = Math.sin(c.h), fz = -Math.cos(c.h), beside = (x, z, hl, hw) => { const dx = x - c.x, dz = z - c.z, f = dx * fx + dz * fz, l = (dx * fz - dz * fx) * way; if (l > 0 && f > -K.hl - hl - 2.2 && f < K.hl + hl + 3 + c.v * .5) free = Math.min(free, l - K.hw - hw - .22); };
    for (const o of this.cars) if (o !== c && !o.dead && Math.abs(o.x - c.x) + Math.abs(o.z - c.z) < 26) beside(o.x, o.z, KINDS[o.kind].hl, KINDS[o.kind].hw); if (P) beside(P.x, P.z, 1, .4); return free;
  }
  /** Someone behind wants to get past. Will this driver shift over, which way, how far and how soon? Not everyone does. */
  ask(c, by, keen = 1) {
    const K = KINDS[c.kind], M = MANNERS[c.kind], fx = Math.sin(c.h), fz = -Math.cos(c.h), dx = by.x - c.x, dz = by.z - c.z, back = -(dx * fx + dz * fz), right = -dx * fz + dz * fx; c.deaf = this.t + 3 + this.r() * 4; if (c.path || c.hold > 0 || c.broken || c.over > 0) return false;
    const waiting = c.v < .4 && c.held === 'signal', will = M.will * keen * clamp(1.25 - back / 34, .35, 1.1) * (c.bold > .85 ? .45 : 1.1) * (waiting ? .4 : 1); if (this.r() > will) return false;
    const left = this.room(c, 1, by), other = this.room(c, -1, by), way = right > .3 ? 1 : right < -.3 ? -1 : left > .3 || left >= other ? 1 : -1, pick = (way > 0 ? left : other) > .22 ? way : Math.abs(right) < .75 && (way > 0 ? other : left) > .3 ? -way : 0;
    if (!pick) { if (c.ahead > 14) { c.rush = 2 + this.r() * 2; c.deaf = this.t + 6; return true; } return false; } // boxed in: all it can do is get a move on
    const need = clamp(K.hw + .95 - Math.abs(right), .35, M.most) * (.75 + this.r() * .4), wait = M.wait[0] + this.r() * this.r() * (M.wait[1] - M.wait[0]);
    c.give = { from: this.t + wait, till: this.t + wait + 3 + this.r() * 3.5, way: pick, by: Math.min(need, pick > 0 ? left : other), lat: null, who: by }; c.deaf = this.t + wait + 5 + this.r() * 6; if (this.r() < .3 && c.ahead > 12) c.rush = 2 + this.r() * 2; return true;
  }
  /** The rider honks. The nearest few in the way each make up their own mind; now and then someone honks back. */
  honked(P, held = 0) {
    const fx = Math.sin(P.h), fz = -Math.cos(P.h), near = [];
    for (const c of this.cars) { if (c.dead) continue; const dx = c.x - P.x, dz = c.z - P.z, f = dx * fx + dz * fz, l = Math.abs(dx * -fz + dz * fx), K = KINDS[c.kind]; if (f > 0 && f < 28 && l < K.hw + 1.25 + f * .02 && Math.cos(c.h - P.h) > .6) near.push([f - K.hl, c]); else if (Math.hypot(dx, dz) < 13 && (c.deaf || 0) < this.t && this.r() < .035) { c.deaf = this.t + 15; c.honk = .4 + this.r(); c.reply = true; } }
    near.sort((a, b) => a[0] - b[0]); let moved = 0; const most = 1 + (this.r() < .55) + (this.r() < .25);
    for (const [, c] of near) { if (moved >= most) break; if ((c.deaf || 0) > this.t && !(held > 2.4 && !c.give && this.r() < .4)) continue; if (this.ask(c, P, moved ? .6 : 1 + Math.min(.35, held * .1))) moved++; else if (this.r() < .16) { c.honk = .5 + this.r() * .9; c.reply = true; } }
  }
  /** Is it safe to step out at x,z? */
  safe(x, z, t = 2.4, still = true) { for (const c of this.cars) { if (c.dead) continue; const dx = x - c.x, dz = z - c.z, f = dx * Math.sin(c.h) - dz * Math.cos(c.h); if (f > -2.5 && f < 3 + c.v * t && Math.abs(dx * Math.cos(c.h) + dz * Math.sin(c.h)) < 2.6 && (c.v > .5 || still && f < 3.4)) return false; } return true; }
  /** Touching another vehicle: which way out, and how it was moving. */
  hit(P, rad) { for (const c of this.cars) { if (c.dead) continue; const dx = P.x - c.x, dz = P.z - c.z; if (dx * dx + dz * dz > 36) continue; const { hl, hw, mass } = KINDS[c.kind], fx = Math.sin(c.h), fz = -Math.cos(c.h), f = dx * fx + dz * fz, s = -dx * fz + dz * fx, qf = clamp(f, -hl, hl), qs = clamp(s, -hw, hw); let ef = f - qf, es = s - qs, d = Math.hypot(ef, es), p; if (d >= rad) continue; if (d < .01) { if (hw - Math.abs(s) < hl - Math.abs(f)) { es = s >= 0 ? 1 : -1; ef = 0; p = hw + rad - Math.abs(s); } else { ef = f >= 0 ? 1 : -1; es = 0; p = hl + rad - Math.abs(f); } } else { p = rad - d; ef /= d; es /= d; } return { c, nx: fx * ef - fz * es, nz: fz * ef + fx * es, depth: p, vx: fx * c.v, vz: fz * c.v, share: mass / (mass + 190), f, s }; } return null; }
  shove(t, power) { const { c } = t, k = power * 190 / (KINDS[c.kind].mass + 190); c.kx -= t.nx * k * 1.5; c.kz -= t.nz * k * 1.5; c.spin += Math.sign(t.s * t.f) * Math.min(1.2, k * .5); c.v *= .6; c.mad = Math.min(4, 1 + power * .4); c.honk = .5; }
}
