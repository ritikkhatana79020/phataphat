// Street events: where they may happen, how routes and traffic get round them, which festival is on, and how much extra time an order gets.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { onDate, celebrate, FESTIVALS } from '../shared/festival.js';
const ctx = new Proxy({}, { get: (_, k) => k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}, set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => ctx, style: {} }), createElementNS: () => ({ getContext: () => ctx, style: {} }) };
const THREE = await import('three'), { Nav } = await import('../shared/nav.js'), { Surface, rng } = await import('../web/js/surface.js'), { Traffic } = await import('../web/js/traffic.js'), { findPlace, RULES, crosses } = await import('../web/js/events.js'), { bigMix, smallMix, draw, roll, reaches } = await import('../web/js/streetlife.js'), { KINDS } = await import('../web/js/vehicles.js');
const city = JSON.parse(readFileSync(new URL('../public/city.json', import.meta.url)));

test('festivals: real dates win, other days are sometimes ordinary, and a choice is respected', () => {
  assert.equal(onDate(new Date(2026, 11, 30)), 'christmas'); assert.equal(onDate(new Date(2028, 0, 14)), 'sankranti'); assert.equal(onDate(new Date(2027, 9, 29)), 'diwali'); assert.equal(onDate(new Date(2027, 5, 10)), null);
  assert.equal(celebrate('none', new Date(2027, 9, 29)), null); assert.equal(celebrate('holi', new Date(2027, 9, 29)), 'holi'); const plain = new Date(2027, 5, 10); assert.equal(celebrate('auto', plain, () => .9), null); assert.ok(FESTIVALS.some(f => f.id === celebrate('auto', plain, () => .1)));
});
test('places: far enough to be a surprise, near enough to matter, never at a shop or a customer’s door', () => {
  const nav = new Nav(city), surf = new Surface(nav, city), r = rng(5); let found = 0;
  for (let i = 0; i < 12; i++) { const s = city.stores[i * 7 % city.stores.length], d = city.drops[i * 11 % city.drops.length], P = { x: s.stop[0], z: s.stop[1], h: 0, v: 0 }, route = nav.route(s.stop, d.stop).pts; for (const kind in RULES) { const p = findPlace(kind, { nav, surf, P, avoid: [s.stop, d.stop], route, r }); if (!p) continue; found++; const D = Math.hypot(p.x - P.x, p.z - P.z); assert.ok(D >= 95 && D <= 230, kind + D); assert.ok(RULES[kind](p.e, surf.info[p.e.id])); assert.ok(p.s > 25 && p.s < p.e.len - 25); assert.ok(Math.hypot(p.x - d.stop[0], p.z - d.stop[1]) >= 55); } }
  assert.ok(found > 50, 'found only ' + found);
});
test('routes: nothing in the street changes the way; the rider can ask to go round it', () => {
  const nav = new Nav(city); let round = 0, n = 0;
  for (let i = 0; i < 40; i++) { const a = city.stores[i % city.stores.length].stop, b = city.drops[i * 5 % city.drops.length].stop, q = nav.route(a, b); if (!q || q.dist < 350) continue; const mid = q.pts[Math.floor(q.pts.length / 2)], s = nav.snap(...mid); if (!s || s.edge.len < 40 || s.s < 15 || s.s > s.edge.len - 15) continue; n++; const m = nav.at(s.edge, s.s); nav.blocks.set(s.edge.id, [{ s0: s.s - 8, s1: s.s + 8, toll: 900 }]); assert.deepEqual(nav.route(a, b).pts, q.pts); const w = nav.route(a, b, { dodge: new Set(nav.blocks.get(s.edge.id)) }); assert.ok(w && w.pts.length); assert.deepEqual(nav.route(a, b, { dodge: new Set([{}]) }).pts, q.pts); if (!crosses(w.pts, m.x, m.z, 3)) round++; assert.ok(w.dist < q.dist + 910); nav.blocks.clear(); assert.equal(nav.route(a, b).dist, q.dist); }
  assert.ok(n > 5 && round / n > .7, `${round} of ${n}`);
});
test('traffic: nobody drives through a crowd, and small vehicles turn back', () => {
  const nav = new Nav(city), surf = new Surface(nav, city), solids = { *around() {}, add: s => s, hit: () => null, free: () => true }, T = new Traffic(new THREE.Scene(), nav, surf, solids), e = nav.edges.filter(e => !e.one && e.w >= 7 && e.w < 9 && e.len > 110 && e.rank <= 3).sort((a, b) => surf.info[b.id].busy - surf.info[a.id].busy)[0], s = e.len / 2, m = nav.at(e, s), P = { x: m.x + 8, z: m.z + 8, h: 0, v: 0 }, b = { s0: s - 12, s1: s + 12, toll: 900 }; T.people = { onRoad: [], beasts: [], list: [] };
  for (let i = 0; i < 300; i++) T.update(1 / 30, P); nav.blocks.set(e.id, [b]); T.shut = (q, t) => q === e && t > b.s0 - 9 && t < b.s1 + 9; for (const u of [-13, 13]) { const a = nav.at(e, s + u); T.walls.push({ x: a.x, z: a.z, h: Math.atan2(a.dx, -a.dz), hl: .7, hw: e.w / 2 + 1, v: 0 }); } for (const c of T.cars) if (c.e === e && c.s > b.s0 - 16 && c.s < b.s1 + 16) c.gone = 2;
  let waited = 0, back = 0; for (let i = 0; i < 30 * 120; i++) { T.update(1 / 30, P); for (const c of T.cars) { if (c.dead) continue; if (c.e === e && !c.path) { assert.ok(!(c.s > b.s0 + 2 && c.s < b.s1 - 2), `${c.kind} inside at ${c.s.toFixed(1)}`); const gap = c.dir > 0 ? b.s0 - c.s : c.s - b.s1; if (gap > 0 && gap < 22 && c.v < .3) waited++; } if (c.next?.turned) back++; } }
  assert.ok(waited + back > 0, 'no vehicle ever met the closure');
});
test('variety: each hour and weather has its own mix, and streets get what suits them', () => {
  const has = (l, k) => l.some(q => q[0] === k), day = { night: false, rain: 0 }, night = { night: true, rain: 0 }, wet = { night: false, rain: .8 };
  assert.ok(has(smallMix(day), 'cricket') && !has(smallMix(night), 'cricket') && !has(smallMix(wet), 'cricket')); assert.ok(has(smallMix(night), 'drunk') && !has(smallMix(day), 'drunk')); assert.ok(has(smallMix(night), 'thela'));
  for (const k of ['works', 'baraat', 'rally', 'procession', 'market', 'quarrel']) assert.ok(has(bigMix(day), k), k); assert.ok(!has(bigMix(wet), 'baraat')); assert.ok(!has(bigMix(day), 'festival') && has(bigMix({ ...day, fest: 'holi' }), 'festival'));
  for (const [k] of [...bigMix({ ...day, fest: 'holi' }), ...smallMix(day), ...smallMix(night)]) assert.ok(RULES[k], k); const r = rng(3), seen = new Set(); for (let i = 0; i < 300; i++) seen.add(draw(bigMix(day), r)); assert.equal(seen.size, 6);
  assert.ok(!RULES.cricket({ rank: 1, len: 200, w: 12 }, { busy: .2 })); assert.ok(RULES.cricket({ rank: 3, len: 90, w: 7 }, { busy: .3 })); assert.ok(!RULES.market({ rank: 3, len: 90, w: 7 }, { busy: .1 }));
});
test('spacing: two gatherings never land on top of each other', () => {
  const nav = new Nav(city), surf = new Surface(nav, city), r = rng(9); let n = 0;
  for (let i = 0; i < 14; i++) { const s = city.stores[i * 3 % city.stores.length].stop, P = { x: s[0], z: s[1], h: 0, v: 0 }, a = findPlace('quarrel', { nav, surf, P, r }), b = a && findPlace('market', { nav, surf, P, r, apart: [{ x: a.x, z: a.z, r: 105 }] }); if (b) { n++; assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 105); } } assert.ok(n > 4, n + ' pairs');
});
test('the ball: bounces, slows, stops, and keeps off the shopfronts', () => {
  const b = { x: 0, z: 0, y: 1, vx: 9, vz: 0, vy: 3 }; let top = 0, bounced = 0, was = 0; for (let i = 0; i < 60 * 14; i++) { roll(b, 1 / 60, x => x > 12); assert.ok(b.y >= .07 && b.x <= 12); if (was < 0 && b.vy > 0) bounced++; was = b.vy; top = Math.max(top, b.y); }
  assert.ok(bounced >= 2 && top < 2); assert.ok(Math.hypot(b.vx, b.vz) < .05); assert.ok(b.x < 12);
  assert.equal(Math.round(reaches({ x: 0, z: 0, h: 0, v: 5 }, 0, -10)), 2); assert.equal(reaches({ x: 0, z: 0, h: 0, v: 5 }, 0, 10), Infinity); assert.equal(reaches({ x: 0, z: 0, h: 0, v: 5 }, 4, -10), Infinity);
});
