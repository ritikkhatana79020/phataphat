// What lies between the rider and the customer: street events, queues and red lights, and how long they will take.
// The route never swerves for any of it. These are the facts; the rider decides.

/** Street events still to come on a route, nearest first: [{ v, d }], d in metres along the road from where you are. */
export function eventsAhead(R, list, from = R.at[R.i], reach = 7) {
  const out = [];
  for (const v of list) { let best = null; for (let k = R.i; k < R.mid.length; k++) { const q = Math.hypot(R.mid[k][0] - v.x, R.mid[k][1] - v.z); if (q < reach && (!best || q < best[0])) best = [q, R.at[k]]; else if (best && q > reach + 12) break; } if (best) out.push({ v, d: Math.max(0, best[1] - from) }); }
  return out.sort((a, b) => a.d - b.d);
}

/** Real queues: three or more vehicles standing or crawling one behind another. */
export function queues(cars, { slow = 1.2, gap = 14, least = 3 } = {}) {
  const lanes = new Map(), out = [];
  for (const c of cars) if (!c.dead && c.e && !c.path && Math.abs(c.v) < slow) { const k = c.e.id * 2 + (c.dir > 0 ? 1 : 0); (lanes.get(k) || lanes.set(k, []).get(k)).push(c); }
  for (const l of lanes.values()) { l.sort((a, b) => a.s - b.s); let run = [l[0]]; const end = () => { if (run.length >= least) out.push({ e: run[0].e, dir: run[0].dir, s0: run[0].s - 3, s1: run.at(-1).s + 3, n: run.length }); }; for (let i = 1; i < l.length; i++) if (l[i].s - l[i - 1].s < gap) run.push(l[i]); else { end(); run = [l[i]]; } end(); }
  return out;
}

/** Seconds that one street event costs a scooter which rides on through it. A closed road means finding the gap at the kerb. */
export const costs = v => v.full ? 45 : Math.min(40, (v.toll || 0) / 7);

/** Seconds left to the end of the route. events: from eventsAhead; jams: queues on the way; red: seconds until the next light turns. */
export function arrival(left, { events = [], jams = [], rain = 0, red = 0 } = {}) {
  let t = left / (8.2 * (1 - .15 * Math.min(1, rain))) + red; for (const q of events) t += costs(q.v); return t + Math.min(25, jams.reduce((s, j) => s + j.n * 2, 0));
}

/** Queues that stand on the route ahead, going your way, and are not simply the crowd's own tail. */
export function queuesAhead(R, jams, nav, events = []) {
  return jams.filter(j => { const m = nav.at(j.e, (j.s0 + j.s1) / 2); if (events.some(q => Math.hypot(q.v.x - m.x, q.v.z - m.z) < (q.v.len || 10) + 18)) return false; for (let k = R.i; k < R.mid.length - 1; k++) if (Math.hypot(R.mid[k][0] - m.x, R.mid[k][1] - m.z) < 5) { const a = R.mid[k], b = R.mid[k + 1]; return ((b[0] - a[0]) * m.dx + (b[1] - a[1]) * m.dz) * j.dir > 0; } return false; });
}
