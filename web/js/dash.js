import { esc, rs, km, clock } from './api.js';
const line = (a, b, c = '') => `<div class="row ${c}"><span>${a}</span><span>${b}</span></div>`;

/** The payout sum, for one delivery or a whole day. */
export function paySlip(p, rate = .15) {
  const x = p.bonus, inc = x ? [x.onTime && ['On time', x.onTime], x.careful && ['Arrived in good shape', x.careful], x.night && ['Night ride', x.night], x.rain && ['Monsoon ride', x.rain], x.milestone && ['Milestone bonus', x.milestone]].filter(Boolean) : [['Incentives', p.incentives]];
  return line('Base pay', rs(p.base)) + line('Distance pay', rs(p.distance)) + line(`Platform commission, ${Math.round(rate * 100)}%`, rs(-p.commission), 'neg') + inc.map(([n, v]) => line(n, '+' + rs(v), 'pos')).join('') + line('Tips, all yours', '+' + rs(p.tip), 'pos') + '<hr class="dash-line">' + line('Payout', rs(p.total), 'total');
}
const place = o => `${esc(o.store.name)} to ${esc(o.drop.street)}, ${esc(o.drop.area)}`;

export function renderDash(el, d, { canAccept = false } = {}) {
  const openIds = new Set([...el.querySelectorAll('details[open]')].map(x => x.dataset.id)), t = d.today, max = Math.max(1, ...d.week.map(w => w.total)), next = d.next;
  el.innerHTML = `<div class="dash"><aside>
    <section><h2>Today’s payout</h2><div class="big">${rs(t.total)}</div><p class="mute">${t.n} ${t.n === 1 ? 'delivery' : 'deliveries'}${d.rating ? `, rated ${d.rating.toFixed(1)} of 5` : ''}</p>
      <div class="slip" style="margin-top:14px">${paySlip(t, d.rates.commission)}</div>
      ${next ? `<div class="bonus"><b>${next.left} more for a ${rs(next.bonus)} bonus</b><div class="steps">${Array.from({ length: next.at }, (_, i) => `<i class="${i < (d.counted ?? t.n) ? 'on' : ''}"></i>`).join('')}</div><small>Bonuses per shift, or per day in free ride: ${d.rates.milestones.map(m => `${m[0]} for ${rs(m[1])}`).join(', ')}</small></div>` : ''}</section>
    <section><h2>Last 7 days</h2><div class="week">${d.week.map((w, i) => `<div class="${i === 6 ? 'now' : ''}">${w.total ? rs(w.total) : ''}<b style="height:${w.total / max * 82}px"></b>${i === 6 ? 'Today' : new Date(w.day).toLocaleDateString('en-IN', { weekday: 'short' })}</div>`).join('')}</div><p class="mute" style="margin-top:10px">All time: ${rs(d.all.total)} from ${d.all.n} ${d.all.n === 1 ? 'delivery' : 'deliveries'}</p></section>
  </aside><div>
    <section><h2>Accepted</h2>${d.active ? `<div class="job live"><b>${place(d.active)}</b><span class="amt">${km(d.active.dist)}</span><span class="mute">${d.active.state === 'accepted' ? 'Go to the store and collect' : 'Bag on board, take it to ' + esc(d.active.customer)}</span><span class="mute">by ${clock(d.active.promiseAt)}</span></div>` : '<p class="none">Nothing in your bag. Accept an order to start.</p>'}</section>
    <section><h2>Available</h2>${d.offers.map(o => `<div class="job ${o.demo ? '' : 'live'}"><b>${place(o)}${o.demo ? '' : '<span class="tag">Live customer</span>'}</b><span class="amt">${rs(o.estimate.total)}</span><span class="mute">${d.online ? km(o.pickupM) + ' to the store, then ' : ''}${km(o.dist)} to deliver</span><span class="mute">${o.items.reduce((s, i) => s + i.qty, 0)} items</span>${canAccept && d.online ? `<button class="btn" data-accept="${o.id}" ${d.active ? 'disabled' : ''}>Accept</button>` : ''}</div>`).join('') || `<p class="none">${d.online ? 'No open orders this second. New ones arrive all the time.' : 'Start riding to see orders near you.'}</p>`}</section>
    <section><h2>Completed</h2>${d.history.map(o => `<details data-id="${o.id}" ${openIds.has(o.id) ? 'open' : ''}><summary><span class="mute">${o.done >= new Date().setHours(0, 0, 0, 0) ? clock(o.done) : new Date(o.done).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span><span>${place(o)}<br><small class="mute">${esc(o.customer)}, ${km(o.dist)}${o.stars ? `, ${o.stars} of 5 stars` : ''}</small></span><b>${rs(o.pay.total)}</b></summary><div class="open">${paySlip(o.pay, d.rates.commission)}</div></details>`).join('') || '<p class="none">Your first delivery will show up here, with every rupee explained.</p>'}</section>
  </div></div>`;
}
