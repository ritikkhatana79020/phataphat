// Everyday street life that gets in the way: lane cricket and its stray balls, markets that spill on to the road, religious
// processions, arguments that draw a crowd, and the odd unsteady walker at night. These are added to Events (events.js).
import { ROAD } from './surface.js';
import { KINDS } from './vehicles.js';
const R = Math.random, clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const pick = a => a[Math.floor(R() * a.length)];
export const DRESSY = ['#c2334f', '#d98a1f', '#7a3f8c', '#d9608a', '#e0b93f', '#2f7f6b', '#b8374a', '#e8e4da', '#2f4f8c', '#c9772a'], PLAIN = ['#d8d4ca', '#6f8fae', '#b85a45', '#c9a25a', '#5f7f5a', '#e8e4da', '#7d8a94', '#a8bfcf'], SHIRT = { w: false, body: 'shirt' }, POLICE = { ...SHIRT, top: '#b89a5e', leg: '#a08650', gear: { topi: '#2b3350' }, size: 1 };
export const COLOURS = ['#e8308c', '#f2b91c', '#2fae5a', '#2f8fe0', '#8c3fd0', '#f26a1c'];

/** What is likely at this hour and in this weather. A list of [kind, weight]. */
export const bigMix = w => { const wet = w.rain > .45; return [['works', wet ? .8 : 2.2], ['baraat', wet ? 0 : w.night ? 2.8 : 1.8], ['rally', wet ? 0 : w.night ? .6 : 1.6], ['procession', wet ? 0 : w.night ? 1.1 : 1.6], ['market', wet ? .4 : w.night ? 1.2 : 2.6], ['quarrel', wet ? .6 : 1.8], ...(w.fest && !wet ? [['festival', 3.5]] : [])].filter(q => q[1]); };
export const smallMix = w => { const wet = w.rain > .3; return [['cricket', w.night || wet ? 0 : 4], ['thela', wet ? 1 : 1.5], ['school', w.night || wet ? 0 : 1.2], ['drunk', w.night ? wet ? .8 : 2 : 0]].filter(q => q[1]); };
export const draw = (l, r = R) => { let k = r() * l.reduce((s, q) => s + q[1], 0); return l.find(q => (k -= q[1]) <= 0)?.[0] ?? null; };

/** A tennis ball on the road: it falls, bounces and rolls to a stop. wall(x, z) says whether it has reached the shopfronts. */
export function roll(b, dt, wall = () => false) {
  b.vy -= 9.8 * dt; b.y += b.vy * dt; if (b.y < .07) { b.y = .07; if (b.vy < -.9) { b.vy *= -.56; b.vx *= .84; b.vz *= .84; } else b.vy = 0; }
  const k = b.y < .09 ? Math.exp(-.62 * dt) : 1; b.vx *= k; b.vz *= k; const x = b.x + b.vx * dt, z = b.z + b.vz * dt; if (wall(x, z)) { b.vx *= -.45; b.vz *= -.45; } else { b.x = x; b.z = z; } return Math.hypot(b.vx, b.vz);
}
/** Seconds until something at (x, z) moving along h at speed v reaches a point, or Infinity if it will pass by. */
export const reaches = (o, x, z, wide = 1.4) => { const dx = x - o.x, dz = z - o.z, f = dx * Math.sin(o.h) - dz * Math.cos(o.h); return f < -.4 || o.v < .8 || Math.abs(dx * Math.cos(o.h) + dz * Math.sin(o.h)) > wide ? Infinity : f / o.v; };

export const LIFE = {
  // ---- lane cricket: the ball is real, and so is the child running after it ----
  cricket(p) {
    const v = this.open('cricket', p, { name: 'Gully cricket', big: false, len: 9, toll: 30 }), kid = (u, o, mode, turn, g = {}) => this.person(v, u, o, mode, { size: .66 + R() * .13, w: R() < .25, body: 'shirt', top: pick([...COLOURS, ...PLAIN]), gear: g }, turn);
    v.stumps = this.put(v, 'stumps', -6.2, 0, { solid: .32, light: true, is: 'stumps' }); const prop = this.put(v, 'ball', 6, 0, { y: .7 }); prop.free = true;
    const roles = [kid(-5.2, -.35, 'bat', 0, { bat: '#ffffff' }), kid(5.6, .3, 'bowl', Math.PI), kid(1, v.half - .6, 'look', 2.5), kid(-7.4, .1, 'crouch', 0), kid(3, -v.half + .7, 'look', -2.4), kid(8, -.8, 'clap', Math.PI), kid(-3, v.half + .7, 'cheer', 1.57), kid(10.5, .6, 'look', Math.PI)].slice(0, 4 + Math.floor(R() * 5));
    const [bat, bowl] = this.hire(v, roles), b = v.ball = { x: v.x, z: v.z, y: .8, vx: 0, vz: 0, vy: 0, mode: 'hand', t: 1 + R() * 2, r: .3 }; let hold = bowl, tried = 0;
    const kick = (x, z, up, sp) => { const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz) || 1; Object.assign(b, { mode: 'loose', t: 0, age: 0, by: null, vx: dx / d * sp, vz: dz / d * sp, vy: up }); v.chaser = null; };
    const at = P => { v.aim = false; const T = 1.6, l = P.v * T + 3 + R() * 4, k = (R() - .5) * 1.8, x = P.x + Math.sin(P.h) * l + Math.cos(P.h) * k, z = P.z - Math.cos(P.h) * l + Math.sin(P.h) * k; kick(x, z, 2.4 + R() * 1.4, clamp(Math.hypot(x - b.x, z - b.z) / T * 1.3, 4, 15)); this.warn?.(v, 'Ball on the road! Watch for the child'); };
    v.acts.push((dt, P) => {
      const B = bowl?.slot, H = bat?.slot; if (!B || !H) return; b.t -= dt; const far = Math.hypot(P.x - v.x, P.z - v.z), soon = reaches(P, v.x, v.z, v.half + 1.5);
      // someone is riding up while they play: quite often the next ball goes their way
      const mine = !tried && far < 54 && far > 20 && soon < 9; if (far > 62) tried = 0; if (mine && b.mode === 'hand' && hold === bowl && !v.away) { tried = 1; if (R() < .55) { b.t = 0; v.aim = true; } }
      if (b.mode === 'hand') {
        const c = hold; if (!c?.slot) { hold = bowl; return; } b.x = c.x + Math.cos(c.h) * .22; b.z = c.z + Math.sin(c.h) * .22; b.y = ROAD + .75;
        if (c === bowl) { if (b.t < 0 && !v.away) { b.mode = 'bowl'; b.t = 1.2; } }
        else if (b.t < 0 && mine && (tried = 1) && R() < .5) { this.home(v, c); at(P); b.by = c; } // a wild throw
        else if (b.t < 0) { const d = Math.hypot(bowl.x - b.x, bowl.z - b.z); b.mode = 'throw'; b.t = b.T = Math.max(.35, d / 10); b.from = [b.x, b.z]; c.slot.mode = c.slot.m0 ?? 'look'; this.home(v, c); }
      } else if (b.mode === 'throw') { const k = 1 - Math.max(0, b.t) / b.T; b.x = b.from[0] + (bowl.x - b.from[0]) * k; b.z = b.from[1] + (bowl.z - b.from[1]) * k; b.y = 1 + Math.sin(k * 3.14) * b.T * 1.6; if (b.t <= 0) { b.mode = 'hand'; hold = bowl; b.t = 1.2 + R() * 3; } }
      else if (b.mode === 'bowl') {
        const t = 1.2 - b.t; B.hit = t < .5 ? t * 2 : Math.max(0, 1 - (t - .5) * 3); H.hit = t > 1.02 ? .8 : 0; const k = clamp((t - .5) / .7, 0, 1), q = this.at(v, 5.4 - k * 10.4, .2 - k * .5); b.x = q.x; b.z = q.z; b.y = k ? k < .65 ? 1.3 - k * 1.9 : (k - .65) * 1.7 + .07 : 1.5;
        if (b.t <= 0) { this.sfx.crack(b.x, b.z); if (R() < .6) setTimeout(() => this.sfx.kids(v.x, v.z), 350); setTimeout(() => { if (H) H.hit = 0; }, 380);
          if (v.aim) at(P);
          else { const a = this.at(v, -5 + (R() < .55 ? 9 + R() * 12 : 2 + R() * 5), (R() - .5) * v.half * (R() < .4 ? 2.6 : 1.3)); kick(a.x, a.z, 1.5 + R() * 3.5, 6 + R() * 6); } }
      } else { // loose: rolling about in the road, with someone after it
        const sp = roll(b, dt, (x, z) => this.surf.near(x, z).sd > 1.7); b.age = (b.age || 0) + dt;
        if (Math.hypot(b.x - P.x, b.z - P.z) < .62 && b.y < 1.1 && !(b.hit > this.t)) { b.hit = this.t + 1; const k = R() < .5 ? 1 : -1; b.vx = Math.sin(P.h) * P.v * .7 + Math.cos(P.h) * k * 3; b.vz = -Math.cos(P.h) * P.v * .7 + Math.sin(P.h) * k * 3; b.vy = 2.2; this.struck?.(b, k); }
        for (const c of this.traffic.cars) if (!c.dead && !(b.hit > this.t) && Math.abs(c.x - b.x) + Math.abs(c.z - b.z) < 6) { const dx = b.x - c.x, dz = b.z - c.z, f = dx * Math.sin(c.h) - dz * Math.cos(c.h), l = dx * Math.cos(c.h) + dz * Math.sin(c.h), K = KINDS[c.kind]; if (Math.abs(f) < K.hl && Math.abs(l) < K.hw && b.y < 1.2) { b.hit = this.t + 1.2; b.vx = Math.cos(c.h) * Math.sign(l || 1) * 4; b.vz = Math.sin(c.h) * Math.sign(l || 1) * 4; b.vy = 1.6; c.hold = Math.max(c.hold || 0, .7); if (R() < .5) this.sfx.shout(c.x, c.z, false); } }
        const c = v.chaser ??= v.cast.filter(q => q !== bat && q !== bowl && q !== b.by && q.slot).sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z))[0] || bowl, s = c?.slot;
        if (s) {
          const dx = b.x - c.x, dz = b.z - c.z, d = Math.hypot(dx, dz) || 1, ax = c.x + dx / d * 1.1, az = c.z + dz / d * 1.1; s.m0 ??= s.mode;
          // looks up at the last moment: stops short of anything about to pass
          const danger = Math.min(reaches(P, ax, az, 1.5) < 1.5 ? 1 : 9, this.traffic.safe(ax, az, 1.3, false) ? 9 : 1) < 2;
          if (danger && d > .8) { s.x = c.x; s.z = c.z; s.h = Math.atan2(P.x - c.x, -(P.z - c.z)); s.mode = 'halt'; s.always = true; } else { const k = Math.min(d, 2.4); s.x = c.x + dx / d * k; s.z = c.z + dz / d * k; s.always = false; s.run = 3.9; s.mode = 'look'; }
          if (d < .75 && b.y < 1.2 && b.age > .7) { b.mode = 'hand'; b.age = 0; hold = c; b.t = .5 + R() * .5; s.x = c.x; s.z = c.z; } else if (b.age > 22) { b.mode = 'hand'; b.age = 0; hold = bowl; b.t = 3; this.home(v, c); }
        }
        if (sp > .05 || this.surf.near(b.x, b.z).sd < 0) this.people.hazards.push(b);
      }
      this.props.move(prop, b.x, b.z, 0, Math.max(.07, b.y));
    });
    return v;
  },
  home(v, c) { const q = c.slot, a = this.at(v, q.u, v.away ? Math.sign(q.o0 ?? q.o ?? 1) * (v.half + .5) : q.o0 ?? q.o); q.x = a.x; q.z = a.z; q.h = a.h + q.turn; q.run = 2.4; q.always = false; if (v.chaser === c) v.chaser = null; },
  /** Someone rides or drives up the pitch: everyone gets out of the way, each in their own time, then the game goes on. */
  makeWay(v, P) {
    const cars = this.traffic.cars, near = o => { const s = this.nav.snap(o.x, o.z, 1); return s && s.edge === v.e && Math.abs(s.s - v.s) < 17 && s.d < v.half; }, me = near(P) && Math.abs(P.v) > .5, car = cars.some(c => !c.dead && c.e === v.e && Math.abs(c.s - v.s) < 19 && c.v > .4), busy = me || car || v.shoo > this.t;
    if (car && !v.lifted && v.stumps.so && !v.stumps.so.down) { v.lifted = true; const a = this.at(v, -6.2, v.half + .7); this.props.move(v.stumps, a.x, a.z); this.shift(v.stumps, a); } else if (!busy && v.lifted) { v.lifted = false; const a = this.at(v, -6.2, 0); this.props.move(v.stumps, a.x, a.z); this.shift(v.stumps, a); }
    if (busy !== !!v.away) { v.away = busy; v.cast.forEach((p, i) => { const q = p.slot; if (q) q.go = this.t + (busy ? R() * .55 : .4 + R() * 1.4); }); }
    v.cast.forEach((p, i) => { const q = p.slot; if (!q?.go || q.go > this.t || p === v.chaser && v.ball.mode === 'loose') return; q.go = 0; q.o0 ??= q.o; q.m0 ??= q.mode; q.o = busy ? (q.o0 + (i % 2 ? .1 : -.1) > 0 ? 1 : -1) * (v.half + .5) : q.o0; const a = this.at(v, q.u, q.o); q.x = a.x; q.z = a.z; q.h = a.h + q.turn; q.always = false; q.run = busy ? 3.4 : 2; q.mode = busy ? pick(['look', 'halt', 'stand']) : q.m0; });
  },

  // ---- a market that has taken over one side of the road ----
  market(p) {
    const L = 7 + R() * 7, v = this.open('market', p, { name: pick(['Street market', 'Vegetable market', 'Weekly bazaar']), len: L, toll: 80, wide: 2.45 }), edge = v.half - .72, roles = []; let k = 0;
    for (let u = -L + 1.4; u < L - 1; u += 2.7 + R() * .9, k++) { const what = pick(['veg', 'sheet', 'veg', 'banana', 'sheet', 'bhutta']), cart = what !== 'sheet'; this.put(v, what, u, edge + (cart ? .05 : -.05), { turn: Math.PI / 2 + (R() - .5) * .14, solid: cart ? .78 : .6 }); if (R() < .62) this.put(v, 'shade', u + (R() - .5) * .3, edge + .5, { c: null }); if (R() < .45) this.put(v, 'crates', u + 1.45, edge + .25, { turn: R() * .5, solid: .34 }); roles.push(this.person(v, u, v.half + .35, cart ? 'vendor' : 'crouch', { w: R() < .4, top: pick(PLAIN) }, Math.PI / 2)); for (let i = 0, n = this.crowdSize(1 + R() * 2.4); i < n; i++) roles.push(this.person(v, u + (i - .5) * .75, edge - .95 - R() * .25, 'shop', { w: R() < .6, top: pick(DRESSY) }, -Math.PI / 2 + (R() - .5) * .5)); }
    for (let i = 0, n = this.crowdSize(5); i < n; i++) roles.push(this.person(v, (R() - .5) * 2 * L, edge - 1.15 - R() * .2, pick(['talk', 'look', 'phone']), { w: R() < .5, top: pick(DRESSY) }, R() * 6.28));
    this.hire(v, roles); this.wall(v, 0, v.half - 1.1, L, 1.1); this.watch(v, 16, 4, .3, ['look', 'shop', 'talk', 'stand']); this.wander(v, 3, .5);
    let call = 1; v.acts.push(dt => { if ((call -= dt) < 0) { call = 2.5 + R() * 4.5; const q = this.at(v, (R() - .5) * 2 * L, v.half); R() < .6 ? this.sfx.hawk(q.x, q.z) : this.sfx.murmur(q.x, q.z); } }); return v;
  },

  // ---- a palkhi on its way through the neighbourhood ----
  procession(p) {
    const wide = p.e.w >= 9.5, v = this.open('procession', p, { name: 'Religious procession', len: 11, toll: 170, wide: wide ? 3.6 : 0 }), mid = wide ? v.half - 1.9 : p.e.one ? 0 : Math.max(.4, v.half - 2.4), white = () => ({ w: false, body: 'kurta', top: pick(['#f6f3ea', '#f3ead6', '#efe6d2']), leg: '#f1ede2', gear: { topi: pick(['#f6f3ea', '#e8762c']) } }), roles = [];
    this.put(v, 'palkhi', -1.5, mid, { y: ROAD + .92, solid: .9 }).bob = .03; for (const [u, o] of [[.35, .34], [.35, -.34], [-3.35, .34], [-3.35, -.34]]) roles.push(this.person(v, u, mid + o, 'bear', white()));
    for (const o of [-.75, .75]) roles.push(this.person(v, 8.2, mid + o, 'drum', { ...white(), gear: { turban: '#e8762c', drum: '#c9772a' } })); roles.push(this.person(v, 1.7, mid + .5, 'aarti', { ...white(), top: '#f0b030' }, Math.PI));
    for (let i = 0, n = this.crowdSize(18); i < n; i++) { const back = i % 3 === 2, lady = i % 4 === 1; roles.push({ ...this.person(v, back ? -5.2 - R() * 4.4 : 2.8 + R() * 4.6, mid + (i % 4 - 1.5) * .95 + (R() - .5) * .3, i % 5 === 0 ? 'wave' : pick(['clap', 'clap', 'pray', 'sing']), lady ? { w: true, body: 'saree', top: pick(DRESSY) } : { ...white(), ...(i % 5 === 0 ? { gear: { topi: '#f6f3ea', flag: '#f2761c' } } : {}) }), stray: .16 }); }
    this.hire(v, roles); this.wall(v, 3.5, mid, 7, 2); this.wall(v, -6, mid, 5, 2); this.march(v, .48); this.watch(v, 22, 5, .5, ['pray', 'look', 'film', 'stand']); let bell = 2; v.acts.push(dt => { this.hum('tasha', v.x, v.z, .6, 105); if ((bell -= dt) < 0) { bell = 3 + R() * 5; this.sfx.chime(v.x, v.z, .34); } }); return v;
  },

  // ---- two people, one scratch, and forty opinions ----
  quarrel(p) {
    const v = this.open('quarrel', p, { name: 'Street argument', len: 5.5, toll: 60, wide: 2.9, life: 50 + R() * 60 }), mid = v.half - 1.75, k = R() < .65 ? 2 : 3, n = this.crowdSize(5 + R() * 8), roles = [];
    this.put(v, pick(['stalledauto', 'stalledauto', 'stalledcar']), -4.2, mid + .3, { turn: (R() - .5) * .25, solid: 1.05 }); this.put(v, 'stalledscoot', 3, mid + .5, { turn: .6 + R() * .5, solid: .5 });
    for (let i = 0; i < k; i++) roles.push(this.person(v, 0, mid, 'argue', { ...SHIRT, top: pick(PLAIN) })); roles.push(this.person(v, -.3, mid + 1, 'calm', { w: R() < .5, top: pick(DRESSY) }, Math.PI / 2), this.person(v, -13, v.half + 1, 'stand', POLICE));
    for (let i = 0; i < n; i++) { const a = (i + R() * .5) / n * 6.283, r = 1.9 + R() * .8; roles.push(this.person(v, Math.cos(a) * r, clamp(mid + Math.sin(a) * r, mid - 1.55, v.half + 1), pick(['look', 'film', 'talk', 'stand', 'calm']), { top: pick(PLAIN) })); }
    const cast = this.hire(v, roles), C = this.at(v, 0, mid), face = q => Math.atan2(C.x - q.x, -(C.z - q.z)), lead = cast.slice(0, k), cop = cast[k + 1]; for (const c of cast) if (c.slot && c !== cop) c.slot.h = face(c.slot);
    this.wall(v, 0, mid, 2.4, 1.5); this.wall(v, -4.2, mid + .3, 1.6, .8); this.watch(v, 22, 4, .6, ['look', 'film', 'stand', 'talk']); this.wander(v, 2, .4); let shout = .5, hot = 0, calm = 5 + R() * 6;
    v.acts.push(dt => {
      const over = v.age > v.life; if (over && !v.over) { v.over = true; cast.forEach((c, i) => { const q = c.slot; if (!q || c === cop) return; const a = this.at(v, (i % 2 ? 1 : -1) * (3 + R() * 9), (R() < .75 ? 1 : -1) * (v.half + .8)); q.x = a.x; q.z = a.z; q.run = 1.2; q.always = false; q.mode = pick(['stand', 'talk', 'phone', 'look']); }); if (cop?.slot) cop.slot.mode = 'signal'; } if (over) return;
      if (cop?.slot && v.age > v.life * .6 && !v.law) { v.law = true; const a = this.at(v, -1.1, mid - .2); cop.slot.x = a.x; cop.slot.z = a.z; cop.slot.run = 1.8; cop.slot.h = a.h; cop.slot.mode = 'calm'; }
      if (hot > 0) hot -= dt; else if ((calm -= dt) < 0) { calm = 7 + R() * 10; if (!v.law) hot = 1.6 + R() * 1.8; } // now and then it comes to pushing; never more than that
      lead.forEach((c, i) => { const q = c.slot; if (!q) return; if ((q.next = (q.next || 0) - dt) < 0) { q.next = .5 + R() * 1.4; const r = hot > 0 ? .36 + R() * .35 : .6 + R() * .2, a = i / k * 6.283 + this.t * .1 + (R() - .5) * .5; q.x = C.x + Math.cos(a) * r; q.z = C.z + Math.sin(a) * r; q.mode = hot > 0 ? pick(['shove', 'argue', 'shove', 'recoil']) : R() < .75 ? 'argue' : 'scold'; } q.h = face(q); });
      if ((shout -= dt) < 0) { shout = (hot > 0 ? .5 : 1) + R() * 1.6; this.sfx.shout(C.x, C.z, hot > 0); }
    }); return v;
  },

  // ---- late in the evening, someone who has had too much ----
  drunk(p) {
    const v = this.open('drunk', p, { name: 'Unsteady walker', big: false, len: 2, life: 60 + R() * 60 }), E = v.half - .5, roles = [this.person(v, 0, E, 'weave', { ...SHIRT, top: pick(PLAIN), tipsy: true })]; if (R() < .3) roles.push(this.person(v, -.9, E + .7, 'stand', { ...SHIRT, top: pick(PLAIN) }));
    const [me, pal] = this.hire(v, roles), S = v.who = { u: 0, o: E, to: E, side: 1, way: R() < .5 ? 1 : -1, act: 'weave', t: 2 + R() * 3, wary: 0, ph: R() * 6 }, set = (act, t) => { S.act = act; S.t = t; }; if (!me) return v; v.me = me;
    const next = () => { const inRoad = Math.abs(S.o) < v.half - 1, k = draw([['weave', 5], ['stop', inRoad ? 2.2 : 1], ['lurch', 1.8], ['cross', 1.3], ['sit', inRoad ? 0 : .6], ['chat', 1.1], ['shout', .7]]);
      if (k === 'lurch') { S.to = clamp(S.o + (R() < .5 ? -1 : 1) * (.6 + R() * .7), -v.half - .6, v.half + .6); set('lurch', .7 + R() * .4); } else if (k === 'cross') { S.side *= -1; S.halfway = R() < .5; S.to = S.side * E; set('cross', 14); } else if (k === 'stop') set('stop', 1.6 + R() * 3.4); else if (k === 'sit') { S.to = S.side * (v.half + .25); set('sit', 5 + R() * 6); } else if (k === 'shout') { set('shout', 1.8 + R() * 1.5); this.sfx.shout(me.x, me.z, false); }
      else if (k === 'chat') { const q = this.people.list.find(q => q.state === 'walk' && !q.part && !(q.pause > 0) && Math.hypot(q.x - me.x, q.z - me.z) < 8); if (q) { q.pause = 3.5 + R() * 3; q.gaze = me; q.mode = pick(['calm', 'recoil', 'talk', 'scold']); S.pal = q; set('chat', 3 + R() * 2.5); } else set('weave', 3); } else { S.to = S.side * (E - (R() < .45 ? .5 + R() * 1.5 : 0)); set('weave', 3 + R() * 5); } };
    v.hear = P => { if (Math.hypot(P.x - me.x, P.z - me.z) > 17 || S.wary > this.t) return; S.wary = this.t + 2.5; S.look = P; const r = R(); if (r < .5) { S.to = S.side * (v.half + .3); set('back', 3); } else if (r < .8) set('shout', 1.5); else set('stop', 1.2); };
    v.acts.push((dt, P) => {
      const q = me.slot; if (!q) return; S.t -= dt; const end = v.e.len - 10, at = v.s + S.u * v.dir; if (at < 10 && S.way * v.dir < 0 || at > end && S.way * v.dir > 0) S.way *= -1; const road = Math.abs(S.o) < v.half - .1;
      // sees it late, and does not always do the sensible thing
      if (road && !(S.wary > this.t) && (reaches(P, me.x, me.z, 1.8) < 2.2 || !this.traffic.safe(me.x, me.z, 1.6, false))) { S.wary = this.t + 4; const r = R(); if (r < .55) { S.to = Math.sign(S.o || 1) * (v.half + .3); S.side = Math.sign(S.to); set('back', 3); } else if (r < .8) set('halt', 1.4 + R()); }
      const slow = { weave: .75, cross: .8, back: 1.45, lurch: 1.5 }[S.act] || 0, wob = Math.sin(this.t * .9 + S.ph) * .7 + Math.sin(this.t * 2.3 + S.ph * 2) * .3;
      if (S.act === 'weave' || S.act === 'back') S.u += S.way * dt * (S.act === 'back' ? .3 : .55 + wob * .3); if (S.act === 'cross') S.u += wob * dt * .7; if (slow) { const d = S.to - S.o; S.o += clamp(d, -slow * dt, slow * dt) + (S.act === 'weave' ? wob * dt * .5 : 0); if (Math.abs(d) < .1 && ['cross', 'back'].includes(S.act)) S.t = 0; if (S.act === 'cross' && S.halfway && Math.abs(S.o) < .5) { S.halfway = false; S.keep = true; set('stop', 2 + R() * 3); } }
      if (S.t <= 0) { if (S.keep) { S.keep = false; set('cross', 14); } else if (S.act === 'halt') { S.to = S.side * (v.half + .2); set('back', 3); } else next(); }
      const a = this.at(v, S.u, S.o), still = !slow; q.x = a.x; q.z = a.z; q.run = S.act === 'lurch' ? 2.2 : 1.6; q.always = still; q.mode = { weave: 'weave', cross: 'weave', back: 'weave', lurch: 'reel', stop: 'sway', sit: 'crouch', chat: 'talk', shout: 'scold', halt: 'halt' }[S.act]; const who = S.act === 'chat' ? S.pal : ['shout', 'halt'].includes(S.act) ? P : null; q.h = who ? Math.atan2(who.x - me.x, -(who.z - me.z)) : S.act === 'sit' ? a.h + Math.PI / 2 * S.side : a.h + (S.way < 0 ? Math.PI : 0) + wob * .5;
      if (pal?.slot) { const s = pal.slot, b = this.at(v, S.u - S.way * .8, S.o + (road ? S.side * .55 : .5)); s.x = b.x; s.z = b.z; s.run = 2; s.always = false; s.h = Math.atan2(me.x - pal.x, -(me.z - pal.z)); s.mode = road ? 'calm' : 'talk'; }
      v.x = me.x; v.z = me.z;
    }); return v;
  },

  /** In any crowd a few people do not keep to their side: they step out into the lane that is left, and go back when they notice you. */
  wander(v, n, busy = .5) {
    if (v.full) return; const list = v.cast.filter(c => ['clap', 'talk', 'film', 'look', 'cheer', 'shop', 'sip', 'phone', 'dance', 'stand', 'pray', 'wave'].includes(c.slot?.mode)).sort(() => R() - .5).slice(0, HAND(n)).map((c, i) => ({ c, t: 2 + R() * 8 + i * 2, out: 0 })); v.strays = list;
    v.acts.push((dt, P) => { for (const q of list) { const s = q.c.slot; if (!s) continue; if (!q.out) { if ((q.t -= dt * (.6 + busy)) > 0) continue; Object.assign(q, { out: 2.5 + R() * 4, u: clamp(s.u + (R() - .5) * 4, -v.len, v.len), o: -v.half + (R() < .3 ? -.7 : .7 + R() * 1.7), deaf: R() < .3, m: s.mode, a: s.always }); s.free = true; s.mode = s.mode === 'dance' ? 'dance' : pick(['film', 'talk', 'phone', 'look']); }
      if (!q.deaf && reaches(P, q.c.x, q.c.z, 1.6) < 1.9) q.out = Math.min(q.out, .3); if (!this.traffic.safe(q.c.x, q.c.z, 1.2)) q.out = Math.min(q.out, .9); q.out -= dt; const back = q.out <= 0, a = back ? this.at(v, s.u, s.o) : this.at(v, q.u, q.o); s.x = a.x; s.z = a.z; s.h = a.h + (back ? s.turn : s.o > q.o ? -1.2 : 1.2); s.always = false; s.run = back ? 3 : 1.6; if (back) { q.out = 0; q.t = 3 + R() * 9; s.mode = q.m; s.free = false; } } });
  },
  /** Your horn: whoever has strayed into the lane goes back, children clear the pitch, an unsteady walker takes notice, or takes offence. */
  honked(P) { for (const v of this.list) { if (Math.hypot(v.x - P.x, v.z - P.z) > v.len + 24) continue; for (const q of v.strays || []) if (q.out && Math.hypot(q.c.x - P.x, q.c.z - P.z) < 17 && R() < .85) q.out = Math.min(q.out, .15 + R() * .4); if (v.kind === 'cricket' && Math.hypot(v.x - P.x, v.z - P.z) < 32) v.shoo = this.t + 2.5; v.hear?.(P); } },
};
const HAND = n => Math.max(1, Math.round(n * (globalThis.innerWidth < 760 ? .75 : 1)));
