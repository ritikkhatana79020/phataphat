// Phone and laptop clocks drift, so countdowns run on the server's clock.
let skew = 0; export const now = () => Date.now() + skew;
export async function api(path, body) {
  let r; try { r = await fetch('/api/' + path, body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : undefined); }
  catch { throw Object.assign(new Error('No connection to the server. Trying again shortly.'), { status: 0 }); }
  const t = Number(r.headers.get('x-now')); if (t) skew = t - Date.now();
  const d = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(d.error || 'Something went wrong'), { status: r.status, data: d }); return d;
}
export function live(on) { const s = new EventSource('/api/events'); for (const k in on) s.addEventListener(k === 'open' ? 'open' : k, e => on[k](e.data ? JSON.parse(e.data) : null)); return s; }
export const loadCity = () => fetch('/public/city.json').then(r => { if (!r.ok) throw new Error('The map did not load'); return r.json(); });
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
export const rs = n => (n < 0 ? '−₹' : '₹') + Math.abs(Math.round(n)).toLocaleString('en-IN');
export const km = m => m < 950 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(1) + ' km';
export const clock = t => new Date(t).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
let tt; export function toast(m) { let t = document.querySelector('.toast'); if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.append(t); } t.textContent = m; clearTimeout(tt); tt = setTimeout(() => t.textContent = '', 3800); }
