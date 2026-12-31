import test from 'node:test';
import assert from 'node:assert/strict';
import { start } from '../server/index.js';
import { pay, bill } from '../shared/pricing.js';

const boot = o => start({ port: 0, db: ':memory:', demoOrders: false, tick: 50, cheatChecks: false, ...o });
const client = async s => {
  const base = `http://127.0.0.1:${s.port}`; let cookie;
  const call = async (path, body) => {
    const r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(cookie && { cookie }) }, body: body && JSON.stringify(body) });
    cookie ??= r.headers.get('set-cookie')?.split(';')[0]; return { status: r.status, ...(await r.json()) };
  };
  await call('/api/me'); return call;
};
const cart = { store: 'tawa', items: [{ id: 'tawa-0', qty: 2 }], drop: { i: 3 }, tip: 20 };

test('pay: commission skips tips and incentives, lines add up', () => {
  const p = pay({ pickupM: 1000, dropM: 2000, tip: 20, onTime: true, condition: 95, nth: 3 });
  assert.deepEqual([p.gross, p.commission, p.incentives, p.total], [59, 9, 55, 125]);
  assert.equal(pay({ pickupM: 0, dropM: 0 }).total, 25);
  const b = bill(320, 2000, 20); assert.equal(b.total, 320 + 33 + 5 + 16 + 20);
});

test('full delivery, race, permissions and earnings', async t => {
  const s = await boot({ botAfter: 1e9 }); t.after(() => s.close());
  const [cust, r1, r2] = [await client(s), await client(s), await client(s)];
  assert.equal((await cust('/api/orders', cart)).status, 400);           // no name yet
  await cust('/api/me', { name: 'Asha' }); await r1('/api/me', { name: 'Ravi' });
  const o = await cust('/api/orders', cart); assert.equal(o.state, 'placed');
  assert.equal((await r1(`/api/orders/${o.id}/accept`, {})).status, 409);  // offline
  await r1('/api/rider/online', { online: true, x: 0, z: 0 }); await r2('/api/rider/online', { online: true, x: 0, z: 0 });
  const got = await Promise.all([r1, r2].map(r => r(`/api/orders/${o.id}/accept`, {})));
  assert.deepEqual(got.map(g => g.status).sort(), [200, 409]);
  const [win, lose] = got[0].status === 200 ? [r1, r2] : [r2, r1];
  assert.equal((await cust(`/api/orders/${o.id}/cancel`, {})).status, 409);
  assert.equal((await lose(`/api/orders/${o.id}/pickup`, {})).status, 403);
  const far = o.drop.stop, near = o.store.stop;
  await win('/api/rider/pos', { x: far[0], z: far[1] });
  assert.equal((await win(`/api/orders/${o.id}/pickup`, {})).status, 409);  // too far
  await win('/api/rider/pos', { x: near[0], z: near[1] });
  assert.equal((await win(`/api/orders/${o.id}/pickup`, {})).status, 425);  // still cooking
  const row = s.svc.view(s.svc.q.order.get(o.id)); row.readyAt = 0; s.svc.save(row, 'accepted');
  assert.equal((await win(`/api/orders/${o.id}/pickup`, {})).state, 'picked_up');
  assert.equal((await win(`/api/orders/${o.id}/deliver`, {})).status, 409);
  await win('/api/rider/pos', { x: far[0], z: far[1] });
  const d = await win(`/api/orders/${o.id}/deliver`, { condition: 97 });
  assert.equal(d.state, 'delivered'); assert.equal(d.pay.tip, 20);
  assert.equal((await win(`/api/orders/${o.id}/deliver`, {})).status, 409); // never paid twice
  const dash = await win('/api/rider');
  assert.equal(dash.today.n, 1); assert.equal(dash.today.total, d.pay.total); assert.equal(dash.all.total, d.pay.total);
  assert.equal((await cust(`/api/orders/${o.id}/rate`, { stars: 4 })).stars, 4);
  assert.equal((await win('/api/rider')).rating, 4);
});

test('a demo rider delivers when nobody is online', async t => {
  const t0 = Date.now(), s = await boot({ botAfter: 0, botSpeed: 200, clock: () => t0 + (Date.now() - t0) * 20 }); t.after(() => s.close());
  const c = await client(s); await c('/api/me', { name: 'Asha' });
  const o = await c('/api/orders', { store: 'minute', items: [{ id: 'minute-0', qty: 3 }], drop: { x: 0, z: 0 } });
  let st; for (let i = 0; i < 150 && st !== 'delivered'; i++) { await new Promise(r => setTimeout(r, 100)); st = (await c('/api/orders')).orders[0].state; }
  assert.equal(st, 'delivered');
});

test('bad input is refused', async t => {
  const s = await boot(); t.after(() => s.close());
  const c = await client(s); await c('/api/me', { name: 'A' });
  for (const b of [{ ...cart, store: '__proto__' }, { ...cart, items: [] }, { ...cart, items: [null] }, { ...cart, drop: null }, { ...cart, drop: { x: -4000, z: 0 } }]) assert.equal((await c('/api/orders', b)).status, 400, JSON.stringify(b));
  assert.equal((await fetch(`http://127.0.0.1:${s.port}/web/%2e%2e/package.json`)).status, 404);
  assert.equal((await fetch(`http://127.0.0.1:${s.port}/web/..%2fdata/phataphat.db`)).status, 404);
});

test('garage, weather pay and leaderboard', async t => {
  const s = await boot({ botAfter: 1e9 }); t.after(() => s.close());
  const [cust, r] = [await client(s), await client(s)];
  await cust('/api/me', { name: 'Asha' }); await r('/api/me', { name: 'Ravi' });
  const run = async (buyer, tip) => {
    const o = await buyer('/api/orders', { ...cart, tip }), [sx, sz] = o.store.stop, [dx, dz] = o.drop.stop, sky = { night: true, rain: true };
    await r('/api/rider/online', { online: true, x: sx, z: sz, sky }); await r(`/api/orders/${o.id}/accept`, {});
    const row = s.svc.view(s.svc.q.order.get(o.id)); row.readyAt = 0; s.svc.save(row, 'accepted');
    await r(`/api/orders/${o.id}/pickup`, {}); await r('/api/rider/pos', { x: dx, z: dz }); return r(`/api/orders/${o.id}/deliver`, { condition: 100 });
  };
  assert.equal((await r('/api/garage', { item: 'lamp' })).status, 409);            // broke
  const a = await run(cust, 100); assert.equal(a.pay.bonus.night + a.pay.bonus.rain, 20);
  const g = await r('/api/garage', { item: 'lamp' }); assert.equal(g.levels.lamp, 1); assert.equal(g.wallet, a.pay.total - 80);
  assert.equal((await r('/api/garage', { item: 'constructor' })).status, 400);
  await run(r, 500); assert.equal((await r('/api/ranks')).today.me, null, 'free rides never rank');
  const p = await r('/api/garage', { item: 'mirchi' }); assert.equal(p.paint, 'mirchi');
  const w = p.wallet; assert.equal((await r('/api/garage', { item: 'pearl' })).wallet, w); assert.equal((await r('/api/garage', { item: 'mirchi' })).wallet, w);
});

test('cheat checks', async t => {
  let now = Date.now(); const s = await boot({ botAfter: 1e12, cheatChecks: true, clock: () => now, tick: 1e6, limits: false }); t.after(() => s.close());
  const [cust, r] = [await client(s), await client(s)]; await cust('/api/me', { name: 'Asha' }); await r('/api/me', { name: 'Ravi' });
  const o = await cust('/api/orders', { ...cart, tip: 100 }), [sx, sz] = o.store.stop, [dx, dz] = o.drop.stop;
  await r('/api/rider/online', { online: true, x: sx, z: sz }); await r(`/api/orders/${o.id}/accept`, {}); now += 30000;
  await r('/api/rider/pos', { x: sx, z: sz }); assert.equal((await r(`/api/orders/${o.id}/pickup`, {})).state, 'picked_up');
  const jump = await r('/api/rider/pos', { x: dx, z: dz }); assert.equal(jump.status, 409); assert.ok(Math.hypot(jump.back.x - sx, jump.back.z - sz) < 1);
  await r('/api/rider/online', { online: false }); const re = await r('/api/rider/online', { online: true, x: dx, z: dz });
  assert.ok(Math.hypot(re.active.pos.x - sx, re.active.pos.z - sz) < 1, 'going offline is not a teleport');
  assert.equal((await r(`/api/orders/${o.id}/deliver`, { condition: 100 })).status, 409);
  const route = s.svc.nav.route([sx, sz], [dx, dz]); let d = 0;                          // an honest ride at full speed, one update a second
  const { along } = await import('../shared/nav.js');
  while (d < route.dist) { d = Math.min(route.dist, d + 15); now += 1000; const a = along(route.pts, d); assert.equal((await r('/api/rider/pos', { x: a.x, z: a.z })).status, 200); }
  const done = await r(`/api/orders/${o.id}/deliver`, { condition: 100 }); assert.equal(done.state, 'delivered');
  for (const name of ['  ', 'Sh1thead', 'Tiffin Tai', 'tiffin  tai!']) assert.equal((await r('/api/me', { name })).status, 400, name);
  for (const name of ['s h i t', 'Fuuuck', 'www.spam.com', '9876543210']) assert.equal((await r('/api/me', { name })).status, 400, name);
  for (const name of ['ऋतिक', 'Ritik 7', 'Zoë', 'Akshit', 'Harshita', 'Nazia', 'Brandi', 'MC Stan']) assert.equal((await r('/api/me', { name })).status, 200, name);
});

test('public server: headers, cookies, limits, hashed logins', async t => {
  const s = await boot({ proxyHeader: 'x-real-ip' }); t.after(() => s.close()); const u = `http://127.0.0.1:${s.port}`;
  const p = await fetch(u + '/ride', { headers: { 'x-forwarded-proto': 'https' } }); assert.match(p.headers.get('content-security-policy'), /script-src 'self' 'sha256-/); assert.match(p.headers.get('set-cookie'), /HttpOnly.*Secure/); assert.ok(p.headers.get('strict-transport-security'));
  assert.equal(s.svc.db.prepare('SELECT COUNT(*) n FROM users').get().n, 0);            // looking at a page stores nothing
  const c = await client(s); await c('/api/me'); assert.equal(s.svc.db.prepare('SELECT length(sid) n FROM users').get().n, 64);
  for (const x of ['/server/index.js', '/data/phataphat.db', '/package.json', '/vendor/three/package.json', '/web/../server/index.js', '/web/%2e%2e%2fserver/index.js']) assert.equal((await fetch(u + x)).status, 404, x);
  let last; for (let i = 0; i < 90; i++) last = (await c('/api/me')).status; assert.equal(last, 429);
  let made = 0; for (let i = 0; i < 50; i++) made += (await fetch(u + '/api/me', { headers: { 'x-real-ip': '9.9.9.9' } })).status === 200; assert.equal(made, 40);
  assert.equal((await fetch(u + '/api/me', { headers: { 'x-real-ip': '8.8.8.8' } })).status, 200);
});

test('shift: the server keeps the time and the score', async t => {
  let now = Date.now(); const s = await boot({ botAfter: 1e12, clock: () => now, tick: 1e6, limits: false, cheatChecks: false }); t.after(() => s.close());
  const [cust, r, x] = [await client(s), await client(s), await client(s)]; await cust('/api/me', { name: 'Asha' }); await r('/api/me', { name: 'Ravi' }); await x('/api/me', { name: 'Zoya' });
  const order = async (buyer = cust, tip = 100) => { const o = await buyer('/api/orders', { ...cart, tip }); assert.ok(o.id, o.error); now += 60000; return o; }, go = (c, p) => c('/api/rider/pos', { x: p[0], z: p[1] });
  const o1 = await order(), o2 = await order(), o3 = await order(r); let d = await r('/api/shift/start', { x: o1.store.stop[0], z: o1.store.stop[1], sky: {} }), id = d.shift.id; const t0 = now; assert.equal(d.shift.ends - now, 300000);
  const run = async o => { await go(r, o.store.stop); assert.equal((await r(`/api/orders/${o.id}/accept`, {})).status, 200); assert.equal((await r(`/api/orders/${o.id}/pickup`, {})).status, 200); await go(r, o.drop.stop); return r(`/api/orders/${o.id}/deliver`, { condition: 100 }); };
  const a = await run(o1); let q = (await r('/api/rider')).shift; assert.equal(q.n, 1); assert.equal(q.total, a.pay.total - 100, 'a friend’s tip does not score');
  await run(o3); assert.equal((await r('/api/rider')).shift.n, 1, 'your own order does not score');
  // three pauses, and only three; nothing moves while the clock is stopped
  for (let i = 0; i < 3; i++) { const p = await r('/api/shift/pause', {}); assert.ok(p.shift.pausedAt); assert.equal(p.shift.pauses, 2 - i); const was = s.svc.pos.get(s.svc.shiftOn(s.svc.q.shift.get(id).rider).rider).p.x; await go(r, [0, 0]); assert.equal(s.svc.pos.get(s.svc.q.shift.get(id).rider).p.x, was); assert.equal((await r(`/api/orders/${o2.id}/accept`, {})).status, 409); now += 20000; assert.equal((await r('/api/shift/resume', {})).shift.ends, t0 + 300000 + 20000 * (i + 1)); }
  assert.equal((await r('/api/shift/pause', {})).shift.pausedAt, null);
  // finishing early by asking politely does nothing while time is left; a delivery on board gets one more minute
  assert.ok((await r('/api/shift/finish', { id })).shift); assert.equal((await x('/api/shift/finish', { id, now: true })).status, 404, 'not your shift');
  await go(r, o2.store.stop); await r(`/api/orders/${o2.id}/accept`, {}); await r(`/api/orders/${o2.id}/pickup`, {}); await go(r, o2.drop.stop); now = t0 + 360000 + 30000; assert.ok((await r('/api/shift/finish', { id })).shift, 'the last bag may still arrive');
  assert.equal((await r(`/api/orders/${o2.id}/deliver`, { condition: 80 })).state, 'delivered'); const e = (await r('/api/shift/finish', { id, reds: 1 })).result; assert.equal(e.n, 2); assert.equal(e.condition, 90); assert.ok(e.isBest); assert.ok(e.total > a.pay.total - 100);
  assert.equal((await r('/api/shift/finish', { id })).result.total, e.total, 'asking again changes nothing'); const b = await r('/api/ranks'); assert.equal(b.today.me.total, e.total); assert.equal(b.all, undefined);
  const c = await x('/api/challenge/' + id); assert.deepEqual([c.name, c.total, c.title], ['Ravi', e.total, e.title]); assert.equal((await x('/api/challenge/nothinghere')).status, 404); s.svc.db.exec("UPDATE users SET hidden=1 WHERE name='Ravi'"); assert.equal((await x('/api/challenge/' + id)).status, 404, 'hidden riders are not shared');
  // time runs out before pickup: the order goes to somebody else and scores nothing
  const o4 = await order(); d = await x('/api/shift/start', { x: o4.store.stop[0], z: o4.store.stop[1] }); await x(`/api/orders/${o4.id}/accept`, {}); now = d.shift.ends + 1000; assert.equal((await x(`/api/orders/${o4.id}/pickup`, {})).status, 409); const z = (await x('/api/shift/finish', { id: d.shift.id })).result; assert.equal(z.total, 0); assert.equal((await x('/api/rider')).active, null); assert.equal((await x('/api/ranks')).today.me, null);
  // a rider who closes the game: the server finishes the shift by itself
  d = await x('/api/shift/start', { x: 0, z: 0 }); now += 310000; s.svc.tick(); assert.ok(s.svc.q.shift.get(d.shift.id).done);
});

test('shift: the first order is close, packed and short', async t => {
  const s = await boot({ demoOrders: true, tick: 1e6 }); t.after(() => s.close()); const city = s.svc.city;
  for (const m of city.marks) { const r = await client(s); await r('/api/me', { name: 'Ravi' }); const at = m.stop || m.at, d = await r('/api/shift/start', { x: at[0], z: at[1] }), o = d.offers.find(o => o.quick); assert.ok(o, m.name); assert.ok(o.readyAt <= Date.now() + 50); assert.ok(o.dist < 750, m.name + ' ' + o.dist); console.log(m.name, 'pickup', Math.round(o.pickupM), 'm, drop', o.dist, 'm'); }
});
test('held up: a real reason nearby gives a little time, once for each place', async t => {
  const s = await boot({ botAfter: 1e9 }); t.after(() => s.close()); const [cust, r1, r2] = [await client(s), await client(s), await client(s)]; await cust('/api/me', { name: 'Asha' }); await r1('/api/me', { name: 'Ravi' }); await r2('/api/me', { name: 'Zoya' });
  const o = await cust('/api/orders', cart), [x, z] = o.store.stop; await r1('/api/rider/online', { online: true, x, z }); const a = await r1(`/api/orders/${o.id}/accept`, {}), held = (who, b) => who(`/api/orders/${o.id}/held`, b); assert.equal(a.state, 'accepted');
  assert.equal((await held(r1, { why: 'constructor', x, z })).status, 400); assert.equal((await held(r1, { why: 'rally', x: x + 900, z })).status, 409); assert.notEqual((await held(r2, { why: 'rally', x, z })).status, 200);
  const b = await held(r1, { why: 'rally', x: x + 100, z }); assert.equal(b.promiseAt, a.promiseAt + 45000); assert.equal(b.held.why, 'rally'); assert.equal((await held(r1, { why: 'baraat', x, z })).promiseAt, a.promiseAt + 45000);
});
test('held up: every kind of street event that slows a rider is known to the server', async t => {
  for (const [why, sec] of Object.entries({ procession: 40, market: 30, quarrel: 30, cricket: 15 })) { const s = await boot({ botAfter: 1e9 }), cust = await client(s), r = await client(s); await cust('/api/me', { name: 'Asha' }); await r('/api/me', { name: 'Ravi' }); const o = await cust('/api/orders', cart), [x, z] = o.store.stop; await r('/api/rider/online', { online: true, x, z }); const a = await r(`/api/orders/${o.id}/accept`, {}), b = await r(`/api/orders/${o.id}/held`, { why, x, z }); s.close(); assert.equal(b.promiseAt - a.promiseAt, sec * 1000, why); }
});
test('held up: several places add up, but never past 90 seconds for one order', async t => {
  let skip = 0; const s = await boot({ botAfter: 1e9 }); t.after(() => s.close()); const real = s.svc.clock; s.svc.clock = () => real.call(s.svc) + skip; const cust = await client(s), r = await client(s); await cust('/api/me', { name: 'Asha' }); await r('/api/me', { name: 'Ravi' });
  const o = await cust('/api/orders', cart), [x, z] = o.store.stop; await r('/api/rider/online', { online: true, x, z }); const a = await r(`/api/orders/${o.id}/accept`, {}), held = async (why, dx) => (await r(`/api/orders/${o.id}/held`, { why, x: x + dx, z })).promiseAt - a.promiseAt;
  assert.equal(await held('baraat', 0), 40000); assert.equal(await held('market', 100), 40000); skip += 21000; assert.equal(await held('market', 10), 40000); assert.equal(await held('traffic', 100), 60000); skip += 21000; assert.equal(await held('rally', 200), 90000); skip += 21000; assert.equal(await held('works', 300), 90000);
});
