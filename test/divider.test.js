// The dividers and the horn: everything that must line up with the road, and drivers who respond like people.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
const ctx = new Proxy({}, { get: (_, k) => k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}, set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => ctx, style: {} }), createElementNS: () => ({ getContext: () => ctx, style: {} }) };
const THREE = await import('three'), { Nav } = await import('../shared/nav.js'), { Surface } = await import('../web/js/surface.js'), { Traffic } = await import('../web/js/traffic.js'), { KINDS } = await import('../web/js/vehicles.js'), { dividerPlan } = await import('../web/js/divider.js'), { signalPlan } = await import('../web/js/signals.js'), { smoothRoute } = await import('../web/js/guide.js');
const city = JSON.parse(readFileSync(new URL('../public/city.json', import.meta.url)));

test('dividers: between the two halves, open at every crossing street and zebra', () => {
  const nav = new Nav(city), surf = new Surface(nav, city), plan = dividerPlan(nav, surf); assert.ok(plan.chains.length > 100); assert.ok(plan.chains.reduce((s, c) => s + c.len, 0) > 7000);
  const cross = (a, b, c, d) => { const s = (u, v, r) => (v[0] - u[0]) * (r[1] - u[1]) - (v[1] - u[1]) * (r[0] - u[0]); return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0; };
  for (const c of plan.chains) for (let i = 1; i < c.pts.length; i++) { const a = c.pts[i - 1], b = c.pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]); assert.ok(l < 12, 'no leaps'); const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; for (const [e, k] of surf.seg.get(Math.floor(m[0] / 20) * 65536 + Math.floor(m[1] / 20)) || []) assert.ok(!cross(a, b, e.pts[k - 1], e.pts[k]), 'no street runs through a divider: ' + (e.name || e.id)); }
  for (const e of nav.edges) if (e.one) for (let s = 0; s <= e.len; s += 3) { const p = nav.at(e, s); assert.ok(!plan.hit(p.x, p.z, 1.2), 'the middle of the road is clear: ' + e.name); }
  for (const n of signalPlan(nav, surf).values()) for (const a of n.arms.values()) if (a.e.one) { const p = nav.at(a.e, a.far ? a.zebra : a.e.len - a.zebra); for (let o = 0; o < 6; o += .5) assert.ok(!plan.hit(p.x - p.dz * o, p.z + p.dx * o, .2), 'nothing stands on a zebra'); }
});

test('routes: with the one-way flow, and never over a divider', () => {
  const nav = new Nav(city), surf = new Surface(nav, city), plan = dividerPlan(nav, surf); let all = 0, wrong = 0, over = 0, points = 0;
  for (let i = 0; i < 14; i++) for (let j = i; j < 160; j += 32) { const r = nav.route(city.stores[i].stop, city.drops[j].stop); assert.ok(r); for (let k = 1; k < r.pts.length; k++) { const a = r.pts[k - 1], b = r.pts[k], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < .5) continue; all += l; const q = nav.snap((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 2); if (q.edge.one && q.d < .3) { const n = nav.at(q.edge, q.s); if ((b[0] - a[0]) * n.dx + (b[1] - a[1]) * n.dz < 0) wrong += l; } } for (const p of smoothRoute(r, surf, nav).lane) { points++; if (plan.hit(p[0], p[1], .3)) over++; } }
  assert.ok(wrong / all < .01, 'against the flow ' + wrong / all); assert.ok(over / points < .002, `line over a divider ${over} of ${points}`);
});

test('horn: some drivers move over, smoothly, and nobody climbs a divider', () => {
  const nav = new Nav(city), surf = new Surface(nav, city), T = new Traffic(new THREE.Scene(), nav, surf, null), dt = 1 / 30, P = { x: 0, z: 0, h: 0, v: 0 }, s0 = nav.at(nav.edges.find(e => e.one && e.len > 90), 20); P.x = s0.x; P.z = s0.z;
  let asked = 0, gave = 0, left = 0, right = 0, sharp = 0, on = 0, me = null, at = 0; const waits = [], was = new Map();
  for (let i = 0; i < 30 * 150; i++) {
    T.update(dt, P);
    for (const c of T.cars) { if (c.dead || c.path) { was.delete(c.id); continue; } const q = was.get(c.id); if (q && q.born === c.born && q.e === c.e) { const v = (c.lat - q.lat) / dt; if (q.v !== undefined) sharp = Math.max(sharp, Math.abs(v - q.v) / dt); was.set(c.id, { lat: c.lat, v, born: c.born, e: c.e }); } else was.set(c.id, { lat: c.lat, born: c.born, e: c.e }); if (i % 15 === 0 && T.div.hit(c.x, c.z, KINDS[c.kind].hw - .1)) on++; }
    if (!me) { me = T.cars.find(c => !c.dead && !c.path && c.e.one && c.hold <= 0 && !c.met && (c.dir > 0 ? c.e.len - c.s : c.s) > 40); if (me) { me.met = true; me.deaf = 0; at = i; } }
    else { P.h = me.h; const side = [0, .7, -.7][asked % 3]; P.x = me.x - Math.sin(me.h) * (KINDS[me.kind].hl + 6) + Math.cos(me.h) * side; P.z = me.z + Math.cos(me.h) * (KINDS[me.kind].hl + 6) + Math.sin(me.h) * side; P.v = me.v; if (i - at === 6) { asked++; T.honked(P, 0); if (me.give) { gave++; waits.push(me.give.from - T.t); me.give.way > 0 ? left++ : right++; } } if (i - at > 120 || me.dead || me.path) me = null; }
  }
  console.log({ asked, gave, left, right, waits: [Math.min(...waits).toFixed(2), Math.max(...waits).toFixed(2)], sharp: sharp.toFixed(1) });
  assert.ok(asked > 15); assert.ok(gave > asked * .25 && gave < asked * .95, 'some, not all'); assert.ok(left > 2 && right > 2, 'both ways'); assert.ok(Math.max(...waits) - Math.min(...waits) > .5, 'not all at once'); assert.ok(sharp < 4, 'no jerks'); assert.equal(on, 0, 'nobody on the divider');
});

test('sound: every clip lies inside the recording, and every background is there', () => {
  const at = f => new URL('../web/audio/' + f, import.meta.url), map = JSON.parse(readFileSync(at('bits.json'))), src = readFileSync(new URL('../web/js/sound.js', import.meta.url), 'utf8'), more = JSON.parse(readFileSync(at('more.json')));
  for (const [file, m] of [['bits', map], ['more', more]]) { const secs = statSync(at(file + '.mp3')).size * 8 / 80000; for (const [k, l] of Object.entries(m)) for (const [t, d] of l) assert.ok(t >= 0 && d > .05 && t + d < secs + .2, k); } for (const m of src.matchAll(/this\.bed\('(\w+)'/g)) assert.ok(existsSync(at(m[1] + '.mp3')), m[1]); for (const m of src.matchAll(/this\.clip\(\w+, '(\w+)'/g)) assert.ok(map[m[1]] || more[m[1]], m[1]); for (const k of ['dhol', 'tasha', 'holi', 'rally', 'machines']) assert.ok(existsSync(at(k + '.mp3')), k);
});
