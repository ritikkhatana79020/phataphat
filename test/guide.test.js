// The painted route stays on the road without kinks, and the traffic lights are fair.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const ctx = new Proxy({}, { get: (_, k) => /Gradient/.test(k) ? () => ({ addColorStop() {} }) : () => {}, set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => ctx, style: {} }), createElementNS: () => ({ getContext: () => ctx, style: {} }) };
const THREE = await import('three'), { Nav } = await import('../shared/nav.js'), { Surface } = await import('../web/js/surface.js'), { smoothRoute, locate } = await import('../web/js/guide.js'), { Signals } = await import('../web/js/signals.js');
const city = JSON.parse(readFileSync(new URL('../public/city.json', import.meta.url))), nav = new Nav(city), surf = new Surface(nav, city), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

test('route: stays in the road, bends smoothly, ends at the door', () => {
  let points = 0, kinks = 0, trips = 0;
  const pairs = [[2, 133], [8, 36], [1, 67], [2, 93], [0, 46]]; for (let i = 0; i < 14; i++) for (let j = i; j < 160; j += 9) pairs.push([i, j]); for (const [i, j] of pairs) {
    const r = nav.route(city.stores[i].stop, city.drops[j].stop), R = smoothRoute(r, surf, nav), q = R.lane, end = city.drops[j].stop; trips++; assert.ok(Math.hypot(q.at(-1)[0] - end[0], q.at(-1)[1] - end[1]) < 6);
    for (let k = 0; k < q.length; k++) { points++; assert.ok(surf.near(...q[k]).sd < -.3, 'on the road'); if (k < 2) continue; const a = q[k - 2], b = q[k - 1], c = q[k], d = Math.abs(wrap(Math.atan2(c[0] - b[0], b[1] - c[1]) - Math.atan2(b[0] - a[0], a[1] - b[1]))); assert.ok(d < 1.9, 'never folds back'); if (d > .8) kinks++; }
    for (const t of R.turns) assert.ok(t.d > 0 && t.d < R.len && Math.abs(t.ang) > .6);
  }
  assert.ok(trips > 200); assert.ok(kinks / points < .0001, kinks + ' kinks');
});

test('route: someone already moving is not sent straight back, and the length stays honest', () => {
  let back = 0, n = 0; for (let j = 0; j < 160; j += 4) { const e = nav.edges.filter(e => e.rank === 1 && e.len > 60)[j / 4], a = nav.at(e, e.len / 2), to = city.drops[j].stop, h = Math.atan2(a.dx, -a.dz), free = nav.route([a.x, a.z], to), r = nav.route([a.x, a.z], to, { h }); const L = r.pts.reduce((s, p, i) => i ? s + Math.hypot(p[0] - r.pts[i - 1][0], p[1] - r.pts[i - 1][1]) : 0, 0); assert.ok(Math.abs(L - r.dist) < 1); assert.ok(r.dist >= free.dist - .01 && r.dist <= free.dist + 71); n++; if (Math.abs(wrap(Math.atan2(r.pts[1][0] - r.pts[0][0], r.pts[0][1] - r.pts[1][1]) - h)) > 2) back++; }
  assert.ok(back < n * .6); const r = nav.route(city.stores[0].stop, city.drops[5].stop), R = smoothRoute(r, surf, nav); assert.equal(locate(R, ...R.lane[40], 38).i, 40);
});

test('signals: never green both ways, and only real red-light jumps are reported', () => {
  const S = new Signals(new THREE.Scene(), nav, surf), nodes = [...S.at.values()]; assert.ok(nodes.length > 30 && nodes.filter(n => n.police).length <= 7);
  for (let t = 0; t < 80; t += .25) { S.t = t; for (const n of nodes) assert.ok(!(S.light(n, 0) && S.light(n, 1)), 'one direction at a time'); }
  const node = nodes.find(n => n.arms.size === 4), arm = [...node.arms.values()].sort((a, b) => b.e.len - a.e.len)[0], { e, far } = arm, dir = far ? -1 : 1;
  const ride = (time, upto, left) => { S.t = 0; while (S.redFor(node, arm.group) !== 0 || S.light(node, arm.group) !== 2) S.t += .25; S.t += time; S.jump = S.was = null; let out = null, h; for (let d = 12; d > -upto; d -= .4) { const s = far ? arm.stop + d : e.len - arm.stop - d; let x, z; if (d > -arm.stop + .5) { const a = nav.at(e, s); x = a.x + a.dz * 1.6 * dir; z = a.z - a.dx * 1.6 * dir; h = Math.atan2(a.dx * dir, -a.dz * dir); S.line = [x, z, d]; } else { const k = S.line[2] - d; x = S.line[0] + Math.sin(h) * k; z = S.line[1] - Math.cos(h) * k; } const q = nav.snap(x, z); out = S.watch({ x, z, h: left && d < -2 ? h - 1 : h, v: 6 }, q) || out; } return out; };
  assert.equal(ride(2, 12), null, 'green is fine'); assert.equal(ride(20, 12)?.kind, 'red', 'red is not'); assert.equal(ride(20, 1.5), null, 'easing over the line is let go'); assert.equal(ride(20, 12, true), null, 'turning left on red is let go');
});
