import { DatabaseSync } from 'node:sqlite';
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { nameProblem } from './names.js';
import { Nav, along } from '../shared/nav.js';
import { STORES, storeById } from '../shared/catalog.js';
import { bill, pay, nextMilestone, RATES } from '../shared/pricing.js';
import { UPGRADES, PAINTS, STOCK, tune } from '../shared/garage.js';
import { SHIFT, HOUSE_SHIFTS, shiftTitle } from '../shared/shift.js';

export class Oops extends Error { constructor(code, msg, extra) { super(msg); this.code = code; this.extra = extra; } }
const HELD = { works: 30, baraat: 40, rally: 45, festival: 40, procession: 40, market: 30, quarrel: 30, cricket: 15, traffic: 20 }; // seconds added when one of these is in the way
const REACH = 32;               // metres from the stop at which pickup and drop-off count
const SLACK = 60, BURST = 15;   // cheat check: metres of free movement, and seconds of travel a laggy connection may deliver at once
const SHORTEST = 200;           // metres; stops endless hand-overs next door
const sidHash = s => createHash('sha256').update(s).digest('hex');
const pick = a => a[Math.floor(Math.random() * a.length)];
const num = (v, lo, hi) => { v = Number(v); if (!Number.isFinite(v)) throw new Oops(400, 'Expected a number'); return Math.max(lo, Math.min(hi, v)); };
const text = (v, max) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, max);
const PEOPLE = ['Aarohi', 'Kabir', 'Meher', 'Farhan', 'Tanvi', 'Joaquim', 'Nikhil', 'Zoya', 'Sanika', 'Dev', 'Rukhsar', 'Omkar', 'Leela', 'Glenn', 'Pooja', 'Ishaan'];
const NOTES = ['Gate on the left, ring once', 'Dog is friendly, mostly', 'Leave it with the watchman', 'Third floor, lift is moody', 'Call when you reach', 'Blue gate next to the banyan', 'Please don’t tilt the bag', ''];
const BOT_NAMES = ['Raju', 'Salim', 'Vinod', 'Sunita', 'Bala'];

export class Service {
  constructor({ city, db, botAfter = 15000, botAfterHuman = 120000, staleAfter = 180000, botSpeed = 11, demoOrders = true, tick = 500, cheatChecks = true, clock = Date.now }) {
    Object.assign(this, { cheatChecks, clock, city, botAfter, botAfterHuman, staleAfter, botSpeed, demoOrders });
    this.nav = new Nav(city);
    this.db = new DatabaseSync(db);
    this.db.exec(`PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, sid TEXT UNIQUE, name TEXT, created INTEGER);
      CREATE TABLE IF NOT EXISTS orders(id TEXT PRIMARY KEY, customer TEXT, rider TEXT, state TEXT NOT NULL, demo INTEGER NOT NULL, created INTEGER NOT NULL, done INTEGER, doc TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS garage(rider TEXT, item TEXT, level INTEGER, price INTEGER NOT NULL, at INTEGER, PRIMARY KEY(rider, item, level));
      CREATE TABLE IF NOT EXISTS paint(rider TEXT PRIMARY KEY, id TEXT);
      CREATE TABLE IF NOT EXISTS shifts(id TEXT PRIMARY KEY, rider TEXT NOT NULL, started INTEGER NOT NULL, ends INTEGER NOT NULL, done INTEGER, n INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0, doc TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS s_rider ON shifts(rider, done); CREATE INDEX IF NOT EXISTS s_done ON shifts(done);
      CREATE INDEX IF NOT EXISTS o_state ON orders(state); CREATE INDEX IF NOT EXISTS o_rider ON orders(rider, state); CREATE INDEX IF NOT EXISTS o_cust ON orders(customer, created);`);
    if (!this.db.prepare('PRAGMA table_info(users)').all().some(c => c.name === 'hidden')) this.db.exec('ALTER TABLE users ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0');
    // Only a hash of each login cookie is stored, so a leaked database can't be used to sign in.
    for (const u of this.db.prepare('SELECT id, sid FROM users WHERE length(sid) < 64').all()) this.db.prepare('UPDATE users SET sid=? WHERE id=?').run(sidHash(u.sid), u.id);
    this.db.prepare("DELETE FROM users WHERE name='' AND created < ? AND id NOT IN (SELECT rider FROM orders WHERE rider IS NOT NULL)").run(this.clock() - 7 * 864e5);
    const q = s => this.db.prepare(s);
    this.q = {
      bySid: q('SELECT id,name FROM users WHERE sid=?'), addUser: q('INSERT INTO users(id,sid,name,created) VALUES(?,?,?,?)'), rename: q('UPDATE users SET name=? WHERE id=?'),
      order: q('SELECT * FROM orders WHERE id=?'), add: q('INSERT INTO orders VALUES(?,?,?,?,?,?,?,?)'),
      // The state check makes "two riders tap accept at once" safe: only one UPDATE matches.
      move: q('UPDATE orders SET state=?, rider=?, done=?, doc=? WHERE id=? AND state=?'),
      open: q("SELECT * FROM orders WHERE state='placed' ORDER BY demo, created"), running: q("SELECT * FROM orders WHERE state IN ('accepted','picked_up')"),
      mine: q('SELECT * FROM orders WHERE customer=? ORDER BY created DESC LIMIT 30'),
      active: q("SELECT * FROM orders WHERE rider=? AND state IN ('accepted','picked_up') LIMIT 1"),
      history: q("SELECT * FROM orders WHERE rider=? AND state='delivered' ORDER BY done DESC LIMIT 40"),
      paid: q("SELECT done, doc->'$.pay' pay FROM orders WHERE rider=? AND state='delivered' AND done>=?"),
      today: q("SELECT COUNT(*) n FROM orders WHERE rider=? AND state='delivered' AND done>=?"),
      allTime: q("SELECT COUNT(*) n, COALESCE(SUM(doc->>'$.pay.total'),0) total FROM orders WHERE rider=? AND state='delivered'"),
      rating: q("SELECT AVG(doc->>'$.stars') r FROM orders WHERE rider=? AND state='delivered' AND doc->>'$.stars' IS NOT NULL"),
      bought: q('SELECT item, level, price FROM garage WHERE rider=?'), buy: q('INSERT INTO garage VALUES(?,?,?,?,?)'),
      paint: q('SELECT id FROM paint WHERE rider=?'), setPaint: q('INSERT INTO paint VALUES(?,?) ON CONFLICT(rider) DO UPDATE SET id=excluded.id'),
      // Each rider's best single shift. SQLite takes the other columns from the row that holds the MAX.
      ranks: q('SELECT u.id, u.name, s.n, MAX(s.total) total FROM shifts s JOIN users u ON u.id=s.rider WHERE u.hidden=0 AND s.done>=? AND s.total>0 GROUP BY u.id ORDER BY total DESC, s.done'),
      shiftNew: q('INSERT INTO shifts(id,rider,started,ends,doc) VALUES(?,?,?,?,?)'), shift: q('SELECT * FROM shifts WHERE id=?'), shiftOn: q('SELECT * FROM shifts WHERE rider=? AND done IS NULL ORDER BY started DESC LIMIT 1'),
      shiftSave: q('UPDATE shifts SET ends=?, done=?, n=?, total=?, doc=? WHERE id=? AND done IS NULL'), shiftsLive: q('SELECT * FROM shifts WHERE done IS NULL'),
      shiftBest: q('SELECT MAX(total) best FROM shifts WHERE rider=? AND done IS NOT NULL AND id<>?'), shiftWho: q('SELECT s.total, s.n, s.doc, u.name, u.hidden FROM shifts s JOIN users u ON u.id=s.rider WHERE s.id=? AND s.done IS NOT NULL'),
      drop: q("DELETE FROM orders WHERE demo=1 AND state='placed'"), del: q('DELETE FROM orders WHERE id=? AND state=?'),
    };
    this.q.drop.run();
    this.subs = new Map(); this.pos = new Map(); this.online = new Map(); this.sky = new Map(); this.budget = new Map(); this.boardAt = 0; this.bots = new Map();
    for (const o of this.q.running.all()) if (o.rider?.startsWith('bot:')) this.startBot(this.view(o));
    this.timer = setInterval(() => { try { this.tick(); } catch (e) { console.error(e); } }, tick);
  }
  close() { clearInterval(this.timer); clearTimeout(this.boardTimer); for (const s of this.subs.values()) for (const r of s) r.end(); this.db.close(); }

  // ---- people and live events ----
  userBySid(sid) { return this.q.bySid.get(sidHash(sid)); }
  createUser(sid) { const u = { id: randomUUID(), name: '' }; this.q.addUser.run(u.id, sidHash(sid), '', this.clock()); return u; }
  subscribe(id, res) {
    if (!this.subs.has(id)) this.subs.set(id, new Set());
    this.subs.get(id).add(res);
    const beat = setInterval(() => res.write(': \n\n'), 20000);
    res.on('close', () => { clearInterval(beat); const s = this.subs.get(id); s?.delete(res); if (!s?.size) this.subs.delete(id); });
  }
  emit(id, type, data) { for (const r of this.subs.get(id) || []) r.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`); }
  // With many riders online the board changes constantly, so tell them at most every 0.7 s.
  board() {
    if (this.boardTimer) return;
    this.boardTimer = setTimeout(() => { this.boardTimer = null; this.boardAt = Date.now(); for (const id of this.online.keys()) this.emit(id, 'board', {}); }, Math.max(0, 700 - (Date.now() - this.boardAt)));
  }

  view(row) { return row && { ...JSON.parse(row.doc), id: row.id, state: row.state, demo: !!row.demo, created: row.created, done: row.done, customerId: row.customer, riderId: row.rider }; }
  pub(o) { const { customerId, riderId, at, ...x } = o; return { ...x, pos: this.pos.get(riderId)?.p || at?.p || null }; }
  save(o, from) {
    const { id, state, demo, created, done, customerId, riderId, pos, ...doc } = o;
    if (!this.q.move.run(state, riderId ?? null, done ?? null, JSON.stringify(doc), id, from).changes) throw new Oops(409, 'Someone else got there first');
    if (customerId) this.emit(customerId, 'order', this.pub(o));
    if (riderId && riderId !== customerId) this.emit(riderId, 'order', this.pub(o));
    if (from !== state && (from === 'placed' || state === 'placed')) this.board();
    return o;
  }
  dayStart() { const d = new Date(this.clock()); d.setHours(0, 0, 0, 0); return d.getTime(); }

  // ---- reads ----
  get(u, p) {
    if (p === '/api/me') return { name: u.name, drops: this.city.drops.map((d, i) => ({ i, ...d })) };
    if (p === '/api/catalog') return { stores: STORES.map((s, i) => ({ ...s, ...this.city.stores[i] })) };
    if (p === '/api/orders') return { orders: this.q.mine.all(u.id).map(o => this.pub(this.view(o))) };
    if (p === '/api/garage') return this.garage(u.id);
    if (p === '/api/ranks') return this.ranks(u.id);
    if (p === '/api/rider') return this.dashboard(u);
    const c = /^\/api\/challenge\/([\w-]{8,24})$/.exec(p); if (c) { const r = this.q.shiftWho.get(c[1]); if (!r || r.hidden || !r.total) throw new Oops(404, 'That challenge is gone'); return { id: c[1], name: r.name, total: r.total, n: r.n, title: JSON.parse(r.doc).title }; }
    throw new Oops(404, 'Not found');
  }
  garage(id) {
    const rows = this.q.bought.all(id), levels = { ...STOCK }, paints = ['pearl'];
    for (const r of rows) if (r.item in levels) levels[r.item] = Math.max(levels[r.item], r.level); else paints.push(r.item);
    return { wallet: this.q.allTime.get(id).total - rows.reduce((s, r) => s + r.price, 0), levels, paints, paint: this.q.paint.get(id)?.id || 'pearl' };
  }
  buy(id, item) {
    const g = this.garage(id), up = UPGRADES.find(x => x.id === item), paint = PAINTS.find(x => x.id === item);
    if (!up && !paint) throw new Oops(400, 'We don’t stock that');
    if (paint && g.paints.includes(item)) { this.q.setPaint.run(id, item); return this.garage(id); }
    const level = up ? g.levels[item] + 1 : 1, price = up ? up.prices[level - 1] : paint.price;
    if (price === undefined) throw new Oops(409, 'That is already as good as it gets');
    if (g.wallet < price) throw new Oops(409, `You need ₹${price - g.wallet} more`);
    this.q.buy.run(id, item, level, price, this.clock()); if (paint) this.q.setPaint.run(id, item);
    return this.garage(id);
  }
  rankRows(since) { const c = this.rankCache ??= new Map(), h = c.get(since); if (h && Date.now() - h.t < 3000) return h.rows; if (c.size > 12) c.clear(); const rows = this.q.ranks.all(since); c.set(since, { t: Date.now(), rows }); return rows; }
  ranks(id) {
    const day = this.dayStart(), w = new Date(day); w.setDate(w.getDate() - 6);
    const board = (since, k) => {
      const all = [...this.rankRows(since).map(r => ({ name: r.name || 'Rider', n: r.n, total: r.total, me: r.id === id })), ...HOUSE_SHIFTS.map(([name, t]) => ({ name, total: Math.round(t * k), house: true }))].sort((a, b) => b.total - a.total);
      all.forEach((r, i) => { r.rank = i + 1; }); const me = all.find(r => r.me), top = all.slice(0, 15);
      return { top: me && !top.includes(me) ? [...top, me] : top, ahead: me ? all[me.rank - 2] || null : all.at(-1), me: me || null };
    };
    return { today: board(day, 1), week: board(w.getTime(), 1.4) };
  }
  offers(id) {
    const here = this.pos.get(id)?.p, sky = this.sky.get(id);
    const crow = o => here ? Math.hypot(o.store.stop[0] - here.x, o.store.stop[1] - here.z) : 0;
    return this.q.open.all().map(r => this.view(r)).sort((a, b) => a.demo - b.demo || crow(a) - crow(b)).slice(0, 8).map(o => {
      const pickupM = here ? this.nav.route([here.x, here.z], o.store.stop)?.dist ?? 0 : 0;
      return { ...this.pub(o), pickupM, estimate: pay({ pickupM, dropM: o.dist, tip: o.bill.tip, sky }) };
    }).sort((a, b) => a.demo - b.demo || a.pickupM - b.pickupM);
  }
  dashboard(u) {
    const history = this.q.history.all(u.id).map(o => this.pub(this.view(o)));
    const day = this.dayStart(), sum = { base: 0, distance: 0, gross: 0, commission: 0, incentives: 0, tip: 0, total: 0 };
    const start = new Date(day); start.setDate(start.getDate() - 6);
    const paid = this.q.paid.all(u.id, start.getTime()).map(r => ({ done: r.done, pay: JSON.parse(r.pay) }));
    for (const o of paid) if (o.done >= day) for (const k in sum) sum[k] += o.pay[k];
    const week = Array.from({ length: 7 }, (_, i) => { const a = new Date(day); a.setDate(a.getDate() - 6 + i); const b = new Date(a); b.setDate(b.getDate() + 1);
      const h = paid.filter(o => o.done >= a.getTime() && o.done < b.getTime()); return { day: a.getTime(), n: h.length, total: h.reduce((s, o) => s + o.pay.total, 0) }; });
    const active = this.view(this.q.active.get(u.id)), n = this.q.today.get(u.id, day).n, on = this.shiftOn(u.id);
    return { name: u.name, online: this.online.has(u.id), offers: this.offers(u.id), active: active ? this.pub(active) : null, history,
      today: { n, ...sum }, week, all: this.q.allTime.get(u.id), rating: this.q.rating.get(u.id).r, next: nextMilestone(on ? on.n : n), counted: on ? on.n : n, shift: on ? this.shiftPub(on) : null, garage: this.garage(u.id), rates: RATES.rider };
  }

  // ---- writes ----
  post(u, p, b) {
    if (p === '/api/me') { const name = text(b.name, 24); const bad = nameProblem(name); if (bad) throw new Oops(400, bad); this.q.rename.run(name, u.id); return { name }; }
    if (p === '/api/garage') return this.buy(u.id, String(b.item));
    if (p === '/api/quote') return this.quote(b);
    if (p === '/api/orders') return this.place(u, b);
    if (p === '/api/rider/online') {
      const on = this.shiftOn(u.id); if (on) this.shiftEnd(on);
      if (b.online) { this.arrive(u.id, b); this.setSky(u.id, b.sky); this.online.set(u.id, this.clock()); if (this.demoOrders) this.stock(u.id); this.board(); }
      else { this.online.delete(u.id); }
      return this.dashboard(u);
    }
    if (p === '/api/rider/pos') { this.setSky(u.id, b.sky); this.online.set(u.id, this.clock()); this.travel(u.id, b); return; }
    if (p === '/api/shift/start') return this.shiftStart(u, b);
    const w = /^\/api\/shift\/(pause|resume|finish)$/.exec(p); if (w) return this.shiftStep(u, w[1], b);
    const m = /^\/api\/orders\/([\w-]+)\/(accept|pickup|deliver|release|cancel|rate|held)$/.exec(p);
    if (!m) throw new Oops(404, 'Not found');
    const o = this.view(this.q.order.get(m[1]));
    if (!o) throw new Oops(404, 'That order is gone');
    return this.pub(this[m[2]](u, o, b));
  }

  resolveDrop(d) {
    if (d && Number.isInteger(d.i) && this.city.drops[d.i]) return { ...this.city.drops[d.i] };
    const s = this.nav.snap(num(d?.x, -5000, 5000), num(d?.z, -5000, 5000));
    if (!s || s.d > 120) throw new Oops(400, 'We can’t reach that spot. Drop the pin closer to a street.');
    const a = this.nav.at(s.edge, s.s), side = (d.x - s.x) * -a.dz + (d.z - s.z) * a.dx >= 0 ? 1 : -1, off = s.edge.w / 2 + .9;
    const near = this.city.marks.reduce((x, m) => Math.hypot(m.at[0] - s.x, m.at[1] - s.z) < Math.hypot(x.at[0] - s.x, x.at[1] - s.z) ? m : x);
    return { stop: [s.x, s.z], door: [s.x - a.dz * off * side, s.z + a.dx * off * side], street: s.edge.name || 'Side street', area: near.name };
  }
  quote(b) {
    const st = Object.hasOwn(storeById, b.store) ? storeById[b.store] : null;
    if (!st) throw new Oops(400, 'Unknown store');
    if (!Array.isArray(b.items) || !b.items.length) throw new Oops(400, 'Your bag is empty');
    const items = b.items.slice(0, 30).map(x => { const it = st.items.find(i => i.id === x?.id); if (!it) throw new Oops(400, 'That item is not on the menu'); return { name: it.name, price: it.price, veg: it.veg, qty: Math.floor(num(x.qty, 1, 20)) }; });
    const at = this.city.stores[st.index], drop = this.resolveDrop(b.drop), r = this.nav.route(at.stop, drop.stop);
    if (!r) throw new Oops(400, 'We can’t reach that address');
    if (r.dist < SHORTEST) throw new Oops(400, `${st.name} is a short walk from there. Pick a shop further away.`);
    const cost = bill(items.reduce((s, i) => s + i.price * i.qty, 0), r.dist, Math.round(num(b.tip ?? 0, 0, 100)));
    if (cost.subtotal < RATES.customer.minOrder) throw new Oops(400, `Add items worth ₹${RATES.customer.minOrder - cost.subtotal} more to order`);
    return { store: { id: st.id, name: st.name, hi: st.hi, kind: st.kind, color: st.color, ink: st.ink, ...at }, items, drop, dist: Math.round(r.dist), bill: cost, etaS: Math.round(60 + (600 + r.dist) / 7) };
  }
  place(u, b, demo = false, quick = false) {
    const q = this.quote(b), now = this.clock(), id = randomUUID();
    if (!demo) {
      if (!u.name) throw new Oops(400, 'Tell us your name first');
      if (this.q.mine.all(u.id).filter(o => ['placed', 'accepted', 'picked_up'].includes(o.state)).length >= 3) throw new Oops(429, 'You already have three orders on the way');
    }
    const doc = { ...q, code: 'P' + id.slice(0, 4).toUpperCase(), customer: demo ? pick(PEOPLE) : u.name, note: demo ? pick(NOTES) : text(b.note, 90),
      readyAt: now + (quick ? 0 : storeById[q.store.id].prep * 1000), promiseAt: now + q.etaS * 1000, times: { placed: now }, payment: 'Play money' };
    if (quick) doc.quick = true; if (demo) doc.expires = now + 80000 + Math.random() * 60000;
    this.q.add.run(id, demo ? null : u.id, null, 'placed', +demo, now, null, JSON.stringify(doc));
    this.board();
    return this.pub(this.view(this.q.order.get(id)));
  }
  own(u, o, state) {
    if (o.riderId !== u.id) throw new Oops(403, 'This is not your delivery');
    if (o.state !== state) throw new Oops(409, 'That step is already done');
  }
  near(id, [x, z], what) {
    const p = this.pos.get(id)?.p;
    if (!p || Math.hypot(p.x - x, p.z - z) > REACH) throw new Oops(409, `Get closer to ${what} first`);
  }
  accept(u, o) {
    if (o.state !== 'placed') throw new Oops(409, 'Another rider took this one');
    if (this.q.active.get(u.id)) throw new Oops(409, 'Finish your current delivery first');
    if (!this.online.has(u.id) && !u.bot) throw new Oops(409, 'Start riding first, then accept');
    const p = this.pos.get(u.id)?.p, now = this.clock();
    if (!p) throw new Oops(409, 'Start riding first, then accept');
    const shift = !u.bot && this.shiftOn(u.id); if (shift) { if (shift.pausedAt) throw new Oops(409, 'Your shift is paused'); if (now >= shift.ends) throw new Oops(409, 'Time is up for this shift'); o.shift = shift.id; } else delete o.shift;
    o.pickupM = Math.round(this.nav.route([p.x, p.z], o.store.stop)?.dist ?? 0);
    o.rider = { name: u.name || 'Your rider', bot: !!u.bot }; o.sky = this.sky.get(u.id) || {};
    o.times.accepted = now; o.promiseAt = now + Math.round(57 + (o.pickupM + o.dist) / (o.sky?.rain ? 5.5 : 6.5)) * 1000;
    o.riderId = u.id; o.state = 'accepted'; o.at = { p, t: now }; delete o.expires;
    return this.save(o, 'placed');
  }
  pickup(u, o) {
    this.own(u, o, 'accepted'); this.near(u.id, o.store.stop, o.store.name);
    this.legTime(u, o, o.store.stop); { const on = this.counts(o); if (on && this.clock() > on.ends) throw new Oops(409, 'Time is up for this shift'); }
    if (this.clock() < o.readyAt) throw new Oops(425, 'Still being packed');
    o.times.picked_up = this.clock(); o.at = { p: this.pos.get(u.id).p, t: this.clock() }; o.state = 'picked_up';
    return this.save(o, 'accepted');
  }
  deliver(u, o, b) {
    this.own(u, o, 'picked_up'); this.near(u.id, o.drop.stop, 'the customer'); this.legTime(u, o, o.drop.stop);
    const now = this.clock(), on = this.counts(o), nth = (on ? on.n : this.q.today.get(u.id, this.dayStart()).n) + 1;
    o.condition = Math.round(num(b.condition ?? 100, 0, 100)); o.onTime = now <= o.promiseAt;
    if (o.demo) { o.stars = Math.max(1, 5 - (o.onTime ? 0 : 1) - (o.condition < 85 ? 1 : 0) - (o.condition < 55 ? 1 : 0)); o.bill.tip = o.stars === 5 ? pick([10, 15, 20, 30]) : o.stars === 4 ? pick([0, 0, 10]) : 0; }
    o.pay = pay({ pickupM: o.pickupM, dropM: o.dist, tip: o.bill.tip, onTime: o.onTime, condition: o.condition, nth, sky: o.sky });
    o.times.delivered = o.done = now; o.state = 'delivered';
    this.save(o, 'picked_up');
    // Your own orders never score, and tips from real customers don't either, or friends could tip each other to the top.
    if (on && o.customerId !== u.id && now <= on.ends + SHIFT.grace + 2000) { const tip = o.demo ? o.pay.tip : 0; on.n++; on.total += o.pay.total - (o.pay.tip - tip); on.tip = Math.max(on.tip, tip); on.cond += o.condition; on.onTime += +o.onTime; this.shiftSave(on); }
    return o;
  }
  /** Held up on the way: a little more time, decided here. Once for each place, three times and 90 seconds at most for one order. */
  held(u, o, b) {
    this.own(u, o, o.state === 'picked_up' ? 'picked_up' : 'accepted'); if (!Object.hasOwn(HELD, b.why)) throw new Oops(400, 'Unknown reason'); this.near2(u.id, b);
    const l = o.holds ||= [], now = this.clock(), x = Math.round(num(b.x, -9999, 9999)), z = Math.round(num(b.z, -9999, 9999)), s = Math.min(HELD[b.why], 90 - l.reduce((t, q) => t + q.s, 0)); if (l.length >= 3 || s <= 0 || l.some(q => now - q.t < 20000 || Math.hypot(q.x - x, q.z - z) < 40)) return o;
    l.push({ x, z, s, t: now }); o.held = { why: b.why, s }; o.promiseAt += s * 1000; return this.save(o, o.state);
  }
  near2(id, b) { const p = this.pos.get(id)?.p; if (!p || Math.hypot(p.x - num(b.x, -9999, 9999), p.z - num(b.z, -9999, 9999)) > 600) throw new Oops(409, 'That is too far away to hold you up'); }
  release(u, o) {
    this.own(u, o, 'accepted');
    this.unassign(o); return o;
  }
  unassign(o) { const rider = o.riderId; o.riderId = null; o.state = 'placed'; delete o.rider; delete o.held; delete o.holds; delete o.sky; delete o.at; delete o.pickupM; delete o.times.accepted; o.times.reopened = this.clock(); if (o.demo) o.expires = this.clock() + 60000; this.save(o, 'accepted'); this.emit(rider, 'order', this.pub(o)); }
  cancel(u, o) {
    if (o.customerId !== u.id) throw new Oops(403, 'This is not your order');
    if (o.state !== 'placed') throw new Oops(409, 'A rider is already on it, so it can’t be cancelled');
    o.state = 'cancelled'; o.done = this.clock(); return this.save(o, 'placed');
  }
  rate(u, o, b) {
    if (o.customerId !== u.id) throw new Oops(403, 'This is not your order');
    if (o.state !== 'delivered' || o.stars) throw new Oops(409, 'This order can’t be rated');
    o.stars = Math.round(num(b.stars, 1, 5)); return this.save(o, 'delivered');
  }
  // ---- shifts: timed and added up here, so a score can't be made up ----
  shiftView(r) { return r && { ...JSON.parse(r.doc), id: r.id, rider: r.rider, started: r.started, ends: r.ends, done: r.done, n: r.n, total: r.total }; }
  shiftOn(id) { return this.shiftView(this.q.shiftOn.get(id)); }
  shiftSave(s) { const { id, rider, started, ends, done, n, total, ...doc } = s; this.q.shiftSave.run(ends, done ?? null, n, total, JSON.stringify(doc), id); return s; }
  shiftPub(s) { return { id: s.id, ends: s.ends, pausedAt: s.pausedAt || null, pauses: SHIFT.pauses - s.paused, n: s.n, total: s.total }; }
  counts(o) { const s = o.shift && this.shiftOn(o.riderId); return s && s.id === o.shift ? s : null; }
  shiftStart(u, b) {
    if (!u.name) throw new Oops(400, 'Tell us your name first');
    const old = this.shiftOn(u.id); if (old) this.shiftEnd(old); const a = this.view(this.q.active.get(u.id)); if (a) this.strand(a);
    this.arrive(u.id, b); this.setSky(u.id, b.sky); const now = this.clock(); this.online.set(u.id, now); if (this.demoOrders) { this.easy(u.id); this.stock(u.id); }
    this.q.shiftNew.run(randomBytes(9).toString('base64url'), u.id, now, now + SHIFT.length, JSON.stringify({ tip: 0, cond: 0, onTime: 0, paused: 0, sky: this.sky.get(u.id) || {} }));
    this.board(); return this.dashboard(u);
  }
  shiftStep(u, what, b) {
    if (what === 'finish') {
      const s = this.shiftView(this.q.shift.get(String(b.id))); if (!s || s.rider !== u.id) throw new Oops(404, 'That shift is gone');
      const k = x => Math.floor(num(b[x] ?? 0, 0, 99)), stats = { reds: k('reds'), spills: k('spills'), falls: k('falls') };
      if (!s.done) { if (!b.now && this.running(s)) return { shift: this.shiftPub(s) }; this.shiftEnd(s, stats); }
      return { result: this.shiftResult(s) };
    }
    const s = this.shiftOn(u.id), now = this.clock(); if (!s) throw new Oops(409, 'That shift is over');
    if (what === 'pause' && !s.pausedAt && s.paused < SHIFT.pauses && now < s.ends) { s.pausedAt = now; s.paused++; this.shiftSave(s); }
    if (what === 'resume' && s.pausedAt) this.unpause(s);
    return { shift: this.shiftPub(s) };
  }
  /** The clock starts again: everything that was waiting is moved on by as long as the pause lasted. */
  unpause(s) {
    const now = this.clock(), gone = now - s.pausedAt; s.ends += gone; s.pausedAt = null; this.shiftSave(s); const p = this.pos.get(s.rider); if (p) p.t = now;
    const o = this.view(this.q.active.get(s.rider)); if (o?.demo && o.shift === s.id) { o.promiseAt += gone; o.readyAt += gone; if (o.at) o.at.t += gone; this.save(o, o.state); }
  }
  /** Time left, or the last delivery is still on its way and allowed to finish. */
  running(s) { const now = this.clock(); if (s.pausedAt) return now - s.pausedAt < SHIFT.longest; if (now < s.ends) return true; const o = this.view(this.q.active.get(s.rider)); return !!o && o.shift === s.id && o.state === 'picked_up' && now < s.ends + SHIFT.grace; }
  shiftEnd(s, stats = {}) {
    s.pausedAt = null; s.done = this.clock(); s.condition = s.n ? Math.round(s.cond / s.n) : null; Object.assign(s, stats); s.title = shiftTitle(s); this.shiftSave(s); this.rankCache?.clear();
    const o = this.view(this.q.active.get(s.rider)); if (o?.shift === s.id) this.strand(o); return s;
  }
  shiftResult(s) { const best = this.q.shiftBest.get(s.rider, s.id).best || 0, day = this.ranks(s.rider).today; return { id: s.id, total: s.total, n: s.n, tip: s.tip, condition: s.condition, onTime: s.onTime, title: s.title, best, isBest: s.total > best, rank: day.me?.rank || null, dayBest: day.me?.total === s.total }; }
  /** A rider leaves an order behind: a demo order simply goes, a real customer gets another rider from where it was. */
  strand(o) {
    const gone = o.riderId, now = this.clock(); if (o.demo) { this.q.del.run(o.id, o.state); this.emit(gone, 'order', { ...this.pub(o), state: 'cancelled' }); return; }
    o.riderId = 'bot:' + randomUUID(); o.rider = { name: pick(BOT_NAMES), bot: true }; delete o.shift;
    const p = this.pos.get(gone)?.p; if (p) this.pos.set(o.riderId, { p, t: now });
    this.save(o, o.state); this.emit(gone, 'order', { ...this.pub(o), state: 'cancelled' }); this.startBot(o);
  }
  /** The first order of a shift: a shop close by, already packed, and a short ride to the door. */
  easy(id) {
    const here = this.pos.get(id)?.p; if (!here) return;
    const shops = STORES.map((s, i) => [s, i, Math.hypot(this.city.stores[i].stop[0] - here.x, this.city.stores[i].stop[1] - here.z)]).sort((a, b) => a[2] - b[2]).slice(0, 4).map(([s, i]) => [s, i, this.nav.route([here.x, here.z], this.city.stores[i].stop)?.dist ?? 1e9]).sort((a, b) => a[2] - b[2]);
    const [s, si] = shops[0], from = this.city.stores[si].stop; if (this.q.open.all().some(r => { const o = JSON.parse(r.doc); return r.demo && o.quick && o.store.id === s.id && o.expires > this.clock() + 45000; })) return;
    const drops = this.city.drops.map((d, i) => [i, Math.hypot(d.stop[0] - from[0], d.stop[1] - from[1])]).filter(d => d[1] > 150 && d[1] < 600).sort((a, b) => a[1] - b[1]).slice(0, 8).map(([i]) => [i, this.nav.route(from, this.city.drops[i].stop)?.dist ?? 1e9]).filter(d => d[1] >= SHORTEST + 10).sort((a, b) => a[1] - b[1]);
    const it = [...s.items].sort((a, b) => b.price - a.price)[0]; if (drops.length) this.place(null, { store: s.id, items: [{ id: it.id, qty: Math.ceil(RATES.customer.minOrder / it.price) }], drop: { i: pick(drops.slice(0, 2))[0] } }, true, true);
  }
  setSky(id, s) { if (s && typeof s === 'object') this.sky.set(id, { night: !!s.night, rain: !!s.rain }); }
  // ---- cheat checks ----
  topSpeed(id) { return tune(this.garage(id).levels).top * 1.12; }
  /** Going online. With an order in the bag you carry on from where you were, not from a new start point. */
  arrive(id, b) {
    const a = this.view(this.q.active.get(id)), was = this.pos.get(id) || a?.at;
    this.setPos(id, a && was && this.cheatChecks ? was.p : b); this.budget.set(id, { m: SLACK, v: this.topSpeed(id) });
  }
  /** Moving. Each second on the clock earns as many metres as the scooter could really cover. */
  travel(id, b) {
    const was = this.pos.get(id) || this.view(this.q.active.get(id))?.at;
    if (was && this.shiftOn(id)?.pausedAt) { this.pos.set(id, { p: was.p, t: this.clock() }); return; } // parked while the clock is stopped
    if (!was || !this.cheatChecks) return this.setPos(id, b);
    const v = this.topSpeed(id), k = this.budget.get(id) || { m: SLACK }, to = { x: num(b.x, -5000, 5000), z: num(b.z, -5000, 5000) }, d = Math.hypot(to.x - was.p.x, to.z - was.p.z);
    k.m = Math.min(SLACK + v * BURST, k.m + v * Math.max(0, this.clock() - was.t) / 1000); this.budget.set(id, k);
    if (d > k.m) { this.pos.set(id, { p: was.p, t: this.clock() }); throw new Oops(409, 'Lost you for a moment. Carry on from here', { back: was.p }); }
    k.m -= d; this.setPos(id, b);
  }
  /** Even flat out in a straight line, this leg takes a certain time. */
  legTime(u, o, [x, z]) {
    if (!this.cheatChecks || u.bot || !o.at) return;
    const d = Math.hypot(o.at.p.x - x, o.at.p.z - z) - REACH;
    if (this.clock() - o.at.t < d / this.topSpeed(u.id) * 1000) throw new Oops(409, 'That was quicker than the scooter can go');
  }
  setPos(id, b) {
    const p = { x: num(b.x, -5000, 5000), z: num(b.z, -5000, 5000), h: num(b.h ?? 0, -1e4, 1e4), v: num(b.v ?? 0, 0, 60) };
    this.pos.set(id, { p, t: this.clock() });
    const a = this.q.active.get(id);
    if (a?.customer) this.emit(a.customer, 'pos', { id: a.id, ...p });
  }

  // ---- the city keeps moving ----
  stock(riderId) {
    const here = this.pos.get(riderId)?.p; if (!here) return;
    const all = this.q.open.all().filter(o => o.demo); if (all.length >= 80) return;
    let open = all.map(r => JSON.parse(r.doc).store.stop).filter(s => Math.hypot(s[0] - here.x, s[1] - here.z) < 1300).length;
    for (let tries = 0; open < 4 && tries < 12; tries++) {
      const near = STORES.map((s, i) => [s, Math.hypot(this.city.stores[i].stop[0] - here.x, this.city.stores[i].stop[1] - here.z), i]).sort((a, b) => a[1] - b[1]).slice(0, 6);
      const [s, , si] = pick(near), from = this.city.stores[si].stop;
      const drops = this.city.drops.map((d, i) => [i, Math.hypot(d.stop[0] - from[0], d.stop[1] - from[1])]).filter(d => d[1] > 220 && d[1] < 900);
      if (!drops.length) continue;
      const items = [...s.items].sort(() => Math.random() - .5).slice(0, 1 + Math.floor(Math.random() * 3)).map(i => ({ id: i.id, qty: 1 + Math.floor(Math.random() * 2) }));
      try { this.place(null, { store: s.id, items, drop: { i: pick(drops)[0] } }, true); open++; } catch (e) { if (!(e instanceof Oops)) throw e; }
    }
  }
  startBot(o) {
    const id = o.riderId, p = this.pos.get(id)?.p || { x: o.store.stop[0], z: o.store.stop[1] };
    const goal = o.state === 'accepted' ? o.store.stop : o.drop.stop;
    this.bots.set(id, { order: o.id, route: this.nav.route([p.x, p.z], goal), d: 0, t: this.clock() });
    if (!this.pos.has(id)) this.pos.set(id, { p: { ...p, h: 0, v: 0 }, t: this.clock() });
  }
  botAccept(o) {
    const u = { id: 'bot:' + randomUUID(), name: pick(BOT_NAMES), bot: true };
    const a = this.nav.snap(o.store.stop[0] + (Math.random() - .5) * 700, o.store.stop[1] + (Math.random() - .5) * 700);
    this.pos.set(u.id, { p: { x: a.x, z: a.z, h: 0, v: 0 }, t: this.clock() });
    this.startBot(this.accept(u, o));
  }
  tick() {
    const now = this.clock();
    for (const [id, t] of this.online) if (now - t > 15000) this.online.delete(id);
    for (const [id, p] of this.pos) if (now - p.t > 36e5) { this.pos.delete(id); this.budget.delete(id); this.sky.delete(id); }
    for (const r of this.q.shiftsLive.all()) { const s = this.shiftView(r); if (!this.running(s) && now > s.ends + 3000) this.shiftEnd(s); } // the game asks first; this is for riders who left
    let changed = false;
    for (const r of this.q.open.all()) {
      const o = this.view(r);
      if (o.demo) { if (now > o.expires) { this.q.del.run(o.id, 'placed'); changed = true; } }
      else if (now - Math.max(o.created, o.times.reopened || 0) > (this.online.size ? this.botAfterHuman : this.botAfter)) this.botAccept(o);
    }
    if (this.demoOrders) for (const id of this.online.keys()) this.stock(id);
    if (changed) this.board();
    for (const [id, b] of this.bots) {
      const o = this.view(this.q.order.get(b.order)), dt = Math.min(2, (now - b.t) / 1000); b.t = now;
      if (!o || o.riderId !== id || !['accepted', 'picked_up'].includes(o.state)) { this.bots.delete(id); this.pos.delete(id); continue; }
      b.d = Math.min(b.route.dist, b.d + this.botSpeed * dt);
      const a = along(b.route.pts, b.d), u = { id, name: o.rider.name, bot: true }, arrived = b.d >= b.route.dist - .5;
      this.setPos(id, { ...a, v: arrived ? 0 : this.botSpeed });
      if (arrived && o.state === 'accepted' && now >= o.readyAt) { this.pickup(u, o); this.startBot(o); }
      else if (arrived && o.state === 'picked_up') this.deliver(u, o, { condition: 96 });
    }
    // A rider who vanished must not strand a customer: a demo rider takes over where they stopped.
    for (const r of this.q.running.all()) {
      if (r.rider.startsWith('bot:') || now - (this.pos.get(r.rider)?.t ?? this.boot ?? (this.boot = now)) < this.staleAfter) continue;
      this.strand(this.view(r));
    }
  }
}
