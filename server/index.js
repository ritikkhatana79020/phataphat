import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { readFileSync, mkdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { randomBytes, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Service, Oops } from './service.js';
import { Limits } from './limits.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.txt': 'text/plain; charset=utf-8' };
const PAGES = { '/': 'web/index.html', '/order': 'web/order.html', '/ride': 'web/ride.html', '/dashboard': 'web/dashboard.html' };
const MOUNTS = [['/web/', 'web'], ['/shared/', 'shared'], ['/public/', 'public'], ['/vendor/three/build/', 'node_modules/three/build'], ['/vendor/three/examples/jsm/', 'node_modules/three/examples/jsm'], ['/vendor/font/', 'node_modules/@fontsource-variable/anek-devanagari/files']];
const sha = (s, a = 'sha256') => createHash(a).update(s).digest('base64');

/**
 * proxyHeader: the header our host sets with the visitor's address (e.g. fly-client-ip).
 * Leave it unset when nothing sits in front of the server, since visitors could fake it.
 */
export function start({ port = 4310, host = '127.0.0.1', db = path.join(ROOT, 'data/phataphat.db'), proxyHeader = '', limits: limited = true, ...opts } = {}) {
  if (db !== ':memory:') mkdirSync(path.dirname(db), { recursive: true });
  const city = JSON.parse(readFileSync(path.join(ROOT, 'public/city.json'), 'utf8'));
  const svc = new Service({ city, db, ...opts }), limits = new Limits(), files = new Map(), streams = new Map();
  const allow = (...a) => !limited || limits.take(...a);
  const ipOf = req => (proxyHeader && String(req.headers[proxyHeader] || '').split(',')[0].trim()) || req.socket.remoteAddress || '?';
  const secure = req => !!proxyHeader && req.headers['x-forwarded-proto'] === 'https';

  async function load(rel) {
    const full = path.join(ROOT, rel), info = await stat(full), hit = files.get(rel);
    if (!info.isFile()) throw new Error('not a file');
    if (hit && hit.m === info.mtimeMs) return hit;
    const body = await readFile(full), ext = path.extname(full), f = { m: info.mtimeMs, body, type: MIME[ext] || 'application/octet-stream', tag: '"' + sha(body, 'sha1') + '"' };
    if (body.length > 1500 && ext !== '.woff2' && ext !== '.mp3') f.gz = gzipSync(body);
    if (ext === '.html') { // only our own scripts may run, inline ones by fingerprint
      const inline = [...body.toString().matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => `'sha256-${sha(m[1])}'`);
      f.csp = `default-src 'none'; script-src 'self' ${inline.join(' ')}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`;
    }
    files.set(rel, f); return f;
  }
  async function file(req, res, rel) {
    let f; try { f = await load(rel); } catch { return send(res, 404, { error: 'Not found' }); }
    const head = { 'content-type': f.type, etag: f.tag, vary: 'accept-encoding', 'cache-control': rel.startsWith('node_modules') ? 'public, max-age=604800' : 'no-cache' };
    if (f.csp) head['content-security-policy'] = f.csp;
    if (req.headers['if-none-match'] === f.tag) { res.writeHead(304, head); return res.end(); }
    const gz = f.gz && /gzip/.test(req.headers['accept-encoding'] || ''), out = gz ? f.gz : f.body;
    if (gz) head['content-encoding'] = 'gzip'; head['content-length'] = out.length;
    res.writeHead(200, head); res.end(req.method === 'HEAD' ? undefined : out);
  }
  const send = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-now': Date.now() }); res.end(JSON.stringify(obj)); };
  async function body(req) {
    if (!/^application\/json/.test(req.headers['content-type'] || '')) throw new Oops(415, 'Send JSON');
    let n = 0; const parts = [];
    for await (const c of req) { n += c.length; if (n > 16384) throw new Oops(413, 'Too large'); parts.push(c); }
    try { const v = JSON.parse(Buffer.concat(parts).toString() || '{}'); if (v && typeof v === 'object') return v; } catch {}
    throw new Oops(400, 'That was not valid JSON');
  }
  // A guest account per browser, remembered by a cookie. No passwords, no email.
  const cookie = req => /(?:^|;\s*)sid=([\w-]{32,64})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
  function issue(req, res) { const sid = randomBytes(24).toString('base64url'); res.setHeader('set-cookie', `sid=${sid}; HttpOnly; SameSite=Lax; Path=/; Max-Age=31536000${secure(req) ? '; Secure' : ''}`); return sid; }
  function who(req, res, ip) {
    const sid = cookie(req), known = sid && svc.userBySid(sid);
    if (known) return known;
    if (!allow('new:' + ip, 60 / 3600, 40)) throw new Oops(429, 'Too many new riders from your network. Try again in a few minutes');
    return svc.createUser(sid || issue(req, res));
  }

  const server = http.createServer(async (req, res) => {
    try {
      res.setHeader('x-content-type-options', 'nosniff'); res.setHeader('referrer-policy', 'same-origin');
      if (secure(req)) res.setHeader('strict-transport-security', 'max-age=31536000');
      const url = new URL(req.url, 'http://x'), p = decodeURIComponent(url.pathname), ip = ipOf(req);
      if (p === '/healthz') return send(res, 200, { ok: true });
      if (!allow('ip:' + ip, 80, 400)) throw new Oops(429, 'Slow down a little');
      if (!p.startsWith('/api/')) {
        if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Not allowed' });
        if (PAGES[p]) { if (!cookie(req)) issue(req, res); return await file(req, res, PAGES[p]); }
        const clean = path.posix.normalize(p);
        for (const [pre, dir] of MOUNTS) if (clean.startsWith(pre)) return await file(req, res, path.join(dir, clean.slice(pre.length)));
        return send(res, 404, { error: 'Not found' });
      }
      if (req.method !== 'GET' && req.method !== 'POST') return send(res, 405, { error: 'Not allowed' });
      const u = who(req, res, ip);
      if (!allow('u:' + u.id, 12, 60)) throw new Oops(429, 'Slow down a little');
      if (p === '/api/events') {
        const mine = streams.get(u.id) || 0; if (limited && (mine >= 8 || [...streams.values()].reduce((a, b) => a + b, 0) >= 1500)) throw new Oops(429, 'Too many open windows');
        streams.set(u.id, mine + 1); res.on('close', () => { const n = streams.get(u.id) - 1; n ? streams.set(u.id, n) : streams.delete(u.id); });
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
        res.write('retry: 2000\n\n');
        return svc.subscribe(u.id, res);
      }
      const out = req.method === 'GET' ? svc.get(u, p) : await svc.post(u, p, await body(req));
      send(res, 200, out ?? { ok: true });
    } catch (e) {
      if (!(e instanceof Oops) && !(e instanceof URIError)) console.error(e);
      if (!res.headersSent) send(res, e instanceof Oops ? e.code : e instanceof URIError ? 400 : 500, { ...(e.extra || {}), error: e instanceof Oops ? e.message : 'Something broke on our side' });
    }
  });
  return new Promise((ok, no) => { server.once('error', no); server.listen(port, host, () => ok({ server, svc, port: server.address().port, close() { limits.close(); svc.close(); server.closeAllConnections(); server.close(); } })); });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { PORT, HOST, DB_PATH, PROXY_IP_HEADER } = process.env;
  const s = await start({ port: Number(PORT) || 4310, host: HOST || '127.0.0.1', ...(DB_PATH && { db: DB_PATH }), proxyHeader: (PROXY_IP_HEADER || '').toLowerCase() });
  console.log(`Phataphat is open at http://localhost:${s.port}`);
  for (const sig of ['SIGTERM', 'SIGINT']) process.once(sig, () => { s.close(); process.exit(0); });
}
