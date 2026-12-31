import { api, now as serverNow, live, loadCity, esc, rs, km, clock, toast } from './api.js';
import { CityMap, fit } from './map2d.js';
import { Nav, along } from '/shared/nav.js';
import { RATES } from '/shared/pricing.js';

const $ = id => document.getElementById(id), app = $('app'), canvas = $('map'), ctx = canvas.getContext('2d');
let map, nav, stores, me, orders = [];
const S = { view: 'shops', kind: 'food', store: null, cart: {}, tip: 20, note: '', drop: null, track: null, quote: null, error: '', picking: false };
try { S.drop = JSON.parse(localStorage.drop || 'null'); } catch {}
const V = { x: 0, z: 0, s: .3 }, T = { x: 0, z: 0, s: .3 };
const running = o => ['placed', 'accepted', 'picked_up'].includes(o.state), tracked = () => orders.find(o => o.id === S.track), storeOf = () => stores.find(s => s.id === S.store);
const bag = () => Object.entries(S.cart).filter(([, q]) => q).map(([id, qty]) => ({ id, qty })), sum = () => bag().reduce((t, b) => t + storeOf().items.find(i => i.id === b.id).price * b.qty, 0);
const dropReq = () => S.drop.i !== undefined ? { i: S.drop.i } : { x: S.drop.stop[0] + (S.drop.door[0] - S.drop.stop[0]) * .5, z: S.drop.stop[1] + (S.drop.door[1] - S.drop.stop[1]) * .5 };

// ---- screens ----
const mark = v => v === null ? '<span></span>' : `<span class="veg ${v ? '' : 'non'}" title="${v ? 'Veg' : 'Non-veg'}"></span>`;
const address = () => `<div class="addr"><div><span class="mute">Deliver to</span><b>${S.drop ? `${esc(S.drop.street)}, ${esc(S.drop.area)}` : 'Choose your doorstep'}</b></div><button class="link" data-do="pick">${S.drop ? 'Change' : 'Drop a pin'}</button></div>`;
const screens = {
  shops() {
    const list = stores.filter(s => s.kind === S.kind).map(s => ({ s, d: S.drop ? Math.hypot(s.stop[0] - S.drop.stop[0], s.stop[1] - S.drop.stop[1]) * 1.3 : null })).sort((a, b) => a.d - b.d), now = orders.filter(running);
    return address() + now.map(o => `<button class="btn go" style="width:100%;margin-bottom:12px" data-do="track" data-id="${o.id}">Track your ${esc(o.store.name)} order</button>`).join('') + `<h1>What do you need?</h1><div class="tabs"><button data-do="kind" data-id="food" aria-pressed="${S.kind === 'food'}">Hot food</button><button data-do="kind" data-id="quick" aria-pressed="${S.kind === 'quick'}">Groceries, fast</button></div>
    ${list.map(({ s, d }) => `<button class="shop" style="--c:${s.color};--i:${s.ink}" data-do="shop" data-id="${s.id}"><span><b>${esc(s.hi)}</b><em>${esc(s.name)}</em><br><small>${esc(s.line)}</small></span><span>${d === null ? '' : km(d)}<br>${esc(s.street)}</span></button>`).join('')}
    ${orders.some(o => !running(o)) ? `<h2>Past orders</h2>${orders.filter(o => !running(o)).slice(0, 8).map(o => `<button class="past" data-do="track" data-id="${o.id}"><span>${esc(o.store.name)}<br><small class="mute">${o.state === 'cancelled' ? 'Cancelled' : 'Delivered ' + clock(o.done)}</small></span><b>${rs(o.bill.total)}</b></button>`).join('')}` : ''}`;
  },
  menu() {
    const s = storeOf(), t = sum(), short = RATES.customer.minOrder - t;
    return `<button class="link" data-do="back">All shops</button><div class="board" style="--c:${s.color};--i:${s.ink}"><h1>${esc(s.hi)}</h1><b>${esc(s.name)}</b>, ${esc(s.street)}</div>${s.items.map(i => { const q = S.cart[i.id] || 0; return `<div class="item">${mark(i.veg)}<div><b>${esc(i.name)}</b>${i.desc ? `<br><small class="mute">${esc(i.desc)}</small>` : ''}</div><span>${rs(i.price)}</span>${q ? `<div class="qty"><button data-do="less" data-id="${i.id}" aria-label="One less ${esc(i.name)}">−</button>${q}<button data-do="more" data-id="${i.id}" aria-label="One more ${esc(i.name)}">+</button></div>` : `<div class="qty add"><button data-do="more" data-id="${i.id}" aria-label="Add ${esc(i.name)}">Add</button></div>`}</div>`; }).join('')}
    ${t ? `<div class="sticky"><button class="btn" data-do="checkout" ${short > 0 ? 'disabled' : ''}><span>${short > 0 ? `Add ${rs(short)} more to order` : 'Review order'}</span><span>${rs(t)}</span></button></div>` : ''}`;
  },
  checkout() {
    const q = S.quote, row = (a, b, c = '') => `<div class="row ${c}"><span>${a}</span><span>${b}</span></div>`;
    return `<button class="link" data-do="tomenu">Back to the menu</button><h1>Review order</h1><div style="height:14px"></div>${address()}
    <label>Your name<input type="text" id="cname" maxlength="24" autocomplete="given-name" value="${esc(me.name)}"></label><label>Note for the rider<input type="text" id="cnote" maxlength="90" placeholder="Blue gate, second floor" value="${esc(S.note)}"></label>
    <label>Tip, all of it goes to the rider</label><div class="tips">${[0, 20, 30, 50].map(t => `<button data-do="tip" data-id="${t}" aria-pressed="${S.tip === t}">${t ? rs(t) : 'None'}</button>`).join('')}</div>
    <div class="slip" style="margin-top:20px">${q ? q.items.map(i => row(`${i.qty} × ${esc(i.name)}`, rs(i.price * i.qty))).join('') + '<hr class="dash-line">' + row(`Delivery, ${km(q.dist)}`, rs(q.bill.delivery)) + row('Platform fee', rs(q.bill.platform)) + row('GST, 5%', rs(q.bill.gst)) + row('Tip', rs(q.bill.tip)) + '<hr class="dash-line">' + row('Total, in play money', rs(q.bill.total), 'total') : `<p class="mute">${S.drop ? 'Adding it up…' : 'Drop a pin on the map to see the total.'}</p>`}</div>
    ${S.error ? `<p class="err" role="alert">${esc(S.error)}</p>` : ''}<div class="sticky"><button class="btn go" data-do="place" ${q ? '' : 'disabled'}><span>Place order</span><span>${q ? rs(q.bill.total) : ''}</span></button></div>`;
  },
  track() {
    const o = tracked(); if (!o) return screens.shops(); const done = o.state === 'delivered', st = ['placed', 'accepted', 'picked_up', 'delivered'].indexOf(o.state), r = esc(o.rider?.name || 'your rider');
    const list = [['Order placed', o.times.placed], [o.rider ? `${r} is on the way to ${esc(o.store.name)}` : 'Finding a rider', o.times.accepted], ['Picked up, coming to you', o.times.picked_up], ['Delivered', o.times.delivered]];
    const head = o.state === 'cancelled' ? '<h1>Order cancelled</h1><p class="mute">Nothing left the kitchen.</p>' : done ? `<h1>Delivered. Enjoy!</h1><p class="mute">${o.onTime ? 'Right on time' : 'A little later than promised'}. The bag arrived ${o.condition}% intact.</p>` : `<h1>${o.state === 'placed' ? 'Looking for a rider' : o.state === 'accepted' ? `${r} is collecting your order` : `${r} is on the way`}</h1><div class="eta" id="eta"></div><p class="mute" id="etasub"></p>`;
    return `<button class="link" data-do="back">All shops</button>${head}${o.state === 'cancelled' ? '' : `<ol class="steps">${list.map(([t, at], i) => `<li class="${i <= st ? 'done' : i === st + 1 ? 'now' : ''}">${at ? `<time>${clock(at)}</time>` : ''}${t}</li>`).join('')}</ol>`}
    ${done && !o.stars ? `<h2>How did ${r} do?</h2><div class="stars">${[1, 2, 3, 4, 5].map(n => `<button data-do="rate" data-id="${n}" aria-label="${n} of 5 stars">${n}</button>`).join('')}</div>` : ''}${done && o.stars ? `<p>You gave ${r} ${o.stars} of 5.</p>` : ''}
    <div class="slip" style="margin-top:18px"><div class="row"><b>${esc(o.store.name)}</b><b>${o.code}</b></div><p class="mute">to ${esc(o.drop.street)}, ${esc(o.drop.area)}</p><hr class="dash-line">${o.items.map(i => `<div class="row"><span>${i.qty} × ${esc(i.name)}</span><span>${rs(i.price * i.qty)}</span></div>`).join('')}<hr class="dash-line"><div class="row total"><span>Play money</span><span>${rs(o.bill.total)}</span></div></div>
    ${o.state === 'placed' ? '<p class="mute" style="margin-top:14px">Riders playing the game see this order straight away. If nobody is riding, a demo rider takes it.</p><button class="btn quiet" style="margin-top:10px" data-do="cancel">Cancel order</button>' : o.rider?.bot && !done ? '<p class="mute" style="margin-top:14px">This is a demo rider, because no one was riding.</p>' : ''}`;
  },
};
function render(top) { const y = app.scrollTop, f = document.activeElement?.id, c = document.activeElement?.selectionStart; app.innerHTML = screens[S.view](); app.scrollTop = top ? 0 : y; if (f && $(f)) { $(f).focus(); try { $(f).setSelectionRange(c, c); } catch {} } eta(); frameMap(); }
const go = v => { S.view = v; S.error = ''; render(true); };

let qn = 0; async function quote() { const n = ++qn; S.quote = null; render(); if (!S.drop) return; try { const q = await api('quote', { store: S.store, items: bag(), drop: dropReq(), tip: S.tip }); if (n === qn) { S.quote = q; S.error = ''; } } catch (e) { if (n === qn) S.error = e.message; } if (n === qn) render(); }
const act = {
  kind: id => { S.kind = id; render(); }, shop: id => { if (S.store !== id) S.cart = {}; S.store = id; go('menu'); }, back: () => { S.track = null; go('shops'); }, tomenu: () => go('menu'),
  more: id => { S.cart[id] = Math.min(20, (S.cart[id] || 0) + 1); render(); }, less: id => { S.cart[id]--; render(); }, checkout: () => { go('checkout'); quote(); }, tip: id => { S.tip = +id; quote(); }, track: id => { S.track = id; S.trail = null; go('track'); },
  pick: () => { S.picking = !S.picking; picking(); },
  async place(_, b) { b.disabled = true; try { const name = $('cname').value.trim(); if (!name) { $('cname').focus(); throw new Error('Please enter your name'); } me.name = (await api('me', { name })).name; const o = await api('orders', { store: S.store, items: bag(), drop: dropReq(), tip: S.tip, note: S.note }); upsert(o); S.cart = {}; S.track = o.id; go('track'); } catch (e) { S.error = e.message; render(); } },
  async cancel() { try { upsert(await api(`orders/${S.track}/cancel`, {})); } catch (e) { toast(e.message); } render(); },
  async rate(id) { try { upsert(await api(`orders/${S.track}/rate`, { stars: +id })); } catch (e) { toast(e.message); } render(); },
};
app.onclick = e => { const b = e.target.closest('[data-do]'); if (b && !b.disabled) act[b.dataset.do](b.dataset.id, b); }; app.oninput = e => { if (e.target.id === 'cnote') S.note = e.target.value; if (e.target.id === 'cname') me.name = e.target.value; };
const upsert = o => { const i = orders.findIndex(x => x.id === o.id); if (i < 0) orders.unshift(o); else orders[i] = o; };

// ---- map ----
function picking() { document.querySelector('.stage').classList.toggle('picking', S.picking); $('hint').hidden = !S.picking; $('hint').textContent = 'Tap the map where you want it delivered'; frameMap(); }
function frameMap() {
  const o = S.view === 'track' && tracked(), w = canvas.clientWidth, h = canvas.clientHeight; let p;
  if (S.picking) return; if (o) { p = [o.store.stop, o.drop.stop]; if (o.pos && running(o)) p.push([o.pos.x, o.pos.z]); } else if (S.view === 'shops') p = stores.map(s => s.stop); else { p = [storeOf().stop]; if (S.drop) p.push(S.drop.stop); }
  const xs = p.map(a => a[0]), zs = p.map(a => a[1]), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...zs), d = Math.max(...zs); T.x = (a + b) / 2; T.z = (c + d) / 2 - 12; T.s = Math.min(1.5, Math.max(.12, Math.min((w - 110) / (b - a + 1), (h - 150) / (d - c + 1)))); dirty = true;
}
let dirty = true, smooth = null, drag = null;
function legs(o) { // the way ahead, recomputed only when the rider moves on
  const p = o.pos, key = o.state + (p ? Math.round(p.x / 12) + ',' + Math.round(p.z / 12) : ''); if (S.trail?.id === o.id && S.trail.key === key) return S.trail;
  const ship = S.trail?.id === o.id ? S.trail.ship : nav.route(o.store.stop, o.drop.stop), first = p && o.state !== 'placed' ? nav.route([p.x, p.z], o.state === 'accepted' ? o.store.stop : o.drop.stop) : null; return S.trail = { id: o.id, key, ship, first };
}
function tick(now) {
  requestAnimationFrame(tick); const o = S.view === 'track' && tracked(), k = .13; for (const q of ['x', 'z', 's']) { const d = T[q] - V[q]; if (Math.abs(d) > (q === 's' ? .0005 : .05)) { V[q] += d * k; dirty = true; } }
  if (o?.pos && running(o)) { smooth ??= { id: o.id, ...o.pos }; if (smooth.id !== o.id) smooth = { id: o.id, ...o.pos }; const dx = o.pos.x - smooth.x, dz = o.pos.z - smooth.z; if (Math.hypot(dx, dz) > .1) { smooth.x += dx * .06; smooth.z += dz * .06; dirty = true; } smooth.h += Math.atan2(Math.sin(o.pos.h - smooth.h), Math.cos(o.pos.h - smooth.h)) * .1; }
  const f = fit(canvas); if (f.w !== V.w || f.h !== V.h) { Object.assign(V, f); frameMap(); } if (!dirty) return; dirty = false; map.draw(ctx, V, { houses: V.s > .22, labels: true });
  if (o) { const l = legs(o); if (running(o)) { if (l.ship && o.state !== 'picked_up') map.line(ctx, V, l.ship.pts, '#8a9ad0', 4); if (l.first) map.line(ctx, V, l.first.pts, '#1c3fae', 6); } else if (l.ship) map.line(ctx, V, l.ship.pts, '#14794a', 5); map.pin(ctx, V, o.store.stop, 'shop', o.store.color, 13); map.pin(ctx, V, o.drop.stop, 'home', '#11183a', 13); if (smooth && smooth.id === o.id && running(o)) map.rider(ctx, V, [smooth.x, smooth.z], smooth.h, 15); }
  else { for (const s of stores) if (S.view === 'shops' ? s.kind === S.kind : s.id === S.store) map.pin(ctx, V, s.stop, 'shop', s.color, 12); if (S.drop) map.pin(ctx, V, S.drop.stop, 'home', '#11183a', 13); }
}
canvas.onpointerdown = e => { drag = { x: e.offsetX, y: e.offsetY, tx: T.x, tz: T.z, moved: false }; canvas.setPointerCapture(e.pointerId); };
canvas.onpointermove = e => { if (!drag) return; const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y; if (Math.hypot(dx, dy) > 5) drag.moved = true; if (drag.moved) { T.x = V.x = drag.tx - dx / V.s; T.z = V.z = drag.tz - dy / V.s; dirty = true; } };
canvas.onpointercancel = () => drag = null;
canvas.onpointerup = e => {
  const d = drag; drag = null; if (!d || d.moved) return; const at = map.toWorld(V, e.offsetX, e.offsetY);
  if (S.picking) { const s = nav.snap(...at); if (!s || s.d > 120) return toast('We can’t reach that spot. Try closer to a street.'); const a = nav.at(s.edge, s.s), side = (at[0] - s.x) * -a.dz + (at[1] - s.z) * a.dx >= 0 ? 1 : -1, o = s.edge.w / 2 + .9, near = map.city.marks.reduce((x, m) => Math.hypot(m.at[0] - s.x, m.at[1] - s.z) < Math.hypot(x.at[0] - s.x, x.at[1] - s.z) ? m : x); S.drop = { stop: [s.x, s.z], door: [s.x - a.dz * o * side, s.z + a.dx * o * side], street: s.edge.name || 'Side street', area: near.name }; localStorage.drop = JSON.stringify(S.drop); S.picking = false; picking(); S.view === 'checkout' ? quote() : render(); return; }
  if (S.view === 'shops') { const hit = stores.find(s => { const [x, y] = map.toScreen(V, s.stop); return s.kind === S.kind && Math.abs(x - e.offsetX) < 16 && e.offsetY < y + 6 && e.offsetY > y - 38; }); if (hit) act.shop(hit.id); }
};
canvas.addEventListener('wheel', e => { e.preventDefault(); const a = map.toWorld(V, e.offsetX, e.offsetY), s = Math.min(4, Math.max(.1, V.s * Math.exp(-e.deltaY * .0015))); V.s = T.s = s; V.x = T.x = a[0] - (e.offsetX - V.w / 2) / s; V.z = T.z = a[1] - (e.offsetY - V.h / 2) / s; dirty = true; }, { passive: false });

function eta() {
  const o = S.view === 'track' && tracked(), e = $('eta'); if (!o || !e) return; if (o.state === 'placed') { e.textContent = '~' + Math.ceil((o.promiseAt - o.created) / 60000) + ' min'; $('etasub').textContent = 'once a rider accepts'; return; }
  const l = legs(o), m = (l.first?.dist || 0) + (o.state === 'accepted' ? o.dist : 0), wait = o.state === 'accepted' ? Math.max(0, (o.readyAt - serverNow()) / 1000 - (l.first?.dist || 0) / 8) : 0, s = m / 8 + wait; e.textContent = m < 40 ? 'Here!' : s < 60 ? 'Under a minute' : Math.ceil(s / 60) + ' min'; $('etasub').textContent = `${o.state === 'accepted' ? 'Rider is ' + km(l.first?.dist || 0) + ' from the shop' : km(m) + ' away'}. Promised by ${clock(o.promiseAt)}.`;
}
setInterval(eta, 1000);

const sync = async () => { orders = (await api('orders')).orders; if (['shops', 'track'].includes(S.view)) render(); };
async function main() {
  const [city, c, m] = await Promise.all([loadCity(), api('catalog'), api('me'), document.fonts.load('650 13px Anek')]); nav = new Nav(city); map = new CityMap(city); stores = c.stores; me = m; if (S.drop && !(Array.isArray(S.drop.stop) && Array.isArray(S.drop.door))) S.drop = null; if (!S.drop) S.drop = { ...m.drops[12] };
  orders = (await api('orders')).orders; const o = orders.find(running); if (o) { S.track = o.id; S.view = 'track'; } render(true); Object.assign(V, T); requestAnimationFrame(tick);
  let first = true; live({ open() { if (!first) sync().catch(() => {}); first = false; }, order(o) { const was = orders.find(x => x.id === o.id); if (!was && o.demo) return; upsert(o); if (!was || was.customer) { if (S.track === o.id && was?.state !== o.state) { toast({ accepted: `${o.rider?.name} accepted your order`, picked_up: `${o.rider?.name} has your order`, delivered: 'Delivered!' }[o.state] || ''); } if (['shops', 'track'].includes(S.view)) render(); } }, pos(p) { const o = orders.find(x => x.id === p.id); if (!o) return; o.pos = p; if (S.track === o.id && S.view === 'track') { dirty = true; const [x, y] = map.toScreen(T, [p.x, p.z]); if (x < 30 || y < 40 || x > V.w - 30 || y > V.h - 30) frameMap(); } } });
}
main().catch(e => { console.error(e); app.innerHTML = `<h1>We could not open</h1><p>${esc(e.message)}</p><button class="btn">Try again</button>`; app.querySelector('button').onclick = () => location.reload(); });
