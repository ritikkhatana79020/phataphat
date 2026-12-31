// Real-time load test: N riders who accept, ride and deliver over HTTP.  npm run load -- 40 60
import { spawn } from 'node:child_process'; import { execSync } from 'node:child_process'; import { readFileSync } from 'node:fs';
import { Nav, along } from '../shared/nav.js';
const N = Number(process.argv[2]) || 40, SECS = Number(process.argv[3]) || 60, PORT = 4399, base = `http://127.0.0.1:${PORT}`, wait = ms => new Promise(r => setTimeout(r, ms));
const child = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT, DB_PATH: ':memory:', PROXY_IP_HEADER: 'x-real-ip' }, stdio: ['ignore', 'ignore', 'inherit'] });
const city = JSON.parse(readFileSync('public/city.json')), nav = new Nav(city), lat = [], bad = {}; let done = 0, picked = 0, until;
async function rider(i) {
  let cookie; const headers = { 'content-type': 'application/json', 'x-real-ip': `10.0.${i >> 8}.${i & 255}` };
  const call = async (p, b) => { const t = performance.now(), r = await fetch(base + '/api/' + p, { method: b ? 'POST' : 'GET', headers: { ...headers, ...(cookie && { cookie }) }, body: b && JSON.stringify(b) }); cookie ??= r.headers.get('set-cookie')?.split(';')[0]; const d = await r.json(); lat.push(performance.now() - t); if (!r.ok && r.status !== 425) { const k = r.status + ' ' + d.error; bad[k] = (bad[k] || 0) + 1; } return { ok: r.ok, ...d }; };
  await call('me', { name: 'Rider ' + i }); let [x, z] = city.stores[i % city.stores.length].stop; await call('rider/online', { online: true, x, z });
  const ev = await fetch(base + '/api/events', { headers: { ...headers, cookie } }), rd = ev.body.getReader(); let due = false;
  (async () => { try { for (;;) { const { done, value } = await rd.read(); if (done) return; if (Buffer.from(value).includes('event: board') && !due) { due = true; setTimeout(() => { due = false; if (Date.now() < until) call('rider').catch(() => {}); }, 50); } } } catch {} })();
  const go = async to => { const r = nav.route([x, z], to); for (let d = 0, t = Date.now(); d < r.dist && Date.now() < until;) { await wait(450); const n = Date.now(); d = Math.min(r.dist, d + 14.5 * (n - t) / 1000); t = n; ({ x, z } = along(r.pts, d)); await call('rider/pos', { x, z }); } };
  while (Date.now() < until) { const { offers = [] } = await call('rider'), o = offers.sort((a, b) => a.pickupM + a.dist - b.pickupM - b.dist)[0]; if (!o || !(await call(`orders/${o.id}/accept`, {})).ok) { await wait(800); continue; } await go(o.store.stop); while (Date.now() < until && !(await call(`orders/${o.id}/pickup`, {})).ok) { await wait(1000); await call('rider/pos', { x, z }); } if (Date.now() < until) picked++; await go(o.drop.stop); if (Date.now() < until && (await call(`orders/${o.id}/deliver`, { condition: 95 })).ok) done++; }
  rd.cancel().catch(() => {});
}
try {
  for (let i = 0; i < 50; i++) { try { await fetch(base + '/healthz'); break; } catch { await wait(200); } }
  until = Date.now() + SECS * 1000; const cpu = () => execSync(`ps -o time=,rss= -p ${child.pid}`).toString().trim().split(/\s+/), sec = t => t.split(':').reduce((a, b) => a * 60 + Number(b), 0), c0 = sec(cpu()[0]);
  await Promise.all(Array.from({ length: N }, async (_, i) => { await wait(i * 40); return rider(i); })); const [c1, rss] = cpu(); lat.sort((a, b) => a - b);
  console.log({ riders: N, requests: lat.length, perSecond: Math.round(lat.length / SECS), medianMs: +lat[lat.length >> 1].toFixed(1), p99Ms: +lat[Math.floor(lat.length * .99)].toFixed(1), pickups: picked, deliveries: done, cpuPercent: Math.round((sec(c1) - c0) / SECS * 100), memoryMB: Math.round(rss / 1024), refused: bad });
} finally { child.kill(); }
