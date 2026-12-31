// The raised dividers down the middle of the main roads. One plan, worked out from the map: the road painter, the traffic,
// the route line, people crossing and the bike all read it, so what you see is what you steer round.
// Each stands half way between the two one-way halves of its road, with openings only where a street crosses.
import * as THREE from 'three';
import { Bag, HANDHELD, Near, texture, speckle, rng } from './city3d.js';
import { ROAD } from './surface.js';
import { signalPlan } from './signals.js';
import { SMALL, leafMat } from './flora.js';
import { B, C } from './shapes.js';
import { merge } from './city3d.js';

/** Half the width of the kerb, its height, and how wide an opening for turning round is. */
export const HALF_W = .3, TALL = .3, OPENING = 10;
const hyp = Math.hypot, CELL = 12;
const STYLE = { 'Swami Vivekanand Road': 'rail', 'Hill Road': 'rail', 'Bandra Station Road': 'rail', 'Linking Road': 'green', 'Carter Road': 'green', 'Gurunanak Marg': 'green', 'Perry Road': 'green' };

/** chains: whole lines of divider, ready to draw. side: how far right of each street's own middle the divider runs, every 2 m (0 where there is none). */
export function dividerPlan(nav, surf) {
  if (nav.dividers) return nav.dividers;
  const lights = signalPlan(nav, surf), ones = nav.edges.filter(e => e.one), key = (x, z) => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL), taken = new Map(), chains = [], grid = new Map();
  // roadworks dig up the kerb side, never the divider's
  for (const e of ones) for (const w of surf.info[e.id].works) if (w.side < 0) { w.side = 1; const mid = (w.s0 + w.s1) / 2, a = nav.at(e, mid), o = e.w / 2 - 1.45; for (const m of surf.muds) if (m.trench && Math.abs(m.s - mid) < .01 && Math.abs(m.x - a.x - a.dz * m.o) < .01 && Math.abs(m.z - a.z + a.dx * m.o) < .01) surf.move(m, a.x + a.dz * o, a.z - a.dx * o, o); }
  // follow each half from end to end, straight through its junctions
  const used = new Set(), prev = new Map(), next = new Map(), turn = (e, f) => { const a = nav.at(e, e.len), b = nav.at(f, 0); return a.dx * b.dx + a.dz * b.dz; };
  for (const e of ones) { const f = nav.adj[e.b].map(([, id]) => nav.edges[id]).filter(f => f.one && f !== e && f.a === e.b && turn(e, f) > .8).sort((a, b) => turn(e, b) - turn(e, a)).find(f => !prev.has(f)); if (f) { next.set(e, f); prev.set(f, e); } }
  const lines = []; for (const go of [false, true]) for (const e of ones) if (!used.has(e) && (go || !prev.has(e))) { const l = []; for (let f = e; f && !used.has(f); f = next.get(f)) { used.add(f); l.push(f); } lines.push(l); }
  const total = l => l.reduce((s, e) => s + e.len, 0); lines.sort((a, b) => total(b) - total(a));
  const zeb = []; for (const node of lights.values()) for (const a of node.arms.values()) if (a.e.one) zeb.push({ ...nav.at(a.e, a.far ? a.zebra : a.e.len - a.zebra), w: a.e.w });
  for (const l of lines) {
    // a point every metre, half way to the other side; small wobbles in the map are ironed out
    const raw = []; for (const e of l) for (let s = raw.length ? .5 : 0; s < e.len; s += 1) { const o = nav.other(e, s), p = nav.at(e, s); raw.push({ o: o > 18 ? 0 : o, p, e }); }
    for (let i = 1; i < raw.length; i++) if (!raw[i].o) { let j = i; while (j < raw.length && !raw[j].o) j++; const a = raw[i - 1].o, b = raw[j]?.o; if (a && b && j - i <= 26 && Math.abs(a - b) < 5) for (let k = i; k < j; k++) raw[k].o = a + (b - a) * (k - i + 1) / (j - i + 1); i = j; } // the other half has its own small breaks at junctions
    let mid = raw.map(({ o, p }) => o ? [p.x - p.dz * o / 2, p.z + p.dx * o / 2] : null);
    for (let k = 0; k < 24; k++) mid = mid.map((p, i) => { const a = mid[i - 1], b = mid[i + 1]; return p && a && b && hyp(a[0] - b[0], a[1] - b[1]) < 6 ? [(a[0] + p[0] * 2 + b[0]) / 4, (a[1] + p[1] * 2 + b[1]) / 4] : p; });
    // streets that cross the line open it, as wide as they are; a side road that only joins one half does not
    const ok = mid.map(p => !!p && !(taken.get(key(...p)) || []).some(q => hyp(q[0] - p[0], q[1] - p[1]) < 3.4)), shut = (i, r) => { for (let k = i, d = 0; k >= 0 && d <= r; k--) { ok[k] = false; if (mid[k] && mid[k - 1]) d += hyp(mid[k][0] - mid[k - 1][0], mid[k][1] - mid[k - 1][1]); else break; } for (let k = i, d = 0; k < mid.length && d <= r; k++) { ok[k] = false; if (mid[k] && mid[k + 1]) d += hyp(mid[k][0] - mid[k + 1][0], mid[k][1] - mid[k + 1][1]); else break; } };
    for (let i = 1; i < mid.length; i++) { const p = mid[i - 1], q = mid[i]; if (!p || !q) continue; if (hyp(p[0] - q[0], p[1] - q[1]) > 5) { ok[i] = false; continue; }
      for (const [f, k] of surf.seg.get(Math.floor(q[0] / 20) * 65536 + Math.floor(q[1] / 20)) || []) { const a = f.pts[k - 1], b = f.pts[k], dx = b[0] - a[0], dz = b[1] - a[1], l = hyp(dx, dz) || 1, mx = q[0] - p[0], mz = q[1] - p[1], ml = hyp(mx, mz) || 1, side = r => dx * (r[1] - a[1]) - dz * (r[0] - a[0]), over = r => mx * (r[1] - p[1]) - mz * (r[0] - p[0]); if (Math.abs(dx * mx + dz * mz) / l / ml > .9 && f.one) continue; if (side(p) * side(q) <= 0 && over(a) * over(b) <= 0) { const sin = Math.max(.5, Math.abs(dx * mz - dz * mx) / l / ml); shut(i, (f.w / 2 + (f.rank <= 3 ? 2 : 1.2)) / sin); } } }
    for (const z of zeb) mid.forEach((p, i) => { if (!p || !ok[i]) return; const x = p[0] - z.x, y = p[1] - z.z; if (Math.abs(x * z.dx + y * z.dz) < 2.1 && Math.abs(x * z.dz - y * z.dx) < z.w / 2 + 9) ok[i] = false; });
    for (let i = 0; i < mid.length;) {
      if (!ok[i]) { i++; continue; } let j = i; while (j < mid.length && ok[j]) j++; const all = mid.slice(i, j), size = p => p.reduce((s, q, k) => k ? s + hyp(q[0] - p[k - 1][0], q[1] - p[k - 1][1]) : 0, 0), L = size(all); i = j; for (const p of all) { const k = key(...p); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const q = k + a * 65536 + b; (taken.get(q) || taken.set(q, []).get(q)).push(p); } }
      if (L < 7) continue; const n = Math.floor(L / 125), each = (all.length - n * OPENING) / (n + 1); for (let k = 0; k <= n; k++) { const s = Math.round(k * (each + OPENING)), part = all.slice(s, Math.round(s + each)); if (part.length < 6) continue; const pts = thin(part, .05), name = raw[mid.indexOf(part[part.length >> 1])].e.name || ''; chains.push({ pts, len: size(part), name, style: STYLE[name.replace(/ \(.*/, '')] || 'plain' }); } }
  }
  chains.forEach(c => { for (let i = 1; i < c.pts.length; i++) { const a = c.pts[i - 1], b = c.pts[i], l = hyp(b[0] - a[0], b[1] - a[1]), done = new Set(); for (let u = 0; u <= l + 2; u += 2) for (const ox of [-2, 2]) for (const oz of [-2, 2]) { const t = Math.min(1, u / l), k = key(a[0] + (b[0] - a[0]) * t + ox, a[1] + (b[1] - a[1]) * t + oz); if (!done.has(k)) { done.add(k); (grid.get(k) || grid.set(k, []).get(k)).push([a, b]); } } } });
  // how close each street's own traffic may come to it
  const side = new Map(); for (const e of ones) { const v = []; for (let s = 0; s <= e.len + 1.99; s += 2) { const p = nav.at(e, s); let best = 0; for (let u = 2; u < 11; u += 4) for (const [a, b] of grid.get(key(p.x - p.dz * u, p.z + p.dx * u)) || []) { const dx = b[0] - a[0], dz = b[1] - a[1], D = dx * p.dx + dz * p.dz; if (Math.abs(D) < .01) continue; const t = ((p.x - a[0]) * p.dx + (p.z - a[1]) * p.dz) / D; if (t < 0 || t > 1) continue; const o = -((a[0] + dx * t - p.x) * p.dz - (a[1] + dz * t - p.z) * p.dx); if (o > .5 && (!best || o < best)) best = o; } v.push(best); } side.set(e.id, v); }
  return nav.dividers = { chains, grid, side,
    /** Metres from this street's middle to the divider on its right, at the closest between two points along it. 0: open. */
    right(id, s0, s1 = s0) { const v = side.get(id); if (!v) return 0; if (s1 < s0) [s0, s1] = [s1, s0]; let m = 0; for (let i = Math.max(0, Math.floor(s0 / 2)); i <= Math.min(v.length - 1, Math.ceil(s1 / 2)); i++) if (v[i] && (!m || v[i] < m)) m = v[i]; return m; },
    at(id, s0, s1) { return this.right(id, s0, s1) > 0; },
    /** Between the two halves of a main road, where nobody sets up a stall or parks. */
    strip(x, z) { for (const [e, i] of surf.seg.get(Math.floor(x / 20) * 65536 + Math.floor(z / 20)) || []) { if (!e.one) continue; const a = e.pts[i - 1], b = e.pts[i], dx = b[0] - a[0], dz = b[1] - a[1], l = hyp(dx, dz) || 1, t = ((x - a[0]) * dx + (z - a[1]) * dz) / l / l; if (t < 0 || t > 1) continue; const o = -((x - a[0]) * dz - (z - a[1]) * dx) / l, far = e.far[Math.round((e.cum[i - 1] + l * t) / 2)] || 0; if (far && far <= 18 && o > e.w / 2 - 2.2 && o < far - e.w / 2 + 2.2) return true; } return false; },
    /** Which way out, for something round at x,z that is touching it. */
    /** The nearest spot on any divider's middle line: how far off it is, what kind of divider, and how far from its end. */
    near(x, z) { let best = null, m = 9; for (const c of chains) { const p = c.pts, z0 = p[0], z1 = p.at(-1); if (hyp((z0[0] + z1[0]) / 2 - x, (z0[1] + z1[1]) / 2 - z) > c.len + 9) continue; for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i], dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))), px = a[0] + dx * t, pz = a[1] + dz * t, d = hyp(x - px, z - pz); if (d < m) { m = d; best = { x: px, z: pz, d, style: c.style, end: Math.min(hyp(px - z0[0], pz - z0[1]), hyp(px - z1[0], pz - z1[1])) }; } } } return best; },
    hit(x, z, rad) { let best = null, m = HALF_W + rad; for (const [a, b] of grid.get(key(x, z)) || []) { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))), px = x - a[0] - dx * t, pz = z - a[1] - dz * t, d = hyp(px, pz); if (d < m) { m = d; const l = hyp(dx, dz); best = d > .001 ? { nx: px / d, nz: pz / d, depth: HALF_W + rad - d } : { nx: dz / l, nz: -dx / l, depth: HALF_W + rad }; } } return best; } };
}
/** The same line with only the points it needs, at most nine metres apart. */
function thin(p, tol) { const keep = new Set([0, p.length - 1]), cut = (a, b) => { let m = 0, k = -1; const [ax, az] = p[a], dx = p[b][0] - ax, dz = p[b][1] - az, l = hyp(dx, dz) || 1; for (let i = a + 1; i < b; i++) { const d = Math.abs((p[i][0] - ax) * dz - (p[i][1] - az) * dx) / l; if (d > m) { m = d; k = i; } } if (m > tol) { keep.add(k); cut(a, k); cut(k, b); } else if (l > 9 && b - a > 1) { k = a + b >> 1; keep.add(k); cut(a, k); cut(k, b); } }; cut(0, p.length - 1); return [...keep].sort((a, b) => a - b).map(i => p[i]); }

const CH = 130;
export function drawDividers(scene, plan) {
  const maps = [new Map(), new Map(), new Map()], bag = (m, x, z) => { const k = Math.floor(x / CH) + ',' + Math.floor(z / CH); return m.get(k) || m.set(k, new Bag()).get(k); }, W = [1, 1, 1], UP = [0, 1, 0], Y0 = ROAD - .03, Y1 = ROAD + TALL - .06, Y2 = ROAD + TALL, IN = HALF_W - .07;
  const posts = [], wands = [], signs = [], shrub = [], flower = [], r = rng(515);
  for (const c of plan.chains) {
    const P = c.pts, n = P.length, dir = P.map((_, i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], l = hyp(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; }), seg = i => { const l = hyp(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); return [(P[i][0] - P[i - 1][0]) / l, (P[i][1] - P[i - 1][1]) / l, l]; };
    const wide = P.map((_, i) => i && i < n - 1 ? 1 / Math.max(.6, dir[i][0] * seg(i)[0] + dir[i][1] * seg(i)[1]) : 1), tone = .86 + r() * .14, col = [tone, tone, tone];
    const at = (i, k, y) => [P[i][0] + dir[i][1] * k * wide[i], y, P[i][1] - dir[i][0] * k * wide[i]]; let u = 0;
    for (let i = 1; i < n; i++) {
      const [dx, dz, l] = seg(i), M = bag(maps[0], P[i][0], P[i][1]), v = u + l / 1.2;
      for (const k of [1, -1]) {
        M.quad(at(i - 1, k * HALF_W, Y0), at(i, k * HALF_W, Y0), at(i, k * HALF_W, Y1), at(i - 1, k * HALF_W, Y1), [dz * k, .12, -dx * k], [u, .01, v, .55], col);
        M.quad(at(i - 1, k * HALF_W, Y1), at(i, k * HALF_W, Y1), at(i, k * IN, Y2), at(i - 1, k * IN, Y2), [dz * k * .7, .7, -dx * k * .7], [u, .55, v, .64], col);
      }
      M.quad(at(i - 1, IN, Y2), at(i, IN, Y2), at(i, -IN, Y2), at(i - 1, -IN, Y2), UP, [u, .66, v, .99], col);
      if (c.style === 'rail') bag(maps[1], P[i][0], P[i][1]).quad(at(i - 1, 0, Y2 - .01), at(i, 0, Y2 - .01), at(i, 0, Y2 + .82), at(i - 1, 0, Y2 + .82), UP, [u * .6, 0, v * .6, 1], W);
      if (c.style === 'green') bag(maps[2], P[i][0], P[i][1]).quad(at(i - 1, .17, Y2 + .012), at(i, .17, Y2 + .012), at(i, -.17, Y2 + .012), at(i - 1, -.17, Y2 + .012), UP, [u, 0, v, 1], W);
      u = v;
    }
    // rounded noses, never a square end or an open one
    for (const [i, s] of [[0, -1], [n - 1, 1]]) { const [dx, dz] = dir[i], M = bag(maps[0], P[i][0], P[i][1]), Q = (a, k, y) => { const f = Math.sin(a) * s, l = Math.cos(a); return [P[i][0] + (dx * f + dz * l) * k, y, P[i][1] + (dz * f - dx * l) * k]; }, N = 6; for (let j = 0; j < N; j++) { const a = j / N * Math.PI, b = (j + 1) / N * Math.PI, m = (a + b) / 2, f = Math.sin(m) * s, l = Math.cos(m), nx = dx * f + dz * l, nz = dz * f - dx * l, U = [j * .167, .01, (j + 1) * .167, .55]; M.quad(Q(a, HALF_W, Y0), Q(b, HALF_W, Y0), Q(b, HALF_W, Y1), Q(a, HALF_W, Y1), [nx, .12, nz], U, col); M.quad(Q(a, HALF_W, Y1), Q(b, HALF_W, Y1), Q(b, IN, Y2), Q(a, IN, Y2), [nx * .7, .7, nz * .7], [U[0], .55, U[2], .64], col); M.tri([P[i][0], Y2, P[i][1]], Q(a, IN, Y2), Q(b, IN, Y2), UP, [.5, .8], [.2, .7], [.8, .7], col); } }
    // what stands on it, measured from the ends so that nothing hangs over the edge
    const cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + seg(i)[2]); const along = d => { let i = 1; while (i < n - 1 && cum[i] < d) i++; const [dx, dz] = seg(i), t = d - cum[i - 1]; return { x: P[i - 1][0] + dx * t, z: P[i - 1][1] + dz * t, dx, dz }; }, L = cum[n - 1], put = (list, d, y, extra) => { const a = along(d); list.push({ x: a.x, z: a.z, y, ry: Math.atan2(a.dx, a.dz), ...extra }); };
    for (const [d, back] of [[.05, Math.PI], [L - .05, 0]]) { const a = along(d); signs.push({ x: a.x, z: a.z, y: Y2, ry: Math.atan2(a.dx, a.dz) + back }); }
    if (c.style === 'rail') { const k = Math.max(1, Math.round(L / 2)); for (let i = 0; i <= k; i++) put(posts, L * i / k, Y2 - .01); }
    else if (c.style === 'green') for (let d = .9; d < L - .8; d += .75 + r() * .5) { if (r() < .07) { d += 1.2; continue; } put(r() < .24 ? flower : shrub, d, Y2 - .03, { ry: r() * 6.28, s: .3 + r() * .13, sy: .42 + r() * .24 }); }
    else { const k = Math.max(1, Math.round((L - 1.6) / 4)); for (let i = 0; i <= k; i++) put(wands, .8 + (L - 1.6) * i / k, Y2); }
  }
  const add = (m, mat, far, cast) => { mat.forceSinglePass = true; for (const b of m.values()) if (b.p.length) { const q = b.mesh(mat, cast, true); q.userData.far = HANDHELD ? far : far * 1.8; q.userData.div = true; q.layers.set(1); scene.add(q); } }, std = o => new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, ...o });
  add(maps[0], std({ map: texture(256, 256, (x, w, h) => {
    const q = rng(61); x.fillStyle = '#d9ae2c'; x.fillRect(0, h * .36, w / 2, h); x.fillStyle = '#2f2e2d'; x.fillRect(w / 2, h * .36, w / 2, h); speckle(x, w, h * .35, '#b3ada2', 900, ['#a39d92', '#c2bcb1', '#8c877e'], 2.4);
    for (let i = 0; i < 70; i++) { x.fillStyle = ['rgba(172,165,153,.85)', 'rgba(90,82,72,.5)', 'rgba(40,36,32,.45)'][i % 3]; x.beginPath(); x.ellipse(q() * w, h * (.37 + q() * .63), 2 + Math.pow(q(), 2) * 16, 1 + q() * 6, q() * .5, 0, 7); x.fill(); } // chipped paint and tyre rubs
    x.fillStyle = 'rgba(48,44,40,.7)'; x.fillRect(0, 0, 3, h); x.fillStyle = 'rgba(20,18,18,.28)'; for (let i = 0; i < 9; i++) x.fillRect(q() * w, h * (.62 + q() * .2), 30 + q() * 70, 2 + q() * 4); const g = x.createLinearGradient(0, h * .5, 0, h); g.addColorStop(.2, 'rgba(66,54,42,0)'); g.addColorStop(1, 'rgba(58,47,37,.9)'); x.fillStyle = g; x.fillRect(0, h * .5, w, h * .5);
  }, true) }), 420, false);
  add(maps[1], std({ alphaTest: .42, map: texture(256, 128, (x, w, h) => { x.clearRect(0, 0, w, h); x.fillStyle = '#4d6f57'; x.fillRect(0, 8, w, 11); x.fillRect(0, h - 24, w, 9); x.fillRect(0, h * .46, w, 6); for (let i = 0; i < 8; i++) x.fillRect(i * w / 8 + 12, 8, 8, h - 20); x.globalCompositeOperation = 'source-atop'; const q = rng(8); for (let i = 0; i < 90; i++) { x.fillStyle = i % 2 ? 'rgba(122,74,44,.6)' : 'rgba(210,214,200,.25)'; x.fillRect(q() * w, q() * h, 2 + q() * 7, 2 + q() * 5); } }, true) }), 230, false);
  add(maps[2], std({ polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, map: texture(128, 64, (x, w, h) => speckle(x, w, h, '#6a5138', 1200, ['#5a432d', '#7b6045', '#4f6b30', '#8c7050'], 3), true) }), 150, false);
  const solid = std(), leaf = leafMat(), near = [], small = HANDHELD ? .7 : 1;
  near.push(new Near(scene, merge([B(.06, .94, .06, 0, .45, 0, '#4d6f57'), B(.09, .05, .09, 0, .93, 0, '#d9ae2c')]), solid, posts, 150, 110 * small, false));
  near.push(new Near(scene, merge([C(.09, .1, .05, 0, .025, 0, '#2b2b2d', 8), C(.045, .045, .72, 0, .4, 0, '#e07a1f', 8), C(.048, .048, .09, 0, .52, 0, '#f4f1e6', 8), C(.048, .048, .09, 0, .68, 0, '#f4f1e6', 8)]), solid, wands, 90, 130 * small, false));
  // keep left: a blue plate with a white arrow, and a striped board beneath it
  const disc = (R, d, c) => C(R, R, d, 0, 0, 0, c, 22).rotateX(Math.PI / 2), arrow = [B(.06, .31, .012, 0, .015, 0, '#f4f4f0'), ...[-1, 1].map(k => B(.055, .19, .012, 0, .08, 0, '#f4f4f0').rotateZ(k * Math.PI / 4).translate(0, -.16, 0))].map(g => g.rotateZ(-Math.PI / 4));
  near.push(new Near(scene, merge([C(.03, .03, 1.62, 0, .81, 0, '#8b9095', 7), disc(.27, .025, '#f4f4f0').translate(0, 1.5, .035), disc(.245, .03, '#1f57a8').translate(0, 1.5, .038), ...arrow.map(g => g.translate(0, 1.5, .06)), B(.26, .46, .02, 0, .82, .036, '#e3b422'), ...[0, 1, 2].map(i => B(.3, .07, .008, 0, 0, 0, '#1c1d20').rotateZ(-.7).scale(.82, .82, 1).translate(0, .68 + i * .15, .05))]), solid, signs, 40, 150, true));
  near.push(new Near(scene, SMALL.shrub(), leaf, shrub, HANDHELD ? 90 : 170, 95 * small, false)); near.push(new Near(scene, SMALL.flower(), leaf, flower, HANDHELD ? 36 : 60, 95 * small, false));
  for (const n of near) n.mesh.userData.div = true; return near;
}
