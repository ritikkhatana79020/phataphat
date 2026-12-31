import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
import { Nav } from '../shared/nav.js'; import { tune, STOCK } from '../shared/garage.js'; import { Surface, KERB } from '../web/js/surface.js'; import { Bike } from '../web/js/bike.js';
const city = JSON.parse(readFileSync('public/city.json')), nav = new Nav(city), surf = new Surface(nav, city), T = tune(STOCK), go = { up: true, want: 0 }, off = { want: 0 };
/** A made-up straight road, flat unless told otherwise, so each effect can be measured alone. */
const lab = (at = () => ({})) => { const s = { wet: 0, near: () => ({ sd: -3 }), probe: (x, z, o = {}) => Object.assign(o, { sd: -3, y: .03, kind: 'road', water: 0, mud: 0, rough: .05, hole: null, hump: null, ramp: false, style: 'plain' }, at(x, z)) }; return new Bike(s); };
const run = (b, sec, input, t = T, each) => { for (let i = 0; i < sec * 60; i++) { b.update(1 / 60, input, t); each?.(b); } return b; };

test('ground: roads, kerbs, features', () => {
  const e = nav.edges.find(e => e.rank === 1 && e.len > 80), a = nav.at(e, e.len / 2), on = surf.probe(a.x, a.z), o = e.w / 2 + 1, side = surf.probe(a.x + a.dz * o, a.z - a.dx * o);
  assert.equal(on.kind, 'road'); assert.equal(side.kind, 'walk'); assert.ok(side.y - on.y > KERB * .6);
  for (const k of ['holes', 'humps', 'pools', 'works', 'ramps', 'broken']) assert.ok(surf[k].length > 10, k + ' ' + surf[k].length);
  assert.ok(new Set(surf.info.map(i => i.style)).size >= 5, 'streets differ');
  const w = surf.works.every(w => w.e.w - w.wide > 3.4); assert.ok(w, 'roadworks always leave a way past');
});
test('bike: pace, braking, turning', () => {
  const b = run(lab(), 9, go); assert.ok(b.P.v > 12 && b.P.v <= T.top * 1.05, 'top ' + b.P.v);
  const x = b.P.z; run(b, 4, { down: true, want: 0 }, T, b => { if (b.P.v < .4) b.P.v = 0; }); const stop = Math.abs(b.P.z - x); assert.ok(stop > 9 && stop < 24, 'stops in ' + stop);
  const c = run(lab(), 5, go); run(c, 1.2, { up: true, want: 1 }); assert.ok(c.lean > .3 && c.lean < .75, 'leans in ' + c.lean); assert.ok(c.yaw > 0);
  const w = lab(); w.surf.wet = 1; run(w, 9, go); const z = w.P.z; run(w, 5, { down: true, want: 0 }, T, b => { if (b.P.v < .4) b.P.v = 0; }); assert.ok(Math.abs(w.P.z - z) > stop * 1.15, 'wet stops are longer');
  const p = lab(); p.surf.probe = (o => (x, z, q) => Object.assign(o(x, z, q), { water: .12 }))(p.surf.probe); run(p, 9, go); assert.ok(p.P.v < 11, 'deep water holds you back ' + p.P.v);
});
test('bike: kerbs, holes and bumps are felt', () => {
  const peak = (at, v = 7) => { const b = lab(at); b.P.v = v; let hi = 0; run(b, 1.6, go, T, b => { const p = b.pose(); hi = Math.max(hi, Math.abs(p.heave) + Math.abs(p.dive)); }); return [hi, b.events.map(e => e.type)]; };
  const flat = peak(() => ({}))[0], kerb = peak((x, z) => z < -5 ? { kind: 'walk', y: .19 } : {}), hump = peak((x, z) => Math.abs(z + 5) < .7 ? { y: .03 + .08 * Math.cos((z + 5) / .7 * Math.PI / 2) ** 2, hump: { h: .08 } } : {}), hole = peak((x, z) => Math.abs(z + 5) < .4 ? { y: -.04, hole: { x: 0, z: -5, depth: .07 } } : {});
  for (const [k, [hi, ev]] of Object.entries({ kerb, hump, hole })) { assert.ok(hi > flat * 1.6, `${k} ${hi} vs ${flat}`); assert.ok(ev.includes(k), k + ev); }
  const b = lab(); b.P.v = 12; assert.ok(b.bump(0, 1) > 10); assert.ok(b.fall > 0 && b.P.v < 0); run(b, 2.5, off); assert.ok(Math.abs(b.lean) < .1, 'gets back up');
});
test('bike: never explodes anywhere in the city', () => {
  for (const wet of [0, 1]) { surf.wet = wet; const b = new Bike(surf); for (let k = 0; k < 40; k++) { const e = nav.edges[k * 43 % nav.edges.length], a = nav.at(e, e.len / 2); Object.assign(b.P, { x: a.x, z: a.z, h: k, v: 0 }); b.reset(); run(b, 4, { up: true, want: Math.sin(k) }, T); for (const q of ['wf', 'wr', 'bf', 'br', 'lean', 'side', 'yaw']) assert.ok(Math.abs(b[q]) < 5 && !Number.isNaN(b[q]), q + b[q]); assert.ok(Math.abs(b.P.v) < 17); } } surf.wet = 0;
});
