// What the rider is told about the road ahead: which events are on the way, real queues, and honest arrival times.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const { Nav } = await import('../shared/nav.js'), { eventsAhead, queues, queuesAhead, arrival, costs } = await import('../web/js/ahead.js');
const nav = new Nav(JSON.parse(readFileSync(new URL('../public/city.json', import.meta.url)))), e = nav.edges.filter(e => e.len > 200).sort((a, b) => b.len - a.len)[0], mid = [], at = []; for (let s = 0; s <= e.len; s += 2) { const p = nav.at(e, s); mid.push([p.x, p.z]); at.push(s); } const R = { mid, at, i: 0 }, ev = (s, o = {}) => ({ ...(({ x, z }) => ({ x, z }))(nav.at(e, s)), e, s, len: 10, toll: 170, ...o });
test('ahead: events on the way come nearest first, and drop off once passed', () => {
  const a = ev(150), b = ev(60), off = { ...ev(100), x: ev(100).x + 400 }; assert.deepEqual(eventsAhead(R, [a, off, b]).map(q => q.v), [b, a]); assert.ok(Math.abs(eventsAhead(R, [b])[0].d - 60) < 3); assert.deepEqual(eventsAhead({ ...R, i: 50 }, [a, b]).map(q => q.v), [a]);
});
test('ahead: a queue is three or more standing in a line, going your way', () => {
  const car = (s, v = 0, dir = 1) => ({ e, s, v, dir }), q = queues([car(40), car(47), car(54), car(100), car(160, 6), car(166, 6), car(172, 6)]); assert.equal(q.length, 1); assert.equal(q[0].n, 3); assert.equal(queuesAhead(R, q, nav).length, 1); assert.equal(queuesAhead({ ...R, i: 60 }, q, nav).length, 0);
  assert.equal(queuesAhead(R, queues([car(40, 0, -1), car(47, 0, -1), car(54, 0, -1)]), nav).length, 0); assert.equal(queuesAhead(R, q, nav, [{ v: ev(50) }]).length, 0);
});
test('ahead: every delay makes the arrival later, and none runs away', () => {
  const base = arrival(800), crowd = [{ v: ev(60) }]; assert.ok(base > 90 && base < 105); assert.ok(arrival(800, { events: crowd }) - base > 20); assert.ok(costs({ full: true }) > costs({ toll: 170 })); assert.ok(arrival(800, { rain: 1 }) > base); assert.equal(arrival(800, { red: 9 }), base + 9); assert.ok(arrival(800, { jams: Array(20).fill({ n: 9 }) }) - base <= 25);
});
