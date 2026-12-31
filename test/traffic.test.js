// Rides through the city with traffic around, checking that vehicles turn like vehicles.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const ctx = new Proxy({}, { get: (_, k) => k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => {}, set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => ctx, style: {} }), createElementNS: () => ({ getContext: () => ctx, style: {} }) };
const THREE = await import('three'), { Nav } = await import('../shared/nav.js'), { Surface } = await import('../web/js/surface.js'), { Traffic } = await import('../web/js/traffic.js'), { KINDS } = await import('../web/js/vehicles.js');
const city = JSON.parse(readFileSync(new URL('../public/city.json', import.meta.url))), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

test('traffic: vehicles turn on curves, never spin or slide', () => {
  const nav = new Nav(city), surf = new Surface(nav, city), T = new Traffic(new THREE.Scene(), nav, surf, null), P = { x: 0, z: 0, h: 0, v: 6 }, dt = 1 / 30;
  let e = nav.edges.find(e => e.rank === 1 && e.len > 100), s = 0, k = 7, rate = 0, slip = 0, back = 0, jump = 0, turns = 0, n = 0, speed = 0, stuck = 0, tight = 0; const wound = new Map(); let most = 0; const rnd = () => (k = k * 16807 % 2147483647) / 2147483647, bad = [];
  for (let i = 0; i < 30 * 60 * 5; i++) {
    s += 6 * dt; if (s > e.len) { s = 0; const o = nav.adj[e.b].map(([, id]) => nav.edges[id]).filter(x => x !== e && x.a === e.b && x.rank < 4); e = o.length && rnd() < .9 ? o[Math.floor(rnd() * o.length)] : nav.edges[Math.floor(rnd() * nav.edges.length)]; }
    const a = nav.at(e, s); P.x = a.x + a.dz * 1.6; P.z = a.z - a.dx * 1.6; P.h = Math.atan2(a.dx, -a.dz); surf.wet = i / 9000 % 1;
    const was = T.cars.map(c => ({ born: c.born, dead: c.dead, x: c.x, z: c.z, h: c.h, path: !!c.path, e: c.e })); T.update(dt, P);
    T.cars.forEach((c, j) => {
      const w = was[j]; if (c.dead || w.dead || c.born !== w.born) return; const dx = c.x - w.x, dz = c.z - w.z, d = Math.hypot(dx, dz); if (d > 20) return; assert.ok(Number.isFinite(c.x + c.z + c.h + c.y), 'finite'); n++; speed += c.v; if (c.stuck > 12) stuck++;
      if (d > .7) { jump++; bad.push(['jump', c.kind, d.toFixed(2), 'was in curve ' + w.path, 'now ' + !!c.path, 'same street ' + (w.e === c.e), 'len ' + w.e.len.toFixed(1), c.e.len.toFixed(1), 'v' + c.v.toFixed(1), 't' + c.next?.t.toFixed(2)]); } if (c.path && !w.path) turns++;
      const r = Math.abs(wrap(c.h - w.h)) / dt; rate = Math.max(rate, r); if (r > 2.6) { tight++; if (r > 4) bad.push(['rate', c.kind, r.toFixed(1), 'v' + c.v.toFixed(1), !!c.path, c.next?.t.toFixed(2), 'cut ' + c.cut?.toFixed(1), c.next?.cut?.toFixed(1), 'w' + c.e.w]); }
      let q = wound.get(j); if (!q || q.born !== c.born) wound.set(j, q = { born: c.born, sum: 0, dist: 0, l: [] }); q.sum += wrap(c.h - w.h); q.dist += d; if (i % 5 === 0) { q.l.push([q.dist, q.sum]); while (q.dist - q.l[0][0] > 40) q.l.shift(); for (const p of q.l) most = Math.max(most, Math.abs(q.sum - p[1])); }
      if (d > .02) { const off = Math.abs(wrap(Math.atan2(dx, -dz) - c.h)); if (off > 1.2) { back++; if (back % 40 === 1) bad.push(['back', c.kind, off.toFixed(1), 'v' + c.v.toFixed(1), 'curve ' + !!c.path, 't' + c.next.t.toFixed(2), 'u' + c.path?.u.toFixed(2), 'cut ' + c.cut.toFixed(1), c.next.cut.toFixed(1), 'len ' + c.e.len.toFixed(0)]); } slip = Math.max(slip, off); }
    });
  }
  console.log({ turns, 'mean speed': +(speed / n).toFixed(2), 'max turn rate rad/s': +rate.toFixed(2), tight: tight / n, 'moving off-axis': back / n, slip: +slip.toFixed(2), 'most turned in 40 m, degrees': Math.round(most * 57.3), jump, stuck: +(stuck / n).toFixed(4) }, bad.slice(0, 24).map(b => b.join(' ')));
  assert.ok(turns > 200); assert.ok(most < 4.4, 'nobody goes round in a circle'); assert.equal(jump, 0); assert.ok(rate < 5, 'turn rate ' + rate); assert.ok(back / n < .0008); assert.ok(speed / n > 2.5); assert.ok(stuck / n < .05);
});
