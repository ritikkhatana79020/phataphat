// The city's clock: a full day without a jump in light, sunset on time, and every ride's first shift passing through it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Day, SET, pace } from '../web/js/day.js';
const flat = L => Object.entries(L).flatMap(([k, v]) => k === 'h' ? [] : Array.isArray(v) ? v.flatMap(c => c.toArray()) : v.isColor ? v.toArray() : [k === 'fog' ? v * 100 : v]);

test('light: two full days without a sudden change', () => {
  const d = new Day(16.3); let was = flat(d.see()), dir = d.light.clone(), top = 0; const dt = 1 / 30;
  for (let i = 0; i < 30 * 60 * 50; i++) { d.step(dt); const now = flat(d.look); for (let k = 0; k < now.length; k++) { assert.ok(isFinite(now[k])); top = Math.max(top, Math.abs(now[k] - was[k])); } was = now; if (dir.angleTo(d.light) > .02) assert.ok(d.look.power < .02, `light jumped at ${d.text} with strength ${d.look.power}`); dir.copy(d.light); assert.ok(d.light.y > .1); }
  assert.ok(top < .012, 'biggest step in a frame ' + top); assert.equal(d.n, 2);
});
test('sunset: the sun meets the sea at half past six, lamps follow, then dark', () => {
  const d = new Day(18); assert.ok(d.sun.y > .05 && !d.dark && d.lamps === 0); d.h = SET; d.see(); assert.ok(Math.abs(d.sun.y) < .01 && d.sun.x < -.8); d.h = 18.8; d.see(); assert.ok(d.lamps > .9); d.h = 19.2; d.see(); assert.ok(d.dark); d.h = 12; d.see(); assert.ok(!d.dark && d.lamps === 0); assert.equal(new Day(18.42).text, '6:25 pm'); assert.equal(new Day(.2).text, '12:10 am');
});
test('a first 5-minute shift starts in daylight and ends after dark', () => { for (let i = 0; i < 30; i++) { const d = new Day(); assert.ok(d.h > 16 && !d.dark); for (let s = 0; s < 300; s++) d.step(1); assert.ok(d.dark && d.h < 20.6, d.text); } });
test('a whole day takes about 20 minutes', () => { let h = 0, s = 0; while (h < 24) { h += pace(h) / 60; s++; } assert.ok(s > 17 * 60 && s < 25 * 60, s / 60 + ' min'); });
